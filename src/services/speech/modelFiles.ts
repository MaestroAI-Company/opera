import { File, Paths } from 'expo-file-system';
import { executorch } from './executorch';

//where the 0.9 expo fetcher stored files
const LEGACY_DIR = 'react-native-executorch';
const legacyName = (source: string) =>
  source.replace(/^https?:\/\//, '').split('#')[0].replace(/[^a-zA-Z0-9._-]/g, '_');

function requireExecutorch() {
  const lib = executorch();
  if (!lib) throw new Error('ExecuTorch is not available');
  return lib;
}

function cachedFile(source: string): File {
  return new File(`file://${requireExecutorch().getResourceCachePath(source)}`);
}

function legacyFile(source: string): File {
  return new File(Paths.document, LEGACY_DIR, legacyName(source));
}

//files fetched before 1.0 stay usable, no re-download
function localFile(source: string): File {
  const legacy = legacyFile(source);
  return legacy.exists ? legacy : cachedFile(source);
}

//downloads go through the executorch fetcher
export function canStoreModels(): boolean {
  return !!executorch();
}

//filesystem read, safe while rendering
export function isDownloaded(sources: string[]): boolean {
  if (!executorch()) return false;
  try {
    return sources.every((source) => localFile(source).exists);
  } catch {
    return false;
  }
}

//fetcher skips files already on disk
let controller: AbortController | null = null;

export async function downloadFiles(sources: string[], onProgress: (progress: number) => void): Promise<void> {
  const lib = requireExecutorch();
  controller = new AbortController();
  try {
    const missing = sources.filter((source) => !legacyFile(source).exists);
    await lib.download(missing, { onProgress, signal: controller.signal });
  } finally {
    controller = null;
  }
}

export function canCancelDownload(): boolean {
  return !!executorch();
}

//partial bytes are kept, the next download resumes
export async function cancelDownload(_sources: string[]): Promise<void> {
  controller?.abort();
}

export async function removeFiles(sources: string[]): Promise<void> {
  if (!executorch()) return;
  for (const source of sources) {
    for (const file of [legacyFile(source), cachedFile(source)]) {
      if (file.exists) file.delete();
    }
  }
}

//native runtimes read the file path
export async function modelInput(source: string): Promise<string | Uint8Array> {
  return localFile(source).uri;
}

export function readText(source: string): Promise<string> {
  return localFile(source).text();
}
