import { memo, useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Reanimated, { SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Mask, Path, Rect, Stop } from 'react-native-svg';
import { useColors } from '../../hooks/useTheme';
import { ScreenCapture, ScreenCorners } from '../../services/overlay/screenCapture';

//rim depth from the screen edge
const HALO_SIZE = 44;
//rings drawn to fake a soft falloff
const RINGS = 14;
const RING_STEP = HALO_SIZE / RINGS;
//bottom rim alpha at 100 percent
const HALO_STRENGTH = 0.65;
//rim level before the boost
const REST_LEVEL = 0.8;
//peak level, waves never pass it
const BOOST_LEVEL = 1.2;
//boosted glow reaches deeper than the rim
const BOOST_SIZE = 68;
const BOOST_RING_STEP = BOOST_SIZE / RINGS;
//rim strength at top and bottom
const TOP_LEVEL = 0.2;
const BOTTOM_LEVEL = 1;
//generic phone corner when unreported
const FALLBACK_RADIUS = 32;
const FALLBACK_CORNERS: ScreenCorners = {
  topLeft: FALLBACK_RADIUS,
  topRight: FALLBACK_RADIUS,
  bottomRight: FALLBACK_RADIUS,
  bottomLeft: FALLBACK_RADIUS,
};
//static rim rendered small then scaled
const HALO_RES = 3;

//overlapping swells, each with its own lean and pace
const WAVES = [
  { delay: 0, span: 0.5, lag: { left: 0, right: 0.06 }, glow: 1, ease: 1.8, phase: 0 },
  { delay: 0.22, span: 0.46, lag: { left: 0.012, right: 0 }, glow: 0.68, ease: 1.5, phase: 2.1 },
  { delay: 0.42, span: 0.54, lag: { left: 0.035, right: 0 }, glow: 0.42, ease: 2.1, phase: 4.3 },
];
//band height as a share of the screen
const WAVE_BAND = 0.55;
//crest sits this far down the band
const WAVE_CREST = 0.3;
//crest dies out this far from the top
const WAVE_TOP = 0.12;
//light reaches this deep from the edge
const WAVE_DEPTH = 120;
//slow sideways sway while climbing
const WAVE_SWAY = 22;
//soft front, long fading tail
const WAVE_PROFILE = [
  { offset: 0, opacity: 0 },
  { offset: 0.14, opacity: 0.5 },
  { offset: WAVE_CREST, opacity: 1 },
  { offset: 0.55, opacity: 0.6 },
  { offset: 0.8, opacity: 0.2 },
  { offset: 1, opacity: 0 },
];

//eased fade from edge to center
const falloff = (depth: number, size: number) => Math.max(1 - depth / size, 0) ** 2;
//alpha lifting a to b once layered over it
const lift = (a: number, b: number) => (b - a) / (1 - a);
const REST_OPACITY = Array.from({ length: RINGS }, (_, i) => REST_LEVEL * HALO_STRENGTH * falloff((i + 0.5) * RING_STEP, HALO_SIZE));
const BOOST_OPACITY = Array.from({ length: RINGS }, (_, i) => {
  const depth = (i + 0.5) * BOOST_RING_STEP;
  const rest = REST_LEVEL * HALO_STRENGTH * falloff(depth, HALO_SIZE);
  return lift(rest, BOOST_LEVEL * HALO_STRENGTH * falloff(depth, BOOST_SIZE));
});
//boost share that lands the edge on 100 percent
export const SETTLED_BOOST = (1 - REST_LEVEL) / (BOOST_LEVEL - REST_LEVEL);

//rim alpha once the boost has settled
const settledAlpha = (depth: number) => {
  const rest = REST_LEVEL * HALO_STRENGTH * falloff(depth, HALO_SIZE);
  const boost = lift(rest, BOOST_LEVEL * HALO_STRENGTH * falloff(depth, BOOST_SIZE));
  return 1 - (1 - rest) * (1 - SETTLED_BOOST * Math.max(boost, 0));
};
//wave lifts the settled rim to the peak level
const WAVE_EDGE = [0, 0.1, 0.25, 0.45, 0.7, 1].map(t => {
  const depth = t * WAVE_DEPTH;
  return { offset: t, opacity: Math.max(lift(settledAlpha(depth), BOOST_LEVEL * HALO_STRENGTH * falloff(depth, WAVE_DEPTH)), 0) };
});

type Size = { width: number; height: number };

//inset rounded rect concentric with screen corners
function ringPath({ width, height }: Size, depth: number, c: ScreenCorners): string {
  const r = (v: number) => Math.max(v - depth, 0);
  const tl = r(c.topLeft), tr = r(c.topRight), br = r(c.bottomRight), bl = r(c.bottomLeft);
  const x0 = depth, y0 = depth, x1 = width - depth, y1 = height - depth;
  return `M${x0 + tl},${y0} H${x1 - tr} A${tr},${tr} 0 0 1 ${x1},${y0 + tr} V${y1 - br} A${br},${br} 0 0 1 ${x1 - br},${y1} H${x0 + bl} A${bl},${bl} 0 0 1 ${x0},${y1 - bl} V${y0 + tl} A${tl},${tl} 0 0 1 ${x0 + tl},${y0} Z`;
}

//one wave climb for one side
function waveProgress(swell: number, delay: number, span: number) {
  'worklet';
  return Math.min(Math.max((swell - delay) / span, 0), 1);
}

type Side = 'left' | 'right';

//edge light shaped like a swell, drawn once
function WaveArt({ side, height, color }: { side: Side; height: number; color: string }) {
  const fromEdge = side === 'left' ? ['0%', '100%'] : ['100%', '0%'];
  return (
    <Svg width={WAVE_DEPTH} height={height}>
      {/* ids are page wide on web */}
      <Defs>
        <LinearGradient id={`waveEdge-${side}`} x1={fromEdge[0]} y1="0%" x2={fromEdge[1]} y2="0%">
          {WAVE_EDGE.map(s => <Stop key={s.offset} offset={s.offset} stopColor={color} stopOpacity={s.opacity} />)}
        </LinearGradient>
        <LinearGradient id={`waveProfile-${side}`} x1="0%" y1="0%" x2="0%" y2="100%">
          {/* mask luminance not a theme color */}
          {WAVE_PROFILE.map(s => <Stop key={s.offset} offset={s.offset} stopColor="white" stopOpacity={s.opacity} />)}
        </LinearGradient>
        <Mask id={`waveShape-${side}`} maskUnits="userSpaceOnUse" x={0} y={0} width={WAVE_DEPTH} height={height}>
          <Rect x={0} y={0} width={WAVE_DEPTH} height={height} fill={`url(#waveProfile-${side})`} />
        </Mask>
      </Defs>
      <Rect x={0} y={0} width={WAVE_DEPTH} height={height} fill={`url(#waveEdge-${side})`} mask={`url(#waveShape-${side})`} />
    </Svg>
  );
}

type SideWaveProps = { wave: number; side: Side; swell: SharedValue<number>; size: Size; color: string };

//only transform and opacity move, the art never redraws
function SideWave({ wave, side, swell, size, color }: SideWaveProps) {
  const { delay, span, lag, glow, ease, phase } = WAVES[wave];
  const start = delay + lag[side];
  const band = size.height * WAVE_BAND;
  const style = useAnimatedStyle(() => {
    const p = waveProgress(swell.value, start, span);
    //surges off the bottom then slows
    const eased = 1 - (1 - p) ** ease;
    const from = size.height - band * WAVE_CREST;
    const to = size.height * WAVE_TOP - band * WAVE_CREST;
    const sway = WAVE_SWAY * Math.sin(p * Math.PI * 2.6 + phase) * (1 - p);
    //weaker the higher it climbs
    const opacity = glow * Math.min(p / 0.08, 1) * (1 - p) ** 1.3;
    return { opacity, transform: [{ translateY: from + (to - from) * eased + sway }] };
  });
  return (
    <Reanimated.View style={[styles.band, side === 'left' ? styles.left : styles.right, { height: band }, style]}>
      <WaveArt side={side} height={band} color={color} />
    </Reanimated.View>
  );
}

type FloorProps = { swell: SharedValue<number>; width: number; color: string };

//bottom rim flares as each wave leaves it
function FloorGlow({ swell, width, color }: FloorProps) {
  const style = useAnimatedStyle(() => {
    let opacity = 0;
    for (const w of WAVES) {
      const p = waveProgress(swell.value, w.delay + Math.min(w.lag.left, w.lag.right), w.span);
      opacity += w.glow * Math.min(p / 0.05, 1) * (1 - p) ** 4;
    }
    return { opacity: Math.min(opacity, 1) };
  });
  return (
    <Reanimated.View style={[styles.floor, { width }, style]}>
      <Svg width={width} height={WAVE_DEPTH}>
        <Defs>
          <LinearGradient id="floorEdge" x1="0%" y1="100%" x2="0%" y2="0%">
            {WAVE_EDGE.map(s => <Stop key={s.offset} offset={s.offset} stopColor={color} stopOpacity={s.opacity} />)}
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={WAVE_DEPTH} fill="url(#floorEdge)" />
      </Svg>
    </Reanimated.View>
  );
}

type Props = {
  //boost share shown over the rim
  boost: SharedValue<number>;
  //overall halo opacity
  glow: SharedValue<number>;
  //swells from below to their fade out
  swell: SharedValue<number>;
};

//glow hugging the rounded screen edge
function ScreenHalo({ boost, glow, swell }: Props) {
  const colors = useColors();
  const [corners] = useState(() => ScreenCapture.screenCorners() ?? FALLBACK_CORNERS);
  const [size, setSize] = useState<Size | null>(null);

  const restPaths = useMemo(
    () => (size ? Array.from({ length: RINGS }, (_, i) => ringPath(size, (i + 0.5) * RING_STEP, corners)) : []),
    [size, corners]
  );
  const boostPaths = useMemo(
    () => (size ? Array.from({ length: RINGS }, (_, i) => ringPath(size, (i + 0.5) * BOOST_RING_STEP, corners)) : []),
    [size, corners]
  );

  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));
  const boostStyle = useAnimatedStyle(() => ({ opacity: boost.value }));
  const lowRes = size && {
    position: 'absolute' as const,
    width: size.width / HALO_RES,
    height: size.height / HALO_RES,
    left: (size.width - size.width / HALO_RES) / 2,
    top: (size.height - size.height / HALO_RES) / 2,
    transform: [{ scale: HALO_RES }],
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize(prev => (prev && prev.width === width && prev.height === height ? prev : { width, height }));
  };

  //vertical progression shared by both rims
  const gradient = size && (
    <LinearGradient id="haloRim" x1={0} y1={0} x2={0} y2={size.height} gradientUnits="userSpaceOnUse">
      <Stop offset={0} stopColor={colors.primary} stopOpacity={TOP_LEVEL} />
      <Stop offset={1} stopColor={colors.primary} stopOpacity={BOTTOM_LEVEL} />
    </LinearGradient>
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={onLayout}>
      {size && (
        <Reanimated.View style={[StyleSheet.absoluteFill, styles.clip, glowStyle]}>
          {/* static rim drawn once */}
          <View style={lowRes}>
            <Svg width={size.width / HALO_RES} height={size.height / HALO_RES} viewBox={`0 0 ${size.width} ${size.height}`}>
              <Defs>{gradient}</Defs>
              {restPaths.map((d, i) => (
                <Path key={i} d={d} fill="none" stroke="url(#haloRim)" strokeWidth={RING_STEP} strokeOpacity={REST_OPACITY[i]} />
              ))}
            </Svg>
          </View>
          {/* rim brightens to 100 percent */}
          <Reanimated.View style={[lowRes, boostStyle]}>
            <Svg width={size.width / HALO_RES} height={size.height / HALO_RES} viewBox={`0 0 ${size.width} ${size.height}`}>
              <Defs>{gradient}</Defs>
              {boostPaths.map((d, i) => (
                <Path key={i} d={d} fill="none" stroke="url(#haloRim)" strokeWidth={BOOST_RING_STEP} strokeOpacity={BOOST_OPACITY[i]} />
              ))}
            </Svg>
          </Reanimated.View>
          <FloorGlow swell={swell} width={size.width} color={colors.primary} />
          {WAVES.map((_, wave) =>
            (['left', 'right'] as const).map(side => (
              <SideWave key={`${wave}-${side}`} wave={wave} side={side} swell={swell} size={size} color={colors.primary} />
            ))
          )}
        </Reanimated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  //waves start below the screen
  clip: { overflow: 'hidden' },
  band: { position: 'absolute', top: 0, width: WAVE_DEPTH },
  left: { left: 0 },
  right: { right: 0 },
  floor: { position: 'absolute', left: 0, bottom: 0, height: WAVE_DEPTH },
});

export default memo(ScreenHalo);
