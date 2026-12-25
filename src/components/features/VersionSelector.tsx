import { vibrate } from "@/services/haptics";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Reanimated, {
  Easing,
  interpolate,
  interpolateColor,
  runOnJS,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import { fileStem } from "../../hooks/useHubModels";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import { formatBytes } from "../../services/ai/providers/huggingFaceCatalog";
import { LIFT_IN, LIFT_OUT, LiftPortal, useHoldLift } from "../ui/holdLift";
import { lockTextSelection } from "../ui/lockTextSelection";
import { pressStyle } from "../ui/pressStyle";

const LONG_PRESS_DELAY = 180;
const BREAK_RATIO = 0.85;
const ROW_GAP = Spacing.xs;
const EMPTY_SET = new Set<string>();

//resist pull past row bounds
const rubberBand = (d: number, dim: number) => {
  "worklet";
  if (dim <= 0) return 0;
  const sign = d < 0 ? -1 : 1;
  return sign * dim * (1 - 1 / (1 + Math.abs(d) / dim));
};

export type VersionFile = {
  file: string;
  size: number;
};

type VersionRowContentProps = {
  file: VersionFile;
  meta: string;
  isInstalled: boolean;
  isLocked: boolean;
  isRecommended: boolean;
  onPrimary: boolean;
};

//reused by rows and sliding pill
function VersionRowContent({
  file,
  meta,
  isInstalled,
  isLocked,
  isRecommended,
  onPrimary,
}: VersionRowContentProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  return (
    <>
      <Text
        style={[
          styles.versionOptionText,
          isLocked && styles.versionLockedText,
          onPrimary && styles.versionOptionTextSelected,
        ]}
        numberOfLines={1}
        ellipsizeMode="tail"
      >
        {fileStem(file.file)}
      </Text>
      <View style={styles.versionRight}>
        <Text
          style={[
            styles.versionSize,
            onPrimary && styles.versionOptionTextSelected,
          ]}
          numberOfLines={1}
        >
          {meta}
        </Text>
        {isRecommended && (
          <View
            style={[
              styles.versionBadge,
              onPrimary && styles.versionBadgeOnPrimary,
            ]}
          >
            <Text
              style={[
                styles.versionBadgeText,
                onPrimary && styles.versionOptionTextSelected,
              ]}
            >
              {t("hubModels.recommended")}
            </Text>
          </View>
        )}
        {isInstalled && (
          <View style={[styles.versionBadge, styles.installedBadge]}>
            <Text style={[styles.versionBadgeText, styles.installedBadgeText]}>
              {t("settings.llama.installed")}
            </Text>
          </View>
        )}
      </View>
    </>
  );
}

export type VersionSelectorProps = {
  files: VersionFile[];
  selectedFile: string | undefined;
  recommendedFileName: string | undefined;
  installed?: Set<string>;
  downloading?: Set<string>;
  fileMeta: (file: string, size: number) => string;
  onSelect: (file: string) => void;
};

//sliding pill version picker
export default function VersionSelector({
  files,
  selectedFile,
  recommendedFileName,
  installed = EMPTY_SET,
  downloading = EMPTY_SET,
  fileMeta,
  onSelect,
}: VersionSelectorProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const { anchorRef, lifted, lift, drop, portal } = useHoldLift();

  const pillY = useSharedValue(0);
  const pillHeight = useSharedValue(0);
  const pillScale = useSharedValue(1);
  const pillLit = useSharedValue(0);
  const dragStartY = useSharedValue(0);
  const dragIndex = useSharedValue(0);
  const labelPulse = useSharedValue(0);

  const isLocked = useCallback(
    (file: string) => installed.has(file) || downloading.has(file),
    [installed, downloading],
  );
  const isRecommendedFile = (file: string) =>
    files.length > 1 && file === recommendedFileName;

  const filesKey = files.map((f) => f.file).join("|");
  const selectedIndex = files.findIndex(
    (f) => !isLocked(f.file) && f.file === selectedFile,
  );
  const activeIndex = previewIndex ?? selectedIndex;

  const [rowLayouts, setRowLayouts] = useState<
    Record<string, { y: number; height: number }>
  >({});
  const recordRowLayout = (file: string, e: LayoutChangeEvent) => {
    const { y, height } = e.nativeEvent.layout;
    setRowLayouts((prev) => {
      const cur = prev[file];
      if (cur && cur.y === y && cur.height === height) return prev;
      return { ...prev, [file]: { y, height } };
    });
  };

  const layouts = useMemo(
    () =>
      files.map((f) => {
        const rect = rowLayouts[f.file];
        return rect
          ? {
              y: rect.y,
              height: rect.height,
              selectable: !isLocked(f.file),
            }
          : null;
      }),
    [files, rowLayouts, isLocked],
  );

  const pillShown = activeIndex >= 0 && !!layouts[activeIndex];
  const parkedKey = useRef<string | null>(null);

  useEffect(() => () => lockTextSelection(false), []);

  //pulse label on row swap
  useEffect(() => {
    if (previewIndex === null) return;
    labelPulse.set(
      withSequence(
        withTiming(1, { duration: 120, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 160, easing: Easing.in(Easing.quad) }),
      ),
    );
  }, [previewIndex, labelPulse]);

  //park pill before first paint
  useLayoutEffect(() => {
    if (previewIndex !== null) return;
    const layout = layouts[selectedIndex];
    if (!layout) return;
    if (parkedKey.current !== filesKey) {
      parkedKey.current = filesKey;
      pillY.set(layout.y);
      pillHeight.set(layout.height);
      return;
    }
    pillY.set(withTiming(layout.y, { duration: 180 }));
    pillHeight.set(withTiming(layout.height, { duration: 180 }));
  }, [previewIndex, layouts, selectedIndex, filesKey, pillY, pillHeight]);

  const previewCrossed = useCallback((index: number) => {
    setPreviewIndex(index);
    vibrate(10);
  }, []);

  const commitDrag = useCallback(
    (index: number) => {
      setPreviewIndex(null);
      const file = files[index];
      if (file && !isLocked(file.file)) onSelect(file.file);
    },
    [files, isLocked, onSelect],
  );

  const startLift = useCallback(() => {
    lift(() => {
      pillScale.set(withTiming(1.12, LIFT_IN));
      pillLit.set(withTiming(1, { duration: 120 }));
    });
  }, [lift, pillScale, pillLit]);

  const pillPan = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(LONG_PRESS_DELAY)
        .onStart(() => {
          dragStartY.set(pillY.value);
          dragIndex.set(selectedIndex);
          runOnJS(startLift)();
          runOnJS(lockTextSelection)(true);
        })
        .onUpdate((e) => {
          let anchor = dragIndex.value;
          const startLayout = layouts[anchor];
          if (!startLayout) return;
          const rawY = dragStartY.value + e.translationY;

          let d = rawY - startLayout.y;
          let slot = startLayout.height + ROW_GAP;
          let moved = true;
          while (moved) {
            moved = false;
            const curLayout = layouts[anchor];
            if (!curLayout) break;
            const dir = d > 0 ? 1 : -1;
            let next = anchor + dir;
            while (
              next >= 0 &&
              next < layouts.length &&
              !layouts[next]?.selectable
            ) {
              next += dir;
            }
            const nextLayout = layouts[next];
            if (
              next >= 0 &&
              next < layouts.length &&
              next !== anchor &&
              nextLayout &&
              d * dir >= Math.abs(nextLayout.y - curLayout.y) * BREAK_RATIO
            ) {
              anchor = next;
              d = rawY - nextLayout.y;
              slot = nextLayout.height + ROW_GAP;
              moved = true;
            }
          }

          if (anchor !== dragIndex.value) {
            dragIndex.set(anchor);
            runOnJS(previewCrossed)(anchor);
          }

          const layout = layouts[anchor]!;
          pillY.set(layout.y + rubberBand(d, slot));
          pillHeight.set(withTiming(layout.height, { duration: 100 }));
        })
        .onEnd(() => {
          const layout = layouts[dragIndex.value];
          if (layout) {
            pillY.set(withTiming(layout.y, { duration: 150 }));
            pillHeight.set(withTiming(layout.height, { duration: 150 }));
          }
          runOnJS(commitDrag)(dragIndex.value);
        })
        .onFinalize((_e, success) => {
          pillScale.set(withTiming(1, LIFT_OUT));
          pillLit.set(withTiming(0, { duration: 150 }));
          runOnJS(drop)();
          runOnJS(lockTextSelection)(false);
          if (!success) {
            const layout = layouts[selectedIndex];
            if (layout) {
              pillY.set(withTiming(layout.y, { duration: 150 }));
              pillHeight.set(withTiming(layout.height, { duration: 150 }));
            }
            runOnJS(setPreviewIndex)(null);
          }
        }),
    [
      layouts,
      selectedIndex,
      dragStartY,
      dragIndex,
      pillY,
      pillHeight,
      pillScale,
      pillLit,
      startLift,
      drop,
      previewCrossed,
      commitDrag,
    ],
  );

  const pillAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: pillY.value }, { scale: pillScale.value }],
    height: pillHeight.value,
    backgroundColor: interpolateColor(
      pillLit.value,
      [0, 1],
      [Colors.primary, Colors.primaryBright],
    ),
  }));

  const labelPulseStyle = useAnimatedStyle(() => ({
    opacity: interpolate(labelPulse.value, [0, 1], [1, 0.6]),
    transform: [{ scale: interpolate(labelPulse.value, [0, 1], [1, 1.1]) }],
  }));

  const activeFile = pillShown ? files[activeIndex] : undefined;
  const pillInner = activeFile ? (
    <Reanimated.View style={[styles.pillContent, labelPulseStyle]}>
      <VersionRowContent
        file={activeFile}
        meta={fileMeta(activeFile.file, activeFile.size)}
        isInstalled={false}
        isLocked={false}
        isRecommended={isRecommendedFile(activeFile.file)}
        onPrimary
      />
    </Reanimated.View>
  ) : null;

  return (
    <View ref={anchorRef} collapsable={false} style={styles.versionsList}>
      {files.map((f, index) => {
        const isInstalled = installed.has(f.file);
        const locked = isLocked(f.file);
        const highlighted = !pillShown && !locked && f.file === selectedFile;
        const isLast = index === files.length - 1;
        const baseStyle = [
          styles.versionOption,
          highlighted && styles.versionOptionSelected,
          isLast && styles.versionOptionLast,
        ];
        return (
          <Pressable
            key={f.file}
            disabled={locked}
            onLayout={(e) => recordRowLayout(f.file, e)}
            onPress={() => {
              vibrate(10);
              onSelect(f.file);
            }}
            style={
              locked
                ? baseStyle
                : pressStyle(
                    baseStyle,
                    highlighted
                      ? { backgroundColor: Colors.primaryBright }
                      : "subtle",
                  )
            }
          >
            <VersionRowContent
              file={f}
              meta={
                isInstalled ? formatBytes(f.size) : fileMeta(f.file, f.size)
              }
              isInstalled={isInstalled}
              isLocked={locked}
              isRecommended={isRecommendedFile(f.file)}
              onPrimary={highlighted}
            />
          </Pressable>
        );
      })}

      {pillShown && activeFile && (
        <>
          <GestureDetector gesture={pillPan}>
            <Reanimated.View
              style={[
                styles.versionPill,
                pillAnimatedStyle,
                lifted && styles.pillHidden,
              ]}
            >
              {pillInner}
            </Reanimated.View>
          </GestureDetector>
          <LiftPortal lift={portal}>
            <VersionOverlayPill
              pillY={pillY}
              pillHeight={pillHeight}
              pillScale={pillScale}
              pillLit={pillLit}
              labelPulse={labelPulse}
              primary={Colors.primary}
              primaryBright={Colors.primaryBright}
              pillStyle={styles.versionPill}
              contentStyle={styles.pillContent}
            >
              <VersionRowContent
                file={activeFile}
                meta={fileMeta(activeFile.file, activeFile.size)}
                isInstalled={false}
                isLocked={false}
                isRecommended={isRecommendedFile(activeFile.file)}
                onPrimary
              />
            </VersionOverlayPill>
          </LiftPortal>
        </>
      )}
    </View>
  );
}

//fresh animated styles per lift avoid native view descriptor reuse
function VersionOverlayPill({
  pillY,
  pillHeight,
  pillScale,
  pillLit,
  labelPulse,
  primary,
  primaryBright,
  pillStyle,
  contentStyle,
  children,
}: {
  pillY: SharedValue<number>;
  pillHeight: SharedValue<number>;
  pillScale: SharedValue<number>;
  pillLit: SharedValue<number>;
  labelPulse: SharedValue<number>;
  primary: string;
  primaryBright: string;
  pillStyle: object;
  contentStyle: object;
  children: React.ReactNode;
}) {
  const pillAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: pillY.value }, { scale: pillScale.value }],
    height: pillHeight.value,
    backgroundColor: interpolateColor(
      pillLit.value,
      [0, 1],
      [primary, primaryBright],
    ),
  }));

  const labelPulseStyle = useAnimatedStyle(() => ({
    opacity: interpolate(labelPulse.value, [0, 1], [1, 0.6]),
    transform: [{ scale: interpolate(labelPulse.value, [0, 1], [1, 1.1]) }],
  }));

  return (
    <Reanimated.View style={[pillStyle, pillAnimatedStyle]}>
      <Reanimated.View style={[contentStyle, labelPulseStyle]}>
        {children}
      </Reanimated.View>
    </Reanimated.View>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    versionsList: {
      position: "relative",
    },
    versionOption: {
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: Spacing.lg2,
      paddingRight: Spacing.sm,
      paddingVertical: Spacing.md,
      borderRadius: Radius.md,
      marginBottom: ROW_GAP,
      borderWidth: 2,
      borderColor: "transparent",
      gap: Spacing.lg2,
    },
    versionOptionLast: {
      marginBottom: 0,
    },
    versionOptionSelected: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    versionOptionText: {
      flex: 1,
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
      fontFamily: Fonts.mono,
    },
    versionOptionTextSelected: {
      color: Colors.textOnPrimary,
    },
    versionLockedText: {
      color: Colors.textMuted,
    },
    pillHidden: {
      opacity: 0,
    },
    versionPill: {
      position: "absolute",
      left: 0,
      right: 0,
      top: 0,
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: Spacing.lg2,
      paddingRight: Spacing.sm,
      borderRadius: Radius.md,
      borderWidth: 2,
      borderColor: Colors.borderOnPrimary,
    },
    pillContent: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.lg2,
    },
    versionRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.md,
      flexShrink: 0,
    },
    versionSize: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.label,
      color: Colors.textMuted,
    },
    versionBadge: {
      paddingVertical: 3,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.md,
      borderWidth: 2,
      borderColor: Colors.border,
    },
    versionBadgeOnPrimary: {
      borderColor: Colors.borderOnPrimary,
    },
    installedBadge: {
      borderColor: Colors.borderOnPrimary,
      backgroundColor: Colors.primary,
    },
    versionBadgeText: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.labelSm,
      color: Colors.textSecondary,
    },
    installedBadgeText: {
      color: Colors.textOnPrimary,
    },
  });
