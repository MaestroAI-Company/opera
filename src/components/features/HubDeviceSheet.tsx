import { useRef, useState } from "react";
import { Image, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Fonts, FontSizes, Radius, Spacing, ThemeColors } from "../../../constants/theme";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import { getHubLabel } from "../../services/ai/providers/sources";
import { isSafeAppIcon } from "../../services/hub/appIdentity";
import { HubDevice, SamplerHub, PairedHub } from "../../services/hub/SamplerHubService";
import ActionButton from "../ui/ActionButton";
import AppIcon, { type IconSource } from "../ui/AppIcon";
import AutoWidthInput from "../ui/AutoWidthInput";
import Group from "../ui/Group";
import IconButton from "../ui/IconButton";
import NotificationModal from "../ui/NotificationModal";
import DrawerSheet, { SheetScrollView } from "./DrawerSheet";
import pencilIcon from "../../../assets/icons/edit2.svg";
import binIcon from "../../../assets/icons/delete2.svg";
import activateIcon from "../../../assets/icons/check2.svg";
import disconnectIcon from "../../../assets/icons/unlink2.svg";
import phoneIcon from "../../../assets/icons/phone2.svg";
import laptopIcon from "../../../assets/icons/laptop2.svg";
import webIcon from "../../../assets/icons/world2.svg";
import operaIcon from "../../../assets/icons/operaicon.svg";

const KIND_ICONS: Record<"phone" | "desktop" | "web" | "other", IconSource> = {
  phone: phoneIcon,
  desktop: laptopIcon,
  web: webIcon,
  other: operaIcon,
};

const DESKTOP_CARD_WIDTH = 720;
const KINDS = ["phone", "desktop", "web"] as const;

type HubDeviceSheetProps = {
  device: HubDevice | null;
  hub: PairedHub | null;
  isSelf: boolean;
  //profile the device belongs to
  ownerName: string;
  //admins manage every device
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
  //absent while hosting here
  onUnpairSelf?: () => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//rename, inspect or remove one paired device
export default function HubDeviceSheet({
  device,
  hub,
  isSelf,
  ownerName,
  canManage,
  onClose,
  onChanged,
  onUnpairSelf,
  isLargeScreen = false,
  isDesktop = false,
}: HubDeviceSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useColors();
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [nameWidth, setNameWidth] = useState(0);
  //blur saves before the button press lands
  const blurSavedAt = useRef(0);
  const [editing, setEditing] = useState(false);

  const nextHasActions = isSelf ? !!onUnpairSelf : canManage;
  //keep last device while sheet animates out
  const [shown, setShown] = useState(
    device
      ? { device, isSelf, ownerName, hasActions: nextHasActions }
      : null,
  );
  if (
    device &&
    (device !== shown?.device ||
      isSelf !== shown?.isSelf ||
      ownerName !== shown?.ownerName ||
      nextHasActions !== shown?.hasActions)
  ) {
    setShown({ device, isSelf, ownerName, hasActions: nextHasActions });
  }
  const activeDevice = device ?? shown?.device ?? null;
  const activeIsSelf = device ? isSelf : (shown?.isSelf ?? false);
  const activeOwnerName = device ? ownerName : (shown?.ownerName ?? "");
  const hasActions = device ? nextHasActions : (shown?.hasActions ?? false);

  //a newly opened device starts from its own name
  const [prevDeviceId, setPrevDeviceId] = useState(activeDevice?.id);
  if (activeDevice && activeDevice.id !== prevDeviceId) {
    setPrevDeviceId(activeDevice.id);
    setName(activeDevice.name);
    setError(null);
    setEditing(false);
  }

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (e) {
      setError(t("hubDevice.failed", { error: e instanceof Error ? e.message : String(e) }));
    } finally {
      setBusy(false);
    }
  };

  const rename = () => {
    if (!device || !hub) return;
    if (unchanged) {
      setName(device.name);
      setEditing(false);
      return;
    }
    run(async () => {
      await SamplerHub.renameDevice(hub, device.id, name.trim());
      setEditing(false);
    });
  };

  const remove = () => {
    setConfirmRemove(false);
    if (!device || !hub) return;
    run(async () => {
      await SamplerHub.removeDevice(hub, device.id);
      onClose();
    });
  };

  const kind = KINDS.find((k) => k === activeDevice?.kind) ?? "other";
  const date = (seconds?: number | null) =>
    seconds ? new Date(seconds * 1000).toLocaleDateString() : t("hubDevice.never");
  const rows = activeDevice
    ? [
        { label: t("hubDevice.kind"), value: t(`hubDevice.kinds.${kind}`) },
        { label: t("hubDevice.profile"), value: activeOwnerName },
        { label: t("hubDevice.pairedAt"), value: date(activeDevice.pairedAt) },
        {
          label: t("hubDevice.lastSeen"),
          value: activeIsSelf ? t("settings.hub.thisDevice") : date(activeDevice.lastSeen),
        },
        ...(activeDevice.appId ? [{ label: t("hubDevice.appId"), value: activeDevice.appId }] : []),
      ]
    : [];
  const unchanged = !device || !name.trim() || name.trim() === device.name;

  const headerTitle = (
    <View style={styles.headerNameRow}>
      <IconButton
        icon={editing ? activateIcon : pencilIcon}
        label={t("hubDevice.rename")}
        size={18}
        containerSize={32}
        tintColor={Colors.textPrimary}
        disabled={busy}
        onPress={() => {
          if (Date.now() - blurSavedAt.current < 300) return;
          if (editing) rename();
          else {
            setName(activeDevice?.name ?? "");
            setError(null);
            setEditing(true);
          }
        }}
      />
      <View style={styles.headerNameWrap}>
        {editing ? (
          <AutoWidthInput
            initialWidth={nameWidth}
            style={[styles.headerName, styles.headerInput]}
            value={name}
            onChangeText={setName}
            onBlur={() => {
              blurSavedAt.current = Date.now();
              rename();
            }}
            maxLength={64}
            autoCorrect={false}
            autoFocus
          />
        ) : (
          <Text
            style={styles.headerName}
            numberOfLines={2}
            onLayout={(e) => setNameWidth(e.nativeEvent.layout.width)}
          >
            {activeDevice?.name}
          </Text>
        )}
      </View>
      {/*balances left button to center name*/}
      <View style={styles.headerEditSpacer} />
    </View>
  );

  return (
    <DrawerSheet
      visible={!!device}
      onClose={onClose}
      title={headerTitle}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.sheet,
        {
          maxHeight: windowHeight - insets.top - Spacing.xl2,
        },
      ]}
      desktopStyle={styles.desktopCard}
    >
      <SheetScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* device header */}
        <View style={styles.header}>
          {editing && error && <Text style={styles.headerError}>{error}</Text>}
          {isSafeAppIcon(activeDevice?.icon) ? (
            <View style={styles.appIconTile}>
              <Image
                source={{ uri: activeDevice.icon }}
                style={styles.appIconImage}
                resizeMode="contain"
              />
            </View>
          ) : (
            <AppIcon source={KIND_ICONS[kind]} style={styles.headerIcon} tintColor={Colors.textPrimary} />
          )}
        </View>

        {/* details */}
        <View style={styles.contentCard}>
          <Group style={styles.infoGroup}>
            {rows.map((row) => (
              <ActionButton
                key={row.label}
                label={row.label}
                rightElement={
                  <Text style={styles.infoValue} numberOfLines={1}>
                    {row.value}
                  </Text>
                }
              />
            ))}
          </Group>
        </View>

        {/* actions section */}
        {hasActions && (
          <View style={styles.contentCard}>
            <Group style={[styles.highlightGroup, busy && styles.highlightGroupDisabled]}>
              {activeIsSelf ? (
                <ActionButton
                  icon={disconnectIcon}
                  label={t("settings.hub.unpair")}
                  variant="highlight"
                  disabled={busy}
                  onPress={() => onUnpairSelf?.()}
                />
              ) : (
                <ActionButton
                  icon={binIcon}
                  label={t("hubDevice.remove")}
                  variant="highlight"
                  disabled={busy}
                  onPress={() => setConfirmRemove(true)}
                />
              )}
            </Group>
          </View>
        )}
      </SheetScrollView>

      <NotificationModal
        visible={confirmRemove}
        title={t("hubDevice.removeTitle", { name: activeDevice?.name ?? "" })}
        message={t("hubDevice.removeMessage", { hub: hub?.name || getHubLabel() })}
        onClose={() => setConfirmRemove(false)}
        buttons={[
          {
            text: t("common.cancel"),
            style: "secondary",
            onPress: () => setConfirmRemove(false),
          },
          { text: t("hubDevice.remove"), style: "danger", onPress: remove },
        ]}
      />
    </DrawerSheet>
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
      gap: Spacing.xxl2,
    },
    contentCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
      padding: Spacing.md,
    },
    settingRowVertical: {
      marginBottom: Spacing.xxl,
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
    highlightGroup: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    highlightGroupDisabled: {
      opacity: 0.5,
    },
    //static rows on the white card
    header: {
      alignItems: "center",
      gap: Spacing.xl2,
      paddingTop: Spacing.lg2,
    },
    headerNameRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      alignSelf: "center",
      maxWidth: "100%",
      gap: Spacing.xs,
    },
    headerNameWrap: {
      flexShrink: 1,
      minWidth: 0,
    },
    headerInput: {
      padding: 0,
    },
    headerError: {
      fontSize: FontSizes.bodyMd,
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      textAlign: "center",
    },
    headerEditSpacer: {
      width: 32,
    },
    headerName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.lg,
      color: Colors.textPrimary,
      textAlign: "center",
    },
    headerIcon: {
      width: 96,
      height: 96,
    },
    appIconTile: {
      width: 96,
      height: 96,
      borderRadius: Radius.xxl,
      borderWidth: 2,
      borderColor: Colors.border,
      backgroundColor: Colors.surface,
      overflow: "hidden",
    },
    appIconImage: {
      width: "100%",
      height: "100%",
    },
    infoGroup: {
      borderWidth: 0,
    },
    infoValue: {
      flexShrink: 1,
      fontFamily: Fonts.body,
      fontSize: FontSizes.label,
      color: Colors.textMuted,
      textAlign: "right",
      maxWidth: "60%",
    },
  });
