import * as Device from "expo-device";
import { NativeModules, Platform } from "react-native";
import { Settings } from "../settings/SettingsService";
import { isBetaBuild } from "../updates/webBeta";
import {
  DEFAULT_PASSKEY_ORIGIN,
  DEFAULT_PASSKEY_RP_ID,
  resolvePlatformPasskeyTarget,
} from "./passkeyTarget";
import {
  HubPasskey,
  HubProfile,
  PairedHub,
  SamplerHub,
} from "./SamplerHubService";

export { DEFAULT_PASSKEY_ORIGIN, DEFAULT_PASSKEY_RP_ID };

const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const isBrowser = Platform.OS === "web" && !isTauri;

function currentTarget() {
  return resolvePlatformPasskeyTarget({
    platform: Platform.OS,
    isTauri,
    windowHostname:
      typeof window !== "undefined" ? window.location?.hostname : undefined,
    windowOrigin:
      typeof window !== "undefined" ? window.location?.origin : undefined,
    configuredUrl: Settings.getCached().operaInstanceUrl,
    isBeta: isBetaBuild(),
  });
}

export type PasskeyTransportKind = "device" | "phone" | "securityKey";

type CreateCeremonyResult = {
  credentialId: string;
  alg: number;
  publicKey: string;
  rpId: string;
  origin: string;
  prfOutput?: string | null;
  transports?: string[];
};

type GetCeremonyResult = {
  credentialId: string;
  userHandle: string;
  authenticatorData: string;
  clientDataJson: string;
  signature: string;
  prfOutput?: string | null;
};

function toBase64Url(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const mod = padded.length % 4;
  const binary = atob(mod ? padded + "=".repeat(4 - mod) : padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function readPrf(credential: PublicKeyCredential): string | null {
  const ext = credential.getClientExtensionResults() as {
    prf?: { results?: { first?: ArrayBuffer } };
  };
  const first = ext?.prf?.results?.first;
  return first ? toBase64Url(first) : null;
}

function randomChallenge(): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(32));
  crypto.getRandomValues(bytes);
  return bytes;
}

async function defaultLabel(): Promise<string> {
  if (isTauri) {
    const core = await import("@tauri-apps/api/core");
    const name = await core.invoke<string>("hub_computer_name").catch(() => "");
    return name || "Opera Desktop";
  }
  if (isBrowser) {
    return Device.osName ? `Opera Web (${Device.osName})` : "Opera Web";
  }
  return Device.deviceName ?? Device.modelName ?? "Opera";
}

async function tauriCeremony<T>(
  mode: "create" | "get",
  baseUrl: string,
  options: Record<string, unknown>,
): Promise<T> {
  const core = await import("@tauri-apps/api/core");
  return core.invoke<T>("hub_passkey_ceremony", {
    mode,
    baseUrl,
    options,
  });
}

async function browserCreate(
  hubName: string,
  profile: HubProfile,
  userHandle: string,
  prfSalt: string,
  excludeIds: string[],
): Promise<CreateCeremonyResult> {
  const { rpId, origin } = currentTarget();
  const credential = (await navigator.credentials.create({
    publicKey: {
      rp: { name: "Opera", id: rpId },
      user: {
        id: fromBase64Url(userHandle),
        name: `${profile.name} · ${hubName}`,
        displayName: `${profile.name} · ${hubName}`,
      },
      challenge: randomChallenge(),
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -8 },
        { type: "public-key", alg: -257 },
      ],
      excludeCredentials: excludeIds.map((id) => ({
        type: "public-key" as const,
        id: fromBase64Url(id),
      })),
      authenticatorSelection: {
        residentKey: "required",
        requireResidentKey: true,
        userVerification: "required",
      },
      attestation: "none",
      extensions: {
        prf: { eval: { first: fromBase64Url(prfSalt) } },
      } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("passkey creation cancelled");
  const response = credential.response as AuthenticatorAttestationResponse;
  const spki = response.getPublicKey?.();
  if (!spki) throw new Error("browser did not expose public key");
  return {
    credentialId: credential.id,
    alg: response.getPublicKeyAlgorithm?.() ?? -7,
    publicKey: toBase64Url(spki),
    rpId,
    origin,
    prfOutput: readPrf(credential),
    transports: response.getTransports?.() ?? [],
  };
}

function classifyTransport(transports?: string[]): PasskeyTransportKind {
  const list = transports ?? [];
  const hasHybrid = list.includes("hybrid");
  const hasInternal = list.includes("internal");
  const hasExternal = list.some(
    (v) => v === "usb" || v === "nfc" || v === "ble",
  );
  if (hasExternal && !hasInternal && !hasHybrid) return "securityKey";
  if (
    hasHybrid &&
    (!hasInternal ||
      (isBrowser && (Device.osName === "Windows" || Device.osName === "Linux")))
  ) {
    return "phone";
  }
  return "device";
}

async function browserGet(
  challenge: string,
  prfSalt: string,
): Promise<GetCeremonyResult> {
  const credential = (await navigator.credentials.get({
    publicKey: {
      rpId: currentTarget().rpId,
      challenge: fromBase64Url(challenge),
      userVerification: "required",
      extensions: {
        prf: { eval: { first: fromBase64Url(prfSalt) } },
      } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!credential) throw new Error("passkey sign-in cancelled");
  const response = credential.response as AuthenticatorAssertionResponse;
  if (!response.userHandle) throw new Error("passkey is missing hub info");
  return {
    credentialId: credential.id,
    userHandle: toBase64Url(response.userHandle),
    authenticatorData: toBase64Url(response.authenticatorData),
    clientDataJson: toBase64Url(response.clientDataJSON),
    signature: toBase64Url(response.signature),
    prfOutput: readPrf(credential),
  };
}

export function isPasskeyCancelled(error: unknown): boolean {
  const name = (error as { name?: string })?.name ?? "";
  const message =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown })?.message === "string"
        ? (error as { message: string }).message
        : String(error);
  return (
    name === "NotAllowedError" ||
    name === "AbortError" ||
    /cancel(l)?ed|notallowed|aborted/i.test(message)
  );
}

export function isPasskeyAlreadyRegistered(error: unknown): boolean {
  const name = (error as { name?: string })?.name ?? "";
  const message =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown })?.message === "string"
        ? (error as { message: string }).message
        : String(error);
  return (
    name === "InvalidStateError" ||
    /InvalidStateError|already registered/i.test(message)
  );
}

class PasskeyServiceImpl {
  isSupported(): boolean {
    if (!SamplerHub.canUsePasskeys()) return false;
    if (isBrowser) {
      return (
        typeof window !== "undefined" &&
        typeof window.PublicKeyCredential !== "undefined" &&
        !!navigator.credentials
      );
    }
    if (isTauri) return true;
    return !!NativeModules.SamplerHubModule?.passkeyCreate;
  }

  async register(
    hub: PairedHub,
    profile: HubProfile,
    options?: {
      label?: string;
      existing?: HubPasskey[];
      fallbackLabels?: { phone: string; securityKey: string };
    },
  ): Promise<{ passkey: HubPasskey; transport: PasskeyTransportKind }> {
    const prep = await SamplerHub.passkeyPrepareAdd(hub);
    const target = currentTarget();
    const rpId = target.rpId;
    const known =
      options?.existing ?? (await SamplerHub.passkeys(hub).catch(() => []));
    const excludeIds = known.filter((pk) => pk.rpId === rpId).map((pk) => pk.id);
    let result: CreateCeremonyResult;
    if (isBrowser) {
      result = await browserCreate(
        hub.name,
        profile,
        prep.userHandle,
        prep.prfSalt,
        excludeIds,
      );
    } else if (isTauri) {
      result = await tauriCeremony<CreateCeremonyResult>(
        "create",
        target.baseUrl,
        {
          rpId,
          userHandle: prep.userHandle,
          userName: `${profile.name} · ${hub.name}`,
          prfSalt: prep.prfSalt,
          excludeIds,
        },
      );
    } else {
      result = await NativeModules.SamplerHubModule.passkeyCreate(
        rpId,
        prep.userHandle,
        `${profile.name} · ${hub.name}`,
        prep.prfSalt,
        excludeIds,
      ).catch((error: unknown) => {
        if (!isPasskeyCancelled(error) && !isPasskeyAlreadyRegistered(error)) {
          console.warn("[Passkey] create failed:", error);
        }
        throw error;
      });
    }
    const transport = classifyTransport(result.transports);
    const resolvedLabel =
      options?.label?.trim() ||
      (transport === "phone"
        ? options?.fallbackLabels?.phone || "Phone"
        : transport === "securityKey"
          ? options?.fallbackLabels?.securityKey || "Security key"
          : await defaultLabel());
    const passkey = await SamplerHub.passkeyAdd(hub, {
      credentialId: result.credentialId,
      label: resolvedLabel,
      alg: result.alg,
      publicKey: result.publicKey,
      rpId: result.rpId,
      origin: result.origin,
      prfOutput: result.prfOutput ?? null,
    });
    return { passkey, transport };
  }

  async signIn(
    relayOverride?: string | null,
  ): Promise<{
    hub?: PairedHub;
    profile?: HubProfile;
    lockedProfile?: HubProfile | null;
  }> {
    const prep = await SamplerHub.passkeyPrepareLogin();
    const target = currentTarget();
    const runGet = async (challenge: string): Promise<GetCeremonyResult> => {
      if (isBrowser) return browserGet(challenge, prep.prfSalt);
      if (isTauri) {
        return tauriCeremony<GetCeremonyResult>("get", target.baseUrl, {
          rpId: target.rpId,
          challenge,
          prfSalt: prep.prfSalt,
        });
      }
      return NativeModules.SamplerHubModule.passkeyGet(
        target.rpId,
        challenge,
        prep.prfSalt,
      ).catch((error: unknown) => {
        if (!isPasskeyCancelled(error)) {
          console.warn("[Passkey] sign-in failed:", error);
        }
        throw error;
      });
    };

    const first = await runGet(prep.challenge);
    const res = await SamplerHub.passkeySignIn(
      {
        credentialId: first.credentialId,
        userHandle: first.userHandle,
        authenticatorData: first.authenticatorData,
        clientDataJson: first.clientDataJson,
        signature: first.signature,
        timestamp: prep.timestamp,
        nonce: prep.nonce,
        prfOutput: first.prfOutput ?? null,
      },
      relayOverride,
    );
    if (!res.retryChallenge) return res;

    //retry once with hub challenge on clock skew
    const second = await runGet(res.retryChallenge);
    return SamplerHub.passkeySignIn(
      {
        credentialId: second.credentialId,
        userHandle: second.userHandle,
        authenticatorData: second.authenticatorData,
        clientDataJson: second.clientDataJson,
        signature: second.signature,
        timestamp: null,
        nonce: null,
        prfOutput: second.prfOutput ?? null,
      },
      relayOverride,
    );
  }
}

export const PasskeyService = new PasskeyServiceImpl();
