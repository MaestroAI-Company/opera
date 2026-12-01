import { Asset } from 'expo-asset';

import type { CueId } from './CuePlayer';

export type { CueId };

const CUE_ASSETS: Record<CueId, unknown> = {
  liveOn: require('../../../assets/sounds/live_on.wav'),
  liveOff: require('../../../assets/sounds/live_off.wav'),
  micOn: require('../../../assets/sounds/mic_on.wav'),
  micOff: require('../../../assets/sounds/mic_off.wav'),
};

const CUE_IDS = Object.keys(CUE_ASSETS) as CueId[];
const SUSPEND_DELAY_MS = 5_000;

let context: AudioContext | null = null;
let activeCount = 0;
let suspendTimer: ReturnType<typeof setTimeout> | null = null;
const buffers = new Map<CueId, AudioBuffer>();
const loading = new Map<CueId, Promise<AudioBuffer | null>>();

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!context) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
  }
  return context;
}

function resolveUri(asset: unknown): string | null {
  if (typeof asset === 'string') return asset;
  if (typeof asset === 'number') return Asset.fromModule(asset).uri;
  if (asset && typeof asset === 'object' && 'uri' in asset) {
    const uri = (asset as { uri?: unknown }).uri;
    return typeof uri === 'string' ? uri : null;
  }
  return null;
}

function clearSuspend() {
  if (suspendTimer) {
    clearTimeout(suspendTimer);
    suspendTimer = null;
  }
}

function scheduleSuspend() {
  if (activeCount > 0) return;
  clearSuspend();
  suspendTimer = setTimeout(() => {
    suspendTimer = null;
    if (activeCount === 0 && context?.state === 'running') {
      context.suspend().catch(() => {});
    }
  }, SUSPEND_DELAY_MS);
}

function loadCue(id: CueId): Promise<AudioBuffer | null> {
  const cached = buffers.get(id);
  if (cached) return Promise.resolve(cached);
  const inflight = loading.get(id);
  if (inflight) return inflight;

  const ctx = getContext();
  const uri = resolveUri(CUE_ASSETS[id]);
  if (!ctx || !uri) return Promise.resolve(null);

  const promise = fetch(uri)
    .then((res) => res.arrayBuffer())
    .then((data) => ctx.decodeAudioData(data))
    .then((buffer) => {
      buffers.set(id, buffer);
      loading.delete(id);
      return buffer;
    })
    .catch((err) => {
      console.warn('[CuePlayer] failed to decode cue:', id, err);
      loading.delete(id);
      return null;
    });
  loading.set(id, promise);
  return promise;
}

function playBuffer(buffer: AudioBuffer) {
  const ctx = getContext();
  if (!ctx) return;
  clearSuspend();
  //autoplay policy may suspend it
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  node.connect(ctx.destination);
  activeCount++;
  node.onended = () => {
    node.onended = null;
    node.disconnect();
    activeCount = Math.max(0, activeCount - 1);
    scheduleSuspend();
  };
  node.start(0);
}

//decode cues into ram ahead of use
export function preloadCues(): void {
  void Promise.all(CUE_IDS.map(loadCue)).then(() => {
    scheduleSuspend();
  });
}

export function playCue(id: CueId): void {
  const cached = buffers.get(id);
  if (cached) {
    try {
      playBuffer(cached);
    } catch {}
    return;
  }
  void loadCue(id).then((buffer) => {
    if (!buffer) return;
    try {
      playBuffer(buffer);
    } catch {}
  });
}
