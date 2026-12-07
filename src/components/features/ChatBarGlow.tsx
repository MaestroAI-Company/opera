import React, { useCallback, useEffect, useRef } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Reanimated, {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { Radius } from "../../../constants/theme";
import { useColors } from "../../hooks/useTheme";

const GLOW_POLL_MS = 50;
const GLOW_BLEND_MS = 140;
const GLOW_IDLE_OFF_MS = 900;

//local dimming grid, two rows of lights hugging the top and bottom edges
const COLS = 10;
const CELLS = COLS * 2;
//the grid stays on the straight part of the bar
const GRID_INSET = Radius.window - 1;
//one lap of the thinking light
const ORBIT_LAP_MS = 3200;
//long soft tail, short ramp ahead of the head
const ORBIT_TAIL = 12;
const ORBIT_AHEAD = 3;
//rings of lights spreading from the centre, one per column pair
const RINGS = COLS / 2;
const RING_FALLOFF = 0.92;
const RING_LAG_MS = 75;
//centre light dips softly once per cycle, rings carry the dip outward
const VOICE_PULSE_S = 1.5;
const VOICE_PULSE_DEPTH = 0.25;
//radians per second of the reply see-saw, about 3s per cycle
const REPLY_SWING = 2.1;
//home entry wave sweeping from center outward
const WAVE_WIDTH = 3.6;
const WAVE_DELAY_MS = 180;
const WAVE_DURATION_MS = 1850;
const WAVE_PEAK = 0.55;
//live entry sweep traveling right to left
const LIVE_SWEEP_WIDTH = 5.5;
const LIVE_SWEEP_DURATION_MS = 1400;
const LIVE_SWEEP_PEAK = 0.6;
//lighter light circling the bar, out of step with the orbit
const SPIN_LAP_MS = 5000;
//cells on each side of the lighter crest
const SPIN_SPAN = 7;

type ChatBarGlowProps = {
  isRecording: boolean;
  isGenerating: boolean;
  isThinking: boolean;
  incognito: boolean;
  getVolume: () => number;
  isHome?: boolean;
  isLive?: boolean;
};

//reactive light behind the bar: thinking light orbits, voice spreads from the centre, reply glows
export default function ChatBarGlow({ isRecording, isGenerating, isThinking, incognito, getVolume, isHome = false, isLive = false }: ChatBarGlowProps) {
  const Colors = useColors();
  //idle, recording, thinking, replying
  const mode = isRecording ? 1 : isGenerating ? (isThinking ? 2 : 3) : 0;

  const modeShared = useSharedValue(mode);
  //easing weight of voice, thinking and reply layers
  const weights = useSharedValue<number[]>([0, 0, 0]);
  const levels = useSharedValue<number[]>([0, 0, 0, 0, 0]);
  const micTarget = useSharedValue(0);
  const micEnergy = useSharedValue(0);
  const phase = useSharedValue(0);
  const head = useSharedValue(0);
  const wavePos = useSharedValue(-WAVE_WIDTH);
  const wasHomeRef = useRef(false);
  const liveSweepPos = useSharedValue(-LIVE_SWEEP_WIDTH);
  const wasLiveRef = useRef(isLive);

  const frameCallback = useFrameCallback((frame) => {
    const dt = Math.min(frame.timeSincePreviousFrame ?? 16, 50);

    //fast attack and slow release for voice level
    const level = micTarget.value;
    const tau = level > micEnergy.value ? 55 : 210;
    micEnergy.value += (level - micEnergy.value) * (1 - Math.exp(-dt / tau));

    //layers fade in and out so modes never pop
    const m = modeShared.value;
    const w = weights.value;
    const k = 1 - Math.exp(-dt / GLOW_BLEND_MS);
    weights.value = [
      w[0] + ((m === 1 ? 1 : 0) - w[0]) * k,
      w[1] + ((m === 2 ? 1 : 0) - w[1]) * k,
      w[2] + ((m === 3 ? 1 : 0) - w[2]) * k,
    ];

    //each ring follows the inner one, which makes the voice travel outward
    const prev = levels.value;
    const kr = 1 - Math.exp(-dt / RING_LAG_MS);
    //smooth dip of the centre so each wave stands out
    const dip = 0.5 + 0.5 * Math.cos((2 * Math.PI * phase.value) / VOICE_PULSE_S);
    const gate = 1 - VOICE_PULSE_DEPTH * dip;
    const next = [prev[0] + (micEnergy.value * gate - prev[0]) * (1 - Math.exp(-dt / 45)), 0, 0, 0, 0];
    for (let i = 1; i < RINGS; i++) next[i] = prev[i] + (next[i - 1] * RING_FALLOFF - prev[i]) * kr;
    levels.value = next;

    phase.value += dt / 1000;
    head.value = (head.value + (dt / ORBIT_LAP_MS) * CELLS) % CELLS;
  }, false);

  const modeRef = useRef(mode);
  const framesUntil = useRef(0);
  const framesTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  //entry waves need frames too, the lighter light circles them
  const holdFrames = useCallback(
    (ms: number) => {
      framesUntil.current = Math.max(framesUntil.current, Date.now() + ms);
      frameCallback.setActive(true);
      clearTimeout(framesTimer.current);
      const stop = () => {
        const left = framesUntil.current - Date.now();
        if (left > 0) framesTimer.current = setTimeout(stop, left);
        else if (modeRef.current === 0) frameCallback.setActive(false);
      };
      framesTimer.current = setTimeout(stop, framesUntil.current - Date.now());
    },
    [frameCallback],
  );
  useEffect(() => () => clearTimeout(framesTimer.current), []);

  useEffect(() => {
    modeShared.set(mode);
    modeRef.current = mode;
    if (mode !== 0) {
      frameCallback.setActive(true);
      return;
    }
    //let the fade out finish before stopping frames
    holdFrames(GLOW_IDLE_OFF_MS);
  }, [mode, modeShared, frameCallback, holdFrames]);

  useEffect(() => {
    if (!isRecording) {
      micTarget.set(0);
      return;
    }
    const gain = Platform.OS === "web" ? 22 : 2.2;
    const timer = setInterval(() => {
      const raw = Math.min(1, Math.max(0, getVolume() * gain));
      micTarget.set(Math.pow(raw, 0.75));
    }, GLOW_POLL_MS);
    return () => clearInterval(timer);
  }, [isRecording, getVolume, micTarget]);

  useEffect(() => {
    if (!isHome) {
      wasHomeRef.current = false;
      return;
    }
    if (wasHomeRef.current) return;
    wasHomeRef.current = true;
    holdFrames(WAVE_DELAY_MS + WAVE_DURATION_MS);
    wavePos.set(
      withSequence(
        withTiming(-WAVE_WIDTH, { duration: 0 }),
        withDelay(
          WAVE_DELAY_MS,
          withTiming(RINGS - 1 + WAVE_WIDTH, {
            duration: WAVE_DURATION_MS,
            easing: Easing.inOut(Easing.sin),
          }),
        ),
      ),
    );
  }, [isHome, wavePos, holdFrames]);

  useEffect(() => {
    const entered = isLive && !wasLiveRef.current;
    wasLiveRef.current = isLive;
    if (!entered) return;
    holdFrames(LIVE_SWEEP_DURATION_MS);
    liveSweepPos.set(
      withSequence(
        withTiming(COLS - 1 + LIVE_SWEEP_WIDTH, { duration: 0 }),
        withTiming(-LIVE_SWEEP_WIDTH, {
          duration: LIVE_SWEEP_DURATION_MS,
          easing: Easing.out(Easing.quad),
        }),
      ),
    );
  }, [isLive, liveSweepPos, holdFrames]);

  const color = incognito ? Colors.incognito : Colors.primary;
  const brightColor = incognito ? Colors.incognitoBright : Colors.primaryBright;
  const glowColor = incognito ? Colors.incognitoBright : Colors.primaryGlow;

  return (
    <View pointerEvents="none" style={styles.backdrop}>
      <ReplyLobe color={color} weights={weights} phase={phase} micEnergy={micEnergy} />
      <ReplyLobe color={brightColor} tint weights={weights} phase={phase} micEnergy={micEnergy} />
      <View style={styles.grid}>
        {Array.from({ length: CELLS }, (_, i) => (
          <GlowCell
            key={i}
            row={i < COLS ? 0 : 1}
            col={i % COLS}
            color={color}
            glowColor={glowColor}
            weights={weights}
            levels={levels}
            head={head}
            phase={phase}
            wavePos={wavePos}
            liveSweepPos={liveSweepPos}
          />
        ))}
      </View>
    </View>
  );
}

//one light of the grid, driven by the thinking orbit, the voice rings and the reply see-saw
function GlowCell({
  row,
  col,
  color,
  glowColor,
  weights,
  levels,
  head,
  phase,
  wavePos,
  liveSweepPos,
}: {
  row: 0 | 1;
  col: number;
  color: string;
  glowColor: string;
  weights: SharedValue<number[]>;
  levels: SharedValue<number[]>;
  head: SharedValue<number>;
  phase: SharedValue<number>;
  wavePos: SharedValue<number>;
  liveSweepPos: SharedValue<number>;
}) {
  //position on the loop: top row goes right, bottom row comes back
  const index = row === 0 ? col : CELLS - 1 - col;
  const ring = Math.floor(Math.abs(col - (COLS - 1) / 2));

  const animatedStyle = useAnimatedStyle(() => {
    const [wVoice, wThink, wReply] = weights.value;

    //signed distance behind the head, smoothstep on both sides
    const behind = ((((head.value - index + ORBIT_AHEAD) % CELLS) + CELLS) % CELLS) - ORBIT_AHEAD;
    const t = behind < 0 ? 1 + behind / ORBIT_AHEAD : Math.max(0, 1 - behind / ORBIT_TAIL);
    const think = 0.1 + 0.9 * t * t * (3 - 2 * t);

    const voice = 0.06 + 0.94 * levels.value[ring];

    //slow see-saw, top and bottom rows in opposite phase with a slight lean along the bar
    const swing = 0.5 + 0.5 * Math.sin(phase.value * REPLY_SWING - col * 0.12);
    const reply = 0.12 + 0.73 * (row === 0 ? swing : 1 - swing);

    //raised cosine crest traveling across rings
    const dist = Math.abs(wavePos.value - ring);
    const wave = dist < WAVE_WIDTH ? 0.5 * (1 + Math.cos((Math.PI * dist) / WAVE_WIDTH)) : 0;

    //raised cosine crest sweeping right to left
    const liveDist = Math.abs(liveSweepPos.value - col);
    const liveWave = liveDist < LIVE_SWEEP_WIDTH ? 0.5 * (1 + Math.cos((Math.PI * liveDist) / LIVE_SWEEP_WIDTH)) : 0;

    const active = wVoice * voice + wThink * think + wReply * reply;
    return { opacity: Math.max(active, wave * WAVE_PEAK, liveWave * LIVE_SWEEP_PEAK) };
  });

  const glowStyle = useAnimatedStyle(() => {
    const crest = (((phase.value * 1000) / SPIN_LAP_MS) * CELLS) % CELLS;
    const d = Math.abs(index - crest);
    const dist = Math.min(d, CELLS - d);
    return { opacity: dist < SPIN_SPAN ? 0.5 * (1 + Math.cos((Math.PI * dist) / SPIN_SPAN)) : 0 };
  });

  return (
    <Reanimated.View
      style={[
        styles.cell,
        row === 0 ? styles.cellTop : styles.cellBottom,
        { left: `${col * (100 / COLS)}%`, backgroundColor: color, boxShadow: `0px ${row === 0 ? 0 : 4}px 24px 7px ${color}` },
        animatedStyle,
      ]}
    >
      <Reanimated.View style={[styles.cellGlow, { backgroundColor: glowColor, boxShadow: `0px ${row === 0 ? 0 : 4}px 24px 7px ${glowColor}` }, glowStyle]} />
    </Reanimated.View>
  );
}

//soft reply base, the tint layer drifts in and out to shift the overall color
function ReplyLobe({
  color,
  tint = false,
  weights,
  phase,
  micEnergy,
}: {
  color: string;
  tint?: boolean;
  weights: SharedValue<number[]>;
  phase: SharedValue<number>;
  micEnergy: SharedValue<number>;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    const [wVoice, , wReply] = weights.value;
    const drift = 0.5 + 0.5 * Math.sin(phase.value * (tint ? 0.8 : 1.1));
    const replyOpacity = wReply * (tint ? 0.4 * drift : 0.2 + 0.05 * drift);
    const voiceOpacity = wVoice * micEnergy.value * (tint ? 0.65 : 0.5);
    return { opacity: Math.min(1, replyOpacity + voiceOpacity) };
  });

  return (
    <Reanimated.View
      style={[styles.lobe, { backgroundColor: color, boxShadow: `0px 5px 24px 8px ${color}` }, animatedStyle]}
    />
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
  },
  lobe: {
    position: "absolute",
    top: 8,
    bottom: 8,
    left: 20,
    right: 20,
    borderRadius: Radius.window,
  },
  grid: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: GRID_INSET,
    right: GRID_INSET,
  },
  cell: {
    position: "absolute",
    width: `${100 / COLS}%`,
    height: 8,
    borderRadius: 3,
  },
  cellGlow: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 3,
  },
  //bodies stay under the bar, only the glow leaks out
  cellTop: {
    top: 8,
  },
  cellBottom: {
    bottom: 8,
  },
});
