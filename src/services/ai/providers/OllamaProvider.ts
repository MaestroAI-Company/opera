import { IAIProvider } from './IAIProvider';
import { ToolCall, ToolDefinition } from '../tools/ITool';
import { NotificationService } from '../../notifications/NotificationService';
import { MessageMetrics } from '../../db/DatabaseService';
import { universalFetch } from '../utils/universalFetch';
import { setModelLoading } from '../modelLoading';

//unreachable ip blocks the socket
const PROBE_TIMEOUT_MS = 6000;
const TAGS_TIMEOUT_MS = 10000;

export class OllamaProvider implements IAIProvider {
  private baseUrl: string;
  private defaultHeaders: Record<string, string>;
  private contextLength: number;
  private keepAlive: number;

  constructor(baseUrl: string, defaultHeaders: Record<string, string> = {}, contextLength: number = 8192, keepAlive: number = 300) {
    this.baseUrl = baseUrl;
    this.defaultHeaders = defaultHeaders;
    this.contextLength = contextLength;
    this.keepAlive = keepAlive;
  }

  private isConfigured(): boolean {
    return this.baseUrl.length > 0;
  }

  //probe timeout gates the model list
  private async fetchWithTimeout(url: string, init: any, timeoutMs: number): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await universalFetch(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async isAvailable(): Promise<boolean> {
    if (!this.isConfigured()) return false;
    try {
      //web apps answer the root too
      const response = await this.fetchWithTimeout(`${this.baseUrl}/api/tags`, { headers: this.defaultHeaders }, PROBE_TIMEOUT_MS);
      if (!response.ok) {
        console.warn(`[Ollama] ${this.baseUrl} answered ${response.status} on the probe`);
        return false;
      }
      const data = await response.json().catch(() => null);
      return Array.isArray(data?.models);
    } catch (error) {
      console.warn(`[Ollama] probe failed for ${this.baseUrl}:`, error);
      return false;
    }
  }

  async getAvailableModels(): Promise<string[]> {
    if (!this.isConfigured()) return [];
    try {
      const response = await this.fetchWithTimeout(`${this.baseUrl}/api/tags`, { headers: this.defaultHeaders }, TAGS_TIMEOUT_MS);
      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Failed to fetch models: ${response.status} - ${text}`);
      }
      const data = await response.json();
      if (!Array.isArray(data?.models)) {
        throw new Error(`Unexpected /api/tags payload: ${JSON.stringify(data).slice(0, 200)}`);
      }
      const models = data.models.map((m: any) => m.name);
      console.log(`[Ollama] ${this.baseUrl} listed ${models.length} models`);
      return models;
    } catch (error) {
      console.warn(`[Ollama] could not list models from ${this.baseUrl}:`, error);
      return [];
    }
  }

  async preloadModel(modelName: string): Promise<void> {
    if (!this.isConfigured() || !modelName) return;
    try {
      //preload model
      await universalFetch(`${this.baseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.defaultHeaders },
        body: JSON.stringify({
          model: modelName,
          keep_alive: this.keepAlive,
          //load without generating
        }),
      });
    } catch (error) {
      console.warn(`Could not preload Ollama model "${modelName}":`, error);
    }
  }

  async getModelCapabilities(modelName: string): Promise<string[]> {
    if (!this.isConfigured()) return [];
    try {
      const response = await universalFetch(`${this.baseUrl}/api/show`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.defaultHeaders },
        body: JSON.stringify({ model: modelName }),
      });
      if (!response.ok) return [];
      const data = await response.json();
      return data.capabilities || [];
    } catch (error) {
      console.warn(`Could not fetch capabilities for "${modelName}" from Ollama:`, error);
      return [];
    }
  }

  async downloadService(modelName: string, onProgress?: (progress: number, etaSeconds: number, speedStr: string, sizeStr: string) => void): Promise<void> {
    if (!this.isConfigured()) throw new Error('AI server not configured');
    try {
      const response = await universalFetch(`${this.baseUrl}/api/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.defaultHeaders },
        body: JSON.stringify({
          name: modelName,
          stream: true
        }),
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Failed to pull model: ${response.status} - ${text}`);
      }

      if (!response.body) {
        throw new Error('No response body for streaming');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');

      const formatBytes = (bytes: number) => {
        if (bytes === 0 || !bytes) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
      };

      const downloadId = `ollama-${modelName}`;

      let lastCompleted = -1;
      let lastTime = Date.now();
      let smoothedSpeed = 0;

      const handleLine = (line: string) => {
        if (line.trim() === '') return;
        try {
          const parsed = JSON.parse(line);
          if (parsed.total && parsed.completed !== undefined) {
            const now = Date.now();

            if (lastCompleted === -1 || parsed.completed < lastCompleted) {
              //first chunk or new layer
              lastCompleted = parsed.completed;
              lastTime = now;
              smoothedSpeed = 0;
            } else {
              const elapsedSeconds = (now - lastTime) / 1000;
              if (elapsedSeconds >= 0.5) {
                const currentSpeed = (parsed.completed - lastCompleted) / elapsedSeconds;
                smoothedSpeed = smoothedSpeed === 0 ? currentSpeed : smoothedSpeed * 0.7 + currentSpeed * 0.3;
                lastCompleted = parsed.completed;
                lastTime = now;
              }
            }

            const etaSeconds = smoothedSpeed > 0 ? (parsed.total - parsed.completed) / smoothedSpeed : 0;

            const sizeStr = `${formatBytes(parsed.completed)} / ${formatBytes(parsed.total)}`;
            const speedStr = smoothedSpeed > 0 ? `${formatBytes(smoothedSpeed)}/s` : 'Calcul...';
            const progress = parsed.total > 0 ? parsed.completed / parsed.total : 0;

            if (onProgress) {
              onProgress(progress, etaSeconds, speedStr, sizeStr);
            }

            NotificationService.displayDownloadProgress(
              downloadId,
              `Ollama ${modelName}`,
              progress,
              etaSeconds,
              speedStr,
              sizeStr
            );
          }
        } catch {
          //ignore incomplete json
        }
      };

      //json split across network chunks
      let pendingLine = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const lines = (pendingLine + decoder.decode(value, { stream: true })).split('\n');
        //line complete only at newline
        pendingLine = lines.pop() ?? '';

        for (const line of lines) {
          handleLine(line);
        }
      }
      //stream may end newline-less
      handleLine(pendingLine);
      await NotificationService.displayDownloadFinished(downloadId, `Ollama ${modelName}`);
    } catch (error) {
      console.error('Error pulling Ollama model:', error);
      await NotificationService.cancelNotification(`ollama-${modelName}`);
      throw error;
    }
  }

  async sendMessage(
    modelName: string,
    systemPrompt: string,
    messages: { role: string; content: string; images?: string[]; tool_calls?: any[] }[],
    onChunk: (chunk: string) => void,
    signal?: AbortSignal,
    options?: { think?: boolean | string; tools?: ToolDefinition[] },
    onMetrics?: (metrics: MessageMetrics) => void
  ): Promise<{ toolCalls?: ToolCall[], content?: string }> {
    if (!this.isConfigured()) throw new Error('AI server not configured');
    let cleared = false;
    const emitChunk = (chunk: string) => {
      if (!cleared) {
        cleared = true;
        setModelLoading(null);
      }
      onChunk(chunk);
    };
    setModelLoading({});
    try {
      const payload: any = {
        model: modelName,
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages.map(m => ({
            ...m,
            images: m.images && m.images.length > 0 ? m.images : undefined
          }))
        ],
        stream: true,
        think: options?.think,
        keep_alive: this.keepAlive,
        options: { num_ctx: this.contextLength },
      };

      //add tools if provided
      if (options?.tools && options.tools.length > 0) {
        payload.tools = options.tools;
      }
      
      //payload serialization was overhead
      if (__DEV__) {
        console.log(`[OllamaProvider] sending request to ${modelName}`, {
          tools: payload.tools?.length ?? 0,
          think: payload.think,
        });
      }

      const response = await universalFetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.defaultHeaders },
        body: JSON.stringify(payload),
        signal,
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`HTTP error! status: ${response.status} - ${errorText}`);
      }

      if (!response.body) {
        throw new Error('No response body for streaming');
      }

      //read stream chunks
      
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      
      let isThinkingMode = false;
      const collectedToolCalls: ToolCall[] = [];

      let accumulatedContent = '';

      const handleLine = (line: string) => {
        if (line.trim() === '') return;
        try {
          const parsed = JSON.parse(line);

          if (parsed.message) {
            //handle thinking stream
            if (typeof parsed.message.thinking === 'string' && parsed.message.thinking.length > 0) {
              if (!isThinkingMode) {
                emitChunk("<think>\n");
                isThinkingMode = true;
              }
              emitChunk(parsed.message.thinking);
            }

            //handle content stream
            if (typeof parsed.message.content === 'string' && parsed.message.content.length > 0) {
              if (isThinkingMode) {
                emitChunk("\n</think>\n");
                isThinkingMode = false;
              }
              accumulatedContent += parsed.message.content;
              emitChunk(parsed.message.content);
            }

            //collect tool calls
            if (parsed.message.tool_calls && Array.isArray(parsed.message.tool_calls)) {
              collectedToolCalls.push(...parsed.message.tool_calls);
            }
          }

          //read stats from final chunk
          if (parsed.done && onMetrics) {
            const evalNs = parsed.eval_duration || 0;
            const timeSec = evalNs > 0 ? evalNs / 1e9 : (parsed.total_duration || 0) / 1e9;
            const tokens = parsed.eval_count;
            const promptTokens = parsed.prompt_eval_count;
            const promptEvalNs = parsed.prompt_eval_duration || 0;
            onMetrics({
              model: modelName,
              timeSec,
              ttftSec: promptEvalNs > 0 ? promptEvalNs / 1e9 : undefined,
              tokens: tokens || undefined,
              tokensPerSec: timeSec > 0 && tokens ? tokens / timeSec : undefined,
              contextTokens: promptTokens ? promptTokens + (tokens || 0) : undefined
            });
          }
        } catch {
          console.warn('Failed to parse Ollama chunk:', line);
        }
      };

      //json split across network chunks
      let pendingLine = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const lines = (pendingLine + decoder.decode(value, { stream: true })).split('\n');
        //line complete only at newline
        pendingLine = lines.pop() ?? '';

        for (const line of lines) {
          handleLine(line);
        }
      }
      //stream may end newline-less
      handleLine(pendingLine);

      //close thinking mode if stream ended abruptly
      if (isThinkingMode) {
        emitChunk("\n</think>\n");
      }

      return {
        toolCalls: collectedToolCalls.length > 0 ? collectedToolCalls : undefined,
        content: accumulatedContent.trim()
      };
    } finally {
      setModelLoading(null);
    }
  }
}
