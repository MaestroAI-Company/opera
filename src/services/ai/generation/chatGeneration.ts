import { AIModule } from '../AIModule';
import { isLocalModel } from '../providers/LocalProvider';
import { Message, MessageMetrics } from '../../db/DatabaseService';
import { WidgetManager } from '../../widgets/WidgetManager';
import { SYSTEM_PROMPTS } from '../../../../constants/prompts';
import { buildPersonalitySegment } from '../../../../constants/personality';
import { Settings } from '../../settings/SettingsService';
import { ToolSource } from '../tools/ITool';
import { ToolManager } from '../tools/ToolManager';
import { extractCitedUrls } from './citations';
import { buildMentionSegment, resolveMentions } from '../mentions';
import { estimateTokens } from '../tokens';
import { getPromptTierOverride } from '../providers/sources';
import { modelContextCap } from '../providers/huggingFaceCatalog';

//marker when user stops generation
export const INTERRUPTED_MARKER = '\n\n_The user interrupted the response_';

export type ChatHistoryEntry = {
  role: string;
  content: string;
  images?: string[];
};

export type ReplyStatus = 'done' | 'aborted' | 'error';

export type ReplyOutcome = {
  status: ReplyStatus;
  //streamed content with marker if aborted
  content: string;
  metrics?: MessageMetrics;
  sources?: ToolSource[];
  //raw provider error message
  error?: string;
};

type ModelTier = 'small' | 'medium' | 'large';

//parameter billions read from model names
function parseParamsB(model: string): number | null {
  const match = model.match(/(\d+(?:\.\d+)?)\s*([bm])(?![a-z])/i);
  if (!match) return null;
  const value = parseFloat(match[1]);
  return match[2].toLowerCase() === 'm' ? value / 1000 : value;
}

//cache size forcing small prompt
const SMALL_CACHE_TOKENS = 2048;

//small windows cannot afford full prompt
function modelTier(model: string): ModelTier {
  //user choice beats detection
  const source = AIModule.getActiveSource();
  const chosen = getPromptTierOverride(source.service, source.url, model);
  return chosen ?? autoPromptTier(model, source.service);
}

//tier picked when no override is set
export function autoPromptTier(model: string, service: string): ModelTier {
  //nano full handles the medium prompt
  if (model.startsWith('aicore-nano-full')) return 'medium';
  if (isLocalModel(model)) return 'small';
  //tiny cache needs the small prompt
  const cap = service === 'llama' ? modelContextCap(model) : 0;
  if (cap > 0 && cap <= SMALL_CACHE_TOKENS) return 'small';
  const paramsB = parseParamsB(model);
  if (paramsB === null) {
    //unknown sizes: on-device small, servers large
    return service === 'llama' ? 'small' : 'large';
  }
  if (paramsB < 3) return 'small';
  if (paramsB <= 14) return 'medium';
  return 'large';
}

const PROMPT_BY_TIER: Record<ModelTier, string> = {
  small: SYSTEM_PROMPTS.DEFAULT_SMALL,
  medium: SYSTEM_PROMPTS.DEFAULT_MEDIUM,
  large: SYSTEM_PROMPTS.DEFAULT,
};

//instruction then app prompt then extras
export function buildSystemPrompt(model: string, userInstruction: string, extraSegment = ''): string {
  return promptForTier(modelTier(model), userInstruction, extraSegment);
}

//browser url lives in screen text
const BROWSER_PACKAGE = /chrome|firefox|browser|brave|vivaldi|duckduckgo|sbrowser/i;
const URL_IN_TEXT = /https?:\/\/[^\s"'<>]+/i;
//address bars often drop the scheme
const HOST_PATH_IN_TEXT = /\b(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s"'<>]*/i;

//latest capture keeps steering the conversation
export function screenContextSegment(messages: Pick<Message, 'screenContext'>[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const ctx = messages[i].screenContext;
    if (!ctx) continue;
    const parts = ['\n\n---\n\n# Screen Context'];
    if (ctx.appPackage) parts.push(`Foreground app: ${ctx.appPackage}`);
    const text = ctx.text?.trim();
    //url bar identifies the page
    if (text && ctx.appPackage && BROWSER_PACKAGE.test(ctx.appPackage)) {
      const found = text.match(URL_IN_TEXT)?.[0] ?? text.match(HOST_PATH_IN_TEXT)?.[0];
      if (found) {
        const url = found.replace(/[.,;:]+$/, '');
        parts.push(`Page URL: ${/^https?:/i.test(url) ? url : `https://${url}`}`);
      }
    }
    if (text) parts.push(`Visible text on screen:\n"""\n${text}\n"""`);
    if (parts.length === 1) return '';
    //without this the model treats the screen as inert data
    parts.splice(1, 0, 'This is what the user is looking at right now, behind this chat. When their message has no other subject ("summarize", "translate", "explain this", "reply to it") or says "this", "here", "the article", it refers to this screen: act on it directly. Never ask what to summarize and never say you cannot see the screen.');
    return parts.join('\n');
  }
  return '';
}

//headroom for replies and template overhead
const CONTEXT_MARGIN = 512;

//smallest context that still fits the system prompt
export function contextFloorTokens(service: string, userInstruction: string): number {
  const settings = Settings.getCached();
  //other sources assume their usual tier
  const prompt = settings.aiService === service
    ? buildSystemPrompt(settings.ollamaModel, userInstruction)
    : promptForTier(service === 'llama' ? 'small' : 'large', userInstruction);
  return estimateTokens(prompt) + CONTEXT_MARGIN;
}

//chat template tokens per message
const MESSAGE_OVERHEAD_TOKENS = 5;
//typical vision encoder cost
const IMAGE_TOKENS = 512;

type ContextMessage = { content: string; images?: string[]; metrics?: MessageMetrics };

function estimateMessageTokens(message: ContextMessage): number {
  return estimateTokens(message.content) + MESSAGE_OVERHEAD_TOKENS + (message.images?.length ?? 0) * IMAGE_TOKENS;
}

//weight of the next request
export function estimateContextTokens(model: string, userInstruction: string, messages: ContextMessage[]): number {
  let exact = 0;
  let start = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const metrics = messages[i].metrics;
    //provider count beats estimation
    if (metrics?.contextTokens && metrics.model === model) {
      exact = metrics.contextTokens;
      start = i + 1;
      break;
    }
  }
  const later = messages.slice(start).reduce((sum, m) => sum + estimateMessageTokens(m), 0);
  if (start > 0) return exact + later;

  const prompt = buildSystemPrompt(model, userInstruction) + AIModule.buildContextBlock(model);
  //small models get tools only via mentions
  const tools = modelTier(model) === 'small' ? [] : ToolManager.getDefinitions();
  return estimateTokens(prompt) + estimateTokens(JSON.stringify(tools)) + later;
}

function promptForTier(tier: ModelTier, userInstruction: string, extraSegment = ''): string {
  const instruction = userInstruction.trim();
  const appPrompt = PROMPT_BY_TIER[tier];
  const base = instruction.length > 0
    ? `${instruction}\n\n---\n\n${appPrompt}`
    : appPrompt;
  const personality = buildPersonalitySegment(Settings.getCached());
  //small models see widgets via @mentions
  const widgetSegment = tier === 'small' ? '' : WidgetManager.getSystemPromptSegment();
  return base + personality + widgetSegment + extraSegment;
}

//last mentions drive tools and widgets
function applyMentions(model: string, systemPrompt: string, history: ChatHistoryEntry[]): { systemPrompt: string; toolFilter?: string[] } {
  const small = modelTier(model) === 'small';
  const lastUser = [...history].reverse().find(m => m.role === 'user');
  const mentions = lastUser ? resolveMentions(lastUser.content) : [];
  //small models keep only mentioned tools
  const toolFilter = small ? mentions.filter(m => m.kind === 'tool').map(m => m.id) : undefined;
  if (mentions.length === 0) return { systemPrompt, toolFilter };

  const widgets = small
    ? mentions.filter(m => m.kind === 'widget').map(m => WidgetManager.getWidget(m.id)).filter(w => !!w)
    : [];
  const widgetSegment = widgets.length > 0 ? WidgetManager.getSystemPromptSegment(widgets) : '';
  return { systemPrompt: systemPrompt + widgetSegment + buildMentionSegment(mentions), toolFilter };
}

function isAbortError(error: any): boolean {
  const message = String(error?.message ?? '').toLowerCase();
  return error?.name === 'AbortError' || message.includes('aborted') || message.includes('cancel');
}

//keep model-cited sources in citation order
function resolveCitedSources(content: string, recorded: ToolSource[] | undefined): ToolSource[] | undefined {
  const citedUrls = extractCitedUrls(content);
  if (citedUrls.length === 0) return undefined;
  return citedUrls.map(url => recorded?.find(s => s.url === url) ?? { url });
}

//not every provider reports token counts
function completeMetrics(metrics: MessageMetrics, content: string, think: boolean | string, model: string, systemPrompt: string): MessageMetrics {
  const tokens = metrics.tokens || estimateTokens(content);
  const tokensPerSec = metrics.tokensPerSec || (metrics.timeSec ? tokens / metrics.timeSec : undefined);
  const thinking = think === false ? 'none' : think === true ? 'high' : think;
  //standby rules only ride along in the screen saver
  const standby = systemPrompt.includes(SYSTEM_PROMPTS.STANDBY) ? ` + ${STANDBY_PROMPT_TAG}` : '';
  return { ...metrics, tokens, tokensPerSec, thinking, systemPrompt: modelTier(model) + standby };
}

export const STANDBY_PROMPT_TAG = 'standby';

//voice rules added to the live mode prompt
export const LIVE_PROMPT_SEGMENT = `\n\n---\n\n${SYSTEM_PROMPTS.LIVE}`;
export const LIVE_PROMPT_TAG = 'live';

//prompt label shown in the technical details
export function livePromptLabel(model: string): string {
  return `${modelTier(model)} + ${LIVE_PROMPT_TAG}`;
}

//base64 images bloat storage and sync
const IMAGE_DATA_URI = /!?\[[^\]]*\]\(data:image\/[^)]*\)/g;
const IMAGE_DATA_URI_TAIL = /!?\[[^\]]*\]\(data:image\/[^)]*$/;

//one streaming path for both screens
export async function streamAssistantReply(params: {
  model: string;
  systemPrompt: string;
  history: ChatHistoryEntry[];
  think: boolean | string;
  signal: AbortSignal;
  onContent: (content: string) => void;
  onMetrics?: (metrics: MessageMetrics) => void;
}): Promise<ReplyOutcome> {
  let content = '';
  //raw keeps images split across chunks
  let raw = '';
  let metrics: MessageMetrics | undefined;
  //consulted sources narrowed to cited ones
  let sources: ToolSource[] | undefined;
  const { systemPrompt, toolFilter } = applyMentions(params.model, params.systemPrompt, params.history);

  try {
    await AIModule.sendMessageWithTools(
      params.model,
      systemPrompt,
      params.history,
      (chunk) => {
        raw += chunk;
        if (raw.includes('data:image')) {
          raw = raw.replace(IMAGE_DATA_URI, '');
          content = raw.replace(IMAGE_DATA_URI_TAIL, '');
        } else {
          content = raw;
        }
        params.onContent(content);
      },
      params.signal,
      { think: params.think },
      (received) => {
        metrics = completeMetrics(received, content, params.think, params.model, params.systemPrompt);
        params.onMetrics?.(metrics);
      },
      (received) => {
        sources = received;
      },
      toolFilter
    );
    return { status: 'done', content, metrics, sources: resolveCitedSources(content, sources) };
  } catch (e) {
    if (isAbortError(e)) {
      content += INTERRUPTED_MARKER;
      params.onContent(content);
      return { status: 'aborted', content, metrics, sources: resolveCitedSources(content, sources) };
    }
    console.error('Assistant reply failed:', e);
    //caller picks the user wording
    return { status: 'error', content, metrics, sources: resolveCitedSources(content, sources), error: (e as any)?.message ?? String(e) };
  }
}
