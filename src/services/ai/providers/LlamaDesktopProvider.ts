import { DeviceEventEmitter } from 'react-native';
import { t } from '../../../i18n';
import { MessageMetrics } from '../../db/DatabaseService';
import { AppEvents } from '../../events';
import { LLAMA_SERVER_URL } from '../../hub/modelOptions';
import { type HubModels, type LlamaStatus, SamplerHub } from '../../hub/SamplerHubService';
import { Settings } from '../../settings/SettingsService';
import { sendMessageWithToolPrompt } from '../tools/fallbackToolCall';
import { ToolCall, ToolDefinition } from '../tools/ITool';
import { setModelLoading } from '../modelLoading';
import { universalFetch } from '../utils/universalFetch';
import {
  CatalogEntry,
  fetchCatalogEntry,
  formatBytes,
  formatMultiQuantLabel,
  getCatalogEntry,
  hydrateLlamaCatalog,
  inferCatalogCapabilities,
  inferModelFamily,
  inferModelLabel,
  resolveCatalogVariant,
  setHostTotalMemory,
  upsertCatalogEntry,
} from './huggingFaceCatalog';
import { IAIProvider } from './IAIProvider';
import { getCapabilityOverride, getOnDeviceDisabledModels, isProviderSupported } from './sources';

const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const PENDING_KEY = 'llama_pending_download';
const POLL_INTERVAL_MS = 250;
const DOWNLOAD_START_GRACE_POLLS = 8;

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export type LlamaModelInfo = { id: string; label: string; sizeStr: string; legacy?: boolean };
export type LlamaDownloadSnapshot = { progress: number; etaSeconds: number; speedStr: string; sizeStr: string };
export type LlamaDeviceInfo = {
  totalMemory?: number | null;
  diskRoom?: number | null;
  state: string;
  backend?: string | null;
  build?: string | null;
  message?: string | null;
  externalHubRunning: boolean;
};
export type DesktopLlamaStatus = LlamaStatus & {
  enabled?: boolean;
  url?: string | null;
};

type DesktopLlamaModel = {
  file: string;
  stem: string;
  repo?: string | null;
  size: number;
  mmprojFile?: string | null;
};

type DesktopModelEntry = {
  id: string;
  file: string;
  stem: string;
  repo: string | null;
  size: number;
  mmprojFile: string | null;
  hasMmproj: boolean;
  label: string;
  sizeStr: string;
  capabilities: string[];
};

type ChatMessage = { role: string; content: string; images?: string[]; tool_calls?: any[] };
type ProgressCallback = (progress: number, etaSeconds: number, speedStr: string, sizeStr: string) => void;
type LlamaDownloadListener = (modelId: string, snapshot: LlamaDownloadSnapshot | null) => void;

export class LlamaDownloadCancelled extends Error {
  constructor() {
    super('cancelled');
    this.name = 'LlamaDownloadCancelled';
  }
}

async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const core = await import('@tauri-apps/api/core');
  return core.invoke<T>(command, args);
}

function localBasename(path: string): string {
  return path.split('/').pop() || path;
}

function normalizeShardBasename(file: string): string {
  return localBasename(file).replace(/-\d{5}-of-\d{5}(\.gguf)$/i, '$1');
}

function abortError(): Error {
  const error = new Error('aborted');
  error.name = 'AbortError';
  return error;
}

function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

let installedModels: LlamaModelInfo[] = [];
const installedById = new Map<string, DesktopModelEntry>();
let hydrated = false;
let hostMemoryHydrated = false;
let hydratingPromise: Promise<void> | null = null;
let refreshingPromise: Promise<LlamaModelInfo[]> | null = null;
let listenersAttached = false;

const activeDownloads = new Map<string, Promise<void>>();
const activeDownloadFiles = new Map<string, string>();
const cancelledDownloads = new Set<string>();
const cancelWakeups = new Map<string, () => void>();
const lastProgress = new Map<string, LlamaDownloadSnapshot>();
const downloadListeners = new Set<LlamaDownloadListener>();

function broadcastLlamaDownload(modelId: string, snapshot: LlamaDownloadSnapshot | null): void {
  if (snapshot) lastProgress.set(modelId, snapshot);
  else lastProgress.delete(modelId);
  downloadListeners.forEach((listener) => listener(modelId, snapshot));
}

function ensureListeners(): void {
  if (listenersAttached || !isTauri) return;
  listenersAttached = true;

  import('@tauri-apps/api/event')
    .then(({ listen }) =>
      listen('llama-models-changed', () => {
        const prevIds = installedModels.map((m) => m.id).join('\0');
        const runRefresh = async () => {
          if (refreshingPromise) await refreshingPromise.catch(() => {});
          return refreshInstalledLlamaModels();
        };
        runRefresh()
          .then((next) => {
            const nextIds = next.map((m) => m.id).join('\0');
            if (prevIds !== nextIds) {
              DeviceEventEmitter.emit(AppEvents.settingsChanged);
            }
          })
          .catch(() => {});
      }),
    )
    .catch(() => {});

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', (event) => {
      if (event.key === 'opera_local_gguf_catalog_v1' || event.key === 'gguf_catalog_v1') {
        refreshInstalledLlamaModels().catch(() => {});
      }
    });
  }
}

function mergeCapabilities(base: string[], inferred: string[]): string[] {
  const merged = new Set(base);
  for (const cap of inferred) {
    if (cap === 'vision' || cap === 'audio' || cap === 'tools') merged.add(cap);
  }
  return Array.from(merged);
}

function buildDesktopModels(rows: DesktopLlamaModel[]): void {
  const repoCounts = new Map<string, number>();
  for (const row of rows) {
    const repo = row.repo?.trim();
    if (repo) repoCounts.set(repo, (repoCounts.get(repo) ?? 0) + 1);
  }

  const nextList: LlamaModelInfo[] = [];
  const nextMap = new Map<string, DesktopModelEntry>();

  for (const row of rows) {
    const repo = row.repo?.trim() || null;
    const useRepo = Boolean(repo && repoCounts.get(repo) === 1);
    const id = useRepo ? repo! : row.file;
    const hasMmproj = Boolean(row.mmprojFile);
    const hint = repo ?? row.stem;
    const existing = getCatalogEntry(id);
    const inferredCaps = inferCatalogCapabilities(hint, hasMmproj);

    const capabilities = existing?.url
      ? hasMmproj
        ? mergeCapabilities(existing.capabilities, inferredCaps)
        : existing.capabilities
      : existing?.capabilities?.length
        ? hasMmproj
          ? mergeCapabilities(existing.capabilities, inferredCaps)
          : existing.capabilities
        : inferredCaps;

    const baseLabel = inferModelLabel(hint);
    const computedLabel = !useRepo && repo ? formatMultiQuantLabel(repo, row.stem) : baseLabel;
    const label =
      !useRepo && repo && (!existing?.label || existing.label === baseLabel)
        ? computedLabel
        : (existing?.label || computedLabel);
    const family = existing?.family || inferModelFamily(hint);

    //fallback entry for cli or hub
    const needsUpsert =
      !existing
      || !existing.file
      || existing.sizeBytes <= 0
      || (!useRepo && existing.label !== label)
      || (hasMmproj && !existing.mmprojFile)
      || (hasMmproj && capabilities.length !== existing.capabilities.length);

    if (needsUpsert) {
      upsertCatalogEntry({
        repoId: id,
        label,
        family,
        file: existing?.file || row.file,
        url: existing?.url ?? '',
        sizeBytes: existing?.sizeBytes && existing.sizeBytes > 0 ? existing.sizeBytes : row.size,
        modelSizeBytes: existing?.modelSizeBytes ?? row.size,
        ...(row.mmprojFile ? { mmprojFile: existing?.mmprojFile || row.mmprojFile } : {}),
        ...(existing?.mmprojUrl ? { mmprojUrl: existing.mmprojUrl } : {}),
        ...(existing?.mmprojSizeBytes ? { mmprojSizeBytes: existing.mmprojSizeBytes } : {}),
        capabilities,
        baseModel: existing?.baseModel ?? (repo && repo.includes('/') ? repo : undefined),
        contextLength: existing?.contextLength,
      });
    }

    const sizeStr = formatBytes(row.size);
    nextList.push({ id, label, sizeStr });
    nextMap.set(id, {
      id,
      file: row.file,
      stem: row.stem,
      repo,
      size: row.size,
      mmprojFile: row.mmprojFile ?? null,
      hasMmproj,
      label,
      sizeStr,
      capabilities,
    });
  }

  installedModels = nextList;
  installedById.clear();
  for (const [key, value] of nextMap) installedById.set(key, value);
}

export async function getLlamaDeviceInfo(): Promise<LlamaDeviceInfo | null> {
  if (!isTauri) return null;
  try {
    const info = await invoke<LlamaDeviceInfo>('llama_device_info');
    setHostTotalMemory(info.totalMemory ?? null);
    hostMemoryHydrated = true;
    return info;
  } catch (error) {
    console.warn('[LlamaDesktop] could not read device info:', error);
    return null;
  }
}

export async function getLlamaStatus(): Promise<DesktopLlamaStatus | null> {
  if (!isTauri) return null;
  try {
    return await invoke<DesktopLlamaStatus>('llama_status');
  } catch (error) {
    console.warn('[LlamaDesktop] could not read status:', error);
    return null;
  }
}

export async function configureLlamaDesktop(enabled: boolean, contextLength: number): Promise<void> {
  if (!isTauri) return;
  await invoke('llama_configure', { enabled, contextLength });
}

export async function refreshInstalledLlamaModels(): Promise<LlamaModelInfo[]> {
  if (!isTauri) return [];
  ensureListeners();
  if (refreshingPromise) return refreshingPromise;
  refreshingPromise = (async () => {
    try {
      await hydrateLlamaCatalog();
      const rows = await invoke<DesktopLlamaModel[]>('llama_installed');
      buildDesktopModels(Array.isArray(rows) ? rows : []);
      hydrated = true;
      return [...installedModels];
    } finally {
      refreshingPromise = null;
    }
  })();
  return refreshingPromise;
}

export async function ensureHydrated(): Promise<void> {
  if (!isTauri) return;
  ensureListeners();
  if (hydrated && hostMemoryHydrated) return;
  if (hydratingPromise) return hydratingPromise;
  hydratingPromise = (async () => {
    try {
      await Promise.all([
        hydrated ? Promise.resolve() : refreshInstalledLlamaModels(),
        hostMemoryHydrated ? Promise.resolve() : getLlamaDeviceInfo(),
      ]);
    } finally {
      hydratingPromise = null;
    }
  })();
  return hydratingPromise;
}

export async function hydrateLegacyLiteRTModels(): Promise<void> {
  await ensureHydrated();
}

export function isLegacyLiteRTModel(_modelName: string): boolean {
  return false;
}

export function legacySearchQuery(modelName: string): string {
  return modelName;
}

export function getLlamaModelLabel(modelName: string): string {
  return installedById.get(modelName)?.label ?? getCatalogEntry(modelName)?.label ?? modelName;
}

export function getInstalledLlamaModels(): LlamaModelInfo[] {
  return [...installedModels];
}

export function isLlamaModel(modelName: string): boolean {
  return installedById.has(modelName) || !!getCatalogEntry(modelName);
}

export function isLlamaModelDownloaded(modelName: string): boolean {
  if (!isProviderSupported('llama')) return false;
  if (installedById.has(modelName)) return true;
  for (const entry of installedById.values()) {
    if (entry.repo === modelName) return true;
  }
  return false;
}

export function getInstalledLlamaFiles(repoId: string): Set<string> {
  const files = new Set<string>();
  if (!isProviderSupported('llama')) return files;
  for (const [id, entry] of installedById.entries()) {
    if (entry.repo === repoId || id === repoId) {
      files.add(entry.file);
      files.add(normalizeShardBasename(entry.file));
    }
  }
  return files;
}

export function isLlamaFileDownloaded(repoId: string, file: string): boolean {
  if (!isProviderSupported('llama')) return false;
  const target = normalizeShardBasename(localBasename(file));
  for (const [id, entry] of installedById.entries()) {
    if (entry.repo === repoId || id === repoId || normalizeShardBasename(entry.file) === target) {
      if (normalizeShardBasename(entry.file) === target) return true;
    }
  }
  return false;
}

async function getPairedLocalExternalHub() {
  const [paired, host] = await Promise.all([
    SamplerHub.getPairedHub().catch(() => null),
    SamplerHub.hostStatus().catch(() => null),
  ]);
  if (!paired || !host?.id || paired.id !== host.id || host.embedded) return null;
  return paired;
}

async function getPairedExternalModelsApi(): Promise<HubModels | null> {
  const paired = await getPairedLocalExternalHub();
  if (!paired) return null;
  try {
    return await SamplerHub.models();
  } catch {
    return null;
  }
}

async function ensureServerBaseUrl(): Promise<string> {
  const info = await invoke<LlamaDeviceInfo>('llama_device_info');
  setHostTotalMemory(info.totalMemory ?? null);

  if (info.externalHubRunning) {
    const paired = await getPairedLocalExternalHub();
    if (paired) {
      const providers = await SamplerHub.providers(paired).catch(() => []);
      if (providers.some((p) => p.id === 'llamacpp')) {
        return SamplerHub.resolveUrl(LLAMA_SERVER_URL);
      }
    }
    throw new Error('Sampler Hub is running externally; pair with it or stop it to run standalone models');
  }

  return invoke<string>('llama_ensure_running');
}

function resolveFileForModel(modelName: string): string | null {
  const mapped = installedById.get(modelName)?.file;
  if (mapped) return mapped;
  const catalogFile = getCatalogEntry(modelName)?.file;
  if (catalogFile) return localBasename(catalogFile);
  if (modelName.toLowerCase().endsWith('.gguf')) return localBasename(modelName);
  return null;
}

export async function deleteLlamaModelAsync(modelName: string): Promise<void> {
  await ensureHydrated();
  const file = resolveFileForModel(modelName);
  if (!file) throw new Error('Unknown model: ' + modelName);

  installedModels = installedModels.filter((m) => m.id !== modelName);
  installedById.delete(modelName);

  try {
    const info = await invoke<LlamaDeviceInfo>('llama_device_info');
    if (info.externalHubRunning) {
      const hubModels = await getPairedExternalModelsApi();
      if (!hubModels) {
        throw new Error('Sampler Hub is running externally; pair with it or stop it to run standalone models');
      }
      await hubModels.remove(file);
    } else {
      await invoke('llama_delete', { file });
    }
  } finally {
    await refreshInstalledLlamaModels().catch(() => {});
    DeviceEventEmitter.emit(AppEvents.settingsChanged);
  }
}

export function deleteLlamaModel(modelName: string): void {
  const file = resolveFileForModel(modelName);
  if (!file) throw new Error('Unknown model: ' + modelName);

  installedModels = installedModels.filter((m) => m.id !== modelName);
  installedById.delete(modelName);
  DeviceEventEmitter.emit(AppEvents.settingsChanged);

  void deleteLlamaModelAsync(modelName).catch((error) => {
    console.warn('[LlamaDesktop] could not delete model:', error);
  });
}

export function subscribeLlamaDownload(listener: LlamaDownloadListener): () => void {
  downloadListeners.add(listener);
  return () => {
    downloadListeners.delete(listener);
  };
}

export function getLlamaDownloadSnapshot(modelName: string): LlamaDownloadSnapshot | null {
  return lastProgress.get(modelName) ?? null;
}

async function setPendingDownload(modelName: string | null): Promise<void> {
  try {
    await Settings.setLocal(PENDING_KEY, modelName ?? '');
  } catch (error) {
    console.warn('[LlamaDesktop] could not record pending download:', error);
  }
}

export async function getPendingLlamaDownload(): Promise<string | null> {
  if (!isTauri) return null;
  try {
    await ensureHydrated();
    const status = await getLlamaStatus();
    const live = status?.downloads?.find((d) => !d.error);
    if (live) {
      const id = live.repo || live.file;
      if (id && !isLlamaModelDownloaded(id)) return id;
    }
    const stored = (await Settings.getLocal(PENDING_KEY))?.trim();
    if (!stored) return null;
    const entry = getCatalogEntry(stored);
    if (!entry?.url || isLlamaModelDownloaded(stored)) return null;
    return stored;
  } catch {
    return null;
  }
}

export function cancelLlamaDownload(modelName: string): void {
  cancelledDownloads.add(modelName);
  cancelWakeups.get(modelName)?.();

  const file = activeDownloadFiles.get(modelName) ?? resolveFileForModel(modelName) ?? modelName;
  void (async () => {
    try {
      const info = await invoke<LlamaDeviceInfo>('llama_device_info');
      if (info.externalHubRunning) {
        const hubModels = await getPairedExternalModelsApi();
        if (hubModels) await hubModels.cancel(file);
        return;
      }
      await invoke('llama_cancel', { file });
    } catch (error) {
      console.warn('[LlamaDesktop] cancel failed:', error);
    }
  })();
}

function sleepOrCancel(modelName: string, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      cancelWakeups.delete(modelName);
      resolve();
    }, ms);
    cancelWakeups.set(modelName, () => {
      clearTimeout(timer);
      cancelWakeups.delete(modelName);
      resolve();
    });
  });
}

export async function downloadLlamaModel(
  modelName: string,
  onProgress?: ProgressCallback,
  file?: string,
): Promise<void> {
  if (!isProviderSupported('llama')) throw new Error('Local inference is not available on this platform');
  await ensureHydrated();

  const existing = activeDownloads.get(modelName);
  if (existing) {
    if (!onProgress) return existing;
    const unsubscribe = subscribeLlamaDownload((id, snapshot) => {
      if (id === modelName && snapshot) {
        onProgress(snapshot.progress, snapshot.etaSeconds, snapshot.speedStr, snapshot.sizeStr);
      }
    });
    try {
      await existing;
    } finally {
      unsubscribe();
    }
    return;
  }

  let model: CatalogEntry | null = getCatalogEntry(modelName);
  if (!model?.url) {
    model = await fetchCatalogEntry(modelName);
  }
  if (!model?.url) throw new Error(`Unknown model: ${modelName}`);

  const resolvedModel = file ? resolveCatalogVariant(model, file) : model;
  if (isLlamaFileDownloaded(resolvedModel.repoId, resolvedModel.file)) return;
  const localFile = localBasename(resolvedModel.file);
  const joinedFile = normalizeShardBasename(localFile);
  const matchesModelFile = (file: string | undefined | null): boolean => {
    if (!file) return false;
    return (
      file === localFile
      || file === resolvedModel.file
      || file === joinedFile
      || normalizeShardBasename(file) === joinedFile
    );
  };
  cancelledDownloads.delete(modelName);
  activeDownloadFiles.set(modelName, joinedFile);

  const info = await invoke<LlamaDeviceInfo>('llama_device_info');
  setHostTotalMemory(info.totalMemory ?? null);

  let delegateHub: HubModels | null = null;
  if (info.externalHubRunning) {
    delegateHub = await getPairedExternalModelsApi();
    if (!delegateHub) {
      activeDownloadFiles.delete(modelName);
      throw new Error('Sampler Hub is running externally; pair with it or stop it to run standalone models');
    }
  }

  const download = (async () => {
    const startingText = t('download.starting');
    let lastBytes = 0;
    let lastTime = Date.now();
    let speed = 0;
    let seenActive = false;
    let missingPolls = 0;

    const emit = (received: number, totalBytes: number) => {
      const total = totalBytes > 0 ? totalBytes : resolvedModel.sizeBytes;
      const now = Date.now();
      const elapsed = (now - lastTime) / 1000;
      if (elapsed >= 0.5 && received >= lastBytes) {
        const current = (received - lastBytes) / elapsed;
        //smooth bursty chunk writes
        speed = speed === 0 ? current : speed * 0.7 + current * 0.3;
        lastBytes = received;
        lastTime = now;
      } else if (received < lastBytes) {
        lastBytes = received;
        lastTime = now;
      }
      const progress = total > 0 ? Math.min(received / total, 1) : 0;
      const etaSeconds = speed > 0 ? Math.max((total - received) / speed, 0) : 0;
      const sizeStr = `${formatBytes(received)} / ${formatBytes(total)}`;
      const speedStr = speed > 0 ? `${formatBytes(speed)}/s` : startingText;
      onProgress?.(progress, etaSeconds, speedStr, sizeStr);
      broadcastLlamaDownload(modelName, { progress, etaSeconds, speedStr, sizeStr });
    };

    emit(0, resolvedModel.sizeBytes);
    await setPendingDownload(modelName);

    if (delegateHub) {
      await delegateHub.download(resolvedModel.repoId, joinedFile);
    } else {
      await invoke('llama_download', {
        repo: resolvedModel.repoId,
        file: resolvedModel.file,
        mmprojFile: resolvedModel.mmprojFile ?? null,
      });
    }

    while (true) {
      if (cancelledDownloads.has(modelName)) throw new LlamaDownloadCancelled();

      const status = delegateHub
        ? await delegateHub.status()
        : await invoke<DesktopLlamaStatus>('llama_status');

      if (cancelledDownloads.has(modelName)) throw new LlamaDownloadCancelled();

      const dl = status.downloads?.find((d) => matchesModelFile(d.file));

      if (dl) {
        seenActive = true;
        missingPolls = 0;
        if (dl.error) throw new Error(dl.error);
        emit(dl.received, dl.total);
      } else {
        const done = status.installed?.some((m) => matchesModelFile(m.file));
        if (done) {
          emit(resolvedModel.sizeBytes, resolvedModel.sizeBytes);
          break;
        }
        missingPolls += 1;
        if (seenActive || missingPolls >= DOWNLOAD_START_GRACE_POLLS) {
          if (cancelledDownloads.has(modelName)) throw new LlamaDownloadCancelled();
          if (status.state === 'failed' && status.message) throw new Error(status.message);
          throw new LlamaDownloadCancelled();
        }
      }

      await sleepOrCancel(modelName, POLL_INTERVAL_MS);
    }

    await setPendingDownload(null);
  })();

  activeDownloads.set(modelName, download);
  try {
    await download;
  } catch (error) {
    if (error instanceof LlamaDownloadCancelled) {
      await setPendingDownload(null);
    }
    throw error;
  } finally {
    activeDownloads.delete(modelName);
    activeDownloadFiles.delete(modelName);
    cancelledDownloads.delete(modelName);
    cancelWakeups.delete(modelName);
    broadcastLlamaDownload(modelName, null);
    await refreshInstalledLlamaModels().catch(() => {});
    DeviceEventEmitter.emit(AppEvents.settingsChanged);
  }
}

//first 12 bytes of a base64 payload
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

function imageUrl(b64: string): string {
  if (b64.startsWith('data:')) return b64;
  const mime = b64.startsWith('iVBOR')
    ? 'image/png'
    : b64.startsWith('R0lGOD')
      ? 'image/gif'
      : b64.startsWith('UklGR')
        ? 'image/webp'
        : 'image/jpeg';
  return `data:${mime};base64,${b64}`;
}

//match openai multimodal part encoding
function mediaPart(raw: string): any {
  const b64 = raw.startsWith('data:') ? raw.slice(raw.indexOf(',') + 1) : raw;
  const head = headerBytes(b64);
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WAVE') {
    return { type: 'input_audio', input_audio: { data: b64, format: 'wav' } };
  }
  if (head.startsWith('ID3') || (head.charCodeAt(0) === 0xff && (head.charCodeAt(1) & 0xe0) === 0xe0)) {
    return { type: 'input_audio', input_audio: { data: b64, format: 'mp3' } };
  }
  if (head.slice(4, 8) === 'ftyp') {
    const mime = head.slice(8, 10) === 'qt' ? 'video/quicktime' : 'video/mp4';
    return { type: 'video_url', video_url: { url: `data:${mime};base64,${b64}` } };
  }
  if (head.slice(0, 4) === String.fromCharCode(0x1a, 0x45, 0xdf, 0xa3)) {
    return { type: 'video_url', video_url: { url: `data:video/webm;base64,${b64}` } };
  }
  return { type: 'image_url', image_url: { url: imageUrl(raw) } };
}

function toLlamaServerMessages(
  systemPrompt: string,
  messages: ChatMessage[],
  allowMedia: boolean,
  nativeTools: boolean,
): any[] {
  const out: any[] = [{ role: 'system', content: systemPrompt }];
  let pendingIds: string[] = [];

  messages.forEach((m, i) => {
    if (m.role === 'assistant' && nativeTools && m.tool_calls?.length) {
      pendingIds = m.tool_calls.map((tc, j) => tc.id ?? `call${String(i * 10 + j).padStart(5, '0')}`);
      out.push({
        role: 'assistant',
        content: m.content || null,
        tool_calls: m.tool_calls.map((tc, j) => ({
          id: pendingIds[j],
          type: 'function',
          function: {
            name: tc.function.name,
            arguments:
              typeof tc.function.arguments === 'string'
                ? tc.function.arguments
                : JSON.stringify(tc.function.arguments ?? {}),
          },
        })),
      });
      return;
    }

    if (m.role === 'tool') {
      const id = nativeTools ? pendingIds.shift() : undefined;
      out.push(
        id
          ? { role: 'tool', tool_call_id: id, content: m.content }
          : { role: 'user', content: `[Tool Result]\n${m.content}` },
      );
      return;
    }

    if (m.role === 'assistant' && !m.content?.trim()) return;
    if (!allowMedia || !m.images?.length) {
      out.push({ role: m.role, content: m.content });
      return;
    }

    const parts: any[] = [];
    if (m.content) parts.push({ type: 'text', text: m.content });
    for (const img of m.images) {
      if (img) parts.push(mediaPart(img));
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
    console.warn('[LlamaDesktop] unreadable tool arguments:', raw.slice(0, 200));
    return {};
  }
}

function isRejected(response: Response): boolean {
  return response.status === 400 || response.status === 422;
}

const OPEN_THINK = '<think>';
const CLOSE_THINK = '</think>';

//strip inline think tags when thinking is disabled
function createThinkTagFilter(onText: (chunk: string) => void) {
  let pending = '';
  let inTag = false;
  let stripLeadingNewline = false;

  const partialSuffixLength = (text: string, tag: string): number => {
    const lower = text.toLowerCase();
    const maxLen = Math.min(text.length, tag.length - 1);
    for (let len = maxLen; len > 0; len -= 1) {
      if (tag.startsWith(lower.slice(-len))) return len;
    }
    return 0;
  };

  const push = (chunk: string) => {
    pending += chunk;
    while (pending.length > 0) {
      if (!inTag) {
        if (stripLeadingNewline) {
          if (pending.startsWith('\r\n')) {
            pending = pending.slice(2);
            stripLeadingNewline = false;
            continue;
          }
          if (pending.startsWith('\n')) {
            pending = pending.slice(1);
            stripLeadingNewline = false;
            continue;
          }
          if (pending === '\r') break;
          stripLeadingNewline = false;
        }
        const openIdx = pending.toLowerCase().indexOf(OPEN_THINK);
        if (openIdx >= 0) {
          if (openIdx > 0) onText(pending.slice(0, openIdx));
          pending = pending.slice(openIdx + OPEN_THINK.length);
          inTag = true;
          continue;
        }
        const hold = partialSuffixLength(pending, OPEN_THINK);
        const safe = pending.slice(0, pending.length - hold);
        if (safe) onText(safe);
        pending = pending.slice(pending.length - hold);
        break;
      }

      const closeIdx = pending.toLowerCase().indexOf(CLOSE_THINK);
      if (closeIdx >= 0) {
        pending = pending.slice(closeIdx + CLOSE_THINK.length);
        inTag = false;
        stripLeadingNewline = true;
        continue;
      }
      const hold = partialSuffixLength(pending, CLOSE_THINK);
      pending = hold > 0 ? pending.slice(-hold) : '';
      break;
    }
  };

  const flush = () => {
    if (!inTag && pending) onText(pending);
    pending = '';
    stripLeadingNewline = false;
  };

  return { push, flush };
}

async function resolveServerModelId(baseUrl: string, entry: DesktopModelEntry, signal?: AbortSignal): Promise<string> {
  try {
    const res = await universalFetch(`${baseUrl}/models`, { signal });
    if (!res.ok) return entry.stem;
    const data = await res.json().catch(() => null);
    const list: any[] = Array.isArray(data?.data) ? data.data : [];
    const matched = list.find((m) => m?.id === entry.file || m?.id === entry.stem);
    return typeof matched?.id === 'string' ? matched.id : entry.stem;
  } catch {
    if (signal?.aborted) throw abortError();
    return entry.stem;
  }
}

export class LlamaProvider implements IAIProvider {
  private rejectedFields = new Set<string>();
  private rejectsTools = new Set<string>();

  async isAvailable(): Promise<boolean> {
    return isProviderSupported('llama');
  }

  async getAvailableModels(): Promise<string[]> {
    if (!isProviderSupported('llama')) return [];
    await Promise.all([
      refreshInstalledLlamaModels(),
      hostMemoryHydrated ? Promise.resolve() : ensureHydrated(),
    ]);
    const disabled = new Set(getOnDeviceDisabledModels());
    return installedModels.map((m) => m.id).filter((id) => !disabled.has(id));
  }

  async getModelCapabilities(modelName: string): Promise<string[]> {
    if (!isProviderSupported('llama')) return [];
    await ensureHydrated();
    let entry = installedById.get(modelName);
    if (!entry) {
      await refreshInstalledLlamaModels();
      entry = installedById.get(modelName);
    }
    const catalog = getCatalogEntry(modelName);
    if (catalog?.capabilities?.length) {
      if (entry?.hasMmproj) return mergeCapabilities(catalog.capabilities, entry.capabilities);
      return catalog.capabilities;
    }
    return entry?.capabilities ?? inferCatalogCapabilities(modelName, entry?.hasMmproj ?? false);
  }

  async preloadModel(modelName: string): Promise<void> {
    if (!isProviderSupported('llama')) return;
    await ensureHydrated();
    if (!installedById.has(modelName)) {
      await refreshInstalledLlamaModels();
    }
    if (!installedById.has(modelName)) return;
    const baseUrl = await ensureServerBaseUrl();
    const res = await universalFetch(`${baseUrl}/models`);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Failed to verify llama-server models: ${res.status} - ${text.slice(0, 200)}`);
    }
  }

  async downloadService(modelName: string, onProgress?: ProgressCallback): Promise<void> {
    await downloadLlamaModel(modelName, onProgress);
  }

  async sendMessage(
    modelName: string,
    systemPrompt: string,
    messages: ChatMessage[],
    onChunk: (chunk: string) => void,
    signal?: AbortSignal,
    options?: { think?: boolean | string; tools?: ToolDefinition[] },
    onMetrics?: (metrics: MessageMetrics) => void,
  ): Promise<{ toolCalls?: ToolCall[]; content?: string }> {
    if (!isProviderSupported('llama')) throw new Error('Local inference is not available on this platform');
    if (signal?.aborted) throw abortError();

    await ensureHydrated();
    let entry = installedById.get(modelName);
    if (!entry) {
      await refreshInstalledLlamaModels();
      entry = installedById.get(modelName);
    }
    if (!entry) throw new Error(`Model not installed: ${modelName}`);

    const tools = options?.tools ?? [];
    if (tools.length > 0 && this.rejectsTools.has(modelName)) {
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

    const nativeCaps = await this.getModelCapabilities(modelName);
    const modelCaps = getCapabilityOverride('llama', '', modelName) ?? nativeCaps;
    const thinkEnabled = Boolean(options?.think && options.think !== 'none' && modelCaps.includes('thinking'));
    const showReasoning = thinkEnabled && options?.think !== false && options?.think !== 'none';

    let firstTokenAt = 0;
    const startedAt = Date.now();
    setModelLoading({});

    try {
      const baseUrl = await raceWithAbort(ensureServerBaseUrl(), signal);
      const serverModelId = await raceWithAbort(resolveServerModelId(baseUrl, entry, signal), signal);

      const nativeTools = tools.length > 0;
      const payload: Record<string, any> = {
        model: serverModelId,
        messages: toLlamaServerMessages(systemPrompt, messages, entry.hasMmproj, nativeTools),
        stream: true,
      };
      if (nativeTools) payload.tools = tools;

      const extras: Record<string, any> = {
        stream_options: { include_usage: true },
        chat_template_kwargs: { enable_thinking: thinkEnabled },
      };
      for (const field of Object.keys(extras)) {
        if (this.rejectedFields.has(`${modelName}|${field}`)) delete extras[field];
      }

      const post = (body: Record<string, any>) =>
        universalFetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
          body: JSON.stringify(body),
          signal,
        });

      let response = await post({ ...payload, ...extras });

      while (isRejected(response) && Object.keys(extras).length > 0) {
        const errorText = await response.text().catch(() => '');
        const named = Object.keys(extras).filter((field) => errorText.includes(field));
        const dropped = named.length > 0 ? named : Object.keys(extras);
        for (const field of dropped) delete extras[field];
        response = await post({ ...payload, ...extras });
        if (named.length > 0 || response.ok) {
          for (const field of dropped) this.rejectedFields.add(`${modelName}|${field}`);
        }
      }

      if (isRejected(response) && nativeTools) {
        await response.text().catch(() => '');
        setModelLoading(null);
        const fallback = await sendMessageWithToolPrompt(
          this,
          modelName,
          systemPrompt,
          messages,
          onChunk,
          signal,
          { think: options?.think },
          tools,
        );
        this.rejectsTools.add(modelName);
        return fallback;
      }

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        throw new Error(`HTTP error! status: ${response.status} - ${errorText}`);
      }
      if (!response.body) {
        throw new Error('No response body for streaming');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');

      let isThinkingMode = false;
      let accumulatedContent = '';
      let promptTokens: number | undefined;
      let completionTokens: number | undefined;
      let timingsPrompt: number | undefined;
      let timingsCache: number | undefined;
      let timingsPredicted: number | undefined;
      let timingsTps: number | undefined;

      type ToolSlot = { id?: string; index?: number; name: string; args: string };
      const toolSlots: ToolSlot[] = [];

      const slotFor = (tc: any): ToolSlot => {
        const index = typeof tc.index === 'number' ? tc.index : undefined;
        if (tc.id) {
          const byId = toolSlots.find((s) => s.id === tc.id);
          if (byId) return byId;
        } else {
          const continued =
            index === undefined
              ? toolSlots[toolSlots.length - 1]
              : [...toolSlots].reverse().find((s) => s.index === index);
          if (continued) return continued;
        }
        const slot: ToolSlot = { id: tc.id, index, name: '', args: '' };
        toolSlots.push(slot);
        return slot;
      };

      const emitReasoning = (text: string) => {
        if (!showReasoning || !text) return;
        if (!isThinkingMode) {
          onChunk('<think>\n');
          isThinkingMode = true;
        }
        onChunk(text);
      };

      const pushVisibleContent = (text: string) => {
        if (!text) return;
        if (isThinkingMode) {
          onChunk('\n</think>\n');
          isThinkingMode = false;
        }
        accumulatedContent += text;
        onChunk(text);
      };

      const thinkFilter = showReasoning ? null : createThinkTagFilter(pushVisibleContent);
      const emitContent = (text: string) => {
        if (!text) return;
        if (thinkFilter) thinkFilter.push(text);
        else pushVisibleContent(text);
      };

      const handleLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) return;
        const body = trimmed.slice(5).trim();
        if (body === '' || body === '[DONE]') return;
        let parsed: any;
        try {
          parsed = JSON.parse(body);
        } catch {
          return;
        }
        if (parsed.error) throw new Error(parsed.error.message ?? JSON.stringify(parsed.error));

        if (parsed.usage) {
          if (typeof parsed.usage.prompt_tokens === 'number') promptTokens = parsed.usage.prompt_tokens;
          if (typeof parsed.usage.completion_tokens === 'number') completionTokens = parsed.usage.completion_tokens;
        }
        if (parsed.timings) {
          if (typeof parsed.timings.prompt_n === 'number') timingsPrompt = parsed.timings.prompt_n;
          if (typeof parsed.timings.cache_n === 'number') timingsCache = parsed.timings.cache_n;
          if (typeof parsed.timings.predicted_n === 'number') timingsPredicted = parsed.timings.predicted_n;
          if (typeof parsed.timings.predicted_per_second === 'number') timingsTps = parsed.timings.predicted_per_second;
        }

        const delta = parsed.choices?.[0]?.delta;
        if (!delta) return;
        if (!firstTokenAt) {
          firstTokenAt = Date.now();
          setModelLoading(null);
        }

        const reasoning = typeof delta.reasoning_content === 'string' ? delta.reasoning_content : delta.reasoning;
        if (typeof reasoning === 'string') emitReasoning(reasoning);

        if (typeof delta.content === 'string') {
          emitContent(delta.content);
        } else if (Array.isArray(delta.content)) {
          for (const part of delta.content) {
            if (part?.type === 'text' && typeof part.text === 'string') emitContent(part.text);
            else if (part?.type === 'thinking' || part?.type === 'reasoning') {
              const inner = part.thinking ?? part.reasoning ?? part.text;
              const thought = Array.isArray(inner)
                ? inner.map((item: any) => (typeof item?.text === 'string' ? item.text : '')).join('')
                : typeof inner === 'string'
                  ? inner
                  : '';
              emitReasoning(thought);
            }
          }
        }

        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const slot = slotFor(tc);
            if (tc.id) slot.id = tc.id;
            if (tc.function?.name && !slot.name) slot.name = tc.function.name;
            const args = tc.function?.arguments;
            if (typeof args === 'string') slot.args += args;
            else if (args && typeof args === 'object') slot.args = JSON.stringify(args);
          }
        }
      };

      let pendingLine = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (pendingLine + decoder.decode(value, { stream: true })).split('\n');
        pendingLine = lines.pop() ?? '';
        for (const line of lines) handleLine(line);
      }
      handleLine(pendingLine);
      thinkFilter?.flush();

      if (isThinkingMode) {
        onChunk('\n</think>\n');
      }

      if (onMetrics) {
        const endedAt = Date.now();
        const genSec = (endedAt - (firstTokenAt || startedAt)) / 1000;
        const tokens = completionTokens ?? (timingsPredicted && timingsPredicted > 0 ? timingsPredicted : undefined);
        const tokensPerSec =
          timingsTps && timingsTps > 0
            ? timingsTps
            : genSec > 0 && tokens
              ? tokens / genSec
              : undefined;
        const contextTokens = promptTokens
          ? promptTokens + (completionTokens || 0)
          : timingsPrompt !== undefined
            ? timingsPrompt + (timingsCache ?? 0) + (timingsPredicted ?? 0)
            : undefined;
        onMetrics({
          model: modelName,
          timeSec: (endedAt - startedAt) / 1000,
          ttftSec: firstTokenAt ? (firstTokenAt - startedAt) / 1000 : undefined,
          tokens,
          tokensPerSec,
          contextTokens: contextTokens && contextTokens > 0 ? contextTokens : undefined,
        });
      }

      const toolCalls: ToolCall[] = toolSlots
        .filter((s) => s.name)
        .map((s) => ({ id: s.id, function: { name: s.name, arguments: parseArguments(s.args) } }));

      return {
        content: accumulatedContent.trim(),
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
      };
    } finally {
      setModelLoading(null);
    }
  }
}
