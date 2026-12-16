import { LinearGradient } from "expo-linear-gradient";
import {
  createContext,
  forwardRef,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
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
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  ScrollViewProps,
  StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  ViewProps,
  ViewStyle,
} from "react-native";
import {
  KeyboardAwareScrollView,
  KeyboardAwareScrollViewProps,
  KeyboardAwareScrollViewRef,
  KeyboardController,
  useKeyboardState,
} from "react-native-keyboard-controller";
import Reanimated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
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

//clip avoids web autofocus scroll bug
export const CLIP_OVERFLOW = (
  Platform.OS === "web" ? "clip" : "hidden"
) as ViewStyle["overflow"];

const fadeBottomStyle = StyleSheet.create({
  fade: { position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 1 },
});

const sheetBodyStyle = StyleSheet.create({
  body: {
    position: "relative",
    overflow: CLIP_OVERFLOW,
  },
});

export type SheetContextValue = {
  visible: boolean;
  width: number;
  covered: boolean;
};
const SheetContext = createContext<SheetContextValue | null>(null);

export function useSheetContext(): SheetContextValue | null {
  return useContext(SheetContext);
}

type SheetHeaderContextValue = {
  showHeader?: boolean;
  title?: ReactNode;
  onScrolledChange?: (scrolled: boolean) => void;
  registerScroll?: () => () => void;
};
const SheetHeaderContext = createContext<SheetHeaderContextValue>({});

//override sheet title for page layer
export function SheetPageTitle({
  title,
  children,
}: {
  title?: ReactNode;
  children: ReactNode;
}) {
  const parent = useContext(SheetHeaderContext);
  const value = useMemo(
    () =>
      title !== undefined && parent.showHeader ? { ...parent, title } : parent,
    [parent, title],
  );
  return (
    <SheetHeaderContext.Provider value={value}>
      {children}
    </SheetHeaderContext.Provider>
  );
}

function SheetTitleRow({
  title,
  inset = false,
  scrollGap = 0,
}: {
  title?: ReactNode;
  inset?: boolean;
  scrollGap?: number;
}) {
  const styles = useThemedStyles(makeTitleStyles);
  //normalize spacing below title row
  const gapOffset = scrollGap > Spacing.md ? -(scrollGap - Spacing.md) : 0;
  //strip namespace prefix before slash
  const displayTitle =
    typeof title === "string" ? title.slice(title.lastIndexOf("/") + 1) : title;
  return (
    <View
      style={[
        styles.row,
        inset && styles.rowInset,
        gapOffset !== 0 && { marginBottom: gapOffset },
      ]}
    >
      {typeof displayTitle === "string" ? (
        <Text style={styles.title} numberOfLines={1}>
          {displayTitle}
        </Text>
      ) : displayTitle ? (
        <View style={styles.slot}>{displayTitle}</View>
      ) : null}
    </View>
  );
}

const makeTitleStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    row: {
      minHeight: 40,
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: 40 + Spacing.sm,
    },
    rowInset: {
      paddingHorizontal: Spacing.lg2 + 40 + Spacing.sm,
      marginBottom: Spacing.sm,
    },
    title: {
      textAlign: "center",
      fontFamily: Fonts.mono,
      fontSize: FontSizes.md,
      color: Colors.textPrimary,
    },
    slot: {
      alignItems: "center",
      justifyContent: "center",
    },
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
    scrollGap: Number(content.gap ?? 0),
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
  overflow: CLIP_OVERFLOW,
} as const;

const scrollWrapBottom = {
  borderBottomLeftRadius: Radius.xxl + Spacing.md,
  borderBottomRightRadius: Radius.xxl + Spacing.md,
} as const;

//clipping viewport for paged sheet bodies
export function SheetBody({ style, ...props }: ViewProps) {
  const { bottom, fade, roundedBottom, side } = useContext(SheetInsetsContext);
  const inner = useMemo(
    () => ({ bottom, fade, bled: true, roundedBottom, side }),
    [bottom, fade, roundedBottom, side],
  );
  return (
    <>
      <SheetInsetsContext.Provider value={inner}>
        <View
          {...props}
          style={[
            sheetBodyStyle.body,
            style,
            bottom > 0 && { marginBottom: -bottom },
          ]}
        />
      </SheetInsetsContext.Provider>
      {bottom + fade > 0 && <SheetFade />}
    </>
  );
}

function useSheetScrollView({
  style,
  contentContainerStyle,
  onScroll,
  scrollEventThrottle,
  scrollEnabled,
  children,
}: Pick<
  ScrollViewProps,
  | "style"
  | "contentContainerStyle"
  | "onScroll"
  | "scrollEventThrottle"
  | "scrollEnabled"
  | "children"
>) {
  const {
    setWide,
    scrollGap,
    wrapStyle,
    contentContainerStyle: mergedContent,
  } = useSheetScroll(style, contentContainerStyle);
  const { bled } = useContext(SheetInsetsContext);
  const { showHeader, title, onScrolledChange, registerScroll } =
    useContext(SheetHeaderContext);
  const sliderDragging = useSliderDragging();
  useLayoutEffect(() => registerScroll?.(), [registerScroll]);
  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      onScrolledChange?.(e.nativeEvent.contentOffset.y > 4);
      onScroll?.(e);
    },
    [onScrolledChange, onScroll],
  );
  return {
    setWide,
    bled,
    wrapStyle,
    scrollProps: {
      bounces: false,
      showsVerticalScrollIndicator: false,
      showsHorizontalScrollIndicator: false,
      onScroll: handleScroll,
      scrollEventThrottle: scrollEventThrottle ?? 16,
      scrollEnabled: !sliderDragging && scrollEnabled !== false,
      style: scrollFill,
      contentContainerStyle: mergedContent,
    },
    content: (
      <>
        {showHeader && <SheetTitleRow title={title} scrollGap={scrollGap} />}
        {children}
      </>
    ),
  };
}

//no ios rubber band, it exposes the sheet edge
//drop-in ScrollView for a sheet body
export const SheetScrollView = forwardRef<ScrollView, ScrollViewProps>(
  function SheetScrollView(props, ref) {
    const { setWide, bled, wrapStyle, scrollProps, content } =
      useSheetScrollView(props);
    return (
      <LiftScrollContext.Provider value={setWide}>
        <View style={wrapStyle}>
          <ScrollView {...props} {...scrollProps} ref={ref}>
            {content}
          </ScrollView>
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
  const { setWide, bled, wrapStyle, scrollProps, content } =
    useSheetScrollView(props);
  return (
    <LiftScrollContext.Provider value={setWide}>
      <View style={wrapStyle}>
        <KeyboardAwareScrollView {...props} {...scrollProps} ref={ref}>
          {content}
        </KeyboardAwareScrollView>
      </View>
      {!bled && <SheetFade />}
    </LiftScrollContext.Provider>
  );
});

//topmost open overlay sheet claims Escape on web
const escapeOwners: React.RefObject<() => void>[] = [];

//open overlay sheets in stack order
type StackItem = { progress: Animated.Value; height: number; below: number };
type StackSnapshot = {
  below: number;
  above: StackItem[];
  //keep progress lists stable across height updates
  aboveProgresses: Animated.Value[];
  deepProgresses: Animated.Value[];
};
type StackEntry = {
  progress: Animated.Value;
  height: number;
  snapshot: StackSnapshot;
};
const EMPTY_ABOVE: StackItem[] = [];
const EMPTY_PROGRESSES: Animated.Value[] = [];
const EMPTY_SNAPSHOT: StackSnapshot = {
  below: 0,
  above: EMPTY_ABOVE,
  aboveProgresses: EMPTY_PROGRESSES,
  deepProgresses: EMPTY_PROGRESSES,
};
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

function sameProgresses(a: Animated.Value[], b: Animated.Value[]) {
  return a.length === b.length && a.every((p, i) => p === b[i]);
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
      const rawAboveProgresses =
        nextAbove.length === 0
          ? EMPTY_PROGRESSES
          : nextAbove.map((item) => item.progress);
      const rawDeepProgresses =
        nextAbove.length < 2 ? EMPTY_PROGRESSES : rawAboveProgresses.slice(1);
      const aboveProgresses = sameProgresses(
        entry.snapshot.aboveProgresses,
        rawAboveProgresses,
      )
        ? entry.snapshot.aboveProgresses
        : rawAboveProgresses;
      const deepProgresses = sameProgresses(
        entry.snapshot.deepProgresses,
        rawDeepProgresses,
      )
        ? entry.snapshot.deepProgresses
        : rawDeepProgresses;
      entry.snapshot = {
        below: i,
        above: nextAbove,
        aboveProgresses,
        deepProgresses,
      };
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
  const rounded = Math.round(height);
  if (entry.height === rounded) return;
  entry.height = rounded;
  if (sheetStack.includes(entry)) notifyStack();
}

type AnimatedNumber =
  | Animated.Value
  | Animated.AnimatedAddition<number>
  | Animated.AnimatedInterpolation<number>;

function sumProgressValues(items: Animated.Value[]) {
  let total: Animated.Value | Animated.AnimatedAddition<number> = items[0];
  for (let i = 1; i < items.length; i++) {
    total = Animated.add(total, items[i]);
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
  title?: ReactNode;
  //switch close button to back
  onBack?: () => void;
  backPulseKey?: string;
  //keep handle layout without header
  hideHeader?: boolean;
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
  title,
  onBack,
  backPulseKey,
  hideHeader = false,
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
  const flatSheetStyle = StyleSheet.flatten(sheetStyle);
  const flatDesktopStyle = isDesktop
    ? StyleSheet.flatten(desktopStyle)
    : undefined;
  const sheetSide = Number(flatSheetStyle?.paddingHorizontal ?? 0);
  const ownedProgress = useAnimatedValue(0);
  const progress = isLift ? ownedProgress : (externalProgress ?? ownedProgress);
  const nativeDriver = !isLift;
  //outside gesture needs it mounted to show
  const keepMounted = !isLift && externalProgress !== undefined;
  const [rendered, setRendered] = useState(visible);
  const [contentHeight, setContentHeight] = useState(0);
  const spacerHeightRef = useRef(0);
  const measured = contentHeight > 0;
  //sheet slides exactly its own height
  const travel = contentHeight || CLOSED_SLIDE;
  //desktop card only fades, no height needed
  const slides = isLift || !isDesktop;
  const sheetWidth = isDesktop
    ? Math.min(
        typeof flatDesktopStyle?.width === "number"
          ? flatDesktopStyle.width
          : DESKTOP_SHEET_WIDTH,
        Math.max(0, windowWidth - Spacing.xxl2 * 2),
      )
    : isLargeScreen
      ? tabletWidth
      : windowWidth;

  const handleSpacerLayout = useCallback((e: LayoutChangeEvent) => {
    spacerHeightRef.current = Math.round(e.nativeEvent.layout.height);
  }, []);

  const handleSurfaceLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const nextHeight = Math.round(e.nativeEvent.layout.height);
      //keep resting height during keyboard lift
      const keyboardLifting =
        avoidKeyboard &&
        (spacerHeightRef.current > 0 || KeyboardController.isVisible());
      setContentHeight((prev) => {
        if (keyboardLifting && prev > 0) return prev;
        return prev === nextHeight ? prev : nextHeight;
      });
    },
    [avoidKeyboard],
  );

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

  const { below, above, aboveProgresses, deepProgresses } =
    useSyncExternalStore(subscribeStack, () =>
      active ? stackEntry.snapshot : EMPTY_SNAPSHOT,
    );
  const covered = above.length > 0;

  //only topmost visible sheet tracks keyboard
  const keyboardOpen = useKeyboardState((state) => state.isVisible);
  const keyboardActive = keyboardOpen && visible && !covered;
  const bottom = BOTTOM_BAND + (keyboardActive ? 0 : safeArea.bottom);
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
    if (aboveProgresses.length === 0) return 1;
    return sumProgressValues(aboveProgresses).interpolate({
      inputRange: [0, 1, 2],
      outputRange: [1, STACK_SCALE, STACK_SCALE_DEEP],
      extrapolate: "clamp",
    });
  }, [aboveProgresses]);

  //hide sheets buried two or more levels deep
  const stackOpacity = useMemo<
    Animated.AnimatedInterpolation<number> | number
  >(() => {
    if (deepProgresses.length === 0) return 1;
    return sumProgressValues(deepProgresses).interpolate({
      inputRange: [0, 1],
      outputRange: [1, 0],
      extrapolate: "clamp",
    });
  }, [deepProgresses]);

  const layeredOpacity = useMemo(
    () =>
      stackOpacity === 1 ? progress : Animated.multiply(progress, stackOpacity),
    [progress, stackOpacity],
  );

  //round lift distance before interpolating
  const topAbove = above[0];
  const topAboveProgress = topAbove?.progress ?? null;
  let liftNeed = 0;
  if (
    contentHeight > 0 &&
    topAbove &&
    topAbove.height > 0 &&
    !(isDesktop && anchored)
  ) {
    if (isDesktop) {
      const selfTop =
        (stackSlot * STACK_PEEK) / 2 - (STACK_SCALE * contentHeight) / 2;
      const targetTop =
        (Math.min(topAbove.below, 1) * STACK_PEEK) / 2 -
        topAbove.height / 2 -
        STACK_PEEK;
      liftNeed = Math.max(0, Math.round(selfTop - targetTop));
    } else {
      liftNeed = Math.max(
        0,
        Math.round(topAbove.height + STACK_PEEK - STACK_SCALE * contentHeight),
      );
    }
  }

  //lift covered sheet continuously along immediate covering sheet progress
  const stackLiftY = useMemo<AnimatedNumber | number>(() => {
    if (!topAboveProgress || liftNeed <= 0) return 0;
    return topAboveProgress.interpolate({
      inputRange: [0, 1],
      outputRange: [0, -liftNeed],
    });
  }, [topAboveProgress, liftNeed]);

  //keep animated nodes stable across rerenders
  const closedOffset = isDesktop ? 10 : travel + CLOSED_MARGIN;
  const translateY = useMemo(
    () =>
      progress.interpolate({
        inputRange: [0, 1],
        outputRange: [closedOffset, 0],
      }),
    [progress, closedOffset],
  );
  const combinedTranslateY = useMemo(
    () =>
      stackLiftY === 0 ? translateY : Animated.add(translateY, stackLiftY),
    [translateY, stackLiftY],
  );
  const sheetOpacity = isDesktop
    ? layeredOpacity
    : !measured
      ? 0
      : stackOpacity;
  const sheetAnimStyle = useMemo(
    () => ({
      opacity: sheetOpacity,
      transform: [{ translateY: combinedTranslateY }, { scale: shrinkScale }],
    }),
    [sheetOpacity, combinedTranslateY, shrinkScale],
  );
  const overlayAnimStyle = useMemo(
    () => ({ opacity: layeredOpacity }),
    [layeredOpacity],
  );
  const sheetCtx = useMemo<SheetContextValue>(
    () => ({ visible, width: sheetWidth, covered }),
    [visible, sheetWidth, covered],
  );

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

  if (visible && !rendered) setRendered(true);
  if (!visible && rendered && slides && !measured) setRendered(false);

  useEffect(() => {
    //sliding a guessed height pops tall sheets in
    if (slides && !measured) return;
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
  //unless onBackPress or onBack claims it
  usePredictiveBack(visible, {
    onProgress: (p) => dragDrawer(progress, 1 - p),
    onCancel: () => settle(true),
    onBack: () => {
      if (onBackPress?.()) return settle(true);
      if (onBack) {
        onBack();
        return settle(true);
      }
      dismiss();
    },
  });

  //overlay only: hardware back and desktop escape dismiss it, lift sits inside a screen
  //that already arbitrates its own back-press priority (eg. recording > sheet)
  useEffect(() => {
    if (isLift || !visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (onBackPress?.()) return true;
      if (onBack) {
        onBack();
        return true;
      }
      dismiss();
      return true;
    });
    return () => sub.remove();
  }, [isLift, visible, dismiss, onBackPress, onBack]);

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

  const showHeader = !hideHeader && !anchored;
  const hasBack = Boolean(onBack);
  const scrollResetKey = `${visible}:${backPulseKey ?? ""}:${hasBack}`;
  const [scrollState, setScrollState] = useState({
    key: scrollResetKey,
    value: false,
  });
  //clear stale scrolled state when key changes
  if (scrollState.key !== scrollResetKey) {
    setScrollState({ key: scrollResetKey, value: false });
  }
  const scrolled = scrollState.key === scrollResetKey && scrollState.value;
  const handleScrolledChange = useCallback(
    (value: boolean) => setScrollState({ key: scrollResetKey, value }),
    [scrollResetKey],
  );
  //only rerender when scroll presence toggles
  const scrollCountRef = useRef(0);
  const [hasScroll, setHasScroll] = useState(false);
  const registerScroll = useCallback(() => {
    scrollCountRef.current += 1;
    if (scrollCountRef.current === 1) setHasScroll(true);
    return () => {
      scrollCountRef.current = Math.max(0, scrollCountRef.current - 1);
      if (scrollCountRef.current === 0) setHasScroll(false);
    };
  }, []);
  const headerCtx = useMemo<SheetHeaderContextValue>(
    () => ({
      showHeader,
      title: showHeader ? title : undefined,
      onScrolledChange: handleScrolledChange,
      registerScroll,
    }),
    [showHeader, title, handleScrolledChange, registerScroll],
  );

  //pulse only after navigating into a subpage
  const [hasNavigated, setHasNavigated] = useState(false);
  if (visible && hasBack && !hasNavigated) setHasNavigated(true);
  if (!visible && hasNavigated) setHasNavigated(false);
  const headerPulseKey = hasNavigated
    ? (backPulseKey ?? (hasBack ? "back" : "close"))
    : undefined;

  const floatingButton = (
    <View style={styles.floatingButton} pointerEvents="box-none">
      <DrawerBackButton
        kind={onBack ? "back" : "close"}
        onPress={onBack ?? (() => dismiss())}
        scrolled={scrolled}
        pulseKey={headerPulseKey}
      />
    </View>
  );

  const renderSheetContent = (insetsValue: SheetInsets) => (
    <SheetContext.Provider value={sheetCtx}>
      <SheetHeaderContext.Provider value={headerCtx}>
        <SheetInsetsContext.Provider value={insetsValue}>
          {showHeader && !hasScroll && <SheetTitleRow title={title} inset />}
          {children}
        </SheetInsetsContext.Provider>
      </SheetHeaderContext.Provider>
    </SheetContext.Provider>
  );

  if (isLift) {
    if (!rendered) return null;
    return (
      <Animated.View
        onLayout={(e: LayoutChangeEvent) =>
          setContentHeight(Math.round(e.nativeEvent.layout.height))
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
          overlayAnimStyle,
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
            onLayout={handleSurfaceLayout}
            style={[
              styles.desktopCard,
              showHeader && styles.desktopCardWithHeader,
              desktopStyle,
              sheetAnimStyle,
            ]}
          >
            {showHeader && floatingButton}
            {renderSheetContent(DESKTOP_INSETS)}
          </Animated.View>
        </View>
      ) : (
        <Animated.View
          pointerEvents={visible ? "auto" : "none"}
          onLayout={handleSurfaceLayout}
          style={[sheetBox, tabletBox, styles.mobileSheet, sheetAnimStyle]}
          {...(handleOnly ? undefined : panResponder.panHandlers)}
        >
          {showHeader ? floatingButton : handle}
          {renderSheetContent(insets)}
          {avoidKeyboard && (
            <KeyboardSpacer
              enabled={visible && !covered}
              onLayout={handleSpacerLayout}
            />
          )}
        </Animated.View>
      )}
    </View>
  );
}

//grows with the keyboard, maxHeight shrinks the content instead
function KeyboardSpacer({
  enabled,
  onLayout,
}: {
  enabled: boolean;
  onLayout: (e: LayoutChangeEvent) => void;
}) {
  const keyboardHeight = useKeyboardLift(enabled);
  const style = useAnimatedStyle(() => ({ height: keyboardHeight.value }));
  return <Reanimated.View style={style} onLayout={onLayout} />;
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
      overflow: CLIP_OVERFLOW,
      ...(Platform.OS === "web"
        ? ({ isolation: "isolate" } as ViewStyle)
        : null),
      //content scrolls instead of leaving the screen
      maxWidth: "100%",
      maxHeight: "100%",
      //the card leaves room under the scroll
      paddingBottom: Spacing.lg,
    },
    desktopCardWithHeader: {
      paddingTop: Spacing.lg2,
    },
    floatingButton: {
      position: "absolute",
      top: Spacing.lg2,
      left: Spacing.lg2,
      width: 40,
      height: 40,
      zIndex: 10,
      elevation: 10,
    },
    //anchor mobile shrink to bottom edge
    mobileSheet: {
      transformOrigin: "center bottom",
      overflow: CLIP_OVERFLOW,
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
