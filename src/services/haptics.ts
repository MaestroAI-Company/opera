import { invoke } from '@tauri-apps/api/core';
import * as Haptics from 'expo-haptics';
import { Platform, Vibration } from 'react-native';

import { isTauri } from './platform';

//ios ignores the vibration duration and always buzzes 0.4s
export function vibrate(ms: number) {
  if (Platform.OS === 'ios') {
    Haptics.impactAsync(
      ms >= 30 ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
    ).catch(() => {});
    return;
  }
  if (Platform.OS === 'web' && isTauri) {
    invoke('haptic_feedback', { pattern: 'level' }).catch(() => {});
    return;
  }
  Vibration.vibrate(ms);
}
