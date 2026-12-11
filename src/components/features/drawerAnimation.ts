import { useSyncExternalStore } from "react";
import { Animated, Easing, PanResponder, Platform } from "react-native";
import { TABLET_BREAKPOINT } from "../../hooks/useResponsive";

//module scope shared with screen
export const conversationsProgress = new Animated.Value(0);
export const samplerDrawerProgress = new Animated.Value(0);
export const settingsProgress = new Animated.Value(0);

//sheets currently open, side drawers stay shut meanwhile
let openSheets = 0;
export function setSheetOpen(open: boolean) {
  openSheets += open ? 1 : -1;
}
export function isSheetOpen() {
  return openSheets > 0;
}

export const DRAWER_NATIVE_DRIVER = Platform.OS !== "web";

const DOCKED_WIDTH = 320;
const DOCKED_MIN_WIDTH = 240;
const DOCKED_MAX_WIDTH = 480;

//shared between chat and sampler sidebars
let currentDockedWidth = DOCKED_WIDTH;
const dockedWidthListeners = new Set<() => void>();

function subscribeDockedWidth(listener: () => void) {
  dockedWidthListeners.add(listener);
  return () => {
    dockedWidthListeners.delete(listener);
  };
}

function getDockedWidth() {
  return currentDockedWidth;
}

//cursor holds outside the thin handle
function setPageCursor(cursor: string) {
  //no document on native
  if (Platform.OS !== "web") return;
  document.body.style.cursor = cursor;
}

//pointer x matches edge panel width
const resizeResponder = PanResponder.create({
  onStartShouldSetPanResponder: () => true,
  //prevent text selection stealing the drag
  onPanResponderTerminationRequest: () => false,
  onPanResponderGrant: (e) => {
    //stop mousedown from starting text selection
    e.preventDefault();
    setPageCursor("col-resize");
  },
  onPanResponderMove: (_, gestureState) => {
    const next = Math.min(
      DOCKED_MAX_WIDTH,
      Math.max(DOCKED_MIN_WIDTH, gestureState.moveX),
    );
    if (next === currentDockedWidth) return;
    currentDockedWidth = next;
    dockedWidthListeners.forEach((fn) => fn());
  },
  onPanResponderRelease: () => setPageCursor(""),
  onPanResponderTerminate: () => setPageCursor(""),
});

export function useDockedWidth() {
  const dockedWidth = useSyncExternalStore(
    subscribeDockedWidth,
    getDockedWidth,
  );
  return { dockedWidth, resizeResponder };
}

//full width on mobile, capped elsewhere
export function drawerWidthFor(windowWidth: number): number {
  if (windowWidth < TABLET_BREAKPOINT) {
    return windowWidth;
  }
  return Math.min(windowWidth * 0.9, 360);
}

//pan speed to spring units
export function gestureVelocity(vx: number, drawerWidth: number): number {
  return (vx * 1000) / drawerWidth;
}

//settled target skips restart
const settledTarget = new WeakMap<Animated.Value, number>();
//callbacks waiting on the running spring
const pendingDone = new WeakMap<Animated.Value, (() => void)[]>();

//panel stays under the finger
export function dragDrawer(progress: Animated.Value, ratio: number) {
  settledTarget.delete(progress);
  progress.setValue(Math.max(0, Math.min(1, ratio)));
}

//finger speed in px/ms read as flick
const FLICK_SPEED = 0.5;

//flick wins else nearest end
export function releaseOpens(ratio: number, speed: number): boolean {
  if (Math.abs(speed) > FLICK_SPEED) return speed > 0;
  return ratio > 0.5;
}

//critically damped so finger speed carries over
//nativeDriver defaults to the shared drawer setting, override false when the value
//also feeds a layout property (eg. marginBottom), which the native driver can't touch
export function settleDrawer(
  progress: Animated.Value,
  open: boolean,
  velocity = 0,
  nativeDriver = DRAWER_NATIVE_DRIVER,
  onComplete?: () => void,
) {
  const toValue = open ? 1 : 0;
  if (settledTarget.get(progress) === toValue) {
    //joins the spring already heading there
    if (onComplete) {
      const running = pendingDone.get(progress);
      if (running) running.push(onComplete);
      else onComplete();
    }
    return;
  }
  settledTarget.set(progress, toValue);
  const done = onComplete ? [onComplete] : [];
  pendingDone.set(progress, done);
  Animated.spring(progress, {
    toValue,
    velocity,
    stiffness: 500,
    damping: 45,
    overshootClamping: true,
    useNativeDriver: nativeDriver,
  }).start(({ finished }) => {
    if (pendingDone.get(progress) === done) pendingDone.delete(progress);
    //interrupted close must not unmount a reopened sheet
    if (finished) done.forEach((cb) => cb());
  });
}

//desktop width animates on fixed timing
export function settleLayoutDrawer(
  progress: Animated.Value,
  open: boolean,
  onComplete?: () => void,
  duration?: number,
) {
  Animated.timing(progress, {
    toValue: open ? 1 : 0,
    duration: duration ?? (open ? 280 : 220),
    easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
    useNativeDriver: false,
  }).start(({ finished }) => {
    if (finished) onComplete?.();
  });
}

//same spring as the drawer, a native spring steps every frame where timing is sampled at 60fps
export function settlePage(
  progress: Animated.Value,
  toValue: number,
  onComplete: () => void,
  velocity = 0,
) {
  Animated.spring(progress, {
    toValue,
    velocity,
    stiffness: 500,
    damping: 45,
    overshootClamping: true,
    useNativeDriver: DRAWER_NATIVE_DRIVER,
  }).start(({ finished }) => {
    //a rewind or a gesture takes over the interrupted push
    if (finished) onComplete();
  });
  if (!DRAWER_NATIVE_DRIVER) return;
  //presses read the js pose
  //one frame later, native owns it
  requestAnimationFrame(() =>
    (progress as unknown as JsValue)._updateValue(toValue, true),
  );
}

//matches the animated value internals
type JsValue = { _updateValue: (value: number, flush: boolean) => void };
