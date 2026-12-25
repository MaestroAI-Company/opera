import * as Device from 'expo-device';
import { Settings } from '../../settings/SettingsService';
import { universalFetch } from '../utils/universalFetch';

const HF_API = 'https://huggingface.co/api/models';
const HF_AVATARS = 'https://huggingface.co/api/avatars';
const MODEL_EXT = '.gguf';
const CACHE_KEY = 'gguf_catalog_v1';
const LIST_LIMIT = 100;
const SEARCH_LIMIT = 40;
//resolving costs one blob call each
const SEARCH_RESOLVE_MAX = 10;
export const MIN_SEARCH_LENGTH = 2;

//file-backed mmap fits larger and moe models
const MIN_TOTAL_RAM_RATIO = 1.25;

//rough q4 gate for obvious giants
const BYTES_PER_PARAM_FLOOR = 0.55e9;

//tiny files are test artifacts
const MIN_MODEL_BYTES = 50e6;
const MIN_MMPROJ_BYTES = 10e6;

//speech and embedding models cannot chat
const CHAT_PIPELINES = [
  'text-generation',
  'image-text-to-text',
  'audio-text-to-text',
  'video-text-to-text',
  'any-to-any',
];

const NON_CHAT_MODEL = /\b(embed|embedding|rerank|reranker|bge-|nomic-embed|whisper|tts|asr|orpheus|outetts|flux|sdxl|stable-diffusion|wan2|hunyuanvideo|vae)\b/i;

const TRUSTED_AUTHORS = new Set([
  'ggml-org',
  'unsloth',
  'bartowski',
  'lmstudio-community',
  'Qwen',
  'google',
  'microsoft',
  'mistralai',
  'ibm-granite',
  'LiquidAI',
  'HuggingFaceTB',
  'deepseek-ai',
]);

const COMMUNITY_QUANTIZERS = new Set([
  'ggml-org',
  'bartowski',
  'unsloth',
  'lmstudio-community',
  'mradermacher',
  'MaziyarPanahi',
  'second-state',
]);

export type CatalogVariant = {
  file: string;
  size: number;
};

export type CatalogEntry = {
  repoId: string;
  label: string;
  family: string;
  file: string;
  url: string;
  sizeBytes: number;
  modelSizeBytes?: number;
  files?: CatalogVariant[];
  mmprojFile?: string;
  mmprojUrl?: string;
  mmprojSizeBytes?: number;
  capabilities: string[];
  baseModel?: string;
  contextLength?: number;
};

export type ModelFamily = { id: string; label: string; repoIds: string[] };

//deepseek matches before qwen
const FAMILIES: { id: string; label: string; publisher: string; org: string; match: RegExp }[] = [
  { id: 'deepseek', label: 'DeepSeek', publisher: 'DeepSeek', org: 'deepseek-ai', match: /deepseek/i },
  { id: 'gemma', label: 'Gemma', publisher: 'Google', org: 'google', match: /gemma/i },
  { id: 'qwen', label: 'Qwen', publisher: 'Qwen', org: 'Qwen', match: /qwen/i },
  { id: 'smollm', label: 'SmolLM', publisher: 'Hugging Face', org: 'HuggingFaceTB', match: /smol/i },
  { id: 'phi', label: 'Phi', publisher: 'Microsoft', org: 'microsoft', match: /phi-?\d/i },
  { id: 'lfm', label: 'LFM', publisher: 'Liquid AI', org: 'LiquidAI', match: /lfm\d/i },
  { id: 'llama', label: 'Llama', publisher: 'Meta', org: 'meta-llama', match: /llama/i },
  { id: 'mistral', label: 'Mistral', publisher: 'Mistral AI', org: 'mistralai', match: /ministral|mistral/i },
  { id: 'granite', label: 'Granite', publisher: 'IBM', org: 'ibm-granite', match: /granite/i },
  { id: 'falcon', label: 'Falcon', publisher: 'TII', org: 'tiiuae', match: /falcon/i },
  { id: 'internvl', label: 'InternVL', publisher: 'Shanghai AI Lab', org: 'OpenGVLab', match: /internvl/i },
];

export const OTHER_FAMILY_ID = 'other';

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${parseFloat((bytes / Math.pow(1024, i)).toFixed(2))} ${units[i]}`;
}

let hostTotalMemory: number | null = null;

//tauri reports desktop ram for memory gate
export function setHostTotalMemory(bytes: number | null): void {
  hostTotalMemory = typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0 ? bytes : null;
}

export function fitsInDeviceMemory(sizeBytes: number): boolean {
  //force load lifts the size gate
  if (Settings.getCached().llamaForceLoad) return true;
  const totalMemory = hostTotalMemory ?? Device.totalMemory;
  if (!totalMemory) return true;
  return totalMemory >= sizeBytes * MIN_TOTAL_RAM_RATIO;
}

//strips org and packaging suffix
function repoLabel(repoId: string): string {
  const name = repoId.split('/').pop()!.replace(/[-_.]?(gguf|litert(-|_)?lm)$/i, '');
  const split = name.indexOf('_');
  if (split > 0) {
    const maker = name.slice(0, split);
    const modelName = name.slice(split + 1);
    if (modelName.toLowerCase().startsWith(maker.toLowerCase())) return modelName;
  }
  return name;
}

function familyOf(repoId: string): string {
  const name = repoLabel(repoId);
  return FAMILIES.find((f) => f.match.test(name))?.id ?? OTHER_FAMILY_ID;
}

export function familyLabel(id: string): string {
  return FAMILIES.find((f) => f.id === id)?.label ?? '';
}

export function familyPublisher(id: string): string {
  return FAMILIES.find((f) => f.id === id)?.publisher ?? '';
}

//parameter count from name or null
function parseParamsB(name: string): number | null {
  const billions = name.match(/(\d+(?:[.,]\d+)?)\s*b\b/i);
  if (billions) return parseFloat(billions[1].replace(',', '.'));
  const millions = name.match(/(\d+(?:[.,]\d+)?)\s*m\b/i);
  if (millions) return parseFloat(millions[1].replace(',', '.')) / 1000;
  return null;
}

//heavy families stay off phones
function plausibleOnDevice(repoId: string): boolean {
  const paramsB = parseParamsB(repoLabel(repoId));
  if (paramsB === null) return true;
  return fitsInDeviceMemory(paramsB * BYTES_PER_PARAM_FLOOR);
}

const MMPROJ_NAME = /(^|[/._-])mmproj([._-]|$)/i;
const COMPANION_PREFIX = /^(mmproj|mtp-|draft-|dflash-|eagle3-)/i;
const COMPANION_PART = /(mmproj|imatrix|vocab)/i;
const SHARD_SUFFIX = /-\d{5}-of-\d{5}\.gguf$/i;

function isCompanionFile(filename: string): boolean {
  const base = filename.split('/').pop()!;
  return COMPANION_PREFIX.test(base) || COMPANION_PART.test(base);
}

function isShardFile(filename: string): boolean {
  return SHARD_SUFFIX.test(filename);
}

const AUDIO_CAPABLE_RE = /\b(audio|omni|gemma-3n|gemma-4|lfm\d*-(audio|omni)|ultravox|voxtral)\b/i;
const AUDIO_ONLY_RE = /\b(lfm\d*-audio|ultravox|voxtral)\b/i;
const THINKING_RE = /\b(reasoning|thinking|qwq|deepseek-r1|r1-distill|qwen3|gemma-4|smollm3|phi-4-.*reasoning|magistral)\b/i;

function capabilitiesFromRepo(
  repoId: string,
  tags: string[],
  pipeline: string | undefined,
  hasMmproj: boolean,
): string[] {
  const capabilities: string[] = ['tools'];
  const lower = tags.map((t) => t.toLowerCase());

  if (hasMmproj) {
    if (!AUDIO_ONLY_RE.test(repoId) && pipeline !== 'audio-text-to-text') {
      capabilities.push('vision');
    }
    if (
      AUDIO_CAPABLE_RE.test(repoId)
      || pipeline === 'audio-text-to-text'
      || pipeline === 'any-to-any'
      || lower.some((t) => t === 'audio' || t === 'audio-text-to-text' || t === 'any-to-any')
    ) {
      capabilities.push('audio');
    }
  }

  if (
    !/instruct-2507/i.test(repoId)
    && (THINKING_RE.test(repoId) || tags.some((t) => THINKING_RE.test(t)))
  ) {
    capabilities.push('thinking');
  }

  return capabilities;
}

//plain tag names the upstream repo
function baseModelFromTags(tags: string[]): string | undefined {
  return tags.find((t) => /^base_model:[^:]+$/.test(t))?.slice('base_model:'.length);
}

//upstream publisher avatar over quantizer
export function modelAvatarUrl(entry: CatalogEntry | null, repoId: string): string {
  if (entry?.baseModel) {
    return `${HF_AVATARS}/${entry.baseModel.split('/')[0]}`;
  }
  const owner = repoId.split('/')[0];
  if (COMMUNITY_QUANTIZERS.has(owner)) {
    const family = entry?.family ?? familyOf(repoId);
    const org = FAMILIES.find((f) => f.id === family)?.org;
    if (org) return `${HF_AVATARS}/${org}`;
  }
  return `${HF_AVATARS}/${owner}`;
}

type HFSibling = { rfilename: string; size?: number };
type HFModel = {
  id: string;
  gated?: boolean | string;
  downloads?: number;
  tags?: string[];
  pipeline_tag?: string;
  siblings?: HFSibling[];
};

export function inferModelLabel(repoId: string): string {
  return repoLabel(repoId);
}

export function inferModelFamily(repoId: string): string {
  return familyOf(repoId);
}

export function inferCatalogCapabilities(repoId: string, hasMmproj: boolean): string[] {
  return capabilitiesFromRepo(repoId, [], undefined, hasMmproj);
}

type Store = { families: ModelFamily[]; entries: Record<string, CatalogEntry> };

const EMPTY_STORE: Store = { families: [], entries: {} };

let store: Store = EMPTY_STORE;
let hydrated = false;
let hydrating: Promise<void> | null = null;
let watchingStorage = false;

function watchStorage(): void {
  if (watchingStorage || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  watchingStorage = true;
  window.addEventListener('storage', (event) => {
    if (event.key !== `opera_local_${CACHE_KEY}` && event.key !== CACHE_KEY) return;
    try {
      store = event.newValue ? sanitize(JSON.parse(event.newValue)) : { ...EMPTY_STORE };
      hydrated = true;
    } catch {
      //ignore corrupt cross-window catalog
    }
  });
}

function sanitize(parsed: unknown): Store {
  if (!parsed || typeof parsed !== 'object') return { families: [], entries: {} };
  const raw = parsed as Partial<Store>;
  const families = Array.isArray(raw.families)
    ? raw.families.filter((f) => f && typeof f.id === 'string' && Array.isArray(f.repoIds))
    : [];
  const entries: Record<string, CatalogEntry> = {};
  for (const [key, value] of Object.entries(raw.entries ?? {})) {
    if (value && typeof value.url === 'string' && typeof value.sizeBytes === 'number') entries[key] = value;
  }
  return { families, entries };
}

//retried because settings may be closed
export async function hydrateLlamaCatalog(): Promise<void> {
  watchStorage();
  if (hydrated) return;
  if (hydrating) return hydrating;
  hydrating = (async () => {
    try {
      const raw = await Settings.getLocal(CACHE_KEY);
      store = raw ? sanitize(JSON.parse(raw)) : { ...EMPTY_STORE };
      hydrated = true;
    } catch (error) {
      console.warn('[ggufCatalog] could not read the stored catalog:', error);
    } finally {
      hydrating = null;
    }
  })();
  return hydrating;
}

function persist(): void {
  Settings.setLocal(CACHE_KEY, JSON.stringify(store)).catch((error) => {
    console.warn('[ggufCatalog] could not store the catalog:', error);
  });
}

export function upsertCatalogEntry(entry: CatalogEntry): void {
  watchStorage();
  const prev = store.entries[entry.repoId];
  if (prev && JSON.stringify(prev) === JSON.stringify(entry)) return;
  store = {
    ...store,
    entries: {
      ...store.entries,
      [entry.repoId]: entry,
    },
  };
  hydrated = true;
  persist();
}

export function getCatalogEntry(repoId: string): CatalogEntry | null {
  return store.entries[repoId] ?? null;
}

export function listCatalogEntries(): CatalogEntry[] {
  return Object.values(store.entries);
}

//cache lets the browser open offline
export function getCachedFamilies(): ModelFamily[] {
  return store.families;
}

async function getJson(url: string): Promise<any> {
  const response = await universalFetch(url);
  if (!response.ok) throw new Error(`Hugging Face returned ${response.status}`);
  return response.json();
}

function encodeHfPath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

//runnable judged on list metadata
function usableRepo(model: HFModel): boolean {
  if (model.gated !== false) return false;
  if (model.pipeline_tag && !CHAT_PIPELINES.includes(model.pipeline_tag)) return false;
  if (NON_CHAT_MODEL.test(model.id) || (model.tags ?? []).some((t) => NON_CHAT_MODEL.test(t))) {
    return false;
  }
  const siblings = model.siblings ?? [];
  if (siblings.length > 0) {
    const hasMain = siblings.some(
      (s) => s.rfilename.toLowerCase().endsWith(MODEL_EXT)
        && !isCompanionFile(s.rfilename)
        && !isShardFile(s.rfilename),
    );
    if (!hasMain) return false;
  }
  return plausibleOnDevice(model.id);
}

export async function fetchFamilies(): Promise<ModelFamily[]> {
  const [ggmlModels, topModels]: [HFModel[], HFModel[]] = await Promise.all([
    getJson(`${HF_API}?author=ggml-org&filter=gguf&full=true&sort=downloads&direction=-1&limit=60`),
    getJson(`${HF_API}?filter=gguf&full=true&sort=downloads&direction=-1&limit=${LIST_LIMIT}`),
  ]);

  const seenIds = new Set<string>();
  const seenLabels = new Set<string>();
  const survivors: HFModel[] = [];

  for (const model of [...ggmlModels, ...topModels]) {
    const owner = model.id.split('/')[0];
    if (!TRUSTED_AUTHORS.has(owner)) continue;
    if (!usableRepo(model)) continue;
    if (seenIds.has(model.id)) continue;
    const labelKey = repoLabel(model.id).toLowerCase();
    //dedupe mirrors keeping ggml-org first
    if (seenLabels.has(labelKey)) continue;
    seenIds.add(model.id);
    seenLabels.add(labelKey);
    survivors.push(model);
  }

  survivors.sort((a, b) => (b.downloads ?? 0) - (a.downloads ?? 0));

  const byFamily = new Map<string, string[]>();
  for (const model of survivors) {
    const family = familyOf(model.id);
    const repos = byFamily.get(family) ?? [];
    repos.push(model.id);
    byFamily.set(family, repos);

    const known = store.entries[model.id];
    const hasMmproj = (model.siblings ?? []).some(
      (s) => MMPROJ_NAME.test(s.rfilename) && !isShardFile(s.rfilename),
    );
    store.entries[model.id] = {
      repoId: model.id,
      label: repoLabel(model.id),
      family,
      file: known?.file ?? '',
      url: known?.url ?? '',
      sizeBytes: known?.sizeBytes ?? 0,
      modelSizeBytes: known?.modelSizeBytes,
      mmprojFile: known?.mmprojFile,
      mmprojUrl: known?.mmprojUrl,
      mmprojSizeBytes: known?.mmprojSizeBytes,
      capabilities: known?.url
        ? known.capabilities
        : capabilitiesFromRepo(model.id, model.tags ?? [], model.pipeline_tag, hasMmproj),
      baseModel: baseModelFromTags(model.tags ?? []) ?? known?.baseModel,
      contextLength: known?.contextLength,
    };
  }

  const families: ModelFamily[] = [];
  for (const [id, repoIds] of byFamily) {
    families.push({ id, label: familyLabel(id), repoIds });
  }
  families.sort((a, b) => (a.id === OTHER_FAMILY_ID ? 1 : b.id === OTHER_FAMILY_ID ? -1 : 0));

  store.families = families;
  persist();
  return families;
}

function mmprojRank(filename: string): number {
  if (/(^|[^a-z])q8_0/i.test(filename)) return 0;
  if (/(^|[^a-z])f16/i.test(filename)) return 1;
  if (/(^|[^a-z])bf16/i.test(filename)) return 2;
  if (/(^|[^a-z])f32/i.test(filename)) return 3;
  return 4;
}

function quantRank(filename: string): number {
  if (/q4_k_m/i.test(filename)) return 0;
  if (/iq4_xs|q4_k_s|q4_0|q4_k_l|iq4_nl|mxfp4/i.test(filename)) return 1;
  if (/q4/i.test(filename)) return 2;
  if (/q5_k_m|q5_k_s|q5_0/i.test(filename)) return 3;
  if (/q3_k_m|q3_k_l|iq3_m/i.test(filename)) return 4;
  if (/q8_0/i.test(filename)) return 5;
  return 6;
}

type PickedFiles = {
  file: string;
  modelSizeBytes: number;
  files: CatalogVariant[];
  mmprojFile?: string;
  mmprojSizeBytes?: number;
};

function pickFiles(siblings: HFSibling[]): PickedFiles | null {
  const ggufs = siblings.filter(
    (s) => s.rfilename.toLowerCase().endsWith(MODEL_EXT) && typeof s.size === 'number' && !isShardFile(s.rfilename),
  );

  const projectors = ggufs
    .filter((s) => MMPROJ_NAME.test(s.rfilename) && s.size! >= MIN_MMPROJ_BYTES)
    .sort((a, b) => mmprojRank(a.rfilename) - mmprojRank(b.rfilename) || a.size! - b.size!);
  const mmproj = projectors[0];
  const mmprojSize = mmproj?.size ?? 0;

  const fitting = ggufs
    .filter((s) => !isCompanionFile(s.rfilename) && s.size! >= MIN_MODEL_BYTES)
    .filter((s) => fitsInDeviceMemory(s.size! + mmprojSize))
    .sort((a, b) => quantRank(a.rfilename) - quantRank(b.rfilename) || a.size! - b.size!);

  const model = fitting[0];
  if (!model) return null;

  return {
    file: model.rfilename,
    modelSizeBytes: model.size!,
    files: fitting.map((s) => ({ file: s.rfilename, size: s.size! })),
    ...(mmproj ? { mmprojFile: mmproj.rfilename, mmprojSizeBytes: mmproj.size! } : {}),
  };
}

//one call per repo for sizes
async function resolveEntry(repoId: string): Promise<CatalogEntry | null> {
  try {
    const model: HFModel = await getJson(`${HF_API}/${repoId}?blobs=true`);
    const picked = pickFiles(model.siblings ?? []);
    if (!picked) return null;

    const modelSize = picked.modelSizeBytes;
    const mmprojSize = picked.mmprojSizeBytes ?? 0;
    const capabilities = capabilitiesFromRepo(
      repoId,
      model.tags ?? [],
      model.pipeline_tag,
      Boolean(picked.mmprojFile),
    );

    const entry: CatalogEntry = {
      repoId,
      label: repoLabel(repoId),
      family: familyOf(repoId),
      file: picked.file,
      url: `https://huggingface.co/${repoId}/resolve/main/${encodeHfPath(picked.file)}`,
      sizeBytes: modelSize + mmprojSize,
      modelSizeBytes: modelSize,
      files: picked.files,
      ...(picked.mmprojFile
        ? {
            mmprojFile: picked.mmprojFile,
            mmprojUrl: `https://huggingface.co/${repoId}/resolve/main/${encodeHfPath(picked.mmprojFile)}`,
            mmprojSizeBytes: picked.mmprojSizeBytes,
          }
        : {}),
      capabilities,
      baseModel: baseModelFromTags(model.tags ?? []),
      contextLength: store.entries[repoId]?.contextLength,
    };
    store.entries[repoId] = entry;
    return entry;
  } catch (error) {
    console.warn(`[ggufCatalog] could not read ${repoId}:`, error);
    return null;
  }
}

const bySize = (a: CatalogEntry, b: CatalogEntry) => a.sizeBytes - b.sizeBytes;

//real size when resolved else guess
function estimatedBytes(entry: CatalogEntry | undefined): number | null {
  if (!entry) return null;
  if (entry.sizeBytes > 0) return entry.sizeBytes;
  const paramsB = parseParamsB(entry.label);
  return paramsB === null ? null : paramsB * BYTES_PER_PARAM_FLOOR;
}

//model kv cache or 0
export function modelContextCap(repoId: string): number {
  return store.entries[repoId]?.contextLength ?? 0;
}

export function setModelContextCap(repoId: string, contextLength: number): void {
  if (contextLength <= 0 || !store.entries[repoId]) return;
  store.entries[repoId].contextLength = contextLength;
  persist();
}

//closest sizes across the listed families
export function similarModels(repoId: string, limit = 6): string[] {
  const target = estimatedBytes(store.entries[repoId]);
  if (target === null) return [];
  const distance = (bytes: number) => Math.abs(Math.log(bytes / target));
  return store.families
    .flatMap((f) => f.repoIds)
    .filter((id) => id !== repoId)
    .map((id) => ({ id, bytes: estimatedBytes(store.entries[id]) }))
    .filter((c): c is { id: string; bytes: number } => c.bytes !== null)
    .sort((a, b) => distance(a.bytes) - distance(b.bytes))
    .slice(0, limit)
    .map((c) => c.id);
}

//same brand catalog popularity order
export function sameFamilyModels(repoId: string): string[] {
  const family = familyOf(repoId);
  //other mixes unrelated brands
  if (family === OTHER_FAMILY_ID) return [];
  const listed = store.families.find((f) => f.id === family)?.repoIds ?? [];
  return listed.filter((id) => id !== repoId);
}

//sizes resolve on pick not listing
export async function fetchCatalogEntry(repoId: string): Promise<CatalogEntry | null> {
  const known = store.entries[repoId];
  if (known?.url && Array.isArray(known.files)) return known;
  const entry = await resolveEntry(repoId);
  persist();
  return entry;
}

export function formatMultiQuantLabel(repoId: string, file: string): string {
  const baseLabel = inferModelLabel(repoId);
  const stem = (file.split('/').pop() ?? file).replace(/\.gguf$/i, '');
  const stemLabel = inferModelLabel(stem);
  const baseLower = baseLabel.toLowerCase();
  const stemLower = stemLabel.toLowerCase();
  if (stemLower.startsWith(baseLower)) {
    const suffix = stemLabel.slice(baseLabel.length).replace(/^[-_.\s]+/, '');
    if (suffix) return `${baseLabel} (${suffix})`;
  }
  if (stemLabel && stemLower !== baseLower) return `${baseLabel} (${stemLabel})`;
  return stemLabel || baseLabel;
}

export function resolveCatalogVariant(entry: CatalogEntry, file?: string): CatalogEntry {
  if (!file) return entry;
  const picked = entry.files?.find((f) => f.file === file);
  if (!picked) return entry;
  const mmprojSize = entry.mmprojSizeBytes ?? 0;
  return {
    ...entry,
    file: picked.file,
    url: `https://huggingface.co/${entry.repoId}/resolve/main/${encodeHfPath(picked.file)}`,
    modelSizeBytes: picked.size,
    sizeBytes: picked.size + mmprojSize,
  };
}

export function selectCatalogFile(repoId: string, file: string): CatalogEntry | null {
  const entry = store.entries[repoId];
  if (!entry) return null;
  const updated = resolveCatalogVariant(entry, file);
  if (updated !== entry) upsertCatalogEntry(updated);
  return updated;
}

//short cards are link lines
const MIN_DESCRIPTION_LENGTH = 80;
//html headings lists tables images
const NON_PROSE = /^(<|#|\||[-*+>]\s|\d+\.\s|!\[)/;

//first paragraph of model card
function summarizeReadme(readme: string): string | null {
  const body = readme
    .replace(/^---\r?\n[\s\S]*?\r?\n---/, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    //multiline tags stay one skippable line
    .replace(/<[^>]*>/g, (tag) => tag.replace(/\s+/g, ' '));
  let paragraph: string[] = [];
  for (const line of [...body.split(/\r?\n/), '']) {
    const text = line.trim();
    //pipes mean nav bars or tables
    if (text && !NON_PROSE.test(text) && !text.includes(' | ')) {
      paragraph.push(text);
      continue;
    }
    let joined = paragraph.join(' ')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\*\*|__|`/g, '')
      .trim();
    //drops a sentence leading into list
    if (joined.endsWith(':')) joined = joined.slice(0, joined.lastIndexOf('. ') + 1);
    if (joined.length >= MIN_DESCRIPTION_LENGTH) return joined;
    paragraph = [];
  }
  return null;
}

async function readReadme(repoId: string): Promise<string | null> {
  try {
    const response = await universalFetch(`https://huggingface.co/${repoId}/raw/main/README.md`);
    return response.ok ? summarizeReadme(await response.text()) : null;
  } catch {
    return null;
  }
}

const descriptions = new Map<string, string | null>();

//repos outside catalog name upstream base
async function readBaseModel(repoId: string): Promise<string | undefined> {
  try {
    const model: HFModel = await getJson(`${HF_API}/${repoId}`);
    return baseModelFromTags(model.tags ?? []);
  } catch {
    return undefined;
  }
}

//upstream card beats quantizer card
export async function fetchModelDescription(repoId: string): Promise<string | null> {
  if (descriptions.has(repoId)) return descriptions.get(repoId)!;
  const base = repoId in store.entries ? store.entries[repoId].baseModel : await readBaseModel(repoId);
  const description = (base ? await readReadme(base) : null) ?? await readReadme(repoId);
  descriptions.set(repoId, description);
  return description;
}

//hub search finds anything runnable
export async function searchModels(query: string, signal?: AbortSignal): Promise<CatalogEntry[]> {
  const q = query.trim();
  if (q.length < MIN_SEARCH_LENGTH) return [];
  const url = `${HF_API}?filter=gguf&search=${encodeURIComponent(q)}&full=true&sort=downloads&direction=-1&limit=${SEARCH_LIMIT}`;
  const models: HFModel[] = await getJson(url);
  if (signal?.aborted) return [];

  //resolve only the popular survivors
  const candidates = models.filter(usableRepo).slice(0, SEARCH_RESOLVE_MAX);
  const resolved = await Promise.all(candidates.map((m) => resolveEntry(m.id)));
  if (signal?.aborted) return [];

  persist();
  return resolved.filter((e): e is CatalogEntry => e !== null).sort(bySize);
}
