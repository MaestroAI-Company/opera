import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import type { LocalBackend, LocalModelSheet, LocalModelStatus } from './LocalProvider';
import { currentPlatform } from './sources';
import { t } from '../../../i18n';
import { MessageMetrics } from '../../db/DatabaseService';
import { ToolCall, ToolDefinition } from "../tools/ITool";
import { buildToolResultsPrompt, normalizeName } from "../tools/toolCallParser";

const MODEL_ID = "apple-fm-system";
//populated once native info resolves
let cachedVariant = "";

export function getAppleFMModelLabel(modelName: string, short = false): string {
  if (short) return cachedVariant || "Apple Foundation Model";
  return "Apple Foundation Model";
}

type AppleFMInfo = { status: number; variant?: string; contextSize?: number; vision?: boolean; tools?: boolean };

//status codes from the native side
type AppleFMNative = {
  info(): Promise<AppleFMInfo>;
  //resolves with the tool calls json
  generate(requestId: string, system: string, prompt: string, image: string | null, tools: string | null, onChunk: (chunk: string) => void): Promise<string | null>;
  abort(requestId: string): void;
};

const STATUS: Record<number, LocalModelStatus> = {
  0: "unavailable",
  1: "unavailable",
  2: "downloading",
  3: "available",
};

function iosNative(): AppleFMNative | null {
  const module = NativeModules.AppleFMModule;
  if (!module) return null;
  const emitter = new NativeEventEmitter(module);
  return {
    info: () => module.info(),
    generate: (requestId, system, prompt, image, tools, onChunk) => {
      const sub = emitter.addListener("AppleFMToken", (e: any) => {
        if (e.requestId === requestId && e.chunk) onChunk(e.chunk);
      });
      return module.generate(requestId, system, prompt, image, tools).finally(() => sub.remove());
    },
    abort: (requestId) => module.abort(requestId),
  };
}

export function isMacDesktop(): boolean {
  return currentPlatform() === "desktop" && /Mac/.test(navigator.userAgent);
}

function desktopNative(): AppleFMNative {
  return {
    info: async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      return invoke<AppleFMInfo>("afm_info");
    },
    generate: async (requestId, system, prompt, image, tools, onChunk) => {
      const { invoke } = await import("@tauri-apps/api/core");
      const { listen } = await import("@tauri-apps/api/event");
      const unlisten = await listen<{ requestId: string; chunk: string }>("afm-token", (e) => {
        if (e.payload.requestId === requestId && e.payload.chunk) onChunk(e.payload.chunk);
      });
      try {
        //empty means no tool call
        return (await invoke<string>("afm_generate", { requestId, system, prompt, image, tools })) || null;
      } finally {
        unlisten();
      }
    },
    abort: (requestId) => {
      import("@tauri-apps/api/core").then(({ invoke }) => invoke("afm_abort", { requestId }));
    },
  };
}

function resolveNative(): AppleFMNative | null {
  if (Platform.OS === "ios") return iosNative();
  if (isMacDesktop()) return desktopNative();
  return null;
}

const native = resolveNative();

export class AppleFMProvider implements LocalBackend {
  private async info(): Promise<AppleFMInfo> {
    if (!native) return { status: 0 };
    try {
      const result = await native.info();
      if (result.variant) cachedVariant = result.variant;
      return result;
    } catch (e) {
      console.warn("AppleFM info error:", e);
      return { status: 0 };
    }
  }

  async isAvailable(): Promise<boolean> {
    return (await this.info()).status !== 0;
  }

  async getAvailableModels(): Promise<string[]> {
    return (await this.info()).status !== 0 ? [MODEL_ID] : [];
  }

  async preloadModel(modelName: string): Promise<void> {}

  async getModelCapabilities(modelName: string): Promise<string[]> {
    const { vision, tools } = await this.info();
    return [...(vision ? ["vision"] : []), ...(tools ? ["tools"] : [])];
  }

  async getModelSheet(): Promise<LocalModelSheet> {
    const { status, variant, contextSize } = await this.info();
    return {
      runtime: "Foundation Models · Apple Intelligence",
      family: "Apple Foundation Model",
      models: [{ id: MODEL_ID, label: getAppleFMModelLabel(MODEL_ID), status: STATUS[status], version: variant, contextTokens: contextSize }],
    };
  }

  async sendMessage(
    modelName: string,
    systemPrompt: string,
    messages: {
      role: string;
      content: string;
      images?: string[];
      tool_calls?: any[];
    }[],
    onChunk: (chunk: string) => void,
    signal?: AbortSignal,
    options?: { think?: boolean | string; tools?: ToolDefinition[] },
    onMetrics?: (metrics: MessageMetrics) => void
  ): Promise<{ toolCalls?: ToolCall[], content?: string }> {
    if (!native) throw new Error('Apple Foundation Models not available on this device');
    //say why the model refuses instead of a native error
    const { status } = await this.info();
    if (status === 1) throw new Error(t('settings.local.appleIntelligenceOff'));
    if (status === 2) throw new Error(t('settings.local.appleModelNotReady'));
    const requestId = `applefm_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const startTime = Date.now();
    let firstTokenAt = 0;

    //native tools, swift captures the calls
    const tools = options?.tools ?? [];

    //build prompt
    const prompt = messages
      .filter((m) => m.role !== "tool")
      .map((m) => m.content)
      .filter((s) => s && s.trim().length > 0)
      .join("\n\n");

    //add tool results
    const toolResults = messages
      .filter((m) => m.role === "tool")
      .map((m) => `[SYSTEM: Automated Tool Execution Result]\n${m.content}`);
    const fullPrompt = buildToolResultsPrompt(prompt, toolResults);

    const firstImage =
      messages
        .flatMap((m) => m.images ?? [])
        .find((img) => img && img.length > 0) ?? null;

    const onAbort = () => native.abort(requestId);
    signal?.addEventListener("abort", onAbort);

    let accumulated = "";
    let callsJson: string | null = null;

    try {
      callsJson = await native.generate(
        requestId,
        systemPrompt,
        fullPrompt,
        firstImage,
        tools.length > 0 ? JSON.stringify(tools) : null,
        (chunk) => {
          if (chunk && !firstTokenAt) firstTokenAt = Date.now();
          accumulated += chunk;
          onChunk(chunk);
        },
      );
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }

    onMetrics?.({ model: modelName, timeSec: (Date.now() - startTime) / 1000, ttftSec: firstTokenAt ? (firstTokenAt - startTime) / 1000 : undefined });
    if (!callsJson) return {};

    const knownNames = tools.map((t) => t.function.name);
    const calls: { name: string; arguments?: Record<string, any> }[] = JSON.parse(callsJson);
    const toolCalls: ToolCall[] = calls.map((c) => ({
      function: {
        name: knownNames.find((n) => normalizeName(n) === normalizeName(c.name)) ?? c.name,
        arguments: c.arguments ?? {},
      },
    }));
    return { toolCalls, content: accumulated.trim() };
  }
}
