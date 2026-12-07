import { LinearGradient } from 'expo-linear-gradient';
import { memo, Ref, useImperativeHandle, useState } from 'react';
import { Animated, Platform, requireNativeComponent, StyleSheet, ViewProps } from 'react-native';
import { useAnimatedValue } from '../../hooks/useAnimatedValue';
import { useColors } from '../../hooks/useTheme';

//thickness of the simple rim
const HALO_SIZE = 88;

type NativeProps = ViewProps & { colors: string[]; playKey: number };

//shader needs android 13
const NativeHalo = (Platform.Version as number) >= 33 ? requireNativeComponent<NativeProps>('ScreenHaloView') : null;

export type ScreenHaloHandle = { play: () => void };

//native glow or simple fade on old android
function ScreenHalo({ ref }: { ref?: Ref<ScreenHaloHandle> }) {
  const colors = useColors();
  const [playKey, setPlayKey] = useState(0);
  const opacity = useAnimatedValue(0);

  useImperativeHandle(ref, () => ({
    play() {
      if (NativeHalo) {
        setPlayKey(key => key + 1);
        return;
      }
      opacity.setValue(0);
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 240, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, delay: 160, duration: 760, useNativeDriver: true }),
      ]).start();
    },
  }), [opacity]);

  if (NativeHalo) {
    return <NativeHalo style={StyleSheet.absoluteFill} pointerEvents="none" colors={[colors.primary, colors.primaryGlow]} playKey={playKey} />;
  }

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]} pointerEvents="none">
      <LinearGradient colors={[colors.overlayHalo, colors.overlayHaloClear]} style={styles.haloTop} />
      <LinearGradient colors={[colors.overlayHaloClear, colors.overlayHalo]} style={styles.haloBottom} />
      <LinearGradient colors={[colors.overlayHalo, colors.overlayHaloClear]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.haloLeft} />
      <LinearGradient colors={[colors.overlayHaloClear, colors.overlayHalo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.haloRight} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  haloTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: HALO_SIZE,
  },
  haloBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: HALO_SIZE,
  },
  haloLeft: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: HALO_SIZE,
  },
  haloRight: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: HALO_SIZE,
  },
});

export default memo(ScreenHalo);
