import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { t } from '../../../i18n';
import { AppSettings, Settings } from '../../settings/SettingsService';
import { BASE_DEFAULTS } from '../../settings/schema';
import { HUB_URL_SCHEME, type HubProvider } from '../../hub/SamplerHubService';
import { getSecret, setSecret } from '../../mcp/mcpStorage';

//provider plus its server if any
export type ModelSource = {
  key: string;
  service: string;
  label: string;
  url: string;
};

export const PROVIDER_IDS = ['local', 'llama', 'ollama', 'openai', 'samplerhub'] as const;

export type ProviderId = (typeof PROVIDER_IDS)[number];

//tauri ships the web bundle, detect it
export type ProviderPlatform = 'android' | 'ios' | 'web' | 'desktop';

//providers with a reachable backend
const PROVIDER_PLATFORMS: Record<ProviderId, readonly ProviderPlatform[]> = {
  local: ['android', 'ios', 'web', 'desktop'],
  //mobile llama runtime or desktop server
  llama: ['android', 'ios', 'desktop'],
  ollama: ['android', 'ios', 'web', 'desktop'],
  openai: ['android', 'ios', 'web', 'desktop'],
  //platforms that ship the hub client
  samplerhub: ['android', 'desktop', 'web'],
};

export function currentPlatform(): ProviderPlatform {
  if (Platform.OS === 'android') return 'android';
  if (Platform.OS === 'ios') return 'ios';
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window ? 'desktop' : 'web';
}

//unsupported providers stay out of ui
export function isProviderSupported(id: string): boolean {
  const platforms = PROVIDER_PLATFORMS[id as ProviderId];
  //llama.rn ships arm64 and x86_64
  const archs = Device.supportedCpuArchitectures;
  if (id === 'llama' && Platform.OS === 'android' && archs && !archs.some((a) => a === 'arm64-v8a' || a === 'x86_64')) return false;
  return !!platforms && platforms.includes(currentPlatform());
}

//models that exist on this device only
export function isDeviceOnlyProvider(id: string): boolean {
  return id === 'local' || id === 'llama';
}

//loopback servers only work on this device
export function isLocalUrl(url: string): boolean {
  return /^(https?:\/\/)?(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?)(?=[:/?#]|$)/i.test(url.trim());
}

//retired hosted beta server
export const BETA_PROVIDER_ID = 'beta';

//provider id before the sampler hub rename
const LEGACY_HUB_PROVIDER_ID = 'operahub';

//any server speaking the openai protocol
export const OPENAI_PROVIDER_ID = 'openai';

//providers running on the paired sampler hub
export const HUB_PROVIDER_ID = 'samplerhub';

//filled by hub sync never cloud synced
let hubProviders: HubProvider[] = [];
let hubName = '';
//per hub server tuning on this device
export const HUB_PREFS_KEY = 'hubServerPrefs';
let hubServerPrefs: Record<string, Partial<OllamaServer>> = {};

export function setHubServerPrefs(prefs: Record<string, Partial<OllamaServer>>): void {
  hubServerPrefs = prefs;
}

export async function patchHubServer(url: string, patch: Partial<OllamaServer>): Promise<void> {
  hubServerPrefs = { ...hubServerPrefs, [url]: { ...hubServerPrefs[url], ...patch } };
  await Settings.setLocal(HUB_PREFS_KEY, JSON.stringify(hubServerPrefs));
}

export function setHubProviders(providers: HubProvider[], name: string): void {
  //hosted mcp servers are tools, not models
  hubProviders = providers.filter((p) => p.kind !== 'mcp');
  hubName = name;
}

export function getHubName(): string {
  return hubName;
}

//product name until the hub is known
//sampler device label, falls back to the generic name
export function getSamplerLabel(): string {
  return hubName || 'Sampler Hub';
}

export function getHubLabel(): string {
  return hubName || 'Sampler Hub';
}

export function getHubServers(): (OllamaServer & { kind: HubProvider['kind']; provider: string })[] {
  //hub name avoids clashing with local ollama
  return hubProviders.map((p) => {
    const isSampler = p.id === 'llamacpp';
    const providerName = isSampler ? getSamplerLabel() : p.name;
    return {
      ...hubServerPrefs[`${HUB_URL_SCHEME}${p.id}`],
      url: `${HUB_URL_SCHEME}${p.id}`,
      name: hubName && !isSampler ? `${providerName} · ${hubName}` : providerName,
      provider: providerName,
      id: `hub_${p.id}`,
      kind: p.kind,
    };
  });
}

//cached remote hub tuning options
let hubTuning: { ctxSize: number; keepAlive: number } | null = null;

export function setHubTuning(tuning: { ctxSize: number; keepAlive: number } | null): void {
  hubTuning = tuning;
}

//composite key for hub models
export const hubModelKeyOf = (url: string, model: string) => `${url}|${model}`;
export const splitHubModelKey = (key: string) => {
  const at = key.indexOf('|');
  return { url: key.slice(0, at), model: key.slice(at + 1) };
};

export function hubProviderKind(url: string): HubProvider['kind'] {
  return getHubServers().find((s) => s.url === url.trim())?.kind ?? 'ollama';
}

//tuning fields apply to ollama only
export type OllamaServer = {
  url: string;
  name: string;
  contextLength?: number;
  keepAlive?: number;
  //names the stored openai api key
  id?: string;
  //turned off server stays configured but leaves the pickers
  disabled?: boolean;
  //disabled ones hidden from pickers
  disabledModels?: string[];
  //user set caps win over detection
  capabilities?: Record<string, string[]>;
  //user picked system prompt size per model
  promptTiers?: Record<string, PromptTier>;
};

export const PROMPT_TIERS = ['small', 'medium', 'large'] as const;
export type PromptTier = (typeof PROMPT_TIERS)[number];

//legacy entries are plain url strings
function readServer(entry: unknown): OllamaServer | null {
  if (typeof entry === 'string') return entry.trim().length > 0 ? { url: entry.trim(), name: '' } : null;
  if (!entry || typeof entry !== 'object') return null;
  const raw = entry as Record<string, unknown>;
  const url = typeof raw.url === 'string' ? raw.url.trim() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (url.length === 0 && name.length === 0) return null;
  const server: OllamaServer = { url, name };
  if (typeof raw.contextLength === 'number') server.contextLength = raw.contextLength;
  if (typeof raw.keepAlive === 'number') server.keepAlive = raw.keepAlive;
  if (typeof raw.id === 'string' && raw.id.length > 0) server.id = raw.id;
  if (raw.disabled === true) server.disabled = true;
  if (Array.isArray(raw.disabledModels)) {
    const disabled = raw.disabledModels.filter((m): m is string => typeof m === 'string');
    if (disabled.length > 0) server.disabledModels = disabled;
  }
  if (raw.capabilities && typeof raw.capabilities === 'object') {
    const caps = Object.entries(raw.capabilities as Record<string, unknown>)
      .filter((e): e is [string, string[]] => Array.isArray(e[1]) && e[1].every((c) => typeof c === 'string'));
    if (caps.length > 0) server.capabilities = Object.fromEntries(caps);
  }
  if (raw.promptTiers && typeof raw.promptTiers === 'object') {
    const tiers = Object.entries(raw.promptTiers as Record<string, unknown>)
      .filter((e): e is [string, PromptTier] => PROMPT_TIERS.includes(e[1] as PromptTier));
    if (tiers.length > 0) server.promptTiers = Object.fromEntries(tiers);
  }
  return server;
}

//stored as a json array
function parseServers(raw: string): OllamaServer[] {
  try {
    const parsed = JSON.parse(raw || '[]');
    if (Array.isArray(parsed)) return parsed.map(readServer).filter((s): s is OllamaServer => s !== null);
  } catch {}
  return [];
}

//legacy url only seeds ollama
export function getOllamaServers(): OllamaServer[] {
  const seen = new Set<string>();
  //drop urls duplicated by old sync bug
  return parseServers(Settings.getCached().ollamaUrls).filter((s) => {
    const url = s.url.trim();
    if (url && seen.has(url)) return false;
    seen.add(url);
    return true;
  });
}

export function getOpenAIServers(): OllamaServer[] {
  return parseServers(Settings.getCached().openaiUrls);
}

export function newOpenAIServerId(): string {
  return `openai_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

//keep secrets out of cloud sync
const apiKeySecret = (id: string) => `${id}_key`;

export async function getOpenAIApiKey(url: string): Promise<string> {
  const server = getOpenAIServers().find((s) => s.url === url.trim());
  return server?.id ? ((await getSecret(apiKeySecret(server.id))) ?? '') : '';
}

export async function getOpenAIApiKeyById(id: string): Promise<string> {
  return (await getSecret(apiKeySecret(id))) ?? '';
}

export async function setOpenAIApiKey(id: string, value: string): Promise<void> {
  await setSecret(apiKeySecret(id), value.trim() || null);
}

export function serializeServers(servers: OllamaServer[]): string {
  const kept = servers
    .map((s) => ({ ...s, url: s.url.trim(), name: s.name.trim() }))
    .filter((s) => s.url.length > 0 || s.name.length > 0);
  return JSON.stringify(kept);
}

function findServer(service: string, url: string): OllamaServer | undefined {
  const servers =
    service === 'ollama'
      ? getOllamaServers()
      : service === OPENAI_PROVIDER_ID
        ? getOpenAIServers()
        : service === HUB_PROVIDER_ID
          ? getHubServers()
          : [];
  return servers.find((s) => s.url === url.trim());
}

export function getOnDeviceDisabledModels(): string[] {
  try {
    const parsed = JSON.parse(Settings.getCached().onDeviceDisabledModels || '[]');
    return Array.isArray(parsed) ? parsed.filter((m): m is string => typeof m === 'string') : [];
  } catch {
    return [];
  }
}

export function setOnDeviceDisabledModels(models: string[]): void {
  Settings.set('onDeviceDisabledModels', JSON.stringify(models));
}

function onDeviceCapabilities(): Record<string, string[]> {
  try {
    const parsed = JSON.parse(Settings.getCached().onDeviceCapabilities || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function setOnDeviceCapabilities(model: string, capabilities: string[]): void {
  const next = { ...onDeviceCapabilities(), [model]: capabilities };
  Settings.set('onDeviceCapabilities', JSON.stringify(next));
}

export function getDisabledModels(service: string, url: string): string[] {
  if (isDeviceOnlyProvider(service)) return getOnDeviceDisabledModels();
  return findServer(service, url)?.disabledModels ?? [];
}

export function getCapabilityOverride(service: string, url: string, model: string): string[] | undefined {
  if (isDeviceOnlyProvider(service)) {
    const caps = onDeviceCapabilities()[model];
    return Array.isArray(caps) ? caps : undefined;
  }
  return findServer(service, url)?.capabilities?.[model];
}

function llamaPromptTiers(): Record<string, PromptTier> {
  try {
    return JSON.parse(Settings.getCached().llamaPromptTiers) || {};
  } catch {
    return {};
  }
}

export function getPromptTierOverride(service: string, url: string, model: string): PromptTier | undefined {
  //on-device models have no server entry
  if (isDeviceOnlyProvider(service)) {
    const tier = llamaPromptTiers()[model];
    return PROMPT_TIERS.includes(tier) ? tier : undefined;
  }
  return findServer(service, url)?.promptTiers?.[model];
}

export function setLlamaPromptTier(model: string, tier: PromptTier | undefined): void {
  const { [model]: _removed, ...rest } = llamaPromptTiers();
  Settings.set('llamaPromptTiers', JSON.stringify(tier ? { ...rest, [model]: tier } : rest));
}

//undefined falls back to global
export function getOllamaTuning(url: string): { contextLength: number; keepAlive: number } {
  const settings = Settings.getCached();
  //hub servers follow shared tuning
  if (getHubServers().some((s) => s.url === url.trim())) {
    return {
      contextLength: hubTuning?.ctxSize || settings.ollamaContextLength,
      //hub zero keeps alive indefinitely
      keepAlive: hubTuning ? hubTuning.keepAlive || -1 : settings.ollamaKeepAlive,
    };
  }
  const server = getOllamaServers().find((s) => s.url === url.trim());
  return {
    contextLength: server?.contextLength ?? settings.ollamaContextLength,
    keepAlive: server?.keepAlive ?? settings.ollamaKeepAlive,
  };
}

//generated key matches buildSources
export function activeSourceKey(service: string, url: string): string {
  return url.trim().length > 0 ? `${service}:${url.trim()}` : service;
}

export function getEnabledProviders(): string[] {
  return Settings.getCached().enabledProviders.split(',').map((p) => p.trim()).filter(Boolean);
}

export function isOnDeviceEnabled(enabled: string[] = getEnabledProviders()): boolean {
  return enabled.includes('local') || enabled.includes('llama');
}

export function serializeProviders(ids: string[]): string {
  return ids.join(',');
}

//strip the scheme so a tab label stays short
function serverLabel(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/\/+$/, '');
}

//domain name like api.mistral.ai gives Mistral
function apiNameFromUrl(url: string): string | null {
  const parts = serverLabel(url.trim()).split(/[/:]/)[0].toLowerCase().split('.');
  //skip ips and bare hosts like localhost
  if (parts.length < 2 || parts.every((p) => /^\d+$/.test(p))) return null;
  const domain = parts[parts.length - 2];
  return domain ? domain.charAt(0).toUpperCase() + domain.slice(1) : null;
}

//user name, else service name numbered on repeats
export function openAIServerNames(servers: OllamaServer[]): (string | null)[] {
  const seen: Record<string, number> = {};
  return servers.map((server) => {
    if (server.name) return server.name;
    const known = apiNameFromUrl(server.url);
    if (!known) return null;
    seen[known] = (seen[known] ?? 0) + 1;
    return seen[known] > 1 ? `${known} #${seen[known]}` : known;
  });
}

//one tab per configured server
function serverSources(service: string, servers: OllamaServer[], fallback: string): ModelSource[] {
  const kept = servers.filter((s) => s.url.length > 0);
  const names = service === OPENAI_PROVIDER_ID ? openAIServerNames(kept) : kept.map((s) => s.name || null);
  //numbering and labels follow every server, off ones included
  return kept
    .map((server, i) => ({
      server,
      source: {
        key: `${service}:${server.url}`,
        service,
        //name wins over host then provider
        label: names[i] || (kept.length > 1 ? serverLabel(server.url) : fallback),
        url: server.url,
      },
    }))
    .filter(({ server }) => !server.disabled)
    .map(({ source }) => source);
}

//one entry per provider and server
export function buildSources(localAvailable: boolean): ModelSource[] {
  const enabled = getEnabledProviders();
  const onDevice = isOnDeviceEnabled(enabled);
  const sources: ModelSource[] = [];
  if (localAvailable && isProviderSupported('local') && onDevice) {
    sources.push({ key: 'local', service: 'local', label: t('settings.service.local'), url: '' });
  }
  if (isProviderSupported('llama') && onDevice) {
    sources.push({ key: 'llama', service: 'llama', label: t('settings.service.llama'), url: '' });
  }
  if (isProviderSupported('ollama') && enabled.includes('ollama')) {
    sources.push(...serverSources('ollama', getOllamaServers(), 'Ollama'));
  }
  if (isProviderSupported(OPENAI_PROVIDER_ID) && enabled.includes(OPENAI_PROVIDER_ID)) {
    sources.push(...serverSources(OPENAI_PROVIDER_ID, getOpenAIServers(), t('settings.service.cloudapi')));
  }
  if (isProviderSupported(HUB_PROVIDER_ID) && enabled.includes(HUB_PROVIDER_ID)) {
    sources.push(...serverSources(HUB_PROVIDER_ID, getHubServers(), getSamplerLabel()));
  }
  return sources;
}

//clean beta server from old settings
export function migrateModelSources(settings: AppSettings): AppSettings {
  const patch: Partial<AppSettings> = {};
  if (settings.aiService === BETA_PROVIDER_ID || settings.aiService === LEGACY_HUB_PROVIDER_ID) {
    patch.aiService = BASE_DEFAULTS.aiService;
    patch.ollamaModel = '';
  }
  if (settings.quickFlowService === BETA_PROVIDER_ID) {
    patch.quickFlowService = '';
    patch.quickFlowUrl = '';
    patch.quickFlowModel = '';
  }
  const providers = settings.enabledProviders.split(',').map((p) => p.trim());
  if (providers.includes(BETA_PROVIDER_ID)) {
    patch.enabledProviders = serializeProviders(providers.filter((p) => p && p !== BETA_PROVIDER_ID));
  }
  return applyPatch(settings, patch);
}

function applyPatch(settings: AppSettings, patch: Partial<AppSettings>): AppSettings {
  if (Object.keys(patch).length === 0) return settings;
  Settings.setMany(patch);
  return { ...settings, ...patch };
}
