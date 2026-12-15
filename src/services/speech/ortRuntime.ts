export type OrtSessionOptions = {
  executionProviders?: string[];
  intraOpNumThreads?: number;
};

export type OrtTensor = {
  type: string;
  data: Float32Array | BigInt64Array | Int32Array | Uint8Array | unknown;
  dims: readonly number[];
};

export type OrtSession = {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, OrtTensor>): Promise<Record<string, OrtTensor>>;
  release(): Promise<void>;
};

export type Ort = {
  Tensor: new (type: string, data: Float32Array | BigInt64Array | Int32Array | Uint8Array, dims: readonly number[]) => OrtTensor;
  InferenceSession: {
    create(source: string | Uint8Array, options?: OrtSessionOptions): Promise<OrtSession>;
  };
};

export const RUNTIME_LABEL = 'unavailable';

//mobile uses executorch, web overrides this file
export function ortAvailable(): boolean {
  return false;
}

export async function loadOrt(): Promise<Ort> {
  throw new Error('ONNX Runtime is not available on mobile');
}

export function sessionOptions(): OrtSessionOptions {
  return {};
}
