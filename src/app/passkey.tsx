import { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import {
  Fonts,
  FontSizes,
  Spacing,
  ThemeColors,
} from "../../constants/theme";
import ActionButton from "../components/ui/ActionButton";
import AppIcon from "../components/ui/AppIcon";
import Group from "../components/ui/Group";
import ThinkingIcon from "../components/ui/ThinkingIcon";
import { useColors, useThemedStyles } from "../hooks/useTheme";
import { useT } from "../i18n";
import checkIcon from "../../assets/icons/check2.svg";
import errorIcon from "../../assets/icons/error2.svg";
import keyIcon from "../../assets/icons/key2.svg";
import operaIcon from "../../assets/icons/operaicon.svg";

const AUTO_CLOSE_SECONDS = 5;

type CeremonyPayload = {
  mode: "create" | "get";
  port: number;
  state: string;
  options?: Record<string, unknown>;
};

type Phase = "ready" | "busy" | "done" | "error" | "invalid";

const toB64Url = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromB64Url = (val: string): Uint8Array<ArrayBuffer> => {
  const norm = val.replace(/-/g, "+").replace(/_/g, "/");
  const padded = norm + "=".repeat((4 - (norm.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const readPrf = (cred: PublicKeyCredential): string | null => {
  const ext = cred.getClientExtensionResults?.() as
    | { prf?: { results?: { first?: ArrayBuffer } } }
    | undefined;
  const first = ext?.prf?.results?.first;
  return first ? toB64Url(first) : null;
};

const parsePayload = (): CeremonyPayload | null => {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  const raw = window.location.hash.slice(1);
  if (!raw) return null;
  try {
    const decoded = new TextDecoder().decode(fromB64Url(raw));
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    const port = Number(parsed.port);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) return null;
    if (parsed.mode !== "create" && parsed.mode !== "get") return null;
    if (typeof parsed.state !== "string") return null;
    return {
      mode: parsed.mode,
      port,
      state: parsed.state,
      options:
        parsed.options && typeof parsed.options === "object"
          ? (parsed.options as Record<string, unknown>)
          : undefined,
    };
  } catch {
    return null;
  }
};

const reply = async (
  payload: CeremonyPayload,
  body: Record<string, unknown>,
) => {
  await fetch(`http://127.0.0.1:${payload.port}/callback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ state: payload.state, ...body }),
  });
};

export default function PasskeyCeremonyScreen() {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const [payload] = useState<CeremonyPayload | null>(() => parsePayload());
  const [phase, setPhase] = useState<Phase>(() =>
    payload ? "ready" : "invalid",
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [closeIn, setCloseIn] = useState<number>(AUTO_CLOSE_SECONDS);

  useEffect(() => {
    if (Platform.OS === "web") document.title = "Opera";
  }, []);

  //close browser tab after validation
  useEffect(() => {
    if (phase !== "done" || Platform.OS !== "web") return;
    let remaining = AUTO_CLOSE_SECONDS;
    const timer = setInterval(() => {
      remaining -= 1;
      setCloseIn(remaining);
      if (remaining <= 0) {
        clearInterval(timer);
        window.close();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [phase]);

  const run = async () => {
    if (!payload || phase === "busy" || Platform.OS !== "web") return;
    setPhase("busy");
    setErrorMessage(null);
    try {
      const opts = (payload.options ?? {}) as Record<string, any>;
      const rpId = String(opts.rpId || window.location.hostname);
      let data: Record<string, unknown>;

      if (payload.mode === "create") {
        const challenge = new Uint8Array(new ArrayBuffer(32));
        crypto.getRandomValues(challenge);
        const cred = (await navigator.credentials.create({
          publicKey: {
            rp: { name: "Opera", id: rpId },
            user: {
              id: fromB64Url(String(opts.userHandle ?? "")),
              name: String(opts.userName ?? ""),
              displayName: String(opts.userName ?? ""),
            },
            challenge,
            pubKeyCredParams: [
              { type: "public-key", alg: -7 },
              { type: "public-key", alg: -8 },
              { type: "public-key", alg: -257 },
            ],
            excludeCredentials: ((opts.excludeIds as string[]) || []).map(
              (id) => ({
                type: "public-key" as const,
                id: fromB64Url(id),
              }),
            ),
            authenticatorSelection: {
              residentKey: "required",
              requireResidentKey: true,
              userVerification: "required",
            },
            attestation: "none",
            extensions: {
              prf: { eval: { first: fromB64Url(String(opts.prfSalt ?? "")) } },
            } as AuthenticationExtensionsClientInputs,
          },
        })) as PublicKeyCredential | null;
        if (!cred) throw new Error("Passkey creation returned empty result.");
        const response = cred.response as AuthenticatorAttestationResponse;
        const spki = response.getPublicKey?.();
        if (!spki) throw new Error("Browser did not expose public key.");
        data = {
          credentialId: cred.id,
          alg: response.getPublicKeyAlgorithm?.() ?? -7,
          publicKey: toB64Url(spki),
          rpId,
          origin: window.location.origin,
          prfOutput: readPrf(cred),
          transports: response.getTransports?.() ?? [],
        };
      } else {
        const cred = (await navigator.credentials.get({
          publicKey: {
            rpId,
            challenge: fromB64Url(String(opts.challenge ?? "")),
            userVerification: "required",
            extensions: {
              prf: { eval: { first: fromB64Url(String(opts.prfSalt ?? "")) } },
            } as AuthenticationExtensionsClientInputs,
          },
        })) as PublicKeyCredential | null;
        if (!cred) throw new Error("Passkey sign-in returned empty result.");
        const response = cred.response as AuthenticatorAssertionResponse;
        if (!response.userHandle) {
          throw new Error("Passkey is missing hub info.");
        }
        data = {
          credentialId: cred.id,
          userHandle: toB64Url(response.userHandle),
          authenticatorData: toB64Url(response.authenticatorData),
          clientDataJson: toB64Url(response.clientDataJSON),
          signature: toB64Url(response.signature),
          prfOutput: readPrf(cred),
        };
      }

      await reply(payload, { ok: true, data });
      setCloseIn(AUTO_CLOSE_SECONDS);
      setPhase("done");
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      const rawMessage = err instanceof Error ? err.message : String(err);
      const code =
        name === "InvalidStateError"
          ? "InvalidStateError"
          : name === "NotAllowedError"
            ? "NotAllowedError"
            : rawMessage;
      //release desktop listener on failure
      reply(payload, { ok: false, error: code }).catch(() => {});
      const friendly =
        name === "InvalidStateError"
          ? t("hubPasskey.alreadyExists")
          : name === "NotAllowedError" || name === "AbortError"
            ? t("hubPasskey.ceremonyCancelled")
            : t("hubPasskey.ceremonyFailed");
      setErrorMessage(friendly);
      setPhase("error");
    }
  };

  const title =
    payload?.mode === "create"
      ? t("hubPasskey.add")
      : payload?.mode === "get"
        ? t("hubPasskey.signIn")
        : t("hubPasskey.title");

  const help =
    phase === "busy"
      ? t("hubPasskey.ceremonyWaiting")
      : phase === "done"
        ? closeIn > 0
          ? t("hubPasskey.ceremonyClosing", { seconds: closeIn })
          : t("hubPasskey.ceremonyDone")
        : phase === "invalid"
          ? t("hubPasskey.ceremonyInvalid")
          : phase === "error"
            ? errorMessage
            : payload?.mode === "create"
              ? t("hubPasskey.ceremonyCreateHelp")
              : t("hubPasskey.ceremonyGetHelp");

  const showError = phase === "error" || phase === "invalid";
  const showAction = phase === "ready" || phase === "busy";

  return (
    <View style={styles.root}>
      <View style={styles.mark}>
        {phase === "busy" ? (
          <ThinkingIcon size={40} />
        ) : phase === "done" ? (
          <AppIcon source={checkIcon} size={36} tintColor={Colors.success} />
        ) : showError ? (
          <AppIcon source={errorIcon} size={36} tintColor={Colors.error} />
        ) : (
          <AppIcon source={operaIcon} size={40} tintColor={Colors.primary} />
        )}
      </View>

      <Text style={styles.title}>{title}</Text>

      {!!help && (
        <Text style={[styles.help, showError && styles.helpError]}>{help}</Text>
      )}

      {showAction && (
        <View style={styles.action}>
          <Group
            style={[
              styles.highlightGroup,
              phase === "busy" && styles.highlightGroupDisabled,
            ]}
          >
            <ActionButton
              icon={keyIcon}
              label={t("hubPasskey.ceremonyContinue")}
              variant="highlight"
              disabled={phase === "busy"}
              onPress={run}
            />
          </Group>
        </View>
      )}
    </View>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: Colors.background,
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: Spacing.xxl2,
    },
    mark: {
      height: 44,
      justifyContent: "center",
      alignItems: "center",
      marginBottom: Spacing.xl2,
    },
    title: {
      fontSize: FontSizes.displayLg,
      fontFamily: Fonts.display,
      color: Colors.textPrimary,
      textAlign: "center",
    },
    help: {
      fontSize: FontSizes.bodyMd,
      fontFamily: Fonts.body,
      color: Colors.textMuted,
      lineHeight: 20,
      textAlign: "center",
      maxWidth: 420,
      marginTop: Spacing.md,
    },
    helpError: {
      color: Colors.error,
    },
    action: {
      width: "100%",
      maxWidth: 260,
      marginTop: Spacing.xxl2,
    },
    highlightGroup: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    highlightGroupDisabled: {
      opacity: 0.5,
    },
  });
