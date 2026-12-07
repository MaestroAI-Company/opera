import { memo, Ref, useImperativeHandle, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Reanimated, { Easing, SharedValue, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Defs, G, LinearGradient, Mask, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useColors } from '../../hooks/useTheme';
import { ScreenCapture, ScreenCorners } from '../../services/overlay/screenCapture';

//rim lights up around the screen
const HALO_IN_MS = 180;
//bars land first, light waits for a smooth start
const HALO_DELAY_MS = 200;
//rim climb then the waves shine
const HALO_SWELL_MS = 2200;
//fade starts once the swells are faint
const HALO_HOLD_MS = 1800;
const HALO_FADE_MS = 450;
//whole entry, the web lab loops on it
export const HALO_TOTAL_MS = HALO_DELAY_MS + Math.max(HALO_SWELL_MS, HALO_HOLD_MS + HALO_FADE_MS);

//rim depth from the screen edge
const HALO_SIZE = 44;
//gradient stops along the rim falloff
const RIM_SAMPLES = 16;
//bottom rim alpha at 100 percent
const HALO_STRENGTH = 0.65;
//rim level before the boost
const REST_LEVEL = 0.8;
//peak level, waves never pass it
const BOOST_LEVEL = 1.2;
//boosted glow reaches deeper than the rim
const BOOST_SIZE = 68;
//rim strength at top and bottom
const TOP_LEVEL = 0.15;
const BOTTOM_LEVEL = 1;
//rim stays the lighter accent down to here
const RIM_HOT = 0.5;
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
//soft top edge of the rising rim
const RIM_FEATHER = 160;
//rim climb, its own pace not the waves
const RIM_SPAN = 0.25;
const RIM_EASE = 2.2;

type Side = 'top' | 'right' | 'bottom' | 'left';

//already spread around the screen, each with its own level
//at is where the crest sits on its side, read clockwise
//hot is how deep the lighter accent reaches
//drift is the clockwise travel over its life
const WAVES: { side: Side; at: number; delay: number; span: number; glow: number; band: number; depth: number; fade: number; hot: number; drift: number }[] = [
  //bottom left corner, almost right away
  { side: 'left', at: 0.05, delay: 0.03, span: 0.81, glow: 1, band: 0.85, depth: 220, fade: 0.6, hot: 0.5, drift: 180 },
  //right side center, a bit later
  { side: 'right', at: 0.5, delay: 0.247, span: 0.74, glow: 0.6, band: 0.6, depth: 185, fade: 1, hot: 0.2, drift: 280 },
  //top left, last
  { side: 'top', at: 0.05, delay: 0.356, span: 0.64, glow: 0.35, band: 0.9, depth: 125, fade: 1.3, hot: 0, drift: 280 },
];
//wave brightens while already moving
const WAVE_RISE = 0.35;
//crest sits this far along the band
const WAVE_CREST = 0.3;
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
//boost share that lands the edge on 100 percent
const SETTLED_BOOST = (1 - REST_LEVEL) / (BOOST_LEVEL - REST_LEVEL);

//rim alpha once the boost has settled
const settledAlpha = (depth: number) => {
  const rest = REST_LEVEL * HALO_STRENGTH * falloff(depth, HALO_SIZE);
  const boost = lift(rest, BOOST_LEVEL * HALO_STRENGTH * falloff(depth, BOOST_SIZE));
  return 1 - (1 - rest) * (1 - SETTLED_BOOST * Math.max(boost, 0));
};
//rim alpha as an opaque gray for the mask
const rimGray = (depth: number) => {
  const v = Math.round(settledAlpha(depth) * 255);
  return `rgb(${v},${v},${v})`;
};
const RIM_DEPTHS = Array.from({ length: RIM_SAMPLES + 1 }, (_, i) => (i / RIM_SAMPLES) * BOOST_SIZE);
//corner falloff, black past the screen curve
const cornerStops = (radius: number) => [
  ...[...RIM_DEPTHS.filter(d => d < radius), radius].reverse().map(d => ({ offset: (radius - d) / (radius + 1), color: rimGray(d) })),
  { offset: 1, color: rimGray(BOOST_SIZE) },
];
//wave lifts the settled rim to the peak level
const waveEdge = (reach: number) => [0, 0.1, 0.25, 0.45, 0.7, 1].map(t => {
  const depth = t * reach;
  return { offset: t, opacity: Math.max(lift(settledAlpha(depth), BOOST_LEVEL * HALO_STRENGTH * falloff(depth, reach)), 0) };
});
const WAVE_EDGES = WAVES.map(w => waveEdge(w.depth));

type Size = { width: number; height: number };

type MaskProps = { size: Size; corners: ScreenCorners };

//opaque pieces stacked so seams blend equal values
function RimDepthMask({ size: { width, height }, corners: c }: MaskProps) {
  const d = BOOST_SIZE;
  const edges = [
    { id: 'Top', x1: 0, y1: 0, x2: 0, y2: d },
    { id: 'Bottom', x1: 0, y1: height, x2: 0, y2: height - d },
    { id: 'Left', x1: 0, y1: 0, x2: d, y2: 0 },
    { id: 'Right', x1: width, y1: 0, x2: width - d, y2: 0 },
  ];
  const corners = [
    { r: c.topLeft, x: 0, y: 0, cx: c.topLeft, cy: c.topLeft },
    { r: c.topRight, x: width - c.topRight, y: 0, cx: width - c.topRight, cy: c.topRight },
    { r: c.bottomRight, x: width - c.bottomRight, y: height - c.bottomRight, cx: width - c.bottomRight, cy: height - c.bottomRight },
    { r: c.bottomLeft, x: 0, y: height - c.bottomLeft, cx: c.bottomLeft, cy: height - c.bottomLeft },
  ].filter(k => k.r > 0);
  return (
    <>
      {edges.map(e => (
        <LinearGradient key={e.id} id={`rim${e.id}`} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} gradientUnits="userSpaceOnUse">
          {RIM_DEPTHS.map((depth, i) => <Stop key={i} offset={depth / d} stopColor={rimGray(depth)} />)}
        </LinearGradient>
      ))}
      {corners.map((k, i) => (
        <RadialGradient key={i} id={`rimCorner${i}`} cx={k.cx} cy={k.cy} fx={k.cx} fy={k.cy} r={k.r + 1} gradientUnits="userSpaceOnUse">
          {cornerStops(k.r).map((s, j) => <Stop key={j} offset={s.offset} stopColor={s.color} />)}
        </RadialGradient>
      ))}
      <Mask id="rimDepth" maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
        <Rect x={0} y={0} width={width} height={d} fill="url(#rimTop)" />
        <Rect x={0} y={height - d} width={width} height={d} fill="url(#rimBottom)" />
        {/* sides meet the top and bottom on the diagonal */}
        <Path d={`M0,0 L${d},${d} V${height - d} L0,${height} Z`} fill="url(#rimLeft)" />
        <Path d={`M${width},0 L${width - d},${d} V${height - d} L${width},${height} Z`} fill="url(#rimRight)" />
        {corners.map((k, i) => <Rect key={i} x={k.x} y={k.y} width={k.r} height={k.r} fill={`url(#rimCorner${i})`} />)}
      </Mask>
    </>
  );
}

//one wave climb for one side
function waveProgress(swell: number, delay: number, span: number) {
  'worklet';
  return Math.min(Math.max((swell - delay) / span, 0), 1);
}

//rim top edge, same on both sides
function rimEdge(swell: number, height: number) {
  'worklet';
  const eased = 1 - (1 - waveProgress(swell, 0, RIM_SPAN)) ** RIM_EASE;
  return height - (height + RIM_FEATHER) * eased;
}

const AnimatedRect = Reanimated.createAnimatedComponent(Rect);

type ArtProps = { wave: number; height: number; color: string; hotColor: string };

//edge light shaped like a swell, drawn once
function WaveArt({ wave, height, color, hotColor }: ArtProps) {
  const { depth, hot } = WAVES[wave];
  //ids are page wide on web
  const id = `${wave}`;
  return (
    <Svg width={depth} height={height}>
      <Defs>
        <LinearGradient id={`waveEdge-${id}`} x1="0%" y1="0%" x2="100%" y2="0%">
          {WAVE_EDGES[wave].map(s => <Stop key={s.offset} offset={s.offset} stopColor={s.offset < hot ? hotColor : color} stopOpacity={s.opacity} />)}
        </LinearGradient>
        <LinearGradient id={`waveProfile-${id}`} x1="0%" y1="0%" x2="0%" y2="100%">
          {/* mask luminance not a theme color */}
          {WAVE_PROFILE.map(s => <Stop key={s.offset} offset={s.offset} stopColor="white" stopOpacity={s.opacity} />)}
        </LinearGradient>
        <Mask id={`waveShape-${id}`} maskUnits="userSpaceOnUse" x={0} y={0} width={depth} height={height}>
          <Rect x={0} y={0} width={depth} height={height} fill={`url(#waveProfile-${id})`} />
        </Mask>
      </Defs>
      <Rect x={0} y={0} width={depth} height={height} fill={`url(#waveEdge-${id})`} mask={`url(#waveShape-${id})`} />
    </Svg>
  );
}

//art front faces clockwise on every side
const SIDE_ROTATION: Record<Side, number> = { left: 0, top: 90, right: 180, bottom: 270 };

type SideWaveProps = { wave: number; swell: SharedValue<number>; size: Size; color: string; hotColor: string };

//fixed glow on its side, only drift and opacity move
function SideWave({ wave, swell, size, color, hotColor }: SideWaveProps) {
  const { side, at, delay, span, glow, depth, fade, drift } = WAVES[wave];
  const { width, height } = size;
  const across = side === 'top' || side === 'bottom';
  const length = (across ? width : height) * WAVES[wave].band;

  const style = useAnimatedStyle(() => {
    const p = waveProgress(swell.value, delay, span);
    //crest sits ahead of the band center
    const along = (across ? width : height) * at + drift * p - length * (0.5 - WAVE_CREST);
    const cx = side === 'left' ? depth / 2 : side === 'right' ? width - depth / 2 : side === 'top' ? along : width - along;
    const cy = side === 'top' ? depth / 2 : side === 'bottom' ? height - depth / 2 : side === 'right' ? along : height - along;
    const opacity = glow * Math.min(p / WAVE_RISE, 1) * (1 - p) ** fade;
    return {
      opacity,
      transform: [{ translateX: cx - depth / 2 }, { translateY: cy - length / 2 }, { rotate: `${SIDE_ROTATION[side]}deg` }],
    };
  });

  return (
    <Reanimated.View style={[styles.band, { width: depth, height: length }, style]}>
      <WaveArt wave={wave} height={length} color={color} hotColor={hotColor} />
    </Reanimated.View>
  );
}

export type ScreenHaloHandle = { play: () => void };

//glow hugging the rounded screen edge
function ScreenHalo({ ref }: { ref?: Ref<ScreenHaloHandle> }) {
  const colors = useColors();
  const [corners] = useState(() => ScreenCapture.screenCorners() ?? FALLBACK_CORNERS);
  const [size, setSize] = useState<Size | null>(null);
  //overall halo opacity
  const glow = useSharedValue(0);
  //entry clock for the rim and the waves
  const swell = useSharedValue(0);

  useImperativeHandle(ref, () => ({
    play() {
      //each wave eases itself, keep time linear
      swell.set(0);
      swell.set(withDelay(HALO_DELAY_MS, withTiming(1, { duration: HALO_SWELL_MS, easing: Easing.linear })));
      //rim shows then fades with the last swell
      glow.set(0);
      glow.set(withDelay(HALO_DELAY_MS, withSequence(
        withTiming(1, { duration: HALO_IN_MS, easing: Easing.out(Easing.sin) }),
        withDelay(HALO_HOLD_MS - HALO_IN_MS, withTiming(0, { duration: HALO_FADE_MS, easing: Easing.inOut(Easing.sin) })),
      )));
    },
  }), [glow, swell]);

  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));
  const height = size?.height ?? 0;
  const revealProps = useAnimatedProps(() => ({ y: rimEdge(swell.value, height) }));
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

  //vertical progression of the rim
  const gradient = size && (
    <LinearGradient id="haloRim" x1={0} y1={0} x2={0} y2={size.height} gradientUnits="userSpaceOnUse">
      <Stop offset={0} stopColor={colors.primaryGlow} stopOpacity={TOP_LEVEL} />
      <Stop offset={RIM_HOT} stopColor={colors.primaryGlow} stopOpacity={TOP_LEVEL + (BOTTOM_LEVEL - TOP_LEVEL) * RIM_HOT} />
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
              <Defs>
                {gradient}
                <LinearGradient id="rimRevealFade" x1="0%" y1="0%" x2="0%" y2="100%">
                  {/* mask luminance not a theme color */}
                  <Stop offset={0} stopColor="white" stopOpacity={0} />
                  <Stop offset={RIM_FEATHER / (size.height + RIM_FEATHER)} stopColor="white" stopOpacity={1} />
                  <Stop offset={1} stopColor="white" stopOpacity={1} />
                </LinearGradient>
                <Mask id="rimReveal" maskUnits="userSpaceOnUse" x={0} y={0} width={size.width} height={size.height}>
                  <AnimatedRect x={0} width={size.width} height={size.height + RIM_FEATHER} fill="url(#rimRevealFade)" animatedProps={revealProps} />
                </Mask>
                <RimDepthMask size={size} corners={corners} />
              </Defs>
              {/* rim climbs from the bottom */}
              <G mask="url(#rimReveal)">
                <Rect x={0} y={0} width={size.width} height={size.height} fill="url(#haloRim)" mask="url(#rimDepth)" />
              </G>
            </Svg>
          </View>
          {WAVES.map((_, wave) => (
            <SideWave key={wave} wave={wave} swell={swell} size={size} color={colors.primary} hotColor={colors.primaryGlow} />
          ))}
        </Reanimated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  //glow stays inside the screen
  clip: { overflow: 'hidden' },
  band: { position: 'absolute', top: 0, left: 0 },
});

export default memo(ScreenHalo);
