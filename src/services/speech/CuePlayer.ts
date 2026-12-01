type AudioApi = typeof import('react-native-audio-api');
type AudioContext = InstanceType<AudioApi['AudioContext']>;
type AudioBuffer = InstanceType<AudioApi['AudioBuffer']>;

export type CueId = 'liveOn' | 'liveOff' | 'micOn' | 'micOff';

const CUE_ASSETS: Record<CueId, number> = {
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

function getContext(): AudioContext {
  if (!context) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const api = require('react-native-audio-api') as AudioApi;
    context = new api.AudioContext();
  }
  return context;
}

function clearSuspend() {
  if (suspendTimer) {
    clearTimeout(suspendTimer);
    suspendTimer = null;
  }
}

//pause native audio callback when idle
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

  const promise = getContext()
    .decodeAudioData(CUE_ASSETS[id])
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
  clearSuspend();
  const ctx = getContext();
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  node.connect(ctx.destination);
  activeCount++;
  node.onEnded = () => {
    node.onEnded = null;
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
