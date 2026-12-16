import { memo, useEffect, useMemo, useState } from "react";
import {
  DimensionValue,
  LayoutChangeEvent,
  PixelRatio,
  Platform,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  SharedValue,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { Radius, Spacing } from "../../../constants/theme";
import { useColors } from "../../hooks/useTheme";

export type SkeletonProps = {
  width?: DimensionValue;
  height?: DimensionValue;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
};

const AnimatedPath = Animated.createAnimatedComponent(Path);

const PIXEL_SIZE = 10;
const BUCKET_COUNT = 24;
const SWEEP_MS = 1600;
const HALF_WIDTH = 0.72;
const SWEEP_RANGE = 1 + 2 * HALF_WIDTH;

const WaveBucket = memo(function WaveBucket({
  bucketPos,
  progress,
  d,
  color,
}: {
  bucketPos: number;
  progress: SharedValue<number>;
  d: string;
  color: string;
}) {
  const animatedProps = useAnimatedProps(() => {
    const waveX = -HALF_WIDTH + progress.value * SWEEP_RANGE;
    const dist = Math.abs(waveX - bucketPos);
    if (dist >= HALF_WIDTH) return { fillOpacity: 0 };
    const t = 1 - dist / HALF_WIDTH;
    return { fillOpacity: t * t };
  });

  return <AnimatedPath d={d} fill={color} animatedProps={animatedProps} />;
});

//pixelated diagonal wave overlay
export const PixelWave = memo(function PixelWave({
  color,
  size: externalSize,
}: {
  color: string;
  size?: { width: number; height: number };
}) {
  const [measuredSize, setMeasuredSize] = useState({ width: 0, height: 0 });
  const size = externalSize ?? measuredSize;
  const progress = useSharedValue(0);
  const measured = size.width > 0 && size.height > 0;

  useEffect(() => {
    if (!measured) return;
    progress.value = 0;
    progress.value = withRepeat(
      withTiming(1, { duration: SWEEP_MS, easing: Easing.linear }),
      -1,
      false,
    );
    return () => cancelAnimation(progress);
  }, [measured, progress]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (
      w > 0 &&
      h > 0 &&
      (w !== measuredSize.width || h !== measuredSize.height)
    ) {
      setMeasuredSize({ width: w, height: h });
    }
  };

  //group cells into 45deg diagonal paths
  const buckets = useMemo(() => {
    if (!measured) return [];
    const cols = Math.max(1, Math.ceil(size.width / PIXEL_SIZE));
    const rows = Math.max(1, Math.ceil(size.height / PIXEL_SIZE));
    const totalDiags = Math.max(1, cols + rows - 1);
    const grouped: string[][] = Array.from({ length: BUCKET_COUNT }, () => []);
    const xs = Array.from({ length: cols + 1 }, (_, c) =>
      PixelRatio.roundToNearestPixel(c * PIXEL_SIZE),
    );
    const ys = Array.from({ length: rows + 1 }, (_, r) =>
      PixelRatio.roundToNearestPixel(r * PIXEL_SIZE),
    );

    for (let row = 0; row < rows; row++) {
      const top = ys[row];
      const h = ys[row + 1] - top;
      for (let col = 0; col < cols; col++) {
        const left = xs[col];
        const w = xs[col + 1] - left;
        const diag = col - row + rows - 1;
        const bucket = Math.min(
          BUCKET_COUNT - 1,
          Math.floor((diag / totalDiags) * BUCKET_COUNT),
        );
        grouped[bucket].push(`M${left} ${top}h${w}v${h}h${-w}Z`);
      }
    }
    return grouped.map((parts) => parts.join(""));
  }, [measured, size.width, size.height]);

  return (
    <View
      onLayout={externalSize ? undefined : handleLayout}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    >
      {measured && (
        <Svg
          width={size.width}
          height={size.height}
          style={[
            StyleSheet.absoluteFill,
            //disable svg edge antialiasing on web
            Platform.OS === "web" &&
              ({ shapeRendering: "crispEdges" } as ViewStyle),
          ]}
          pointerEvents="none"
        >
          {buckets.map(
            (d, b) =>
              d.length > 0 && (
                <WaveBucket
                  key={b}
                  bucketPos={b / (BUCKET_COUNT - 1)}
                  progress={progress}
                  d={d}
                  color={color}
                />
              ),
          )}
        </Svg>
      )}
    </View>
  );
});

//left to right progress fill
export const ProgressFill = memo(function ProgressFill({
  progress,
  color,
  animated = true,
}: {
  progress: number;
  color?: string;
  animated?: boolean;
}) {
  const Colors = useColors();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const clamped = Math.max(0, Math.min(1, progress));

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w > 0 && h > 0 && (w !== size.width || h !== size.height)) {
      setSize({ width: w, height: h });
    }
  };

  return (
    <View
      onLayout={animated ? handleLayout : undefined}
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    >
      {clamped > 0 && (
        <View
          style={[
            styles.fill,
            {
              width: `${clamped * 100}%`,
              backgroundColor: color ?? Colors.primary,
            },
          ]}
        >
          {animated && size.width > 0 && (
            <View style={[styles.waveWrap, { width: size.width }]}>
              <PixelWave color={Colors.whiteDim} size={size} />
            </View>
          )}
        </View>
      )}
    </View>
  );
});

const Skeleton = memo(function Skeleton({
  width = "100%",
  height = 16,
  borderRadius = Radius.md,
  style,
}: SkeletonProps) {
  const Colors = useColors();

  return (
    <View
      style={[
        styles.base,
        {
          width,
          height,
          borderRadius,
          backgroundColor: Colors.skeletonBase,
        },
        style,
      ]}
    >
      <PixelWave color={Colors.skeletonWave} />
    </View>
  );
});

export default Skeleton;

export const DescriptionSkeleton = memo(function DescriptionSkeleton() {
  return (
    <View style={styles.description}>
      <Skeleton height={14} borderRadius={Radius.sm} />
      <Skeleton width="90%" height={14} borderRadius={Radius.sm} />
      <Skeleton width="65%" height={14} borderRadius={Radius.sm} />
    </View>
  );
});

const styles = StyleSheet.create({
  base: {
    overflow: "hidden",
  },
  description: {
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    overflow: "hidden",
  },
  //keep wave full width during progress
  waveWrap: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
  },
});
