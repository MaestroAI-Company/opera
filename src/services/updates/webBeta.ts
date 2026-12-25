export const PROD_WEB_HOST = "chat.maestroai.company";
export const BETA_WEB_HOST = "beta.chat.maestroai.company";
export const PROD_INSTANCE_URL = `https://${PROD_WEB_HOST}/`;
export const BETA_INSTANCE_URL = `https://${BETA_WEB_HOST}/`;
export const BETA_COOKIE_NAME = "opera_beta";
export const BETA_COOKIE_DOMAIN = ".chat.maestroai.company";
const BETA_COOKIE_MAX_AGE_S = 365 * 24 * 60 * 60;

export function isOfficialWebHost(hostname?: string | null): boolean {
  const host = (hostname ?? "").toLowerCase();
  return host === PROD_WEB_HOST || host === BETA_WEB_HOST;
}

export function isBetaWebHost(hostname?: string | null): boolean {
  return (hostname ?? "").toLowerCase() === BETA_WEB_HOST;
}

export function isBetaBuild(): boolean {
  const tag = process.env.EXPO_PUBLIC_RELEASE_TAG ?? "";
  return /-beta/i.test(tag);
}

export function defaultOperaInstanceUrl(): string {
  return isBetaBuild() ? BETA_INSTANCE_URL : PROD_INSTANCE_URL;
}

export function readWebBetaCookie(cookieStr?: string): boolean | null {
  const source =
    cookieStr ?? (typeof document !== "undefined" ? document.cookie : "");
  for (const part of source.split(";")) {
    const [rawName, ...rest] = part.split("=");
    if (rawName?.trim() === BETA_COOKIE_NAME) {
      const value = rest.join("=").trim().toLowerCase();
      if (value === "true" || value === "1") return true;
      if (value === "false" || value === "0") return false;
    }
  }
  return null;
}

export function writeWebBetaCookie(enabled: boolean): void {
  if (typeof document === "undefined") return;
  document.cookie = `${BETA_COOKIE_NAME}=${enabled ? "true" : "false"}; domain=${BETA_COOKIE_DOMAIN}; path=/; max-age=${BETA_COOKIE_MAX_AGE_S}; SameSite=Lax; Secure`;
}

//redirects between prod and beta keeping path query and hash
export function resolveWebBetaRedirect(
  href: string,
  cookieStr: string,
): string | null {
  try {
    const url = new URL(href);
    const host = url.hostname.toLowerCase();
    if (!isOfficialWebHost(host)) return null;
    const pref = readWebBetaCookie(cookieStr);
    if (pref === null) return null;
    const targetHost = pref ? BETA_WEB_HOST : PROD_WEB_HOST;
    if (host === targetHost) return null;
    url.hostname = targetHost;
    url.protocol = "https:";
    return url.toString();
  } catch {
    return null;
  }
}

export function applyWebBetaRedirect(): boolean {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    !window.location?.href ||
    "__TAURI_INTERNALS__" in window
  ) {
    return false;
  }
  const target = resolveWebBetaRedirect(window.location.href, document.cookie);
  if (!target) return false;
  window.location.replace(target);
  return true;
}

export function switchWebBetaChannel(enabled: boolean): void {
  writeWebBetaCookie(enabled);
  if (
    typeof window === "undefined" ||
    !window.location?.href ||
    "__TAURI_INTERNALS__" in window
  ) {
    return;
  }
  const targetHost = enabled ? BETA_WEB_HOST : PROD_WEB_HOST;
  if (window.location.hostname.toLowerCase() === targetHost) return;
  const url = new URL(window.location.href);
  url.hostname = targetHost;
  url.protocol = "https:";
  window.location.replace(url.toString());
}
