import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import type { LocalBackend, LocalModelSheet, LocalModelStatus } from './LocalProvider';
import { formatBytes } from './huggingFaceCatalog';
import { t } from '../../../i18n';
import { MessageMetrics } from '../../db/DatabaseService';
import { ToolCall, ToolDefinition } from "../tools/ITool";
import {
  parseToolCalls,
  buildToolSystemPrompt,
  buildToolResultsPrompt,
  extractContentBeforeToolCalls,
  normalizeName,
} from "../tools/toolCallParser";

const MODULE =
  Platform.OS === "android" ? (NativeModules.AICoreModule as any) : null;

//variant part of the label
const VARIANT_LABELS: Record<string, string> = {
  "aicore-nano-full-stable": "Full (Stable)",
  "aicore-nano-fast-stable": "Fast (Stable)",
  "aicore-nano-full-preview": "Full (Preview)",
  "aicore-nano-fast-preview": "Fast (Preview)",
};

type ModelInfo = {
  status?: number;
  baseModelName?: string;
  tokenLimit?: number;
  thinking?: boolean;
  functionCalling?: boolean;
};

//filled when the sdk is queried
const infoCache = new Map<string, ModelInfo>();

//nano-v4 reads as nano 4
function nanoVersion(baseModelName?: string): string | undefined {
  const match = baseModelName?.match(/(\d+)/);
  return match ? match[1] : undefined;
}

//short label drops the family
export function getAICoreModelLabel(modelName: string, short = false): string {
  const variant = VARIANT_LABELS[modelName];
  if (!variant) return modelName;
  const version = nanoVersion(infoCache.get(modelName)?.baseModelName);
  if (short) return version ? `Nano ${version} - ${variant}` : variant;
  return `Gemini Nano${version ? ` ${version}` : ""} - ${variant}`;
}

//ml kit FeatureStatus codes
const STATUS: Record<number, LocalModelStatus> = {
  0: "unavailable",
  1: "downloadable",
  2: "downloading",
  3: "available",
};

type ChatMessage = {
  role: string;
  content: string;
  images?: string[];
  tool_calls?: any[];
};

type Part =
  | { text: string }
  | { image: string }
  | { functionCall: { id?: string; name: string; arguments: Record<string, any> } }
  | { functionResponse: { id?: string; name: string; result: string } };

type Turn = { role: "user" | "model"; parts: Part[] };

const stripThink = (s: string) => s.replace(/<think>[\s\S]*?(?:<\/think>|$)/g, "").trim();

//nano sends a few words every quarter second
const PACE_MS = 40;
const PACE_STEPS = 6;

//spreads each chunk until the next one arrives
function createPacer(emit: (chunk: string) => void) {
  let queue = "";
  let timer: ReturnType<typeof setInterval> | null = null;
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
  const tick = () => {
    if (!queue) return stop();
    const size = Math.ceil(queue.length / PACE_STEPS);
    emit(queue.slice(0, size));
    queue = queue.slice(size);
  };
  return {
    push(text: string) {
      queue += text;
      if (!timer) timer = setInterval(tick, PACE_MS);
    },
    flush() {
      stop();
      if (queue) emit(queue);
      queue = "";
    },
  };
}

//chat history to ml kit contents
function toContents(messages: ChatMessage[], nativeTools: boolean): Turn[] {
  const turns: Turn[] = [];
  //tool results answer calls in order
  const pending: { id?: string; name: string }[] = [];
  const add = (role: Turn["role"], parts: Part[]) => {
    if (parts.length === 0) return;
    const last = turns[turns.length - 1];
    //same role turns merge
    if (last && last.role === role) last.parts.push(...parts);
    else turns.push({ role, parts });
  };

  for (const m of messages) {
    if (m.role === "tool") {
      const call = pending.shift();
      if (nativeTools && call) {
        add("user", [{ functionResponse: { id: call.id, name: call.name, result: m.content } }]);
      } else {
        const text = buildToolResultsPrompt("", [`[SYSTEM: Automated Tool Execution Result]\n${m.content}`]).trim();
        add("user", [{ text }]);
      }
      continue;
    }
    const parts: Part[] = [];
    const text = m.role === "assistant" ? stripThink(m.content ?? "") : (m.content ?? "");
    if (text.trim().length > 0) parts.push({ text });
    if (m.role === "assistant") {
      for (const tc of m.tool_calls ?? []) {
        const name = tc?.function?.name;
        if (!name) continue;
        pending.push({ id: tc.id, name });
        if (nativeTools) {
          parts.push({ functionCall: { id: tc.id, name, arguments: tc.function.arguments ?? {} } });
        } else {
          parts.push({ text: JSON.stringify({ tool_calls: [{ function: { name, arguments: tc.function.arguments ?? {} } }] }) });
        }
      }
      add("model", parts);
    } else {
      for (const img of m.images ?? []) if (img) parts.push({ image: img });
      add("user", parts);
    }
  }
  //history must start on a user turn
  while (turns.length > 0 && turns[0].role !== "user") turns.shift();
  return turns;
}

export class AICoreProvider implements LocalBackend {
  private supported(): boolean {
    return MODULE !== null;
  }

  private async readInfo(modelName: string): Promise<ModelInfo> {
    try {
      const info: ModelInfo = (await MODULE.getModelInfo(modelName)) ?? {};
      infoCache.set(modelName, info);
      return info;
    } catch (e) {
      console.warn("AICore getModelInfo error:", e);
      return infoCache.get(modelName) ?? {};
    }
  }

  async isAvailable(): Promise<boolean> {
    if (!this.supported()) return false;
    try {
      return !!(await MODULE.isAvailable());
    } catch (e) {
      console.warn("AICore isAvailable error:", e);
      return false;
    }
  }

  async getAvailableModels(): Promise<string[]> {
    if (!this.supported()) return [];
    try {
      const ids: string[] = await MODULE.getAvailableModels();
      const infos = await Promise.all(ids.map((id) => this.readInfo(id)));
      const byId = new Map(ids.map((id, i) => [id, infos[i]]));
      //preview pointing at the stable model is a duplicate
      return ids.filter((id) => {
        //variants this device cannot run stay hidden
        if (STATUS[byId.get(id)?.status ?? -1] === "unavailable") return false;
        if (!id.endsWith("-preview")) return true;
        const preview = byId.get(id)?.baseModelName;
        const stable = byId.get(id.replace(/-preview$/, "-stable"))?.baseModelName;
        return !preview || preview !== stable;
      });
    } catch (e) {
      console.warn("AICore getAvailableModels error:", e);
      return [];
    }
  }

  async preloadModel(modelName: string): Promise<void> {
    if (!this.supported()) return;
    try {
      //warm up client
      await MODULE.checkStatus(modelName);
    } catch (e) {
      console.warn("AICore preloadModel error:", e);
    }
  }

  async getModelCapabilities(modelName: string): Promise<string[]> {
    if (!this.supported()) return [];
    const caps = ["vision"];
    //native tool calls need the function calling feature
    if (await this.functionCallingFor(modelName)) caps.push("tools");
    if (await this.thinkingModeFor(modelName)) caps.push("thinking");
    return caps;
  }

  async getModelSheet(): Promise<LocalModelSheet> {
    const ids = await this.getAvailableModels();
    const models = ids.map((id) => {
      const info = infoCache.get(id) ?? {};
      return {
        id,
        label: getAICoreModelLabel(id),
        status: info.status !== undefined ? STATUS[info.status] : undefined,
        version: info.baseModelName || undefined,
        contextTokens: info.tokenLimit,
        thinking: info.thinking,
      };
    });
    //ml kit api, gemini nano only
    return { runtime: "ML Kit GenAI · AICore", family: "Gemini Nano", canDownload: true, models };
  }

  //aicore fetches the model, app reports progress
  async downloadService(
    modelName: string,
    onProgress?: (progress: number, etaSeconds: number, speedStr: string, sizeStr: string) => void
  ): Promise<void> {
    if (!this.supported()) throw new Error(t('settings.local.aicoreUnavailable'));
    const sub = DeviceEventEmitter.addListener("AICoreDownload", (e: any) => {
      if (e.modelName !== modelName) return;
      const total = Number(e.total) || 0;
      const done = Number(e.downloaded) || 0;
      const sizeStr = total > 0 ? `${formatBytes(done)} / ${formatBytes(total)}` : formatBytes(done);
      onProgress?.(total > 0 ? done / total : 0, 0, "", sizeStr);
    });
    try {
      await MODULE.download(modelName);
    } finally {
      sub.remove();
    }
  }

  //native calls need the function calling feature
  private async functionCallingFor(modelName: string): Promise<boolean> {
    const cached = infoCache.get(modelName)?.functionCalling;
    if (cached !== undefined) return cached;
    try {
      const supported = !!(await MODULE.isFunctionCallingAvailable(modelName));
      infoCache.set(modelName, { ...infoCache.get(modelName), functionCalling: supported });
      return supported;
    } catch (e) {
      console.warn(`AICore isFunctionCallingAvailable check failed for ${modelName}:`, e);
      return false;
    }
  }

  //thinking needs the thinking feature
  private async thinkingModeFor(modelName: string): Promise<boolean> {
    const cached = infoCache.get(modelName)?.thinking;
    if (cached !== undefined) return cached;
    try {
      const supported = !!(await MODULE.isThinkingModeAvailable(modelName));
      infoCache.set(modelName, { ...infoCache.get(modelName), thinking: supported });
      return supported;
    } catch (e) {
      console.warn(`AICore isThinkingModeAvailable check failed for ${modelName}:`, e);
      return false;
    }
  }

  //transient aicore inference error
  //retry once on transient failure
  private isTransientAICoreError(e: any): boolean {
    const msg = String(e?.message ?? e ?? '');
    return /INFERENCE_ERROR|ErrorCode 200|Inference failed/i.test(msg);
  }

  async sendMessage(
    modelName: string,
    systemPrompt: string,
    messages: ChatMessage[],
    onChunk: (chunk: string) => void,
    signal?: AbortSignal,
    options?: { think?: boolean | string; tools?: ToolDefinition[] },
    onMetrics?: (metrics: MessageMetrics) => void
  ): Promise<{ toolCalls?: ToolCall[], content?: string }> {
    if (!this.supported()) throw new Error('AICore not available on this device');
    //check requested features before any request or feature check
    if (options?.think) {
      const thinking = await this.thinkingModeFor(modelName);
      if (!thinking) {
        throw new Error(`Thinking mode is not available for ${modelName} on this device`);
      }
    }
    if (options?.tools?.length) {
      const functionCalling = await this.functionCallingFor(modelName);
      if (!functionCalling) {
        throw new Error(`Function calling is not available for ${modelName} on this device`);
      }
    }
    //say why the model refuses instead of a native error
    const status = await MODULE.checkStatus(modelName).catch(() => 3);
    if (STATUS[status] === 'unavailable') throw new Error(t('settings.local.aicoreUnavailable'));
    if (STATUS[status] === 'downloading') throw new Error(t('settings.local.aicoreDownloading'));
    try {
      return await this.sendMessageOnce(modelName, systemPrompt, messages, onChunk, signal, options, onMetrics);
    } catch (e: any) {
      if (signal?.aborted || !this.isTransientAICoreError(e)) throw e;
      //brief backoff then retry
      await new Promise(res => setTimeout(res, 300));
      if (signal?.aborted) throw e;
      return this.sendMessageOnce(modelName, systemPrompt, messages, onChunk, signal, options, onMetrics);
    }
  }

  private async sendMessageOnce(
    modelName: string,
    systemPrompt: string,
    messages: ChatMessage[],
    onChunk: (chunk: string) => void,
    signal?: AbortSignal,
    options?: { think?: boolean | string; tools?: ToolDefinition[] },
    onMetrics?: (metrics: MessageMetrics) => void
  ): Promise<{ toolCalls?: ToolCall[], content?: string }> {
    const requestId = `aicore_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const startTime = Date.now();

    const tools = options?.tools ?? [];
    const hasTools = tools.length > 0;
    const nativeTools = hasTools && (await this.functionCallingFor(modelName));
    //only request thinking when the device model reports the feature
    const think = !!options?.think && (await this.thinkingModeFor(modelName));
    const knownNames = tools.map((t) => t.function.name);

    //prompt tools when not native
    const effectiveSystemPrompt = hasTools && !nativeTools
      ? buildToolSystemPrompt(systemPrompt, tools)
      : systemPrompt;

    const contents = toContents(messages, nativeTools);

    //payload serialization was overhead
    if (__DEV__) {
      console.log(`[AICoreProvider] sending request to ${modelName}`, {
        tools: tools.length,
        nativeTools,
        turns: contents.length,
        think,
      });
    }

    const onAbort = () => {
      if (MODULE.abortGeneration) MODULE.abortGeneration(requestId);
    };
    signal?.addEventListener("abort", onAbort);

    try {
      return await new Promise<{ toolCalls?: ToolCall[], content?: string }>(
        (resolve, reject) => {
          let accumulated = "";
          //stream mode state
          let streamMode: boolean | null = hasTools && !nativeTools ? null : true;
          const pacer = createPacer(onChunk);

          const tokenSub = DeviceEventEmitter.addListener(
            "AICoreToken",
            (e: any) => {
              if (e.requestId !== requestId || !e.chunk) return;

              accumulated += e.chunk;

              if (streamMode === true) {
                pacer.push(e.chunk);
                return;
              }

              if (streamMode === null) {
                const trimmed = accumulated.trimStart();
                if (trimmed.length === 0) return;

                //tolerate markdown json
                const isMarkdown = trimmed.startsWith("```");
                if (isMarkdown && trimmed.length < 10) return; //wait for full json block

                if (trimmed.startsWith("{") || trimmed.startsWith("```json")) {
                  //stream tool call for ui
                  streamMode = true;
                  pacer.push(accumulated);
                } else {
                  //flush normal text
                  streamMode = true;
                  pacer.push(accumulated);
                }
              }
            },
          );
          const errorSub = DeviceEventEmitter.addListener(
            "AICoreError",
            (e: any) => {
              if (e.requestId !== requestId) return;
              pacer.flush();
              tokenSub.remove();
              errorSub.remove();
              reject(new Error(e.message || "AICore generation error"));
            },
          );
          const cleanup = () => {
            //the reply ends with all its text
            pacer.flush();
            tokenSub.remove();
            errorSub.remove();
            signal?.removeEventListener("abort", onAbort);
          };

          MODULE.generateContentStream(
            modelName,
            effectiveSystemPrompt,
            JSON.stringify(contents),
            nativeTools ? JSON.stringify(tools) : null,
            think,
            requestId,
          )
            .then((result: { text?: string; functionCalls?: string } | null) => {
              cleanup();
              onMetrics?.({ model: modelName, timeSec: (Date.now() - startTime) / 1000 });
              if (!hasTools) {
                resolve({});
                return;
              }
              if (nativeTools) {
                const calls: { id?: string | null; name: string; arguments: Record<string, any> }[] =
                  result?.functionCalls ? JSON.parse(result.functionCalls) : [];
                if (calls.length === 0) {
                  resolve({});
                  return;
                }
                const toolCalls: ToolCall[] = calls.map((c) => ({
                  id: c.id ?? undefined,
                  function: {
                    name: knownNames.find((n) => normalizeName(n) === normalizeName(c.name)) ?? c.name,
                    arguments: c.arguments ?? {},
                  },
                }));
                resolve({ toolCalls, content: stripThink(accumulated) });
                return;
              }
              //parse accumulated json
              const cleanedAccumulated = accumulated.replace(/<think>[\s\S]*?(?:<\/think>|$)/g, '');
              const toolCalls = parseToolCalls(cleanedAccumulated, knownNames);
              if (toolCalls) {
                resolve({ toolCalls, content: extractContentBeforeToolCalls(accumulated) });
              } else {
                //flush non tool text if not already flushed
                if (streamMode !== true) {
                  onChunk(accumulated);
                }
                resolve({});
              }
            })
            .catch((e: any) => {
              cleanup();
              reject(
                e instanceof Error ? e : new Error(String(e?.message ?? e)),
              );
            });
        },
      );
    } catch (e) {
      signal?.removeEventListener("abort", onAbort);
      throw e;
    }
  }
}
