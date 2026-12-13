import { LinearGradient } from "expo-linear-gradient";
import {
  createContext,
  forwardRef,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Animated,
  BackHandler,
  Keyboard,
  LayoutChangeEvent,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  ScrollViewProps,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewProps,
  ViewStyle,
} from "react-native";
import {
  KeyboardAwareScrollView,
  KeyboardAwareScrollViewProps,
  KeyboardAwareScrollViewRef,
  useKeyboardState,
} from "react-native-keyboard-controller";
import Reanimated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Radius, Spacing, ThemeColors } from "../../../constants/theme";
import { useAnimatedValue } from "../../hooks/useAnimatedValue";
import { useKeyboardLift } from "../../hooks/useKeyboardLift";
import { usePredictiveBack } from "../../hooks/usePredictiveBack";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { LiftScrollContext } from "../ui/holdLift";
import { useSliderDragging } from "../ui/lockTextSelection";
import DrawerBackButton from "./DrawerBackButton";
import {
  dragDrawer,
  gestureVelocity,
  releaseOpens,
  setSheetOpen,
  settleDrawer,
} from "./drawerAnimation";

//slide fallback before real measure
const CLOSED_SLIDE = 420;
//closed sheet parks below so no edge peeks
const CLOSED_MARGIN = 80;
const FADE_STEPS = 8;
//content pads by the same amount
const FADE_EXTRA = Spacing.xxl;
//band under the content, the safe area adds to it
const BOTTOM_BAND = Platform.OS === "ios" ? 20 : 10;
//tablet sheet keeps a readable width
const TABLET_SHEET_WIDTH = 720;
//default desktop sheet width
export const DESKTOP_SHEET_WIDTH = 720;
//base z-index for overlay sheets
const SHEET_BASE_Z = 1000;
//shrink scale when covered by sheet
const STACK_SCALE = 0.94;
const STACK_SCALE_DEEP = 0.89;
//top space showing covered sheet edge
const STACK_PEEK = Spacing.xl2;

//smoothstep avoids a kink on short fades
function fadeStops(clear: string): [string, string, ...string[]] {
  const rgb = clear.match(/\d+/g)?.slice(0, 3).join(",") ?? "0,0,0";
  const stops = Array.from({ length: FADE_STEPS }, (_, i) => {
    const t = i / (FADE_STEPS - 1);
    const alpha = 1 - t * t * (3 - 2 * t);
    return `rgba(${rgb},${alpha.toFixed(3)})`;
  });
  return stops as [string, string, ...string[]];
}

//bled once a SheetBody covers the band
type SheetInsets = {
  bottom: number;
  fade: number;
  bled: boolean;
  roundedBottom: boolean;
  //sheet padding a held control may overflow into
  side: number;
};
const SheetInsetsContext = createContext<SheetInsets>({
  bottom: 0,
  fade: 0,
  bled: false,
  roundedBottom: false,
  side: 0,
});
//desktop cards clip both ends
const DESKTOP_INSETS: SheetInsets = {
  bottom: 0,
  fade: 0,
  bled: false,
  roundedBottom: true,
  side: 0,
};

const fadeBottomStyle = StyleSheet.create({
  fade: { position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 1 },
});
//basis auto keeps auto height sheets sized
const scrollFill = { flexGrow: 1, flexShrink: 1 } as const;

//sits beside the scroll, none for static sheets
function SheetFade() {
  const Colors = useColors();
  const { bottom, fade } = useContext(SheetInsetsContext);
  const colors = useMemo(
    () =>
      [...fadeStops(Colors.groupedBackgroundClear)].reverse() as [
        string,
        string,
        ...string[],
      ],
    [Colors.groupedBackgroundClear],
  );
  return (
    <LinearGradient
      colors={colors}
      style={[fadeBottomStyle.fade, { height: bottom + fade }]}
      pointerEvents="none"
    />
  );
}

//wrapper clips scroll edges, android ignores radius
function useSheetScroll(
  style: StyleProp<ViewStyle>,
  contentContainerStyle: StyleProp<ViewStyle>,
) {
  const {
    bottom,
    fade,
    bled,
    roundedBottom,
    side: sheetSide,
  } = useContext(SheetInsetsContext);
  //widened to the sheet edge while a control is held
  const [wide, setWide] = useState(false);
  const content = StyleSheet.flatten(contentContainerStyle) ?? {};
  //margin so the clip matches the cards
  const side = Number(content.paddingHorizontal ?? 0);
  return {
    setWide,
    wrapStyle: [
      style,
      scrollWrap,
      roundedBottom && scrollWrapBottom,
      { marginHorizontal: wide ? -sheetSide : side },
      !bled && { marginBottom: -bottom },
    ],
    contentContainerStyle: [
      content,
      {
        paddingHorizontal: wide ? side + sheetSide : 0,
        paddingBottom: Number(content.paddingBottom ?? 0) + bottom + fade,
      },
    ],
  };
}

//matches the cards inside a sheet
const scrollWrap = {
  flexGrow: 1,
  flexShrink: 1,
  borderTopLeftRadius: Radius.xxl + Spacing.md,
  borderTopRightRadius: Radius.xxl + Spacing.md,
  overflow: "hidden",
} as const;

const scrollWrapBottom = {
  borderBottomLeftRadius: Radius.xxl + Spacing.md,
  borderBottomRightRadius: Radius.xxl + Spacing.md,
} as const;

//pages bleed into the band as one block
export function SheetBody({ style, ...props }: ViewProps) {
  const { bottom, fade, roundedBottom, side } = useContext(SheetInsetsContext);
  const inner = useMemo(
    () => ({ bottom, fade, bled: true, roundedBottom, side }),
    [bottom, fade, roundedBottom, side],
  );
  return (
    <>
      <SheetInsetsContext.Provider value={inner}>
        <View {...props} style={[style, { marginBottom: -bottom }]} />
      </SheetInsetsContext.Provider>
      <SheetFade />
    </>
  );
}

//no ios rubber band, it exposes the sheet edge
//drop-in ScrollView for a sheet body
export const SheetScrollView = forwardRef<ScrollView, ScrollViewProps>(
  function SheetScrollView(props, ref) {
    const { setWide, wrapStyle, contentContainerStyle } = useSheetScroll(
      props.style,
      props.contentContainerStyle,
    );
    const { bled } = useContext(SheetInsetsContext);
    const sliderDragging = useSliderDragging();
    return (
      <LiftScrollContext.Provider value={setWide}>
        <View style={wrapStyle}>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
            {...props}
            scrollEnabled={!sliderDragging && props.scrollEnabled !== false}
            ref={ref}
            style={scrollFill}
            contentContainerStyle={contentContainerStyle}
          />
        </View>
        {!bled && <SheetFade />}
      </LiftScrollContext.Provider>
    );
  },
);

export const SheetKeyboardAwareScrollView = forwardRef<
  KeyboardAwareScrollViewRef,
  KeyboardAwareScrollViewProps
>(function SheetKeyboardAwareScrollView(props, ref) {
  const { setWide, wrapStyle, contentContainerStyle } = useSheetScroll(
    props.style,
    props.contentContainerStyle,
  );
  const { bled } = useContext(SheetInsetsContext);
  const sliderDragging = useSliderDragging();
  return (
    <LiftScrollContext.Provider value={setWide}>
      <View style={wrapStyle}>
        <KeyboardAwareScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          {...props}
          scrollEnabled={!sliderDragging && props.scrollEnabled !== false}
          ref={ref}
          style={scrollFill}
          contentContainerStyle={contentContainerStyle}
        />
      </View>
      {!bled && <SheetFade />}
    </LiftScrollContext.Provider>
  );
});

//topmost open overlay sheet claims Escape on web
const escapeOwners: React.RefObject<() => void>[] = [];

//open overlay sheets in stack order
type StackItem = { progress: Animated.Value; height: number; below: number };
type StackSnapshot = { below: number; above: StackItem[] };
type StackEntry = {
  progress: Animated.Value;
  height: number;
  snapshot: StackSnapshot;
};
const EMPTY_ABOVE: StackItem[] = [];
const EMPTY_SNAPSHOT: StackSnapshot = { below: 0, above: EMPTY_ABOVE };
const sheetStack: StackEntry[] = [];
const stackListeners = new Set<() => void>();

function sameAbove(a: StackItem[], b: StackItem[]) {
  return (
    a.length === b.length &&
    a.every(
      (item, i) =>
        item.progress === b[i].progress &&
        item.height === b[i].height &&
        item.below === b[i].below,
    )
  );
}

function notifyStack() {
  for (let i = 0; i < sheetStack.length; i++) {
    const entry = sheetStack[i];
    const nextAbove: StackItem[] =
      i === sheetStack.length - 1
        ? EMPTY_ABOVE
        : sheetStack.slice(i + 1).map((item, offset) => ({
            progress: item.progress,
            height: item.height,
            below: i + 1 + offset,
          }));
    if (
      entry.snapshot.below !== i ||
      !sameAbove(entry.snapshot.above, nextAbove)
    ) {
      entry.snapshot = { below: i, above: nextAbove };
    }
  }
  stackListeners.forEach((fn) => fn());
}

function subscribeStack(listener: () => void) {
  stackListeners.add(listener);
  return () => {
    stackListeners.delete(listener);
  };
}

function pushSheet(entry: StackEntry) {
  if (sheetStack.includes(entry)) return;
  sheetStack.push(entry);
  notifyStack();
}

function removeSheet(entry: StackEntry) {
  const idx = sheetStack.indexOf(entry);
  if (idx < 0) return;
  sheetStack.splice(idx, 1);
  entry.snapshot = EMPTY_SNAPSHOT;
  notifyStack();
}

function setSheetHeight(entry: StackEntry, height: number) {
  if (entry.height === height) return;
  entry.height = height;
  if (sheetStack.includes(entry)) notifyStack();
}

type AnimatedNumber =
  | Animated.Value
  | Animated.AnimatedAddition<number>
  | Animated.AnimatedInterpolation<number>;

function sumProgress(items: StackItem[], start: number) {
  let total: Animated.Value | Animated.AnimatedAddition<number> =
    items[start].progress;
  for (let i = start + 1; i < items.length; i++) {
    total = Animated.add(total, items[i].progress);
  }
  return total;
}

//lets an outside gesture drag a sheet one to one
const sheetTravels = new WeakMap<Animated.Value, number>();
export function sheetTravel(progress: Animated.Value): number {
  return sheetTravels.get(progress) ?? CLOSED_SLIDE;
}

export type DrawerSheetProps = {
  visible: boolean;
  onClose: () => void;
  mode: "overlay" | "lift";
  progress?: Animated.Value;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
  //desktop card hangs off its trigger instead of centering, no close button
  anchored?: boolean;
  liftOffset?: number;
  //sheet sits on the keyboard, needs a maxHeight in sheetStyle
  avoidKeyboard?: boolean;
  //android back/gesture checks this first; true means it navigated inside the
  //sheet itself, so the sheet stays open instead of dismissing
  onBackPress?: () => boolean;
  children: ReactNode;
  sheetStyle?: StyleProp<ViewStyle>;
  //size and placement only, the card look is shared
  desktopStyle?: StyleProp<ViewStyle>;
  handleContainerStyle?: StyleProp<ViewStyle>;
  handleStyle?: StyleProp<ViewStyle>;
  //transparent windows show it as grey
  hideScrim?: boolean;
};

export default function DrawerSheet({
  visible,
  onClose,
  mode,
  progress: externalProgress,
  isLargeScreen = false,
  isDesktop = false,
  anchored = false,
  liftOffset = 0,
  avoidKeyboard = false,
  onBackPress,
  children,
  sheetStyle,
  desktopStyle,
  handleContainerStyle,
  handleStyle,
  hideScrim = false,
}: DrawerSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const isLift = mode === "lift";
  const safeArea = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  //tablet slides up centered with side margins
  const tabletWidth = Math.min(
    TABLET_SHEET_WIDTH,
    windowWidth - Spacing.xxl2 * 2,
  );
  const tabletBox = isLargeScreen &&
    !isDesktop && {
      width: tabletWidth,
      left: (windowWidth - tabletWidth) / 2,
    };
  //an open keyboard covers the safe area
  const keyboardOpen = useKeyboardState((state) => state.isVisible);
  const bottom = BOTTOM_BAND + (keyboardOpen ? 0 : safeArea.bottom);
  const flatSheetStyle = StyleSheet.flatten(sheetStyle);
  const sheetSide = Number(flatSheetStyle?.paddingHorizontal ?? 0);
  const insets = useMemo(
    () => ({
      bottom,
      fade: FADE_EXTRA,
      bled: false,
      roundedBottom: false,
      side: sheetSide,
    }),
    [bottom, sheetSide],
  );
  const ownedProgress = useAnimatedValue(0);
  const progress = isLift ? ownedProgress : (externalProgress ?? ownedProgress);
  const nativeDriver = !isLift;
  //outside gesture needs it mounted to show
  const keepMounted = !isLift && externalProgress !== undefined;
  const [rendered, setRendered] = useState(visible);
  const [contentHeight, setContentHeight] = useState(0);
  const measured = contentHeight > 0;
  //sheet slides exactly its own height
  const travel = contentHeight || CLOSED_SLIDE;
  //desktop card only fades, no height needed
  const slides = isLift || !isDesktop;

  //registers while open, lift sheets are inline
  useEffect(() => {
    if (!visible || isLift) return;
    setSheetOpen(true);
    return () => setSheetOpen(false);
  }, [visible, isLift]);

  const active = !isLift && (visible || rendered);
  const stackEntry = useMemo<StackEntry>(
    () => ({ progress, height: 0, snapshot: EMPTY_SNAPSHOT }),
    [progress],
  );

  useEffect(() => {
    setSheetHeight(stackEntry, contentHeight);
  }, [stackEntry, contentHeight]);

  //register overlay sheet in stack order
  useEffect(() => {
    if (!active) return;
    pushSheet(stackEntry);
    return () => removeSheet(stackEntry);
  }, [active, stackEntry]);

  const { below, above } = useSyncExternalStore(subscribeStack, () =>
    active ? stackEntry.snapshot : EMPTY_SNAPSHOT,
  );

  //cap stack offset so deeper sheets cover earlier ones
  const stackSlot = Math.min(below, 1);
  //leave top space so covered sheets remain visible
  const stackedMaxHeight =
    !isLift && !isDesktop && stackSlot > 0
      ? Math.max(
          0,
          windowHeight - safeArea.top - Spacing.xl2 - stackSlot * STACK_PEEK,
        )
      : undefined;
  const callerMaxHeight =
    typeof flatSheetStyle?.maxHeight === "number"
      ? flatSheetStyle.maxHeight
      : undefined;
  const resolvedMaxHeight =
    stackedMaxHeight !== undefined
      ? callerMaxHeight !== undefined
        ? Math.min(callerMaxHeight, stackedMaxHeight)
        : stackedMaxHeight
      : undefined;
  const sheetBox = [
    sheetStyle,
    { paddingBottom: bottom },
    resolvedMaxHeight !== undefined && { maxHeight: resolvedMaxHeight },
  ];

  const shrinkScale = useMemo(() => {
    if (above.length === 0) return 1;
    return sumProgress(above, 0).interpolate({
      inputRange: [0, 1, 2],
      outputRange: [1, STACK_SCALE, STACK_SCALE_DEEP],
      extrapolate: "clamp",
    });
  }, [above]);

  //hide sheets buried two or more levels deep
  const stackOpacity = useMemo<
    Animated.AnimatedInterpolation<number> | number
  >(() => {
    if (above.length < 2) return 1;
    return sumProgress(above, 1).interpolate({
      inputRange: [0, 1],
      outputRange: [1, 0],
      extrapolate: "clamp",
    });
  }, [above]);

  const layeredOpacity = useMemo(
    () =>
      stackOpacity === 1 ? progress : Animated.multiply(progress, stackOpacity),
    [progress, stackOpacity],
  );

  //lift covered sheet continuously along immediate covering sheet progress
  const stackLiftY = useMemo<AnimatedNumber | number>(() => {
    if (contentHeight <= 0 || above.length === 0) return 0;
    if (isDesktop && anchored) return 0;

    const item = above[0];
    if (item.height <= 0) return 0;

    let need = 0;
    if (isDesktop) {
      const selfTop =
        (stackSlot * STACK_PEEK) / 2 - (STACK_SCALE * contentHeight) / 2;
      const targetTop =
        (Math.min(item.below, 1) * STACK_PEEK) / 2 -
        item.height / 2 -
        STACK_PEEK;
      need = Math.max(0, selfTop - targetTop);
    } else {
      need = Math.max(
        0,
        item.height + STACK_PEEK - STACK_SCALE * contentHeight,
      );
    }

    if (need <= 0) return 0;
    return item.progress.interpolate({
      inputRange: [0, 1],
      outputRange: [0, -need],
    });
  }, [above, stackSlot, contentHeight, isDesktop, anchored]);

  useEffect(() => {
    sheetTravels.set(progress, travel);
  }, [progress, travel]);

  const settle = useCallback(
    (open: boolean, velocity = 0) => {
      settleDrawer(progress, open, velocity, nativeDriver, () => {
        if (open) return;
        setRendered(false);
        //content may differ next time
        if (!keepMounted) setContentHeight(0);
      });
    },
    [progress, nativeDriver, keepMounted],
  );

  useEffect(() => {
    if (visible) {
      setRendered(true);
      //sliding a guessed height pops tall sheets in
      if (slides && !measured) return;
    } else if (slides && !measured) {
      //never shown, nothing to animate out
      setRendered(false);
      return;
    }
    settle(visible);
  }, [visible, slides, measured, settle]);

  const dismiss = useCallback(
    (velocity = 0) => {
      //keyboard lift would hold it on screen
      Keyboard.dismiss();
      settle(false, velocity);
      onClose();
    },
    [settle, onClose],
  );

  //ios scrolls like any page, only the handle drags the sheet down
  const handleOnly = Platform.OS === "ios";
  //pull down moves the sheet with the finger
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) =>
          gestureState.dy > 8 &&
          Math.abs(gestureState.dy) > Math.abs(gestureState.dx),
        onPanResponderMove: (_, gestureState) => {
          dragDrawer(progress, 1 - gestureState.dy / travel);
        },
        onPanResponderRelease: (_, gestureState) => {
          const velocity = -gestureVelocity(gestureState.vy, travel);
          if (releaseOpens(1 - gestureState.dy / travel, -gestureState.vy)) {
            settle(true, velocity);
          } else {
            dismiss(velocity);
          }
        },
        onPanResponderTerminate: () => settle(true),
      }),
    [dismiss, settle, progress, travel],
  );

  //android back gesture pulls the sheet down, release closes it
  //unless onBackPress claims it to navigate inside the sheet instead
  usePredictiveBack(visible, {
    onProgress: (p) => dragDrawer(progress, 1 - p),
    onCancel: () => settle(true),
    onBack: () => (onBackPress?.() ? settle(true) : dismiss()),
  });

  //overlay only: hardware back and desktop escape dismiss it, lift sits inside a screen
  //that already arbitrates its own back-press priority (eg. recording > sheet)
  useEffect(() => {
    if (isLift || !visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (onBackPress?.()) return true;
      dismiss();
      return true;
    });
    return () => sub.remove();
  }, [isLift, visible, dismiss, onBackPress]);

  const dismissRef = useRef(dismiss);
  useEffect(() => {
    dismissRef.current = dismiss;
  });

  useEffect(() => {
    if (isLift || !visible || Platform.OS !== "web") return;
    escapeOwners.push(dismissRef);
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        escapeOwners[escapeOwners.length - 1] === dismissRef
      ) {
        dismissRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      const idx = escapeOwners.indexOf(dismissRef);
      if (idx >= 0) escapeOwners.splice(idx, 1);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isLift, visible]);

  const handle = (
    <View
      style={[styles.handleContainer, handleContainerStyle]}
      {...(handleOnly ? panResponder.panHandlers : undefined)}
    >
      <View style={[styles.handle, handleStyle]} />
    </View>
  );

  if (isLift) {
    if (!rendered) return null;
    return (
      <Animated.View
        onLayout={(e: LayoutChangeEvent) =>
          setContentHeight(e.nativeEvent.layout.height)
        }
        pointerEvents={visible ? "auto" : "none"}
        style={
          !measured
            ? styles.measuring
            : {
                //open state eats the safe area below so the sheet reaches the screen edge
                marginBottom: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-contentHeight, -liftOffset],
                }),
                transform: [
                  {
                    translateY: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [liftOffset, 0],
                    }),
                  },
                ],
              }
        }
      >
        <View
          style={sheetBox}
          {...(handleOnly ? undefined : panResponder.panHandlers)}
          {...(Platform.OS === "web" &&
            ({ dataSet: { drawerSheet: true } } as any))}
        >
          {handle}
          {children}
        </View>
      </Animated.View>
    );
  }

  if (!rendered && !keepMounted) return null;

  const translateYMobile = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [travel + CLOSED_MARGIN, 0],
  });
  const translateYDesktop = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [10, 0],
  });
  const combinedTranslateYMobile =
    stackLiftY === 0
      ? translateYMobile
      : Animated.add(translateYMobile, stackLiftY);
  const combinedTranslateYDesktop =
    stackLiftY === 0
      ? translateYDesktop
      : Animated.add(translateYDesktop, stackLiftY);

  return (
    <View
      style={[
        styles.root,
        below > 0 && {
          zIndex: SHEET_BASE_Z + below,
          elevation: SHEET_BASE_Z + below,
        },
      ]}
      pointerEvents={visible ? "auto" : "none"}
      {...(Platform.OS === "web" &&
        ({ dataSet: { drawerSheet: true } } as any))}
    >
      <Animated.View
        style={[
          styles.overlay,
          hideScrim && styles.overlayHidden,
          { opacity: layeredOpacity },
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={() => dismiss()} />
      </Animated.View>

      {isDesktop ? (
        <View
          style={[
            styles.desktopRootWrapper,
            !anchored &&
              stackSlot > 0 && {
                paddingTop: Spacing.xxl2 + stackSlot * STACK_PEEK,
              },
          ]}
          pointerEvents="box-none"
        >
          {/* box-none re-enables hit testing on the web, so the closed card has to opt out itself */}
          <Animated.View
            pointerEvents={visible ? "auto" : "none"}
            onLayout={(e: LayoutChangeEvent) =>
              setContentHeight(e.nativeEvent.layout.height)
            }
            style={[
              styles.desktopCard,
              desktopStyle,
              {
                opacity: layeredOpacity,
                transform: [
                  { translateY: combinedTranslateYDesktop },
                  { scale: shrinkScale },
                ],
              },
            ]}
          >
            {!anchored && (
              <View style={styles.desktopHeader}>
                <DrawerBackButton kind="close" onPress={() => dismiss()} />
              </View>
            )}
            <SheetInsetsContext.Provider value={DESKTOP_INSETS}>
              {children}
            </SheetInsetsContext.Provider>
          </Animated.View>
        </View>
      ) : (
        <Animated.View
          pointerEvents={visible ? "auto" : "none"}
          onLayout={(e: LayoutChangeEvent) =>
            setContentHeight(e.nativeEvent.layout.height)
          }
          style={[
            sheetBox,
            tabletBox,
            styles.mobileSheet,
            {
              transform: [
                { translateY: combinedTranslateYMobile },
                { scale: shrinkScale },
              ],
            },
            stackOpacity !== 1 && { opacity: stackOpacity },
            !measured && styles.hidden,
          ]}
          {...(handleOnly ? undefined : panResponder.panHandlers)}
        >
          {handle}
          <SheetInsetsContext.Provider value={insets}>
            {children}
          </SheetInsetsContext.Provider>
          {avoidKeyboard && <KeyboardSpacer />}
        </Animated.View>
      )}
    </View>
  );
}

//grows with the keyboard, maxHeight shrinks the content instead
function KeyboardSpacer() {
  const keyboardHeight = useKeyboardLift();
  const style = useAnimatedStyle(() => ({ height: keyboardHeight.value }));
  return <Reanimated.View style={style} />;
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    root: {
      ...StyleSheet.absoluteFill,
      zIndex: SHEET_BASE_Z,
      elevation: SHEET_BASE_Z,
    },
    overlay: {
      ...StyleSheet.absoluteFill,
      backgroundColor: Colors.scrimDrawer,
    },
    overlayHidden: {
      backgroundColor: "transparent",
    },
    desktopRootWrapper: {
      ...StyleSheet.absoluteFill,
      alignItems: "center",
      justifyContent: "center",
      padding: Spacing.xxl2,
    },
    desktopCard: {
      backgroundColor: Colors.groupedBackground,
      //matches mobile sheet top radius
      borderRadius: Radius.huge2,
      boxShadow: `-6px 6px 0px ${Colors.shadowInk}`,
      elevation: 5,
      overflow: "hidden",
      //content scrolls instead of leaving the screen
      maxWidth: "100%",
      maxHeight: "100%",
      //the card leaves room under the scroll
      paddingBottom: Spacing.lg,
    },
    desktopHeader: {
      paddingTop: Spacing.lg2,
      paddingHorizontal: Spacing.lg2,
      paddingBottom: Spacing.md,
    },
    //anchor mobile shrink to bottom edge
    mobileSheet: {
      transformOrigin: "center bottom",
    },
    hidden: {
      opacity: 0,
    },
    measuring: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      opacity: 0,
    },
    handleContainer: {
      alignItems: "center",
      justifyContent: "center",
    },
    handle: {
      width: 48,
      height: 2,
      borderRadius: Radius.pill,
      backgroundColor: Colors.sheetHandle,
    },
  });
