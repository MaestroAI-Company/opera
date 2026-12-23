import { IAIProvider } from './IAIProvider';
import { ToolCall } from '../tools/ITool';

//native llama runtime absent on web
export function getLlamaModelLabel(modelName: string): string {
  return modelName;
}

export type LlamaModelInfo = { id: string; label: string; sizeStr: string; legacy?: boolean };

export async function hydrateLegacyLiteRTModels(): Promise<void> {}

export function isLegacyLiteRTModel(): boolean {
  return false;
}

export function legacySearchQuery(modelName: string): string {
  return modelName;
}

export function getInstalledLlamaModels(): LlamaModelInfo[] {
  return [];
}

export function isLlamaModel(): boolean {
  return false;
}

export function isLlamaModelDownloaded(): boolean {
  return false;
}

export function deleteLlamaModel(): void {}

export class LlamaDownloadCancelled extends Error {
  constructor() {
    super('cancelled');
    this.name = 'LlamaDownloadCancelled';
  }
}

export async function getPendingLlamaDownload(): Promise<string | null> {
  return null;
}

export function cancelLlamaDownload(): void {}

export async function downloadLlamaModel(): Promise<void> {
  throw new Error('Local inference is not available on this platform');
}

export type LlamaDownloadSnapshot = { progress: number; etaSeconds: number; speedStr: string; sizeStr: string };

export function subscribeLlamaDownload(): () => void {
  return () => {};
}

export function getLlamaDownloadSnapshot(): LlamaDownloadSnapshot | null {
  return null;
}

export class LlamaProvider implements IAIProvider {
  async isAvailable(): Promise<boolean> {
    return false;
  }

  async getAvailableModels(): Promise<string[]> {
    return [];
  }

  async preloadModel(): Promise<void> {}

  async getModelCapabilities(): Promise<string[]> {
    return [];
  }

  async sendMessage(): Promise<{ toolCalls?: ToolCall[]; content?: string }> {
    throw new Error('Local inference is not available on this platform');
  }
}
