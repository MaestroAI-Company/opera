import { useCallback, useEffect, useRef } from "react";
import {
  Animated as RNAnimated,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Radius, ThemeColors } from "../../../constants/theme";
import { useShadowShift } from "../../hooks/useShadowShift";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import AppIcon, { IconSource } from "./AppIcon";
import { LIFT_IN, LIFT_OUT } from "./holdLift";
import { pressStyle } from "./pressStyle";
import { vibrate } from "@/services/haptics";

type FloatingButtonProps = {
  icon: IconSource;
  onPress: () => void;
};

//how far the button can pull from its anchor before resistance dominates
const DRAG_RANGE = 18;
//how much of the pull the shadow echoes, so it stays visibly tethered
const SHADOW_FOLLOW_RATIO = 0.5;
//distance where magnetic pull engages
const MAGNET_RADIUS = 120;
//peak pull stays inside drawer padding
const MAGNET_STRENGTH = 0.56;
const MAGNET_SPRING = { damping: 20, stiffness: 280, mass: 0.6 };

//rubber-band curve resists further pull
const rubberBand = (d: number, dim: number) => {
  "worklet";
  if (dim <= 0) return 0;
  const sign = d < 0 ? -1 : 1;
  return sign * dim * (1 - 1 / (1 + Math.abs(d) / dim));
};

//red square with an ink shadow, placed by its parent
export default function FloatingButton({ icon, onPress }: FloatingButtonProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const containerRef = useRef<View>(null);
  const magnetizedRef = useRef(false);
  const scale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const magnetX = useSharedValue(0);
  const magnetY = useSharedValue(0);
  const isDragging = useSharedValue(false);
  const shadowShift = useShadowShift();

  const resetMagnet = useCallback(() => {
    if (!magnetizedRef.current) return;
    magnetizedRef.current = false;
    magnetX.set(withSpring(0, MAGNET_SPRING));
    magnetY.set(withSpring(0, MAGNET_SPRING));
  }, [magnetX, magnetY]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") {
        resetMagnet();
        return;
      }
      if (isDragging.get()) return;

      const node = containerRef.current as unknown as {
        getBoundingClientRect?: () => DOMRect;
        contains?: (target: Element | null) => boolean;
      } | null;
      if (!node || typeof node.getBoundingClientRect !== "function") return;

      const rect = node.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) {
        resetMagnet();
        return;
      }

      //skip when a scrim covers it
      if (typeof node.contains === "function" && !node.contains(document.elementFromPoint(cx, cy))) {
        resetMagnet();
        return;
      }

      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const distance = Math.hypot(dx, dy);

      if (distance >= MAGNET_RADIUS) {
        resetMagnet();
        return;
      }

      //quadratic falloff reaches 0 slope at radius edge
      const falloff = 1 - distance / MAGNET_RADIUS;
      const factor = MAGNET_STRENGTH * falloff * falloff;
      magnetizedRef.current = true;
      magnetX.set(withSpring(dx * factor, MAGNET_SPRING));
      magnetY.set(withSpring(dy * factor, MAGNET_SPRING));
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.documentElement?.addEventListener("mouseleave", resetMagnet);
    window.addEventListener("blur", resetMagnet);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      document.documentElement?.removeEventListener("mouseleave", resetMagnet);
      window.removeEventListener("blur", resetMagnet);
    };
  }, [isDragging, magnetX, magnetY, resetMagnet]);

  const pan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .activeOffsetY([-10, 10])
    .onStart(() => {
      isDragging.set(true);
      magnetX.set(withSpring(0, MAGNET_SPRING));
      magnetY.set(withSpring(0, MAGNET_SPRING));
    })
    .onUpdate((e) => {
      //resist the radial pull, not each axis on its own, so the reach is a circle
      const distance = Math.sqrt(e.translationX ** 2 + e.translationY ** 2);
      const pulled = rubberBand(distance, DRAG_RANGE);
      const ratio = distance > 0 ? pulled / distance : 0;
      translateX.set(e.translationX * ratio);
      translateY.set(e.translationY * ratio);
    })
    .onFinalize(() => {
      isDragging.set(false);
      translateX.set(withSpring(0));
      translateY.set(withSpring(0));
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value + magnetX.value },
      { translateY: translateY.value + magnetY.value },
      { scale: scale.value },
    ],
  }));

  //shadow echoes the pull at a reduced ratio, so it stays tethered to the button
  const shadowDragStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: (translateX.value + magnetX.value) * SHADOW_FOLLOW_RATIO },
      { translateY: (translateY.value + magnetY.value) * SHADOW_FOLLOW_RATIO },
    ],
  }));

  return (
    <View ref={containerRef} style={styles.container}>
      <RNAnimated.View
        style={[styles.shadowAnchor, { transform: shadowShift.getTranslateTransform() }]}
        pointerEvents="none">
        <Animated.View style={[styles.shadow, shadowDragStyle]} />
      </RNAnimated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={animatedStyle}>
          <Pressable
            onPressIn={() => {
              scale.set(withTiming(1.2, LIFT_IN));
            }}
            onPressOut={() => {
              scale.set(withTiming(1, LIFT_OUT));
            }}
            onPress={() => {
              resetMagnet();
              vibrate(10);
              onPress();
            }}
            style={pressStyle(styles.button, "primary")}>
            <AppIcon source={icon} style={styles.icon} tintColor={Colors.textOnPrimary} />
          </Pressable>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      width: 56,
      height: 56,
    },
    shadowAnchor: {
      position: "absolute",
      top: 4,
      left: -4,
      width: 56,
      height: 56,
    },
    shadow: {
      width: 56,
      height: 56,
      backgroundColor: Colors.shadowInk,
      borderRadius: Radius.huge,
    },
    button: {
      width: 56,
      height: 56,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: Colors.primary,
      borderWidth: 2,
      borderColor: Colors.borderOnPrimary,
      borderRadius: Radius.huge,
    },
    icon: {
      width: 24,
      height: 24,
    },
  });
