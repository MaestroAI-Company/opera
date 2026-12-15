//shared by the onnx and executorch engines
export const VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'];

//values from onnx/tts.json
export const SAMPLE_RATE = 44100;
export const CHUNK_SIZE = 512 * 6;
export const LATENT_CHANNELS = 24 * 6;

//few steps trade quality for speed
export const TOTAL_STEPS = 5;
export const BASE_SPEED = 1.05;
export const IDLE_UNLOAD_MS = 5 * 60 * 1000;

export const LANGS = new Set([
  'en', 'ko', 'ja', 'ar', 'bg', 'cs', 'da', 'de', 'el', 'es', 'et', 'fi', 'fr', 'hi', 'hr', 'hu',
  'id', 'it', 'lt', 'lv', 'nl', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sv', 'tr', 'uk', 'vi',
]);

const REPLACEMENTS: [string, string][] = [
  ['–', '-'], ['‑', '-'], ['—', '-'], ['_', ' '],
  ['“', '"'], ['”', '"'], ['‘', "'"], ['’', "'"], ['´', "'"], ['`', "'"],
  ['[', ' '], [']', ' '], ['|', ' '], ['/', ' '], ['#', ' '], ['→', ' '], ['←', ' '],
  ['@', ' at '], ['e.g.,', 'for example, '], ['i.e.,', 'that is, '],
];
const EMOJI = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}]+/gu;

//port of the official text normalizer
export function preprocess(text: string, lang: string): string {
  let t = text.normalize('NFKD').replace(EMOJI, '');
  for (const [from, to] of REPLACEMENTS) t = t.split(from).join(to);
  t = t
    .replace(/[♥☆♡©\\]/g, '')
    .replace(/ ([,.!?;:'])/g, '$1')
    .replace(/"{2,}/g, '"')
    .replace(/'{2,}/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (!/[.!?;:,'")\]}…。」』】〉》›»]$/.test(t)) t += '.';
  return `<${lang}>${t}</${lang}>`;
}

//text to unicode ids
export function textIds(input: string, indexer: number[]): BigInt64Array {
  const ids = new BigInt64Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const code = input.codePointAt(i)!;
    ids[i] = BigInt(code < indexer.length ? indexer[code] : -1);
  }
  return ids;
}

//gaussian noise sized to the duration
export function noise(seconds: number): { latent: Float32Array; latentLen: number } {
  const latentLen = Math.max(1, Math.ceil(Math.floor(seconds * SAMPLE_RATE) / CHUNK_SIZE));
  const latent = new Float32Array(LATENT_CHANNELS * latentLen);
  for (let i = 0; i < latent.length; i++) {
    const u1 = Math.max(0.0001, Math.random());
    latent[i] = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * Math.random());
  }
  return { latent, latentLen };
}

export type StyleEntry = { dims: number[]; data: unknown[] };
export type StyleJson = { style_ttl: StyleEntry; style_dp: StyleEntry };

export const flatStyle = ({ data }: StyleEntry) => Float32Array.from(data.flat(Infinity) as number[]);

export const ms = (since: number) => Math.round(performance.now() - since);
