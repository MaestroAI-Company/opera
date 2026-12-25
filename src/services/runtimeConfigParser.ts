export type RuntimeConfig = {
  googleWebClientId?: string;
  shareInstanceUrl?: string;
};

export type RuntimeConfigLoaderOptions = {
  isBrowserWeb: () => boolean;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
};

const DEFAULT_TIMEOUT_MS = 2500;

//a bare domain is still a usable instance
export function normalizeInstanceUrl(url: string, fallback: string): string {
  const trimmed = url.trim();
  if (!trimmed || /\s/.test(trimmed)) return fallback;
  const hasScheme = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed);
  const withScheme = hasScheme ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      return fallback;
    }
    const base = `${parsed.origin}${parsed.pathname}`;
    return base.endsWith('/') ? base : `${base}/`;
  } catch {
    return fallback;
  }
}

export function parseRuntimeConfig(raw: unknown): RuntimeConfig {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const record = raw as Record<string, unknown>;
  const config: RuntimeConfig = {};

  if (typeof record.googleWebClientId === 'string') {
    const clientId = record.googleWebClientId.trim();
    if (clientId) config.googleWebClientId = clientId;
  }

  if (typeof record.shareInstanceUrl === 'string' && record.shareInstanceUrl.trim()) {
    const shareUrl = normalizeInstanceUrl(record.shareInstanceUrl, '');
    if (shareUrl) config.shareInstanceUrl = shareUrl;
  }

  return config;
}

export function resolveGoogleWebClientId(runtime: RuntimeConfig, fallbackClientId: string): string {
  return runtime.googleWebClientId || fallbackClientId;
}

export function resolveSharePasteHost(
  userSetting: string,
  runtime: RuntimeConfig,
  defaultPasteHost: string,
): string {
  const defaultHost = normalizeInstanceUrl(runtime.shareInstanceUrl ?? '', defaultPasteHost);
  return normalizeInstanceUrl(userSetting, defaultHost);
}

export function resolveOperaShareInstanceUrl(
  userSetting: string,
  browserHttpsOrigin: string | undefined,
  defaultOperaUrl: string,
): string {
  const normalizedOrigin = browserHttpsOrigin ? normalizeInstanceUrl(browserHttpsOrigin, '') : '';
  const fallback = normalizedOrigin.startsWith('https://') ? normalizedOrigin : defaultOperaUrl;
  return normalizeInstanceUrl(userSetting, fallback);
}

export function createRuntimeConfigLoader(options: RuntimeConfigLoaderOptions) {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let cached: RuntimeConfig = {};
  let inflight: Promise<void> | null = null;
  let loaded = false;

  async function loadRuntimeConfig(): Promise<void> {
    if (loaded) return;
    if (!options.isBrowserWeb()) return;

    const fetchFn = options.fetchFn ?? (typeof fetch === 'function' ? (input, init) => fetch(input, init) : undefined);
    if (!fetchFn) return;
    if (inflight) return inflight;

    inflight = (async () => {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      try {
        const res = await fetchFn('/config.json', {
          cache: 'no-store',
          signal: controller?.signal,
        });
        if (res.ok) {
          cached = parseRuntimeConfig(await res.json());
        }
      } catch {
        //missing config falls back to defaults
      } finally {
        if (timer !== null) clearTimeout(timer);
        loaded = true;
        inflight = null;
      }
    })();

    return inflight;
  }

  function getRuntimeConfig(): RuntimeConfig {
    return cached;
  }

  return {
    loadRuntimeConfig,
    getRuntimeConfig,
  };
}
