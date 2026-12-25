import { defaultLocale } from '../../i18n/catalogs';

export type AppSettings = {
  language: string;
  theme: string;
  aiService: string;
  ollamaUrl: string;
  ollamaUrls: string;
  openaiUrls: string;
  mcpServers: string;
  enabledProviders: string;
  modelFailover: boolean;
  ollamaModel: string;
  ollamaContextLength: number;
  ollamaKeepAlive: number;
  quickFlowService: string;
  quickFlowUrl: string;
  quickFlowModel: string;
  //off skips titles and suggestions
  quickFlowEnabled: boolean;
  whisperModel: string;
  whisperLanguage: string;
  instruction: string;
  speaker: boolean;
  autoSpeak: boolean;
  //local live models mode
  liveTranscription: string;
  maestroButterfly: string;
  //sampler home cards as a json list
  samplerHomeSections: string;
  //passkey id to label and icon json
  passkeyMeta: string;
  //primary color follows the maestro voice
  applyMaestroColor: boolean;
  maestroMood: string;
  maestroStyle: string;
  maestroDepth: string;
  ttsEngine: string;
  ttsVoices: string;
  ttsSpeed: string;
  alwaysWhisper: boolean;
  autoStartMic: boolean;
  hasSeenOnboarding: boolean;
  name: string;
  includeDateTime: boolean;
  showTechnicalDetails: boolean;
  editAiMessages: boolean;
  showDetectionBoxes: boolean;
  advancedMode: boolean;
  dataWarningDismissed: boolean;
  useAppContext: boolean;
  shakeToReport: boolean;
  dreamIncognitoButton: boolean;
  dreamAntiBurnIn: boolean;
  dreamWakeWord: boolean;
  assistantPromptDismissed: boolean;
  hasSeenAssistantOverlay: boolean;
  operaInstanceUrl: string;
  shareInstanceUrl: string;
  llamaForceLoad: boolean;
  llamaContextLength: number;
  llamaPromptTiers: string;
  onDeviceDisabledModels: string;
  onDeviceCapabilities: string;
  showRemoteImages: boolean;
  //confidential tools ask when locked
  lockScreenConsent: boolean;
  overlayEnabled: boolean;
  overlayShortcut: string;
  closeToTray: boolean;
  overlayScreenSelection: boolean;
};

//shared by both platforms, web overrides ollamaUrl
export const BASE_DEFAULTS: AppSettings = {
  language: defaultLocale(),
  theme: 'system',
  aiService: 'ollama',
  ollamaUrl: '',
  ollamaUrls: '[]',
  openaiUrls: '[]',
  mcpServers: '[]',
  enabledProviders: 'local,llama,ollama,openai',
  modelFailover: true,
  ollamaModel: '',
  ollamaContextLength: 8192,
  ollamaKeepAlive: 300,
  //empty means chores use main model
  quickFlowService: '',
  quickFlowUrl: '',
  quickFlowModel: '',
  quickFlowEnabled: true,
  whisperModel: 'base',
  whisperLanguage: (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().locale.split('-')[0] || 'auto';
    } catch {
      return 'auto';
    }
  })(),
  instruction: '',
  speaker: true,
  autoSpeak: true,
  liveTranscription: 'ask',
  //empty means the first butterfly
  maestroButterfly: '',
  //empty means the default cards
  samplerHomeSections: '',
  //empty means default key labels and icons
  passkeyMeta: '{}',
  applyMaestroColor: false,
  maestroMood: 'neutral',
  maestroStyle: 'common',
  maestroDepth: 'balanced',
  //supertonic until the user picks system
  ttsEngine: 'supertonic',
  //engine id to voice json
  ttsVoices: '{}',
  //string keeps fractional rates
  ttsSpeed: '1',
  alwaysWhisper: false,
  autoStartMic: true,
  hasSeenOnboarding: false,
  name: '',
  includeDateTime: true,
  showTechnicalDetails: false,
  editAiMessages: false,
  showDetectionBoxes: false,
  advancedMode: false,
  dataWarningDismissed: false,
  useAppContext: true,
  shakeToReport: true,
  dreamIncognitoButton: true,
  dreamAntiBurnIn: true,
  dreamWakeWord: true,
  assistantPromptDismissed: false,
  hasSeenAssistantOverlay: false,
  //empty means the built-in opera web instance
  operaInstanceUrl: '',
  //empty means the built-in privatebin instance
  shareInstanceUrl: '',
  llamaForceLoad: false,
  llamaContextLength: 8192,
  //model id to prompt tier json
  llamaPromptTiers: '{}',
  onDeviceDisabledModels: '[]',
  onDeviceCapabilities: '{}',
  showRemoteImages: false,
  lockScreenConsent: true,
  overlayEnabled: true,
  overlayShortcut: 'CommandOrControl+Shift+Space',
  closeToTray: true,
  overlayScreenSelection: false,
};

//text storage needs per-key readers
const BOOLEAN_KEYS = [
  'quickFlowEnabled',
  'modelFailover',
  'speaker',
  'autoSpeak',
  'applyMaestroColor',
  'alwaysWhisper',
  'autoStartMic',
  'hasSeenOnboarding',
  'includeDateTime',
  'showTechnicalDetails',
  'editAiMessages',
  'showDetectionBoxes',
  'advancedMode',
  'dataWarningDismissed',
  'useAppContext',
  'shakeToReport',
  'dreamIncognitoButton',
  'dreamAntiBurnIn',
  'dreamWakeWord',
  'assistantPromptDismissed',
  'hasSeenAssistantOverlay',
  'llamaForceLoad',
  'showRemoteImages',
  'lockScreenConsent',
  'overlayEnabled',
  'closeToTray',
  'overlayScreenSelection',
] as const;

const NUMBER_KEYS = [
  'ollamaContextLength',
  'ollamaKeepAlive',
  'llamaContextLength',
] as const;

export function isBooleanKey(key: string): boolean {
  return (BOOLEAN_KEYS as readonly string[]).includes(key);
}

export function isNumberKey(key: string): boolean {
  return (NUMBER_KEYS as readonly string[]).includes(key);
}

//saved voice per engine, unreadable json means none
export function parseTtsVoices(raw: string): Record<string, string> {
  try {
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}
