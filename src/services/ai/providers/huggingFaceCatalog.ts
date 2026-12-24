import * as Device from 'expo-device';
import { Settings } from '../../settings/SettingsService';
import { universalFetch } from '../utils/universalFetch';

const HF_API = 'https://huggingface.co/api/models';
const HF_AVATARS = 'https://huggingface.co/api/avatars';
//only .litertlm containers run, not mediapipe
const MODEL_EXT = '.litertlm';
const CACHE_KEY = 'litert_catalog';
//bump when variant picking changes
export const VARIANTS_VERSION = 2;
const LIST_LIMIT = 100;
const SEARCH_LIMIT = 40;
//resolving costs one blob call each
const SEARCH_RESOLVE_MAX = 10;
export const MIN_SEARCH_LENGTH = 2;

//model size gated on android ram
const MIN_TOTAL_RAM_RATIO = 4;

//rough int4 gate for obvious giants
const BYTES_PER_PARAM_FLOOR = 0.6e9;

//tiny models are test artifacts
const MIN_MODEL_BYTES = 50e6;

//vendor npu builds lead nowhere useful
const VENDOR_BUILD = /[._-](web|intel|Google_Tensor|qualcomm|mediatek)[._-]/i;

//gpu delegate needs an opencl build
const GPU_BUILD = /[._-]gpu[._-]/i;

//gemma 4 plain build runs on both
const GEMMA_4 = /gemma-4-/i;

export function backendForFile(file: string): 'gpu' | 'cpu' {
  return GPU_BUILD.test(file) || GEMMA_4.test(file) ? 'gpu' : 'cpu';
}

//speech and embedding models cannot chat
const CHAT_PIPELINES = ['text-generation', 'image-text-to-text'];

//google litert-lm repos are gated
//this org is the usable catalog
//scoped to drop hobbyist re-uploads
const CATALOG_AUTHOR = 'litert-community';

export type CatalogVariant = {
  file: string;
  url: string;
  sizeBytes: number;
  backend: "cpu" | "gpu";
};

export type CatalogEntry = {
  repoId: string;
  label: string;
  family: string;
  file: string;
  url: string;
  sizeBytes: number;
  capabilities: string[];
  baseModel?: string;
  //compiled kv cache, 0 unknown
  contextLength?: number;
  //one build per backend when the repo offers both
  variants?: CatalogVariant[];
  //matches the picking rules that made variants
  variantsVersion?: number;
};

export type ModelFamily = { id: string; label: string; repoIds: string[] };

//deepseek matches before qwen
const FAMILIES: { id: string; label: string; publisher: string; match: RegExp }[] = [
  { id: 'deepseek', label: 'DeepSeek', publisher: 'DeepSeek', match: /deepseek/i },
  { id: 'gemma', label: 'Gemma', publisher: 'Google', match: /gemma/i },
  { id: 'qwen', label: 'Qwen', publisher: 'Qwen', match: /qwen/i },
  { id: 'smollm', label: 'SmolLM', publisher: 'Hugging Face', match: /smol/i },
  { id: 'phi', label: 'Phi', publisher: 'Microsoft', match: /phi-?\d/i },
  { id: 'lfm', label: 'LFM', publisher: 'Liquid AI', match: /lfm\d/i },
  { id: 'llama', label: 'Llama', publisher: 'Meta', match: /llama/i },
  { id: 'mistral', label: 'Mistral', publisher: 'Mistral AI', match: /ministral|mistral/i },
  { id: 'granite', label: 'Granite', publisher: 'IBM', match: /granite/i },
  { id: 'falcon', label: 'Falcon', publisher: 'TII', match: /falcon/i },
  { id: 'internvl', label: 'InternVL', publisher: 'Shanghai AI Lab', match: /internvl/i },
];

export const OTHER_FAMILY_ID = 'other';

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${parseFloat((bytes / Math.pow(1024, i)).toFixed(2))} ${units[i]}`;
}

export function fitsInDeviceMemory(sizeBytes: number): boolean {
  //force load lifts the size gate
  if (Settings.getCached().litertForceLoad) return true;
  const totalMemory = Device.totalMemory;
  if (!totalMemory) return true;
  return totalMemory >= sizeBytes * MIN_TOTAL_RAM_RATIO;
}

//strips org and packaging suffix
function repoLabel(repoId: string): string {
  return repoId.split('/').pop()!.replace(/[-_.]?litert(-|_)?lm$/i, '');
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

function capabilitiesFromTags(repoId: string, tags: string[], pipeline?: string): string[] {
  if (GEMMA_4.test(repoId)) return ['vision', 'thinking'];
  const capabilities: string[] = [];
  const lower = tags.map((t) => t.toLowerCase());
  const vision = pipeline === 'image-text-to-text'
    || lower.some((t) => t === 'vlm' || t === 'multimodal' || t === 'vision-language' || t === 'image-text-to-text');
  if (vision) capabilities.push('vision');
  if (lower.some((t) => t === 'reasoning' || t === 'thinking')) capabilities.push('thinking');
  return capabilities;
}

//plain tag names the upstream repo
function baseModelFromTags(tags: string[]): string | undefined {
  return tags.find((t) => /^base_model:[^:]+$/.test(t))?.slice('base_model:'.length);
}

//upstream publisher avatar > litert-community
export function modelAvatarUrl(entry: CatalogEntry | null, repoId: string): string {
  const owner = (entry?.baseModel ?? repoId).split('/')[0];
  return `${HF_AVATARS}/${owner}`;
}

type HFSibling ={ rfilename: string; size?: number };
type HFModel = {
  id: string;
  gated?: boolean | string;
  downloads?: number;
  tags?: string[];
  pipeline_tag?: string;
  siblings?: HFSibling[];
};

type Store = { families: ModelFamily[]; entries: Record<string, CatalogEntry> };

const EMPTY_STORE: Store = { families: [], entries: {} };

let store: Store = EMPTY_STORE;
let hydrated = false;

function sanitize(parsed: unknown): Store {
  if (!parsed || typeof parsed !== 'object') return { families: [], entries: {} };
  const raw = parsed as Partial<Store>;
  const families = Array.isArray(raw.families)
    ? raw.families.filter((f) => f && typeof f.id === 'string' && Array.isArray(f.repoIds))
    : [];
  const entries: Record<string, CatalogEntry> = {};
  for (const [key, value] of Object.entries(raw.entries ?? {})) {
    if (!value || typeof value.url !== 'string' || typeof value.sizeBytes !== 'number') continue;
    const entry: CatalogEntry = { ...value };
    //old build choices are refetched
    if (entry.variantsVersion !== VARIANTS_VERSION) {
      delete entry.variants;
      delete entry.variantsVersion;
    } else {
      const variants = Array.isArray(entry.variants)
        ? entry.variants.filter((v): v is CatalogVariant =>
            !!v && typeof v.file === 'string' && typeof v.url === 'string'
            && typeof v.sizeBytes === 'number' && (v.backend === 'cpu' || v.backend === 'gpu'))
        : [];
      if (variants.length > 0) entry.variants = variants;
      else delete entry.variants;
    }
    entries[key] = entry;
  }
  return { families, entries };
}

//retried, settings may be closed
export async function hydrateLiteRTCatalog(): Promise<void> {
  if (hydrated) return;
  try {
    const raw = await Settings.getLocal(CACHE_KEY);
    store = raw ? sanitize(JSON.parse(raw)) : { ...EMPTY_STORE };
    hydrated = true;
  } catch (error) {
    console.warn('[litertCatalog] could not read the stored catalog:', error);
  }
}

function persist(): void {
  Settings.setLocal(CACHE_KEY, JSON.stringify(store)).catch((error) => {
    console.warn('[litertCatalog] could not store the catalog:', error);
  });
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

//runnable judged on list metadata
function usableRepo(model: HFModel): boolean {
  //gated repos need licences, avoid those
  if (model.gated !== false) return false;
  //untagged repos keep the gemma builds
  if (model.pipeline_tag && !CHAT_PIPELINES.includes(model.pipeline_tag)) return false;
  const files = (model.siblings ?? []).map((s) => s.rfilename);
  if (!files.some((f) => f.endsWith(MODEL_EXT) && !VENDOR_BUILD.test(f))) return false;
  return plausibleOnDevice(model.id);
}

//one listing call, public models only
export async function fetchFamilies(): Promise<ModelFamily[]> {
  const url = `${HF_API}?author=${CATALOG_AUTHOR}&filter=litert-lm&full=true&sort=downloads&direction=-1&limit=${LIST_LIMIT}`;
  const models: HFModel[] = await getJson(url);

  const byFamily = new Map<string, string[]>();
  for (const model of models) {
    if (!usableRepo(model)) continue;

    const family = familyOf(model.id);
    const repos = byFamily.get(family) ?? [];
    repos.push(model.id);
    byFamily.set(family, repos);

    //list metadata cached, sizes cost calls
    const known = store.entries[model.id];
    store.entries[model.id] = {
      repoId: model.id,
      label: repoLabel(model.id),
      family,
      file: known?.file ?? '',
      url: known?.url ?? '',
      sizeBytes: known?.sizeBytes ?? 0,
      capabilities: capabilitiesFromTags(model.id, model.tags ?? [], model.pipeline_tag),
      baseModel: baseModelFromTags(model.tags ?? []),
      contextLength: known?.contextLength,
      variants: known?.variants,
      variantsVersion: known?.variantsVersion,
    };
  }

  //families keep the api popularity order
  const families: ModelFamily[] = [];
  for (const [id, repoIds] of byFamily) {
    families.push({ id, label: familyLabel(id), repoIds });
  }
  families.sort((a, b) => (a.id === OTHER_FAMILY_ID ? 1 : b.id === OTHER_FAMILY_ID ? -1 : 0));

  store.families = families;
  persist();
  return families;
}

//liteRT-LM 0.19.1 ships with the app
const RUNTIME_VERSION = 1901;

//manifest backends and runtime for one file
type ManifestFile = { backends: string[]; minRuntime: number };

//0.19.1 becomes 1901
function runtimeVersion(version?: string): number {
  if (!version) return 0;
  const parts = version.split('.').map((n) => parseInt(n, 10) || 0);
  return (parts[0] ?? 0) * 10000 + (parts[1] ?? 0) * 100 + (parts[2] ?? 0);
}

//filename tag like _v0200 means 0.20.0
function taggedRuntimeVersion(file: string): number {
  const match = file.match(/[._-]v(\d)(\d{2})(\d)(?=[._-])/);
  if (!match) return 0;
  return Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3]);
}

//manifest metadata wins over the filename guess
function runtimeFits(file: string, meta?: ManifestFile): boolean {
  return (meta?.minRuntime || taggedRuntimeVersion(file)) <= RUNTIME_VERSION;
}

//manifest backends win over the name
function fileBackends(file: string, meta?: ManifestFile): { cpu: boolean; gpu: boolean } {
  if (meta?.backends.length) {
    return { cpu: meta.backends.includes('cpu'), gpu: meta.backends.includes('gpu') };
  }
  //untagged bundles run on cpu and gpu by default
  if (!GPU_BUILD.test(file)) return { cpu: true, gpu: true };
  return { cpu: false, gpu: true };
}

//smallest fitting build per backend, cpu first
function pickFiles(
  repoId: string,
  siblings: HFSibling[],
  manifestFiles: Record<string, ManifestFile>,
): { file: string; url: string; sizeBytes: number; variants: CatalogVariant[] } | null {
  const candidates = siblings
    .filter((s) => {
      if (!s.rfilename.endsWith(MODEL_EXT) || s.rfilename.includes('/') || VENDOR_BUILD.test(s.rfilename)) return false;
      if ((s.size ?? 0) < MIN_MODEL_BYTES || !runtimeFits(s.rfilename, manifestFiles[s.rfilename])) return false;
      const backends = fileBackends(s.rfilename, manifestFiles[s.rfilename]);
      return (backends.cpu || backends.gpu) && fitsInDeviceMemory(s.size!);
    })
    .sort((a, b) => a.size! - b.size!);
  if (candidates.length === 0) return null;

  const info = (s: HFSibling) => fileBackends(s.rfilename, manifestFiles[s.rfilename]);
  const standard = candidates.find((s) => info(s).cpu);
  //gpu-only repo, gpu is the single choice
  const base = standard ?? candidates.find((s) => info(s).gpu);
  if (!base) return null;
  const toVariant = (s: HFSibling, backend: 'cpu' | 'gpu'): CatalogVariant => ({
    file: s.rfilename,
    url: `https://huggingface.co/${repoId}/resolve/main/${s.rfilename}`,
    sizeBytes: s.size!,
    backend,
  });
  const variants: CatalogVariant[] = [];
  //a dual build offers both choices on the same file
  if (info(base).cpu) variants.push(toVariant(base, 'cpu'));
  if (info(base).gpu) variants.push(toVariant(base, 'gpu'));
  //separate gpu build only when the standard one cannot use the gpu
  const gpu = standard && !info(standard).gpu && !GEMMA_4.test(repoId)
    ? candidates.find((s) => s !== standard && info(s).gpu)
    : undefined;
  if (gpu) variants.push(toVariant(gpu, 'gpu'));
  const chosen = variants.find((v) => v.file === base.rfilename) ?? variants[0];
  return { file: chosen.file, url: chosen.url, sizeBytes: chosen.sizeBytes, variants };
}

//manifest decides capabilities and cache
async function readManifest(repoId: string): Promise<{ capabilities: string[] | null; contextLength: number; files: Record<string, ManifestFile> }> {
  try {
    const manifest = await getJson(`https://huggingface.co/${repoId}/raw/main/litertlm_manifest.json`);
    const contextLength = Number(manifest?.model?.context_length);
    const declared = manifest?.model?.capabilities;
    let capabilities: string[] | null = null;
    if (declared) {
      capabilities = [];
      if (declared.vision) capabilities.push('vision');
      if (declared.audio) capabilities.push('audio');
      if (declared.thinking?.declared) capabilities.push('thinking');
    }
    const files: Record<string, ManifestFile> = {};
    for (const variant of Array.isArray(manifest?.variants) ? manifest.variants : []) {
      if (!variant || typeof variant.file !== 'string') continue;
      files[variant.file] = {
        backends: Array.isArray(variant.backends)
          ? variant.backends.filter((b: unknown): b is string => typeof b === 'string')
          : [],
        minRuntime: runtimeVersion(typeof variant.min_runtime_version === 'string' ? variant.min_runtime_version : undefined),
      };
    }
    return { capabilities, contextLength: contextLength > 0 ? contextLength : 0, files };
  } catch {
    return { capabilities: null, contextLength: 0, files: {} };
  }
}

//one call per repo, for sizes
async function resolveEntry(repoId: string): Promise<CatalogEntry | null> {
  try {
    const model: HFModel = await getJson(`${HF_API}/${repoId}?blobs=true`);
    const siblings = model.siblings ?? [];
    const hasManifest = siblings.some((s) => s.rfilename === 'litertlm_manifest.json');
    const manifest = hasManifest ? await readManifest(repoId) : null;
    const picked = pickFiles(repoId, siblings, manifest?.files ?? {});
    if (!picked) return null;

    const capabilities = manifest?.capabilities
      ?? capabilitiesFromTags(repoId, model.tags ?? [], model.pipeline_tag);

    const entry: CatalogEntry = {
      repoId,
      label: repoLabel(repoId),
      family: familyOf(repoId),
      file: picked.file,
      url: picked.url,
      sizeBytes: picked.sizeBytes,
      variants: picked.variants,
      variantsVersion: VARIANTS_VERSION,
      capabilities,
      baseModel: baseModelFromTags(model.tags ?? []),
      contextLength: manifest?.contextLength ?? 0,
    };
    store.entries[repoId] = entry;
    return entry;
  } catch (error) {
    console.warn(`[litertCatalog] could not read ${repoId}:`, error);
    return null;
  }
}

const bySize = (a: CatalogEntry, b: CatalogEntry) => a.sizeBytes - b.sizeBytes;

//real size when resolved, else param guess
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

//same brand, catalog popularity order
export function sameFamilyModels(repoId: string): string[] {
  const family = familyOf(repoId);
  //other mixes unrelated brands
  if (family === OTHER_FAMILY_ID) return [];
  const listed = store.families.find((f) => f.id === family)?.repoIds ?? [];
  return listed.filter((id) => id !== repoId);
}

//sizes resolve on pick, not on listing
export async function fetchCatalogEntry(repoId: string): Promise<CatalogEntry | null> {
  const known = store.entries[repoId];
  //old entries lack the cache size or current build choices
  if (known?.url && known.contextLength !== undefined && known.variants !== undefined
    && known.variantsVersion === VARIANTS_VERSION) return known;
  const entry = await resolveEntry(repoId);
  persist();
  return entry ?? (known?.url ? known : null);
}

//short cards are link lines
const MIN_DESCRIPTION_LENGTH = 80;
//html, headings, lists, tables, images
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
    //drops a sentence leading into a list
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

//repos outside the litert catalog name their upstream in tags
async function readBaseModel(repoId: string): Promise<string | undefined> {
  try {
    const model: HFModel = await getJson(`${HF_API}/${repoId}`);
    return baseModelFromTags(model.tags ?? []);
  } catch {
    return undefined;
  }
}

//upstream card > litert card if gated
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
  const url = `${HF_API}?filter=litert-lm&search=${encodeURIComponent(q)}&full=true&sort=downloads&direction=-1&limit=${SEARCH_LIMIT}`;
  const models: HFModel[] = await getJson(url);
  if (signal?.aborted) return [];

  //resolve only the popular survivors
  const candidates = models.filter(usableRepo).slice(0, SEARCH_RESOLVE_MAX);
  const resolved = await Promise.all(candidates.map((m) => resolveEntry(m.id)));
  if (signal?.aborted) return [];

  persist();
  return resolved.filter((e): e is CatalogEntry => e !== null).sort(bySize);
}
