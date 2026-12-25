import { Directory, DownloadPauseState, DownloadTask, File, Paths } from 'expo-file-system';
import * as Device from 'expo-device';
import { AppState, DeviceEventEmitter, Platform } from 'react-native';
import {
  initLlama,
  loadLlamaModelInfo,
  type LlamaContext,
  type RNLlamaMessagePart,
  type RNLlamaOAICompatibleMessage,
  type TokenData,
} from 'llama.rn';
import { t } from '../../../i18n';
import { MessageMetrics } from '../../db/DatabaseService';
import { AppEvents } from '../../events';
import { NotificationService } from '../../notifications/NotificationService';
import { Settings } from '../../settings/SettingsService';
import { sendMessageWithToolPrompt } from '../tools/fallbackToolCall';
import { ToolCall, ToolDefinition } from '../tools/ITool';
import {
  CatalogEntry,
  fetchCatalogEntry,
  formatBytes,
  formatMultiQuantLabel,
  getCatalogEntry,
  hydrateLlamaCatalog,
  listCatalogEntries,
  resolveCatalogVariant,
  setModelContextCap,
} from './huggingFaceCatalog';
import { IAIProvider } from './IAIProvider';
import { getCapabilityOverride, isProviderSupported } from './sources';
import { setModelLoading } from '../modelLoading';

const DEFAULT_CONTEXT_TOKENS = 8192;
const FALLBACK_CONTEXT_TOKENS = [8192, 4096, 2048, 1024];

//documents survive ios cache eviction
const MODELS_DIR = 'llama-models';
const PENDING_KEY = 'llama_pending_download';
const LOADING_MODEL_KEY = 'llama_loading_model';
const OLD_MODELS_DIR = 'litert-models';
const OLD_CATALOG_KEY = 'litert_catalog';
const OLD_PENDING_KEY = 'litert_pending_download';
const LEGACY_MODELS_KEY = 'litert_legacy_models';

type LegacyModelEntry = { id: string; label: string };
let legacyModels: LegacyModelEntry[] = [];
let legacyHydrated = false;
let legacyHydrating: Promise<void> | null = null;

function fallbackLegacyLabel(repoId: string): string {
  return (repoId.split('/').pop() ?? repoId).replace(/[-_.]?(litert(-|_)?lm|gguf)$/i, '');
}

function normalizeModelLabel(label: string): string {
  return label.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function persistLegacyModels(): void {
  Settings.setLocal(LEGACY_MODELS_KEY, JSON.stringify(legacyModels)).catch(() => {});
}

//migrate old litertlm models once
export async function hydrateLegacyLiteRTModels(): Promise<void> {
  if (legacyHydrated) return;
  if (legacyHydrating) return legacyHydrating;
  legacyHydrating = (async () => {
    try {
      const found = new Map<string, LegacyModelEntry>();
      const savedRaw = await Settings.getLocal(LEGACY_MODELS_KEY).catch(() => null);
      if (savedRaw) {
        try {
          const saved = JSON.parse(savedRaw);
          if (Array.isArray(saved)) {
            for (const item of saved) {
              if (item && typeof item.id === 'string' && typeof item.label === 'string') {
                found.set(item.id, { id: item.id, label: item.label });
              }
            }
          }
        } catch {
          //ignore corrupt legacy list
        }
      }

      const oldDir = new Directory(Paths.document, OLD_MODELS_DIR);
      const oldCatalogRaw = await Settings.getLocal(OLD_CATALOG_KEY).catch(() => null);
      const oldPending = (await Settings.getLocal(OLD_PENDING_KEY).catch(() => null))?.trim() ?? '';
      let migrated = false;

      if (oldDir.exists) {
        migrated = true;
        if (oldCatalogRaw) {
          try {
            const parsed = JSON.parse(oldCatalogRaw) as {
              entries?: Record<string, { repoId?: string; file?: string; sizeBytes?: number; label?: string }>;
            };
            const entries = parsed?.entries && typeof parsed.entries === 'object' ? Object.values(parsed.entries) : [];
            for (const entry of entries) {
              if (entry?.repoId && entry.file && entry.repoId !== oldPending) {
                const oldName = `${entry.repoId.replace(/\//g, '__')}__${entry.file}`;
                const oldFile = new File(oldDir, oldName);
                if (oldFile.exists && (!entry.sizeBytes || localSize(oldFile) === entry.sizeBytes)) {
                  found.set(entry.repoId, {
                    id: entry.repoId,
                    label: entry.label || fallbackLegacyLabel(entry.repoId),
                  });
                }
              }
            }
          } catch {
            //ignore corrupt old catalog
          }
        }

        try {
          for (const item of oldDir.list()) {
            const filename = decodeURIComponent(item.uri.split('/').filter(Boolean).pop() ?? '');
            if (/\.litertlm$/i.test(filename)) {
              const parts = filename.split('__');
              if (parts.length >= 3) {
                const repoId = `${parts[0]}/${parts[1]}`;
                if (repoId !== oldPending && !found.has(repoId)) {
                  found.set(repoId, { id: repoId, label: fallbackLegacyLabel(repoId) });
                }
              }
            }
          }
        } catch {
          //ignore unreadable old dir listing
        }

        try {
          oldDir.delete();
        } catch (e) {
          console.warn('[Llama] could not remove old litert dir:', e);
        }
      }

      if (oldCatalogRaw || oldPending) {
        migrated = true;
        await Settings.setLocal(OLD_CATALOG_KEY, '').catch(() => {});
        await Settings.setLocal(OLD_PENDING_KEY, '').catch(() => {});
      }

      legacyModels = Array.from(found.values());
      legacyHydrated = true;
      if (migrated) persistLegacyModels();
    } finally {
      legacyHydrating = null;
    }
  })();
  return legacyHydrating;
}

export function isLegacyLiteRTModel(modelName: string): boolean {
  return legacyModels.some((m) => m.id === modelName) && !isLlamaModelDownloaded(modelName);
}

export function legacySearchQuery(modelName: string): string {
  const raw = getCatalogEntry(modelName)?.label
    ?? legacyModels.find((m) => m.id === modelName)?.label
    ?? (modelName.split('/').pop() || modelName);
  return raw
    .replace(/[-_.]?(litert(-|_)?lm|gguf)$/i, '')
    .replace(/[-_](int4|int8|fp16|bf16|gpu|cpu|q[48](?:_ekv\d+)?|ekv\d+|multi[-_]prefill[-_]seq.*)$/i, '')
    .replace(/^(gemma|llama|phi|granite|falcon)(\d)/i, '$1-$2')
    .trim();
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

type ChatMessage = { role: string; content: string; images?: string[]; tool_calls?: any[] };
type DownloadPart = { url: string; file: File; sizeBytes: number };

const activeProviders = new Set<LlamaProvider>();

function unloadActiveModelIf(modelName: string) {
  for (const provider of activeProviders) {
    provider.unloadIfLoaded(modelName);
  }
}

function modelsDirectory(): Directory {
  return new Directory(Paths.document, MODELS_DIR);
}

function localFileFor(repoId: string, remotePath: string): File {
  //remote paths must stay in models dir
  const segments = remotePath.split('/');
  if (!remotePath || remotePath.includes('\\') || remotePath.startsWith('/')
    || segments.some((s) => s === '' || s === '.' || s === '..')) {
    throw new Error(`Invalid model file name: ${remotePath}`);
  }
  //repo id keeps filenames unique
  const name = `${repoId.replace(/\//g, '__')}__${remotePath.replace(/\//g, '__')}`;
  return new File(modelsDirectory(), name);
}

function mainExpectedSize(entry: CatalogEntry): number {
  return entry.modelSizeBytes ?? (entry.sizeBytes - (entry.mmprojSizeBytes ?? 0));
}

//shorter file means resumable transfer
function localSize(file: File): number {
  try {
    return file.exists ? (file.size ?? 0) : 0;
  } catch {
    return 0;
  }
}

//multiple quants of one repo encode repoId::file
function parseModelKey(modelName: string): { repoId: string; file?: string } {
  const sep = modelName.indexOf('::');
  if (sep < 0) return { repoId: modelName };
  return { repoId: modelName.slice(0, sep), file: modelName.slice(sep + 2) || undefined };
}

export function getLlamaModelLabel(modelName: string): string {
  const { repoId, file } = parseModelKey(modelName);
  if (file) return formatMultiQuantLabel(repoId, file);
  return getCatalogEntry(repoId)?.label ?? legacyModels.find((m) => m.id === modelName)?.label ?? modelName;
}

export type LlamaModelInfo = { id: string; label: string; sizeStr: string; legacy?: boolean };

function installedVariantsFor(entry: CatalogEntry): { file: string; size: number }[] {
  const candidates = entry.files?.length
    ? entry.files
    : [{ file: entry.file, size: mainExpectedSize(entry) }];
  return candidates.filter((v) => isLlamaFileDownloaded(entry.repoId, v.file));
}

export function getInstalledLlamaModels(): LlamaModelInfo[] {
  const installed: LlamaModelInfo[] = [];
  for (const entry of listCatalogEntries()) {
    const found = installedVariantsFor(entry);
    if (found.length === 0) continue;
    const mmprojSize = entry.mmprojSizeBytes ?? 0;
    if (found.length === 1) {
      const only = found[0];
      installed.push({
        id: entry.repoId,
        label: entry.label,
        sizeStr: formatBytes(only.size + mmprojSize),
      });
    } else {
      for (const variant of found) {
        installed.push({
          id: `${entry.repoId}::${variant.file}`,
          label: formatMultiQuantLabel(entry.repoId, variant.file),
          sizeStr: formatBytes(variant.size + mmprojSize),
        });
      }
    }
  }
  const downloadedIds = new Set(installed.map((m) => m.id));
  const downloadedLabels = new Set(installed.map((m) => normalizeModelLabel(m.label)));
  for (const legacy of legacyModels) {
    if (!downloadedIds.has(legacy.id) && !downloadedLabels.has(normalizeModelLabel(legacy.label))) {
      installed.push({ id: legacy.id, label: legacy.label, sizeStr: '', legacy: true });
    }
  }
  return installed;
}

export function isLlamaModel(modelName: string): boolean {
  return !!getCatalogEntry(parseModelKey(modelName).repoId) || isLegacyLiteRTModel(modelName);
}

//filesystem read safe while rendering
export function isLlamaFileDownloaded(repoId: string, file: string): boolean {
  const entry = getCatalogEntry(repoId);
  if (!entry?.url || !isProviderSupported('llama')) return false;
  const resolved = resolveCatalogVariant(entry, file);
  if (localSize(localFileFor(repoId, resolved.file)) !== mainExpectedSize(resolved)) return false;
  if (resolved.mmprojFile && resolved.mmprojSizeBytes) {
    return localSize(localFileFor(repoId, resolved.mmprojFile)) === resolved.mmprojSizeBytes;
  }
  return true;
}

export function getInstalledLlamaFiles(repoId: string): Set<string> {
  const files = new Set<string>();
  const entry = getCatalogEntry(repoId);
  if (!entry?.url || !isProviderSupported('llama')) return files;
  const candidates = entry.files?.length ? entry.files : [{ file: entry.file, size: mainExpectedSize(entry) }];
  for (const variant of candidates) {
    if (isLlamaFileDownloaded(repoId, variant.file)) files.add(variant.file);
  }
  return files;
}

export function isLlamaModelDownloaded(modelName: string): boolean {
  const { repoId, file } = parseModelKey(modelName);
  if (file) return isLlamaFileDownloaded(repoId, file);
  return getInstalledLlamaFiles(repoId).size > 0;
}

export function deleteLlamaModel(modelName: string): void {
  const wasLegacy = legacyModels.some((m) => m.id === modelName);
  if (wasLegacy) {
    legacyModels = legacyModels.filter((m) => m.id !== modelName);
    persistLegacyModels();
  }
  const { repoId, file } = parseModelKey(modelName);
  const entry = getCatalogEntry(repoId);
  if (!entry?.url && !wasLegacy) throw new Error('Unknown model: ' + modelName);
  if (entry?.url) {
    unloadActiveModelIf(modelName);
    const resolved = resolveCatalogVariant(entry, file);
    const mainFile = localFileFor(entry.repoId, resolved.file);
    if (mainFile.exists) mainFile.delete();
    if (entry.mmprojFile && getInstalledLlamaFiles(repoId).size === 0) {
      const mmproj = localFileFor(entry.repoId, entry.mmprojFile);
      if (mmproj.exists) mmproj.delete();
    }
  }
  DeviceEventEmitter.emit(AppEvents.settingsChanged);
}

type ProgressCallback = (progress: number, etaSeconds: number, speedStr: string, sizeStr: string) => void;

function createDownloadReporter(modelName: string, model: CatalogEntry, onProgress?: ProgressCallback) {
  const id = `llama-${modelName}`;
  const title = getLlamaModelLabel(modelName);
  const pending = t('download.starting');
  let started = false;
  let lastBytes = 0;
  let lastTime = Date.now();
  let speed = 0;

  const report = (received: number) => {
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
    const etaSeconds = speed > 0 ? Math.max((model.sizeBytes - received) / speed, 0) : 0;
    const sizeStr = `${formatBytes(received)} / ${formatBytes(model.sizeBytes)}`;
    const speedStr = speed > 0 ? `${formatBytes(speed)}/s` : pending;
    onProgress?.(ratio, etaSeconds, speedStr, sizeStr);
    NotificationService.displayDownloadProgress(id, title, ratio, etaSeconds, speedStr, sizeStr);
  };

  //foreground service before first chunk
  const start = async (resumedFrom = 0) => {
    started = true;
    lastBytes = resumedFrom;
    lastTime = Date.now();
    const ratio = model.sizeBytes > 0 ? resumedFrom / model.sizeBytes : 0;
    const sizeStr = `${formatBytes(resumedFrom)} / ${formatBytes(model.sizeBytes)}`;
    onProgress?.(ratio, 0, pending, sizeStr);
    await NotificationService.displayDownloadProgress(id, title, ratio, 0, pending, sizeStr);
  };

  //cached models leave tray alone
  const settle = async (succeeded: boolean) => {
    if (!started) return;
    if (succeeded) await NotificationService.displayDownloadFinished(id, title);
    else await NotificationService.cancelNotification(id);
  };

  return { start, report, settle };
}

export type LlamaDownloadSnapshot = { progress: number; etaSeconds: number; speedStr: string; sizeStr: string };
type LlamaDownloadListener = (modelId: string, snapshot: LlamaDownloadSnapshot | null) => void;

const activeDownloads = new Map<string, Promise<void>>();
const lastProgress = new Map<string, LlamaDownloadSnapshot>();
const downloadListeners = new Set<LlamaDownloadListener>();

export function subscribeLlamaDownload(listener: LlamaDownloadListener): () => void {
  downloadListeners.add(listener);
  return () => { downloadListeners.delete(listener); };
}

export function getLlamaDownloadSnapshot(modelName: string): LlamaDownloadSnapshot | null {
  return lastProgress.get(modelName) ?? null;
}

function broadcastLlamaDownload(modelId: string, snapshot: LlamaDownloadSnapshot | null) {
  if (snapshot) lastProgress.set(modelId, snapshot);
  else lastProgress.delete(modelId);
  downloadListeners.forEach((l) => l(modelId, snapshot));
}

const activeTasks = new Map<string, DownloadTask>();

export class LlamaDownloadCancelled extends Error {
  constructor() {
    super('cancelled');
    this.name = 'LlamaDownloadCancelled';
  }
}

//android resumes from disk file
//ios restarts because resume data opaque
function resumeStateFor(url: string, sizeBytes: number, file: File): DownloadPauseState | null {
  if (Platform.OS !== 'android') return null;
  const done = localSize(file);
  if (done <= 0 || done >= sizeBytes) return null;
  return { url, fileUri: file.uri, isDirectory: false, resumeData: String(done) };
}

async function setPendingDownload(modelName: string | null): Promise<void> {
  try {
    await Settings.setLocal(PENDING_KEY, modelName ?? '');
  } catch (error) {
    console.warn('[Llama] could not record pending download:', error);
  }
}

export async function getPendingLlamaDownload(): Promise<string | null> {
  try {
    const stored = (await Settings.getLocal(PENDING_KEY))?.trim();
    if (!stored) return null;
    const { repoId, file } = parseModelKey(stored);
    const entry = getCatalogEntry(repoId);
    if (!entry?.url || (file ? isLlamaFileDownloaded(repoId, file) : isLlamaModelDownloaded(repoId))) return null;
    return stored;
  } catch {
    return null;
  }
}

export function cancelLlamaDownload(modelName: string): void {
  activeTasks.get(modelName)?.cancel();
}

export async function downloadLlamaModel(
  modelName: string,
  onProgress?: ProgressCallback,
  file?: string,
): Promise<void> {
  const parsed = parseModelKey(modelName);
  const base = getCatalogEntry(parsed.repoId);
  if (!base?.url) throw new Error(`Unknown model: ${modelName}`);
  if (!isProviderSupported('llama')) throw new Error('Local inference is not available on this platform');
  const model = resolveCatalogVariant(base, file ?? parsed.file);
  if (isLlamaFileDownloaded(model.repoId, model.file)) return;

  //second callers ride same transfer
  const existing = activeDownloads.get(modelName);
  if (existing) {
    if (!onProgress) return existing;
    const unsubscribe = subscribeLlamaDownload((id, snapshot) => {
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

  const parts: DownloadPart[] = [];
  if (model.mmprojFile && model.mmprojUrl && model.mmprojSizeBytes) {
    parts.push({
      url: model.mmprojUrl,
      file: localFileFor(model.repoId, model.mmprojFile),
      sizeBytes: model.mmprojSizeBytes,
    });
  }
  parts.push({
    url: model.url,
    file: localFileFor(model.repoId, model.file),
    sizeBytes: mainExpectedSize(model),
  });

  let initialDone = 0;
  for (const part of parts) {
    const size = localSize(part.file);
    //oversized file is broken
    if (size > part.sizeBytes) {
      part.file.delete();
    } else if (size === part.sizeBytes) {
      initialDone += size;
    } else if (size > 0) {
      if (Platform.OS === 'android') initialDone += size;
      else part.file.delete();
    }
  }

  const reporter = createDownloadReporter(modelName, model, (progress, etaSeconds, speedStr, sizeStr) => {
    onProgress?.(progress, etaSeconds, speedStr, sizeStr);
    broadcastLlamaDownload(modelName, { progress, etaSeconds, speedStr, sizeStr });
  });

  const download = (async () => {
    await reporter.start(initialDone);
    await setPendingDownload(modelName);
    let completedBefore = 0;
    for (const part of parts) {
      if (localSize(part.file) === part.sizeBytes) {
        completedBefore += part.sizeBytes;
        continue;
      }
      const resumeState = resumeStateFor(part.url, part.sizeBytes, part.file);
      if (!resumeState && part.file.exists) part.file.delete();
      //ios hands int64 back as bigint
      const options = {
        onProgress: (p: { bytesWritten: number }) => reporter.report(completedBefore + Number(p.bytesWritten)),
      };
      const task = resumeState
        ? DownloadTask.fromSavable(resumeState, options)
        : new DownloadTask(part.url, part.file, options);
      activeTasks.set(modelName, task);
      try {
        await (resumeState ? task.resumeAsync() : task.downloadAsync());
      } catch (e) {
        await reporter.settle(false);
        if (task.state === 'cancelled') throw new LlamaDownloadCancelled();
        throw e;
      } finally {
        if (activeTasks.get(modelName) === task) activeTasks.delete(modelName);
        task.release();
      }
      completedBefore += part.sizeBytes;
    }
    await reporter.settle(true);
  })();

  activeDownloads.set(modelName, download);
  try {
    await download;
    await setPendingDownload(null);
    const targetLabel = normalizeModelLabel(model.label);
    if (legacyModels.some((m) => m.id === modelName || normalizeModelLabel(m.label) === targetLabel)) {
      legacyModels = legacyModels.filter((m) => m.id !== modelName && normalizeModelLabel(m.label) !== targetLabel);
      persistLegacyModels();
    }
  } catch (e) {
    if (e instanceof LlamaDownloadCancelled) {
      await setPendingDownload(null);
      for (const part of parts) {
        if (part.file.exists) part.file.delete();
      }
    }
    throw e;
  } finally {
    activeTasks.delete(modelName);
    activeDownloads.delete(modelName);
    broadcastLlamaDownload(modelName, null);
  }
}

//first twelve bytes of base64 payload
function headerBytes(b64: string): string {
  let value = 0;
  let bits = 0;
  let out = '';
  for (const ch of b64.slice(0, 16)) {
    const idx = BASE64_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = ((value << 6) | idx) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((value >> bits) & 0xff);
    }
  }
  return out;
}

function mediaDataUri(raw: string): string {
  if (raw.startsWith('data:')) return raw;
  if (raw.startsWith('iVBOR')) return `data:image/png;base64,${raw}`;
  if (raw.startsWith('R0lGOD')) return `data:image/gif;base64,${raw}`;
  if (raw.startsWith('UklGR')) return `data:image/webp;base64,${raw}`;
  const head = headerBytes(raw);
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WAVE') return `data:audio/wav;base64,${raw}`;
  if (head.startsWith('ID3') || (head.charCodeAt(0) === 0xff && (head.charCodeAt(1) & 0xe0) === 0xe0)) {
    return `data:audio/mp3;base64,${raw}`;
  }
  if (head.slice(4, 8) === 'ftyp') return `data:video/mp4;base64,${raw}`;
  if (head.slice(0, 4) === String.fromCharCode(0x1a, 0x45, 0xdf, 0xa3)) {
    return `data:video/webm;base64,${raw}`;
  }
  return `data:image/jpeg;base64,${raw}`;
}

function toLlamaMessages(
  systemPrompt: string,
  messages: ChatMessage[],
  allowMedia: boolean,
  nativeTools: boolean,
): RNLlamaOAICompatibleMessage[] {
  const out: RNLlamaOAICompatibleMessage[] = [{ role: 'system', content: systemPrompt }];
  let pendingIds: string[] = [];
  messages.forEach((m, i) => {
    if (m.role === 'assistant' && nativeTools && m.tool_calls?.length) {
      pendingIds = m.tool_calls.map((tc, j) => tc.id ?? `call${String(i * 10 + j).padStart(5, '0')}`);
      out.push({
        role: 'assistant',
        content: m.content || '',
        tool_calls: m.tool_calls.map((tc, j) => ({
          id: pendingIds[j],
          type: 'function',
          function: {
            name: tc.function.name,
            arguments: typeof tc.function.arguments === 'string'
              ? tc.function.arguments
              : JSON.stringify(tc.function.arguments ?? {}),
          },
        })),
      } as unknown as RNLlamaOAICompatibleMessage);
      return;
    }
    if (m.role === 'tool') {
      const id = nativeTools ? pendingIds.shift() : undefined;
      out.push(
        id
          ? ({ role: 'tool', tool_call_id: id, content: m.content } as unknown as RNLlamaOAICompatibleMessage)
          : { role: 'user', content: `[Tool Result]\n${m.content}` }
      );
      return;
    }
    if (m.role === 'assistant' && !m.content?.trim()) return;
    if (!allowMedia || !m.images?.length) {
      out.push({ role: m.role, content: m.content });
      return;
    }
    const parts: RNLlamaMessagePart[] = [];
    if (m.content) parts.push({ type: 'text', text: m.content });
    for (const img of m.images) {
      //mtmd decodes image audio video uris
      if (img) parts.push({ type: 'image_url', image_url: { url: mediaDataUri(img) } });
    }
    out.push({ role: m.role, content: parts });
  });
  return out;
}

function parseArguments(raw: string): Record<string, any> {
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    console.warn('[Llama] unreadable tool arguments:', raw.slice(0, 200));
    return {};
  }
}

function estimateNeededBytes(modelSizeBytes: number, ctxTokens: number, avoidRepack = false): number {
  //mmap avoids full weight copy
  const weightRam = avoidRepack
    ? Math.min(modelSizeBytes * 0.25, 1.5 * 1024 * 1024 * 1024)
    : modelSizeBytes;
  return weightRam + 256 * 1024 * 1024 + ctxTokens * 64 * 1024;
}

//shaped like fetch abort
function abortError(): Error {
  const error = new Error('aborted');
  error.name = 'AbortError';
  return error;
}

function trimSentence(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const first = clean.split(/(?<=[.!?])\s/)[0] ?? clean;
  return first.length > maxLen ? first.slice(0, maxLen - 1).trimEnd() + '…' : first;
}

//shrink tool schemas to speed local prefill
function compactToolsForLocal(tools: ToolDefinition[]): ToolDefinition[] {
  return tools.map((tool) => {
    const props = tool.function.parameters?.properties;
    const compactProps: Record<string, any> | undefined = props
      ? Object.fromEntries(
          Object.entries(props).map(([k, v]: [string, any]) => {
            if (!v || typeof v !== 'object') return [k, v];
            const next: Record<string, any> = { type: v.type };
            if (v.enum) next.enum = v.enum;
            if (v.items) next.items = v.items;
            if (typeof v.description === 'string' && v.description.trim()) {
              next.description = trimSentence(v.description, 48);
            }
            return [k, next];
          }),
        )
      : undefined;
    return {
      type: tool.type,
      function: {
        name: tool.function.name,
        description: trimSentence(tool.function.description || '', 80),
        parameters: {
          ...tool.function.parameters,
          ...(compactProps ? { properties: compactProps } : {}),
        },
      },
    };
  });
}

export class LlamaProvider implements IAIProvider {
  private ctx: LlamaContext | null = null;
  private loadedModel: string | null = null;
  private loadedKey = '';
  private loadedMultimodal = false;
  private lastConvSignature = '';
  private generating = false;
  private rejectsTools = new Set<string>();
  //engine work runs one at time
  private pending: Promise<unknown> = Promise.resolve();

  constructor() {
    activeProviders.add(this);
    try {
      AppState.addEventListener?.('memoryWarning', () => {
        if (!this.generating && this.ctx) {
          this.enqueue(() => this.unload()).catch(() => {});
        }
      });
    } catch {
      //appstate optional outside react native
    }
  }

  async isAvailable(): Promise<boolean> {
    return isProviderSupported('llama');
  }

  async getAvailableModels(): Promise<string[]> {
    if (!isProviderSupported('llama')) return [];
    await Promise.all([hydrateLlamaCatalog(), hydrateLegacyLiteRTModels()]);
    return getInstalledLlamaModels().map((model) => model.id);
  }

  async getModelCapabilities(modelName: string): Promise<string[]> {
    if (!isProviderSupported('llama')) return [];
    return getCatalogEntry(parseModelKey(modelName).repoId)?.capabilities ?? [];
  }

  async preloadModel(modelName: string): Promise<void> {
    await Promise.all([hydrateLlamaCatalog(), hydrateLegacyLiteRTModels()]);
    if (isLegacyLiteRTModel(modelName)) return;
    if (!isLlamaModelDownloaded(modelName)) return;
    try {
      const crashedModel = (await Settings.getLocal(LOADING_MODEL_KEY).catch(() => null))?.trim();
      if (crashedModel === modelName) {
        console.warn('[Llama] skipping preload after previous native crash:', modelName);
        return;
      }
      await this.ensureLoaded(modelName, false);
    } catch (e) {
      console.warn('[Llama] preloadModel error:', e);
    }
  }

  async downloadService(modelName: string, onProgress?: ProgressCallback): Promise<void> {
    await downloadLlamaModel(modelName, onProgress);
  }

  unloadIfLoaded(modelName: string): void {
    if (this.loadedModel !== modelName) return;
    try {
      Promise.resolve(this.ctx?.stopCompletion()).catch(() => {});
    } catch {
      //context may already be released
    }
    this.enqueue(() => this.unload()).catch(() => {});
  }

  async sendMessage(
    modelName: string,
    systemPrompt: string,
    messages: ChatMessage[],
    onChunk: (chunk: string) => void,
    signal?: AbortSignal,
    options?: { think?: boolean | string; tools?: ToolDefinition[] },
    onMetrics?: (metrics: MessageMetrics) => void
  ): Promise<{ toolCalls?: ToolCall[]; content?: string }> {
    if (signal?.aborted) throw abortError();

    const tools = options?.tools ?? [];
    const hasMedia = messages.some((m) => (m.images?.length ?? 0) > 0);
    const modelCaps = getCapabilityOverride('llama', '', modelName) ?? getCatalogEntry(parseModelKey(modelName).repoId)?.capabilities ?? [];
    const wantThinking = Boolean(options?.think && options.think !== 'none' && modelCaps.includes('thinking'));
    const thinkingBudget = options?.think === 'low' ? 512 : 2048;

    let aborted = false;
    let rejectOnAbort: (error: Error) => void = () => {};
    const abortedEarly = new Promise<never>((_, reject) => { rejectOnAbort = reject; });
    const onAbort = () => {
      aborted = true;
      setModelLoading(null);
      try {
        Promise.resolve(this.ctx?.stopCompletion()).catch(() => {});
      } catch {
        //context may already be released
      }
      rejectOnAbort(abortError());
    };
    signal?.addEventListener('abort', onAbort);

    const run = this.enqueue(async (): Promise<{ toolCalls?: ToolCall[]; content?: string; fallbackToToolPrompt?: boolean }> => {
      const ctx = await this.load(modelName, hasMedia);
      if (aborted) return {};

      const jinja = ctx.model?.chatTemplates?.jinja;
      const canNativeTools = ctx.isJinjaSupported()
        && Boolean(jinja?.toolUseCaps?.tools || jinja?.defaultCaps?.tools)
        && !this.rejectsTools.has(modelName);
      if (tools.length > 0 && !canNativeTools) {
        return { fallbackToToolPrompt: true };
      }

      const nativeTools = tools.length > 0 && canNativeTools;
      const llamaMessages = toLlamaMessages(systemPrompt, messages, this.loadedMultimodal, nativeTools);

      //strip volatile timestamp for cache stability
      const stablePrompt = systemPrompt.replace(/^(?:- )?Current Date and Time:.*$/m, '');
      const convSignature = `${stablePrompt}\0${messages[0]?.role ?? ''}:${messages[0]?.content?.slice(0, 200) ?? ''}`;
      //clear recurrent state across different chats
      if (this.lastConvSignature && this.lastConvSignature !== convSignature) {
        await ctx.clearCache(false);
      }
      this.lastConvSignature = convSignature;

      let sentReasoning = 0;
      let sentContent = 0;
      let inThink = false;
      let accumulatedContent = '';
      let firstTokenAt = 0;
      const startTime = Date.now();

      const emitReasoning = (delta: string) => {
        if (!wantThinking || !delta) return;
        if (!inThink) {
          onChunk('<think>\n');
          inThink = true;
        }
        onChunk(delta);
      };

      const emitContent = (delta: string) => {
        if (!delta) return;
        if (inThink) {
          onChunk('\n</think>\n');
          inThink = false;
        }
        accumulatedContent += delta;
        onChunk(delta);
      };

      const onToken = (data: TokenData) => {
        if (aborted) return;
        if (!firstTokenAt && (data.token || data.reasoning_content || data.content)) {
          firstTokenAt = Date.now();
          setModelLoading(null);
        }
        if (data.accumulated_text !== undefined) {
          if (data.reasoning_content && data.reasoning_content.length > sentReasoning) {
            emitReasoning(data.reasoning_content.slice(sentReasoning));
            sentReasoning = data.reasoning_content.length;
          }
          if (data.content && data.content.length > sentContent) {
            emitContent(data.content.slice(sentContent));
            sentContent = data.content.length;
          }
        } else if (data.token) {
          emitContent(data.token);
        }
      };

      this.generating = true;
      //prefill has no progress callback
      setModelLoading({});
      let res;
      try {
        res = await ctx.completion(
          {
            messages: llamaMessages,
            jinja: ctx.isJinjaSupported(),
            enable_thinking: wantThinking,
            reasoning_format: ctx.isJinjaSupported() ? 'auto' : 'none',
            ...(wantThinking ? { thinking_budget_tokens: thinkingBudget } : {}),
            ...(nativeTools ? { tools: compactToolsForLocal(tools), tool_choice: 'auto' } : {}),
          },
          onToken,
        );
      } catch (e) {
        if (nativeTools && !firstTokenAt && !aborted) {
          console.warn('[Llama] native tool call failed:', e);
          this.rejectsTools.add(modelName);
          return { fallbackToToolPrompt: true };
        }
        throw e;
      } finally {
        this.generating = false;
        setModelLoading(null);
      }

      if (!aborted) {
        if (sentReasoning > 0 || sentContent > 0 || (res.tool_calls?.length ?? 0) > 0) {
          if (res.reasoning_content && res.reasoning_content.length > sentReasoning) {
            emitReasoning(res.reasoning_content.slice(sentReasoning));
          }
          if (res.content && res.content.length > sentContent) {
            emitContent(res.content.slice(sentContent));
          }
        } else if (accumulatedContent.length === 0) {
          if (res.reasoning_content) emitReasoning(res.reasoning_content);
          emitContent(res.content || res.text || '');
        }
        if (inThink) {
          onChunk('\n</think>\n');
          inThink = false;
        }

        const predicted = res.tokens_predicted || res.timings?.predicted_n || 0;
        const contextTokens = res.tokens_cached
          || ((res.timings?.prompt_n ?? res.tokens_evaluated ?? 0) + (res.timings?.cache_n ?? 0) + predicted);
        let tokensPerSec: number | undefined;
        if (res.timings?.predicted_per_second && res.timings.predicted_per_second > 0) {
          tokensPerSec = res.timings.predicted_per_second;
        } else if (res.timings?.predicted_ms && res.timings.predicted_ms > 0 && predicted > 0) {
          tokensPerSec = predicted / (res.timings.predicted_ms / 1000);
        } else if (firstTokenAt && predicted > 0) {
          const genSec = Math.max((Date.now() - firstTokenAt) / 1000, 0.01);
          tokensPerSec = predicted / genSec;
        }
        console.log(
          `[Llama] done: ${modelName} prompt=${res.timings?.prompt_n ?? res.tokens_evaluated ?? 0} cached=${res.timings?.cache_n ?? res.tokens_cached ?? 0} pp=${(res.timings?.prompt_per_second ?? 0).toFixed(1)}t/s pred=${predicted} tg=${(tokensPerSec ?? 0).toFixed(1)}t/s ttft=${firstTokenAt ? ((firstTokenAt - startTime) / 1000).toFixed(2) : '-'}s`
        );
        onMetrics?.({
          model: modelName,
          timeSec: (Date.now() - startTime) / 1000,
          ttftSec: firstTokenAt ? (firstTokenAt - startTime) / 1000 : undefined,
          tokens: predicted || undefined,
          tokensPerSec,
          contextTokens: contextTokens > 0 ? contextTokens : undefined,
        });
      }

      const toolCalls: ToolCall[] = (res.tool_calls ?? []).map((tc) => ({
        id: tc.id,
        function: {
          name: tc.function.name,
          arguments: parseArguments(tc.function.arguments),
        },
      }));
      return {
        content: accumulatedContent.trim(),
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      };
    });

    let result: { toolCalls?: ToolCall[]; content?: string; fallbackToToolPrompt?: boolean };
    try {
      result = await Promise.race([run, abortedEarly]);
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }

    //run outside enqueue to prevent deadlock
    if (result.fallbackToToolPrompt) {
      return sendMessageWithToolPrompt(
        this,
        modelName,
        systemPrompt,
        messages,
        onChunk,
        signal,
        { think: options?.think },
        tools,
      );
    }
    return { content: result.content, toolCalls: result.toolCalls };
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.pending.catch(() => {}).then(task);
    this.pending = next.then(() => {}, () => {});
    return next;
  }

  private ensureLoaded(modelName: string, multimodal: boolean, onProgress?: ProgressCallback): Promise<LlamaContext> {
    return this.enqueue(() => this.load(modelName, multimodal, onProgress));
  }

  private async unload(): Promise<void> {
    const prev = this.ctx;
    this.ctx = null;
    this.loadedModel = null;
    this.loadedKey = '';
    this.loadedMultimodal = false;
    this.lastConvSignature = '';
    if (prev) await prev.release().catch(() => {});
  }

  private async load(modelName: string, multimodal: boolean, onProgress?: ProgressCallback): Promise<LlamaContext> {
    if (!isProviderSupported('llama')) throw new Error('Local inference is not available on this platform');
    await hydrateLegacyLiteRTModels();
    if (isLegacyLiteRTModel(modelName)) throw new Error('LEGACY_LITERT_MODEL');
    const { repoId, file } = parseModelKey(modelName);
    let model = getCatalogEntry(repoId);
    if (model?.url && model.contextLength === undefined) {
      model = (await fetchCatalogEntry(repoId).catch(() => null)) ?? model;
    }
    if (!model?.url) throw new Error(`Unknown model: ${modelName}`);
    model = resolveCatalogVariant(model, file);

    const settings = Settings.getCached();
    const needMultimodal = multimodal && !!model.mmprojFile;
    const loadKey = [model.file, model.mmprojFile ?? '', settings.llamaContextLength, settings.llamaForceLoad].join('|');
    if (this.ctx && this.loadedModel === modelName && this.loadedKey === loadKey && (this.loadedMultimodal || !needMultimodal)) {
      return this.ctx;
    }

    if (this.ctx) await this.unload();

    await downloadLlamaModel(repoId, onProgress, model.file);

    const mainFile = localFileFor(model.repoId, model.file);
    try {
      const info = await loadLlamaModelInfo(mainFile.uri) as Record<string, unknown>;
      if (info && typeof info === 'object') {
        for (const [k, v] of Object.entries(info)) {
          if (k.endsWith('.context_length')) {
            const n = Number(v);
            if (Number.isFinite(n) && n > 0) {
              if (n !== model.contextLength) {
                model.contextLength = n;
                setModelContextCap(repoId, n);
              }
              break;
            }
          }
        }
      }
    } catch {
      //gguf metadata read is optional
    }

    const forceLoad = settings.llamaForceLoad;
    const configuredContext = Math.min(
      settings.llamaContextLength || DEFAULT_CONTEXT_TOKENS,
      model.contextLength || Infinity,
    );
    const contextCandidates = forceLoad
      ? [configuredContext]
      : [configuredContext, ...FALLBACK_CONTEXT_TOKENS.filter((c) => c < configuredContext)];

    const totalMemory = Device.totalMemory;
    const avoidRepack = Boolean(totalMemory && model.sizeBytes > totalMemory * 0.35);
    const floorContext = contextCandidates[contextCandidates.length - 1];
    if (!forceLoad && totalMemory && estimateNeededBytes(model.sizeBytes, floorContext, avoidRepack) > totalMemory * 0.85) {
      throw new Error('not enough memory for ' + getLlamaModelLabel(modelName));
    }

    let lastError: unknown = null;
    await Settings.setLocal(LOADING_MODEL_KEY, modelName).catch(() => {});
    try {
      setModelLoading({ progress: 0 });
      for (const contextTokens of contextCandidates) {
        if (
          !forceLoad
          && totalMemory
          && contextTokens !== floorContext
          && estimateNeededBytes(model.sizeBytes, contextTokens, avoidRepack) > totalMemory * 0.85
        ) {
          continue;
        }

        const androidThreads = Platform.OS === 'android' && (!totalMemory || totalMemory >= 7.5e9) ? 6 : undefined;
        const tryInit = (useGpu: boolean) => initLlama(
          {
            model: mainFile.uri,
            n_ctx: contextTokens,
            n_batch: 512,
            n_ubatch: 256,
            n_gpu_layers: useGpu ? 99 : 0,
            no_gpu_devices: !useGpu,
            flash_attn_type: useGpu ? 'auto' : 'off',
            cache_type_k: 'q8_0',
            cache_type_v: 'q8_0',
            use_mmap: true,
            use_mlock: false,
            no_extra_bufts: avoidRepack,
            lazy_mode: 'auto',
            ctx_shift: !needMultimodal,
            ...(androidThreads ? { n_threads: androidThreads } : {}),
          },
          (p) => setModelLoading({ progress: Math.max(0, Math.min(100, Math.round(p))) }),
        );

        let ctx: LlamaContext | null = null;
        try {
          try {
            ctx = await tryInit(true);
          } catch {
            ctx = await tryInit(false);
          }

          if (needMultimodal && model.mmprojFile) {
            const mmprojPath = localFileFor(model.repoId, model.mmprojFile).uri;
            let ok = await ctx.initMultimodal({ path: mmprojPath, use_gpu: ctx.gpu, image_max_tokens: 512 }).catch(() => false);
            if (!ok && ctx.gpu) {
              ok = await ctx.initMultimodal({ path: mmprojPath, use_gpu: false, image_max_tokens: 512 }).catch(() => false);
            }
            if (!ok) {
              await ctx.release().catch(() => {});
              ctx = null;
              throw new Error('failed to initialize multimodal projector');
            }
          }

          this.ctx = ctx;
          this.loadedModel = modelName;
          this.loadedKey = loadKey;
          this.loadedMultimodal = needMultimodal;
          console.log(`[Llama] loaded: ${modelName} context=${contextTokens} gpu=${ctx.gpu} repack=${!avoidRepack} lib=${ctx.androidLib ?? 'none'} reasonNoGPU=${ctx.reasonNoGPU || 'none'} multimodal=${needMultimodal}`);
          return ctx;
        } catch (e) {
          if (ctx) await ctx.release().catch(() => {});
          lastError = e;
          if (forceLoad) break;
        }
      }
    } finally {
      setModelLoading(null);
      await Settings.setLocal(LOADING_MODEL_KEY, '').catch(() => {});
    }

    throw lastError ?? new Error('not enough memory for ' + getLlamaModelLabel(modelName));
  }
}
