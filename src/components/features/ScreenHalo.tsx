import { memo, useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Reanimated, { SharedValue, useAnimatedProps, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, G, LinearGradient, Mask, Path, Stop } from 'react-native-svg';
import { useColors } from '../../hooks/useTheme';
import { ScreenCapture, ScreenCorners } from '../../services/overlay/screenCapture';

//rim depth from the screen edge
const HALO_SIZE = 44;
//rings drawn to fake a soft falloff
const RINGS = 14;
const RING_STEP = HALO_SIZE / RINGS;
//bottom rim alpha at 100 percent
const HALO_STRENGTH = 0.65;
//rim level before the wave passes
const REST_LEVEL = 0.8;
//rim level behind the rising wave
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

//wave front shape
const WAVE_AMPLITUDE = 30;
//two wavelengths as a share of the width
const WAVE_LENGTH = 0.9;
const WAVE_RIPPLE = 0.37;
//crests drift sideways while rising
const WAVE_TURNS = 1.2;
//per strip phase lag bends the front
const STRIP_LAG = 0.35;
const WAVE_POINTS = 24;
//soft band under the front
const FEATHER = 320;
const FEATHER_STRIPS = 8;
//software redraw per frame so render small
const HALO_RES = 3;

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
//half the boost lands the edge on 100 percent
export const SETTLED_BOOST = (1 - REST_LEVEL) / (BOOST_LEVEL - REST_LEVEL);

//front eases in then stays on below it
const STRIPS = Array.from({ length: FEATHER_STRIPS + 1 }, (_, i) => {
  const t = Math.min((i + 0.5) / FEATHER_STRIPS, 1);
  return { index: i, opacity: t * t * (3 - 2 * t) };
});

const AnimatedPath = Reanimated.createAnimatedComponent(Path);

type Size = { width: number; height: number };

//inset rounded rect concentric with screen corners
function ringPath({ width, height }: Size, depth: number, c: ScreenCorners): string {
  const r = (v: number) => Math.max(v - depth, 0);
  const tl = r(c.topLeft), tr = r(c.topRight), br = r(c.bottomRight), bl = r(c.bottomLeft);
  const x0 = depth, y0 = depth, x1 = width - depth, y1 = height - depth;
  return `M${x0 + tl},${y0} H${x1 - tr} A${tr},${tr} 0 0 1 ${x1},${y0 + tr} V${y1 - br} A${br},${br} 0 0 1 ${x1 - br},${y1} H${x0 + bl} A${bl},${bl} 0 0 1 ${x0},${y1 - bl} V${y0 + tl} A${tl},${tl} 0 0 1 ${x0 + tl},${y0} Z`;
}

type StripProps = { index: number; opacity: number; rise: SharedValue<number>; size: Size };

//wavy slice under the front and the last runs off the bottom
function FrontStrip({ index, opacity, rise, size }: StripProps) {
  const animatedProps = useAnimatedProps(() => {
    const { width, height } = size;
    const start = height + WAVE_AMPLITUDE;
    const end = -(WAVE_AMPLITUDE + FEATHER);
    const step = FEATHER / FEATHER_STRIPS;
    const base = start + (end - start) * rise.value;
    const phase = rise.value * Math.PI * 2 * WAVE_TURNS;
    //crossed sines calmer toward the tail
    const edge = (j: number, x: number) => {
      const lag = phase + j * STRIP_LAG;
      const swell = Math.sin((x / (width * WAVE_LENGTH)) * Math.PI * 2 + lag);
      const ripple = Math.sin((x / (width * WAVE_RIPPLE)) * Math.PI * 2 - lag * 1.6 + 1.3);
      return base + j * step + WAVE_AMPLITUDE * (1 - (0.4 * j) / FEATHER_STRIPS) * (0.7 * swell + 0.3 * ripple);
    };
    let d = '';
    for (let i = 0; i <= WAVE_POINTS; i++) {
      const x = (width * i) / WAVE_POINTS;
      d += `${i === 0 ? 'M' : ' L'}${x},${edge(index, x)}`;
    }
    if (index >= FEATHER_STRIPS) {
      const floor = Math.max(height, base + FEATHER) + WAVE_AMPLITUDE * 2;
      d += ` L${width},${floor} L0,${floor}`;
    } else {
      for (let i = WAVE_POINTS; i >= 0; i--) {
        const x = (width * i) / WAVE_POINTS;
        d += ` L${x},${edge(index + 1, x)}`;
      }
    }
    return { d: `${d} Z` };
  });
  //mask luminance not a theme color
  return <AnimatedPath animatedProps={animatedProps} fill="white" fillOpacity={opacity} />;
}

type Props = {
  //wave position from below to past the top
  rise: SharedValue<number>;
  //boost share kept behind the wave
  boost: SharedValue<number>;
  //overall rim opacity
  glow: SharedValue<number>;
};

//glow hugging the rounded screen edge
function ScreenHalo({ rise, boost, glow }: Props) {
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

  //vertical progression shared by both layers
  const gradient = size && (
    <LinearGradient id="haloRim" x1={0} y1={0} x2={0} y2={size.height} gradientUnits="userSpaceOnUse">
      <Stop offset={0} stopColor={colors.primary} stopOpacity={TOP_LEVEL} />
      <Stop offset={1} stopColor={colors.primary} stopOpacity={BOTTOM_LEVEL} />
    </LinearGradient>
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={onLayout}>
      {size && (
        <Reanimated.View style={[StyleSheet.absoluteFill, glowStyle]}>
          {/* static rim drawn once */}
          <View style={lowRes}>
            <Svg width={size.width / HALO_RES} height={size.height / HALO_RES} viewBox={`0 0 ${size.width} ${size.height}`}>
              <Defs>{gradient}</Defs>
              {restPaths.map((d, i) => (
                <Path key={i} d={d} fill="none" stroke="url(#haloRim)" strokeWidth={RING_STEP} strokeOpacity={REST_OPACITY[i]} />
              ))}
            </Svg>
          </View>
          {/* boost revealed by the rising front */}
          <Reanimated.View style={[lowRes, boostStyle]}>
            <Svg width={size.width / HALO_RES} height={size.height / HALO_RES} viewBox={`0 0 ${size.width} ${size.height}`}>
              <Defs>
                {gradient}
                <Mask id="haloFront" maskUnits="userSpaceOnUse" x={0} y={0} width={size.width} height={size.height}>
                  {STRIPS.map(strip => (
                    <FrontStrip key={strip.index} index={strip.index} opacity={strip.opacity} rise={rise} size={size} />
                  ))}
                </Mask>
              </Defs>
              <G mask="url(#haloFront)">
                {boostPaths.map((d, i) => (
                  <Path key={i} d={d} fill="none" stroke="url(#haloRim)" strokeWidth={BOOST_RING_STEP} strokeOpacity={BOOST_OPACITY[i]} />
                ))}
              </G>
            </Svg>
          </Reanimated.View>
        </Reanimated.View>
      )}
    </View>
  );
}

export default memo(ScreenHalo);
