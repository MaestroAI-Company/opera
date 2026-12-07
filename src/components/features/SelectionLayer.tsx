import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useDerivedValue, useFrameCallback, useSharedValue, withTiming, runOnJS, SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { Radius, ThemeColors } from '../../../constants/theme';
import { useColors, useThemedStyles } from '../../hooks/useTheme';
import { useTurningGlow } from '../../hooks/useTurningGlow';
import { pickRegion } from '../../services/overlay/selectionPick';
import { FULL_SCREEN, Selection, SelectionRegion } from '../../services/overlay/useScreenSelection';

const AnimatedPath = Animated.createAnimatedComponent(Path);

const DOUBLE_TAP_MS = 220;
const DRAG_TOL = 10;
const HANDLE_HIT = 56;
//half the handle hit box, used to test proximity to a corner
const CORNER_HIT = HANDLE_HIT / 2;
//length of each angle arm
const HANDLE_ARM = 26;
const HANDLE_STROKE = 5;
const MIN_BOX = 70;
const MIN_DRAW_DIST = 4;
//segments before the live path is frozen
const FREEZE_EVERY = 32;
const PATH_INFLATE = 1.15;
//edge distance for element snap
const SNAP_DIST = 24;
//lasso pulls from further out
const LASSO_SNAP_DIST = 48;
//padding around detected elements
const DETECTION_INFLATE = 1.2;
const STROKE_WIDTH = 5;
//light under the finger while drawing
const FINGER_LIGHT = 96;
const FINGER_LIGHT_MS = 150;
//lights chasing the finger, each smaller
const TRAIL_COUNT = 14;
const TRAIL_LAG_MS = 60;
//stacked lights would glare at rest
const TRAIL_OPACITY = 0.25;
const SETTLE_MS = 300;
const GLOW_MS = 500;

type Point = { x: number; y: number };
type TimedPoint = Point & { t: number };
//angle and stretch along the stroke
type TrailPoint = Point & { a: number; s: number };
type Size = { w: number; h: number };
type Rect = { x1: number; y1: number; x2: number; y2: number };
type Corner = 'tl' | 'tr' | 'bl' | 'br';

const CORNERS: Corner[] = ['tl', 'tr', 'bl', 'br'];

//L-shaped angle hugging the box corner, arms along its edges
function anglePath(corner: Corner): string {
  const c = HANDLE_HIT / 2;
  const dx = corner[1] === 'l' ? 1 : -1;
  const dy = corner[0] === 't' ? 1 : -1;
  const r = Radius.xxl;
  return `M ${c} ${c + dy * HANDLE_ARM} L ${c} ${c + dy * r} Q ${c} ${c} ${c + dx * r} ${c} L ${c + dx * HANDLE_ARM} ${c}`;
}

//soft radial light, fades to clear at its edge
function LightGlow({ color }: { color: string }) {
  return (
    <Svg width={FINGER_LIGHT} height={FINGER_LIGHT}>
      <Defs>
        <RadialGradient id="fingerLight">
          {/* bell falloff so stacked lights blend */}
          <Stop offset="0" stopColor={color} stopOpacity={0.6} />
          <Stop offset="0.35" stopColor={color} stopOpacity={0.37} />
          <Stop offset="0.7" stopColor={color} stopOpacity={0.085} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={FINGER_LIGHT / 2} cy={FINGER_LIGHT / 2} r={FINGER_LIGHT / 2} fill="url(#fingerLight)" />
    </Svg>
  );
}

type TrailDotProps = {
  index: number;
  trail: SharedValue<TrailPoint[]>;
  light: SharedValue<number>;
  color: string;
  style: object;
};

//further back is thinner and dimmer
function TrailDot({ index, trail, light, color, style }: TrailDotProps) {
  const shrink = 1 - (index + 1) / (TRAIL_COUNT + 1);
  const animated = useAnimatedStyle(() => {
    const p = trail.value[index];
    return {
      opacity: light.value * shrink * TRAIL_OPACITY,
      transform: [
        { translateX: p.x - FINGER_LIGHT / 2 },
        { translateY: p.y - FINGER_LIGHT / 2 },
        { rotate: `${p.a}rad` },
        { scaleX: p.s },
        { scale: shrink },
      ],
    };
  });
  return (
    <Animated.View style={[style, animated]} pointerEvents="none">
      <LightGlow color={color} />
    </Animated.View>
  );
}

type Props = {
  selection: Selection;
  onChange: (selection: Selection) => void;
  onVibrate?: () => void;
  onDrawingChange?: (drawing: boolean) => void;
  //single tap leaves the overlay
  onDismiss?: () => void;
  //capture elements aim selection
  detections?: SelectionRegion[];
  //paint what selection snaps to
  showDetections?: boolean;
};

function inflate(rect: Rect, factor: number): Rect {
  const growX = ((rect.x2 - rect.x1) * (factor - 1)) / 2;
  const growY = ((rect.y2 - rect.y1) * (factor - 1)) / 2;
  return { x1: rect.x1 - growX, y1: rect.y1 - growY, x2: rect.x2 + growX, y2: rect.y2 + growY };
}

function clampRect(rect: Rect, size: Size): Rect {
  'worklet';
  return {
    x1: Math.max(0, Math.min(size.w, rect.x1)),
    y1: Math.max(0, Math.min(size.h, rect.y1)),
    x2: Math.max(0, Math.min(size.w, rect.x2)),
    y2: Math.max(0, Math.min(size.h, rect.y2)),
  };
}

function toPixels(region: SelectionRegion, size: Size): Rect {
  return {
    x1: region.x * size.w,
    y1: region.y * size.h,
    x2: (region.x + region.w) * size.w,
    y2: (region.y + region.h) * size.h,
  };
}

//edges snap to nearest element
function snap(rect: Rect, rects: Rect[], tolerance: number = SNAP_DIST): Rect {
  if (rects.length === 0) return rect;

  const xs: number[] = [];
  const ys: number[] = [];
  for (const target of rects) {
    xs.push(target.x1, target.x2);
    ys.push(target.y1, target.y2);
  }

  const pull = (value: number, candidates: number[]) => {
    let best = value;
    let bestGap = tolerance;
    for (const candidate of candidates) {
      const gap = Math.abs(candidate - value);
      if (gap < bestGap) {
        bestGap = gap;
        best = candidate;
      }
    }
    return best;
  };

  return {
    x1: pull(rect.x1, xs),
    y1: pull(rect.y1, ys),
    x2: pull(rect.x2, xs),
    y2: pull(rect.y2, ys),
  };
}

//closest corner of rect to a point, within the handle's hit zone
function nearestCorner(rect: Rect, x: number, y: number): Corner | null {
  'worklet';
  const anchors: [Corner, Point][] = [
    ['tl', { x: rect.x1, y: rect.y1 }],
    ['tr', { x: rect.x2, y: rect.y1 }],
    ['bl', { x: rect.x1, y: rect.y2 }],
    ['br', { x: rect.x2, y: rect.y2 }],
  ];

  let best: Corner | null = null;
  let bestDist = CORNER_HIT;
  for (const [corner, p] of anchors) {
    const dist = Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
    if (dist < bestDist) {
      bestDist = dist;
      best = corner;
    }
  }
  return best;
}

function toRegion(rect: Rect, size: Size): SelectionRegion {
  const { x1, y1, x2, y2 } = clampRect(rect, size);
  const x = x1 / size.w;
  const y = y1 / size.h;
  return { x, y, w: Math.max(0.02, x2 / size.w - x), h: Math.max(0.02, y2 / size.h - y) };
}

export default function SelectionLayer({ selection, onChange, onVibrate, onDrawingChange, onDismiss, detections, showDetections }: Props) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const [size, setSize] = useState<Size>({ w: 1, h: 1 });
  const [resizing, setResizing] = useState(false);

  //detections mapped to pixels
  //air around elements reads better
  const rects = useMemo(
    () => (detections ?? []).map(region => inflate(toPixels(region, size), DETECTION_INFLATE)),
    [detections, size]
  );

  //handlers read through mirror
  const latest = useRef({ size, selection, onChange, onVibrate, onDrawingChange, onDismiss, rects });
  useEffect(() => {
    latest.current = { size, selection, onChange, onVibrate, onDrawingChange, onDismiss, rects };
  }, [size, selection, onChange, onVibrate, onDrawingChange, onDismiss, rects]);

  //resize writes to ui rect
  const x1 = useSharedValue(0);
  const y1 = useSharedValue(0);
  const x2 = useSharedValue(0);
  const y2 = useSharedValue(0);
  //pops in when a selection appears, instead of sliding from the old one
  const boxScale = useSharedValue(1);
  //light fades in with the pop
  const glow = useSharedValue(1);
  //whole gesture runs on the ui thread
  const layoutW = useSharedValue(1);
  const layoutH = useSharedValue(1);
  const hasBox = useSharedValue(false);
  const drawingSV = useSharedValue(false);
  //touch mode, a corner while resizing
  const mode = useSharedValue<Corner | 'draw' | null>(null);
  const dragStart = useSharedValue<Rect>({ x1: 0, y1: 0, x2: 0, y2: 0 });
  const downX = useSharedValue(0);
  const downY = useSharedValue(0);
  //lasso path, committed Q segments plus the point waiting for its pair
  const strokeD = useSharedValue('');
  const committedPath = useSharedValue('');
  //older segments reparsed only when frozen
  const frozenD = useSharedValue('');
  const liveSegments = useSharedValue(0);
  const pendingX = useSharedValue(0);
  const pendingY = useSharedValue(0);
  const lastX = useSharedValue(0);
  const lastY = useSharedValue(0);
  const pointCount = useSharedValue(0);
  const fingerX = useSharedValue(0);
  const fingerY = useSharedValue(0);
  const fingerLight = useSharedValue(0);
  const trail = useSharedValue<TrailPoint[]>(Array.from({ length: TRAIL_COUNT }, () => ({ x: 0, y: 0, a: 0, s: 1 })));
  //finger positions, oldest first
  const history = useSharedValue<TimedPoint[]>([]);
  //each light sits where the finger was, so it stays on the stroke
  const trailFrame = useFrameCallback(() => {
    const now = Date.now();
    const h = history.value;
    if (h.length === 0) return;
    //keep one point older than the tail for interpolation
    let old = 0;
    while (old < h.length - 2 && now - h[old + 1].t > (TRAIL_COUNT + 1) * TRAIL_LAG_MS) old++;
    if (old > 0) history.modify(arr => { 'worklet'; arr.splice(0, old); return arr; }, false);
    trail.modify(pts => {
      'worklet';
      const hist = history.value;
      let j = hist.length - 1;
      for (let i = 0; i < pts.length; i++) {
        const at = now - (i + 1) * TRAIL_LAG_MS;
        while (j > 0 && hist[j].t > at) j--;
        const a = hist[j];
        const b = hist[Math.min(j + 1, hist.length - 1)];
        const span = b.t - a.t;
        const k = span > 0 ? Math.min(1, Math.max(0, (at - a.t) / span)) : 0;
        pts[i].x = a.x + (b.x - a.x) * k;
        pts[i].y = a.y + (b.y - a.y) * k;
      }
      //stretch each light over half the gap to each neighbor
      for (let i = 0; i < pts.length; i++) {
        const nx = i === 0 ? fingerX.value : pts[i - 1].x;
        const ny = i === 0 ? fingerY.value : pts[i - 1].y;
        const o = pts[Math.min(i + 1, pts.length - 1)];
        const dx = nx - o.x;
        const dy = ny - o.y;
        const span = Math.hypot(dx, dy) / (i === pts.length - 1 ? 1 : 2);
        const size = FINGER_LIGHT * (1 - (i + 1) / (TRAIL_COUNT + 1));
        pts[i].a = Math.atan2(dy, dx);
        pts[i].s = 1 + span / size;
      }
      return pts;
    });
  }, false);
  const strokeBounds = useSharedValue<Rect>({ x1: 0, y1: 0, x2: 0, y2: 0 });

  const target = selection.kind === 'box' ? toPixels(selection.region, size) : null;
  const hadTarget = useRef(false);
  //rect already placed, skip the pop
  const skipPop = useRef(false);
  useEffect(() => {
    hasBox.value = target != null;
    if (!target) {
      hadTarget.current = false;
      return;
    }
    x1.value = target.x1;
    y1.value = target.y1;
    x2.value = target.x2;
    y2.value = target.y2;
    if (!resizing && !skipPop.current) {
      boxScale.value = 0.6;
      boxScale.value = withTiming(1, { duration: SETTLE_MS, easing: Easing.out(Easing.cubic) });
      glow.value = 0;
      glow.value = withTiming(1, { duration: GLOW_MS });
    }
    skipPop.current = false;
    hadTarget.current = true;
  }, [target?.x1, target?.y1, target?.x2, target?.y2, resizing]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = (rect: Rect) => {
    const state = latest.current;
    const region = toRegion(rect, state.size);
    const next = toPixels(region, state.size);
    const prev = state.selection.kind === 'box' ? toPixels(state.selection.region, state.size) : null;
    //place box before remount
    if (!prev || prev.x1 !== next.x1 || prev.y1 !== next.y1 || prev.x2 !== next.x2 || prev.y2 !== next.y2) {
      x1.value = next.x1;
      y1.value = next.y1;
      x2.value = next.x2;
      y2.value = next.y2;
      boxScale.value = 0.6;
      boxScale.value = withTiming(1, { duration: SETTLE_MS, easing: Easing.out(Easing.cubic) });
      glow.value = 0;
      glow.value = withTiming(1, { duration: GLOW_MS });
      skipPop.current = true;
    }
    state.onChange({ kind: 'box', region });
    state.onVibrate?.();
  };

  //single tap leaves the overlay
  const onTap = () => {
    latest.current.onDismiss?.();
  };

  //double tap grabs the whole screen
  const onDoubleTap = () => {
    const state = latest.current;
    state.onChange({ kind: 'box', region: FULL_SCREEN });
    state.onVibrate?.();
  };

  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  //second touch within window taps
  const touchDown = () => {
    if (tapTimer.current) {
      clearTimeout(tapTimer.current);
      tapTimer.current = null;
      onDoubleTap();
      return;
    }
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      onTap();
    }, DOUBLE_TAP_MS);
  };

  const startDrawing = () => {
    if (tapTimer.current) {
      clearTimeout(tapTimer.current);
      tapTimer.current = null;
    }
    latest.current.onDrawingChange?.(true);
    trailFrame.setActive(true);
  };

  const finishStroke = (bounds: Rect, count: number) => {
    trailFrame.setActive(false);
    latest.current.onDrawingChange?.(false);
    if (count < 2) return;

    const state = latest.current;
    //closed stroke or scribble picks element
    const loose = inflate(bounds, PATH_INFLATE);
    const hit = pickRegion(state.rects, loose);
    commit(clampRect(hit ?? snap(loose, state.rects, LASSO_SNAP_DIST), state.size));
  };

  //active handle grows while dragged
  const handleScales = {
    tl: useSharedValue(1),
    tr: useSharedValue(1),
    bl: useSharedValue(1),
    br: useSharedValue(1),
  };

  const startResize = () => {
    setResizing(true);
    latest.current.onVibrate?.();
  };

  const finishResize = (corner: Corner, rect: Rect) => {
    setResizing(false);
    skipPop.current = true;
    const state = latest.current;

    //only moved corner snaps
    const pulled = snap(rect, state.rects);
    const settled = {
      x1: corner[1] === 'l' ? pulled.x1 : rect.x1,
      y1: corner[0] === 't' ? pulled.y1 : rect.y1,
      x2: corner[1] === 'r' ? pulled.x2 : rect.x2,
      y2: corner[0] === 'b' ? pulled.y2 : rect.y2,
    };
    state.onChange({ kind: 'box', region: toRegion(settled, state.size) });
  };

  //one full-screen pan decides at touch-down between a corner resize and a fresh draw
  /* eslint-disable react-hooks/refs */
  const pan = useMemo(() => Gesture.Pan()
    .minDistance(0)
    .maxPointers(1)
    //begin can carry the previous gesture's position
    .onTouchesDown(e => {
      if (e.numberOfTouches > 1) return;
      const { x, y } = e.changedTouches[0];
      downX.value = x;
      downY.value = y;
      const box = { x1: x1.value, y1: y1.value, x2: x2.value, y2: y2.value };
      const corner = hasBox.value ? nearestCorner(box, x, y) : null;

      //touch near an existing corner resizes it, everything else draws fresh
      if (corner) {
        mode.value = corner;
        dragStart.value = box;
        handleScales[corner].value = withTiming(1.2, { duration: 150 });
        runOnJS(startResize)();
        return;
      }
      mode.value = 'draw';
      committedPath.value = `M ${x} ${y}`;
      frozenD.value = '';
      liveSegments.value = 0;
      pendingX.value = x;
      pendingY.value = y;
      lastX.value = x;
      lastY.value = y;
      pointCount.value = 1;
      strokeBounds.value = { x1: x, y1: y, x2: x, y2: y };
      fingerX.value = x;
      fingerY.value = y;
      history.value = [{ x, y, t: Date.now() }];
      trail.modify(pts => {
        'worklet';
        for (const p of pts) {
          p.x = x;
          p.y = y;
          p.a = 0;
          p.s = 1;
        }
        return pts;
      });
      runOnJS(touchDown)();
    })
    .onUpdate(e => {
      const m = mode.value;
      if (m === null) return;
      const dx = e.x - downX.value;
      const dy = e.y - downY.value;
      if (m !== 'draw') {
        const base = dragStart.value;
        //corner never crosses opposite edge
        const minW = Math.min(MIN_BOX, base.x2 - base.x1);
        const minH = Math.min(MIN_BOX, base.y2 - base.y1);
        const rect = clampRect({
          x1: m[1] === 'l' ? Math.min(base.x2 - minW, base.x1 + dx) : base.x1,
          y1: m[0] === 't' ? Math.min(base.y2 - minH, base.y1 + dy) : base.y1,
          x2: m[1] === 'r' ? Math.max(base.x1 + minW, base.x2 + dx) : base.x2,
          y2: m[0] === 'b' ? Math.max(base.y1 + minH, base.y2 + dy) : base.y2,
        }, { w: layoutW.value, h: layoutH.value });
        x1.value = rect.x1;
        y1.value = rect.y1;
        x2.value = rect.x2;
        y2.value = rect.y2;
        return;
      }

      if (!drawingSV.value) {
        if (Math.abs(dx) <= DRAG_TOL && Math.abs(dy) <= DRAG_TOL) return;
        drawingSV.value = true;
        fingerLight.value = withTiming(1, { duration: FINGER_LIGHT_MS });
        runOnJS(startDrawing)();
      }
      fingerX.value = e.x;
      fingerY.value = e.y;
      const t = Date.now();
      history.modify(arr => { 'worklet'; arr.push({ x: e.x, y: e.y, t }); return arr; }, false);
      //drop points too close to matter
      if (Math.hypot(e.x - lastX.value, e.y - lastY.value) < MIN_DRAW_DIST) return;
      lastX.value = e.x;
      lastY.value = e.y;
      pointCount.value += 1;
      const b = strokeBounds.value;
      strokeBounds.value = {
        x1: Math.min(b.x1, e.x), y1: Math.min(b.y1, e.y),
        x2: Math.max(b.x2, e.x), y2: Math.max(b.y2, e.y),
      };
      //extend path by one point without rebuilding it
      if (pointCount.value > 2) {
        const midX = (pendingX.value + e.x) / 2;
        const midY = (pendingY.value + e.y) / 2;
        committedPath.value += ` Q ${pendingX.value} ${pendingY.value} ${midX} ${midY}`;
        liveSegments.value += 1;
        if (liveSegments.value >= FREEZE_EVERY) {
          frozenD.value += ` ${committedPath.value}`;
          committedPath.value = `M ${midX} ${midY}`;
          liveSegments.value = 0;
        }
      }
      pendingX.value = e.x;
      pendingY.value = e.y;
      strokeD.value = `${committedPath.value} L ${e.x} ${e.y}`;
    })
    .onFinalize(() => {
      const m = mode.value;
      mode.value = null;
      if (m === null) return;
      if (m !== 'draw') {
        handleScales[m].value = withTiming(1, { duration: 150 });
        runOnJS(finishResize)(m, { x1: x1.value, y1: y1.value, x2: x2.value, y2: y2.value });
        return;
      }
      strokeD.value = '';
      frozenD.value = '';
      if (!drawingSV.value) return;
      drawingSV.value = false;
      fingerLight.value = withTiming(0, { duration: FINGER_LIGHT_MS });
      runOnJS(finishStroke)(strokeBounds.value, pointCount.value);
    })
    //gestures read latest mirror
    // eslint-disable-next-line react-hooks/exhaustive-deps
    , []);
  /* eslint-enable react-hooks/refs */

  //single source of truth for the pop, computed once per frame and reused everywhere below
  const bounds = useDerivedValue(() => {
    const cx = (x1.value + x2.value) / 2;
    const cy = (y1.value + y2.value) / 2;
    const w = (x2.value - x1.value) * boxScale.value;
    const h = (y2.value - y1.value) * boxScale.value;
    return { x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2 };
  });
  //plain rectangles around the selection, cheap to animate every frame
  const topDim = useAnimatedStyle(() => ({ height: bounds.value.y1 }));
  const bottomDim = useAnimatedStyle(() => ({ top: bounds.value.y2 }));
  const leftDim = useAnimatedStyle(() => ({ top: bounds.value.y1, width: bounds.value.x1, height: bounds.value.y2 - bounds.value.y1 }));
  const rightDim = useAnimatedStyle(() => ({ top: bounds.value.y1, left: bounds.value.x2, height: bounds.value.y2 - bounds.value.y1 }));
  //frame and handles positioned from the same bounds as the mask's hole
  const groupStyle = useAnimatedStyle(() => ({
    left: bounds.value.x1,
    top: bounds.value.y1,
    width: bounds.value.x2 - bounds.value.x1,
    height: bounds.value.y2 - bounds.value.y1,
  }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));
  const turningGlow = useTurningGlow();
  //no react render between touch and ink
  const boxLayer = useAnimatedStyle(() => ({ opacity: drawingSV.value ? 0 : 1 }));
  const strokeLayer = useAnimatedStyle(() => ({ opacity: drawingSV.value ? 1 : 0 }));
  const fingerLightStyle = useAnimatedStyle(() => ({
    opacity: fingerLight.value,
    transform: [{ translateX: fingerX.value - FINGER_LIGHT / 2 }, { translateY: fingerY.value - FINGER_LIGHT / 2 }],
  }));
  const strokePathProps = useAnimatedProps(() => ({ d: strokeD.value }));
  const frozenPathProps = useAnimatedProps(() => ({ d: frozenD.value }));

  //positions relative to the group, so they always sit right on its corners
  const cornerStyles = {
    tl: useAnimatedStyle(() => ({ left: -HANDLE_HIT / 2, top: -HANDLE_HIT / 2, transform: [{ scale: handleScales.tl.value }] })),
    tr: useAnimatedStyle(() => ({ left: bounds.value.x2 - bounds.value.x1 - HANDLE_HIT / 2, top: -HANDLE_HIT / 2, transform: [{ scale: handleScales.tr.value }] })),
    bl: useAnimatedStyle(() => ({ left: -HANDLE_HIT / 2, top: bounds.value.y2 - bounds.value.y1 - HANDLE_HIT / 2, transform: [{ scale: handleScales.bl.value }] })),
    br: useAnimatedStyle(() => ({ left: bounds.value.x2 - bounds.value.x1 - HANDLE_HIT / 2, top: bounds.value.y2 - bounds.value.y1 - HANDLE_HIT / 2, transform: [{ scale: handleScales.br.value }] })),
  };

  const showBox = target != null || resizing;

  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={e => {
        const { width, height } = e.nativeEvent.layout;
        layoutW.value = width;
        layoutH.value = height;
        setSize({ w: width, h: height });
      }}
    >
      <Animated.View style={[StyleSheet.absoluteFill, boxLayer]} pointerEvents="none">
        {/* hidden keeps animated styles alive */}
        <View style={[StyleSheet.absoluteFill, !showBox && styles.hidden]} pointerEvents="none">
          <Animated.View style={[styles.dim, { top: 0, left: 0, right: 0 }, topDim]} />
          <Animated.View style={[styles.dim, { left: 0, right: 0, bottom: 0 }, bottomDim]} />
          <Animated.View style={[styles.dim, { left: 0 }, leftDim]} />
          <Animated.View style={[styles.dim, { right: 0 }, rightDim]} />
        </View>

        <Animated.View style={[styles.group, groupStyle, !showBox && styles.hidden]} pointerEvents="none">
          <Animated.View style={[styles.box, turningGlow, glowStyle]} pointerEvents="none" />
          {CORNERS.map(corner => (
            <Animated.View
              key={corner}
              style={[styles.handleHit, cornerStyles[corner]]}
              pointerEvents="none"
            >
              <Svg width={HANDLE_HIT} height={HANDLE_HIT}>
                <Path
                  d={anglePath(corner)}
                  stroke={Colors.selectionOutline}
                  strokeWidth={HANDLE_STROKE}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </Svg>
            </Animated.View>
          ))}
        </Animated.View>
      </Animated.View>

      {/* tail first so the head light sits on top */}
      {Array.from({ length: TRAIL_COUNT }, (_, i) => TRAIL_COUNT - 1 - i).map(i => (
        <TrailDot key={i} index={i} trail={trail} light={fingerLight} color={Colors.primary} style={styles.fingerLight} />
      ))}
      <Animated.View style={[styles.fingerLight, fingerLightStyle]} pointerEvents="none">
        <LightGlow color={Colors.primary} />
      </Animated.View>

      <Animated.View style={[StyleSheet.absoluteFill, strokeLayer]} pointerEvents="none">
        <Svg style={StyleSheet.absoluteFill}>
          <AnimatedPath
            animatedProps={frozenPathProps}
            stroke={Colors.selectionOutline}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <AnimatedPath
            animatedProps={strokePathProps}
            stroke={Colors.selectionOutline}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      </Animated.View>

      {showDetections && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {rects.map((rect, i) => (
            <View
              key={i}
              style={[styles.debugRect, {
                left: rect.x1,
                top: rect.y1,
                width: rect.x2 - rect.x1,
                height: rect.y2 - rect.y1,
              }]}
            />
          ))}
        </View>
      )}

      {/* topmost so a touch starting over the box still draws, box and handles are only painted */}
      <GestureDetector gesture={pan}>
        <View style={StyleSheet.absoluteFill} />
      </GestureDetector>
    </View>
  );
}

const makeStyles = (Colors: ThemeColors) => StyleSheet.create({
  dim: {
    position: 'absolute',
    backgroundColor: Colors.selectionDim,
  },
  group: {
    position: 'absolute',
  },
  hidden: {
    display: 'none',
  },
  box: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: Colors.selectionFill,
    borderColor: Colors.selectionOutline,
    borderRadius: Radius.xxl,
  },
  fingerLight: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: FINGER_LIGHT,
    height: FINGER_LIGHT,
  },
  debugRect: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  handleHit: {
    position: 'absolute',
    width: HANDLE_HIT,
    height: HANDLE_HIT,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
