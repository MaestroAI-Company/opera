import { universalFetch } from '../ai/utils/universalFetch';
import { getSecret, setSecret } from '../mcp/mcpStorage';
import { AppSettings, Settings } from '../settings/SettingsService';

export const REMOTE_STT_API_KEY_SECRET = 'remote_stt_api_key';

const REMOTE_STT_TIMEOUT_MS = 30000;
const DEFAULT_REMOTE_STT_MODEL = 'whisper-1';

export async function getRemoteSttApiKey(): Promise<string> {
  return (await getSecret(REMOTE_STT_API_KEY_SECRET)) ?? '';
}

export async function setRemoteSttApiKey(key: string): Promise<void> {
  await setSecret(REMOTE_STT_API_KEY_SECRET, key.trim() || null);
}

//normalize base or full transcription endpoint to /audio/transcriptions
export function normalizeTranscriptionsUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
  } catch {
    return '';
  }
  if (/\/audio\/transcriptions$/i.test(trimmed)) return trimmed;
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/audio/transcriptions`;
  return `${trimmed}/v1/audio/transcriptions`;
}

export function isRemoteSttConfigured(
  settings?: Pick<AppSettings, 'remoteSttEnabled' | 'remoteSttUrl'>,
): boolean {
  const s = settings ?? Settings.getCached();
  return Boolean(s.remoteSttEnabled && normalizeTranscriptionsUrl(s.remoteSttUrl));
}

function makeWavFormPart(
  wavBuffer: ArrayBuffer,
): Blob | { name: string; type: string; bytes: () => Uint8Array } {
  try {
    return new Blob([wavBuffer], { type: 'audio/wav' });
  } catch {
    //react-native Blob rejects ArrayBuffer, expo/fetch reads bytes()
    return {
      name: 'audio.wav',
      type: 'audio/wav',
      bytes: () => new Uint8Array(wavBuffer),
    };
  }
}

export async function transcribeWithRemoteStt(
  wavBuffer: ArrayBuffer,
  language?: string,
): Promise<string> {
  const s = Settings.getCached();
  const endpoint = normalizeTranscriptionsUrl(s.remoteSttUrl);
  if (!s.remoteSttEnabled || !endpoint) {
    throw new Error('Remote STT is not configured');
  }

  const formData = new FormData();
  formData.append('file', makeWavFormPart(wavBuffer) as unknown as Blob, 'audio.wav');
  formData.append('model', s.remoteSttModel?.trim() || DEFAULT_REMOTE_STT_MODEL);

  const normalizedLanguage = language?.trim();
  if (normalizedLanguage && normalizedLanguage.toLowerCase() !== 'auto') {
    const primarySubtag = normalizedLanguage.split(/[-_]/)[0]?.toLowerCase();
    if (primarySubtag) {
      formData.append('language', primarySubtag);
    }
  }

  const apiKey = (await getRemoteSttApiKey()).trim();
  const headers: Record<string, string> = {};
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REMOTE_STT_TIMEOUT_MS);

  try {
    const response = await universalFetch(endpoint, {
      method: 'POST',
      headers,
      body: formData,
      signal: controller.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      const detail = errText.trim().slice(0, 200);
      throw new Error(
        detail
          ? `Remote STT failed (${response.status}): ${detail}`
          : `Remote STT failed with HTTP ${response.status}`,
      );
    }

    const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
    const raw = await response.text();
    if (contentType.includes('text/plain')) {
      return raw.trim();
    }
    if (!raw.trim()) {
      return '';
    }
    try {
      const parsed = JSON.parse(raw) as { text?: unknown };
      if (typeof parsed?.text === 'string') {
        return parsed.text.trim();
      }
      throw new Error('Remote STT response missing text field');
    } catch (e) {
      if (contentType.includes('application/json')) {
        throw e instanceof Error ? e : new Error('Invalid Remote STT JSON response');
      }
      return raw.trim();
    }
  } finally {
    clearTimeout(timeoutId);
  }
}
