import { useCallback, useEffect, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../constants/theme";
import ActionButton from "../components/ui/ActionButton";
import AppIcon from "../components/ui/AppIcon";
import Group from "../components/ui/Group";
import ThinkingIcon from "../components/ui/ThinkingIcon";
import { useColors, useThemedStyles } from "../hooks/useTheme";
import { useT } from "../i18n";
import {
  isLocalOrigin,
  isSafeAppIcon,
  reverseDnsMatchesOrigin,
} from "../services/hub/appIdentity";
import {
  isPasskeyCancelled,
  PasskeyService,
} from "../services/hub/PasskeyService";
import {
  HubDevice,
  HubProfile,
  PairedHub,
  SamplerHub,
} from "../services/hub/SamplerHubService";
import cancelIcon from "../../assets/icons/cancel2.svg";
import checkIcon from "../../assets/icons/check2.svg";
import errorIcon from "../../assets/icons/error2.svg";
import keyIcon from "../../assets/icons/key2.svg";
import operaIcon from "../../assets/icons/operaicon.svg";
import usbIcon from "../../assets/icons/usb2.svg";

const AUTO_CLOSE_SECONDS = 5;
const SENSITIVE_SCOPES = new Set(["sync", "secrets", "mcp"]);
const FULL_E2E_SCOPES = new Set(["sync", "secrets"]);

type ProfileCredentials = {
  profileId: string;
  profileName: string;
  profileRole: "admin" | "member";
  key: string;
};

type AuthorizePayload = {
  name: string;
  kind: string;
  appId: string | null;
  icon: string | null;
  scopes: string[];
  deviceId: string;
  port: number | null;
  origin: string | null;
  state: string;
};

type Phase =
  | "loading"
  | "connect"
  | "unlock"
  | "ready"
  | "busy"
  | "done"
  | "denied"
  | "error"
  | "invalid";

function scopeLabelKey(scope: string): string {
  switch (scope) {
    case "providers":
      return "hubQr.scope.providers";
    case "mcp_use":
      return "hubQr.scope.mcp_use";
    case "app":
      return "hubQr.scope.app";
    case "sync":
      return "hubQr.scope.sync";
    case "secrets":
      return "hubQr.scope.secrets";
    case "mcp":
      return "hubQr.scope.mcp";
    default:
      return scope;
  }
}

const fromB64Url = (val: string): Uint8Array<ArrayBuffer> => {
  const norm = val.replace(/-/g, "+").replace(/_/g, "/");
  const padded = norm + "=".repeat((4 - (norm.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

//derive isolated key per app
const deriveAppKey = async (
  masterKeyB64: string,
  appId: string,
): Promise<string> => {
  const bin = atob(masterKeyB64);
  const raw = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
  const hkdfKey = await crypto.subtle.importKey("raw", raw, "HKDF", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(new ArrayBuffer(0)),
      info: new TextEncoder().encode(`opera-app-key-1\0${appId}`),
    },
    hkdfKey,
    256,
  );
  const out = new Uint8Array(bits);
  let outBin = "";
  for (let i = 0; i < out.length; i++) outBin += String.fromCharCode(out[i]);
  return btoa(outBin);
};

const buildProfilePayload = async (
  creds: ProfileCredentials | null,
  scopes: string[],
  appId: string | null,
) => {
  if (!creds) return null;
  if (scopes.some((s) => FULL_E2E_SCOPES.has(s))) {
    return {
      id: creds.profileId,
      name: creds.profileName,
      key: creds.key,
      keyScope: "profile",
    };
  }
  if (scopes.includes("app") && appId) {
    return {
      id: creds.profileId,
      name: creds.profileName,
      key: await deriveAppKey(creds.key, appId),
      keyScope: "app",
    };
  }
  return { id: creds.profileId, name: creds.profileName };
};

const parsePayload = (): AuthorizePayload | null => {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  const raw = window.location.hash.slice(1);
  if (!raw) return null;
  try {
    const decoded = new TextDecoder().decode(fromB64Url(raw));
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    const rawPort = parsed.port;
    const p =
      typeof rawPort === "number" || typeof rawPort === "string"
        ? Number(rawPort)
        : NaN;
    const port = Number.isInteger(p) && p >= 1024 && p <= 65535 ? p : null;

    let origin: string | null = null;
    if (typeof parsed.origin === "string" && parsed.origin) {
      try {
        const u = new URL(parsed.origin);
        if (
          u.origin === parsed.origin &&
          (u.protocol === "https:" ||
            u.hostname === "localhost" ||
            u.hostname === "127.0.0.1")
        ) {
          origin = u.origin;
        }
      } catch {
        origin = null;
      }
    }
    if (port === null && origin === null) return null;

    if (typeof parsed.state !== "string" || !parsed.state) return null;
    if (typeof parsed.name !== "string" || !parsed.name.trim()) return null;
    if (typeof parsed.deviceId !== "string" || !parsed.deviceId.trim()) return null;
    const kind = typeof parsed.kind === "string" && parsed.kind.trim() ? parsed.kind.trim() : "client";
    const appId = typeof parsed.appId === "string" && parsed.appId.trim() ? parsed.appId.trim() : null;
    const icon = typeof parsed.icon === "string" && isSafeAppIcon(parsed.icon) ? parsed.icon : null;
    const rawScopes = Array.isArray(parsed.scopes) ? parsed.scopes : [];
    const scopes = Array.from(
      new Set(
        rawScopes
          .filter((s): s is string => typeof s === "string" && !!s.trim())
          .map((s) => s.trim())
          //clients can never request admin
          .filter((s) => !(kind === "client" && s === "admin")),
      ),
    );
    return {
      name: parsed.name.trim(),
      kind,
      appId,
      icon,
      scopes,
      deviceId: parsed.deviceId.trim(),
      port,
      origin,
      state: parsed.state,
    };
  } catch {
    return null;
  }
};

const reply = async (
  payload: AuthorizePayload,
  body: Record<string, unknown>,
) => {
  if (payload.origin && typeof window !== "undefined" && window.opener) {
    window.opener.postMessage(
      { type: "sampler-authorize", state: payload.state, ...body },
      payload.origin,
    );
  } else if (payload.port) {
    await fetch(`http://127.0.0.1:${payload.port}/callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state: payload.state, ...body }),
    });
  }
};

const webContextMenuProps = (
  Platform.OS === "web"
    ? {
        onContextMenu: (e: { stopPropagation: () => void }) =>
          e.stopPropagation(),
      }
    : {}
) as Record<string, unknown>;

export default function AuthorizeScreen() {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const [payload] = useState<AuthorizePayload | null>(() => parsePayload());
  const [hub, setHub] = useState<PairedHub | null>(null);
  const [creds, setCreds] = useState<ProfileCredentials | null>(null);
  const [profiles, setProfiles] = useState<HubProfile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [codeInput, setCodeInput] = useState("");
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [passkeySupported] = useState(() => PasskeyService.isSupported());
  const [selectedScopes, setSelectedScopes] = useState<string[]>(
    () => payload?.scopes ?? [],
  );
  const [phase, setPhase] = useState<Phase>(() =>
    payload ? "loading" : "invalid",
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [closeIn, setCloseIn] = useState<number>(AUTO_CLOSE_SECONDS);
  const [duplicateDevice, setDuplicateDevice] = useState<HubDevice | null>(null);

  useEffect(() => {
    if (Platform.OS === "web") document.title = "Opera";
  }, []);

  const enterProfileReady = useCallback(
    (loaded: ProfileCredentials) => {
      if (loaded.profileRole !== "admin") {
        setErrorMessage(t("hubAuth.adminRequired"));
        setPhase("error");
        return;
      }
      setCreds(loaded);
      setPhase("ready");
    },
    [t],
  );

  useEffect(() => {
    if (!payload) return;
    let active = true;
    (async () => {
      try {
        const paired = await SamplerHub.getPairedHub();
        if (!active) return;
        if (!paired) {
          setPhase("connect");
          return;
        }
        setHub(paired);
        const existing = await SamplerHub.getProfileCredentials();
        if (!active) return;
        if (existing) {
          enterProfileReady(existing);
          return;
        }
        const list = await SamplerHub.profiles(paired);
        if (!active) return;
        setProfiles(list);
        if (list.length > 0) setSelectedProfileId(list[0].id);
        setPhase(list.length > 0 ? "unlock" : "ready");
      } catch {
        if (active) setPhase("connect");
      }
    })();
    return () => {
      active = false;
    };
  }, [payload, enterProfileReady]);

  useEffect(() => {
    if (!hub || phase !== "ready" || !payload?.appId) return;
    let active = true;
    const appId = payload.appId;
    const deviceId = payload.deviceId;
    SamplerHub.devices(hub)
      .catch(() => [] as HubDevice[])
      .then((devices) => {
        if (!active) return;
        setDuplicateDevice(
          devices.find((d) => d.appId === appId && d.id !== deviceId) ?? null,
        );
      });
    return () => {
      active = false;
    };
  }, [hub, phase, payload?.appId, payload?.deviceId]);

  //close browser tab after validation or denial
  useEffect(() => {
    if ((phase !== "done" && phase !== "denied") || Platform.OS !== "web") return;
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

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  };

  const proceedAfterConnect = async (
    paired: PairedHub,
    preferredProfileId?: string,
  ) => {
    setHub(paired);
    const existing = await SamplerHub.getProfileCredentials();
    if (existing) {
      enterProfileReady(existing);
      return;
    }
    const list = await SamplerHub.profiles(paired);
    setProfiles(list);
    if (list.length > 0) {
      const preferred = preferredProfileId
        ? list.find((p) => p.id === preferredProfileId)
        : undefined;
      setSelectedProfileId((preferred ?? list[0]).id);
      setPhase("unlock");
    } else {
      setPhase("ready");
    }
  };

  const connectWithCode = async () => {
    const value = codeInput.trim();
    if (!value || connecting) return;
    setConnecting(true);
    setConnectError(null);
    try {
      const paired = await SamplerHub.pairWithCode(value);
      setCodeInput("");
      await proceedAfterConnect(paired);
    } catch {
      setConnectError(t("hubAuth.connectFailed"));
    } finally {
      setConnecting(false);
    }
  };

  const connectWithPasskey = async () => {
    if (connecting) return;
    setConnecting(true);
    setConnectError(null);
    try {
      const res = await PasskeyService.signIn();
      const paired = res.hub ?? (await SamplerHub.getPairedHub());
      if (!paired) {
        setConnectError(t("hubAuth.connectFailed"));
        return;
      }
      await proceedAfterConnect(paired, res.lockedProfile?.id);
    } catch (err) {
      if (!isPasskeyCancelled(err)) {
        setConnectError(t("hubAuth.connectFailed"));
      }
    } finally {
      setConnecting(false);
    }
  };

  const unlock = async () => {
    if (!hub || !selectedProfileId || !password || unlocking) return;
    setUnlocking(true);
    setUnlockError(null);
    try {
      await SamplerHub.unlockProfile(hub, selectedProfileId, password);
      const loaded = await SamplerHub.getProfileCredentials();
      setPassword("");
      if (loaded) {
        enterProfileReady(loaded);
      } else {
        setPhase("ready");
      }
    } catch {
      setUnlockError(t("hubAuth.unlockFailed"));
    } finally {
      setUnlocking(false);
    }
  };

  const approve = async () => {
    if (!payload || !hub || phase !== "ready") return;
    setPhase("busy");
    setErrorMessage(null);
    try {
      const authorized = await SamplerHub.authorizeDevice(
        hub,
        payload.deviceId,
        payload.name,
        payload.kind,
        payload.appId,
        selectedScopes,
        payload.icon,
      );
      if (authorized !== null) {
        await reply(payload, {
          ok: true,
          mode: "authorized",
          hub,
          scopes: authorized,
          profile: await buildProfilePayload(creds, authorized, payload.appId),
        });
      } else {
        //fallback for pinned v0.19.0 client without authorizeDevice
        const invite = await SamplerHub.invite(hub);
        await reply(payload, {
          ok: true,
          mode: "invite",
          link: invite.link,
          hub,
          scopes: selectedScopes,
          profile: await buildProfilePayload(
            creds,
            selectedScopes,
            payload.appId,
          ),
        });
      }
      setCloseIn(AUTO_CLOSE_SECONDS);
      setPhase("done");
    } catch {
      reply(payload, { ok: false, error: "failed" }).catch(() => {});
      setErrorMessage(t("hubAuth.failed"));
      setPhase("error");
    }
  };

  const deny = async () => {
    if (!payload || (phase !== "ready" && phase !== "connect" && phase !== "unlock")) return;
    setPhase("busy");
    reply(payload, { ok: false, error: "denied" }).catch(() => {});
    setCloseIn(AUTO_CLOSE_SECONDS);
    setPhase("denied");
  };

  const title =
    phase === "connect"
      ? t("hubAuth.connectTitle")
      : phase === "unlock"
        ? t("hubAuth.unlockTitle")
        : payload
          ? t("hubQr.pairTitle", { device: payload.name })
          : t("hubAuth.title");

  const appLabel = payload?.origin
    ? payload.appId
      ? `${payload.appId} (${payload.origin})`
      : payload.origin
    : (payload?.appId ?? payload?.kind ?? "");

  const help =
    phase === "loading"
      ? t("hubAuth.loading")
      : phase === "connect"
        ? t("hubAuth.connectHelp")
        : phase === "unlock"
          ? t("hubAuth.unlockHelp", { hub: hub?.name ?? "" })
          : phase === "busy"
            ? t("hubAuth.working")
            : phase === "done"
              ? closeIn > 0
                ? t("hubAuth.closing", { seconds: closeIn })
                : t("hubAuth.done")
              : phase === "denied"
                ? closeIn > 0
                  ? t("hubAuth.deniedClosing", { seconds: closeIn })
                  : t("hubAuth.denied")
                : phase === "invalid"
                  ? t("hubAuth.invalid")
                  : phase === "error"
                    ? errorMessage
                    : t("hubAuth.help", {
                        appId: appLabel,
                        hub: creds ? `${hub?.name ?? ""} · ${creds.profileName}` : hub?.name ?? "",
                      });

  const showError = phase === "error" || phase === "invalid";
  const showConsent = phase === "ready" || phase === "busy";
  const originMismatch = !!(
    payload?.origin &&
    payload.appId &&
    !isLocalOrigin(payload.origin) &&
    !reverseDnsMatchesOrigin(payload.appId, payload.origin)
  );

  return (
    <View style={styles.root}>
      <View style={styles.mark}>
        {phase === "busy" || phase === "loading" ? (
          <ThinkingIcon size={40} />
        ) : phase === "done" ? (
          <AppIcon source={checkIcon} size={36} tintColor={Colors.success} />
        ) : phase === "denied" || showError ? (
          <AppIcon source={errorIcon} size={36} tintColor={Colors.error} />
        ) : showConsent && payload?.icon ? (
          <View style={styles.appIconTile}>
            <Image
              source={{ uri: payload.icon }}
              style={styles.appIconImage}
              resizeMode="contain"
            />
          </View>
        ) : (
          <AppIcon source={operaIcon} size={40} tintColor={Colors.primary} />
        )}
      </View>

      <Text style={styles.title}>{title}</Text>

      {!!help && (
        <Text style={[styles.help, showError && styles.helpError]}>{help}</Text>
      )}

      {phase === "connect" && (
        <View style={styles.card}>
          <TextInput
            style={styles.passwordInput}
            placeholder={t("hubAuth.codePlaceholder")}
            placeholderTextColor={Colors.textMuted}
            autoCapitalize="characters"
            autoCorrect={false}
            value={codeInput}
            onChangeText={setCodeInput}
            onSubmitEditing={connectWithCode}
            {...webContextMenuProps}
          />
          {!!connectError && (
            <Text style={[styles.help, styles.helpError]}>{connectError}</Text>
          )}
          <View style={styles.actions}>
            <Group
              style={[
                styles.highlightGroup,
                (connecting || !codeInput.trim()) &&
                  styles.highlightGroupDisabled,
              ]}
            >
              <ActionButton
                icon={checkIcon}
                label={t("hubAuth.connect")}
                variant="highlight"
                disabled={connecting || !codeInput.trim()}
                onPress={connectWithCode}
              />
            </Group>
            {passkeySupported && (
              <Group style={styles.actionGroup}>
                <ActionButton
                  icon={usbIcon}
                  label={t("hubAuth.connectPasskey")}
                  disabled={connecting}
                  onPress={connectWithPasskey}
                />
              </Group>
            )}
            <Group style={styles.actionGroup}>
              <ActionButton
                icon={cancelIcon}
                label={t("hubQr.deny")}
                disabled={connecting}
                onPress={deny}
              />
            </Group>
          </View>
        </View>
      )}

      {phase === "unlock" && (
        <View style={styles.card}>
          {profiles.length > 1 && (
            <View style={styles.scopeList}>
              {profiles.map((p) => {
                const selected = selectedProfileId === p.id;
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => setSelectedProfileId(p.id)}
                    style={[styles.scopeRow, selected && styles.scopeRowChecked]}
                  >
                    <View
                      style={[
                        styles.scopeCheck,
                        selected && styles.scopeCheckActive,
                      ]}
                    />
                    <View style={styles.scopeText}>
                      <Text style={styles.scopeName}>{p.name}</Text>
                      <Text style={styles.scopeDesc}>{p.role}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
          <TextInput
            style={styles.passwordInput}
            placeholder={t("hubAuth.passwordPlaceholder")}
            placeholderTextColor={Colors.textMuted}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            onSubmitEditing={unlock}
            {...webContextMenuProps}
          />
          {!!unlockError && (
            <Text style={[styles.help, styles.helpError]}>{unlockError}</Text>
          )}
          <View style={styles.actions}>
            <Group style={styles.actionGroup}>
              <ActionButton
                icon={cancelIcon}
                label={t("hubQr.deny")}
                disabled={unlocking}
                onPress={deny}
              />
            </Group>
            <Group
              style={[
                styles.highlightGroup,
                (unlocking || !password || !selectedProfileId) &&
                  styles.highlightGroupDisabled,
              ]}
            >
              <ActionButton
                icon={keyIcon}
                label={t("hubAuth.unlock")}
                variant="highlight"
                disabled={unlocking || !password || !selectedProfileId}
                onPress={unlock}
              />
            </Group>
          </View>
        </View>
      )}

      {showConsent && payload && (
        <View style={styles.card}>
          {!!payload.origin && (
            <View style={styles.originPill}>
              <Text style={styles.originText} numberOfLines={1}>
                {payload.origin}
              </Text>
            </View>
          )}
          {originMismatch && (
            <View style={styles.warningCard}>
              <Text style={styles.warningText}>
                {t("hubAuth.originMismatch", {
                  origin: payload.origin!,
                  appId: payload.appId!,
                })}
              </Text>
            </View>
          )}
          {duplicateDevice && (
            <View style={styles.warningCard}>
              <Text style={styles.warningText}>
                {t("hubAuth.duplicateAppId", {
                  device: duplicateDevice.name,
                  appId: payload.appId!,
                })}
              </Text>
            </View>
          )}
          <View style={styles.scopeList}>
            {payload.scopes.map((scope) => {
              const checked = selectedScopes.includes(scope);
              const sensitive = SENSITIVE_SCOPES.has(scope);
              const key = scopeLabelKey(scope);
              const label =
                key === scope ? scope : t(key as Parameters<typeof t>[0]);
              return (
                <Pressable
                  key={scope}
                  disabled={phase === "busy"}
                  onPress={() => toggleScope(scope)}
                  style={[
                    styles.scopeRow,
                    checked && styles.scopeRowChecked,
                    sensitive && checked && styles.scopeRowSensitive,
                  ]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                >
                  <View
                    style={[
                      styles.scopeCheck,
                      checked && styles.scopeCheckActive,
                    ]}
                  />
                  <View style={styles.scopeText}>
                    <Text style={styles.scopeName}>{scope}</Text>
                    <Text style={styles.scopeDesc}>{label}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.actions}>
            <Group style={styles.actionGroup}>
              <ActionButton
                icon={cancelIcon}
                label={t("hubQr.deny")}
                disabled={phase === "busy"}
                onPress={deny}
              />
            </Group>
            <Group
              style={[
                styles.highlightGroup,
                (phase === "busy" || selectedScopes.length === 0) &&
                  styles.highlightGroupDisabled,
              ]}
            >
              <ActionButton
                icon={checkIcon}
                label={t("hubQr.confirm")}
                variant="highlight"
                disabled={phase === "busy" || selectedScopes.length === 0}
                onPress={approve}
              />
            </Group>
          </View>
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
      minHeight: 48,
      justifyContent: "center",
      alignItems: "center",
      marginBottom: Spacing.xl2,
    },
    appIconTile: {
      width: 48,
      height: 48,
      borderRadius: Radius.xxl,
      borderWidth: 2,
      borderColor: Colors.border,
      backgroundColor: Colors.surface,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    appIconImage: {
      width: "100%",
      height: "100%",
    },
    originPill: {
      alignSelf: "center",
      backgroundColor: Colors.surfaceSubtle,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      paddingHorizontal: Spacing.lg2,
      paddingVertical: Spacing.xs,
      marginBottom: Spacing.md,
    },
    originText: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.caption,
      color: Colors.textSecondary,
    },
    warningCard: {
      borderWidth: 2,
      borderColor: Colors.error,
      backgroundColor: Colors.surfaceSubtle,
      borderRadius: Radius.xxl,
      padding: Spacing.md,
      marginBottom: Spacing.md,
    },
    warningText: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.bodyMd,
      color: Colors.textPrimary,
      lineHeight: 20,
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
      maxWidth: 440,
      marginTop: Spacing.md,
    },
    helpError: {
      color: Colors.error,
    },
    card: {
      width: "100%",
      maxWidth: 420,
      marginTop: Spacing.xxl2,
    },
    scopeList: {
      gap: Spacing.sm,
    },
    scopeRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.md,
      padding: Spacing.md,
      borderRadius: Radius.xxl,
      borderWidth: 2,
      borderColor: Colors.border,
      backgroundColor: Colors.surfaceSubtle,
    },
    scopeRowChecked: {
      borderColor: Colors.textPrimary,
      backgroundColor: Colors.surface,
    },
    scopeRowSensitive: {
      borderColor: Colors.error,
    },
    scopeCheck: {
      width: Spacing.xl2,
      height: Spacing.xl2,
      borderRadius: Radius.sm,
      borderWidth: 2,
      borderColor: Colors.textMuted,
    },
    scopeCheckActive: {
      borderColor: Colors.primary,
      backgroundColor: Colors.primary,
    },
    scopeText: {
      flex: 1,
    },
    scopeName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.bodyMd,
      color: Colors.textPrimary,
    },
    scopeDesc: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.textMuted,
    },
    actions: {
      marginTop: Spacing.xl2,
      gap: Spacing.md,
    },
    actionGroup: {
      borderWidth: 2,
    },
    highlightGroup: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    highlightGroupDisabled: {
      opacity: 0.5,
    },
    passwordInput: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
      backgroundColor: Colors.surface,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      paddingHorizontal: Spacing.xl2,
      paddingVertical: Spacing.lg2,
      marginTop: Spacing.md,
    },
  });
