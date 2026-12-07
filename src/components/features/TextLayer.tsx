import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import linkIcon from '../../../assets/icons/hyperlink2.svg';
import { Colors, Fonts, FontSizes, Radius, Spacing } from '../../../constants/theme';
import { useColors } from '../../hooks/useTheme';
import { useTurningGlow } from '../../hooks/useTurningGlow';
import { ScreenCode } from '../../services/overlay/screenCapture';
import AppIcon from '../ui/AppIcon';

//same pop as the selection box
const SETTLE_MS = 300;
const GLOW_MS = 500;

type Size = { w: number; h: number };
type Region = { x: number; y: number; w: number; h: number };

type Props = {
  codes: ScreenCode[];
  onVibrate?: () => void;
};

function toRect(region: Region, size: Size) {
  return {
    x1: region.x * size.w,
    y1: region.y * size.h,
    x2: (region.x + region.w) * size.w,
    y2: (region.y + region.h) * size.h,
  };
}

const frame = (rect: { x1: number; y1: number; x2: number; y2: number }) => ({
  left: rect.x1,
  top: rect.y1,
  width: rect.x2 - rect.x1,
  height: rect.y2 - rect.y1,
});

//truncate preview past 10 characters
function truncate(value: string) {
  return value.length > 20 ? `${value.slice(0, 20)}...` : value;
}

//selection box look without handles
function CodeBox() {
  const { selectionFill } = useColors();
  const turningGlow = useTurningGlow();
  const scale = useSharedValue(0.6);
  const glow = useSharedValue(0);

  useEffect(() => {
    scale.value = withTiming(1, { duration: SETTLE_MS, easing: Easing.out(Easing.cubic) });
    glow.value = withTiming(1, { duration: GLOW_MS });
  }, [scale, glow]);

  const popStyle = useAnimatedStyle(() => ({
    opacity: glow.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      style={[styles.box, { backgroundColor: selectionFill }, turningGlow, popStyle]}
      pointerEvents="none"
    />
  );
}

//qr only ocr text is native
export default function TextLayer({ codes, onVibrate }: Props) {
  const [size, setSize] = useState<Size>({ w: 1, h: 1 });

  const codeRects = useMemo(() => codes.map(code => toRect(code, size)), [codes, size]);

  //no scheme means nothing to open
  const openCode = async (value: string) => {
    onVibrate?.();
    if (/^[a-z][a-z0-9+.-]*:/i.test(value) && await Linking.canOpenURL(value)) {
      Linking.openURL(value);
      return;
    }
    Clipboard.setStringAsync(value);
  };

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      onLayout={e => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {codeRects.map((rect, i) => (
        <Pressable key={`code-${i}`} style={[styles.code, frame(rect)]} onPress={() => openCode(codes[i].value)}>
          <CodeBox />
          <View style={styles.badgeWrapper} pointerEvents="none">
            <View style={styles.badge}>
              <AppIcon source={linkIcon} size={FontSizes.md} tintColor={Colors.textPrimary} />
              <Text style={styles.label}>
                {truncate(codes[i].value)}
              </Text>
            </View>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  code: {
    position: 'absolute',
    overflow: 'visible',
  },
  box: {
    ...StyleSheet.absoluteFill,
    borderRadius: Radius.xxl,
  },
  badgeWrapper: {
    position: 'absolute',
    left: -1000,
    right: -1000,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xxl,
    paddingHorizontal: Spacing.lg2,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: Fonts.body,
    fontSize: FontSizes.bodyMd,
    color: Colors.textPrimary,
  },
});