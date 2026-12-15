import { memo, useEffect, useMemo, useState } from "react";
import {
  DimensionValue,
  LayoutChangeEvent,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { Radius } from "../../../constants/theme";
import { useColors } from "../../hooks/useTheme";

export type SkeletonProps = {
  width?: DimensionValue;
  height?: DimensionValue;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
};

type PixelCell = {
  left: number;
  top: number;
};

const PIXEL_SIZE = 10;
const BUCKET_COUNT = 24;
const SWEEP_MS = 1600;
const FRONT_WIDTH = 0.14;
const TRAIL_WIDTH = 0.72;

const WaveBucket = memo(function WaveBucket({
  bucketPos,
  progress,
  cells,
  color,
}: {
  bucketPos: number;
  progress: SharedValue<number>;
  cells: PixelCell[];
  color: string;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    const waveX =
      -FRONT_WIDTH + progress.value * (1 + FRONT_WIDTH + TRAIL_WIDTH);
    const delta = waveX - bucketPos;
    let intensity = 0;
    if (delta < 0 && -delta < FRONT_WIDTH) {
      const t = 1 + delta / FRONT_WIDTH;
      intensity = t * t;
    } else if (delta >= 0 && delta < TRAIL_WIDTH) {
      //gradual quadratic decay behind the crest
      const t = 1 - delta / TRAIL_WIDTH;
      intensity = t * t;
    }
    return { opacity: intensity };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, animatedStyle]}
    >
      {cells.map((cell, i) => (
        <View
          key={i}
          style={[
            styles.pixel,
            { left: cell.left, top: cell.top, backgroundColor: color },
          ]}
        />
      ))}
    </Animated.View>
  );
});

export default memo(function Skeleton({
  width = "100%",
  height = 16,
  borderRadius = Radius.md,
  style,
}: SkeletonProps) {
  const Colors = useColors();
  const [size, setSize] = useState({ width: 0, height: 0 });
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
    if (w > 0 && h > 0 && (w !== size.width || h !== size.height)) {
      setSize({ width: w, height: h });
    }
  };

  //group fixed pixels into 45deg diagonals
  const buckets = useMemo(() => {
    if (!measured) return [];
    const cols = Math.max(1, Math.ceil(size.width / PIXEL_SIZE));
    const rows = Math.max(1, Math.ceil(size.height / PIXEL_SIZE));
    const totalDiags = Math.max(1, cols + rows - 1);
    const grouped: PixelCell[][] = Array.from(
      { length: BUCKET_COUNT },
      () => [],
    );

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const diag = col - row + rows - 1;
        const bucket = Math.min(
          BUCKET_COUNT - 1,
          Math.floor((diag / totalDiags) * BUCKET_COUNT),
        );
        grouped[bucket].push({
          left: col * PIXEL_SIZE,
          top: row * PIXEL_SIZE,
        });
      }
    }
    return grouped;
  }, [measured, size.width, size.height]);

  return (
    <View
      onLayout={handleLayout}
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
      {buckets.map(
        (cells, b) =>
          cells.length > 0 && (
            <WaveBucket
              key={b}
              bucketPos={b / (BUCKET_COUNT - 1)}
              progress={progress}
              cells={cells}
              color={Colors.skeletonWave}
            />
          ),
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  base: {
    overflow: "hidden",
  },
  pixel: {
    position: "absolute",
    width: PIXEL_SIZE,
    height: PIXEL_SIZE,
  },
});
