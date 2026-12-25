const MAX_APP_ICON_CHARS = 24000;
const APP_ICON_RE = /^data:image\/(?:png|webp);base64,[A-Za-z0-9+/]+=*$/;

//only inline png or webp data uris
export function isSafeAppIcon(icon?: string | null): icon is string {
  return (
    typeof icon === "string" &&
    icon.length <= MAX_APP_ICON_CHARS &&
    APP_ICON_RE.test(icon)
  );
}

export function isLocalOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1";
  } catch {
    return false;
  }
}

//matches reverse dns app id to origin host
export function reverseDnsMatchesOrigin(appId: string, origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    const parts = appId.toLowerCase().split(".").filter(Boolean);
    if (parts.length < 2) return false;
    const domain = `${parts[1]}.${parts[0]}`;
    return host === domain || host.endsWith(`.${domain}`);
  } catch {
    return false;
  }
}
