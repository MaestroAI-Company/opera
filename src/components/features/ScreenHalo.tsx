import { memo, Ref, useImperativeHandle, useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Reanimated, { Easing, SharedValue, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Defs, G, LinearGradient, Mask, Path, Rect, Stop } from 'react-native-svg';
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

//rim depth from the screen edge
const HALO_SIZE = 44;
//rings drawn to fake a soft falloff
const RINGS = 14;
//bottom rim alpha at 100 percent
const HALO_STRENGTH = 0.65;
//rim level before the boost
const REST_LEVEL = 0.8;
//peak level, waves never pass it
const BOOST_LEVEL = 1.2;
//boosted glow reaches deeper than the rim
const BOOST_SIZE = 68;
const RIM_RING_STEP = BOOST_SIZE / RINGS;
//rim strength at top and bottom
const TOP_LEVEL = 0.15;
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
//soft top edge of the rising rim
const RIM_FEATHER = 160;
//rim climb, its own pace not the waves
const RIM_SPAN = 0.25;
const RIM_EASE = 2.2;

type Side = 'top' | 'right' | 'bottom' | 'left';

//already spread around the screen, each with its own level
//at is where the crest sits on its side, read clockwise
const WAVES: { side: Side; at: number; delay: number; span: number; glow: number; band: number; depth: number; fade: number }[] = [
  //bottom left corner, almost right away
  { side: 'left', at: 0.05, delay: 0.03, span: 0.81, glow: 1, band: 0.85, depth: 220, fade: 0.6 },
  //right side center, a bit later
  { side: 'right', at: 0.5, delay: 0.12, span: 0.74, glow: 0.6, band: 0.6, depth: 185, fade: 1 },
  //top left, last
  { side: 'top', at: 0.05, delay: 0.21, span: 0.64, glow: 0.35, band: 0.9, depth: 125, fade: 1.3 },
];
//slight clockwise drift over a wave life
const WAVE_DRIFT = 82;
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
const RIM_OPACITY = Array.from({ length: RINGS }, (_, i) => settledAlpha((i + 0.5) * RIM_RING_STEP));
//wave lifts the settled rim to the peak level
const waveEdge = (reach: number) => [0, 0.1, 0.25, 0.45, 0.7, 1].map(t => {
  const depth = t * reach;
  return { offset: t, opacity: Math.max(lift(settledAlpha(depth), BOOST_LEVEL * HALO_STRENGTH * falloff(depth, reach)), 0) };
});
const WAVE_EDGES = WAVES.map(w => waveEdge(w.depth));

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

//rim top edge, same on both sides
function rimEdge(swell: number, height: number) {
  'worklet';
  const eased = 1 - (1 - waveProgress(swell, 0, RIM_SPAN)) ** RIM_EASE;
  return height - (height + RIM_FEATHER) * eased;
}

const AnimatedRect = Reanimated.createAnimatedComponent(Rect);

type ArtProps = { wave: number; height: number; color: string };

//edge light shaped like a swell, drawn once
function WaveArt({ wave, height, color }: ArtProps) {
  const { depth } = WAVES[wave];
  //ids are page wide on web
  const id = `${wave}`;
  return (
    <Svg width={depth} height={height}>
      <Defs>
        <LinearGradient id={`waveEdge-${id}`} x1="0%" y1="0%" x2="100%" y2="0%">
          {WAVE_EDGES[wave].map(s => <Stop key={s.offset} offset={s.offset} stopColor={color} stopOpacity={s.opacity} />)}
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

type SideWaveProps = { wave: number; swell: SharedValue<number>; size: Size; color: string };

//fixed glow on its side, only drift and opacity move
function SideWave({ wave, swell, size, color }: SideWaveProps) {
  const { side, at, delay, span, glow, depth, fade } = WAVES[wave];
  const { width, height } = size;
  const across = side === 'top' || side === 'bottom';
  const length = (across ? width : height) * WAVES[wave].band;

  const style = useAnimatedStyle(() => {
    const p = waveProgress(swell.value, delay, span);
    //crest sits ahead of the band center
    const along = (across ? width : height) * at + WAVE_DRIFT * p - length * (0.5 - WAVE_CREST);
    const cx = side === 'left' ? depth / 2 : side === 'right' ? width - depth / 2 : side === 'top' ? along : width - along;
    const cy = side === 'top' ? depth / 2 : side === 'bottom' ? height - depth / 2 : side === 'right' ? along : height - along;
    const opacity = glow * Math.min(p / 0.2, 1) * (1 - p) ** fade;
    return {
      opacity,
      transform: [{ translateX: cx - depth / 2 }, { translateY: cy - length / 2 }, { rotate: `${SIDE_ROTATION[side]}deg` }],
    };
  });

  return (
    <Reanimated.View style={[styles.band, { width: depth, height: length }, style]}>
      <WaveArt wave={wave} height={length} color={color} />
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

  const rimPaths = useMemo(
    () => (size ? Array.from({ length: RINGS }, (_, i) => ringPath(size, (i + 0.5) * RIM_RING_STEP, corners)) : []),
    [size, corners]
  );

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
              </Defs>
              {/* rim climbs from the bottom */}
              <G mask="url(#rimReveal)">
                {rimPaths.map((d, i) => (
                  <Path key={i} d={d} fill="none" stroke="url(#haloRim)" strokeWidth={RIM_RING_STEP} strokeOpacity={RIM_OPACITY[i]} />
                ))}
              </G>
            </Svg>
          </View>
          {WAVES.map((_, wave) => (
            <SideWave key={wave} wave={wave} swell={swell} size={size} color={colors.primary} />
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
