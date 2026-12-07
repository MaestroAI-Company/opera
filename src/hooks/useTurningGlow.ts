import { useEffect } from 'react';
import { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useColors } from './useTheme';

//one slow lap of the lighter light
const LAP_MS = 6000;
//how far the lighter glow leans past the red one
const LEAN = 8;

//red glow with a lighter one slowly circling its edge
export function useTurningGlow() {
  const { selectionGlow, primaryGlow } = useColors();
  const turn = useSharedValue(0);

  useEffect(() => {
    turn.set(withRepeat(withTiming(2 * Math.PI, { duration: LAP_MS, easing: Easing.linear }), -1));
    return () => cancelAnimation(turn);
  }, [turn]);

  return useAnimatedStyle(() => {
    const dx = (LEAN * Math.cos(turn.value)).toFixed(1);
    const dy = (LEAN * Math.sin(turn.value)).toFixed(1);
    //lighter glow below, it only shows where it leans out
    return { boxShadow: `0px 0px 24px 2px ${selectionGlow}, ${dx}px ${dy}px 24px 2px ${primaryGlow}` };
  });
}
