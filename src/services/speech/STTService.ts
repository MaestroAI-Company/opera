import { Platform } from 'react-native';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import type {
  ExpoSpeechRecognitionErrorEvent,
  ExpoSpeechRecognitionNativeEventMap,
  ExpoSpeechRecognitionResultEvent,
} from 'expo-speech-recognition';

export type SpeechToTextCallbacks = {
  onPartial?: (text: string) => void;
  onFinal?: (text: string) => void;
  onVolume?: (volume: number) => void;
  onSpeechStart?: () => void;
  onSpeechEnd?: () => void;
  onError?: (message: string) => void;
  onDone?: () => void;
  //fires once persisted audio is readable
  onAudioFile?: (uri: string | null) => void;
};

//whisper surface lives in web file
export type WhisperSurface = {
  isAvailable(): boolean;
  isModelInstalled(modelName: string): Promise<boolean>;
  init(modelName: string): Promise<boolean>;
  setLanguage(lang: string): void;
  transcribeData(buffer: ArrayBuffer): Promise<string>;
  deleteModel(modelName: string): Promise<void>;
  downloadModel(modelName: string, onProgress?: (progress: number, etaSeconds: number, speedStr: string, sizeStr: string) => void): Promise<void>;
};

//ios rejects unknown regions
function matchLocale(locale: string, supported: string[]): string {
  if (!locale || !supported.length || supported.includes(locale)) return locale;
  const lang = locale.split('-')[0];
  let device = '';
  try {
    device = Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {}
  const sameLang = supported.filter((l) => l.split('-')[0] === lang).sort();
  const preferred = [device, `${lang}-${lang.toUpperCase()}`, `${lang}-US`];
  return preferred.find((l) => sameLang.includes(l)) ?? sameLang[0] ?? locale;
}

type AudioApi = typeof import('react-native-audio-api');

//stop cues from dropping the mic
function alignCueSession(recording: boolean) {
  if (Platform.OS !== 'ios') return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { AudioManager } = require('react-native-audio-api') as AudioApi;
    AudioManager.setAudioSessionOptions(
      recording
        ? { iosCategory: 'playAndRecord', iosMode: 'measurement', iosOptions: ['defaultToSpeaker', 'allowBluetoothHFP'] }
        : { iosCategory: 'playback', iosMode: 'default', iosOptions: [] },
    );
  } catch {}
}

class SpeechToTextService {
  private subscribers: { remove: () => void }[] = [];
  private listening = false;
  private supportedLocales: string[] = [];

  isSupported(): boolean {
    return ExpoSpeechRecognitionModule != null;
  }

  isListening(): boolean {
    return this.listening;
  }

  //no-op, matches web stt api
  setLanguage(_lang: string): void {}

  //mic audio persistable during live recognition
  supportsRecording(): boolean {
    try {
      return ExpoSpeechRecognitionModule.supportsRecording();
    } catch {
      return false;
    }
  }

  //request speech permissions
  async requestPermissions(): Promise<boolean> {
    try {
      //prompt pauses activity even if granted
      const current = await ExpoSpeechRecognitionModule.getPermissionsAsync();
      const granted = current.granted || !!(await ExpoSpeechRecognitionModule.requestPermissionsAsync()).granted;
      //preload because start is sync
      if (granted && !this.supportedLocales.length) {
        const list = await ExpoSpeechRecognitionModule.getSupportedLocales({}).catch(() => null);
        this.supportedLocales = list?.locales ?? [];
      }
      return granted;
    } catch (e) {
      console.warn('STT permission error:', e);
      return false;
    }
  }

  //streaming recognition also saves raw audio
  start(locale: string, callbacks: SpeechToTextCallbacks, recordAudio = false): void {
    const onResult = (e: ExpoSpeechRecognitionResultEvent) => {
      const transcript = e.results?.[0]?.transcript ?? '';
      if (e.isFinal) {
        callbacks.onFinal?.(transcript);
      } else {
        callbacks.onPartial?.(transcript);
      }
    };
    const onError = (e: ExpoSpeechRecognitionErrorEvent) => {
      callbacks.onError?.(e.message || e.error || 'recognition error');
    };
    const onVolume = (e: ExpoSpeechRecognitionNativeEventMap['volumechange']) => {
      callbacks.onVolume?.(e.value);
    };
    const listeners = [
      ExpoSpeechRecognitionModule.addListener('result', onResult),
      ExpoSpeechRecognitionModule.addListener('error', onError),
      ExpoSpeechRecognitionModule.addListener('volumechange', onVolume),
      ExpoSpeechRecognitionModule.addListener('speechstart', () => callbacks.onSpeechStart?.()),
      ExpoSpeechRecognitionModule.addListener('speechend', () => callbacks.onSpeechEnd?.()),
      ExpoSpeechRecognitionModule.addListener('audioend', (e: ExpoSpeechRecognitionNativeEventMap['audioend']) => {
        callbacks.onAudioFile?.(e.uri);
      }),
      ExpoSpeechRecognitionModule.addListener('end', () => {
        this.listening = false;
        alignCueSession(false);
        listeners.forEach((s) => s.remove());
        if (this.subscribers === listeners) this.subscribers = [];
        callbacks.onDone?.();
      }),
    ];
    this.subscribers = listeners;
    this.listening = true;
    alignCueSession(true);

    try {
      ExpoSpeechRecognitionModule.start({
        lang: matchLocale(locale, this.supportedLocales) || undefined,
        interimResults: true,
        continuous: true,
        iosTaskHint: 'dictation',
        addsPunctuation: true,
        volumeChangeEventOptions: { enabled: true, intervalMillis: 200 },
        recordingOptions: recordAudio ? { persist: true, outputFileName: 'opera_stt_recording.wav' } : undefined,
      });
    } catch (e) {
      this.listening = false;
      alignCueSession(false);
      listeners.forEach((s) => s.remove());
      this.subscribers = [];
      throw e;
    }
  }

  //stop recognition, end event cleans up listeners
  stop(): void {
    this.listening = false;
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch (e) {
      console.warn('STT stop error:', e);
      this.subscribers.forEach((s) => s.remove());
      this.subscribers = [];
    }
  }

  //immediately cancel recognition
  abort(): void {
    this.listening = false;
    try {
      ExpoSpeechRecognitionModule.abort();
    } catch (e) {
      console.warn('STT abort error:', e);
    }
    this.subscribers.forEach((s) => s.remove());
    this.subscribers = [];
  }
}

export const STT = new SpeechToTextService();

//one bridge for both platforms
export const WhisperSTT = STT as unknown as WhisperSurface;
