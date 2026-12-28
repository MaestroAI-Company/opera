import { ReactNode, useEffect, useRef, useState } from "react";
import {
  DeviceEventEmitter,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import { useRetainedValue } from "../../hooks/useRetainedValue";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import { getHubLabel } from "../../services/ai/providers/sources";
import {
  HubDevice,
  HubPasskey,
  HubProfile,
  hubErrorCode,
  NearbyHub,
  SamplerHub,
  PairedHub,
} from "../../services/hub/SamplerHubService";
import {
  PasskeyService,
  PasskeyTransportKind,
  isPasskeyAlreadyRegistered,
  isPasskeyCancelled,
} from "../../services/hub/PasskeyService";
import { AppEvents } from "../../services/events";
import { Settings } from "../../services/settings/SettingsService";
import ActionButton from "../ui/ActionButton";
import AppIcon, { type IconSource } from "../ui/AppIcon";
import AutoWidthInput from "../ui/AutoWidthInput";
import CardGrid, { GridCard } from "../ui/CardGrid";
import Group from "../ui/Group";
import IconButton from "../ui/IconButton";
import NotificationModal from "../ui/NotificationModal";
import { pressStyle } from "../ui/pressStyle";
import Skeleton from "../ui/Skeleton";
import TextInputField from "../ui/TextInputField";
import DrawerSheet, {
  DESKTOP_SHEET_WIDTH,
  SheetBody,
  SheetScrollView,
} from "./DrawerSheet";
import PageStack from "./PageStack";
import ProfileCard from "./ProfileCard";

import keyIcon from "../../../assets/icons/key2.svg";
import passwordIcon from "../../../assets/icons/password2.svg";
import checkIcon from "../../../assets/icons/check2.svg";
import newIcon from "../../../assets/icons/add2.svg";
import penIcon from "../../../assets/icons/edit2.svg";
import binIcon from "../../../assets/icons/delete2.svg";
import adminAddIcon from "../../../assets/icons/admin_add2.svg";
import phoneIcon from "../../../assets/icons/phone2.svg";
import laptopIcon from "../../../assets/icons/laptop2.svg";
import usbIcon from "../../../assets/icons/usb2.svg";
import webIcon from "../../../assets/icons/world2.svg";
import operaIcon from "../../../assets/icons/operaicon.svg";
import { buzzPress } from "../ui/buzzPress";

const DEFAULT_PROFILE_SKELETON_COUNT = 2;

const HUB_DEVICE_ICONS: Record<string, IconSource> = {
  phone: phoneIcon,
  desktop: laptopIcon,
  web: webIcon,
};

const KINDS = ["phone", "desktop", "web"] as const;
type DeviceKind = (typeof KINDS)[number] | "other";

const DESKTOP_CARD_WIDTH_NARROW = 560;
//shorter passwords fall to a guessing hub
export const MIN_PASSWORD_LENGTH = 8;

type Page = "pick" | "create" | "unlock" | "profile";

type HubProfileSheetProps = {
  visible: boolean;
  hub: PairedHub | null;
  //unpaired hub signs in by password
  nearby?: NearbyHub | null;
  //new profiles need a code
  onCreateWithCode?: () => void;
  //onboarding restores, settings may also create
  allowCreate?: boolean;
  //prefilled name of a new profile
  defaultName?: string;
  //opens on create after pairing
  startOnCreate?: boolean;
  //target profile shown in drawer
  profile?: HubProfile | null;
  //hub devices of the profile
  devices?: HubDevice[] | null;
  //identify active device
  thisDeviceId?: string | null;
  //show password action for self
  isSelf?: boolean;
  //admins can manage other profiles
  canManage?: boolean;
  //the parent draws the profile view itself
  renderView?: () => ReactNode;
  onClose: () => void;
  onDone: (profile: HubProfile) => void;
  onSelectDevice?: (device: HubDevice) => void;
  onToggleRole?: (profile: HubProfile) => void;
  onRemoveProfile?: (profile: HubProfile) => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//navigate up stack
const parentOf = (page: Page): Page | null => {
  if (page === "create" || page === "unlock") return "pick";
  return null;
};

function validatePassword(
  password: string,
  confirm: string,
  t: ReturnType<typeof useT>,
): string | null {
  if (password.length < MIN_PASSWORD_LENGTH)
    return t("hubProfile.tooShort", { count: MIN_PASSWORD_LENGTH });
  if (password !== confirm) return t("hubProfile.mismatch");
  return null;
}

//the hub explains wrong passwords and lockouts
function formatHubFailure(e: unknown, t: ReturnType<typeof useT>): string {
  const message = e instanceof Error ? e.message : String(e);
  if (message.includes("too many")) return t("hubProfile.tooMany");
  if (message.includes("wrong password")) return t("hubProfile.wrongPassword");
  return t(`hubPairing.error.${hubErrorCode(e)}`);
}

function PasswordPairFields({
  password,
  confirm,
  onPasswordChange,
  onConfirmChange,
  onSubmit,
}: {
  password: string;
  confirm: string;
  onPasswordChange: (v: string) => void;
  onConfirmChange: (v: string) => void;
  onSubmit: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  return (
    <Group style={styles.groupSpacingTight}>
      <TextInputField
        icon={passwordIcon}
        placeholder={t("hubProfile.passwordPlaceholder")}
        value={password}
        onChangeText={onPasswordChange}
        variant="password"
      />
      <TextInputField
        icon={passwordIcon}
        placeholder={t("hubProfile.confirmPlaceholder")}
        value={confirm}
        onChangeText={onConfirmChange}
        onSubmitEditing={onSubmit}
        variant="password"
      />
    </Group>
  );
}

type HubPasswordSheetProps = {
  visible: boolean;
  hub: PairedHub | null;
  onClose: () => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//password change sheet over profile
export function HubPasswordSheet({
  visible,
  hub,
  onClose,
  isLargeScreen = false,
  isDesktop = false,
}: HubPasswordSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setCurrent("");
      setPassword("");
      setConfirm("");
      setBusy(false);
      setError(null);
    }
  }

  const passwordProblem = validatePassword(password, confirm, t);
  const liveHint =
    password.length > 0 && password.length < MIN_PASSWORD_LENGTH
      ? t("hubProfile.tooShort", { count: MIN_PASSWORD_LENGTH })
      : confirm.length > 0 && password !== confirm
        ? t("hubProfile.mismatch")
        : t("hubProfile.setPasswordHelp");
  const saveDisabled = busy || !current || passwordProblem !== null;
  const savePassword = async () => {
    if (saveDisabled || !hub) return;
    setBusy(true);
    setError(null);
    try {
      await SamplerHub.changePassword(hub, current, password);
      setCurrent("");
      setPassword("");
      setConfirm("");
      onClose();
    } catch (e) {
      console.warn("[HubProfile] failed:", e);
      setError(formatHubFailure(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DrawerSheet
        visible={visible}
        onClose={onClose}
        title={t("hubProfile.changeMyPassword")}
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
        desktopStyle={styles.desktopCardNarrow}
      >
        <SheetScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.contentCard}>
            <View style={styles.settingRowVertical}>
              <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
                {t("hubProfile.currentPassword")}
              </Text>
              <Group>
                <TextInputField
                  icon={passwordIcon}
                  placeholder={t("hubProfile.passwordPlaceholder")}
                  value={current}
                  onChangeText={setCurrent}
                  variant="password"
                />
              </Group>
            </View>
            <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
              <Text style={styles.settingLabel}>
                {t("hubProfile.newPassword")}
              </Text>
              <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
                {liveHint}
              </Text>
              <PasswordPairFields
                password={password}
                confirm={confirm}
                onPasswordChange={setPassword}
                onConfirmChange={setConfirm}
                onSubmit={savePassword}
              />
              <Group
                style={[
                  styles.highlightGroup,
                  saveDisabled && styles.highlightGroupDisabled,
                ]}
              >
                <ActionButton
                  icon={checkIcon}
                  label={t("hubProfile.savePassword")}
                  variant="highlight"
                  disabled={saveDisabled}
                  onPress={savePassword}
                />
              </Group>
            </View>
          </View>
        </SheetScrollView>
      </DrawerSheet>
      <NotificationModal
        visible={visible && (busy || error !== null)}
        title={error ? t("hubProfile.changeMyPassword") : undefined}
        message={busy ? t("hubProfile.saving") : (error ?? undefined)}
        messageAlign="center"
        loading={busy}
        buttons={[
          {
            text: t("common.ok"),
            style: "secondary",
            onPress: () => setError(null),
          },
        ]}
        onClose={() => !busy && setError(null)}
      />
    </>
  );
}

type PasskeyIconId = "key" | "laptop" | "phone" | "usb";

type PasskeyMeta = {
  label?: string;
  icon?: PasskeyIconId;
};

const PASSKEY_ICONS: Record<PasskeyIconId, IconSource> = {
  key: keyIcon,
  laptop: laptopIcon,
  phone: phoneIcon,
  usb: usbIcon,
};

function parsePasskeyMeta(raw: string): Record<string, PasskeyMeta> {
  try {
    const parsed = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function iconForTransport(transport: PasskeyTransportKind): PasskeyIconId {
  if (transport === "phone") return "phone";
  if (transport === "securityKey") return "usb";
  return Platform.OS === "android" || Platform.OS === "ios"
    ? "phone"
    : "laptop";
}

type HubPasskeysSheetProps = {
  visible: boolean;
  hub: PairedHub | null;
  profile: HubProfile | null;
  onClose: () => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//passkey management sheet over profile
export function HubPasskeysSheet({
  visible,
  hub,
  profile,
  onClose,
  isLargeScreen = false,
  isDesktop = false,
}: HubPasskeysSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useColors();
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<HubPasskey[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<HubPasskey | null>(null);
  const [editing, setEditing] = useState<HubPasskey | null>(null);
  const shownEditing = useRetainedValue(visible ? editing : null);
  const [editingName, setEditingName] = useState(false);
  const [draftLabel, setDraftLabel] = useState("");
  const [nameWidth, setNameWidth] = useState(0);
  //blur saves before button press
  const blurSavedAt = useRef(0);
  const [metaMap, setMetaMap] = useState<Record<string, PasskeyMeta>>(() =>
    parsePasskeyMeta(Settings.getCached().passkeyMeta),
  );

  //reopened sheet resets to list
  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setEditing(null);
      setEditingName(false);
      setDraftLabel("");
    }
  }

  useEffect(() => {
    const sync = () =>
      setMetaMap(parsePasskeyMeta(Settings.getCached().passkeyMeta));
    if (visible) {
      Settings.load().then(sync).catch(() => {});
    }
    const sub = DeviceEventEmitter.addListener(AppEvents.settingsChanged, sync);
    return () => sub.remove();
  }, [visible]);

  useEffect(() => {
    if (!visible || !hub) return;
    let live = true;
    SamplerHub.passkeys(hub)
      .then((list) => live && setItems(list))
      .catch((e) => live && setError(formatHubFailure(e, t)));
    return () => {
      live = false;
    };
  }, [visible, hub, t]);

  const reload = async () => {
    if (!hub) return;
    setItems(await SamplerHub.passkeys(hub));
  };

  const labelOf = (pk: HubPasskey) =>
    metaMap[pk.id]?.label?.trim() || pk.label;

  const iconOf = (pk: HubPasskey) => {
    const iconId = metaMap[pk.id]?.icon;
    return iconId && iconId in PASSKEY_ICONS ? PASSKEY_ICONS[iconId] : keyIcon;
  };

  const saveMeta = async (id: string, patch: PasskeyMeta) => {
    const next = { ...metaMap, [id]: { ...metaMap[id], ...patch } };
    setMetaMap(next);
    await Settings.set("passkeyMeta", JSON.stringify(next)).catch(() => {});
  };

  const dropMeta = async (id: string) => {
    if (!(id in metaMap)) return;
    const next = { ...metaMap };
    delete next[id];
    setMetaMap(next);
    await Settings.set("passkeyMeta", JSON.stringify(next)).catch(() => {});
  };

  const addPasskey = async () => {
    if (busy || !hub || !profile) return;
    setBusy(true);
    setError(null);
    try {
      const { passkey, transport } = await PasskeyService.register(
        hub,
        profile,
        {
          existing: items ?? undefined,
          fallbackLabels: {
            phone: t("hubPasskey.transportPhone"),
            securityKey: t("hubPasskey.transportSecurityKey"),
          },
        },
      );
      await saveMeta(passkey.id, { icon: iconForTransport(transport) });
      await reload();
      if (!passkey.hasPrf) setError(t("hubPasskey.noPrf"));
    } catch (e) {
      if (isPasskeyAlreadyRegistered(e)) {
        setError(t("hubPasskey.alreadyExists"));
      } else if (!isPasskeyCancelled(e)) {
        setError(formatHubFailure(e, t));
      }
    } finally {
      setBusy(false);
    }
  };

  const saveRename = async () => {
    if (!editing) return;
    const trimmed = draftLabel.trim();
    if (!trimmed || trimmed === labelOf(editing)) {
      setDraftLabel(labelOf(editing));
      setEditingName(false);
      return;
    }
    await saveMeta(editing.id, { label: trimmed });
    setEditingName(false);
  };

  const closeDetail = () => {
    setEditingName(false);
    setEditing(null);
  };

  const confirmRemove = async () => {
    if (!hub || !pendingRemove) return;
    const target = pendingRemove;
    setPendingRemove(null);
    setBusy(true);
    setError(null);
    try {
      await SamplerHub.removePasskey(hub, target.id);
      await dropMeta(target.id);
      await reload();
      closeDetail();
    } catch (e) {
      setError(formatHubFailure(e, t));
    } finally {
      setBusy(false);
    }
  };

  const headerTitle = shownEditing ? (
    <View style={styles.headerNameRow}>
      <IconButton
        icon={editingName ? checkIcon : penIcon}
        label={t("hubDevice.rename")}
        size={18}
        containerSize={32}
        tintColor={Colors.textPrimary}
        disabled={busy}
        onPress={() => {
          if (Date.now() - blurSavedAt.current < 300) return;
          if (editingName) {
            saveRename();
          } else {
            setDraftLabel(labelOf(shownEditing));
            setEditingName(true);
          }
        }}
      />
      <View style={styles.headerNameWrap}>
        {editingName ? (
          <AutoWidthInput
            initialWidth={nameWidth}
            style={[styles.headerName, styles.headerInput]}
            value={draftLabel}
            onChangeText={setDraftLabel}
            onBlur={() => {
              blurSavedAt.current = Date.now();
              saveRename();
            }}
            onSubmitEditing={saveRename}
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
            {labelOf(shownEditing)}
          </Text>
        )}
      </View>
      {/*balances left button to center name*/}
      <View style={styles.headerEditSpacer} />
    </View>
  ) : null;

  const sheetStyle = [
    styles.sheet,
    { maxHeight: windowHeight - insets.top - Spacing.xl2 },
  ];

  return (
    <>
      <DrawerSheet
        visible={visible}
        onClose={onClose}
        title={t("hubPasskey.title")}
        mode="overlay"
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
        handleContainerStyle={styles.sheetHandleContainer}
        sheetStyle={sheetStyle}
        desktopStyle={styles.desktopCardNarrow}
      >
        <SheetScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.contentCard}>
            <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
              <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
                {t("hubPasskey.help")}
              </Text>
              <Group
                style={[
                  styles.highlightGroup,
                  items && items.length > 0 && styles.groupSpacingTight,
                  busy && styles.highlightGroupDisabled,
                ]}
              >
                <ActionButton
                  icon={newIcon}
                  label={t("hubPasskey.add")}
                  variant="highlight"
                  disabled={busy}
                  onPress={addPasskey}
                />
              </Group>
              {items && items.length > 0 ? (
                <CardGrid
                  cards={items.map(
                    (pk): GridCard => ({
                      key: pk.id,
                      title: labelOf(pk),
                      icon: iconOf(pk),
                      status: pk.rpId,
                      onPress: () => {
                        setEditingName(false);
                        setEditing(pk);
                        setDraftLabel(labelOf(pk));
                      },
                    }),
                  )}
                  minCardWidth={140}
                />
              ) : items ? (
                <Text style={[styles.helpText, { marginTop: Spacing.md }]}>
                  {t("hubPasskey.empty")}
                </Text>
              ) : null}
            </View>
          </View>
        </SheetScrollView>
      </DrawerSheet>

      <DrawerSheet
        visible={visible && editing !== null}
        onClose={closeDetail}
        title={headerTitle}
        mode="overlay"
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
        handleContainerStyle={styles.sheetHandleContainer}
        avoidKeyboard
        sheetStyle={sheetStyle}
        desktopStyle={styles.desktopCardNarrow}
      >
        <SheetScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {shownEditing && (
            <>
              <View style={styles.passkeyHeader}>
                <AppIcon
                  source={iconOf(shownEditing)}
                  style={styles.passkeyHeaderIcon}
                  tintColor={Colors.textPrimary}
                />
              </View>

              <View style={styles.contentCard}>
                <Group style={styles.infoGroup}>
                  <ActionButton
                    label={t("hubPasskey.domain")}
                    rightElement={
                      <Text style={styles.passkeyMeta} numberOfLines={1}>
                        {shownEditing.rpId}
                      </Text>
                    }
                  />
                  {!shownEditing.hasPrf && (
                    <ActionButton label={t("hubPasskey.noPrf")} />
                  )}
                </Group>
              </View>

              <View style={styles.contentCard}>
                <Group
                  style={[
                    styles.highlightGroup,
                    busy && styles.highlightGroupDisabled,
                  ]}
                >
                  <ActionButton
                    icon={binIcon}
                    label={t("common.remove")}
                    variant="highlight"
                    disabled={busy}
                    onPress={() => setPendingRemove(shownEditing)}
                  />
                </Group>
              </View>
            </>
          )}
        </SheetScrollView>
      </DrawerSheet>
      <NotificationModal
        visible={visible && pendingRemove !== null}
        title={t("hubPasskey.removeTitle")}
        message={
          pendingRemove
            ? t("hubPasskey.removeMessage", { label: labelOf(pendingRemove) })
            : undefined
        }
        buttons={[
          {
            text: t("common.cancel"),
            style: "secondary",
            onPress: () => setPendingRemove(null),
          },
          {
            text: t("common.remove"),
            style: "danger",
            onPress: confirmRemove,
          },
        ]}
        onClose={() => setPendingRemove(null)}
      />
      <NotificationModal
        visible={visible && (busy || error !== null)}
        title={t("hubPasskey.title")}
        message={busy ? t("hubProfile.saving") : (error ?? undefined)}
        messageAlign="center"
        loading={busy}
        buttons={[
          {
            text: t("common.ok"),
            style: "secondary",
            onPress: () => setError(null),
          },
        ]}
        onClose={() => !busy && setError(null)}
      />
    </>
  );
}

//pick, create, unlock or link a profile on a sampler
export default function HubProfileSheet({
  visible,
  hub,
  nearby = null,
  onCreateWithCode,
  allowCreate = true,
  defaultName = "",
  startOnCreate = false,
  profile: profileProp = null,
  devices: devicesProp = null,
  thisDeviceId: thisDeviceIdProp = null,
  isSelf: isSelfProp,
  canManage = false,
  renderView,
  onClose,
  onDone,
  onSelectDevice,
  onToggleRole,
  onRemoveProfile,
  isLargeScreen = false,
  isDesktop = false,
}: HubProfileSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState<Page>("pick");
  //desktop card hugs the page it shows
  const [pageHeight, setPageHeight] = useState(400);
  const [selfProfile, setSelfProfile] = useState<HubProfile | null>(null);
  const [loadedDevices, setLoadedDevices] = useState<HubDevice[] | null>(null);
  const [loadedDeviceId, setLoadedDeviceId] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<HubProfile[] | null>(null);
  const [chosen, setChosen] = useState<HubProfile | null>(null);
  const [name, setName] = useState(defaultName);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [digits, setDigits] = useState<string | null>(null);
  const [passwordVisible, setPasswordVisible] = useState(false);
  //the other device confirms in an overlay
  const [linkOpen, setLinkOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  //unlock failures show in an overlay
  const [alert, setAlert] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  //parents pass a fresh callback each render
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  const effectiveProfile = profileProp ?? selfProfile;
  const shownProfile = useRetainedValue(visible ? effectiveProfile : null);
  const effectiveDevices = devicesProp ?? loadedDevices;
  const effectiveThisDeviceId = thisDeviceIdProp ?? loadedDeviceId;
  const effectiveIsSelf =
    isSelfProp !== undefined
      ? isSelfProp
      : !effectiveProfile || !selfProfile || effectiveProfile.id === selfProfile.id;

  //each opening starts clean
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setPage(profileProp ? "profile" : startOnCreate ? "create" : "pick");
      setProfiles(null);
      setChosen(null);
      setName(defaultName);
      setPassword("");
      setConfirm("");
      setDigits(null);
      setPasswordVisible(false);
      setLinkOpen(false);
      setBusy(false);
      setError(null);
      setAlert(null);
    }
  }

  const [prevProfile, setPrevProfile] = useState(profileProp);
  if (profileProp !== prevProfile) {
    setPrevProfile(profileProp);
    if (profileProp) {
      setPage("profile");
      setPassword("");
      setConfirm("");
      setError(null);
    }
  }

  //fetch profile when omitted
  useEffect(() => {
    if (!visible || profileProp) return;
    SamplerHub.getProfile().then((p) => {
      if (p) setSelfProfile(p);
    });
  }, [visible, profileProp]);

  //fetch devices when omitted
  useEffect(() => {
    if (!visible || !hub || devicesProp) return;
    SamplerHub.devices(hub).then(setLoadedDevices).catch(() => null);
  }, [visible, hub, devicesProp]);

  //fetch device id when omitted
  useEffect(() => {
    if (!visible || thisDeviceIdProp) return;
    SamplerHub.deviceId().then(setLoadedDeviceId).catch(() => null);
  }, [visible, thisDeviceIdProp]);

  //a nearby hub lists its profiles before pairing
  useEffect(() => {
    if (!visible || hub || !nearby) return;
    let stopped = false;
    SamplerHub.nearbyProfiles(nearby)
      .then((list) => !stopped && setProfiles(list))
      .catch((e) => {
        console.warn("[HubProfile] nearby profiles unavailable:", e);
        if (!stopped) setError(t(`hubPairing.error.${hubErrorCode(e)}`));
      });
    return () => {
      stopped = true;
    };
  }, [visible, hub, nearby, t]);

  //a link code joins at once, an admin code lists profiles
  useEffect(() => {
    if (!visible || !hub || profileProp) return;
    let stopped = false;
    (async () => {
      try {
        //list loads alongside the join
        const listing = SamplerHub.profiles(hub).then(
          (list) => ({ list }),
          (error) => ({ error }),
        );
        if (await SamplerHub.linkJoin(hub)) {
          setLinkOpen(true);
          while (!stopped) {
            const progress = await SamplerHub.linkFetch(hub);
            if (stopped) return;
            setDigits(progress.digits);
            if (progress.profile) return onDoneRef.current(progress.profile);
            if (progress.denied) return setError(t("hubProfile.linkDenied"));
          }
          return;
        }
        const result = await listing;
        if ("error" in result) throw result.error;
        if (!stopped) setProfiles(result.list);
      } catch (e) {
        console.warn("[HubProfile] profiles unavailable:", e);
        if (!stopped) setError(t(`hubPairing.error.${hubErrorCode(e)}`));
      }
    })();
    return () => {
      stopped = true;
    };
  }, [visible, hub, profileProp, t]);

  const showPage = (next: Page) => {
    Keyboard.dismiss();
    setError(null);
    setPassword("");
    setConfirm("");
    setPage(next);
  };

  const handleBack = () => {
    const parent = parentOf(page);
    if (!parent || busy) return false;
    Keyboard.dismiss();
    showPage(parent);
    return true;
  };

  const run = async (work: () => Promise<void>, notify = false) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      console.warn("[HubProfile] failed:", e);
      if (notify) setAlert(formatHubFailure(e, t));
      else setError(formatHubFailure(e, t));
    } finally {
      setBusy(false);
    }
  };

  const create = () => {
    const problem = !name.trim()
      ? t("hubProfile.nameNeeded")
      : validatePassword(password, confirm, t);
    if (problem) return setError(problem);
    run(async () =>
      onDone(await SamplerHub.createProfile(hub!, name.trim(), password)),
    );
  };

  const unlock = () => {
    if (!chosen || !password) return;
    run(
      async () =>
        onDone(
          hub
            ? await SamplerHub.unlockProfile(hub, chosen.id, password)
            : await SamplerHub.signIn(nearby!, chosen.id, password),
        ),
      true,
    );
  };

  const help = (idle: string, working: string) =>
    busy ? working : (error ?? idle);

  const renderHighlight = (
    label: string,
    icon: IconSource,
    disabled: boolean,
    onPress: () => void,
  ) => (
    <Group
      style={[
        styles.highlightGroup,
        (busy || disabled) && styles.highlightGroupDisabled,
      ]}
    >
      <ActionButton
        icon={icon}
        label={label}
        variant="highlight"
        disabled={busy || disabled}
        onPress={onPress}
      />
    </Group>
  );

  const renderPick = () => {
    const loadingProfiles = profiles === null && !error;
    return (
      <View style={[styles.contentCard, !isDesktop && styles.contentCardFill]}>
        <View
          style={[
            styles.settingRowVertical,
            { marginBottom: 0 },
            !isDesktop && styles.pickFill,
          ]}
        >
          <View>
            {!loadingProfiles && (
              <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
                {error ??
                  (profiles?.length === 0
                    ? t("hubProfile.none", { hub: hub?.name || getHubLabel() })
                    : t("hubProfile.pickHelp"))}
              </Text>
            )}
            {loadingProfiles ? (
              <View style={styles.grid}>
                {Array.from(
                  { length: DEFAULT_PROFILE_SKELETON_COUNT },
                  (_, i) => (
                    <Skeleton
                      key={i}
                      width="auto"
                      height={88}
                      borderRadius={Radius.xl}
                      style={[
                        styles.gridCard,
                        isDesktop && styles.gridCardDesktop,
                      ]}
                    />
                  ),
                )}
              </View>
            ) : (
              !!profiles?.length && (
                <View style={styles.grid}>
                  {profiles.map((profile) => (
                    <Pressable
                      key={profile.id}
                      style={pressStyle(
                        [styles.gridCard, isDesktop && styles.gridCardDesktop],
                        "fadeLight",
                      )}
                      onPress={buzzPress(() => {
                        setChosen(profile);
                        showPage("unlock");
                      })}
                    >
                      <ProfileCard
                        name={profile.name}
                        butterfly={profile.butterfly}
                        createdAt={profile.createdAt * 1000}
                        compact
                      />
                    </Pressable>
                  ))}
                </View>
              )
            )}
          </View>
          {allowCreate && profiles !== null && (
            <Group>
              <ActionButton
                icon={newIcon}
                label={t("hubProfile.create")}
                onPress={() =>
                  !hub && onCreateWithCode
                    ? onCreateWithCode()
                    : showPage("create")
                }
              />
            </Group>
          )}
        </View>
      </View>
    );
  };

  //desktop puts the form left and the card right
  const renderSplit = (card: ReactNode, form: ReactNode) => {
    if (isDesktop)
      return (
        <View style={[styles.profileRow, styles.splitRow]}>
          <View style={[styles.contentCard, styles.formColumn]}>{form}</View>
          <View style={[styles.contentCard, styles.profileColumn]}>
            <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
              {card}
            </View>
          </View>
        </View>
      );
    return (
      <View style={styles.contentCard}>
        <View style={styles.settingRowVertical}>{card}</View>
        {form}
      </View>
    );
  };

  const renderUnlock = () =>
    chosen &&
    renderSplit(
      <ProfileCard
        name={chosen.name}
        createdAt={chosen.createdAt * 1000}
        butterfly={chosen.butterfly}
      />,
      <View
        style={[
          styles.settingRowVertical,
          { marginBottom: 0 },
          isDesktop && styles.formFill,
        ]}
      >
        <View>
          <Text style={styles.settingLabel}>{t("hubProfile.password")}</Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {help(t("hubProfile.unlockHelp"), t("hubProfile.unlocking"))}
          </Text>
          <Group style={styles.groupSpacingTight}>
            <TextInputField
              icon={keyIcon}
              placeholder={t("hubProfile.passwordPlaceholder")}
              value={password}
              onChangeText={setPassword}
              onSubmitEditing={unlock}
              variant="password"
            />
          </Group>
        </View>
        {renderHighlight(t("hubProfile.unlock"), checkIcon, !password, unlock)}
      </View>,
    );

  const renderCreate = () =>
    renderSplit(
      <ProfileCard name={name} />,
      <View
        style={[
          styles.settingRowVertical,
          { marginBottom: 0 },
          isDesktop && styles.formFill,
        ]}
      >
        <View>
          <View style={styles.settingRowVertical}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("hubProfile.name")}
            </Text>
            <Group>
              <TextInputField
                icon={penIcon}
                placeholder={t("hubProfile.namePlaceholder")}
                value={name}
                onChangeText={setName}
              />
            </Group>
          </View>
          <Text style={styles.settingLabel}>{t("hubProfile.setPassword")}</Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {help(t("hubProfile.setPasswordHelp"), t("hubProfile.creating"))}
          </Text>
          <PasswordPairFields
            password={password}
            confirm={confirm}
            onPasswordChange={setPassword}
            onConfirmChange={setConfirm}
            onSubmit={create}
          />
        </View>
        {renderHighlight(
          t("hubProfile.create"),
          newIcon,
          password.length < MIN_PASSWORD_LENGTH || !confirm,
          create,
        )}
      </View>,
    );

  const renderProfileView = () => {
    if (renderView) return <>{renderView()}</>;
    const target = effectiveProfile;
    if (!target) return null;

    const profileDevices = (effectiveDevices ?? []).filter((d) => d.profile === target.id);
    const deviceCards: GridCard[] = profileDevices.map((device) => {
      const kind: DeviceKind = KINDS.find((k) => k === device.kind) ?? "other";
      const icon = HUB_DEVICE_ICONS[device.kind] ?? operaIcon;
      const status =
        device.id === effectiveThisDeviceId
          ? t("settings.hub.thisDevice")
          : t(`hubDevice.kinds.${kind}`);
      return {
        key: device.id,
        title: device.name,
        icon,
        status,
        onPress: onSelectDevice ? () => onSelectDevice(device) : undefined,
      };
    });

    const profileCard = (
      <View
        style={[
          styles.contentCard,
          isDesktop && styles.profileColumn,
          isDesktop && { alignSelf: "flex-start" },
        ]}
      >
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <ProfileCard
            name={target.name}
            createdAt={target.createdAt ? target.createdAt * 1000 : undefined}
            butterfly={target.butterfly}
          />
        </View>
      </View>
    );

    const rest = (
      <>
        {/* devices section */}
        <View style={[styles.contentCard, isDesktop && { flex: 1 }]}>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("settings.hub.devices")}
            </Text>
            {deviceCards.length > 0 ? (
              <CardGrid cards={deviceCards} minCardWidth={140} />
            ) : (
              <Text style={styles.helpText}>{t("hubProfile.noDevices")}</Text>
            )}
          </View>
        </View>

        {/* actions section */}
        {(effectiveIsSelf || (canManage && !effectiveIsSelf)) && (
          <View style={styles.contentCard}>
            <Group>
              {effectiveIsSelf && (
                <ActionButton
                  icon={passwordIcon}
                  label={t("hubProfile.changeMyPassword")}
                  onPress={() => setPasswordVisible(true)}
                />
              )}
              {!effectiveIsSelf && canManage && (
                <>
                  <ActionButton
                    icon={adminAddIcon}
                    label={
                      target.role === "admin"
                        ? t("sampler.profile.makeMember")
                        : t("sampler.profile.makeAdmin")
                    }
                    onPress={() => onToggleRole?.(target)}
                  />
                  <ActionButton
                    icon={binIcon}
                    label={t("sampler.profile.remove")}
                    onPress={() => onRemoveProfile?.(target)}
                  />
                </>
              )}
            </Group>
          </View>
        )}
      </>
    );

    //desktop puts the card on the right, the rest fills its height
    if (isDesktop)
      return (
        <View style={[styles.profileRow, styles.splitRow]}>
          <View style={styles.profileRest}>{rest}</View>
          {profileCard}
        </View>
      );

    return (
      <>
        {profileCard}
        {rest}
      </>
    );
  };

  const renderPage = (p: Page, active: boolean) => (
    <SheetScrollView
      ref={active ? scrollRef : undefined}
      contentContainerStyle={[
        styles.content,
        !isDesktop && p === "pick" && styles.contentFill,
      ]}
      keyboardShouldPersistTaps="handled"
      onContentSizeChange={
        active && isDesktop ? (_, height) => setPageHeight(height) : undefined
      }
    >
      {p === "pick" && renderPick()}
      {p === "unlock" && renderUnlock()}
      {p === "create" && renderCreate()}
      {p === "profile" && renderProfileView()}
    </SheetScrollView>
  );

  const titleOf = (p: Page) =>
    p === "pick"
      ? t("hubProfile.pickTitle")
      : p === "unlock"
        ? t("hubProfile.unlockTitle")
        : p === "create"
          ? t("hubProfile.create")
          : shownProfile?.name || t("settings.hub.profile");

  return (
    <>
      <DrawerSheet
        visible={visible}
        onClose={onClose}
        onBack={parentOf(page) ? handleBack : undefined}
        backPulseKey={page}
        title={titleOf(page)}
        mode="overlay"
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
        handleContainerStyle={styles.sheetHandleContainer}
        avoidKeyboard
        sheetStyle={[
          styles.sheet,
          {
            //stacked pages need fixed height
            height: windowHeight - insets.top - Spacing.xl2,
          },
        ]}
        //desktop card height follows the page
        desktopStyle={styles.desktopCard}
      >
        <SheetBody
          style={[
            styles.body,
            isDesktop && {
              flexGrow: 0,
              flexShrink: 1,
              flexBasis: "auto",
              height: pageHeight,
            },
          ]}
        >
          <PageStack
            page={page}
            parentOf={parentOf}
            onBack={handleBack}
            titleOf={titleOf}
            renderPage={renderPage}
          />
        </SheetBody>
      </DrawerSheet>
      <HubPasswordSheet
        visible={visible && passwordVisible}
        hub={hub}
        onClose={() => setPasswordVisible(false)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <NotificationModal
        visible={visible && linkOpen}
        title={t("hubProfile.linkTitle")}
        message={
          error ??
          (digits
            ? `${t("hubProfile.linkHelp")}\n\n${digits}`
            : t("hubProfile.linkWaiting"))
        }
        messageAlign="center"
        loading={!digits && !error}
        buttons={[
          {
            text: t(error ? "common.ok" : "common.cancel"),
            style: "secondary",
            onPress: onClose,
          },
        ]}
        onClose={onClose}
      />
      <NotificationModal
        visible={visible && alert !== null}
        title={t("hubProfile.unlock")}
        message={alert ?? undefined}
        messageAlign="center"
        buttons={[
          {
            text: t("common.ok"),
            style: "secondary",
            onPress: () => setAlert(null),
          },
        ]}
        onClose={() => setAlert(null)}
      />
    </>
  );
}

//same values as the settings sheets
const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    body: {
      flex: 1,
    },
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
    desktopCard: {
      width: DESKTOP_SHEET_WIDTH,
    },
    desktopCardNarrow: {
      width: DESKTOP_CARD_WIDTH_NARROW,
    },
    content: {
      paddingHorizontal: Spacing.lg2,
      gap: Spacing.xxl2,
    },
    contentFill: {
      flexGrow: 1,
    },
    profileRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: Spacing.xxl2,
    },
    profileColumn: {
      width: 260,
    },
    splitRow: {
      alignItems: "stretch",
    },
    //desktop pins the action to the bottom
    formFill: {
      flex: 1,
      justifyContent: "space-between",
    },
    formColumn: {
      flex: 1,
      minWidth: 0,
    },
    profileRest: {
      flex: 1,
      minWidth: 0,
      gap: Spacing.xxl2,
    },
    contentCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
      padding: Spacing.md,
    },
    contentCardFill: {
      flex: 1,
    },
    pickFill: {
      flex: 1,
      justifyContent: "space-between",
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
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: Spacing.md,
      marginBottom: Spacing.md,
    },
    //one per row, three on desktop
    gridCard: {
      flexGrow: 1,
      flexBasis: "100%",
      borderRadius: Radius.xl,
    },
    gridCardDesktop: {
      flexBasis: "30%",
    },
    digits: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.xxxl,
      color: Colors.textPrimary,
      textAlign: "center",
      letterSpacing: Spacing.sm,
      paddingVertical: Spacing.xl2,
    },
    passkeyMeta: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.label,
      color: Colors.textMuted,
      maxWidth: "60%",
    },
    passkeyHeader: {
      alignItems: "center",
      paddingTop: Spacing.lg2,
    },
    passkeyHeaderIcon: {
      width: 96,
      height: 96,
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
    headerEditSpacer: {
      width: 32,
    },
    headerName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.lg,
      color: Colors.textPrimary,
      textAlign: "center",
    },
    infoGroup: {
      borderWidth: 0,
    },
  });
