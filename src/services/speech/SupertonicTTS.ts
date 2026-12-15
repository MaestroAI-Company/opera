import { Platform } from 'react-native';
import { executorch, Executorch } from './executorch';
import { canCancelDownload, cancelDownload, canStoreModels, downloadFiles, isDownloaded, modelInput, readText, removeFiles } from './modelFiles';
import { NeuralTTSEngine, SerialQueue, SynthesisOptions, VoiceOption } from './NeuralEngine';
import {
  BASE_SPEED, CHUNK_SIZE, flatStyle, IDLE_UNLOAD_MS, LANGS, LATENT_CHANNELS, ms, noise, preprocess, SAMPLE_RATE,
  StyleJson, textIds, TOTAL_STEPS, VOICES,
} from './supertonic';

type Model = import('react-native-executorch').Model;
type Tensor = import('react-native-executorch').Tensor;
type Config = import('react-native-executorch').SupertonicTtsModel<string>;

//onnx files from before executorch, deleted on install
const ONNX_REPO = 'https://huggingface.co/supertone-oss-archive/supertonic-3/resolve/aafc6e32416a594460b32413efc49d7fe4ce6d46';
const ONNX_SOURCES = [
  ...['duration_predictor', 'text_encoder', 'vector_estimator', 'vocoder', 'unicode_indexer'].map((name) =>
    `${ONNX_REPO}/onnx/${name}.${name === 'unicode_indexer' ? 'json' : 'onnx'}`),
  ...VOICES.map((voice) => `${ONNX_REPO}/voice_styles/${voice}.json`),
];

//total size of each variant's sources
const MLX_SIZE_BYTES = 400_434_434;
const XNNPACK_SIZE_BYTES = 147_558_918;

//android vulkan is slower and broken in 1.0
function variant(lib: Executorch): { config: Config; label: string } {
  const group = lib.models.textToSpeech.SUPERTONIC;
  const config: Config = Platform.OS === 'android' ? group.XNNPACK_INT8 : group.DEFAULT;
  return { config, label: config === group.MLX_FP32 ? 'mlx' : 'xnnpack' };
}

function sources({ modelPaths, unicodeIndexerPath, voiceStyles }: Config): string[] {
  return [...Object.values(modelPaths), unicodeIndexerPath, ...Object.values(voiceStyles)].map(String);
}

//loaders take a path, not a file uri
async function localPath(source: string): Promise<string> {
  const uri = await modelInput(source);
  return decodeURIComponent(String(uri).replace(/^file:\/\//, ''));
}

async function readJson<T>(source: string): Promise<T> {
  return JSON.parse(await readText(source)) as T;
}

//runs on the executorch worklet thread
function forward(model: Model, inputs: Tensor[], outputs: Tensor[]): void {
  'worklet';
  model.execute('forward', inputs, outputs);
}

//all steps in one thread hop
function denoise(model: Model, inputs: Tensor[], denoised: Tensor, step: Tensor, totalSteps: number): void {
  'worklet';
  for (let i = 0; i < totalSteps; i++) {
    step.setData(new Float32Array([i]));
    model.execute('forward', inputs, [denoised]);
    denoised.copyTo(inputs[0]);
  }
}

type Style = { ttl: Tensor; dp: Tensor };
type Loaded = {
  lib: Executorch;
  config: Config;
  label: string;
  indexer: number[];
  durationPredictor: Model;
  textEncoder: Model;
  vectorEstimator: Model;
  vocoder: Model;
  styles: Map<string, Style>;
};

class SupertonicEngine implements NeuralTTSEngine {
  readonly sampleRate = SAMPLE_RATE;
  readonly voices = VOICES;
  readonly defaultVoice = 'F1';

  private loaded: Loaded | null = null;
  private queue = new SerialQueue();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  get sizeBytes(): number {
    const lib = executorch();
    return lib && variant(lib).label === 'mlx' ? MLX_SIZE_BYTES : XNNPACK_SIZE_BYTES;
  }

  private sources(): string[] {
    const lib = executorch();
    return lib ? sources(variant(lib).config) : [];
  }

  private touchIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.release().catch(() => {});
    }, IDLE_UNLOAD_MS);
  }

  isSupported(): boolean {
    return canStoreModels();
  }

  supports(lang: string): boolean {
    return LANGS.has(lang);
  }

  isInstalled(): boolean {
    return isDownloaded(this.sources());
  }

  //official names, same for every language
  voiceOptions(): VoiceOption[] {
    return VOICES.map((id) => ({ id, label: id }));
  }

  async download(onProgress: (progress: number) => void): Promise<void> {
    await downloadFiles(this.sources(), onProgress);
    await removeFiles(ONNX_SOURCES);
  }

  canCancelDownload(): boolean {
    return canCancelDownload();
  }

  cancelDownload(): Promise<void> {
    return cancelDownload(this.sources());
  }

  async remove(): Promise<void> {
    await this.release();
    await removeFiles([...this.sources(), ...ONNX_SOURCES]);
  }

  preload(_lang: string, voice: string): Promise<void> {
    this.touchIdleTimer();
    return this.queue.run(async () => {
      await this.style(await this.load(), voice);
      this.touchIdleTimer();
    });
  }

  synthesize(text: string, lang: string, { voice, speed }: SynthesisOptions): Promise<Float32Array> {
    this.touchIdleTimer();
    return this.queue.run(async () => {
      try {
        return await this.infer(await this.load(), text, lang, voice, BASE_SPEED * speed);
      } finally {
        this.touchIdleTimer();
      }
    });
  }

  release(): Promise<void> {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    return this.queue.run(() => this.unload());
  }

  private async unload(): Promise<void> {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    const loaded = this.loaded;
    this.loaded = null;
    if (!loaded) return;
    for (const { ttl, dp } of loaded.styles.values()) {
      ttl.dispose();
      dp.dispose();
    }
    for (const model of [loaded.durationPredictor, loaded.textEncoder, loaded.vectorEstimator, loaded.vocoder]) {
      model.dispose();
    }
  }

  private async load(): Promise<Loaded> {
    if (this.loaded) return this.loaded;
    const lib = executorch();
    if (!lib) throw new Error('ExecuTorch is not available');
    const { config, label } = variant(lib);
    const start = performance.now();
    const model = async (source: string) => lib.wrapAsync(lib.loadModel)(await localPath(source));
    //one worklet thread, load in turn
    const durationPredictor = await model(config.modelPaths.durationPredictor as string);
    const textEncoder = await model(config.modelPaths.textEncoder as string);
    const vectorEstimator = await model(config.modelPaths.vectorEstimator as string);
    const vocoder = await model(config.modelPaths.vocoder as string);
    const indexer = await readJson<number[]>(config.unicodeIndexerPath);
    console.log(`[Supertonic] models loaded in ${ms(start)}ms (${label})`);
    this.loaded = { lib, config, label, indexer, durationPredictor, textEncoder, vectorEstimator, vocoder, styles: new Map() };
    return this.loaded;
  }

  private async style({ lib, config, styles }: Loaded, voice: string): Promise<Style> {
    const id = VOICES.includes(voice) ? voice : this.defaultVoice;
    const cached = styles.get(id);
    if (cached) return cached;
    const json = await readJson<StyleJson>(config.voiceStyles[id]);
    const tensor = (entry: StyleJson['style_ttl']) => lib.tensor('float32', entry.dims, flatStyle(entry));
    const style = { ttl: tensor(json.style_ttl), dp: tensor(json.style_dp) };
    styles.set(id, style);
    return style;
  }

  private async infer(loaded: Loaded, text: string, lang: string, voice: string, speed: number): Promise<Float32Array> {
    const { lib, indexer, label } = loaded;
    const start = performance.now();
    const style = await this.style(loaded, voice);
    const owned: Tensor[] = [];
    const tensor = (...args: Parameters<Executorch['tensor']>) => {
      const t = lib.tensor(...args);
      owned.push(t);
      return t;
    };
    const run = lib.wrapAsync(forward);

    try {
      const input = preprocess(text, lang);
      const ids = tensor('int64', [1, input.length], textIds(input, indexer));
      const textMask = tensor('float32', [1, 1, input.length], new Float32Array(input.length).fill(1));

      let mark = performance.now();
      const duration = tensor('float32', [1]);
      await run(loaded.durationPredictor, [ids, style.dp, textMask], [duration]);
      const seconds = duration.getData(new Float32Array(1))[0] / speed;
      const durationMs = ms(mark);
      mark = performance.now();
      const textEmb = tensor('float32', [1, 256, input.length]);
      await run(loaded.textEncoder, [ids, style.ttl, textMask], [textEmb]);
      const encoderMs = ms(mark);

      const { latent, latentLen } = noise(seconds);
      const shape = [1, LATENT_CHANNELS, latentLen];
      const noisy = tensor('float32', shape, latent);
      const denoised = tensor('float32', shape);
      const latentMask = tensor('float32', [1, 1, latentLen], new Float32Array(latentLen).fill(1));
      const step = tensor('float32', [1]);
      const totalStep = tensor('float32', [1], new Float32Array([TOTAL_STEPS]));

      //flow matching denoise
      mark = performance.now();
      await lib.wrapAsync(denoise)(
        loaded.vectorEstimator,
        [noisy, textEmb, style.ttl, textMask, latentMask, step, totalStep],
        denoised,
        step,
        TOTAL_STEPS,
      );
      const estimatorMs = ms(mark);

      mark = performance.now();
      const wav = tensor('float32', [1, latentLen * CHUNK_SIZE]);
      await run(loaded.vocoder, [noisy], [wav]);
      const vocoderMs = ms(mark);

      const totalMs = ms(start);
      console.log(
        `[Supertonic:${label}] ${text.length} chars, ${seconds.toFixed(2)}s audio in ${totalMs}ms` +
          ` (rtf ${(totalMs / 1000 / seconds).toFixed(2)}) duration ${durationMs}ms encoder ${encoderMs}ms` +
          ` estimator ${estimatorMs}ms (${Math.round(estimatorMs / TOTAL_STEPS)}ms/step) vocoder ${vocoderMs}ms`,
      );
      //vocoder pads to the latent chunk
      return wav.getData(new Float32Array(wav.numel)).subarray(0, Math.floor(seconds * SAMPLE_RATE));
    } finally {
      for (const t of owned) t.dispose();
    }
  }
}

export const Supertonic = new SupertonicEngine();
