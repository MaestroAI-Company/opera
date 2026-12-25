import * as Clipboard from "expo-clipboard";
import { useCallback, useEffect, useRef, useState } from "react";
import { Image, Pressable, StyleProp, StyleSheet, Text, TextStyle, View } from "react-native";
import { SvgXml } from "react-native-svg";
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import { getHubLabel } from "../../services/ai/providers/sources";
import { isSafeAppIcon } from "../../services/hub/appIdentity";
import {
  HubDevice,
  HubInvite,
  LinkJoining,
  PairedHub,
  PendingPair,
  SamplerHub,
} from "../../services/hub/SamplerHubService";
import ActionButton from "../ui/ActionButton";
import Group from "../ui/Group";
import Skeleton from "../ui/Skeleton";
import DrawerSheet, { SheetScrollView } from "./DrawerSheet";

import cancelIcon from "../../../assets/icons/cancel2.svg";
import checkIcon from "../../../assets/icons/check2.svg";
import copyIcon from "../../../assets/icons/copy2.svg";
import reloadIcon from "../../../assets/icons/reload2.svg";

const DESKTOP_CARD_WIDTH = 720;
const HORIZONTAL_QR_WIDTH = 300;
const COPIED_NOTICE_MS = 2000;
const PAIR_WATCH_GRACE_MS = 5000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const DEFAULT_CODE_MASK = "XXXX-XXXX";
const CODE_SCRAMBLE_MS = 60;
const CODE_REVEAL_MS = 120;

function scrambleTemplate(template: string): string {
  let out = "";
  for (let i = 0; i < template.length; i++) {
    const ch = template[i];
    out +=
      ch === "-" || ch === " "
        ? ch
        : CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

const SENSITIVE_SCOPES = new Set(["sync", "secrets", "mcp"]);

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

//cycles characters while loading then reveals the code left to right
function ScramblingCode({
  code,
  style,
  loadingStyle,
}: {
  code: string | null;
  style?: StyleProp<TextStyle>;
  loadingStyle?: StyleProp<TextStyle>;
}) {
  const [revealed, setRevealed] = useState(0);
  const [prevCode, setPrevCode] = useState(code);
  const [scramble, setScramble] = useState(() =>
    scrambleTemplate(code ?? DEFAULT_CODE_MASK),
  );

  if (code !== prevCode) {
    setPrevCode(code);
    setRevealed(0);
    setScramble(scrambleTemplate(code ?? DEFAULT_CODE_MASK));
  }

  const done = code !== null && revealed >= code.length;

  useEffect(() => {
    if (done) return;
    const template = code ?? DEFAULT_CODE_MASK;
    const id = setInterval(
      () => setScramble(scrambleTemplate(template)),
      CODE_SCRAMBLE_MS,
    );
    return () => clearInterval(id);
  }, [code, done]);

  useEffect(() => {
    if (code === null || done) return;
    const ch = code[revealed];
    const delay = ch === "-" || ch === " " ? 0 : CODE_REVEAL_MS;
    const id = setTimeout(() => setRevealed((n) => n + 1), delay);
    return () => clearTimeout(id);
  }, [code, revealed, done]);

  if (done) {
    return (
      <Text style={style} selectable>
        {code}
      </Text>
    );
  }

  if (code === null) {
    return <Text style={[style, loadingStyle]}>{scramble}</Text>;
  }

  return (
    <Text style={style}>
      {code.slice(0, revealed)}
      <Text style={loadingStyle}>{scramble.slice(revealed)}</Text>
    </Text>
  );
}

type HubQrSheetProps = {
  visible: boolean;
  onClose: () => void;
  hub: PairedHub | null;
  //link adds a device of this profile, invite anyone
  mode?: "invite" | "link";
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//one time code and qr from the hub
export default function HubQrSheet({
  visible,
  onClose,
  hub,
  mode = "invite",
  isLargeScreen = false,
  isDesktop = false,
}: HubQrSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  //keep last mode while sheet animates out
  const [shownMode, setShownMode] = useState(mode);
  if (visible && mode !== shownMode) {
    setShownMode(mode);
  }

  return (
    <DrawerSheet
      visible={visible}
      onClose={onClose}
      title="QR-Code"
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      sheetStyle={[styles.sheet]}
      desktopStyle={styles.desktopCard}
    >
      <SheetScrollView contentContainerStyle={styles.content}>
        <HubQrContent
          active={visible}
          onClose={onClose}
          hub={hub}
          mode={shownMode}
          horizontal={isLargeScreen || isDesktop}
        />
      </SheetScrollView>
    </DrawerSheet>
  );
}

type HubQrContentProps = {
  active: boolean;
  onClose: () => void;
  hub: PairedHub | null;
  mode: "invite" | "link";
  //host page explains the code
  bare?: boolean;
  //qr left and buttons right
  horizontal?: boolean;
};

//code card for sheet or page
export function HubQrContent({
  active,
  onClose,
  hub,
  mode,
  bare = false,
  horizontal = false,
}: HubQrContentProps) {
  const styles = useThemedStyles(makeStyles);
  const colors = useColors();
  const t = useT();
  const [invite, setInvite] = useState<HubInvite | null>(null);
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(active);
  const [copied, setCopied] = useState(false);
  //a device typed the link code
  const [joining, setJoining] = useState<LinkJoining | null>(null);
  //a pair/2 client waiting for scope approval
  const [pendingPair, setPendingPair] = useState<PendingPair | null>(null);
  const [duplicateDevice, setDuplicateDevice] = useState<HubDevice | null>(null);
  const [selectedScopes, setSelectedScopes] = useState<string[]>([]);
  const [answering, setAnswering] = useState(false);
  const [inviteSeq, setInviteSeq] = useState(0);

  //a new hub object keeps the code
  const hubRef = useRef(hub);
  const colorsRef = useRef(colors);
  const onCloseRef = useRef(onClose);
  const pendingPairRef = useRef<PendingPair | null>(null);
  useEffect(() => {
    hubRef.current = hub;
    colorsRef.current = colors;
    onCloseRef.current = onClose;
    pendingPairRef.current = pendingPair;
  });
  const hasHub = !!hub;

  const refresh = useCallback(async () => {
    const hub = hubRef.current;
    const colors = colorsRef.current;
    if (!hub) return;
    setLoading(true);
    //a stale code never shows while reloading
    setInvite(null);
    setSvg(null);
    setInviteSeq(0);
    pendingPairRef.current = null;
    try {
      setJoining(null);
      setPendingPair(null);
      setDuplicateDevice(null);
      setSelectedScopes([]);
      const fresh =
        mode === "link"
          ? await SamplerHub.linkStart(hub)
          : await SamplerHub.invite(hub);
      setSvg(
        await SamplerHub.qrSvg(fresh.link, colors.textPrimary, colors.surface),
      );
      setInvite(fresh);
      setInviteSeq((n) => n + 1);
      setFailed(false);
    } catch (e) {
      console.warn("[SamplerHub] no pairing code:", e);
      setInvite(null);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [mode]);

  //reset when opening so closing keeps content
  const [prevVisible, setPrevVisible] = useState(active);
  if (active !== prevVisible) {
    setPrevVisible(active);
    if (active) {
      setInvite(null);
      setSvg(null);
      setInviteSeq(0);
      setJoining(null);
      setPendingPair(null);
      setDuplicateDevice(null);
      setSelectedScopes([]);
      setFailed(false);
      setLoading(true);
    }
  }
  //each opening invalidates the previous code
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- asks the hub for a code
    if (active) refresh();
    else pendingPairRef.current = null;
  }, [active, refresh]);

  //waits for the device that types the link code
  useEffect(() => {
    if (!active || !hasHub || mode !== "link" || !invite || joining) return;
    let stopped = false;
    (async () => {
      while (!stopped) {
        const hub = hubRef.current;
        if (!hub) return;
        try {
          const found = await SamplerHub.linkWatch(hub);
          if (found && !stopped) {
            //the code is spent
            setInvite(null);
            setSvg(null);
            return setJoining(found);
          }
        } catch (e) {
          console.warn("[SamplerHub] link watch failed:", e);
          //only a dead code is permanent
          const msg = String((e as Error)?.message ?? e).toLowerCase();
          if (msg.includes("expired") || msg.includes("no link in progress")) {
            if (!stopped) setFailed(true);
            return;
          }
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    })();
    return () => {
      stopped = true;
    };
  }, [active, hasHub, mode, invite, joining]);

  //closes once another device used the invite
  useEffect(() => {
    if (!active || !hasHub || mode !== "invite" || inviteSeq === 0 || pendingPair) return;
    let stopped = false;
    (async () => {
      while (!stopped) {
        const hub = hubRef.current;
        if (!hub) return;
        try {
          if (await SamplerHub.inviteWatch(hub)) {
            if (stopped) return;
            //the code is spent
            setInvite(null);
            setSvg(null);
            //wait briefly for pair/2 request after code exchange
            if (SamplerHub.canApproveScopes()) {
              await new Promise((r) => setTimeout(r, PAIR_WATCH_GRACE_MS));
              if (stopped || pendingPairRef.current) return;
            }
            return onCloseRef.current();
          }
        } catch (e) {
          console.warn("[SamplerHub] invite watch failed:", e);
          const msg = String((e as Error)?.message ?? e).toLowerCase();
          if (msg.includes("expired") || msg.includes("no invite in progress"))
            return;
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    })();
    return () => {
      stopped = true;
    };
  }, [active, hasHub, mode, inviteSeq, pendingPair]);

  useEffect(() => {
    if (!active || !hasHub || !pendingPair?.appId) return;
    let stopped = false;
    const appId = pendingPair.appId;
    const pairId = pendingPair.id;
    SamplerHub.devices(hubRef.current!)
      .catch(() => [] as HubDevice[])
      .then((devices) => {
        if (stopped) return;
        setDuplicateDevice(
          devices.find((d) => d.appId === appId && d.id !== pairId) ?? null,
        );
      });
    return () => {
      stopped = true;
    };
  }, [active, hasHub, pendingPair?.appId, pendingPair?.id]);

  //waits for pair/2 clients asking for scopes
  useEffect(() => {
    if (!active || !hasHub || mode !== "invite" || inviteSeq === 0 || pendingPair) return;
    if (!SamplerHub.canApproveScopes()) return;
    let stopped = false;
    (async () => {
      while (!stopped) {
        const hub = hubRef.current;
        if (!hub) return;
        try {
          const req = await SamplerHub.pairWatch(hub);
          if (req && !stopped) {
            pendingPairRef.current = req;
            setPendingPair(req);
            setSelectedScopes(req.scopes);
            return;
          }
        } catch (e) {
          console.warn("[SamplerHub] pair watch failed:", e);
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    })();
    return () => {
      stopped = true;
    };
  }, [active, hasHub, mode, inviteSeq, pendingPair]);

  useEffect(() => {
    if (!active || !hasHub || !pendingPair?.appId) return;
    let stopped = false;
    const appId = pendingPair.appId;
    const pairId = pendingPair.id;
    SamplerHub.devices(hubRef.current!)
      .catch(() => [] as HubDevice[])
      .then((devices) => {
        if (stopped) return;
        setDuplicateDevice(
          devices.find((d) => d.appId === appId && d.id !== pairId) ?? null,
        );
      });
    return () => {
      stopped = true;
    };
  }, [active, hasHub, pendingPair?.appId, pendingPair?.id]);

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  };

  const answerPair = async (approve: boolean) => {
    if (!hub || !pendingPair || answering) return;
    setAnswering(true);
    try {
      if (approve) {
        await SamplerHub.pairApprove(hub, pendingPair.id, selectedScopes);
      } else {
        await SamplerHub.pairDeny(hub, pendingPair.id);
      }
      onClose();
    } catch (e) {
      console.warn("[SamplerHub] pair answer failed:", e);
      setFailed(true);
    } finally {
      setAnswering(false);
    }
  };

  const answer = async (approve: boolean) => {
    if (!hub || answering) return;
    setAnswering(true);
    try {
      if (approve) await SamplerHub.linkApprove(hub);
      else await SamplerHub.linkDeny(hub);
      onClose();
    } catch (e) {
      console.warn("[SamplerHub] link answer failed:", e);
      setFailed(true);
    } finally {
      setAnswering(false);
    }
  };

  const copy = async () => {
    if (!invite) return;
    await Clipboard.setStringAsync(invite.code);
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_NOTICE_MS);
  };

  const heading = (
    <>
      {!bare && (
        <Text style={styles.settingLabel}>
          {mode === "link" ? t("hubQr.linkTitle") : t("hubQr.title")}
        </Text>
      )}
      {(!bare || failed) && (
        <Text
          style={[styles.helpText, !horizontal && { marginBottom: Spacing.md }]}
        >
          {failed
            ? t("hubQr.failed", { hub: hub?.name || getHubLabel() })
            : mode === "link"
              ? t("hubQr.linkHelp")
              : t("hubQr.help")}
        </Text>
      )}
    </>
  );

  //no frame beside the text, the qr sits on the card
  const qrBlock = horizontal ? (
    <View style={[styles.rowQr, styles.qrFlat]}>
      {loading ? (
        <Skeleton width="100%" height="100%" borderRadius={Radius.xxl} />
      ) : (
        invite && svg && <SvgXml xml={svg} width="100%" height="100%" />
      )}
    </View>
  ) : loading ? (
    <View style={styles.groupSpacingTight}>
      <View style={styles.qr}>
        <Skeleton width="100%" height="100%" borderRadius={Radius.xxl} />
      </View>
      <ScramblingCode
        code={null}
        style={styles.code}
        loadingStyle={styles.codeLoading}
      />
    </View>
  ) : (
    invite &&
    svg && (
      <View style={styles.groupSpacingTight}>
        <View style={styles.qr}>
          <SvgXml xml={svg} width="100%" height="100%" />
        </View>
        <ScramblingCode
          code={invite.code}
          style={styles.code}
          loadingStyle={styles.codeLoading}
        />
      </View>
    )
  );

  const buttons = (
    <Group>
      <ActionButton
        icon={copyIcon}
        label={copied ? t("hubQr.copied") : t("hubQr.copy")}
        disabled={!invite || loading}
        onPress={copy}
      />
      <ActionButton
        icon={reloadIcon}
        label={t("hubQr.refresh")}
        disabled={loading}
        onPress={refresh}
      />
    </Group>
  );

  return (
    <>
      {pendingPair ? (
        <View style={styles.contentCard}>
          {isSafeAppIcon(pendingPair.icon) && (
            <View style={styles.appIconWrap}>
              <View style={styles.appIconTile}>
                <Image
                  source={{ uri: pendingPair.icon }}
                  style={styles.appIconImage}
                  resizeMode="contain"
                />
              </View>
            </View>
          )}
          <Text style={styles.settingLabel}>
            {t("hubQr.pairTitle", { device: pendingPair.name })}
          </Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {failed
              ? t("hubQr.failed", { hub: hub?.name || getHubLabel() })
              : t("hubQr.pairHelp", {
                  kind: pendingPair.kind,
                  appId: pendingPair.appId ?? pendingPair.kind,
                })}
          </Text>
          {duplicateDevice && pendingPair.appId && (
            <View style={styles.warningCard}>
              <Text style={styles.warningText}>
                {t("hubAuth.duplicateAppId", {
                  device: duplicateDevice.name,
                  appId: pendingPair.appId,
                })}
              </Text>
            </View>
          )}
          <View style={[styles.scopeList, styles.groupSpacingTight]}>
            {pendingPair.scopes.map((scope) => {
              const checked = selectedScopes.includes(scope);
              const sensitive = SENSITIVE_SCOPES.has(scope);
              const labelKey = scopeLabelKey(scope);
              const label = labelKey === scope ? scope : t(labelKey as Parameters<typeof t>[0]);
              return (
                <Pressable
                  key={scope}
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
          <Group style={styles.groupSpacingTight}>
            <ActionButton
              icon={cancelIcon}
              label={t("hubQr.deny")}
              disabled={answering}
              onPress={() => answerPair(false)}
            />
          </Group>
          <Group
            style={[
              styles.highlightGroup,
              (answering || selectedScopes.length === 0) &&
                styles.highlightGroupDisabled,
            ]}
          >
            <ActionButton
              icon={checkIcon}
              label={t("hubQr.confirm")}
              variant="highlight"
              disabled={answering || selectedScopes.length === 0}
              onPress={() => answerPair(true)}
            />
          </Group>
        </View>
      ) : joining ? (
        //the user compares the digits on both screens
        <View style={styles.contentCard}>
          <Text style={styles.settingLabel}>
            {t("hubQr.joiningTitle", { device: joining.device })}
          </Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {failed
              ? t("hubQr.failed", { hub: hub?.name || getHubLabel() })
              : t("hubQr.joiningHelp")}
          </Text>
          <Text style={[styles.code, styles.digits, styles.groupSpacingTight]}>
            {joining.digits}
          </Text>
          <Group style={styles.groupSpacingTight}>
            <ActionButton
              icon={cancelIcon}
              label={t("hubQr.deny")}
              disabled={answering}
              onPress={() => answer(false)}
            />
          </Group>
          <Group
            style={[
              styles.highlightGroup,
              answering && styles.highlightGroupDisabled,
            ]}
          >
            <ActionButton
              icon={checkIcon}
              label={t("hubQr.confirm")}
              variant="highlight"
              disabled={answering}
              onPress={() => answer(true)}
            />
          </Group>
        </View>
      ) : (
        <View style={styles.contentCard}>
          {horizontal ? (
            <View style={styles.row}>
              {qrBlock}
              <View style={styles.rowSide}>
                {heading}
                <View style={styles.codeSlot}>
                  {(loading || invite) && (
                    <ScramblingCode
                      code={loading ? null : invite!.code}
                      style={[styles.code, styles.codeSide]}
                      loadingStyle={styles.codeLoading}
                    />
                  )}
                </View>
                {buttons}
              </View>
            </View>
          ) : (
            <>
              {heading}
              {qrBlock}
              {buttons}
            </>
          )}
        </View>
      )}
    </>
  );
}

//same values as settings drawer pages
const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    sheet: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: Colors.groupedBackground,
      borderTopLeftRadius: Radius.huge2,
      borderTopRightRadius: Radius.huge2,
      paddingTop: Spacing.lg2,
      overflow: "hidden",
    },
    desktopCard: {
      width: DESKTOP_CARD_WIDTH,
    },
    sheetHandleContainer: {
      //floats so top edge matches sides
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: Spacing.lg2,
      alignItems: "center",
      justifyContent: "center",
    },
    content: {
      paddingHorizontal: Spacing.lg2,
    },
    contentCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
      padding: Spacing.md,
    },
    settingLabel: {
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
      fontFamily: Fonts.mono,
      paddingTop: Spacing.xs,
      paddingHorizontal: Spacing.md,
    },
    helpText: {
      fontSize: FontSizes.bodyMd,
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      marginTop: Spacing.xs,
      lineHeight: 20,
      paddingHorizontal: Spacing.md,
    },
    groupSpacingTight: {
      marginBottom: Spacing.lg2,
    },
    //no qr above the digits
    digits: {
      paddingTop: Spacing.xl2,
    },
    highlightGroup: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    highlightGroupDisabled: {
      opacity: 0.5,
    },
    qr: {
      width: "100%",
      aspectRatio: 1,
      padding: Spacing.xl2,
      paddingBottom: Spacing.md,
    },
    qrFlat: {
      aspectRatio: 1,
      borderRadius: Radius.xxl,
      overflow: "hidden",
    },
    row: {
      flexDirection: "row",
      alignItems: "stretch",
      gap: Spacing.md,
    },
    rowQr: {
      flex: 1,
      maxWidth: HORIZONTAL_QR_WIDTH,
    },
    //text on top, buttons level with the qr
    rowSide: {
      flex: 1,
      justifyContent: "space-between",
    },
    //code under the text, level with the qr
    codeSlot: {
      flex: 1,
      justifyContent: "center",
    },
    codeSide: {
      paddingBottom: 0,
    },
    //typed on devices without a camera
    code: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.xxxl,
      color: Colors.textPrimary,
      textAlign: "center",
      letterSpacing: Spacing.xs,
      paddingBottom: Spacing.xl2,
    },
    codeLoading: {
      color: Colors.textMuted,
    },
    scopeList: {
      gap: Spacing.sm,
      paddingHorizontal: Spacing.md,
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
    appIconWrap: {
      paddingHorizontal: Spacing.md,
      marginBottom: Spacing.sm,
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
    warningCard: {
      borderWidth: 2,
      borderColor: Colors.error,
      backgroundColor: Colors.surfaceSubtle,
      borderRadius: Radius.xxl,
      padding: Spacing.md,
      marginHorizontal: Spacing.md,
      marginBottom: Spacing.md,
    },
    warningText: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.bodyMd,
      color: Colors.textPrimary,
      lineHeight: 20,
    },
  });
