import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { vibrate } from "@/services/haptics";
import {
  FontSizes,
  Fonts,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import type { InAppNotificationItem } from "../../services/notifications/InAppNotifications";
import AppIcon from "./AppIcon";
import { pressStyle } from "./pressStyle";

type InAppNotificationProps = {
  notification: InAppNotificationItem;
  fromBottom: boolean;
  onDismiss: (id: number) => void;
};

const DEFAULT_DURATION_MS = 5000;
const ENTER_OFFSET = 28;
const BREAK_DISTANCE = 95;
const REATTACH_DISTANCE = 45;
const RESIST_DIM = 56;
const SWIPE_VELOCITY = 700;
const FLING_DISTANCE = 420;
const ENTER_SPRING = { damping: 24, stiffness: 280, mass: 0.7 };
const SNAP_SPRING = { damping: 20, stiffness: 360, mass: 0.45 };

//resist pull further from center
const rubberBand = (d: number, dim: number) => {
  "worklet";
  if (dim <= 0) return 0;
  const sign = d < 0 ? -1 : 1;
  return sign * dim * (1 - 1 / (1 + Math.abs(d) / dim));
};

export default function InAppNotification({
  notification,
  fromBottom,
  onDismiss,
}: InAppNotificationProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);

  const duration = notification.durationMs ?? DEFAULT_DURATION_MS;
  const [paused, setPaused] = useState(false);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const actedRef = useRef(false);
  const dismissedRef = useRef(false);
  const remainingRef = useRef(duration);

  const translateY = useSharedValue(fromBottom ? ENTER_OFFSET : -ENTER_OFFSET);
  const translateX = useSharedValue(0);
  const detached = useSharedValue(false);
  const progress = useSharedValue(0);

  const finishDismiss = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    if (!actedRef.current) notification.onDismiss?.();
    onDismiss(notification.id);
  }, [notification, onDismiss]);

  const dismissVertical = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    translateY.set(
      withTiming(fromBottom ? ENTER_OFFSET : -ENTER_OFFSET, {
        duration: 200,
        easing: Easing.in(Easing.cubic),
      }),
    );
    progress.set(
      withTiming(0, { duration: 180 }, (finished) => {
        if (finished) runOnJS(finishDismiss)();
      }),
    );
  }, [finishDismiss, fromBottom, progress, translateY]);

  useEffect(() => {
    translateY.set(withSpring(0, ENTER_SPRING));
    progress.set(
      withTiming(1, { duration: 200, easing: Easing.out(Easing.cubic) }),
    );
  }, [progress, translateY]);

  useEffect(() => {
    if (paused || closing) return;
    const startedAt = Date.now();
    const timer = setTimeout(() => {
      dismissVertical();
    }, Math.max(0, remainingRef.current));
    return () => {
      clearTimeout(timer);
      remainingRef.current = Math.max(
        0,
        remainingRef.current - (Date.now() - startedAt),
      );
    };
  }, [closing, dismissVertical, paused]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!closing)
        .activeOffsetX([-8, 8])
        .onStart(() => {
          detached.set(false);
          runOnJS(setPaused)(true);
        })
        .onUpdate((e) => {
          const dist = Math.abs(e.translationX);
          if (!detached.get() && dist >= BREAK_DISTANCE) {
            detached.set(true);
            runOnJS(vibrate)(10);
            //snap toward finger on detach
            translateX.set(withSpring(e.translationX, SNAP_SPRING));
          } else if (detached.get() && dist < REATTACH_DISTANCE) {
            detached.set(false);
            runOnJS(vibrate)(10);
            translateX.set(
              withSpring(rubberBand(e.translationX, RESIST_DIM), SNAP_SPRING),
            );
          } else if (detached.get()) {
            translateX.set(e.translationX);
          } else {
            translateX.set(rubberBand(e.translationX, RESIST_DIM));
          }
        })
        .onEnd((e) => {
          const shouldDismiss =
            detached.get() || Math.abs(e.velocityX) > SWIPE_VELOCITY;
          if (shouldDismiss) {
            const dir = (e.translationX || e.velocityX) >= 0 ? 1 : -1;
            runOnJS(setClosing)(true);
            translateX.set(
              withTiming(
                dir * FLING_DISTANCE,
                { duration: 200, easing: Easing.out(Easing.cubic) },
                (finished) => {
                  if (finished) runOnJS(finishDismiss)();
                },
              ),
            );
            progress.set(withTiming(0, { duration: 180 }));
          } else {
            detached.set(false);
            translateX.set(withSpring(0, ENTER_SPRING));
            runOnJS(setPaused)(false);
          }
        }),
    [closing, detached, finishDismiss, progress, translateX],
  );

  const animatedStyle = useAnimatedStyle(() => {
    const x = translateX.get();
    const swipeOpacity = interpolate(
      Math.abs(x),
      [0, BREAK_DISTANCE * 0.4, FLING_DISTANCE * 0.65],
      [1, 1, 0.2],
      Extrapolation.CLAMP,
    );
    return {
      opacity: progress.get() * swipeOpacity,
      transform: [{ translateX: x }, { translateY: translateY.get() }],
    };
  });

  const hasDescription = !!notification.description;
  const hasAction = !!notification.onPress;

  const handlePress = () => {
    if (!notification.onPress || closingRef.current) return;
    actedRef.current = true;
    vibrate(10);
    notification.onPress();
    dismissVertical();
  };

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.wrapper, animatedStyle]}>
        <View style={styles.shadow} pointerEvents="none" />
        <Pressable
          style={pressStyle(styles.pill, hasAction ? "surface" : undefined)}
          onPress={handlePress}
          disabled={!hasAction}
          accessibilityRole={hasAction ? "button" : "alert"}
        >
          <AppIcon
            source={notification.icon}
            style={styles.leftIcon}
            tintColor={Colors.textPrimary}
          />
          <View style={styles.textBlock}>
            <Text
              style={[styles.title, !hasDescription && styles.titleCentered]}
              numberOfLines={1}
            >
              {notification.title}
            </Text>
            {hasDescription && (
              <Text style={styles.description} numberOfLines={2}>
                {notification.description}
              </Text>
            )}
          </View>
          {notification.actionIcon ? (
            <AppIcon
              source={notification.actionIcon}
              style={styles.rightIcon}
              tintColor={Colors.textMuted}
            />
          ) : (
            //balance left icon for centered title
            !hasDescription && <View style={styles.rightSpacer} />
          )}
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      position: "relative",
    },
    shadow: {
      position: "absolute",
      top: Spacing.xs,
      left: -Spacing.xs,
      right: Spacing.xs,
      bottom: -Spacing.xs,
      backgroundColor: Colors.shadowInk,
      borderRadius: Radius.window,
    },
    pill: {
      minHeight: 56,
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: Colors.surface,
      borderRadius: Radius.window,
      paddingHorizontal: Spacing.xl2,
      paddingVertical: Spacing.lg2,
      gap: Spacing.xxl,
      overflow: "hidden",
    },
    leftIcon: {
      width: 20,
      height: 20,
    },
    textBlock: {
      flex: 1,
      justifyContent: "center",
    },
    title: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.md,
      color: Colors.textPrimary,
      textAlign: "left",
    },
    titleCentered: {
      textAlign: "center",
    },
    description: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.bodyMd,
      color: Colors.textMuted,
      marginTop: Spacing.xs2,
      textAlign: "left",
    },
    rightIcon: {
      width: 16,
      height: 16,
    },
    rightSpacer: {
      width: 20,
    },
  });
