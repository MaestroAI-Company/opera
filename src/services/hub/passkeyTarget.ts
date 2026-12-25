export const DEFAULT_PASSKEY_RP_ID = "chat.maestroai.company";
export const DEFAULT_PASSKEY_ORIGIN = "https://chat.maestroai.company";

export type PasskeyTarget = {
  rpId: string;
  origin: string;
  baseUrl: string;
};

const DEFAULT_TARGET: PasskeyTarget = {
  rpId: DEFAULT_PASSKEY_RP_ID,
  origin: DEFAULT_PASSKEY_ORIGIN,
  baseUrl: DEFAULT_PASSKEY_ORIGIN,
};

export function resolvePasskeyTarget(
  configuredUrl?: string | null,
): PasskeyTarget {
  const trimmed = (configuredUrl ?? "").trim();
  if (!trimmed) return DEFAULT_TARGET;

  const withScheme = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    //webauthn requires https
    if (parsed.protocol !== "https:") return DEFAULT_TARGET;

    const rpId = parsed.hostname.toLowerCase();
    if (
      !rpId ||
      rpId.length > 253 ||
      rpId.includes(":") ||
      /^\d+(\.\d+){3}$/.test(rpId) ||
      !rpId.includes(".") ||
      rpId.startsWith(".") ||
      rpId.endsWith(".") ||
      rpId.startsWith("-") ||
      rpId.endsWith("-") ||
      /[^a-z0-9.-]/.test(rpId) ||
      rpId.includes("..")
    ) {
      return DEFAULT_TARGET;
    }

    const baseUrl = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, "");
    return {
      rpId,
      origin: parsed.origin,
      baseUrl,
    };
  } catch {
    return DEFAULT_TARGET;
  }
}

export function resolvePlatformPasskeyTarget(params: {
  platform: string;
  isTauri: boolean;
  windowHostname?: string;
  windowOrigin?: string;
  configuredUrl?: string | null;
}): PasskeyTarget {
  if (params.platform === "web" && !params.isTauri) {
    if (params.windowHostname && params.windowOrigin) {
      return {
        rpId: params.windowHostname,
        origin: params.windowOrigin,
        baseUrl: params.windowOrigin.replace(/\/+$/, ""),
      };
    }
    return DEFAULT_TARGET;
  }

  if (params.isTauri && params.windowHostname === "localhost") {
    const origin = params.windowOrigin || "http://localhost:8081";
    return {
      rpId: "localhost",
      origin,
      baseUrl: origin.replace(/\/+$/, ""),
    };
  }

  if (params.isTauri) {
    return resolvePasskeyTarget(params.configuredUrl);
  }

  if (params.platform === "android") {
    return resolvePasskeyTarget(params.configuredUrl);
  }

  //ios associated domains are fixed at build
  return DEFAULT_TARGET;
}
