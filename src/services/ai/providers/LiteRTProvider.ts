import { Directory, DownloadPauseState, DownloadTask, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  createLLM,
  estimateMemory,
  getDeviceInfo,
  inspectModel,
  isMemoryError,
  recommendBackend,
  type Backend,
  type LiteRTLMInstance,
  type Message as LiteRTMessage,
  type MultimodalPart,
} from 'react-native-litert-lm';
import { toByteArray } from 'react-native-quick-base64';
import { t } from '../../../i18n';
import { MessageMetrics } from '../../db/DatabaseService';
import { NotificationService } from '../../notifications/NotificationService';
import { Settings } from '../../settings/SettingsService';
import { ToolCall, ToolDefinition } from '../tools/ITool';
import {
  backendForFile,
  CatalogEntry,
  CatalogVariant,
  fetchCatalogEntry,
  formatBytes,
  getCatalogEntry,
  hydrateLiteRTCatalog,
  listCatalogEntries,
  VARIANTS_VERSION,
} from './huggingFaceCatalog';
import { IAIProvider } from './IAIProvider';
import { getCapabilityOverride, isProviderSupported } from './sources';

const DEFAULT_CONTEXT_TOKENS = 8192;
const FALLBACK_CONTEXT_TOKENS = [8192, 4096, 2048, 1024];

//documents survive ios cache eviction
const MODELS_DIR = 'litert-models';
const PENDING_KEY = 'litert_pending_download';
const BACKENDS_KEY = 'litert_backends';

export type LiteRTBackend = 'cpu' | 'gpu';

function modelsDirectory(): Directory {
  return new Directory(Paths.document, MODELS_DIR);
}

function localFile(entry: CatalogEntry): File {
  //remote names must stay in models dir
  const segments = entry.file.split('/');
  if (!entry.file || entry.file.includes('\\') || entry.file.startsWith('/')
    || segments.some((s) => s === '' || s === '.' || s === '..')) {
    throw new Error(`Invalid model file name: ${entry.file}`);
  }
  //repo id keeps filenames unique
  const name = `${entry.repoId.replace(/\//g, '__')}__${entry.file}`;
  return new File(modelsDirectory(), name);
}

//shorter file means resumable transfer
function localSize(file: File): number {
  try {
    return file.exists ? (file.size ?? 0) : 0;
  } catch {
    return 0;
  }
}

//remember the picked build per model
async function readLiteRTBackends(): Promise<Record<string, LiteRTBackend>> {
  try {
    const stored = await Settings.getLocal(BACKENDS_KEY);
    const parsed = stored ? JSON.parse(stored) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function getLiteRTBackend(modelName: string): Promise<LiteRTBackend | null> {
  const backends = await readLiteRTBackends();
  const value = backends[modelName];
  return value === 'gpu' || value === 'cpu' ? value : null;
}

export async function setLiteRTBackend(modelName: string, backend: LiteRTBackend): Promise<void> {
  try {
    const backends = await readLiteRTBackends();
    if (backends[modelName] === backend) return;
    backends[modelName] = backend;
    await Settings.setLocal(BACKENDS_KEY, JSON.stringify(backends));
  } catch (error) {
    console.warn('[LiteRT] could not save the backend:', error);
  }
}

function variantsOf(entry: CatalogEntry): CatalogVariant[] {
  if (entry.variants?.length) return entry.variants;
  return [{ file: entry.file, url: entry.url, sizeBytes: entry.sizeBytes, backend: backendForFile(entry.file) }];
}

//entry points at the picked build
function variantEntry(entry: CatalogEntry, variant: CatalogVariant): CatalogEntry {
  return { ...entry, file: variant.file, url: variant.url, sizeBytes: variant.sizeBytes };
}

function isVariantDownloaded(entry: CatalogEntry, variant: CatalogVariant): boolean {
  if (!variant.file) return false;
  return localSize(localFile(variantEntry(entry, variant))) === variant.sizeBytes;
}

function installedVariant(entry: CatalogEntry): CatalogVariant | null {
  //skip catalog entries that were never resolved
  if (!entry.url) return null;
  return variantsOf(entry).find((variant) => isVariantDownloaded(entry, variant)) ?? null;
}

function defaultVariant(entry: CatalogEntry): CatalogVariant {
  const variants = variantsOf(entry);
  return variants.find((variant) => variant.file === entry.file) ?? variants[0];
}

export function getLiteRTModelLabel(modelName: string): string {
  return getCatalogEntry(modelName)?.label ?? modelName;
}

export type LiteRTModelInfo = { id: string; label: string; sizeStr: string };

//disk managed here, browsing in the sheet
export function getInstalledLiteRTModels(): LiteRTModelInfo[] {
  return listCatalogEntries()
    .map((entry) => {
      const variant = installedVariant(entry);
      return variant
        ? { id: entry.repoId, label: entry.label, sizeStr: formatBytes(variant.sizeBytes) }
        : null;
    })
    .filter((model): model is LiteRTModelInfo => model !== null);
}

export function isLiteRTModel(modelName: string): boolean {
  return !!getCatalogEntry(modelName);
}

//filesystem read, safe while rendering
export function isLiteRTModelDownloaded(modelName: string): boolean {
  const model = getCatalogEntry(modelName);
  if (!model?.url || !isProviderSupported('litert')) return false;
  //full blob counts as installed
  return installedVariant(model) !== null;
}

export function isLiteRTModelVariantDownloaded(modelName: string, file: string): boolean {
  const model = getCatalogEntry(modelName);
  if (!model?.url || !isProviderSupported('litert')) return false;
  const variant = variantsOf(model).find((v) => v.file === file);
  return variant ? isVariantDownloaded(model, variant) : false;
}

export function hasLiteRTGpu(): boolean {
  try {
    return getDeviceInfo().gpuAvailable;
  } catch {
    return false;
  }
}

export function deleteLiteRTModel(modelName: string): void {
  const model = getCatalogEntry(modelName);
  if (!model?.url) throw new Error(`Unknown LiteRT model: ${modelName}`);
  for (const variant of variantsOf(model)) {
    const file = localFile(variantEntry(model, variant));
    if (file.exists) file.delete();
  }
}

type ProgressCallback = (progress: number, etaSeconds: number, speedStr: string, sizeStr: string) => void;

//raw bytes become ratio, speed, eta
function createDownloadReporter(modelName: string, model: CatalogEntry, onProgress?: ProgressCallback) {
  const id = `litert-${modelName}`;
  const title = getLiteRTModelLabel(modelName);
  const pending = t('download.starting');
  let started = false;
  let settled = false;
  let lastBytes = 0;
  let lastTime = Date.now();
  let speed = 0;

  const report = (received: number) => {
    //late chunks after the finish update
    if (settled) return;
    started = true;
    const now = Date.now();
    const elapsed = (now - lastTime) / 1000;
    if (elapsed >= 0.5) {
      const current = (received - lastBytes) / elapsed;
      //smooth chunks arriving in bursts
      speed = speed === 0 ? current : speed * 0.7 + current * 0.3;
      lastBytes = received;
      lastTime = now;
    }
    const ratio = model.sizeBytes > 0 ? Math.min(received / model.sizeBytes, 1) : 0;
    const etaSeconds = speed > 0 ? (model.sizeBytes - received) / speed : 0;
    const sizeStr = `${formatBytes(received)} / ${formatBytes(model.sizeBytes)}`;
    const speedStr = speed > 0 ? `${formatBytes(speed)}/s` : pending;
    onProgress?.(ratio, etaSeconds, speedStr, sizeStr);
    NotificationService.displayDownloadProgress(id, title, ratio, etaSeconds, speedStr, sizeStr);
  };

  //foreground service before the first chunk
  const start = async (resumedFrom = 0) => {
    if (settled) return;
    started = true;
    lastBytes = resumedFrom;
    lastTime = Date.now();
    const ratio = model.sizeBytes > 0 ? resumedFrom / model.sizeBytes : 0;
    const sizeStr = `${formatBytes(resumedFrom)} / ${formatBytes(model.sizeBytes)}`;
    onProgress?.(ratio, 0, pending, sizeStr);
    await NotificationService.displayDownloadProgress(id, title, ratio, 0, pending, sizeStr);
  };

  //cached models leave the tray alone
  const settle = async (succeeded: boolean) => {
    if (!started || settled) return;
    settled = true;
    if (succeeded) await NotificationService.displayDownloadFinished(id, title);
    else await NotificationService.cancelNotification(id);
  };

  return { start, report, settle };
}

export type LiteRTDownloadSnapshot = { progress: number; etaSeconds: number; speedStr: string; sizeStr: string };
type LiteRTDownloadListener = (modelId: string, snapshot: LiteRTDownloadSnapshot | null) => void;

//settings and picker share one download
const activeDownloads = new Map<string, Promise<void>>();
const lastProgress = new Map<string, LiteRTDownloadSnapshot>();
const downloadListeners = new Set<LiteRTDownloadListener>();

export function subscribeLiteRTDownload(listener: LiteRTDownloadListener): () => void {
  downloadListeners.add(listener);
  return () => { downloadListeners.delete(listener); };
}

//late screens seed from the latest snapshot
export function getLiteRTDownloadSnapshot(modelName: string): LiteRTDownloadSnapshot | null {
  return lastProgress.get(modelName) ?? null;
}

function broadcastLiteRTDownload(modelId: string, snapshot: LiteRTDownloadSnapshot | null) {
  if (snapshot) lastProgress.set(modelId, snapshot);
  else lastProgress.delete(modelId);
  downloadListeners.forEach((l) => l(modelId, snapshot));
}

//tasks let the ui cancel transfers
const activeTasks = new Map<string, DownloadTask>();

export class LiteRTDownloadCancelled extends Error {
  constructor() {
    super('cancelled');
    this.name = 'LiteRTDownloadCancelled';
  }
}

//android resumes from the on-disk file
//ios restarts, resume data is opaque
function resumeStateFor(entry: CatalogEntry, file: File): DownloadPauseState | null {
  if (Platform.OS !== 'android') return null;
  const done = localSize(file);
  if (done <= 0 || done >= entry.sizeBytes) return null;
  return { url: entry.url, fileUri: file.uri, isDirectory: false, resumeData: String(done) };
}

//settings can finish a mid-flight model
async function setPendingDownload(modelName: string | null, file?: string, backend?: LiteRTBackend): Promise<void> {
  try {
    //model|file|backend, empty parts omitted
    const value = !modelName
      ? ''
      : backend
        ? `${modelName}|${file ?? ''}|${backend}`
        : file
          ? `${modelName}|${file}`
          : modelName;
    await Settings.setLocal(PENDING_KEY, value);
  } catch (error) {
    console.warn('[LiteRT] could not record the pending download:', error);
  }
}

export async function getPendingLiteRTDownload(): Promise<{ model: string; file?: string; backend?: LiteRTBackend } | null> {
  try {
    const stored = (await Settings.getLocal(PENDING_KEY))?.trim();
    if (!stored) return null;
    const parts = stored.split('|');
    const modelName = parts[0] ?? '';
    const file = parts[1] || undefined;
    const backend = parts[2] === 'cpu' || parts[2] === 'gpu' ? parts[2] : undefined;
    const entry = getCatalogEntry(modelName);
    if (!entry?.url) return null;
    const variants = variantsOf(entry);
    const variant = file
      ? variants.find((v) => v.file === file && (!backend || v.backend === backend))
        ?? variants.find((v) => v.file === file)
      : undefined;
    //finished blobs have nothing left to resume
    const target = variant ? variantEntry(entry, variant) : entry;
    if (target.sizeBytes > 0 && localSize(localFile(target)) >= target.sizeBytes) return null;
    return { model: modelName, file: variant?.file, backend: backend ?? variant?.backend };
  } catch {
    return null;
  }
}

export function cancelLiteRTDownload(modelName: string): void {
  activeTasks.get(modelName)?.cancel();
}

//download now, build the engine later
export async function downloadLiteRTModel(modelName: string, onProgress?: ProgressCallback, variantFile?: string, backend?: LiteRTBackend): Promise<void> {
  const entry = getCatalogEntry(modelName);
  if (!entry?.url) throw new Error(`Unknown LiteRT model: ${modelName}`);
  if (!isProviderSupported('litert')) throw new Error('LiteRT-LM is not available on this platform');
  const variants = variantsOf(entry);
  const requested = variantFile
    ? variants.find((v) => v.file === variantFile && (!backend || v.backend === backend))
      ?? variants.find((v) => v.file === variantFile)
    : undefined;
  const variant = requested ?? installedVariant(entry) ?? defaultVariant(entry);
  //keep the picked build for loading
  if (backend) await setLiteRTBackend(modelName, variant.backend);
  if (isVariantDownloaded(entry, variant)) return;
  const model = variantEntry(entry, variant);

  //second callers ride the same transfer
  const existing = activeDownloads.get(modelName);
  if (existing) {
    if (!onProgress) return existing;
    const unsubscribe = subscribeLiteRTDownload((id, snapshot) => {
      if (id === modelName && snapshot) onProgress(snapshot.progress, snapshot.etaSeconds, snapshot.speedStr, snapshot.sizeStr);
    });
    try {
      await existing;
    } finally {
      unsubscribe();
    }
    return;
  }

  const directory = modelsDirectory();
  if (!directory.exists) directory.create({ intermediates: true });
  const file = localFile(model);

  //oversized file is broken, not partial
  if (localSize(file) > model.sizeBytes) file.delete();
  const resumeState = resumeStateFor(model, file);
  const alreadyDone = resumeState ? localSize(file) : 0;
  if (!resumeState && file.exists) file.delete();

  const reporter = createDownloadReporter(modelName, model, (progress, etaSeconds, speedStr, sizeStr) => {
    onProgress?.(progress, etaSeconds, speedStr, sizeStr);
    broadcastLiteRTDownload(modelName, { progress, etaSeconds, speedStr, sizeStr });
  });

  //ios hands int64 back as bigint
  const options = { onProgress: (p: { bytesWritten: number }) => reporter.report(Number(p.bytesWritten)) };
  const task = resumeState
    ? DownloadTask.fromSavable(resumeState, options)
    : new DownloadTask(model.url, file, options);
  activeTasks.set(modelName, task);

  const download = (async () => {
    await reporter.start(alreadyDone);
    await setPendingDownload(modelName, model.file, variant.backend);
    try {
      await (resumeState ? task.resumeAsync() : task.downloadAsync());
    } catch (e) {
      await reporter.settle(false);
      if (task.state === 'cancelled') throw new LiteRTDownloadCancelled();
      throw e;
    }
    await reporter.settle(true);
  })();

  activeDownloads.set(modelName, download);
  try {
    await download;
    await setPendingDownload(null);
    //one build per model
    for (const other of variants) {
      if (other.file === model.file) continue;
      try {
        const otherFile = localFile(variantEntry(entry, other));
        if (otherFile.exists) otherFile.delete();
      } catch (error) {
        console.warn('[LiteRT] could not remove the other build:', error);
      }
    }
  } catch (e) {
    //cancel drops bytes, interrupts resume
    if (e instanceof LiteRTDownloadCancelled) {
      await setPendingDownload(null);
      if (file.exists) file.delete();
    }
    throw e;
  } finally {
    activeTasks.delete(modelName);
    activeDownloads.delete(modelName);
    task.release();
    broadcastLiteRTDownload(modelName, null);
  }
}

//tool results replay as user turn
function toLiteRTMessage(message: { role: string; content: string }): LiteRTMessage {
  if (message.role === 'assistant') return { role: 'model', content: message.content };
  if (message.role === 'system') return { role: 'system', content: message.content };
  if (message.role === 'tool') {
    return { role: 'user', content: `[SYSTEM: Automated Tool Execution Result]\n${message.content}` };
  }
  return { role: 'user', content: message.content };
}

//base64 images become vision buffers
function buildParts(message?: { content: string; images?: string[] }): MultimodalPart[] {
  if (!message) return [];
  const parts: MultimodalPart[] = [];
  for (const image of message.images ?? []) {
    if (!image) continue;
    const bytes = toByteArray(image.startsWith('data:') ? image.split(',')[1] : image);
    parts.push({
      type: 'image',
      imageBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    });
  }
  if (message.content.trim().length > 0) parts.push({ type: 'text', text: message.content });
  return parts;
}

//shaped like fetch abort, marks interrupted
function abortError(): Error {
  const error = new Error('aborted');
  error.name = 'AbortError';
  return error;
}

//reflection maps to a thinking budget
function toThinkingOptions(think?: boolean | string): { enabled: boolean; tokenBudget?: number } {
  //engine default turns thinking on for qwen3
  if (!think || think === 'none') return { enabled: false };
  return { enabled: true, tokenBudget: think === 'low' ? 512 : 2048 };
}

//date and location change each turn, keep the stable prompt
function stablePrompt(prompt: string): string {
  const at = prompt.indexOf('\n\n[System Context]');
  return at >= 0 ? prompt.slice(0, at) : prompt;
}

//engine trims user text, compare loosely
function sameTranscript(engine: LiteRTMessage[], history: LiteRTMessage[]): boolean {
  if (engine.length !== history.length) return false;
  return engine.every(
    (m, i) => m.role === history[i].role && m.content.trim() === history[i].content.trim()
  );
}

export class LiteRTProvider implements IAIProvider {
  private llm: LiteRTLMInstance | null = null;
  private loadedModel: string | null = null;
  private loadedKey = '';
  private loadedMultimodal = false;
  private loadedBackend: Backend = 'cpu';
  private loadedContextCap = 0;
  //engine transcript kept for kv cache reuse
  private transcript: LiteRTMessage[] | null = null;
  private transcriptPrompt = '';
  //engine work runs one at a time
  private pending: Promise<unknown> = Promise.resolve();

  async isAvailable(): Promise<boolean> {
    return isProviderSupported('litert');
  }

  //list what is on disk, browse elsewhere
  async getAvailableModels(): Promise<string[]> {
    if (!isProviderSupported('litert')) return [];
    //installed check reads the disk only
    await hydrateLiteRTCatalog();
    return getInstalledLiteRTModels().map((model) => model.id);
  }

  //no litert tools, always prompt fallback
  async getModelCapabilities(modelName: string): Promise<string[]> {
    if (!isProviderSupported('litert')) return [];
    const entry = getCatalogEntry(modelName);
    const caps = [...(entry?.capabilities ?? [])];
    //bundle metadata knows when thinking exists
    if (entry?.url && isLiteRTModelDownloaded(modelName)) {
      try {
        const variant = installedVariant(entry) ?? defaultVariant(entry);
        const info = await inspectModel(localFile(variantEntry(entry, variant)).uri);
        if (info.llm?.supportsThinking && !caps.includes('thinking')) caps.push('thinking');
      } catch {}
    }
    return caps;
  }

  //warm the disk, big downloads explicit
  async preloadModel(modelName: string): Promise<void> {
    await hydrateLiteRTCatalog();
    if (!isLiteRTModelDownloaded(modelName)) return;
    try {
      await this.ensureLoaded(modelName, false);
    } catch (e) {
      console.warn('LiteRT preloadModel error:', e);
    }
  }

  //weights fetched before the engine build
  async downloadService(modelName: string, onProgress?: ProgressCallback): Promise<void> {
    await downloadLiteRTModel(modelName, onProgress);
  }

  async sendMessage(
    modelName: string,
    systemPrompt: string,
    messages: { role: string; content: string; images?: string[]; tool_calls?: any[] }[],
    onChunk: (chunk: string) => void,
    signal?: AbortSignal,
    options?: { think?: boolean | string; tools?: ToolDefinition[] },
    onMetrics?: (metrics: MessageMetrics) => void
  ): Promise<{ toolCalls?: ToolCall[]; content?: string }> {
    if (signal?.aborted) throw abortError();
    const latest = messages[messages.length - 1];
    //text only history, carry last image
    const modelCaps = getCapabilityOverride('litert', '', modelName) ?? getCatalogEntry(modelName)?.capabilities ?? [];
    const carried = latest && !latest.images?.length && modelCaps.includes('vision')
      ? [...messages].reverse().find((m) => m.images?.length)?.images
      : undefined;
    const lastMessage = carried ? { ...latest, images: carried } : latest;

    let aborted = false;
    let rejectOnAbort: (error: Error) => void = () => {};
    //abort frees the caller, engine finishes queued
    const abortedEarly = new Promise<never>((_, reject) => { rejectOnAbort = reject; });
    const onAbort = () => {
      aborted = true;
      this.transcript = null;
      rejectOnAbort(abortError());
    };
    signal?.addEventListener('abort', onAbort);

    const run = this.enqueue(async () => {
      const llm = await this.load(modelName, (lastMessage?.images?.length ?? 0) > 0);
      if (aborted) return {};

      const parts = buildParts(lastMessage);
      if (parts.length === 0) return {};

      //replay our transcript, calls stay stateless
      const history = messages
        .slice(0, -1)
        .map(toLiteRTMessage)
        .filter((m) => m.content.trim().length > 0);
      const promptKey = stablePrompt(systemPrompt);
      //same transcript continues the live conversation
      const reuse = this.transcript !== null
        && this.transcriptPrompt === promptKey
        && sameTranscript(this.transcript, history);
      if (!reuse) {
        llm.resetConversation(JSON.stringify(history), systemPrompt);
        this.transcript = null;
      }
      this.transcriptPrompt = promptKey;

      const startTime = Date.now();
      try {
        await llm.execute(
          parts,
          (token) => {
            //drop chunks after an abort
            if (aborted || !token) return;
            onChunk(token);
          },
          { thinking: toThinkingOptions(options?.think) }
        );
      } catch (e) {
        //engine state may be half written
        this.transcript = null;
        throw e;
      }

      if (!aborted) {
        //engine history includes the user and model turns
        this.transcript = llm.getHistory();
        const stats = llm.getStats();
        onMetrics?.({
          model: modelName,
          timeSec: (Date.now() - startTime) / 1000,
          tokens: stats.completionTokens,
          tokensPerSec: stats.tokensPerSecond,
        });
      } else {
        this.transcript = null;
      }
      return {};
    });

    try {
      return await Promise.race([run, abortedEarly]);
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  //single engine, work never overlaps
  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.pending.catch(() => {}).then(task);
    this.pending = next.then(() => {}, () => {});
    return next;
  }

  //load only on model change
  private ensureLoaded(modelName: string, multimodal: boolean, onProgress?: ProgressCallback): Promise<LiteRTLMInstance> {
    return this.enqueue(() => this.load(modelName, multimodal, onProgress));
  }

  private async load(modelName: string, multimodal: boolean, onProgress?: ProgressCallback): Promise<LiteRTLMInstance> {
    if (!isProviderSupported('litert')) throw new Error('LiteRT-LM is not available on this platform');
    let model = getCatalogEntry(modelName);
    //backfill the cache size and build choices of old entries
    if (model?.url && (model.contextLength === undefined || model.variantsVersion !== VARIANTS_VERSION)) {
      model = (await fetchCatalogEntry(modelName).catch(() => null)) ?? model;
    }
    if (!model?.url) throw new Error(`Unknown LiteRT model: ${modelName}`);
    const entry = model;
    const variants = variantsOf(entry);
    const installed = variants.filter((variant) => isVariantDownloaded(entry, variant));
    const savedBackend = await getLiteRTBackend(modelName);
    const savedVariant = savedBackend
      ? variants.find((variant) => variant.backend === savedBackend)
      : undefined;
    const gpuCapable = hasLiteRTGpu();
    const installedChoice =
      (gpuCapable ? installed.find((variant) => variant.backend === 'gpu') : undefined) ??
      installed.find((variant) => variant.backend === 'cpu') ??
      installed[0];
    //saved choice wins when its build is on disk
    const savedFile = savedVariant?.file;
    const activeVariant =
      savedVariant && (installed.length === 0 || installed.some((variant) => variant.file === savedFile))
        ? savedVariant
        : installedChoice ??
          (gpuCapable ? variants.find((variant) => variant.backend === 'gpu') : undefined) ??
          defaultVariant(entry);
    //more than one build means the user picked one
    const pickedBuild = variants.length > 1 ? activeVariant.backend : null;
    const buildChoice = pickedBuild ?? '';
    model = variantEntry(entry, activeVariant);

    if (!this.llm) this.llm = createLLM();
    const llm = this.llm;
    const settings = Settings.getCached();
    const requestedContext = settings.litertContextLength || DEFAULT_CONTEXT_TOKENS;
    const threads = settings.litertThreads;

    //same bundle and effective settings keep the engine
    if (this.loadedModel === modelName && (this.loadedMultimodal || !multimodal)) {
      const contextTokens = Math.min(requestedContext, this.loadedContextCap || Infinity);
      //threads only change the cpu backend
      const threadKey = this.loadedBackend === 'cpu' && threads > 0 ? threads : '';
      const key = [model.file, contextTokens, settings.litertForceLoad, buildChoice, threadKey].join('|');
      if (key === this.loadedKey) return llm;
    }

    //free the previous engine first
    if (this.loadedModel) {
      this.loadedModel = null;
      this.loadedMultimodal = false;
      this.transcript = null;
      await llm.unload();
    }

    //weights first, retried loads skip reporting
    await downloadLiteRTModel(modelName, onProgress, activeVariant.file);

    const forceLoad = settings.litertForceLoad;
    const uri = localFile(model).uri;
    //bundle metadata picks the backend, name guessing is the fallback
    let info: Awaited<ReturnType<typeof inspectModel>> | null = null;
    try {
      info = await inspectModel(uri);
    } catch (e) {
      console.warn('[LiteRT] inspect failed:', e);
    }
    //picked build sets the backend, else the bundle decides
    let backend: Backend = pickedBuild ?? backendForFile(model.file);
    if (info) {
      const declared = info.backends?.text ?? [];
      //a bundle that cannot run gpu stays on cpu
      if (pickedBuild === 'gpu' && declared.length > 0 && !declared.some((b) => b === 'gpu')) {
        console.warn('[LiteRT] bundle does not declare gpu, using cpu');
        backend = 'cpu';
      } else if (!pickedBuild) {
        try {
          backend = recommendBackend(info, { device: getDeviceInfo() }).backend;
        } catch {
          backend = recommendBackend(info).backend;
        }
      }
    }
    //compiled cache cannot grow
    const contextCap = model.contextLength || info?.defaultContextTokens || 0;
    const configuredContext = Math.min(requestedContext, contextCap || Infinity);

    console.log(
      `[LiteRT] backend: ${backend} ` +
      `source=${pickedBuild ? 'picked build' : info ? 'bundle' : 'file name'}`
    );

    //gpu falls back to cpu when the driver fails
    const backends: Backend[] = backend === 'gpu' ? ['gpu', 'cpu'] : ['cpu'];

    //pre-flight memory check with fallback
    const contextCandidates = forceLoad
      ? [configuredContext]
      : [configuredContext, ...FALLBACK_CONTEXT_TOKENS.filter((c) => c < configuredContext)];

    //smaller context cannot fix oversized weights
    const floorContext = contextCandidates[contextCandidates.length - 1];
    let lastError: unknown = null;

    for (const attemptBackend of backends) {
      //a new backend after a failure
      if (attemptBackend !== backend) {
        console.warn(
          `[LiteRT] falling back to ${attemptBackend} backend: ` +
          `${lastError instanceof Error ? lastError.message : String(lastError)}`
        );
      }
      const floorEstimate = estimateMemory({
        modelFileSizeBytes: model.sizeBytes,
        availableMemoryBytes: llm.getMemoryUsage().availableMemoryBytes,
        config: { backend: attemptBackend, maxContextTokens: floorContext },
      });
      if (!forceLoad && floorEstimate.verdict === 'critical') {
        const detail =
          `not enough memory for ${getLiteRTModelLabel(modelName)}: ` +
          `${formatBytes(floorEstimate.totalEstimatedBytes)} needed at ${floorContext} tokens, ` +
          `${formatBytes(floorEstimate.availableBytes)} available`;
        console.warn(`[LiteRT] backend ${attemptBackend} skipped: ${detail}`);
        lastError = new Error(detail);
        continue;
      }

      for (const contextTokens of contextCandidates) {
        try {
          const memory = llm.getMemoryUsage();
          const estimate = estimateMemory({
            modelFileSizeBytes: model.sizeBytes,
            availableMemoryBytes: memory.availableMemoryBytes,
            config: { backend: attemptBackend, maxContextTokens: contextTokens },
          });
          console.log(
            `[LiteRT] pre-flight: verdict=${estimate.verdict} backend=${attemptBackend} ` +
            `model=${formatBytes(model.sizeBytes)} avail=${formatBytes(memory.availableMemoryBytes)} ` +
            `context=${contextTokens}`
          );
          if (estimate.verdict !== 'safe') {
            console.warn(`[LiteRT] recommendation: ${estimate.recommendation}`);
          }

          await llm.loadModel(uri, {
            backend: attemptBackend,
            multimodal,
            maxContextTokens: contextTokens,
            forceLoad,
            ...(attemptBackend === 'cpu' && threads > 0 ? { numThreads: threads } : {}),
          });

          //unload model before os kills process
          llm.setMemoryWarningCallback((level, usage) => {
            console.warn(`[LiteRT] memory warning: level=${level} avail=${formatBytes(usage.availableMemoryBytes)} rss=${formatBytes(usage.residentBytes)}`);
            if (level === 'critical' && this.loadedModel) {
              this.enqueue(async () => {
                if (!this.loadedModel) return;
                this.loadedModel = null;
                this.loadedMultimodal = false;
                this.transcript = null;
                await llm.unload();
              }).catch(() => {});
            }
          });

          //threads only change the cpu backend
          const threadKey = attemptBackend === 'cpu' && threads > 0 ? threads : '';
          //file, effective context or settings rebuild the engine
          this.loadedKey = [model.file, configuredContext, forceLoad, buildChoice, threadKey].join('|');
          this.loadedModel = modelName;
          this.loadedMultimodal = multimodal;
          this.loadedBackend = attemptBackend;
          this.loadedContextCap = contextCap;
          this.transcript = null;
          console.log(`[LiteRT] loaded: ${modelName} context=${contextTokens} backend=${attemptBackend} multimodal=${multimodal}`);
          return llm;
        } catch (e) {
          if (isMemoryError(e)) {
            console.warn(
              `[LiteRT] backend ${attemptBackend} memory error at context=${contextTokens}: ` +
              `verdict=${e.estimate.verdict} recommendation=${e.estimate.recommendation}`
            );
            lastError = e;
            if (forceLoad) break;
            continue;
          }
          //any loadModel error retries on the next backend (gpu -> cpu)
          console.warn(
            `[LiteRT] backend ${attemptBackend} load failed at context=${contextTokens}: ` +
            `${e instanceof Error ? e.message : String(e)}`
          );
          lastError = e;
          break;
        }
      }
    }

    throw lastError ?? new Error('LiteRT model load failed: insufficient memory');
  }
}
