import { Platform } from 'react-native';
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

//area settings only never addresses
export function getReportContext(area: ReportArea): string[] {
  const s = Settings.getCached();
  const lines = [
    `Opera ${getBuildVersion()} · ${Platform.OS} ${Platform.Version}`,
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
