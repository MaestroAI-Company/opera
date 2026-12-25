import { MessageMetrics } from '../../db/DatabaseService';
import { ToolCall, ToolDefinition } from '../tools/ITool';
import { IAIProvider } from './IAIProvider';
import {
  cancelLlamaDownload as desktopCancelLlamaDownload,
  deleteLlamaModel as desktopDeleteLlamaModel,
  downloadLlamaModel as desktopDownloadLlamaModel,
  getInstalledLlamaFiles as desktopGetInstalledLlamaFiles,
  getInstalledLlamaModels as desktopGetInstalledLlamaModels,
  getLlamaDownloadSnapshot as desktopGetLlamaDownloadSnapshot,
  getLlamaModelLabel as desktopGetLlamaModelLabel,
  getPendingLlamaDownload as desktopGetPendingLlamaDownload,
  hydrateLegacyLiteRTModels as desktopHydrateLegacyLiteRTModels,
  isLegacyLiteRTModel as desktopIsLegacyLiteRTModel,
  isLlamaFileDownloaded as desktopIsLlamaFileDownloaded,
  isLlamaModel as desktopIsLlamaModel,
  isLlamaModelDownloaded as desktopIsLlamaModelDownloaded,
  legacySearchQuery as desktopLegacySearchQuery,
  LlamaDownloadCancelled,
  type LlamaDownloadSnapshot,
  type LlamaModelInfo,
  LlamaProvider as DesktopLlamaProvider,
  subscribeLlamaDownload as desktopSubscribeLlamaDownload,
} from './LlamaDesktopProvider';

const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

type ChatMessage = { role: string; content: string; images?: string[]; tool_calls?: any[] };
type ProgressCallback = (progress: number, etaSeconds: number, speedStr: string, sizeStr: string) => void;
type LlamaDownloadListener = (modelId: string, snapshot: LlamaDownloadSnapshot | null) => void;

export { LlamaDownloadCancelled, type LlamaDownloadSnapshot, type LlamaModelInfo };

//plain browser web has no native llama runtime
export function getLlamaModelLabel(modelName: string): string {
  return isTauri ? desktopGetLlamaModelLabel(modelName) : modelName;
}

export async function hydrateLegacyLiteRTModels(): Promise<void> {
  if (isTauri) await desktopHydrateLegacyLiteRTModels();
}

export function isLegacyLiteRTModel(modelName: string): boolean {
  return isTauri ? desktopIsLegacyLiteRTModel(modelName) : false;
}

export function legacySearchQuery(modelName: string): string {
  return isTauri ? desktopLegacySearchQuery(modelName) : modelName;
}

export function getInstalledLlamaModels(): LlamaModelInfo[] {
  return isTauri ? desktopGetInstalledLlamaModels() : [];
}

export function getInstalledLlamaFiles(repoId: string): Set<string> {
  return isTauri ? desktopGetInstalledLlamaFiles(repoId) : new Set();
}

export function isLlamaFileDownloaded(repoId: string, file: string): boolean {
  return isTauri ? desktopIsLlamaFileDownloaded(repoId, file) : false;
}

export function isLlamaModel(modelName: string): boolean {
  return isTauri ? desktopIsLlamaModel(modelName) : false;
}

export function isLlamaModelDownloaded(modelName: string): boolean {
  return isTauri ? desktopIsLlamaModelDownloaded(modelName) : false;
}

export function deleteLlamaModel(modelName: string): void {
  if (isTauri) desktopDeleteLlamaModel(modelName);
}

export async function getPendingLlamaDownload(): Promise<string | null> {
  return isTauri ? desktopGetPendingLlamaDownload() : null;
}

export function cancelLlamaDownload(modelName: string): void {
  if (isTauri) desktopCancelLlamaDownload(modelName);
}

export async function downloadLlamaModel(
  modelName: string,
  onProgress?: ProgressCallback,
  file?: string,
): Promise<void> {
  if (!isTauri) throw new Error('Local inference is not available on this platform');
  await desktopDownloadLlamaModel(modelName, onProgress, file);
}

export function subscribeLlamaDownload(listener: LlamaDownloadListener): () => void {
  return isTauri ? desktopSubscribeLlamaDownload(listener) : () => {};
}

export function getLlamaDownloadSnapshot(modelName: string): LlamaDownloadSnapshot | null {
  return isTauri ? desktopGetLlamaDownloadSnapshot(modelName) : null;
}

export class LlamaProvider implements IAIProvider {
  private desktop = isTauri ? new DesktopLlamaProvider() : null;

  async isAvailable(): Promise<boolean> {
    return this.desktop ? this.desktop.isAvailable() : false;
  }

  async getAvailableModels(): Promise<string[]> {
    return this.desktop ? this.desktop.getAvailableModels() : [];
  }

  async preloadModel(modelName: string): Promise<void> {
    if (this.desktop) await this.desktop.preloadModel(modelName);
  }

  async getModelCapabilities(modelName: string): Promise<string[]> {
    return this.desktop ? this.desktop.getModelCapabilities(modelName) : [];
  }

  async downloadService(modelName: string, onProgress?: ProgressCallback): Promise<void> {
    if (!this.desktop) throw new Error('Local inference is not available on this platform');
    await this.desktop.downloadService(modelName, onProgress);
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
    if (!this.desktop) throw new Error('Local inference is not available on this platform');
    return this.desktop.sendMessage(modelName, systemPrompt, messages, onChunk, signal, options, onMetrics);
  }
}
