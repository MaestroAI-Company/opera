import {
  createContext,
  forwardRef,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Platform, StyleSheet, View, type ViewStyle } from "react-native";
import { Easing } from "react-native-reanimated";

//overshoot sells the pop toward the finger
export const LIFT_IN = { duration: 200, easing: Easing.out(Easing.back(2.5)) };
export const LIFT_OUT = { duration: 150 };

export type LiftRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type LiftPortalState = {
  active: boolean;
  anchorRef: RefObject<any>;
  setReady: (ready: boolean) => void;
};

type OverlayEntry = {
  rect: LiftRect;
  node: ReactNode;
};

type OverlayStore = {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => [number, OverlayEntry][];
  upsert: (id: number, rect: LiftRect, node: ReactNode) => void;
  remove: (id: number) => void;
};

function createOverlayStore(): OverlayStore {
  const entries = new Map<number, OverlayEntry>();
  const listeners = new Set<() => void>();
  let snapshot: [number, OverlayEntry][] = [];
  const notify = () => {
    snapshot = Array.from(entries.entries());
    listeners.forEach((l) => l());
  };
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    upsert: (id, rect, node) => {
      entries.set(id, { rect, node });
      notify();
    },
    remove: (id) => {
      if (!entries.delete(id)) return;
      notify();
    },
  };
}

type LiftOverlayApi = {
  overlayRef: RefObject<View | null>;
  upsert: (id: number, rect: LiftRect, node: ReactNode) => void;
  remove: (id: number) => void;
};

const LiftOverlayContext = createContext<LiftOverlayApi | null>(null);

let nextPortalId = 1;

//unwrap reanimated animatedcomponent refs to the underlying view or dom node
function unwrapNode(node: any) {
  if (!node) return null;
  return node._componentDOMRef ?? node._componentRef ?? node;
}

function measureWebNode(rawNode: any): LiftRect | null {
  const node = unwrapNode(rawNode);
  if (!node || typeof node.getBoundingClientRect !== "function") return null;
  const r = node.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height };
}

function measureNode(rawNode: any, cb: (rect: LiftRect | null) => void) {
  const webRect = measureWebNode(rawNode);
  if (webRect) {
    cb(webRect);
    return;
  }
  const node = unwrapNode(rawNode);
  if (node && typeof node.measureInWindow === "function") {
    node.measureInWindow((x: number, y: number, width: number, height: number) => {
      cb({ x, y, width, height });
    });
    return;
  }
  cb(null);
}

//renders lifted handles in a top layer above all clipping containers
const LiftOverlayLayer = forwardRef<View, { store: OverlayStore }>(
  function LiftOverlayLayer({ store }, ref) {
    //snapshot array changes reference on every update so react compiler re-renders
    const entries = useSyncExternalStore(
      store.subscribe,
      store.getSnapshot,
      store.getSnapshot,
    );

    const layer = (
      <View
        ref={ref}
        collapsable={false}
        pointerEvents="none"
        style={[
          styles.overlay,
          Platform.OS === "web" && styles.overlayWeb,
        ]}
      >
        {entries.map(([id, entry]) => (
          <View
            key={id}
            style={{
              position: "absolute",
              left: entry.rect.x,
              top: entry.rect.y,
              width: entry.rect.width,
              height: entry.rect.height,
            }}
          >
            {entry.node}
          </View>
        ))}
      </View>
    );

    //portal to body on web to escape root overflow and stacking contexts
    if (Platform.OS === "web" && typeof document !== "undefined") {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { createPortal } = require("react-dom") as {
        createPortal: (children: ReactNode, container: Element) => ReactNode;
      };
      return createPortal(layer, document.body);
    }

    return layer;
  },
);

//wrap root windows and native modals so lifted handles paint above everything
export function LiftOverlayHost({ children }: { children: ReactNode }) {
  const overlayRef = useRef<View | null>(null);
  const [store] = useState(createOverlayStore);

  const api = useMemo<LiftOverlayApi>(
    () => ({
      overlayRef,
      upsert: store.upsert,
      remove: store.remove,
    }),
    [store],
  );

  return (
    <LiftOverlayContext.Provider value={api}>
      {children}
      <LiftOverlayLayer ref={overlayRef} store={store} />
    </LiftOverlayContext.Provider>
  );
}

//projects a lifted handle into the nearest overlay host
export function LiftPortal({
  lift,
  children,
}: {
  lift: LiftPortalState;
  children: ReactNode;
}) {
  const { active, anchorRef, setReady } = lift;
  const api = useContext(LiftOverlayContext);
  const [id] = useState(() => nextPortalId++);
  const rectRef = useRef<LiftRect | null>(null);
  const childrenRef = useRef<ReactNode>(children);

  //keep latest children available to async native measurement callbacks
  useLayoutEffect(() => {
    childrenRef.current = children;
    if (!active || !api || !rectRef.current) return;
    api.upsert(id, rectRef.current, children);
  }, [active, api, id, children]);

  useLayoutEffect(() => {
    if (!active || !api) {
      rectRef.current = null;
      api?.remove(id);
      setReady(false);
      return;
    }

    const anchor = anchorRef.current;
    if (!anchor) return;

    //fixed viewport overlay on web matches getBoundingClientRect directly
    if (Platform.OS === "web") {
      const rect = measureWebNode(anchor);
      if (!rect || (rect.width === 0 && rect.height === 0)) return;
      rectRef.current = rect;
      api.upsert(id, rect, childrenRef.current);
      setReady(true);
      return () => {
        rectRef.current = null;
        api.remove(id);
        setReady(false);
      };
    }

    const overlay = api.overlayRef.current;
    if (!overlay) return;

    let cancelled = false;
    let anchorRect: LiftRect | null | undefined;
    let overlayRect: LiftRect | null | undefined;

    const finish = () => {
      if (cancelled || anchorRect === undefined || overlayRect === undefined) return;
      if (!anchorRect || !overlayRect) return;
      if (anchorRect.width === 0 && anchorRect.height === 0) return;
      const rect: LiftRect = {
        x: anchorRect.x - overlayRect.x,
        y: anchorRect.y - overlayRect.y,
        width: anchorRect.width,
        height: anchorRect.height,
      };
      rectRef.current = rect;
      api.upsert(id, rect, childrenRef.current);
      setReady(true);
    };

    measureNode(anchor, (r) => {
      anchorRect = r;
      finish();
    });
    measureNode(overlay, (r) => {
      overlayRect = r;
      finish();
    });

    return () => {
      cancelled = true;
      rectRef.current = null;
      api.remove(id);
      setReady(false);
    };
  }, [active, anchorRef, setReady, api, id]);

  return null;
}

//tracks hold-lift lifecycle for a control and its overlay portal
export function useHoldLift() {
  const anchorRef = useRef<any>(null);
  const [active, setActive] = useState(false);
  const [lifted, setLifted] = useState(false);
  const liftedRef = useRef(false);
  const onReadyRef = useRef<(() => void) | undefined>(undefined);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  //run lift animation right after overlay mounts so handoff is seamless
  useLayoutEffect(() => {
    liftedRef.current = lifted;
    if (!lifted || !onReadyRef.current) return;
    const cb = onReadyRef.current;
    onReadyRef.current = undefined;
    cb();
  }, [lifted]);

  //stable so panresponders created once keep working
  const lift = useCallback((onReady?: () => void) => {
    clearTimeout(timerRef.current);
    if (liftedRef.current) {
      onReady?.();
      return;
    }
    onReadyRef.current = onReady;
    setActive(true);
  }, []);

  const drop = useCallback(() => {
    clearTimeout(timerRef.current);
    onReadyRef.current = undefined;
    //two-frame margin so ui-thread shrink finishes before swap back
    timerRef.current = setTimeout(() => {
      setActive(false);
      setLifted(false);
    }, LIFT_OUT.duration + 35);
  }, []);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const portal = useMemo<LiftPortalState>(
    () => ({ active, anchorRef, setReady: setLifted }),
    [active],
  );

  return { anchorRef, lifted, lift, drop, portal };
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999999,
    elevation: 999999,
  },
  overlayWeb: {
    position: "fixed",
  } as unknown as ViewStyle,
});
