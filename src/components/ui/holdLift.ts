import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Easing } from "react-native-reanimated";

//overshoot sells the pop toward the finger
export const LIFT_IN = { duration: 200, easing: Easing.out(Easing.back(2.5)) };
export const LIFT_OUT = { duration: 150 };

//lets a held control pop out of its clipping frame
export const LiftFrameContext = createContext<((unclipped: boolean) => void) | null>(null);

//lets a held control widen its clipping scroll
export const LiftScrollContext = createContext<((wide: boolean) => void) | null>(null);

//unclipping that outlasts the shrink
//unclipFrame only for controls drawn inside their frame, not in a modal
export function useHoldLift({ unclipFrame = false } = {}) {
  const [unclipped, setUnclipped] = useState(false);
  const setFrameUnclipped = useContext(LiftFrameContext);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  //stable so panresponders created once keep working
  const lift = useCallback(() => {
    clearTimeout(timerRef.current);
    setUnclipped(true);
  }, []);

  const drop = useCallback(() => {
    clearTimeout(timerRef.current);
    //clip again once shrunk
    timerRef.current = setTimeout(() => setUnclipped(false), LIFT_OUT.duration + 10);
  }, []);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  //cleanup also reclips the frame on unmount
  useEffect(() => {
    if (!unclipped || !unclipFrame || !setFrameUnclipped) return;
    setFrameUnclipped(true);
    return () => setFrameUnclipped(false);
  }, [unclipped, unclipFrame, setFrameUnclipped]);

  useScrollWide(unclipped && unclipFrame);

  return { unclipped, lift, drop };
}

function useScrollWide(wide: boolean) {
  const setScrollWide = useContext(LiftScrollContext);
  useEffect(() => {
    if (!wide || !setScrollWide) return;
    setScrollWide(true);
    return () => setScrollWide(false);
  }, [wide, setScrollWide]);
}

//for a hold driven from above the scroll provider
export function LiftScrollReporter({ wide }: { wide: boolean }) {
  useScrollWide(wide);
  return null;
}
