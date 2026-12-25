import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { isAppStore, isTauri } from '../platform';
import { Settings } from '../settings/SettingsService';
import { getBuildVersion } from '../updates/UpdateService';

export const REPORT_AREAS = ['voice', 'models', 'chat', 'search', 'images', 'sampler', 'sync', 'other'] as const;
export type ReportArea = (typeof REPORT_AREAS)[number];

//english tags feed the github labeler
export const AREA_TAGS: Record<ReportArea, string> = {
  voice: 'Voice',
  models: 'Models',
  chat: 'Chat',
  search: 'Search',
  images: 'Images',
  sampler: 'Sampler',
  sync: 'Sync',
  other: 'Other',
};

function deviceLocale(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return '?';
  }
}

function desktopOs(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (ua.includes('Mac')) return 'macOS';
  if (ua.includes('Windows')) return 'Windows';
  if (ua.includes('Linux') && !ua.includes('Android')) return 'Linux';
  return 'desktop';
}

function platformLabel(): string {
  if (isTauri) {
    const os = desktopOs();
    if (isAppStore) return `${os} (App Store)`;
    return os === 'macOS' ? `${os} (direct)` : os;
  }
  if (Platform.OS === 'web') return 'web';
  if (Platform.OS === 'ios') return `iOS ${Platform.Version}`;
  if (Platform.OS === 'android') {
    const version = Device.osVersion ? `${Device.osVersion} (API ${Platform.Version})` : String(Platform.Version);
    return `Android ${version}`;
  }
  return `${Platform.OS} ${Platform.Version}`;
}

//area settings only never addresses
export function getReportContext(area: ReportArea): string[] {
  const s = Settings.getCached();
  const lines = [
    `Opera ${getBuildVersion()} · ${platformLabel()}`,
    `App language ${s.language} · Device locale ${deviceLocale()}`,
  ];
  if (area === 'voice') {
    lines.push(`Speech to text ${s.whisperModel} · language ${s.whisperLanguage} · always whisper ${s.alwaysWhisper}`);
    lines.push(`Text to speech ${s.ttsEngine} · live transcription ${s.liveTranscription}`);
  }
  if (area === 'models') {
    lines.push(`Provider ${s.aiService} · model ${s.ollamaModel || '?'}`);
  }
  return lines;
}
