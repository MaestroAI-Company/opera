import { LinearGradient } from "expo-linear-gradient";
import {
  ReactNode,
  Ref,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  AppState,
  BackHandler,
  DeviceEventEmitter,
  Keyboard,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  KeyboardAwareScrollView,
  KeyboardAwareScrollViewRef,
} from "react-native-keyboard-controller";
import { useAnimatedRef } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import addIcon from "../../../assets/icons/add.svg";
import add2Icon from "../../../assets/icons/add2.svg";
import adminAddIcon from "../../../assets/icons/admin_add2.svg";
import rightArrowIcon from "../../../assets/icons/arrow2.svg";
import botIcon from "../../../assets/icons/bot.svg";
import bot2Icon from "../../../assets/icons/bot2.svg";
import activateIcon from "../../../assets/icons/check2.svg";
import binIcon from "../../../assets/icons/delete2.svg";
import editIcon from "../../../assets/icons/edit2.svg";
import exportIcon from "../../../assets/icons/export2.svg";
import homeIcon from "../../../assets/icons/home.svg";
import downloadIcon from "../../../assets/icons/import2.svg";
import infoIcon from "../../../assets/icons/info2.svg";
import deviceAddIcon from "../../../assets/icons/device_add2.svg";
import passwordIcon from "../../../assets/icons/password2.svg";
import passkeyIcon from "../../../assets/icons/passkey2.svg";
import messageIcon from "../../../assets/icons/message2.svg";
import operaIcon from "../../../assets/icons/operaicon.svg";
import parallelIcon from "../../../assets/icons/parallel2.svg";
import person2Icon from "../../../assets/icons/person2.svg";
import profil2Icon from "../../../assets/icons/person_add2.svg";
import profilIcon from "../../../assets/icons/profile.svg";
import quickIcon from "../../../assets/icons/quick.svg";
import quick2Icon from "../../../assets/icons/quick2.svg";
import reconnectIcon from "../../../assets/icons/reload2.svg";
import samplerIcon from "../../../assets/icons/sampler.svg";
import sampler2Icon from "../../../assets/icons/sampler2.svg";
import server2Icon from "../../../assets/icons/server2.svg";
import settingsIcon from "../../../assets/icons/settings.svg";
import timeIcon from "../../../assets/icons/time2.svg";
import toolIcon from "../../../assets/icons/tool.svg";
import tool2Icon from "../../../assets/icons/tool2.svg";
import disconnectIcon from "../../../assets/icons/unlink2.svg";
import validIcon from "../../../assets/icons/valid.svg";
import visibilityIcon from "../../../assets/icons/visibility2.svg";
import {
  FontSizes,
  Fonts,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import { mcpAvatar } from "../../hooks/useHubMcp";
import {
  isHubModelsBusy,
  runHubModels,
  useHubModels,
} from "../../hooks/useHubModels";
import { useResponsive } from "../../hooks/useResponsive";
import { useRetainedValue } from "../../hooks/useRetainedValue";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { getLocale, useT } from "../../i18n";
import { formatBytes } from "../../services/ai/providers/huggingFaceCatalog";
import { refreshInstalledLlamaModels } from "../../services/ai/providers/LlamaDesktopProvider";
import { getInstalledLlamaModels } from "../../services/ai/providers/LlamaProvider";
import {
  HUB_PROVIDER_ID,
  getEnabledProviders,
  getHubLabel,
  serializeProviders,
} from "../../services/ai/providers/sources";
import { AppEvents } from "../../services/events";
import { DB } from "../../services/db/DatabaseService";
import { HubSync } from "../../services/hub/HubSync";
import { showInAppNotification } from "../../services/notifications/InAppNotifications";
import {
  PasskeyService,
  isPasskeyCancelled,
} from "../../services/hub/PasskeyService";
import {
  HostStatus,
  HubDevice,
  HubProfile,
  HubSettings,
  HubStatus,
  LlamaStatus,
  McpAction,
  McpServerSummary,
  NearbyHub,
  PairedHub,
  SamplerHub,
  hubErrorCode,
  hubErrorText,
} from "../../services/hub/SamplerHubService";
import {
  CTX_SIZE_OPTIONS,
  KEEP_ALIVE_OPTIONS,
  PARALLEL_OPTIONS,
} from "../../services/hub/modelOptions";
import { cleanHubLines } from "../../services/logging/Logger";
import { exportLogs, logsFileName } from "../../services/logging/exportLogs";
import { Settings } from "../../services/settings/SettingsService";
import ActionButton from "../ui/ActionButton";
import AppIcon, { type IconSource } from "../ui/AppIcon";
import AutoWidthInput from "../ui/AutoWidthInput";
import CardGrid, { type GridCard } from "../ui/CardGrid";
import FloatingButton from "../ui/FloatingButton";
import Group from "../ui/Group";
import IconButton from "../ui/IconButton";
import MetricChart, { CHART_POINTS } from "../ui/MetricChart";
import NotificationModal, { type ModalButton } from "../ui/NotificationModal";
import Slider from "../ui/Slider";
import TextInputField from "../ui/TextInputField";
import Toggle from "../ui/Toggle";
import { useSliderDragging } from "../ui/lockTextSelection";
import { pressStyle } from "../ui/pressStyle";
import DrawerBackButton from "./DrawerBackButton";
import DrawerSheet, {
  DESKTOP_SHEET_WIDTH,
  SheetKeyboardAwareScrollView,
  SheetScrollView,
} from "./DrawerSheet";
import HelpSheet, {
  type HelpSection,
  markHelpSeen,
  shouldAutoOpenHelp,
} from "./HelpSheet";
import HomeAddSheet from "./HomeAddSheet";
import HomeSections from "./HomeSections";
import HubDeviceSheet from "./HubDeviceSheet";
import HubMcpSection, {
  HubMcpLogsSheet,
  HubMcpOverviewPage,
  HubMcpServerPage,
  mcpActive,
} from "./HubMcpSection";
import HubMcpSheet, { HubFolderSheet } from "./HubMcpSheet";
import HubModelsSection, {
  HubModelPage,
  type HubModelSelection,
} from "./HubModelsSection";
import HubModelsSheet from "./HubModelsSheet";
import HubOnboarding, {
  forgetHubOnboarding,
  isHubOnboardingDone,
} from "./HubOnboarding";
import HubOrbit, {
  HUB_DEVICE_ICONS,
  hubDeviceNodes,
  type OrbitNode,
} from "./HubOrbit";
import HubPairingSheet from "./HubPairingSheet";
import HubProfileSheet, {
  HubPasskeysSheet,
  HubPasswordSheet,
} from "./HubProfileSheet";
import HubQrSheet from "./HubQrSheet";
import SamplerAnimation from "./SamplerAnimation";
import HubSheet from "./HubSheet";
import LogsSheet from "./LogsSheet";
import PageStack from "./PageStack";
import ProfileCard from "./ProfileCard";
import { BarButton, FloatingPill } from "./TopBar";
import {
  dragDrawer,
  drawerWidthFor,
  gestureVelocity,
  releaseOpens,
  samplerDrawerProgress,
  settleDrawer,
  useDockedWidth,
} from "./drawerAnimation";
import { setHomeEditing, useHomeEditing } from "./homeEditing";

const HUB_INACTIVE_AFTER_S = 30 * 24 * 60 * 60;
const USAGE_POLL_MS = 5000;
const WEB_HIDDEN_POLL_MS = 15000;
//a connected hub answers far sooner
const STATUS_TIMEOUT_MS = 8000;
//matches client connect timeout on relays
const WEB_STATUS_TIMEOUT_MS = 15000;
//show offline before client timeout
const answerWithin = <T,>(
  answer: Promise<T>,
  timeoutMs = STATUS_TIMEOUT_MS,
): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const silent = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("no answer")), timeoutMs);
  });
  return Promise.race([answer, silent]).finally(() => clearTimeout(timer));
};
const OVERVIEW_POLL_MS = 10000;
//same column as the chat: 840 wide with 16 on each side
const PAGE_MAX_WIDTH = 840 - 2 * Spacing.xl2;
const TWO_COLUMN_PROFILES_MIN_WIDTH = 560;
const TILE_MIN_WIDTH = 150;
//slider beside its text on desktop
const SLIDER_WIDTH = 320;
const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
//title bar, then the top bar and its padding
const CONTENT_TOP = (isTauri ? 32 : 0) + 60 + Spacing.xl2;

//cards the home can show, a new home starts with the first two
const HOME_SECTIONS = [
  "orbit",
  "profiles",
  "processor",
  "memory",
  "models",
  "mcp",
  "hub",
] as const;
type HomeSection = (typeof HOME_SECTIONS)[number];
const DEFAULT_HOME_SECTIONS: HomeSection[] = ["orbit", "profiles"];
//layout before it followed the profile
const HOME_SECTIONS_KEY = "samplerHomeSections";

type Page =
  | "home"
  | "profiles"
  | "models"
  | "mcp"
  | "performance"
  | "preferences";
//pages pushed from a section page
type SubPage = Page | "profile" | "modelPreferences" | "mcpPreferences";
type Detail = HubModelSelection;
type HubState = "checking" | "online" | "offline" | "revoked" | "outdated";

const failedState = (e: unknown): HubState => {
  const code = hubErrorCode(e);
  return code === "Unauthorized"
    ? "revoked"
    : code === "Outdated"
      ? "outdated"
      : "offline";
};
type Modal = {
  title: string;
  message?: string;
  messageAlign?: "left" | "center";
  buttons: ModalButton[];
  loading?: boolean;
};

type SamplerScreenProps = {
  visible?: boolean;
  transitionProgress?: Animated.Value;
  mainTranslateX?: Animated.AnimatedInterpolation<number>;
  isLargeScreen: boolean;
  isDesktop: boolean;
  //sidebar beside the page instead of a drawer
  docked?: boolean;
  drawerVisible?: boolean;
  onCloseDrawer?: () => void;
  onOpenChat?: () => void;
  //after each reload, pairing or role may have changed
  onHubChanged?: () => void;
  onReadyChange?: (ready: boolean) => void;
  //desktop sidebar open state, 1 open
  collapseProgress?: Animated.Value;
  //browser web requires an online hub
  required?: boolean;
  pairLink?: string | null;
  onPairLinkHandled?: () => void;
  onUnpaired?: () => void;
};

const message = hubErrorText;

const PARENT: Partial<Record<SubPage, SubPage>> = {
  profile: "profiles",
  modelPreferences: "models",
  mcpPreferences: "mcp",
};

const parentOf = (page: SubPage): SubPage | null => PARENT[page] ?? null;

//the nav item a page belongs to
const sectionOf = (page: SubPage): Page => {
  const parent = parentOf(page);
  return parent ? sectionOf(parent) : (page as Page);
};

//admin page of the sampler, desktop app and admin browsers
export default function SamplerScreen({
  visible = true,
  transitionProgress,
  mainTranslateX,
  isLargeScreen,
  isDesktop,
  docked = isDesktop,
  drawerVisible = false,
  onCloseDrawer,
  onOpenChat,
  onHubChanged,
  onReadyChange,
  collapseProgress,
  required = false,
  pairLink = null,
  onPairLinkHandled,
  onUnpaired,
}: SamplerScreenProps) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useColors();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useResponsive();
  const drawerWidth = drawerWidthFor(windowWidth);
  const sheetMaxHeight = windowHeight - insets.top - Spacing.xl2;
  const contentTop =
    (isDesktop && isTauri ? 32 : 0) + insets.top + 60 + Spacing.xl2;

  const [page, setPage] = useState<SubPage>("home");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [selectedMcpServerId, setSelectedMcpServerId] = useState<string | null>(
    null,
  );
  const [myMcpDetail, setMyMcpDetail] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [scrolled, setScrolled] = useState(false);
  //the home page scrolls itself while a section is dragged near an edge
  const homeScrollRef = useAnimatedRef<ScrollView>();
  const sliderDragging = useSliderDragging();
  const [drawerScrolled, setDrawerScrolled] = useState(false);
  const [stackWidth, setStackWidth] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [pairedHub, setPairedHub] = useState<PairedHub | null>(null);
  const [hubState, setHubState] = useState<HubState>("checking");
  const [status, setStatus] = useState<HubStatus | null>(null);
  //texts name the hub after its device
  const hubName = status?.name || pairedHub?.name || "Sampler Hub";
  //last hub answer this session
  const [lastSeen, setLastSeen] = useState<number | null>(null);
  //last usage samples for the performance graphs
  const [usageHistory, setUsageHistory] = useState<{
    cpu: number[];
    memory: number[];
    //hub, llama and mcp share of each sample
    cpuParts: number[][];
    memoryParts: number[][];
  }>({
    cpu: [],
    memory: [],
    cpuParts: [],
    memoryParts: [],
  });
  //latest llama and mcp usage
  const usagePartsRef = useRef({
    llamaCpu: 0,
    llamaMemory: 0,
    mcpCpu: 0,
    mcpMemory: 0,
  });
  const [devices, setDevices] = useState<HubDevice[] | null>(null);
  //when the device list was read, for the inactive flag
  const [devicesAt, setDevicesAt] = useState(0);
  const [profiles, setProfiles] = useState<HubProfile[] | null>(null);
  //measured card heights to fill the shorter column first
  const [profileHeights, setProfileHeights] = useState<Record<string, number>>(
    {},
  );
  //this device's profile
  const [profile, setProfile] = useState<HubProfile | null>(null);
  //null without the admin scope
  const [settings, setSettings] = useState<HubSettings | null>(null);
  const [hostStatus, setHostStatus] = useState<HostStatus | null>(null);
  const [hostBusy, setHostBusy] = useState(false);
  const [hostError, setHostError] = useState<string | null>(null);
  const [thisDeviceId, setThisDeviceId] = useState<string | null>(null);
  const [overview, setOverview] = useState<McpServerSummary[] | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [registries, setRegistries] = useState<string[] | null>(null);
  const [registryDraft, setRegistryDraft] = useState("");
  const [registryError, setRegistryError] = useState<string | null>(null);
  const [registrySheet, setRegistrySheet] = useState(false);
  const [pageWidth, setPageWidth] = useState(0);
  const twoColumnProfiles =
    (isDesktop || isLargeScreen) &&
    (pageWidth === 0 ? isDesktop : pageWidth >= TWO_COLUMN_PROFILES_MIN_WIDTH);
  const [profileSheet, setProfileSheet] = useState<"pick" | "view" | null>(
    null,
  );
  const [passwordSheetVisible, setPasswordSheetVisible] = useState(false);
  const [passkeysSheetVisible, setPasskeysSheetVisible] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<HubProfile | null>(
    null,
  );
  const [pairingVisible, setPairingVisible] = useState(false);
  //new profiles need the hub code
  const [pairingWithCode, setPairingWithCode] = useState(false);
  //sheet opens on create after code
  const [createAfterPairing, setCreateAfterPairing] = useState(false);
  const [helpVisible, setHelpVisible] = useState(false);
  //topic stays through the close animation
  const [helpTopic, setHelpTopic] = useState<"welcome" | "models" | "mcp">(
    "welcome",
  );
  const openHelp = (topic: "welcome" | "models" | "mcp") => {
    markHelpSeen(`sampler:${topic}`);
    setHelpTopic(topic);
    setHelpVisible(true);
  };
  const renderHelpButton = (topic: "welcome" | "models" | "mcp") => (
    <IconButton
      icon={infoIcon}
      label={t("settings.help.open")}
      onPress={() => openHelp(topic)}
      containerSize={40}
      iconOpacity={0.6}
      tintColor={Colors.textPrimary}
    />
  );
  //nearby hub the profile sheet signs into
  const [signInHub, setSignInHub] = useState<NearbyHub | null>(null);
  const [qrMode, setQrMode] = useState<"invite" | "link" | null>(null);
  const [hubSheetVisible, setHubSheetVisible] = useState(false);
  const [homeSections, setHomeSections] = useState<HomeSection[]>(
    DEFAULT_HOME_SECTIONS,
  );
  const homeEditing = useHomeEditing();
  //edits stay here until done, nothing reaches the hub before
  const [homeDraft, setHomeDraft] = useState<HomeSection[] | null>(null);
  const [homeSheetVisible, setHomeSheetVisible] = useState(false);
  //the sections are frozen then, a poll would only render for nothing
  const homePaused = homeEditing || homeSheetVisible;
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [modelsSheetVisible, setModelsSheetVisible] = useState(false);
  const [mcpSheetVisible, setMcpSheetVisible] = useState(false);
  const [folderPick, setFolderPick] = useState<{
    start?: string;
    done: (path: string) => void;
  } | null>(null);
  const [modal, setModal] = useState<Modal | null>(null);
  //hub first run shows its setup
  const [onboarding, setOnboarding] = useState<"admin" | "member" | null>(null);
  //blur saves before the button press lands
  const hubNameBlurAt = useRef(0);
  const [hubNameWidth, setHubNameWidth] = useState(0);
  const [hubNameDraft, setHubNameDraft] = useState<string | null>(null);
  const [hubNameError, setHubNameError] = useState<string | null>(null);
  const [llamaSwitchFrom, setLlamaSwitchFrom] = useState<string | null>(null);
  const [hubLogsSheet, setHubLogsSheet] = useState(false);
  const [mcpLogsServerId, setMcpLogsServerId] = useState<string | null>(null);

  const saveHomeRef = useRef<{
    timer: ReturnType<typeof setTimeout>;
    next: HomeSection[];
  } | null>(null);

  useEffect(() => {
    const read = (raw: string) => {
      if (!raw) return setHomeSections(DEFAULT_HOME_SECTIONS);
      try {
        const saved: unknown = JSON.parse(raw);
        if (!Array.isArray(saved)) return;
        //older layouts held both charts in one card
        const ids = saved.flatMap((id) =>
          id === "performance" ? ["processor", "memory"] : [id],
        );
        //unknown ids come from another version
        const next = ids.filter(
          (id, index): id is HomeSection =>
            HOME_SECTIONS.includes(id) && ids.indexOf(id) === index,
        );
        setHomeSections((prev) =>
          prev.length === next.length && prev.every((id, i) => id === next[i])
            ? prev
            : next,
        );
      } catch {}
    };
    Settings.load()
      .then(async (settings) => {
        if (settings.samplerHomeSections)
          return read(settings.samplerHomeSections);
        //older builds kept the layout on device
        const legacy = await Settings.getLocal(HOME_SECTIONS_KEY);
        if (!legacy) return;
        read(legacy);
        await Settings.set("samplerHomeSections", legacy);
      })
      .catch(() => {});
    //hub sync brings other devices layout
    const sub = DeviceEventEmitter.addListener(
      AppEvents.settingsChanged,
      () => {
        if (saveHomeRef.current) return;
        read(Settings.getCached().samplerHomeSections);
      },
    );
    return () => {
      sub.remove();
      if (!saveHomeRef.current) return;
      clearTimeout(saveHomeRef.current.timer);
      const pending = saveHomeRef.current.next;
      saveHomeRef.current = null;
      Settings.set("samplerHomeSections", JSON.stringify(pending)).catch(
        () => {},
      );
    };
  }, []);

  //leaving the edit any other way drops the draft
  useEffect(() => {
    if (!homeEditing) setHomeDraft(null);
  }, [homeEditing]);

  const changeHomeSections = (next: HomeSection[]) => {
    setHomeSections(next);
    //wait for exit transition before saving
    if (saveHomeRef.current) clearTimeout(saveHomeRef.current.timer);
    const timer = setTimeout(() => {
      saveHomeRef.current = null;
      Settings.set("samplerHomeSections", JSON.stringify(next)).catch(() => {});
    }, 260);
    saveHomeRef.current = { timer, next };
  };

  //every answer also feeds the graphs
  const receiveStatus = useCallback((next: HubStatus) => {
    setStatus(next);
    setLastSeen(Date.now());
    if (next.memory == null) return;
    const known = usagePartsRef.current;
    const cpu = next.cpu ?? 0;
    const memory = next.memory;
    setUsageHistory((prev) => ({
      cpu: [...prev.cpu, cpu].slice(-CHART_POINTS),
      memory: [...prev.memory, memory].slice(-CHART_POINTS),
      cpuParts: [
        ...prev.cpuParts,
        [
          Math.max(0, cpu - known.llamaCpu - known.mcpCpu),
          known.llamaCpu,
          known.mcpCpu,
        ],
      ].slice(-CHART_POINTS),
      memoryParts: [
        ...prev.memoryParts,
        [
          Math.max(0, memory - known.llamaMemory - known.mcpMemory),
          known.llamaMemory,
          known.mcpMemory,
        ],
      ].slice(-CHART_POINTS),
    }));
  }, []);

  const refresh = useCallback(async (): Promise<HubState | null> => {
    const hub = await SamplerHub.getPairedHub();
    setPairedHub(hub);
    setProfile(await SamplerHub.getProfile());
    setHostStatus(
      SamplerHub.canHost()
        ? await SamplerHub.hostStatus().catch(() => null)
        : null,
    );
    setLoaded(true);
    if (!hub) return null;
    SamplerHub.deviceId()
      .then(setThisDeviceId)
      .catch(() => setThisDeviceId(null));
    try {
      const statusTimeout = required ? WEB_STATUS_TIMEOUT_MS : STATUS_TIMEOUT_MS;
      //cold first connect keeps warming
      const first = await answerWithin(SamplerHub.status(hub), statusTimeout).catch((e) => {
        if (failedState(e) !== "offline") throw e;
        return answerWithin(SamplerHub.status(hub), statusTimeout);
      });
      receiveStatus(first);
      setHubState("online");
      const [nextDevices, nextProfiles, nextSettings] = await Promise.all([
        SamplerHub.devices(hub).catch(() => null),
        SamplerHub.profiles(hub).catch(() => null),
        SamplerHub.hubSettings(hub).catch(() => null),
      ]);
      setDevices(nextDevices);
      setDevicesAt(Date.now() / 1000);
      setProfiles(nextProfiles);
      setSettings(nextSettings);
      return "online";
    } catch (e) {
      const next = failedState(e);
      setHubState(next);
      return next;
    } finally {
      //the switch follows pairing and role
      onHubChanged?.();
    }
  }, [onHubChanged, receiveStatus, required]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the paired hub
    refresh();
  }, [refresh]);

  //connections go stale in the background
  useEffect(() => {
    if (!visible && !required) return;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    if (required && typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }
    return () => {
      subscription.remove();
      if (required && typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };
  }, [visible, required, refresh]);

  //usage stays live while the screen shows
  useEffect(() => {
    if ((!visible && !required) || !pairedHub || hubState === "checking")
      return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const statusTimeout = required ? WEB_STATUS_TIMEOUT_MS : STATUS_TIMEOUT_MS;
    const pollMs = !visible && required ? WEB_HIDDEN_POLL_MS : USAGE_POLL_MS;
    const check = () => {
      //local hub may have stopped
      if (SamplerHub.canHost()) {
        SamplerHub.hostStatus()
          .then((next) => live && setHostStatus(next))
          .catch(() => {});
      }
      answerWithin(SamplerHub.status(pairedHub), statusTimeout)
        .catch((e) => {
          //avoid marking offline on transient hiccup
          if (hubState === "online" && failedState(e) === "offline") {
            return answerWithin(SamplerHub.status(pairedHub), statusTimeout);
          }
          throw e;
        })
        .then((next) => {
          if (!live) return;
          if (hubState === "online") return receiveStatus(next);
          //returning hub reloads everything
          return refresh().then(() => {});
        })
        .catch((e) => live && setHubState(failedState(e)))
        //one check at a time
        .finally(() => {
          if (live) timer = setTimeout(check, pollMs);
        });
    };
    timer = setTimeout(check, pollMs);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [visible, required, pairedHub, hubState, refresh, receiveStatus]);

  //the role may have changed since the profile was unlocked
  const role =
    profiles?.find((p) => p.id === profile?.id)?.role ?? profile?.role;
  const isAdmin = role === "admin";
  const online = hubState === "online";
  //hosting is desktop-only
  const canHost = SamplerHub.canHost();
  const hostsHub =
    canHost && !!hostStatus?.id && pairedHub?.id === hostStatus.id;
  //unpair would cut its own host
  const hostedHere = hostsHub && !!hostStatus?.running;
  const showModels = isAdmin && SamplerHub.canManageModels();
  //llama.cpp usage and build for these pages
  const { status: modelsStatus } = useHubModels(
    visible &&
      online &&
      showModels &&
      (page === "performance" ||
        page === "models" ||
        page === "preferences" ||
        (page === "home" &&
          (homeSections.includes("processor") ||
            homeSections.includes("memory") ||
            homeSections.includes("hub")) &&
          !homePaused)),
  );
  const syncLocalLlamaModels = useCallback(() => {
    if (!isTauri || !hostedHere) return;
    const prev = getInstalledLlamaModels()
      .map((m) => m.id)
      .join("\0");
    refreshInstalledLlamaModels()
      .then((next) => {
        if (next.map((m) => m.id).join("\0") !== prev) {
          DeviceEventEmitter.emit(AppEvents.settingsChanged);
          import("@tauri-apps/api/event")
            .then(({ emit }) => emit("llama-models-changed"))
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, [hostedHere]);
  const installedFilesKey = modelsStatus?.installed
    ? modelsStatus.installed.map((m) => m.file).sort().join("\0")
    : null;
  const prevInstalledFilesKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isTauri || !hostedHere || installedFilesKey === null) return;
    const prev = prevInstalledFilesKeyRef.current;
    prevInstalledFilesKeyRef.current = installedFilesKey;
    if (prev !== installedFilesKey) {
      syncLocalLlamaModels();
    }
  }, [hostedHere, installedFilesKey, syncLocalLlamaModels]);
  const runningServers = overview?.filter(
    (server) => server.state === "running",
  );
  //the hub total includes llama and mcp
  const usageParts = {
    llamaCpu: modelsStatus?.cpu ?? 0,
    llamaMemory: modelsStatus?.memory ?? 0,
    mcpCpu:
      runningServers?.reduce((sum, server) => sum + (server.cpu ?? 0), 0) ?? 0,
    mcpMemory:
      runningServers?.reduce((sum, server) => sum + (server.memory ?? 0), 0) ??
      0,
  };
  usagePartsRef.current = usageParts;
  //every profile's servers on desktop, personal servers on mobile
  const showMcpOverview = isAdmin && SamplerHub.canSeeMcpServers();
  const canManageMcp = SamplerHub.canManageMcp();
  const showMcp = showMcpOverview || canManageMcp;

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(
      AppEvents.openSampler,
      (target?: Page) => {
        if (!target) return;
        setSelectedProfile(null);
        setSelectedDeviceId(null);
        setPage(target);
        setHomeEditing(false);
        setScrolled(false);
        refresh();
      },
    );
    return () => sub.remove();
  }, [refresh]);

  //the home orbit shows who is connected now
  useEffect(() => {
    if (!visible || page !== "home" || !online || !pairedHub || homePaused)
      return;
    let live = true;
    const timer = setInterval(() => {
      SamplerHub.devices(pairedHub)
        .then((next) => {
          if (!live) return;
          setDevices(next);
          setDevicesAt(Date.now() / 1000);
        })
        .catch(() => {});
    }, OVERVIEW_POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [visible, page, online, pairedHub, homePaused]);

  //read only, on home, performance and its pages
  useEffect(() => {
    if (
      !visible ||
      (page !== "home" &&
        page !== "performance" &&
        sectionOf(page) !== "mcp") ||
      !showMcpOverview ||
      !online ||
      !pairedHub ||
      (page === "home" && homePaused)
    )
      return;
    let live = true;
    const load = () =>
      SamplerHub.mcpOverview(pairedHub)
        .then((servers) => {
          if (!live) return;
          setOverview(servers);
          setOverviewError(null);
        })
        .catch((e) => live && setOverviewError(message(e)));
    //let the page slide finish before updating state
    const startTimer = setTimeout(load, 300);
    const timer = setInterval(load, OVERVIEW_POLL_MS);
    return () => {
      live = false;
      clearTimeout(startTimer);
      clearInterval(timer);
    };
  }, [visible, page, showMcpOverview, online, pairedHub, homePaused]);

  useEffect(() => {
    if ((page !== "mcp" && page !== "mcpPreferences") || !isAdmin || !online)
      return;
    SamplerHub.mcp()
      .then((api) => api.registries())
      .then(setRegistries)
      .catch(() => setRegistries(null));
  }, [page, isAdmin, online]);

  const closeModal = () => setModal(null);

  const showError = (e: unknown) =>
    setModal({
      title: t("sampler.failed"),
      message: message(e),
      buttons: [
        { text: t("common.ok"), style: "secondary", onPress: closeModal },
      ],
    });

  //first time only, later the toggle turns it on and off
  const startHosting = async () => {
    setHostBusy(true);
    setHostError(null);
    try {
      //a hub left running only needs pairing
      if (!hostStatus?.running) await SamplerHub.setHosting(true);
    } catch (e) {
      console.warn("[Sampler] hosting failed:", e);
      setHostError(t("settings.hub.hostFailed"));
      setHostBusy(false);
      return;
    }
    try {
      await SamplerHub.pairWithThisComputer();
      setProfileSheet("pick");
    } catch (e) {
      setHostError(t(`hubPairing.error.${hubErrorCode(e)}`));
    } finally {
      setHostBusy(false);
      //same check as the connection button
      setHubState("checking");
      refresh();
    }
  };

  const setHosting = async (on: boolean) => {
    setHostBusy(true);
    setHostError(null);
    try {
      await SamplerHub.setHosting(on);
    } catch (e) {
      console.warn("[Sampler] hosting failed:", e);
      setHostError(t("settings.hub.hostFailed"));
    } finally {
      setHostBusy(false);
      await refresh();
    }
  };

  //same as joining from the settings
  const handleProfileDone = (next: HubProfile) => {
    setCreateAfterPairing(false);
    setProfileSheet(null);
    setProfile(next);
    refresh();
    const enabled = getEnabledProviders();
    if (!enabled.includes(HUB_PROVIDER_ID)) {
      Settings.set(
        "enabledProviders",
        serializeProviders([...enabled, HUB_PROVIDER_ID]),
      );
    }
    HubSync.joinedProfile().catch((e) =>
      console.warn("[HubSync] first sync failed:", e),
    );
    startOnboarding(next);
  };

  const handlePasskeySignIn = async () => {
    if (passkeyBusy) return;
    setPasskeyBusy(true);
    setModal({
      title: t("sampler.switch.sampler"),
      message: t("settings.cloud.progress.connecting"),
      messageAlign: "center",
      buttons: [],
      loading: true,
    });
    try {
      const res = await PasskeyService.signIn();
      setModal(null);
      if (res.profile) {
        handleProfileDone(res.profile);
      } else if (res.hub) {
        refresh();
        setProfileSheet("pick");
      }
    } catch (e) {
      if (isPasskeyCancelled(e)) {
        setModal(null);
      } else {
        showError(e);
      }
    } finally {
      setPasskeyBusy(false);
    }
  };

  //first admin device sets up, others join
  const startOnboarding = async (joined: HubProfile) => {
    const hub = await SamplerHub.getPairedHub();
    if (!hub || (await isHubOnboardingDone(hub.id))) return;
    const devices =
      joined.role === "admin"
        ? await SamplerHub.devices(hub).catch(() => null)
        : null;
    setOnboarding(devices && devices.length <= 1 ? "admin" : "member");
  };

  const saveHubName = async () => {
    if (!pairedHub || hubNameDraft === null) return;
    //nothing to send when the name is unchanged
    if (!hubNameDraft.trim() || hubNameDraft.trim() === status?.name) {
      setHubNameDraft(null);
      setHubNameError(null);
      return;
    }
    try {
      await SamplerHub.renameHub(pairedHub, hubNameDraft.trim());
      setHubNameDraft(null);
      setHubNameError(null);
      refresh();
    } catch (e) {
      setHubNameError(t("settings.hub.renameFailed", { error: message(e) }));
    }
  };

  //ask once before hugging face
  const openModelsSheet = () => {
    if (settings?.modelsHuggingface) {
      setModelsSheetVisible(true);
      return;
    }
    setModal({
      title: t("hubModels.huggingFaceTitle"),
      message: t("hubModels.huggingFaceMessage", { hub: getHubLabel() }),
      buttons: [
        { text: t("common.cancel"), style: "secondary", onPress: closeModal },
        {
          text: t("hubModels.huggingFaceAllow"),
          style: "primary",
          onPress: async () => {
            closeModal();
            await changeSettings({ modelsHuggingface: true });
            setModelsSheetVisible(true);
          },
        },
      ],
    });
  };

  const changeSettings = async (patch: Partial<HubSettings>) => {
    if (!pairedHub || !settings) return;
    const wanted = { ...settings, ...patch };
    setSettings(wanted);
    try {
      setSettings(await SamplerHub.setHubSettings(pairedHub, wanted));
    } catch (e) {
      console.warn("[Sampler] hub settings not saved:", e);
      setSettings(settings);
    }
  };

  const installUpdate = async (version: string) => {
    if (!pairedHub) return;
    try {
      await SamplerHub.updateHub(pairedHub, version);
    } catch (e) {
      setModal({
        title: t("hubUpdate.title"),
        message: t("hubUpdate.failed", { error: message(e) }),
        buttons: [
          { text: t("common.ok"), style: "secondary", onPress: closeModal },
        ],
      });
    }
  };

  //asks github now
  const checkUpdate = async () => {
    if (!pairedHub) return;
    try {
      const version = await SamplerHub.checkHubUpdate(pairedHub);
      if (!version) {
        setModal({
          title: t("hubUpdate.title"),
          message: t("hubUpdate.upToDate", { hub: hubName }),
          buttons: [
            { text: t("common.ok"), style: "secondary", onPress: closeModal },
          ],
        });
        return;
      }
      setModal({
        title: t("hubUpdate.title"),
        message: t("hubUpdate.message", {
          version,
          hub: hubName,
          current: status?.version ?? "",
        }),
        buttons: [
          {
            text: t("hubUpdate.later"),
            style: "secondary",
            onPress: closeModal,
          },
          {
            text: t("hubUpdate.install"),
            onPress: () => {
              closeModal();
              installUpdate(version);
            },
          },
        ],
      });
    } catch (e) {
      setModal({
        title: t("hubUpdate.title"),
        message: t("hubUpdate.checkFailed", { error: message(e) }),
        buttons: [
          { text: t("common.ok"), style: "secondary", onPress: closeModal },
        ],
      });
    }
  };

  //local side of an unpairing
  const resetAfterUnpair = async (hub: PairedHub) => {
    await HubSync.forgetHub();
    await forgetHubOnboarding(hub.id);
    if (required) {
      //clear browser copy without recording sync tombstones
      await DB.importBackup([], [], []);
      onUnpaired?.();
    }
    //stale revoked would unpair again
    setHubState("checking");
    setPage("home");
    setDetail(null);
    setSelectedMcpServerId(null);
    setMyMcpDetail(null);
    setProfile(null);
    setStatus(null);
    setLastSeen(null);
    setDevices(null);
    setProfiles(null);
    refresh();
  };

  //hub already forgot this device
  useEffect(() => {
    if (hubState !== "revoked" || !pairedHub) return;
    SamplerHub.forget()
      .then(() => resetAfterUnpair(pairedHub))
      .catch((e) => console.warn("[Sampler] revoked pairing not cleared:", e));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per revocation
  }, [hubState, pairedHub]);

  const unpair = () => {
    //revoked device is cut already
    if (!pairedHub || (hostedHere && hubState !== "revoked")) return;
    setModal({
      title: t("settings.hub.unpairTitle"),
      message: t(
        required ? "settings.hub.unpairMessageWeb" : "settings.hub.unpairMessage",
        { name: pairedHub.name },
      ),
      buttons: [
        { text: t("common.cancel"), style: "secondary", onPress: closeModal },
        {
          text: t("settings.hub.unpair"),
          style: "danger",
          onPress: async () => {
            //an unreachable hub takes a few seconds
            setModal((shown) => shown && { ...shown, loading: true });
            await SamplerHub.unpair(pairedHub);
            closeModal();
            await resetAfterUnpair(pairedHub);
          },
        },
      ],
    });
  };

  //admin actions ask the hub, then reload the lists
  const runAdmin = async (action: () => Promise<void>) => {
    closeModal();
    try {
      await action();
    } catch (e) {
      showError(e);
    }
    refresh();
  };

  const roleLabel = (value: HubProfile["role"]) =>
    value === "admin"
      ? t("settings.hub.roleAdmin")
      : t("settings.hub.roleMember");

  const confirmRemoveProfile = (target: HubProfile) =>
    setModal({
      title: t("sampler.profile.removeTitle", { name: target.name }),
      message: t("sampler.profile.removeMessage", { hub: hubName }),
      buttons: [
        { text: t("common.cancel"), style: "secondary", onPress: closeModal },
        {
          text: t("sampler.profile.remove"),
          style: "danger",
          onPress: () => {
            //its page has nothing left to show
            openPage("profiles");
            runAdmin(() => SamplerHub.removeProfile(pairedHub!, target.id));
          },
        },
      ],
    });

  const openProfile = (target: HubProfile) => {
    if (
      target.id !== profile?.id &&
      (!isAdmin || !pairedHub || !SamplerHub.canManageProfiles())
    )
      return;
    setProfileId(target.id);
    setSelectedProfile(target);
    setProfileSheet("view");
  };

  const saveRegistries = async (urls: string[]) => {
    setRegistryError(null);
    try {
      const api = await SamplerHub.mcp();
      setRegistries(await api.setRegistries(urls));
      setRegistryDraft("");
      setRegistrySheet(false);
    } catch (e) {
      setRegistryError(t("sampler.registryFailed", { error: message(e) }));
    }
  };

  const confirmRemoveRegistry = (url: string) =>
    setModal({
      title: t("sampler.registryRemoveTitle"),
      message: url,
      buttons: [
        { text: t("common.cancel"), style: "secondary", onPress: closeModal },
        {
          text: t("common.remove"),
          style: "danger",
          onPress: () => {
            closeModal();
            saveRegistries((registries ?? []).filter((r) => r !== url));
          },
        },
      ],
    });

  //a device paired without a profile yet has none
  const ownerName = (id?: string | null) =>
    profiles?.find((p) => p.id === id)?.name ?? t("sampler.noProfile");

  //every page opens at the top
  const openPage = (next: SubPage) => {
    setPage(next);
    setHomeEditing(false);
    setScrolled(false);
  };

  const renderToggleRow = (
    label: string,
    help: string,
    checked: boolean,
    onToggle: (value: boolean) => void,
    last = true,
    lit = false,
  ) => (
    <View style={[styles.settingRowVertical, last && { marginBottom: 0 }]}>
      <View style={styles.toggleGroupRow}>
        <View style={styles.toggleGroupContent}>
          <Text style={[styles.settingLabel, lit && styles.litText]}>
            {label}
          </Text>
          <Text style={[styles.helpText, lit && styles.litText]}>{help}</Text>
        </View>
        <Toggle checked={checked} onToggle={onToggle} />
      </View>
    </View>
  );

  //stopped from preferences, started again from its page
  const hubStopped = hostsHub && !hostStatus?.running;

  //betas can break other versions
  const toggleBetaChannel = (value: boolean) => {
    if (!value) {
      changeSettings({ betaChannel: false });
      return;
    }
    setModal({
      title: t("settings.hub.betaWarning.title"),
      message: t("settings.hub.betaWarning.message"),
      buttons: [
        { text: t("common.cancel"), style: "secondary", onPress: closeModal },
        {
          text: t("settings.hub.betaWarning.confirm"),
          style: "danger",
          onPress: () => {
            closeModal();
            changeSettings({ betaChannel: true });
          },
        },
      ],
    });
  };

  const confirmStop = () =>
    setModal({
      title: t("sampler.stopTitle"),
      message: t("sampler.stopMessage"),
      buttons: [
        { text: t("common.cancel"), style: "secondary", onPress: closeModal },
        {
          text: t("sampler.stop"),
          style: "danger",
          onPress: async () => {
            setModal(
              (shown) =>
                shown && {
                  ...shown,
                  message: t("sampler.stopping"),
                  loading: true,
                },
            );
            await setHosting(false);
            closeModal();
            showInAppNotification({
              icon: samplerIcon,
              title: t("sampler.stopped"),
            });
          },
        },
      ],
    });

  const checkConnection = async () => {
    const title = pairedHub?.name ?? "Sampler";
    setHubState("checking");
    setModal({
      title,
      message: t("settings.hub.checking"),
      messageAlign: "center",
      buttons: [],
      loading: true,
    });
    const next = await refresh();
    if (next === "online" || next === null) {
      setModal((shown) => (shown?.loading ? null : shown));
      return;
    }
    const failedMessage = {
      offline: t("settings.hub.offline"),
      revoked: t("settings.hub.revoked", { hub: hubName }),
      outdated: t("settings.hub.outdated", { hub: hubName }),
      checking: t("settings.hub.offline"),
      online: "",
    }[next];
    setModal((shown) => (shown?.loading ? null : shown));
    showInAppNotification({
      icon: samplerIcon,
      title,
      description: failedMessage,
    });
  };

  //hub out of reach, a page of its own
  const renderStopped = () => {
    const connection = {
      checking: t("settings.hub.checking"),
      offline: t("settings.hub.offline"),
      revoked: t("settings.hub.revoked", { hub: hubName }),
      outdated: t("settings.hub.outdated", { hub: hubName }),
      online: "",
    }[hubState];
    const seen =
      hubState === "offline" && lastSeen
        ? t("sampler.lastSeen", {
            time: new Intl.DateTimeFormat(getLocale(), {
              hour: "numeric",
              minute: "2-digit",
            }).format(lastSeen),
          })
        : null;
    return (
      <View style={styles.welcome}>
        <Text style={styles.welcomeText}>{pairedHub?.name}</Text>
        <Text style={styles.welcomeHelp}>
          {hostError ??
            (hubStopped
              ? t("sampler.stopped")
              : [connection, seen].filter(Boolean).join(" · "))}
        </Text>
        <View style={styles.welcomeAction}>
          <Group>
            {hubStopped && (
              <ActionButton
                icon={activateIcon}
                label={t("sampler.start")}
                disabled={hostBusy}
                onPress={() => {
                  setHubState("checking");
                  setHosting(true);
                }}
              />
            )}
            <ActionButton
              icon={reconnectIcon}
              label={t("settings.hub.check")}
              disabled={hubState === "checking"}
              onPress={checkConnection}
            />
            <ActionButton
              icon={disconnectIcon}
              label={t("settings.hub.unpair")}
              onPress={unpair}
            />
          </Group>
        </View>
      </View>
    );
  };

  //members only see their own profile
  const shownProfiles = useMemo(() => {
    const all = profiles ?? (profile ? [profile] : []);
    return isAdmin ? all : all.filter((p) => p.id === profile?.id);
  }, [profiles, profile, isAdmin]);
  //two cards per row
  const profileRows = useMemo(() => {
    const rows: HubProfile[][] = [];
    for (let i = 0; i < shownProfiles.length; i += 2) {
      rows.push(shownProfiles.slice(i, i + 2));
    }
    return rows;
  }, [shownProfiles]);
  const renderProfilesCard = () => (
    <View style={styles.contentCard}>
      <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
        <Text style={styles.settingLabel}>{t("sampler.profiles")}</Text>
        <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
          {t("sampler.profilesHelp", { hub: hubName })}
        </Text>
        <View style={styles.profileTiles}>
          {profileRows.map((row) => (
            <View key={row[0].id} style={styles.profileRow}>
              {row.map((p) => (
                <Pressable
                  key={p.id}
                  style={pressStyle(styles.profileTile, "fadeLight")}
                  onPress={() => openProfile(p)}
                >
                  <ProfileCard
                    name={p.name}
                    butterfly={p.butterfly}
                    createdAt={p.createdAt * 1000}
                    compact
                    active={visible}
                  />
                </Pressable>
              ))}
            </View>
          ))}
        </View>
      </View>
    </View>
  );

  //profile card with its devices, also inside the profile sheet
  const renderProfileDevices = (target: HubProfile, inSheet = false) => {
    //another sheet opens over this one, so close it first
    const leaveSheet = () => {
      if (!inSheet) return;
      setProfileSheet(null);
      setSelectedProfile(null);
    };
    const isSelf = target.id === profile?.id;
    const targetDevices = (devices ?? []).filter(
      (d) => d.profile === target.id,
    );
    //same rule as the orbit
    const connectedIds = new Set(
      hubDeviceNodes(targetDevices, thisDeviceId, devicesAt)
        .filter((node) => node.connected)
        .map((node) => node.key),
    );
    const deviceTiles: GridCard[] = [...targetDevices]
      .sort((a, b) => Number(connectedIds.has(b.id)) - Number(connectedIds.has(a.id)))
      .map((d) => ({
      key: d.id,
      icon: HUB_DEVICE_ICONS[d.kind] ?? operaIcon,
      title: d.name,
      status: [
        d.id === thisDeviceId ? t("settings.hub.thisDevice") : null,
        connectedIds.has(d.id)
          ? t("settings.hub.deviceConnected")
          : t("settings.hub.deviceDisconnected"),
      ]
        .filter(Boolean)
        .join(" · "),
      //green when connected, muted when disconnected
      active: connectedIds.has(d.id),
      onPress: () => {
        leaveSheet();
        setSelectedDeviceId(d.id);
      },
    }));

    const devicesLabel = (
      <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
        {isSelf
          ? t("sampler.myDevices")
          : t("sampler.devicesOf", { name: target.name })}
      </Text>
    );
    const devicesColumn = (
      <View>
        {devicesLabel}
        {deviceTiles.length > 0 ? (
          <CardGrid cards={deviceTiles} minCardWidth={TILE_MIN_WIDTH} maxColumns={3} />
        ) : (
          <Text style={styles.helpText}>{t("hubProfile.noDevices")}</Text>
        )}
      </View>
    );

    const userCard = (
      <ProfileCard
        name={target.name}
        butterfly={target.butterfly}
        createdAt={target.createdAt * 1000}
        compact
        active={visible}
      />
    );
    const actions = isSelf ? (
      <Group>
        <ActionButton
          icon={deviceAddIcon}
          label={t("settings.hub.addMyDevice")}
          onPress={() => {
            leaveSheet();
            setQrMode("link");
          }}
        />
        <ActionButton
          icon={passwordIcon}
          label={t("hubProfile.changeMyPassword")}
          onPress={() => setPasswordSheetVisible(true)}
        />
        {PasskeyService.isSupported() && (
          <ActionButton
            icon={passkeyIcon}
            label={t("hubPasskey.title")}
            onPress={() => setPasskeysSheetVisible(true)}
          />
        )}
      </Group>
    ) : isAdmin && pairedHub ? (
      <Group>
        <ActionButton
          icon={adminAddIcon}
          label={
            target.role === "admin"
              ? t("sampler.profile.makeMember")
              : t("sampler.profile.makeAdmin")
          }
          onPress={() =>
            runAdmin(() =>
              SamplerHub.setProfileRole(
                pairedHub,
                target.id,
                target.role === "admin" ? "member" : "admin",
              ),
            )
          }
        />
        <ActionButton
          icon={binIcon}
          label={t("sampler.profile.remove")}
          onPress={() => {
            leaveSheet();
            confirmRemoveProfile(target);
          }}
        />
      </Group>
    ) : null;

    //desktop keeps the stacked card
    return (
      <View
        key={target.id}
        style={[
          styles.contentCard,
          styles.ownerStack,
          inSheet && { marginBottom: 0 },
        ]}
        onLayout={
          twoColumnProfiles && !inSheet
            ? (e) => {
                const height = e.nativeEvent.layout.height;
                setProfileHeights((prev) =>
                  Math.abs((prev[target.id] ?? 0) - height) < 1
                    ? prev
                    : { ...prev, [target.id]: height },
                );
              }
            : undefined
        }
      >
        {userCard}
        {actions}
        {devicesColumn}
      </View>
    );
  };

  const modelsSection = () => (
    <HubModelsSection onOpenModel={(selection) => setDetail(selection)} />
  );

  const myMcpSection = () => (
    <HubMcpSection
      onOpenServer={(id, title) => setMyMcpDetail({ id, title })}
    />
  );

  const serverStatus = (server: McpServerSummary) =>
    [
      server.state === "running"
        ? t("hubMcp.state.running", { count: server.tools })
        : t(`hubMcp.state.${server.state}`),
      server.memory != null ? formatBytes(server.memory) : null,
    ]
      .filter(Boolean)
      .join(" · ");

  const runMcp = async (id: string, action: McpAction) => {
    closeModal();
    if (!pairedHub) return;
    try {
      setOverview(await SamplerHub.mcpManage(pairedHub, id, action));
    } catch (e) {
      showError(e);
    }
  };

  //one switch per profile starts or stops all its servers
  const switchServers = async (servers: McpServerSummary[], on: boolean) => {
    if (!pairedHub) return;
    try {
      for (const server of servers.filter((s) => s.enabled !== on)) {
        setOverview(
          await SamplerHub.mcpManage(
            pairedHub,
            server.id,
            on ? "start" : "stop",
          ),
        );
      }
    } catch (e) {
      showError(e);
    }
  };

  const confirmRemoveServer = (server: McpServerSummary, owner: string) =>
    setModal({
      title: t("sampler.mcpRemoveTitle", { name: server.title }),
      message: t("sampler.mcpRemoveMessage", { owner, hub: hubName }),
      buttons: [
        { text: t("common.cancel"), style: "secondary", onPress: closeModal },
        {
          text: t("common.remove"),
          style: "danger",
          onPress: () => {
            setSelectedMcpServerId(null);
            runMcp(server.id, "remove");
          },
        },
      ],
    });

  //servers from before profiles belong to admins
  const ownerOf = (server: McpServerSummary) =>
    server.owner ?? profiles?.find((p) => p.role === "admin")?.id;

  //an admin runs anyone's server, its settings stay private
  const renderMcpServer = () => {
    const server = shownMcpServer;
    if (!server) return null;
    const owner = ownerName(ownerOf(server));
    return (
      <HubMcpOverviewPage
        server={server}
        owner={owner}
        onToggle={(on) => runMcp(server.id, on ? "start" : "stop")}
        onRestart={() => runMcp(server.id, "restart")}
        onRemove={() => confirmRemoveServer(server, owner)}
      />
    );
  };

  //one profile, its role and removal
  const renderProfile = () => {
    const target = profiles?.find((p) => p.id === profileId);
    if (!target || !pairedHub) return null;
    const targetDevices = (devices ?? []).filter(
      (d) => d.profile === target.id,
    );
    const count = targetDevices.length;
    const nextRole = target.role === "admin" ? "member" : "admin";
    const targetConnectedIds = new Set(
      hubDeviceNodes(targetDevices, thisDeviceId, devicesAt)
        .filter((node) => node.connected)
        .map((node) => node.key),
    );
    const targetDeviceTiles: GridCard[] = [...targetDevices]
      .sort(
        (a, b) =>
          Number(targetConnectedIds.has(b.id)) -
          Number(targetConnectedIds.has(a.id)),
      )
      .map((d) => {
      const seen =
        d.id === thisDeviceId
          ? t("settings.hub.thisDevice")
          : d.lastSeen && devicesAt - d.lastSeen > HUB_INACTIVE_AFTER_S
            ? t("settings.hub.inactive")
            : null;
      const kind =
        d.kind in HUB_DEVICE_ICONS
          ? (d.kind as "phone" | "desktop" | "web")
          : "other";
      return {
        key: d.id,
        icon: HUB_DEVICE_ICONS[d.kind] ?? operaIcon,
        title: d.name,
        status: [seen ?? t(`hubDevice.kinds.${kind}`)]
          .filter(Boolean)
          .join(" · "),
        active: targetConnectedIds.has(d.id),
        onPress:
          isAdmin || d.id === thisDeviceId
            ? () => setSelectedDeviceId(d.id)
            : undefined,
      };
    });
    return (
      <>
        <View style={styles.contentCard}>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <ProfileCard
              name={target.name}
              butterfly={target.butterfly}
              createdAt={target.createdAt * 1000}
              active={visible}
            />
          </View>
        </View>

        <View style={styles.contentCard}>
          <Group style={styles.infoGroup}>
            {[
              { label: t("settings.hub.role"), value: roleLabel(target.role) },
              { label: t("settings.hub.devices"), value: String(count) },
            ].map((row) => (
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

        {/* devices section */}
        <View style={styles.contentCard}>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("settings.hub.devices")}
            </Text>
            {targetDeviceTiles.length > 0 ? (
              <CardGrid
                cards={targetDeviceTiles}
                minCardWidth={TILE_MIN_WIDTH}
                maxColumns={3}
              />
            ) : (
              <Text style={styles.helpText}>{t("hubProfile.noDevices")}</Text>
            )}
          </View>
        </View>

        {/* actions section */}
        <View style={styles.contentCard}>
          <Group>
            <ActionButton
              icon={adminAddIcon}
              label={
                nextRole === "admin"
                  ? t("sampler.profile.makeAdmin")
                  : t("sampler.profile.makeMember")
              }
              onPress={() =>
                runAdmin(() =>
                  SamplerHub.setProfileRole(pairedHub, target.id, nextRole),
                )
              }
            />
            <ActionButton
              icon={binIcon}
              label={t("sampler.profile.remove")}
              onPress={() => confirmRemoveProfile(target)}
            />
          </Group>
        </View>
      </>
    );
  };

  //servers of each profile
  const renderMcpServers = () => {
    const owners = profiles ?? [];
    return (
      <View style={styles.contentCard}>
        {!!overviewError && (
          <View style={styles.settingRowVertical}>
            <Text style={styles.helpText}>
              {t("hubMcp.failed", { error: overviewError })}
            </Text>
          </View>
        )}
        {owners.map((owner, index) => {
          const servers = (overview ?? []).filter(
            (s) => ownerOf(s) === owner.id,
          );
          return (
            <View
              key={owner.id}
              style={[
                styles.settingRowVertical,
                index === owners.length - 1 && { marginBottom: 0 },
              ]}
            >
              <View
                style={[styles.toggleGroupRow, { marginBottom: Spacing.md }]}
              >
                <View style={styles.toggleGroupContent}>
                  <Text style={styles.settingLabel}>
                    {owner.id === profile?.id
                      ? t("sampler.mcpMine")
                      : owner.name}
                  </Text>
                </View>
                <Toggle
                  checked={servers.some((s) => s.enabled)}
                  onToggle={(on) => switchServers(servers, on)}
                  disabled={servers.length === 0}
                />
              </View>
              {servers.length > 0 ? (
                <CardGrid
                  cards={servers.map((server) => ({
                    key: server.id,
                    title: server.title,
                    avatarUri: mcpAvatar(server),
                    icon: tool2Icon,
                    error: server.state === "failed",
                    active: mcpActive(server.state),
                    status: serverStatus(server),
                    onPress: () => setSelectedMcpServerId(server.id),
                  }))}
                />
              ) : (
                <Text style={styles.helpText}>
                  {overview ? t("sampler.mcpNone") : t("hubMcp.loading")}
                </Text>
              )}
            </View>
          );
        })}
      </View>
    );
  };

  //older hubs lack these settings, both stay on
  const modelsOn = settings?.models !== false;
  const mcpOn = settings?.mcpServers !== false;

  //live graph of the hub processor or memory
  const renderUsageChart = (kind: "processor" | "memory") => {
    if (status?.memory == null) return null;
    const cpuText = (value: number) =>
      t("hubMcp.cpuValue", { value: Math.round(value) });
    const parts = modelsStatus && runningServers ? usageParts : null;
    const average = (samples: number[]) =>
      samples.reduce((sum, sample) => sum + sample, 0) /
      Math.max(1, samples.length);
    const peak = (samples: number[]) => Math.max(0, ...samples);
    const { cpu, memory, cpuParts, memoryParts } = usageHistory;
    const cpuNow = status.cpu ?? 0;
    const split = (
      hub: number,
      llama: number,
      mcp: number,
      text: (value: number) => string,
      history: number[][],
    ) =>
      [
        { label: t("sampler.usageHub"), value: hub },
        { label: t("sampler.usageLlama"), value: llama },
        { label: t("sampler.usageMcp"), value: mcp },
      ].map((part, i) => ({
        ...part,
        text: text(part.value),
        samples: history.map((sample) => sample[i]),
      }));
    if (kind === "processor")
      return (
        <MetricChart
          label={t("sampler.usageCpu")}
          now={cpuText(cpuNow)}
          series={{ samples: cpu, max: 100 }}
          stats={[
            { label: t("sampler.usageAverage"), value: cpuText(average(cpu)) },
            { label: t("sampler.usagePeak"), value: cpuText(peak(cpu)) },
          ]}
          parts={
            parts
              ? split(
                  Math.max(0, cpuNow - parts.llamaCpu - parts.mcpCpu),
                  parts.llamaCpu,
                  parts.mcpCpu,
                  cpuText,
                  cpuParts,
                )
              : undefined
          }
        />
      );
    return (
      <MetricChart
        label={t("sampler.usageMemory")}
        now={formatBytes(status.memory)}
        series={{ samples: memory }}
        stats={[
          {
            label: t("sampler.usageAverage"),
            value: formatBytes(average(memory)),
          },
          { label: t("sampler.usagePeak"), value: formatBytes(peak(memory)) },
        ]}
        parts={
          parts
            ? split(
                Math.max(
                  0,
                  status.memory - parts.llamaMemory - parts.mcpMemory,
                ),
                parts.llamaMemory,
                parts.mcpMemory,
                formatBytes,
                memoryParts,
              )
            : undefined
        }
      />
    );
  };

  const renderPerformance = () => (
    <>
      {renderUsageChart("processor")}
      {renderUsageChart("memory")}
    </>
  );

  //feature switch above its content
  const renderFeatureToggle = (
    label: string,
    help: string,
    on: boolean,
    key: "models" | "mcpServers",
  ) =>
    settings && (
      <View style={[styles.contentCard, on && styles.contentCardLit]}>
        {renderToggleRow(
          label,
          help,
          on,
          (value) => changeSettings({ [key]: value }),
          true,
          on,
        )}
      </View>
    );

  //hub info, then its actions
  const hubRows = () => {
    const connection = {
      checking: t("settings.hub.checking"),
      offline: t("settings.hub.offline"),
      revoked: t("settings.hub.offline"),
      outdated: t("settings.hub.outdated", { hub: hubName }),
      online: status?.direct
        ? t("settings.hub.direct")
        : t("settings.hub.relay"),
    }[hubState];
    const rows = [
      { label: t("settings.hub.connection"), value: connection },
      ...(status
        ? [{ label: t("settings.hub.version"), value: status.version }]
        : []),
      ...(status?.update
        ? [
            {
              label: t("settings.hub.update"),
              value: t("settings.hub.updateAvailable", {
                version: status.update,
              }),
            },
          ]
        : []),
    ];
    return rows;
  };

  const canInstall =
    online && !!status?.update && isAdmin && SamplerHub.canUpdateHub();

  //shared card, rename and update controls only in preferences
  const renderHubCard = (inPreferences = false) => {
    const canRename = inPreferences && online && isAdmin;
    const canCheck = online && isAdmin && SamplerHub.canCheckHubUpdate();
    //the build serving the hub models
    const llamaBuild = showModels && modelsOn ? modelsStatus?.build : null;
    const infoRows = [
      hubRows()[0],
      ...(status ? [{ label: "Sampler Hub", value: status.version }] : []),
      ...(llamaBuild ? [{ label: "llama.cpp", value: llamaBuild }] : []),
    ];
    return (
      <View style={styles.contentCard}>
        {/* side by side on desktop, stacked up to tablets */}
        <View
          style={[
            styles.settingRowVertical,
            { marginBottom: 0 },
            isDesktop && styles.hubIdentityRow,
          ]}
        >
          <View
            style={
              isDesktop && [styles.hubIdentitySide, styles.hubIdentityHero]
            }
          >
            <AppIcon
              source={HUB_DEVICE_ICONS.desktop}
              style={[styles.hostIcon, styles.hostIconLarge]}
              tintColor={Colors.textPrimary}
            />
            <View style={styles.hostNameRow}>
              {canRename && (
                <IconButton
                  icon={hubNameDraft !== null ? activateIcon : editIcon}
                  label={
                    hubNameDraft !== null
                      ? t("settings.hub.renameSave")
                      : t("settings.hub.rename")
                  }
                  size={18}
                  containerSize={32}
                  tintColor={Colors.textPrimary}
                  onPress={() => {
                    if (Date.now() - hubNameBlurAt.current < 300) return;
                    if (hubNameDraft !== null) saveHubName();
                    else setHubNameDraft(status?.name ?? "");
                  }}
                />
              )}
              <View style={styles.hostNameWrap}>
                {hubNameDraft !== null ? (
                  <AutoWidthInput
                    initialWidth={hubNameWidth}
                    style={[
                      styles.hostName,
                      styles.hostNameInRow,
                      styles.hostNameInput,
                    ]}
                    value={hubNameDraft}
                    onChangeText={setHubNameDraft}
                    onBlur={() => {
                      hubNameBlurAt.current = Date.now();
                      saveHubName();
                    }}
                    placeholder={t("settings.hub.name")}
                    placeholderTextColor={Colors.textMuted}
                    autoCorrect={false}
                    autoFocus
                    maxLength={64}
                  />
                ) : (
                  <Text
                    style={[styles.hostName, styles.hostNameInRow]}
                    numberOfLines={1}
                    onLayout={(e) =>
                      setHubNameWidth(e.nativeEvent.layout.width)
                    }
                  >
                    {status?.name ?? pairedHub?.name ?? ""}
                  </Text>
                )}
              </View>
              {canRename && <View style={styles.hostEditSpacer} />}
            </View>
            {hubNameError && (
              <Text style={styles.hostNameError}>{hubNameError}</Text>
            )}
          </View>
          <View style={isDesktop && styles.hubIdentitySide}>
            <Group style={[styles.infoGroup, styles.groupSpacingTight]}>
              {infoRows.map((row) => (
                <ActionButton
                  key={row.label}
                  label={row.label}
                  rightElement={
                    <Text
                      style={styles.infoValue}
                      numberOfLines={1}
                      ellipsizeMode="middle"
                    >
                      {row.value}
                    </Text>
                  }
                />
              ))}
            </Group>
            {inPreferences && settings && (
              <View style={[styles.toggleGroupRow, styles.hubToggleRow]}>
                <Text style={styles.hubToggleLabel}>
                  {t("settings.hub.updateChecks")}
                </Text>
                <Toggle
                  checked={settings.updateChecks}
                  onToggle={(value) => changeSettings({ updateChecks: value })}
                />
              </View>
            )}
            {inPreferences && settings && !(hostsHub && hostStatus?.embedded) && (
              <View style={[styles.toggleGroupRow, styles.hubToggleRow]}>
                <Text style={styles.hubToggleLabel}>
                  {t("settings.hub.betaChannel")}
                </Text>
                <Toggle
                  checked={settings.betaChannel ?? false}
                  onToggle={toggleBetaChannel}
                />
              </View>
            )}
            {inPreferences && canCheck && (
              <Group style={styles.groupSpacingTight}>
                <ActionButton
                  icon={reconnectIcon}
                  label={t("settings.hub.checkUpdate")}
                  onPress={checkUpdate}
                />
              </Group>
            )}
            {/* own group so it stands out */}
            <View style={isDesktop && styles.hubActionsBottom}>
              <Group
                style={[
                  styles.highlightGroup,
                  hostBusy && styles.highlightGroupDisabled,
                ]}
              >
                {hostsHub && !hubStopped ? (
                  <ActionButton
                    icon={disconnectIcon}
                    label={t("settings.hub.stopHosting")}
                    variant="highlight"
                    disabled={hostBusy}
                    onPress={confirmStop}
                  />
                ) : (
                  <ActionButton
                    icon={disconnectIcon}
                    label={t("settings.hub.unpair")}
                    variant="highlight"
                    onPress={unpair}
                  />
                )}
              </Group>
            </View>
          </View>
        </View>
      </View>
    );
  };

  //the hub with its devices turning around it
  const renderHubOrbit = () => {
    const nodes: OrbitNode[] = hubDeviceNodes(
      devices,
      thisDeviceId,
      devicesAt,
      (device) =>
        isAdmin || device.id === thisDeviceId
          ? () => setSelectedDeviceId(device.id)
          : undefined,
    );
    const connectedCount = nodes.filter((node) => node.connected).length;
    return (
      <View style={styles.contentCard}>
        <View style={styles.orbitHeader}>
          <Text style={styles.settingLabel}>{t("settings.hub.devices")}</Text>
          <Text style={styles.infoValue}>
            {connectedCount}/{nodes.length}
          </Text>
        </View>
        <HubOrbit
          hubIcon={HUB_DEVICE_ICONS.desktop}
          nodes={nodes}
          onHubPress={() => setHubSheetVisible(true)}
          active={visible && page === "home"}
          ripple="in"
          remember
          bareHub
        />
      </View>
    );
  };

  //a section the role or the hub cannot show stays saved but hidden
  const homeCatalog: Record<
    HomeSection,
    {
      icon: IconSource;
      label: string;
      available: boolean;
      render: () => ReactNode;
    }
  > = {
    orbit: {
      icon: sampler2Icon,
      label: t("sampler.home.orbit"),
      available: true,
      render: renderHubOrbit,
    },
    profiles: {
      icon: person2Icon,
      label: t("sampler.profiles"),
      available: true,
      render: renderProfilesCard,
    },
    processor: {
      icon: quick2Icon,
      label: t("sampler.usageCpu"),
      available: isAdmin && status?.memory != null,
      render: () => renderUsageChart("processor"),
    },
    memory: {
      icon: quick2Icon,
      label: t("sampler.usageMemory"),
      available: isAdmin && status?.memory != null,
      render: () => renderUsageChart("memory"),
    },
    models: {
      icon: bot2Icon,
      label: t("sampler.home.models"),
      available: showModels && modelsOn,
      render: modelsSection,
    },
    mcp: {
      icon: tool2Icon,
      label: t("sampler.home.mcp"),
      available: showMcp && mcpOn,
      render: () => (
        <>
          {canManageMcp && myMcpSection()}
          {showMcpOverview && renderMcpServers()}
        </>
      ),
    },
    hub: {
      icon: server2Icon,
      label: t("sampler.home.hub"),
      available: true,
      render: renderHubCard,
    },
  };
  //while editing the draft is what shows
  const liveHome = homeEditing ? (homeDraft ?? homeSections) : homeSections;
  const shownHome = liveHome.filter((id) => homeCatalog[id].available);
  const hiddenHome = HOME_SECTIONS.filter(
    (id) => !liveHome.includes(id) && homeCatalog[id].available,
  );
  //keep add button steady while leaving
  const shownHasHidden =
    useRetainedValue(homeEditing ? hiddenHome.length > 0 : null) ?? false;
  const homeItem = (id: HomeSection) => ({
    id,
    icon: homeCatalog[id].icon,
    label: homeCatalog[id].label,
  });

  //the saved list also keeps the sections hidden for now
  const reorderHome = (ids: string[]) => {
    let next = 0;
    setHomeDraft(
      liveHome.map((id) =>
        homeCatalog[id].available ? (ids[next++] as HomeSection) : id,
      ),
    );
  };

  const renderHome = () => (
    <HomeSections
      scrollRef={homeScrollRef}
      topInset={contentTop}
      bottomInset={isDesktop ? 0 : insets.bottom}
      sections={shownHome.map((id) => ({
        id,
        content: homeCatalog[id].render(),
      }))}
      onReorder={reorderHome}
      onRemove={(id) => setHomeDraft(liveHome.filter((s) => s !== id))}
    />
  );

  //my profile first
  const renderProfiles = () => {
    const sorted = [...shownProfiles].sort(
      (a, b) => Number(b.id === profile?.id) - Number(a.id === profile?.id),
    );
    //a lone profile spans the page
    if (!twoColumnProfiles || sorted.length === 1)
      return <>{sorted.map((p) => renderProfileDevices(p))}</>;
    //each card goes under the shorter column, a guess until measured
    const columns: HubProfile[][] = [[], []];
    const heights = [0, 0];
    for (const p of sorted) {
      const guess =
        260 +
        90 *
          Math.ceil(
            (devices ?? []).filter((d) => d.profile === p.id).length / 2,
          );
      const next = heights[1] < heights[0] ? 1 : 0;
      columns[next].push(p);
      heights[next] += profileHeights[p.id] ?? guess;
    }
    return (
      <View style={styles.ownerRowDesktop}>
        {columns.map((column, index) => (
          <View key={index} style={styles.ownerColumnDesktop}>
            {column.map((p) => renderProfileDevices(p))}
          </View>
        ))}
      </View>
    );
  };

  //llama.cpp options for every device, a change restarts it
  const renderModelOptions = () => {
    if (!settings) return null;
    const rows = [
      {
        key: "ctxSize" as const,
        icon: messageIcon,
        label: t("sampler.model.ctx"),
        help: t("sampler.model.ctxHelp"),
        options: CTX_SIZE_OPTIONS,
      },
      {
        key: "keepAlive" as const,
        icon: timeIcon,
        label: t("sampler.model.keepAlive"),
        help: t("sampler.model.keepAliveHelp"),
        options: KEEP_ALIVE_OPTIONS,
      },
      {
        key: "parallel" as const,
        icon: parallelIcon,
        label: t("sampler.model.parallel"),
        help: t("sampler.model.parallelHelp"),
        options: PARALLEL_OPTIONS,
      },
    ];
    return (
      <View style={styles.contentCard}>
        <View style={styles.settingRowVertical}>
          <Text style={styles.settingLabel}>{t("sampler.model.title")}</Text>
          <Text style={styles.helpText}>{t("sampler.model.help")}</Text>
        </View>
        {rows.map((row, index) => (
          <View
            key={row.key}
            style={[
              styles.settingRowVertical,
              isDesktop && styles.toggleGroupRow,
              index === rows.length - 1 && { marginBottom: 0 },
            ]}
          >
            {/* desktop puts the slider at the right of the text */}
            <View style={isDesktop && styles.toggleGroupContent}>
              <Text style={styles.settingLabel}>{row.label}</Text>
              <Text
                style={[
                  styles.helpText,
                  !isDesktop && { marginBottom: Spacing.md },
                ]}
              >
                {row.help}
              </Text>
            </View>
            <Group style={isDesktop && styles.sliderGroup}>
              <Slider
                icon={row.icon}
                options={row.options}
                //older hubs lack these, llama.cpp keeps its defaults
                selectedValue={String(settings[row.key] ?? 0)}
                onSelect={(value) =>
                  changeSettings({ [row.key]: Number(value) })
                }
              />
            </Group>
          </View>
        ))}
      </View>
    );
  };

  const finishHomeEdit = () => {
    //done is the only way to save the draft
    if (homeDraft) {
      changeHomeSections(homeDraft);
      setHomeDraft(null);
    }
    setHomeEditing(false);
  };

  const renderHomeEditButton = () => {
    if (homeEditing) return null;
    return (
      <IconButton
        icon={editIcon}
        label={t("sampler.home.edit")}
        containerSize={40}
        tintColor={Colors.textPrimary}
        onPress={() => setHomeEditing(true)}
      />
    );
  };

  //only admins invite a new profile
  const renderInviteButton = () => (
    <IconButton
      icon={profil2Icon}
      label={t("settings.hub.pairDevice")}
      containerSize={40}
      tintColor={Colors.textPrimary}
      onPress={() => setQrMode("invite")}
    />
  );

  //the back button floats above, the spacers keep the title centered
  const renderPageHeader = (title: string, right?: ReactNode) => (
    <View style={styles.header}>
      <View style={styles.headerSpacer} />
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.headerSpacer, styles.headerRight]}>{right}</View>
    </View>
  );

  //share, nightly build and llama.cpp options
  //the app store build updates it with opera
  const llamaBundled = !!modelsStatus?.bundled;
  //hub reinstalls on channel change
  const llamaSwitching =
    llamaSwitchFrom !== null && modelsStatus?.build === llamaSwitchFrom;
  const llamaBusy = isHubModelsBusy(modelsStatus) || llamaSwitching;

  const switchLlamaChannel = (value: boolean) => {
    setLlamaSwitchFrom(modelsStatus?.build ?? null);
    //same build, nothing to wait for
    setTimeout(() => setLlamaSwitchFrom(null), 20000);
    changeSettings({ modelsNightly: value });
  };

  const llamaStateText = (status: LlamaStatus) => {
    const backend = status.backend ?? "cpu";
    if (status.state === "installing") return t("hubModels.installing");
    if (status.state === "failed")
      return t("hubModels.startFailed", { error: status.message ?? "" });
    if (status.state === "running")
      return t(
        status.channel === "nightly"
          ? "hubModels.runningNightly"
          : "hubModels.running",
        { backend },
      );
    return t("hubModels.idle");
  };

  const renderModelSettings = () => (
    <>
      {modelsOn && modelsStatus && (
        <View style={styles.contentCard}>
          {!modelsStatus.build && !llamaBundled && (
            <View
              style={[
                styles.settingRowVertical,
                { marginBottom: Spacing.md },
              ]}
            >
              <Group style={llamaBusy && styles.highlightGroupDisabled}>
                <ActionButton
                  icon={reconnectIcon}
                  label={t("sampler.model.installBuild")}
                  disabled={llamaBusy}
                  onPress={() =>
                    runHubModels((api) => api.update()).catch(showError)
                  }
                />
              </Group>
              {llamaBusy && (
                <Text style={[styles.helpText, { marginTop: Spacing.md }]}>
                  {t("sampler.model.checkAfterInstall")}
                </Text>
              )}
            </View>
          )}
          <Text style={styles.helpText}>{llamaStateText(modelsStatus)}</Text>
        </View>
      )}
      {modelsOn && renderModelOptions()}
    </>
  );

  const renderModels = () => {
    return (
      <>
        {renderFeatureToggle(
          t("sampler.feature.models"),
          t("sampler.feature.modelsHelp", { hub: hubName }),
          modelsOn,
          "models",
        )}
        {modelsOn && modelsSection()}
        {modelsOn && settings && (
          <Group style={styles.groupSpacing}>
            <Pressable
              style={pressStyle(
                styles.toggleGroupRowItem,
                styles.toggleGroupCardPressed,
              )}
              onPress={() => openPage("modelPreferences")}
            >
              <View style={styles.toggleGroupRow}>
                <View style={styles.toggleGroupContent}>
                  <Text style={styles.settingLabel}>
                    {t("sampler.nav.preferences")}
                  </Text>
                  <Text style={styles.helpText}>
                    {t("sampler.model.preferencesHelp")}
                  </Text>
                </View>
                <AppIcon
                  source={rightArrowIcon}
                  style={[styles.menuIcon, { marginRight: Spacing.md }]}
                  tintColor={Colors.textMuted}
                />
              </View>
            </Pressable>
          </Group>
        )}
      </>
    );
  };

  const renderMcpPreferences = () => (
    <>
      {/* where the sampler looks for mcp servers */}
      {online && isAdmin && registries && (
        <View style={styles.contentCard}>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Text style={styles.settingLabel}>{t("sampler.registries")}</Text>
            <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
              {registryError ?? t("sampler.registriesHelp", { hub: hubName })}
            </Text>
            {registries.length > 0 && (
              <Group style={styles.groupSpacingTight}>
                {registries.map((url) => (
                  <ActionButton
                    key={url}
                    icon={binIcon}
                    label={url}
                    onPress={() => confirmRemoveRegistry(url)}
                  />
                ))}
              </Group>
            )}
            <Group>
              <ActionButton
                icon={add2Icon}
                label={t("sampler.addRegistry")}
                onPress={() => setRegistrySheet(true)}
              />
            </Group>
          </View>
        </View>
      )}
    </>
  );

  const renderMcp = () => (
    <>
      {renderFeatureToggle(
        t("sampler.feature.mcp"),
        t("sampler.feature.mcpHelp"),
        mcpOn,
        "mcpServers",
      )}
      {canManageMcp && mcpOn && myMcpSection()}
      {showMcpOverview && mcpOn && renderMcpServers()}
      {mcpOn && online && isAdmin && (
        <Group style={styles.groupSpacing}>
          <Pressable
            style={pressStyle(
              styles.toggleGroupRowItem,
              styles.toggleGroupCardPressed,
            )}
            onPress={() => openPage("mcpPreferences")}
          >
            <View style={styles.toggleGroupRow}>
              <View style={styles.toggleGroupContent}>
                <Text style={styles.settingLabel}>
                  {t("sampler.nav.preferences")}
                </Text>
                <Text style={styles.helpText}>{t("sampler.registries")}</Text>
              </View>
              <AppIcon
                source={rightArrowIcon}
                style={[styles.menuIcon, { marginRight: Spacing.md }]}
                tintColor={Colors.textMuted}
              />
            </View>
          </Pressable>
        </Group>
      )}
    </>
  );

  //hub lines live in memory
  const loadHubLogs = async () => {
    const outdated = new Error(t("sampler.logsOutdated", { hub: hubName }));
    if (!pairedHub) throw outdated;
    try {
      const lines = await SamplerHub.hubLogs(pairedHub, 500);
      return {
        header: `${hubName} ${status?.version ?? ""}`.trim(),
        lines: cleanHubLines(lines, 500),
      };
    } catch (e) {
      throw hubErrorCode(e) === "Outdated" ? outdated : e;
    }
  };

  const renderPreferences = () => {
    const hasRelays = !!status?.relays?.length;
    return (
      <>
        {/* a pending update comes first */}
        {canInstall && (
          <View style={styles.contentCard}>
            <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
              <Text style={styles.settingLabel}>
                {t("settings.hub.updateReady")}
              </Text>
              <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
                {t("hubUpdate.message", {
                  version: status!.update!,
                  hub: hubName,
                  current: status!.version,
                })}
              </Text>
              <Group style={styles.highlightGroup}>
                <ActionButton
                  icon={downloadIcon}
                  label={t("settings.hub.installUpdate")}
                  variant="highlight"
                  onPress={() => installUpdate(status!.update!)}
                />
              </Group>
            </View>
          </View>
        )}

        {renderHubCard(true)}

        {/* what the hub does on its own */}
        {online && (!!settings || hasRelays) && (
          <View style={styles.contentCard}>
            {settings && (
              <>
                {renderToggleRow(
                  t("settings.hub.lanDiscovery"),
                  t("settings.hub.lanDiscoveryHelp", { hub: hubName }),
                  settings.lanDiscovery,
                  (value) => changeSettings({ lanDiscovery: value }),
                  false,
                )}
                {renderToggleRow(
                  t("settings.hub.passkeyLogin"),
                  t("settings.hub.passkeyLoginHelp", { hub: hubName }),
                  settings.passkeyLogin ?? true,
                  (value) => changeSettings({ passkeyLogin: value }),
                  false,
                )}
                {renderToggleRow(
                  t("settings.hub.shareProviders", { hub: hubName }),
                  t("settings.hub.shareProvidersHelp", { hub: hubName }),
                  settings.shareProviders,
                  (value) => changeSettings({ shareProviders: value }),
                  !hasRelays && !(showModels && modelsOn && !llamaBundled),
                )}
                {showModels &&
                  modelsOn &&
                  !llamaBundled &&
                  renderToggleRow(
                    t("sampler.model.nightly"),
                    t("sampler.model.nightlyHelp"),
                    settings.modelsNightly,
                    switchLlamaChannel,
                    !hasRelays,
                  )}
              </>
            )}
            {/* only when not the public n0 relays */}
            {hasRelays && (
              <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
                <Text style={styles.settingLabel}>
                  {t("settings.hub.customRelay")}
                </Text>
                <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
                  {t("settings.hub.customRelayHelp", { hub: hubName })}
                </Text>
                <Group style={styles.infoGroup}>
                  {status!.relays!.map((url) => (
                    <ActionButton key={url} label={url} />
                  ))}
                </Group>
              </View>
            )}
          </View>
        )}

        {/* hub lines since start */}
        {online && isAdmin && SamplerHub.canReadHubLogs() && (
          <View style={styles.contentCard}>
            <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
              <Text style={styles.settingLabel}>
                {t("sampler.logs", { hub: hubName })}
              </Text>
              <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
                {t("sampler.logsHelp", { hub: hubName })}
              </Text>
              <Group>
                <ActionButton
                  icon={visibilityIcon}
                  label={t("logs.show")}
                  onPress={() => setHubLogsSheet(true)}
                />
                <ActionButton
                  icon={exportIcon}
                  label={t("logs.export")}
                  onPress={() =>
                    loadHubLogs()
                      .then(({ header, lines }) =>
                        exportLogs(
                          header,
                          lines,
                          logsFileName("sampler-hub-logs"),
                        ),
                      )
                      .catch(showError)
                  }
                />
              </Group>
            </View>
          </View>
        )}
      </>
    );
  };

  const pageTitles: Record<SubPage, string> = {
    home: t("sampler.nav.home"),
    profiles: t("sampler.nav.profiles"),
    models: t("hubModels.pageTitle"),
    mcp: t("hubMcp.pageTitle"),
    performance: t("sampler.performance"),
    preferences: t("sampler.nav.preferences"),
    modelPreferences: t("sampler.nav.preferences"),
    mcpPreferences: t("sampler.nav.preferences"),
    profile: profiles?.find((p) => p.id === profileId)?.name ?? "",
  };

  //one group per family, like the settings sidebar
  type NavItem = { page: Page; icon: IconSource };
  const navGroups = (
    [
      [
        { page: "home", icon: homeIcon },
        { page: "profiles", icon: profilIcon },
        ...(isAdmin ? [{ page: "performance" as const, icon: quickIcon }] : []),
      ],
      [
        ...(showModels ? [{ page: "models" as const, icon: botIcon }] : []),
        ...(showMcp ? [{ page: "mcp" as const, icon: toolIcon }] : []),
        { page: "preferences", icon: settingsIcon },
      ],
    ] as NavItem[][]
  ).filter((items) => items.length > 0);
  const navItems = navGroups.flat();
  //a page the role no longer opens falls back home
  const shownPage = navItems.some((item) => item.page === sectionOf(page))
    ? page
    : "home";
  const section = sectionOf(shownPage);

  //open sheets keep the back press for themselves
  const sheetOpen =
    helpVisible ||
    homeSheetVisible ||
    pairingVisible ||
    profileSheet !== null ||
    passwordSheetVisible ||
    passkeysSheetVisible ||
    qrMode !== null ||
    selectedDeviceId !== null ||
    modelsSheetVisible ||
    hubLogsSheet ||
    mcpSheetVisible ||
    folderPick !== null ||
    mcpLogsServerId !== null ||
    detail !== null ||
    selectedMcpServerId !== null ||
    myMcpDetail !== null;

  const handleBack = useCallback(
    () => openPage(parentOf(shownPage) ?? "home"),
    [shownPage],
  );

  //android back pops nested subpages before leaving sampler
  useEffect(() => {
    if (!visible || drawerVisible || sheetOpen) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (parentOf(shownPage)) {
        handleBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [visible, drawerVisible, sheetOpen, shownPage, handleBack]);

  const [prevDrawerVisible, setPrevDrawerVisible] = useState(drawerVisible);
  if (drawerVisible !== prevDrawerVisible) {
    setPrevDrawerVisible(drawerVisible);
    if (drawerVisible) setDrawerScrolled(false);
  }

  useEffect(() => {
    if (docked) return;
    if (drawerVisible) {
      Keyboard.dismiss();
      settleDrawer(samplerDrawerProgress, true);
    } else {
      settleDrawer(samplerDrawerProgress, false);
    }
  }, [drawerVisible, docked]);

  const drawerPanResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) =>
          gestureState.dx < -10 &&
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy),
        onPanResponderMove: (_, gestureState) => {
          dragDrawer(samplerDrawerProgress, 1 + gestureState.dx / drawerWidth);
        },
        onPanResponderRelease: (_, gestureState) => {
          const open = releaseOpens(
            1 + gestureState.dx / drawerWidth,
            gestureState.vx,
          );
          settleDrawer(
            samplerDrawerProgress,
            open,
            gestureVelocity(gestureState.vx, drawerWidth),
          );
          if (!open) onCloseDrawer?.();
        },
        onPanResponderTerminate: () => {
          settleDrawer(samplerDrawerProgress, true);
        },
      }),
    [onCloseDrawer, drawerWidth],
  );

  const renderPageContent = (shown: SubPage) => {
    switch (shown) {
      case "profiles":
        return renderProfiles();
      case "profile":
        return renderProfile();
      case "models":
        return renderModels();
      case "mcp":
        return renderMcp();
      case "performance":
        return renderPerformance();
      case "preferences":
        return renderPreferences();
      case "modelPreferences":
        return renderModelSettings();
      case "mcpPreferences":
        return renderMcpPreferences();
      default:
        return renderHome();
    }
  };

  const renderScrollPage = (shown: SubPage, active: boolean) => (
    //add button lives in the page so it slides with it
    <View style={{ flex: 1 }}>
      {/* focused field scrolls just above the keyboard */}
      <KeyboardAwareScrollView
        //an animated ref is a function ref the types do not know
        ref={
          shown === "home"
            ? (homeScrollRef as unknown as Ref<KeyboardAwareScrollViewRef>)
            : undefined
        }
        scrollEnabled={!sliderDragging}
        bottomOffset={Spacing.xl2}
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: contentTop,
            paddingBottom:
              (shown === "home" && homeEditing ? 96 : 40) +
              (isDesktop ? 0 : insets.bottom),
          },
        ]}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={
          active
            ? (e) => setScrolled(e.nativeEvent.contentOffset.y > 10)
            : undefined
        }
      >
        <View
          style={styles.page}
          onLayout={(e) => {
            const width = e.nativeEvent.layout.width;
            if (width > 0 && width !== pageWidth) setPageWidth(width);
          }}
        >
          {renderPageHeader(
            pageTitles[shown],
            shown === "models" || shown === "mcp"
              ? renderHelpButton(shown)
              : shown === "home"
                ? renderHomeEditButton()
                : shown === "profiles" && isAdmin
                  ? renderInviteButton()
                  : undefined,
          )}
          {renderPageContent(shown)}
        </View>
      </KeyboardAwareScrollView>
      {shown === "home" && (
        <FloatingPill
          visible={homeEditing}
          bottom={Spacing.xl2 + (isDesktop ? 0 : insets.bottom)}
          style={styles.homeEditBarFloat}
        >
          {shownHasHidden && (
            <BarButton
              icon={addIcon}
              onPress={() => setHomeSheetVisible(true)}
            />
          )}
          <BarButton icon={validIcon} onPress={finishHomeEdit} />
        </FloatingPill>
      )}
      {((shown === "models" && modelsOn) ||
        (shown === "mcp" && canManageMcp && mcpOn)) && (
        <View
          style={[
            styles.addModelWrapper,
            { bottom: Spacing.xl2 + (isDesktop ? 0 : insets.bottom) },
          ]}
          pointerEvents="box-none"
        >
          <FloatingButton
            icon={addIcon}
            onPress={() =>
              shown === "mcp" ? setMcpSheetVisible(true) : openModelsSheet()
            }
          />
        </View>
      )}
    </View>
  );

  //not hosting yet, hub off, or no profile on this hub
  const renderWelcome = () => {
    //stored pairing never shows onboarding
    const paired = !!pairedHub;
    if (paired && (!online || hubStopped)) {
      return renderStopped();
    }
    if (paired && !profile) {
      return (
        <View style={styles.welcome}>
          <Text style={styles.welcomeText}>
            {status?.name ?? pairedHub.name}
          </Text>
          <Text style={styles.welcomeHelp}>
            {t("settings.hub.noProfileHelp")}
          </Text>
          <View style={styles.welcomeAction}>
            <Group style={[styles.highlightGroup, styles.groupSpacingTight]}>
              <ActionButton
                icon={profil2Icon}
                label={t("settings.hub.chooseProfile")}
                variant="highlight"
                onPress={() => setProfileSheet("pick")}
              />
            </Group>
            {!hostedHere && (
              <Group>
                <ActionButton
                  icon={disconnectIcon}
                  label={t("settings.hub.unpair")}
                  onPress={unpair}
                />
              </Group>
            )}
          </View>
        </View>
      );
    }
    if (!canHost) {
      return (
        <View style={styles.welcome}>
          <Text style={styles.welcomeText}>{t("sampler.welcome")}</Text>
          <Text style={styles.welcomeHelp}>
            {required ? t("sampler.webRequired") : t("settings.hub.help")}
          </Text>
          <View style={styles.welcomeAction}>
            <Pressable
              style={pressStyle(styles.welcomePill, "surface")}
              onPress={() => {
                setPairingWithCode(false);
                setPairingVisible(true);
              }}
            >
              <Text style={styles.welcomePillText}>{t("sampler.linkHub")}</Text>
            </Pressable>
          </View>
        </View>
      );
    }
    return (
      <View style={styles.welcome}>
        <Text style={styles.welcomeText}>{t("sampler.welcome")}</Text>
        {!!hostError && <Text style={styles.welcomeHelp}>{hostError}</Text>}
        <View style={styles.welcomeAction}>
          <Pressable
            style={pressStyle(styles.welcomePill, "surface")}
            disabled={hostBusy}
            onPress={startHosting}
          >
            <Text style={styles.welcomePillText}>
              {t("sampler.startHosting")}
            </Text>
          </Pressable>
          <Pressable
            style={styles.welcomeLink}
            onPress={() => {
              setPairingWithCode(false);
              setPairingVisible(true);
            }}
          >
            <Text style={styles.welcomeLinkText}>{t("sampler.linkHub")}</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  //the nav and pages need the hub up and a profile
  //a stopped hub may still answer for a moment
  const helpCards: Record<"welcome" | "models" | "mcp", HelpSection[][]> = {
    welcome: [
      [{ body: t("sampler.helpIntro") }],
      [
        ...(canHost
          ? [{ title: t("sampler.startHosting"), body: t("sampler.helpHost") }]
          : []),
        { title: t("sampler.linkHub"), body: t("sampler.helpLink") },
      ],
      [{ title: t("help.howToUse"), body: t("sampler.helpSteps") }],
    ],
    models: [
      [{ body: t("sampler.helpModels", { hub: hubName }) }],
      [{ title: t("help.howToUse"), body: t("sampler.helpModelsSteps") }],
    ],
    mcp: [
      [{ body: t("sampler.helpMcp", { hub: hubName }) }],
      [{ title: t("help.howToUse"), body: t("sampler.helpMcpSteps") }],
    ],
  };

  const hubUp = !!pairedHub && !!profile && online && !hubStopped;
  const ready = hubUp && !onboarding;
  const { dockedWidth, resizeResponder } = useDockedWidth();

  useEffect(() => {
    onReadyChange?.(ready);
  }, [ready, onReadyChange]);

  useEffect(() => {
    if (!visible || !loaded) return;
    const topic: "welcome" | "models" | "mcp" | null = ready
      ? shownPage === "models" || shownPage === "mcp"
        ? shownPage
        : null
      : !(hubUp && onboarding && pairedHub && profile) && !pairedHub
        ? "welcome"
        : null;
    if (!topic) return;
    let cancelled = false;
    shouldAutoOpenHelp(`sampler:${topic}`).then((shouldOpen) => {
      if (cancelled || !shouldOpen) return;
      openHelp(topic);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, loaded, ready, shownPage, hubUp, onboarding, pairedHub, profile]);

  //appears and slides in from left after the chat sidebar leaves
  const navTranslateX = useMemo(
    () =>
      transitionProgress
        ? transitionProgress.interpolate({
            inputRange: [0, 0.5, 1],
            outputRange: [-dockedWidth, -dockedWidth, 0],
          })
        : 0,
    [transitionProgress, dockedWidth],
  );
  const navOpacity = useMemo(
    () =>
      transitionProgress
        ? transitionProgress.interpolate({
            inputRange: [0, 0.55, 1],
            outputRange: [0, 0, 1],
          })
        : 1,
    [transitionProgress],
  );

  const drawerTranslateX = samplerDrawerProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [-drawerWidth, 0],
  });

  const dismissDrawer = () => {
    settleDrawer(samplerDrawerProgress, false);
    onCloseDrawer?.();
  };

  const mobileDrawer = (
    <View
      style={[
        styles.drawerRoot,
        { pointerEvents: drawerVisible ? "auto" : "none" },
      ]}
    >
      <Animated.View
        style={[styles.drawerOverlay, { opacity: samplerDrawerProgress }]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={dismissDrawer} />
      </Animated.View>

      <Animated.View
        style={[
          styles.drawerContent,
          { width: drawerWidth },
          { transform: [{ translateX: drawerTranslateX }] },
        ]}
        {...drawerPanResponder.panHandlers}
      >
        <View style={styles.drawerScrollContainer}>
          <View
            style={[styles.fixedCloseWrapper, { top: 60 }]}
            pointerEvents="box-none"
          >
            <DrawerBackButton
              kind="close"
              onPress={dismissDrawer}
              scrolled={drawerScrolled}
            />
          </View>

          <ScrollView
            onScroll={(e) =>
              setDrawerScrolled(e.nativeEvent.contentOffset.y > 10)
            }
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingTop: 60,
              paddingBottom: 40,
            }}
          >
            <View style={styles.header}>
              <View style={styles.headerSpacer}>
                {pairedHub && !hostedHere && (
                  <IconButton
                    icon={disconnectIcon}
                    label={t("settings.hub.unpair")}
                    onPress={unpair}
                    containerSize={40}
                    iconOpacity={0.6}
                    tintColor={Colors.textPrimary}
                  />
                )}
              </View>
              <Text style={styles.title} numberOfLines={1}>
                {t("sampler.switch.sampler")}
              </Text>
              <View style={styles.headerSpacer} />
            </View>

            {ready &&
              navGroups.map((items, index) => (
                <Group key={index} style={styles.navGroup}>
                  {items.map((item) => (
                    <ActionButton
                      key={item.page}
                      icon={item.icon}
                      iconBadge
                      haptic={false}
                      label={pageTitles[item.page]}
                      onPress={() => {
                        openPage(item.page);
                        dismissDrawer();
                      }}
                    />
                  ))}
                </Group>
              ))}
          </ScrollView>

          <LinearGradient
            colors={[
              Colors.groupedBackground,
              Colors.groupedBackgroundFade,
              Colors.groupedBackgroundClear,
            ]}
            style={styles.screenGradientTop}
            pointerEvents="none"
          />
          <LinearGradient
            colors={[
              Colors.groupedBackgroundClear,
              Colors.groupedBackgroundFade,
              Colors.groupedBackground,
            ]}
            style={styles.screenGradientBottom}
            pointerEvents="none"
          />
        </View>
      </Animated.View>
    </View>
  );

  const selectedMcpServer =
    overview?.find((s) => s.id === selectedMcpServerId) ?? null;
  //keep content mounted during close animation
  const shownDetail = useRetainedValue(detail);
  const shownMcpServer = useRetainedValue(selectedMcpServer);
  const shownMyMcpDetail = useRetainedValue(myMcpDetail);

  //installed model detail sheet
  const hubModelSheet = (
    <DrawerSheet
      visible={detail !== null}
      onClose={() => setDetail(null)}
      title={
        shownDetail
          ? shownDetail.kind === "llama"
            ? shownDetail.name
            : shownDetail.model
          : undefined
      }
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      sheetStyle={[
        styles.sheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.desktopCard}
    >
      <SheetScrollView
        contentContainerStyle={styles.sheetContent}
        keyboardShouldPersistTaps="handled"
      >
        {shownDetail && (
          <HubModelPage
            selection={shownDetail}
            onDeleted={() => {
              setDetail(null);
              syncLocalLlamaModels();
            }}
          />
        )}
      </SheetScrollView>
    </DrawerSheet>
  );

  //mcp server overview detail sheet
  const mcpServerSheet = (
    <DrawerSheet
      visible={selectedMcpServerId !== null && selectedMcpServer !== null}
      onClose={() => setSelectedMcpServerId(null)}
      title={shownMcpServer?.title}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      sheetStyle={[
        styles.sheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.desktopCard}
    >
      <SheetScrollView
        contentContainerStyle={styles.sheetContent}
        keyboardShouldPersistTaps="handled"
      >
        {renderMcpServer()}
      </SheetScrollView>
    </DrawerSheet>
  );

  //personal mcp server detail sheet
  const myMcpServerSheet = (
    <DrawerSheet
      visible={myMcpDetail !== null}
      onClose={() => {
        setMcpLogsServerId(null);
        setMyMcpDetail(null);
      }}
      title={shownMyMcpDetail?.title}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.sheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.desktopCard}
    >
      <SheetKeyboardAwareScrollView
        bottomOffset={Spacing.xl2}
        contentContainerStyle={styles.sheetContent}
        keyboardShouldPersistTaps="handled"
      >
        {shownMyMcpDetail && (
          <HubMcpServerPage
            id={shownMyMcpDetail.id}
            onRemoved={() => {
              setMcpLogsServerId(null);
              setMyMcpDetail(null);
            }}
            onPickFolder={(start, done) => setFolderPick({ start, done })}
            onShowLogs={() => setMcpLogsServerId(shownMyMcpDetail.id)}
          />
        )}
      </SheetKeyboardAwareScrollView>
    </DrawerSheet>
  );

  //add mcp registry sheet
  const closeRegistrySheet = () => {
    setRegistrySheet(false);
    setRegistryDraft("");
    setRegistryError(null);
  };
  const addRegistry = () =>
    registryDraft.trim() &&
    saveRegistries([...(registries ?? []), registryDraft.trim()]);
  const registrySheetView = (
    <DrawerSheet
      visible={registrySheet}
      onClose={closeRegistrySheet}
      title={t("sampler.addRegistry")}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.sheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.desktopCard}
    >
      <SheetScrollView
        contentContainerStyle={styles.sheetContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.sheetCard}>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
              {registryError ?? t("sampler.registriesHelp", { hub: hubName })}
            </Text>
            <Group style={styles.groupSpacingTight}>
              <TextInputField
                icon={server2Icon}
                placeholder="https://registry.example.com"
                clearable
                value={registryDraft}
                onChangeText={setRegistryDraft}
                onSubmitEditing={addRegistry}
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
              />
            </Group>
            <Group
              style={[
                styles.highlightGroup,
                !registryDraft.trim() && styles.highlightGroupDisabled,
              ]}
            >
              <ActionButton
                icon={add2Icon}
                label={t("sampler.addRegistry")}
                variant="highlight"
                disabled={!registryDraft.trim()}
                onPress={addRegistry}
              />
            </Group>
          </View>
        </View>
      </SheetScrollView>
    </DrawerSheet>
  );

  return (
    <>
      <View style={styles.root} pointerEvents={visible ? "box-none" : "none"}>
        {docked && ready && (
          //own view, width runs on the js driver
          <Animated.View
            style={[
              styles.navClip,
              collapseProgress && {
                width: collapseProgress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, dockedWidth],
                }),
              },
            ]}
          >
            <Animated.View
              style={[
                styles.nav,
                {
                  paddingTop: (isTauri ? 32 : 0) + insets.top,
                  width: dockedWidth,
                  opacity: navOpacity,
                  transform: [{ translateX: navTranslateX }],
                },
              ]}
            >
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.navScroll}
              >
                {navGroups.map((items, index) => (
                  <Group key={index} style={styles.navGroup}>
                    {items.map((item) => (
                      <ActionButton
                        key={item.page}
                        icon={item.icon}
                        iconBadge
                        haptic={false}
                        label={pageTitles[item.page]}
                        style={[
                          styles.navButton,
                          section === item.page && styles.navButtonSelected,
                        ]}
                        onPress={() => openPage(item.page)}
                      />
                    ))}
                  </Group>
                ))}
              </ScrollView>
              <View
                //web accepts any css cursor
                style={[styles.resizeHandle, { cursor: "col-resize" } as any]}
                {...resizeResponder.panHandlers}
              />
            </Animated.View>
          </Animated.View>
        )}

        <Animated.View
          style={[
            styles.main,
            mainTranslateX && { transform: [{ translateX: mainTranslateX }] },
          ]}
        >
          {loaded &&
            (ready ? (
              <View
                style={styles.stack}
                onLayout={(e) => setStackWidth(e.nativeEvent.layout.width)}
              >
                {parentOf(shownPage) && (
                  <View
                    style={[styles.backWrapper, { top: contentTop }]}
                    pointerEvents="box-none"
                  >
                    <View style={styles.backColumn} pointerEvents="box-none">
                      <DrawerBackButton
                        kind="back"
                        onPress={handleBack}
                        scrolled={scrolled}
                        pulseKey={shownPage}
                      />
                    </View>
                  </View>
                )}
                {/* switching section swaps pages, only nested pages push */}
                <PageStack
                  key={section}
                  page={shownPage}
                  visible
                  width={stackWidth || 1000}
                  parentOf={parentOf}
                  gestureEnabled={!sheetOpen}
                  onBack={handleBack}
                  renderPage={renderScrollPage}
                />
              </View>
            ) : hubUp && onboarding && pairedHub && profile ? (
              <HubOnboarding
                mode={onboarding}
                hub={pairedHub}
                active={visible}
                profileName={profile.name}
                status={status}
                settings={settings}
                onChangeSettings={changeSettings}
                topInset={contentTop - 44}
                onDone={() => {
                  setOnboarding(null);
                  refresh();
                }}
              />
            ) : (
              <>
                {renderWelcome()}
                {!pairedHub && (
                  <View
                    style={[styles.welcomeHelpButton, { top: contentTop }]}
                    pointerEvents="box-none"
                  >
                    {renderHelpButton("welcome")}
                  </View>
                )}
              </>
            ))}
        </Animated.View>
      </View>

      {!docked && mobileDrawer}

      <HelpSheet
        visible={helpVisible}
        onClose={() => setHelpVisible(false)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
        title={
          helpTopic === "welcome"
            ? t("sampler.switch.sampler")
            : pageTitles[helpTopic]
        }
        animation={helpTopic === "welcome" ? <SamplerAnimation /> : undefined}
        cards={helpCards[helpTopic]}
      />

      <HubPairingSheet
        visible={pairingVisible || !!pairLink}
        link={pairLink}
        onClose={() => {
          setPairingVisible(false);
          onPairLinkHandled?.();
        }}
        onPaired={() => {
          setPairingVisible(false);
          onPairLinkHandled?.();
          refresh();
          setCreateAfterPairing(pairingWithCode);
          setProfileSheet("pick");
        }}
        pairedHub={pairedHub}
        discover
        onNearby={(hub) => {
          setPairingVisible(false);
          setSignInHub(hub);
          setProfileSheet("pick");
        }}
        onPasskey={() => {
          setPairingVisible(false);
          onPairLinkHandled?.();
          handlePasskeySignIn();
        }}
        startWithCode={pairingWithCode}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <HubProfileSheet
        visible={profileSheet !== null}
        hub={pairedHub}
        nearby={pairedHub ? null : signInHub}
        onCreateWithCode={() => {
          setProfileSheet(null);
          setSignInHub(null);
          setPairingWithCode(true);
          setPairingVisible(true);
        }}
        profile={selectedProfile ?? profile}
        devices={devices}
        thisDeviceId={thisDeviceId}
        isSelf={!selectedProfile || selectedProfile.id === profile?.id}
        canManage={isAdmin}
        startOnCreate={createAfterPairing}
        defaultName={Settings.getCached().name}
        onClose={() => {
          setCreateAfterPairing(false);
          setProfileSheet(null);
          setSelectedProfile(null);
        }}
        onDone={handleProfileDone}
        renderView={() => {
          //the list holds the current role
          const shown =
            profiles?.find((p) => p.id === (selectedProfile ?? profile)?.id) ??
            selectedProfile ??
            profile;
          return shown ? renderProfileDevices(shown, true) : null;
        }}
        onSelectDevice={(device) => {
          setProfileSheet(null);
          setSelectedDeviceId(device.id);
        }}
        onToggleRole={(target) => {
          const nextRole = target.role === "admin" ? "member" : "admin";
          runAdmin(async () => {
            await SamplerHub.setProfileRole(pairedHub!, target.id, nextRole);
            refresh();
          });
        }}
        onRemoveProfile={(target) => {
          setProfileSheet(null);
          confirmRemoveProfile(target);
        }}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <HubPasswordSheet
        visible={passwordSheetVisible}
        hub={pairedHub}
        onClose={() => setPasswordSheetVisible(false)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <HubPasskeysSheet
        visible={passkeysSheetVisible}
        hub={pairedHub}
        profile={profile}
        onClose={() => setPasskeysSheetVisible(false)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <HubQrSheet
        visible={qrMode !== null}
        onClose={() => {
          setQrMode(null);
          //an approved device shows up in the list
          refresh();
        }}
        hub={pairedHub}
        mode={qrMode ?? "link"}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <HomeAddSheet
        visible={homeSheetVisible}
        choices={hiddenHome.map(homeItem)}
        onAdd={(id) => setHomeDraft([...liveHome, id as HomeSection])}
        onClose={() => setHomeSheetVisible(false)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <HubSheet
        visible={hubSheetVisible}
        rows={[
          {
            label: t("settings.hub.name"),
            value: status?.name ?? pairedHub?.name ?? "",
          },
          ...hubRows(),
        ]}
        canStop={hostsHub && !hubStopped}
        busy={hostBusy}
        onStop={() => {
          setHubSheetVisible(false);
          confirmStop();
        }}
        onClose={() => setHubSheetVisible(false)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <HubDeviceSheet
        device={devices?.find((d) => d.id === selectedDeviceId) ?? null}
        hub={pairedHub}
        isSelf={selectedDeviceId === thisDeviceId}
        ownerName={ownerName(
          devices?.find((d) => d.id === selectedDeviceId)?.profile,
        )}
        canManage={isAdmin}
        onClose={() => setSelectedDeviceId(null)}
        onChanged={refresh}
        onUnpairSelf={
          hostedHere
            ? undefined
            : () => {
                setSelectedDeviceId(null);
                unpair();
              }
        }
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <HubModelsSheet
        visible={modelsSheetVisible}
        onClose={() => {
          setModelsSheetVisible(false);
          syncLocalLlamaModels();
        }}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      {hubModelSheet}
      <LogsSheet
        visible={hubLogsSheet}
        onClose={() => setHubLogsSheet(false)}
        title={t("sampler.logs", { hub: hubName })}
        load={loadHubLogs}
        fileName={logsFileName("sampler-hub-logs")}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <HubMcpSheet
        visible={mcpSheetVisible}
        onClose={() => setMcpSheetVisible(false)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      {mcpServerSheet}
      {myMcpServerSheet}
      <HubMcpLogsSheet
        serverId={mcpLogsServerId}
        onClose={() => setMcpLogsServerId(null)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      {registrySheetView}
      <HubFolderSheet
        visible={folderPick !== null}
        start={folderPick?.start}
        onPick={(path) => {
          folderPick?.done(path);
          setFolderPick(null);
        }}
        onClose={() => setFolderPick(null)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <NotificationModal
        visible={modal !== null}
        title={modal?.title}
        message={modal?.message}
        messageAlign={modal?.messageAlign}
        buttons={modal?.buttons}
        loading={modal?.loading}
        onClose={() => {
          if (!modal?.loading) closeModal();
        }}
      />
    </>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    root: {
      ...StyleSheet.absoluteFill,
      flexDirection: "row",
    },
    drawerRoot: {
      ...StyleSheet.absoluteFill,
      zIndex: 1000,
      elevation: 1000,
    },
    drawerOverlay: {
      ...StyleSheet.absoluteFill,
      backgroundColor: Colors.scrimDrawer,
    },
    drawerContent: {
      position: "absolute",
      top: 0,
      bottom: 0,
      left: 0,
      backgroundColor: Colors.groupedBackground,
      paddingHorizontal: Spacing.lg2,
      overflow: "hidden",
    },
    drawerScrollContainer: {
      flex: 1,
      position: "relative",
    },
    fixedCloseWrapper: {
      position: "absolute",
      right: 0,
      zIndex: 100,
    },
    screenGradientTop: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: 50,
    },
    screenGradientBottom: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      height: 40,
    },
    //same column as the settings sidebar
    //closed sidebar takes no width
    navClip: {
      zIndex: 10,
      overflow: "hidden",
    },
    nav: {
      flex: 1,
      backgroundColor: Colors.surface,
      borderRightWidth: 2,
      borderRightColor: Colors.border,
      paddingTop: isTauri ? 32 : 0,
      paddingHorizontal: Spacing.lg2,
      zIndex: 10,
    },
    //sits over the border
    resizeHandle: {
      position: "absolute",
      top: 0,
      bottom: 0,
      right: 0,
      width: 8,
    },
    navScroll: {
      paddingTop: Spacing.lg,
      paddingBottom: 40,
    },
    navGroup: {
      marginBottom: Spacing.xxl,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
    },
    navButton: {
      borderRadius: Radius.pill,
    },
    navButtonSelected: {
      backgroundColor: Colors.surfacePressed,
    },
    main: {
      flex: 1,
    },
    //clips the pages sliding in and out
    stack: {
      flex: 1,
      overflow: "hidden",
    },
    backWrapper: {
      position: "absolute",
      top: CONTENT_TOP,
      left: 0,
      right: 0,
      zIndex: 100,
      elevation: 10,
      paddingHorizontal: Spacing.xl2,
    },
    addModelWrapper: {
      position: "absolute",
      left: 0,
      right: 0,
      alignItems: "flex-end",
      zIndex: 100,
      elevation: 10,
      paddingHorizontal: Spacing.xl2,
    },
    backColumn: {
      width: "100%",
      maxWidth: PAGE_MAX_WIDTH,
      alignSelf: "center",
    },
    scroll: {
      paddingTop: CONTENT_TOP,
      paddingBottom: 40,
      paddingHorizontal: Spacing.xl2,
    },
    page: {
      width: "100%",
      maxWidth: PAGE_MAX_WIDTH,
      alignSelf: "center",
    },
    welcomeHelpButton: {
      position: "absolute",
      right: Spacing.xl2,
      alignItems: "flex-end",
      zIndex: 100,
    },
    welcome: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: Spacing.xxl2,
    },
    //same as the chat home greeting
    welcomeText: {
      fontSize: FontSizes.displayLg,
      color: Colors.textPrimary,
      letterSpacing: 1,
      fontFamily: Fonts.display,
      marginVertical: 20,
      textAlign: "center",
    },
    welcomeHelp: {
      fontSize: FontSizes.bodyMd,
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      lineHeight: 20,
      textAlign: "center",
      maxWidth: 420,
    },
    welcomeAction: {
      width: 260,
      marginTop: Spacing.xxl2,
    },
    welcomeLink: {
      alignSelf: "center",
      marginTop: Spacing.xl2,
    },
    welcomeLinkText: {
      fontSize: FontSizes.bodyMd,
      color: Colors.textPrimary,
      fontFamily: Fonts.body,
    },
    welcomePill: {
      alignSelf: "center",
      borderRadius: Radius.xxl,
      paddingVertical: Spacing.md,
      paddingHorizontal: Spacing.xl2,
      backgroundColor: Colors.surface,
    },
    welcomePillText: {
      fontSize: FontSizes.caption,
      color: Colors.textSecondary,
      fontFamily: Fonts.mono,
      textAlign: "center",
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: Spacing.xxxl,
      minHeight: 40,
    },
    headerRight: {
      alignItems: "flex-end",
      justifyContent: "center",
    },
    homeEditBarFloat: {
      zIndex: 100,
      elevation: 10,
    },
    headerSpacer: {
      width: 40,
      height: 40,
    },
    title: {
      flex: 1,
      fontSize: FontSizes.xxxl,
      color: Colors.textPrimary,
      fontFamily: Fonts.display,
      textAlign: "center",
      includeFontPadding: false,
      lineHeight: 40,
    },
    contentCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
      padding: Spacing.md,
      marginBottom: Spacing.xxl2,
    },
    sheetCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
      padding: Spacing.md,
    },
    contentCardLit: {
      backgroundColor: Colors.primary,
    },
    litText: {
      color: Colors.textOnPrimary,
    },
    settingRowVertical: {
      marginBottom: Spacing.xxl,
      zIndex: 10,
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
    toggleGroupRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    toggleGroupContent: {
      flex: 1,
      marginRight: Spacing.lg2,
    },
    toggleGroupRowItem: {
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.md,
    },
    toggleGroupCardPressed: {
      backgroundColor: Colors.surfacePressed,
    },
    menuIcon: {
      width: 18,
      height: 18,
    },
    groupSpacing: {
      marginBottom: Spacing.xxl,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
    },
    sliderGroup: {
      width: SLIDER_WIDTH,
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
    infoGroup: {
      borderWidth: 0,
    },
    orbitHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingRight: Spacing.md,
    },
    infoValue: {
      flexShrink: 1,
      maxWidth: "60%",
      textAlign: "right",
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      fontSize: FontSizes.label,
    },
    //same gap as between the device tiles
    ownerRowDesktop: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: Spacing.xxl2,
    },
    ownerColumnDesktop: {
      flex: 1,
      minWidth: 0,
    },
    ownerStack: {
      gap: Spacing.md,
    },
    profileTiles: {
      gap: Spacing.md,
    },
    profileRow: {
      flexDirection: "row",
      gap: Spacing.md,
    },
    profileTile: {
      flex: 1,
      borderRadius: Radius.xl,
    },
    hostIcon: {
      width: 120,
      height: 120,
      alignSelf: "center",
      marginVertical: Spacing.xl2,
    },
    hubIdentityRow: {
      flexDirection: "row",
      gap: Spacing.md,
    },
    hubIdentitySide: {
      flex: 1,
    },
    hubIdentityHero: {
      justifyContent: "center",
    },
    //info on top, action at the bottom
    hubActionsBottom: {
      marginTop: "auto",
    },
    hostName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.lg,
      color: Colors.textPrimary,
      textAlign: "center",
      marginBottom: Spacing.md,
    },
    hostIconLarge: {
      width: 160,
      height: 160,
    },
    hostNameRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      alignSelf: "center",
      maxWidth: "100%",
      gap: Spacing.xs,
      marginBottom: Spacing.md,
    },
    hostNameWrap: {
      flexShrink: 1,
      minWidth: 0,
    },
    hostEditSpacer: {
      width: 32,
    },
    hostNameInput: {
      padding: 0,
    },
    hostNameError: {
      fontSize: FontSizes.bodyMd,
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      textAlign: "center",
      marginBottom: Spacing.md,
    },
    hostNameInRow: {
      flexShrink: 1,
      marginBottom: 0,
    },
    //lines up with the info rows above
    hubToggleRow: {
      paddingHorizontal: Spacing.lg2,
      marginBottom: Spacing.lg2,
    },
    hubToggleLabel: {
      flex: 1,
      marginRight: Spacing.lg2,
      fontFamily: Fonts.mono,
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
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
    sheetContent: {
      paddingHorizontal: Spacing.lg2,
      gap: Spacing.xxl2,
    },
  });
