import { Platform } from 'react-native';
import { isTauri } from './platform';
import { createRuntimeConfigLoader, type RuntimeConfig } from './runtimeConfigParser';

const loader = createRuntimeConfigLoader({
  isBrowserWeb: () =>
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    !isTauri &&
    typeof fetch === 'function',
});

export const loadRuntimeConfig = loader.loadRuntimeConfig;
export const getRuntimeConfig = loader.getRuntimeConfig;
export type { RuntimeConfig };
