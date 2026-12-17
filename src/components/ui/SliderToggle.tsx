import { useEffect, useMemo, useRef, useState } from "react";
import { LayoutChangeEvent, PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, interpolate, interpolateColor, type SharedValue, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { FontSizes, Fonts, Radius, ThemeColors } from "../../../constants/theme";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import AppIcon, { IconSource } from "./AppIcon";
import { LIFT_IN, LIFT_OUT, LiftPortal, useHoldLift } from "./holdLift";
import { pressStyle } from "./pressStyle";
import { lockTextSelection } from "./lockTextSelection";
import { vibrate } from "@/services/haptics";
import autoIcon from "../../../assets/icons/auto2.svg";
import lightIcon from "../../../assets/icons/light2.svg";
import darkIcon from "../../../assets/icons/dark2.svg";

export type SliderToggleOption = {
  id: string;
  label: string;
  icon?: IconSource;
};

type SliderToggleProps = {
  selectedValue: string;
  onSelect: (value: string) => void;
  options?: SliderToggleOption[];
  //corner radius of the selection pill, to match a rounder host
  radius?: number;
  //draw each option icon instead of its label
  iconOnly?: boolean;
  //draw the label next to the icon, with iconOnly
  withLabel?: boolean;
  //purple pill instead of red, for incognito
  incognito?: boolean;
};

const THEME_ICONS = { system: autoIcon, light: lightIcon, dark: darkIcon };

const GAP = 4;
const LONG_PRESS_DELAY = 180;
const DRAG_ARM_THRESHOLD = 3;
const BREAK_RATIO = 0.85;

// rubber-band curve: approaches but never exceeds `dim`, resisting harder the further it's pulled
const rubberBand = (d: number, dim: number) => {
  if (dim <= 0) return 0;
  const sign = d < 0 ? -1 : 1;
  return sign * dim * (1 - 1 / (1 + Math.abs(d) / dim));
};

//slider toggle component
export default function SliderToggle({
  selectedValue,
  onSelect,
  options: optionsProp,
  radius,
  iconOnly = false,
  withLabel = false,
  incognito = false,
}: SliderToggleProps) {
  const Colors = useColors();
  const pillColor = incognito ? Colors.incognito : Colors.primary;
  const pillColorBright = incognito ? Colors.incognitoBright : Colors.primaryBright;
  const styles = useThemedStyles(makeStyles);
  const t = useT();

  //default set is the theme labels
  const options = useMemo(
    () =>
      optionsProp ??
      (["system", "light", "dark"] as const).map((id) => ({
        id,
        label: t(`theme.${id}`),
        icon: THEME_ICONS[id],
      })),
    [optionsProp, t]
  );

  const optionsRef = useRef(options);
  optionsRef.current = options;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const selectedValueRef = useRef(selectedValue);
  selectedValueRef.current = selectedValue;

  const selectedIndex = Math.max(0, options.findIndex((o) => o.id === selectedValue));
  const selectedIndexRef = useRef(selectedIndex);
  selectedIndexRef.current = selectedIndex;

  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [buttonWidth, setButtonWidth] = useState(0);
  const { anchorRef, lifted, lift, drop, portal } = useHoldLift();

  const pillX = useSharedValue(0);
  const scale = useSharedValue(1);
  const pillLit = useSharedValue(0);
  const labelPulse = useSharedValue(0);

  const buttonWidthRef = useRef(0);
  const armedRef = useRef(false);
  const startXRef = useRef(0);
  const previewIndexRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const armPill = () => {
    armedRef.current = true;
    lift(() => {
      scale.value = withTiming(1.35, LIFT_IN);
      pillLit.value = withTiming(1, { duration: 120 });
    });
  };

  useEffect(() => clearLongPressTimer, []);

  //park pill on selected slot
  useEffect(() => {
    if (previewIndex === null && buttonWidth > 0) {
      pillX.value = withTiming(selectedIndex * (buttonWidth + GAP), { duration: 180 });
    }
  }, [selectedIndex, buttonWidth, pillX, previewIndex]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    const count = optionsRef.current.length;
    const bw = count > 0 ? (width - GAP * (count - 1)) / count : 0;
    buttonWidthRef.current = bw;
    setButtonWidth(bw);
    pillX.value = selectedIndexRef.current * (bw + GAP);
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        lockTextSelection(true);
        armedRef.current = false;
        startXRef.current = pillX.value;
        previewIndexRef.current = selectedIndexRef.current;
        clearLongPressTimer();
        longPressTimerRef.current = setTimeout(armPill, LONG_PRESS_DELAY);
      },
      onPanResponderMove: (_e, gestureState) => {
        if (!armedRef.current) {
          //arm on drag, skip long press
          if (Math.abs(gestureState.dx) < DRAG_ARM_THRESHOLD) return;
          clearLongPressTimer();
          armPill();
        }
        const bw = buttonWidthRef.current;
        const slot = bw + GAP;
        const currentOptions = optionsRef.current;
        const maxIndex = currentOptions.length - 1;
        const rawX = startXRef.current + gestureState.dx;

        let anchor = previewIndexRef.current ?? selectedIndexRef.current;
        let d = rawX - anchor * slot;
        while (Math.abs(d) >= slot * BREAK_RATIO) {
          const next = Math.min(maxIndex, Math.max(0, anchor + (d > 0 ? 1 : -1)));
          if (next === anchor) break;
          anchor = next;
          d = rawX - anchor * slot;
        }
        if (anchor !== previewIndexRef.current) {
          previewIndexRef.current = anchor;
          setPreviewIndex(anchor);
          vibrate(10);
        }
        pillX.value = anchor * slot + rubberBand(d, slot);
      },
      onPanResponderRelease: () => {
        lockTextSelection(false);
        clearLongPressTimer();
        if (armedRef.current) {
          const bw = buttonWidthRef.current;
          const currentOptions = optionsRef.current;
          const idx = previewIndexRef.current ?? selectedIndexRef.current;
          scale.value = withTiming(1, LIFT_OUT);
          pillLit.value = withTiming(0, { duration: 150 });
          pillX.value = withTiming(idx * (bw + GAP), { duration: 150 });
          drop();
          const newValue = currentOptions[idx]?.id;
          armedRef.current = false;
          previewIndexRef.current = null;
          setPreviewIndex(null);
          if (newValue && newValue !== selectedValueRef.current) onSelectRef.current(newValue);
        }
      },
      onPanResponderTerminate: () => {
        lockTextSelection(false);
        clearLongPressTimer();
        if (armedRef.current) {
          const bw = buttonWidthRef.current;
          scale.value = withTiming(1, LIFT_OUT);
          pillLit.value = withTiming(0, { duration: 150 });
          pillX.value = withTiming(selectedIndexRef.current * (bw + GAP), { duration: 150 });
          drop();
        }
        armedRef.current = false;
        previewIndexRef.current = null;
        setPreviewIndex(null);
      },
    })
  ).current;

  const pillAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }, { scale: scale.value }],
    backgroundColor: interpolateColor(pillLit.value, [0, 1], [pillColor, pillColorBright]),
  }));

  const labelPulseStyle = useAnimatedStyle(() => ({
    opacity: interpolate(labelPulse.value, [0, 1], [1, 0.6]),
    transform: [{ scale: interpolate(labelPulse.value, [0, 1], [1, 1.2]) }],
  }));

  const activeIndex = previewIndex ?? selectedIndex;
  const activeOption = options[activeIndex] ?? options[0];
  const iconSource = iconOnly ? undefined : activeOption?.icon;

  //pulse the pill label when it switches option
  const shownIndexRef = useRef(activeIndex);
  useEffect(() => {
    if (shownIndexRef.current === activeIndex) return;
    shownIndexRef.current = activeIndex;
    labelPulse.set(withSequence(
      withTiming(1, { duration: 120, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: 160, easing: Easing.in(Easing.quad) }),
    ));
  }, [activeIndex, labelPulse]);

  const pillContent = activeOption ? (
    iconOnly && activeOption.icon ? (
      <Animated.View style={[styles.iconLabel, labelPulseStyle]}>
        <AppIcon source={activeOption.icon} style={styles.optionIcon} resizeMode="contain" tintColor={Colors.textOnPrimary} />
        {withLabel && <Text style={styles.pillText}>{activeOption.label}</Text>}
      </Animated.View>
    ) : (
      <Animated.Text style={[styles.pillText, labelPulseStyle]}>{activeOption.label}</Animated.Text>
    )
  ) : null;

  return (
    <View style={[styles.container, !iconSource && styles.containerNoIcon]}>
      {iconSource && <AppIcon source={iconSource} style={styles.icon} />}
      <View ref={anchorRef} collapsable={false} style={styles.optionsContainer} onLayout={handleLayout}>
        {options.map((option) => (
          <Pressable
            key={option.id}
            onPress={() => {
              if (option.id !== selectedValue) vibrate(10);
              onSelect(option.id);
            }}
            style={pressStyle([styles.optionButton, radius !== undefined && { borderRadius: radius }], "surface")}
          >
            {iconOnly && option.icon ? (
              <View style={styles.iconLabel}>
                <AppIcon source={option.icon} style={styles.optionIcon} resizeMode="contain" tintColor={Colors.textPrimary} />
                {withLabel && <Text style={styles.optionText}>{option.label}</Text>}
              </View>
            ) : (
            <Text style={styles.optionText}>{option.label}</Text>
            )}
          </Pressable>
        ))}
        {buttonWidth > 0 && activeOption && (
          <>
            <Animated.View style={[styles.pill, { width: buttonWidth }, radius !== undefined && { borderRadius: radius }, pillAnimatedStyle, lifted && styles.pillHidden]} {...panResponder.panHandlers}>
              {pillContent}
            </Animated.View>
            <LiftPortal lift={portal}>
              <SliderToggleOverlayPill
                pillX={pillX}
                scale={scale}
                pillLit={pillLit}
                labelPulse={labelPulse}
                buttonWidth={buttonWidth}
                radius={radius}
                pillColor={pillColor}
                pillColorBright={pillColorBright}
                option={activeOption}
                iconOnly={iconOnly}
                withLabel={withLabel}
                textOnPrimary={Colors.textOnPrimary}
                styles={styles}
              />
            </LiftPortal>
          </>
        )}
      </View>
    </View>
  );
}

//fresh animated styles per lift avoid native view descriptor reuse
function SliderToggleOverlayPill({
  pillX,
  scale,
  pillLit,
  labelPulse,
  buttonWidth,
  radius,
  pillColor,
  pillColorBright,
  option,
  iconOnly,
  withLabel,
  textOnPrimary,
  styles,
}: {
  pillX: SharedValue<number>;
  scale: SharedValue<number>;
  pillLit: SharedValue<number>;
  labelPulse: SharedValue<number>;
  buttonWidth: number;
  radius?: number;
  pillColor: string;
  pillColorBright: string;
  option: SliderToggleOption;
  iconOnly: boolean;
  withLabel: boolean;
  textOnPrimary: string;
  styles: ReturnType<typeof makeStyles>;
}) {
  const pillAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }, { scale: scale.value }],
    backgroundColor: interpolateColor(pillLit.value, [0, 1], [pillColor, pillColorBright]),
  }));

  const labelPulseStyle = useAnimatedStyle(() => ({
    opacity: interpolate(labelPulse.value, [0, 1], [1, 0.6]),
    transform: [{ scale: interpolate(labelPulse.value, [0, 1], [1, 1.2]) }],
  }));

  return (
    <Animated.View style={[styles.pill, { width: buttonWidth }, radius !== undefined && { borderRadius: radius }, pillAnimatedStyle]}>
      {iconOnly && option.icon ? (
        <Animated.View style={[styles.iconLabel, labelPulseStyle]}>
          <AppIcon source={option.icon} style={styles.optionIcon} resizeMode="contain" tintColor={textOnPrimary} />
          {withLabel && <Text style={styles.pillText}>{option.label}</Text>}
        </Animated.View>
      ) : (
        <Animated.Text style={[styles.pillText, labelPulseStyle]}>{option.label}</Animated.Text>
      )}
    </Animated.View>
  );
}

const makeStyles = (Colors: ThemeColors) => StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    height: 44,
    paddingLeft: 12,
    paddingRight: 4,
    width: "100%",
  },
  containerNoIcon: {
    paddingLeft: 4,
  },
  icon: {
    width: 18,
    height: 18,

    marginRight: 10,

    tintColor: Colors.textPrimary,
  },
  optionsContainer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    height: "100%",
    gap: 4,
  },
  optionButton: {
    flex: 1,
    height: 34,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: Radius.md,
  },
  pill: {
    position: "absolute",
    left: 0,
    top: "50%",
    marginTop: -18,
    height: 36,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: Radius.md,
    borderWidth: 2,
    borderColor: Colors.borderOnPrimary,
    paddingHorizontal: 6,
  },
  pillHidden: {
    opacity: 0,
  },
  iconLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  optionIcon: {
    width: 18,
    height: 18,
  },
  optionText: {
    fontFamily: Fonts.mono,
    fontSize: FontSizes.bodyMd,
    color: Colors.textPrimary,
  },
  pillText: {
    fontFamily: Fonts.mono,
    fontSize: FontSizes.bodyMd,
    color: Colors.textOnPrimary,
  },
});
