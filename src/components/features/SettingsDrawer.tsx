import { invoke } from "@tauri-apps/api/core";
import * as Calendar from "expo-calendar";
import Constants from "expo-constants";
import * as Contacts from "expo-contacts";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import * as Location from "expo-location";
import * as MediaLibrary from "expo-media-library/legacy";
import * as Sharing from "expo-sharing";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import {
  memo,
  ReactNode,
  useCallback,
  useDeferredValue,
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
  Image,
  ImageSourcePropType,
  Keyboard,
  LayoutChangeEvent,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  Platform,
  Pressable,
  PressableStateCallbackType,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { captureRef, releaseCapture } from "react-native-view-shot";
import {
  MODEL_CAPABILITY_KEYS,
  type ModelCapabilityId,
} from "../../../constants/modelCapabilities";
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import {
  hubModelAvatar,
  hubModelName,
  hubModelPublisher,
  useHubModels,
} from "../../hooks/useHubModels";
import { AIModule } from "../../services/ai/AIModule";
import {
  autoPromptTier,
  contextFloorTokens,
} from "../../services/ai/generation/chatGeneration";
import {
  CatalogEntry,
  familyPublisher,
  fetchCatalogEntry,
  fetchFamilies,
  fetchModelDescription,
  formatBytes,
  getCachedFamilies,
  getCatalogEntry,
  hydrateLlamaCatalog,
  inferModelFamily,
  MIN_SEARCH_LENGTH,
  modelAvatarUrl,
  ModelFamily,
  OTHER_FAMILY_ID,
  sameFamilyModels,
  searchModels,
  similarModels,
} from "../../services/ai/providers/huggingFaceCatalog";
import {
  configureLlamaDesktop,
  deleteLlamaModelAsync,
  getLlamaDeviceInfo,
  type LlamaDeviceInfo,
  refreshInstalledLlamaModels,
} from "../../services/ai/providers/LlamaDesktopProvider";
import {
  cancelLlamaDownload,
  deleteLlamaModel,
  downloadLlamaModel,
  getInstalledLlamaModels,
  getLlamaModelLabel,
  getPendingLlamaDownload,
  hydrateLegacyLiteRTModels,
  isLlamaModelDownloaded,
  legacySearchQuery,
  LlamaDownloadCancelled,
  LlamaDownloadSnapshot,
  LlamaModelInfo,
  subscribeLlamaDownload,
} from "../../services/ai/providers/LlamaProvider";
import {
  isLocalModel,
  LocalModelSheet,
} from "../../services/ai/providers/LocalProvider";
import {
  getCachedModels,
  hydrateModelCache,
  setCachedModels,
} from "../../services/ai/providers/modelCache";
import {
  getModelsError,
  OpenAIProvider,
} from "../../services/ai/providers/OpenAIProvider";
import {
  activeSourceKey,
  buildSources,
  getEnabledProviders,
  getHubLabel,
  getHubServers,
  getOllamaServers,
  getOllamaTuning,
  getOnDeviceDisabledModels,
  getOpenAIApiKeyById,
  getOpenAIServers,
  getPromptTierOverride,
  HUB_PROVIDER_ID,
  hubModelKeyOf,
  hubProviderKind,
  isLocalUrl,
  isProviderSupported,
  newOpenAIServerId,
  OllamaServer,
  OPENAI_PROVIDER_ID,
  openAIServerNames,
  patchHubServer,
  PROMPT_TIERS,
  serializeProviders,
  serializeServers,
  setLlamaPromptTier,
  setOnDeviceCapabilities,
  setOnDeviceDisabledModels,
  setOpenAIApiKey,
  splitHubModelKey,
  type PromptTier,
} from "../../services/ai/providers/sources";
import {
  parseQuickFlowOptionId,
  quickFlowOptionId,
} from "../../services/ai/quickFlow";
import { ITool } from "../../services/ai/tools/ITool";
import {
  ToolManager,
  WIDGET_OPTION,
} from "../../services/ai/tools/ToolManager";
import { openExternalUrl } from "../../services/ai/utils/openExternalUrl";
import {
  isDefaultAssistant,
  openAssistantSettings,
} from "../../services/assistant/DefaultAssistant";
import { BackupService } from "../../services/BackupService";
import { CloudUserInfo } from "../../services/cloud/CloudProvider";
import {
  CLOUD_PROVIDERS,
  getCloudProviderDefinition,
} from "../../services/cloud/registry";
import { CloudSync } from "../../services/CloudSyncService";
import { AppEvents } from "../../services/events";
import { HubSync } from "../../services/hub/HubSync";
import {
  CTX_SIZE_OPTIONS,
  KEEP_ALIVE_OPTIONS,
  LLAMA_SERVER_URL,
  optionLabel,
  PARALLEL_OPTIONS,
} from "../../services/hub/modelOptions";
import {
  HubProfile,
  HubStatus,
  PairedHub,
  SamplerHub,
} from "../../services/hub/SamplerHubService";
import { exportLogs, logsFileName } from "../../services/logging/exportLogs";
import { recentLogs } from "../../services/logging/Logger";
import { getReportContext } from "../../services/logging/ReportContext";
import { McpService } from "../../services/mcp/McpService";
import { McpServerConfig } from "../../services/mcp/types";
import {
  OVERLAY_SHORTCUTS,
  pushDesktopOverlayConfig,
} from "../../services/overlay/desktopOverlay";
import { hasPlatformFeature, isAppStore } from "../../services/platform";
import { PluginRegistry } from "../../services/plugins/PluginRegistry";
import {
  isScreenSaverActive,
  openScreenSaverSettings,
} from "../../services/screensaver/ScreenSaver";
import { AppSettings, Settings } from "../../services/settings/SettingsService";
import { collectRawLogs } from "../../services/settingsWindow";
import { TTS_SPEEDS } from "../../services/speech/engines";
import { STT, WhisperSTT } from "../../services/speech/STTService";
import { TTS } from "../../services/speech/TTSService";
import { SyncPrefs, SyncPrefsStore } from "../../services/SyncPrefs";
import ActionButton from "../ui/ActionButton";
import AutoWidthInput from "../ui/AutoWidthInput";
import CardGrid, { CardGridSkeleton, type GridCard } from "../ui/CardGrid";
import Checkbox from "../ui/Checkbox";
import DownloadProgress, { throttleProgress } from "../ui/DownloadProgress";
import FloatingButton from "../ui/FloatingButton";
import FloatingSearchBar, {
  FLOATING_SEARCH_SPACER_HEIGHT,
} from "../ui/FloatingSearchBar";
import Group from "../ui/Group";
import IconButton from "../ui/IconButton";
import IconSelector from "../ui/IconSelector";
import ImageCard from "../ui/ImageCard";
import { useSliderDragging } from "../ui/lockTextSelection";
import { renderMarkdown } from "../ui/MarkdownText";
import { showInAppNotification } from "../../services/notifications/InAppNotifications";
import NotificationBanner from "../ui/NotificationBanner";
import NotificationModal, { ModalButton } from "../ui/NotificationModal";
import ProgressBar from "../ui/ProgressBar";
import Selector, { SelectorOption } from "../ui/Selector";
import Skeleton, { DescriptionSkeleton } from "../ui/Skeleton";
import Slider from "../ui/Slider";
import SliderToggle from "../ui/SliderToggle";
import TextInputField from "../ui/TextInputField";
import Toggle from "../ui/Toggle";
import AssistantOverlayAnimation from "./AssistantOverlayAnimation";
import BugReportSheet from "./BugReportSheet";
import CloudAnimation from "./CloudAnimation";
import DrawerSheet, {
  CLIP_OVERFLOW,
  DESKTOP_SHEET_WIDTH,
  SheetBody,
  SheetKeyboardAwareScrollView,
  SheetScrollView,
} from "./DrawerSheet";
import HelpSheet, {
  markHelpSeen,
  shouldAutoOpenHelp,
  type HelpSection,
} from "./HelpSheet";
import { ModelHeaderBackdrop, ModelHeaderLogo } from "./HubModelsSection";
import LogsSheet from "./LogsSheet";
import { selectVoice, useVoice, VOICE_OPTIONS } from "./maestroButterfly";
import MaestroCard from "./MaestroCard";
import PersonalitySheet, {
  personalityParts,
  readPersonality,
  slotWord,
} from "./PersonalitySheet";
import ProfileCard from "./ProfileCard";
import ProvidersAnimation from "./ProvidersAnimation";
import ToolsAnimation from "./ToolsAnimation";
import VoiceDownloadSheet from "./VoiceDownloadSheet";
import VoiceEngineCard from "./VoiceEngineCard";
import WhatsNewSheet from "./WhatsNewSheet";

const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

//ignore accents and case
const normalizeSearch = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const SEARCH_RECENTS_KEY = "settingsSearchRecents";
const MAX_SEARCH_RECENTS = 5;

type SettingsSearchEntry = {
  id: string;
  label: string;
  help?: string;
  body: ReactNode;
  onPress?: () => void;
};

import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef,
} from "react-native-keyboard-controller";
import { useDesktopUpdate } from "../../hooks/useDesktopUpdate";
import { useResponsive } from "../../hooks/useResponsive";
import { useRetainedValue } from "../../hooks/useRetainedValue";
import { useSettingsNotices } from "../../hooks/useSettingsNotices";
import { useVoicePackInstalled } from "../../hooks/useVoicePackInstalled";
import {
  getLaunchAtStartup,
  setLaunchAtStartup,
} from "../../services/desktop/launchAtStartup";
import {
  BANNER_SIZE,
  getAvailableUpdate,
  getBetaChannel,
  getCurrentReleaseNotes,
  getUpdateChecks,
  setBetaChannel,
  setUpdateChecks,
  splitBanner,
  type AppRelease,
  type ReleaseNotes,
} from "../../services/updates/UpdateService";

import { useAnimatedValue } from "../../hooks/useAnimatedValue";
import { setThemeMode, useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT, type TranslationKey } from "../../i18n";
import { pressStyle } from "../ui/pressStyle";
import {
  dragDrawer,
  drawerWidthFor,
  gestureVelocity,
  releaseOpens,
  settingsProgress,
  settleDrawer,
  settleLayoutDrawer,
} from "./drawerAnimation";
import DrawerBackButton from "./DrawerBackButton";
import PageStack from "./PageStack";

import addIcon from "../../../assets/icons/add.svg";
import add2Icon from "../../../assets/icons/add2.svg";
import arrowIcon from "../../../assets/icons/arrow2.svg";
import bot2Icon from "../../../assets/icons/bot2.svg";
import downloadedIcon from "../../../assets/icons/downloaded.svg";
import brainIcon from "../../../assets/icons/brain2.svg";
import reportsIcon from "../../../assets/icons/bug.svg";
import calendarIcon from "../../../assets/icons/calendar2.svg";
import cameraIcon from "../../../assets/icons/camera2.svg";
import cancelIcon from "../../../assets/icons/cancel2.svg";
import activateIcon from "../../../assets/icons/check2.svg";
import cloudIcon from "../../../assets/icons/cloud.svg";
import providerCloudIcon from "../../../assets/icons/cloud2.svg";
import codepinIcon from "../../../assets/icons/codepin2.svg";
import confidentialityIcon from "../../../assets/icons/confidentiality.svg";
import deleteMaestroIcon from "../../../assets/icons/delete.svg";
import deleteIcon from "../../../assets/icons/delete2.svg";
import edit2Icon from "../../../assets/icons/edit2.svg";
import errorIcon from "../../../assets/icons/error2.svg";
import exportIcon from "../../../assets/icons/export2.svg";
import generalIcon from "../../../assets/icons/general.svg";
import githubIcon from "../../../assets/icons/github.svg";
import hyperlinkIcon from "../../../assets/icons/hyperlink2.svg";
import download2Icon from "../../../assets/icons/import2.svg";
import informationIcon from "../../../assets/icons/info.svg";
import infoIcon from "../../../assets/icons/info2.svg";
import keyIcon from "../../../assets/icons/key2.svg";
import laptopIcon from "../../../assets/icons/laptop2.svg";
import linkIcon from "../../../assets/icons/link2.svg";
import live2Icon from "../../../assets/icons/live2.svg";
import locationIcon from "../../../assets/icons/location2.svg";
import message2Icon from "../../../assets/icons/message2.svg";
import micIcon from "../../../assets/icons/microphone2.svg";
import ollamaIcon from "../../../assets/icons/ollama.svg";
import operaIcon from "../../../assets/icons/operaicon.svg";
import personIcon from "../../../assets/icons/person2.svg";
import phoneIcon from "../../../assets/icons/phone2.svg";
import photoIcon from "../../../assets/icons/photo2.svg";
import plugInIcon from "../../../assets/icons/plug-in2.svg";
import plugOutIcon from "../../../assets/icons/plug-out2.svg";
import profilIcon from "../../../assets/icons/profile.svg";
import reconnectIcon from "../../../assets/icons/reload2.svg";
import reportIcon from "../../../assets/icons/report2.svg";
import returnIcon from "../../../assets/icons/return2.svg";
import samplerNavIcon from "../../../assets/icons/sampler.svg";
import sampler2Icon from "../../../assets/icons/sampler2.svg";
import server2Icon from "../../../assets/icons/server2.svg";
import advancedIcon from "../../../assets/icons/settings.svg";
import supportIcon from "../../../assets/icons/support2.svg";
import time2Icon from "../../../assets/icons/time2.svg";
import toolIcon from "../../../assets/icons/tool.svg";
import tool2Icon from "../../../assets/icons/tool2.svg";
import disconnectIcon from "../../../assets/icons/unlink2.svg";
import videocamIcon from "../../../assets/icons/video2.svg";
import visionIcon from "../../../assets/icons/visibility2.svg";
import websiteIcon from "../../../assets/icons/world2.svg";
import AppIcon, { type IconSource } from "../ui/AppIcon";
const aicoreIcon = require("../../../assets/icons/model/aicore.png");
const appleFmIcon = require("../../../assets/icons/model/foundationmodel.png");
const promptApiIcon = require("../../../assets/icons/model/promptapi.png");

const samplerIcon = require("../../../assets/icons/operaiconEgg.png");

//video stays hidden on device
const LLAMA_CAPABILITY_IDS: readonly ModelCapabilityId[] = [
  "tools",
  "vision",
  "audio",
  "thinking",
];
//aicore exposes text vision tools thinking
const LOCAL_CAPABILITY_IDS: readonly ModelCapabilityId[] = [
  "tools",
  "vision",
  "thinking",
];
//icon set differs from the sheet
const MODEL_CAPABILITY_ICONS = {
  tools: tool2Icon,
  vision: visionIcon,
  thinking: brainIcon,
  audio: micIcon,
  video: videocamIcon,
  live: live2Icon,
} as const satisfies Record<ModelCapabilityId, IconSource>;
const standbyInfoImage = require("../../../assets/images/ImageCard/StandbyInfo.png");

const DRAWER_SYNC_DELAY_MS = 1500;
//hub entry in the account list
const HUB_SYNC_ID = "hub";

type PermissionKey =
  | "microphone"
  | "camera"
  | "location"
  | "photos"
  | "contacts"
  | "calendar";

const PERMISSION_HANDLERS: Record<
  PermissionKey,
  {
    get: () => Promise<{
      status: string;
      granted: boolean;
      canAskAgain?: boolean;
    }>;
    request: () => Promise<{
      status: string;
      granted: boolean;
      canAskAgain?: boolean;
    }>;
  }
> = {
  microphone: {
    get: () => ExpoSpeechRecognitionModule.getPermissionsAsync(),
    request: () => ExpoSpeechRecognitionModule.requestPermissionsAsync(),
  },
  camera: {
    get: () => ImagePicker.getCameraPermissionsAsync(),
    request: () => ImagePicker.requestCameraPermissionsAsync(),
  },
  location: {
    get: () => Location.getForegroundPermissionsAsync(),
    request: () => Location.requestForegroundPermissionsAsync(),
  },
  photos: {
    get: () => MediaLibrary.getPermissionsAsync(),
    request: () => MediaLibrary.requestPermissionsAsync(),
  },
  contacts: {
    get: () => Contacts.getPermissionsAsync(),
    request: () => Contacts.requestPermissionsAsync(),
  },
  calendar: {
    get: () => Calendar.getCalendarPermissions(),
    request: () => Calendar.requestCalendarPermissions(),
  },
};

//plugin help shows the first sentence only
function shortDescription(text: string) {
  const first = text
    .trim()
    .split(/\.\s|\n/)[0]
    .replace(/[\s.:;,]+$/, "");
  return first ? `${first}.` : "";
}

const appVersion = Constants.expoConfig?.version ?? "1.0.0";

const MOBILE_TOOL_NAMES = new Set([
  "contact",
  "calendar",
  "settings",
  "timer",
  "clipboard",
  "send_message",
  "open_app",
]);

type SettingsDrawerProps = {
  visible: boolean;
  onClose: () => void;
  onDataChanged?: () => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
  //fills its own os window instead of floating over the app
  windowed?: boolean;
  initialSubPage?: SettingsTarget;
  //provider whose sheet opens on show
  initialSheet?: { service: string; url: string; search?: string } | null;
  //opens the sheet alone, the drawer stays closed
  sheetOnly?: boolean;
  //an opera://hub/pair link to confirm
  hubPairLink?: string | null;
  onHubPairLinkHandled?: () => void;
};

export type SubPage =
  | "main"
  | "general"
  | "advanced"
  | "maestro"
  | "maestropreferences"
  | "assistantoverlay"
  | "screensaver"
  | "service"
  | "confidentiality"
  | "reports"
  | "tools"
  | "tool"
  | "profile"
  | "cloud"
  | "cloudbackup"
  | "syncchoices"
  | "datamanagement"
  | "mcpservers"
  | "mcpserver"
  | "mcpserversettings"
  | "sociallinks"
  | "updates";

//subpage with optional sheet target
export type SettingsTarget = SubPage | "service:llama";

const subPageOf = (target?: SettingsTarget): SubPage =>
  target === "service:llama" ? "service" : (target ?? "main");

type HelpTopic = "providers" | "cloud" | "syncchoices" | "tools" | "mcp";

//page a subpage steps back to, followed by the header arrow and the android back button
const SUB_PAGE_PARENT: Record<SubPage, SubPage> = {
  main: "main",
  general: "main",
  advanced: "main",
  maestro: "main",
  maestropreferences: "maestro",
  assistantoverlay: "general",
  screensaver: "general",
  service: "main",
  confidentiality: "main",
  reports: "main",
  tools: "main",
  tool: "tools",
  profile: "main",
  cloud: "main",
  cloudbackup: "cloud",
  syncchoices: "cloud",
  datamanagement: "cloud",
  sociallinks: "main",
  updates: "sociallinks",
  mcpservers: "tools",
  mcpserver: "mcpservers",
  mcpserversettings: "mcpserver",
};

const subPageParent = (page: SubPage) =>
  page === "main" ? null : SUB_PAGE_PARENT[page];

//nav entry a subpage lives under
const sectionOf = (page: SubPage): SubPage => {
  let p = page;
  while (SUB_PAGE_PARENT[p] !== "main") p = SUB_PAGE_PARENT[p];
  return p;
};

//desktop always shows a page next to the nav
const DESKTOP_ENTRY_PAGE: SubPage = "general";
//settings rows stay readable on wide screens
const DESKTOP_WINDOW_MAX_WIDTH = 960;
//match sampler page content width
const PAGE_MAX_WIDTH = 840 - 2 * Spacing.xl2;
//slider beside its text on desktop
const SLIDER_WIDTH = 320;
//narrower slider so tablet sheets keep text readable
const TABLET_SHEET_SLIDER_WIDTH = 260;
//switch to vertical when narrow
const WIDE_SETTINGS_WIDTH = 580;
const TABLET_WIDE_SHEET_WIDTH = 480;

type ServerSheetKind = "ollama" | "openai" | "hub";

const MODEL_PAGE_SIZE = 50;
//cloud page previews before the full sheet
const MODEL_PREVIEW_SIZE = 8;
//short lists need no search
const MODEL_SEARCH_MIN = 8;
const DEFAULT_SKELETON_COUNT = 3;
const MAX_SKELETON_COUNT = 12;
const NO_DISABLED_MODELS: string[] = [];
const PROMPT_TIER_KEYS = {
  small: "settings.model.promptSmall",
  medium: "settings.model.promptMedium",
  large: "settings.model.promptLarge",
} as const satisfies Record<PromptTier, TranslationKey>;
const MODEL_CAPABILITY_ROWS = [
  "tools",
  "vision",
  "thinking",
  "audio",
  "video",
  "live",
] as const satisfies readonly ModelCapabilityId[];

const MODEL_CAPABILITY_HELP_KEYS: Record<ModelCapabilityId, TranslationKey> = {
  tools: "settings.model.capToolsHelp",
  vision: "settings.model.capVisionHelp",
  thinking: "settings.model.capThinkingHelp",
  audio: "settings.model.capAudioHelp",
  video: "settings.model.capVideoHelp",
  live: "settings.model.capLiveHelp",
};

//prompt size row of model details
const PromptTierSelector = memo(function PromptTierSelector({
  model,
  service,
  url,
  onPromptTierChange,
  first,
}: {
  model: string;
  service: string;
  url: string;
  onPromptTierChange: (model: string, tier: PromptTier | undefined) => void;
  //drops the gap above
  first?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const [promptTier, setPromptTier] = useState<string>(
    () => getPromptTierOverride(service, url, model) ?? "auto",
  );
  const promptOptions: SelectorOption[] = [
    {
      id: "auto",
      label: `${t("settings.model.promptAuto")} (${t(PROMPT_TIER_KEYS[autoPromptTier(model, service)])})`,
    },
    ...PROMPT_TIERS.map((tier) => ({
      id: tier,
      label: t(PROMPT_TIER_KEYS[tier]),
    })),
  ];

  return (
    <>
      <Text
        style={[
          styles.settingLabel,
          !first && styles.llamaDetailSection,
          { marginBottom: Spacing.md },
        ]}
      >
        {t("settings.model.promptSize")}
      </Text>
      <Group>
        <Selector
          options={promptOptions}
          selectedValue={promptTier}
          onSelect={(v) => {
            setPromptTier(v);
            onPromptTierChange(
              model,
              v === "auto" ? undefined : (v as PromptTier),
            );
          }}
          title={t("settings.model.promptSize")}
          fullWidth
        />
      </Group>
    </>
  );
});

//override wins over server caps
const ModelCapabilityToggles = memo(function ModelCapabilityToggles({
  model,
  service,
  url,
  rows = MODEL_CAPABILITY_ROWS,
  onCapabilitiesChange,
  onOpenCapability,
}: {
  model: string;
  service: string;
  url: string;
  rows?: readonly ModelCapabilityId[];
  onCapabilitiesChange: (model: string, capabilities: string[]) => void;
  onOpenCapability?: (
    capability: ModelCapabilityId,
    enabled: boolean,
    onToggle: (on: boolean) => void,
  ) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const [capabilities, setCapabilities] = useState<string[] | null>(null);
  const capabilitiesRef = useRef<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    AIModule.getModelCapabilitiesFor(service, url, model)
      .catch(() => [] as string[])
      .then((caps) => {
        if (!cancelled) {
          capabilitiesRef.current = caps;
          setCapabilities(caps);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [service, url, model]);

  const toggleCapability = (id: string, on: boolean) => {
    const next = rows.filter((c) =>
      c === id ? on : capabilitiesRef.current.includes(c),
    );
    capabilitiesRef.current = next;
    setCapabilities(next);
    onCapabilitiesChange(model, next);
  };

  return (
    <View style={styles.sheetCard}>
      <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
        {t("settings.ollama.capabilities")}
      </Text>
      {!capabilities ? (
        <CardGridSkeleton count={rows.length} />
      ) : (
        <CardGrid
          cards={rows.map((c) => {
            const active = capabilities.includes(c);
            return {
              key: c,
              title: t(MODEL_CAPABILITY_KEYS[c]),
              icon: MODEL_CAPABILITY_ICONS[c],
              active,
              status: t(
                active ? "settings.service.on" : "settings.service.off",
              ),
              onPress: () =>
                onOpenCapability
                  ? onOpenCapability(c, active, (on) => toggleCapability(c, on))
                  : toggleCapability(c, !active),
              onLongPress: () => toggleCapability(c, !active),
            };
          })}
        />
      )}
    </View>
  );
});

const hubModelLabel = (key: string) => splitHubModelKey(key).model;
//llama.cpp is the hub itself, no badge
const hubModelIcon = (key: string) => {
  const { url } = splitHubModelKey(key);
  if (url === LLAMA_SERVER_URL) return undefined;
  return hubProviderKind(url) === "openai" ? providerCloudIcon : ollamaIcon;
};
const localModelAvatar = (id: string) => {
  if (id.startsWith("aicore-")) return aicoreIcon;
  if (id.startsWith("apple-fm-")) return appleFmIcon;
  return undefined;
};

//centered provider title with optional inline rename
const ServerSheetHeader = memo(function ServerSheetHeader({
  title,
  visible = false,
  serverKey = 0,
  onSave,
}: {
  title: string;
  visible?: boolean;
  serverKey?: string | number;
  onSave?: (nextName: string) => void;
}) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const [nameWidth, setNameWidth] = useState(0);
  //blur saves before the button press lands
  const blurSavedAt = useRef(0);

  //opening or switching server clears stale edit state
  const [wasVisible, setWasVisible] = useState(visible);
  const [prevKey, setPrevKey] = useState<string | number>(serverKey);
  if ((visible && !wasVisible) || serverKey !== prevKey) {
    setWasVisible(visible);
    setPrevKey(serverKey);
    setEditing(false);
    setDraft(title);
  } else if (visible !== wasVisible) {
    setWasVisible(visible);
  }

  const save = () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === title.trim()) {
      setDraft(title);
      setEditing(false);
      return;
    }
    onSave?.(trimmed);
    setEditing(false);
  };

  return (
    <View style={styles.serverSheetHeader}>
      <View style={styles.serverHeaderNameRow}>
        {onSave && (
          <IconButton
            icon={editing ? activateIcon : edit2Icon}
            label={
              editing ? t("settings.hub.renameSave") : t("hubDevice.rename")
            }
            size={18}
            containerSize={32}
            tintColor={Colors.textPrimary}
            onPress={() => {
              if (Date.now() - blurSavedAt.current < 300) return;
              if (editing) save();
              else {
                setDraft(title);
                setEditing(true);
              }
            }}
          />
        )}
        <View style={styles.serverHeaderNameWrap}>
          {onSave && editing ? (
            <AutoWidthInput
              initialWidth={nameWidth}
              style={[styles.serverHeaderName, styles.serverHeaderInput]}
              value={draft}
              onChangeText={setDraft}
              onBlur={() => {
                blurSavedAt.current = Date.now();
                save();
              }}
              onSubmitEditing={save}
              placeholder={t("settings.server.namePlaceholder")}
              placeholderTextColor={Colors.textMuted}
              returnKeyType="done"
              maxLength={64}
              autoCorrect={false}
              autoFocus
            />
          ) : (
            <Text
              style={styles.serverHeaderName}
              numberOfLines={2}
              onLayout={
                onSave
                  ? (e) => setNameWidth(e.nativeEvent.layout.width)
                  : undefined
              }
            >
              {title}
            </Text>
          )}
        </View>
        {onSave && <View style={styles.serverHeaderEditSpacer} />}
      </View>
    </View>
  );
});

//model header card with backdrop artwork and toggle
const ModelToggleHeaderCard = memo(function ModelToggleHeaderCard({
  title,
  meta,
  enabled,
  onToggle,
  avatarUri,
  avatarSource,
  fallbackIcon,
  showLogo = true,
  children,
}: {
  title: string;
  meta: (string | false | null | undefined)[];
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
  avatarUri?: string | null;
  avatarSource?: ImageSourcePropType | null;
  fallbackIcon?: IconSource;
  showLogo?: boolean;
  children?: ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.sheetCard}>
      {enabled && <ModelHeaderBackdrop uri={avatarUri} source={avatarSource} />}
      <View style={styles.llamaDetailHeader}>
        {showLogo && (
          <ModelHeaderLogo
            uri={avatarUri}
            source={avatarSource}
            fallbackIcon={fallbackIcon}
          />
        )}
        <View style={styles.llamaDetailInfo}>
          <Text style={styles.llamaDetailName}>{title}</Text>
          {meta.map(
            (line, i) =>
              !!line && (
                <Text key={i} style={styles.llamaDetailMeta}>
                  {line}
                </Text>
              ),
          )}
        </View>
        <Toggle checked={enabled} onToggle={onToggle} />
      </View>
      {children}
    </View>
  );
});

//shared detail card for server models
const ProviderModelDetail = memo(function ProviderModelDetail({
  model,
  serverLabel,
  service,
  url,
  enabled,
  headerCard,
  avatarUri,
  fallbackIcon,
  onToggle,
  onCapabilitiesChange,
  onOpenCapability,
  onPromptTierChange,
}: {
  model: string;
  serverLabel: string;
  service: string;
  url: string;
  enabled: boolean;
  headerCard?: boolean;
  avatarUri?: string | null;
  fallbackIcon?: IconSource;
  onToggle: (enabled: boolean) => void;
  onCapabilitiesChange: (model: string, capabilities: string[]) => void;
  onOpenCapability?: (
    capability: ModelCapabilityId,
    enabled: boolean,
    onToggle: (on: boolean) => void,
  ) => void;
  onPromptTierChange: (model: string, tier: PromptTier | undefined) => void;
}) {
  const styles = useThemedStyles(makeStyles);

  return (
    <>
      {headerCard ? (
        <ModelToggleHeaderCard
          title={model}
          meta={[serverLabel]}
          enabled={enabled}
          onToggle={onToggle}
          avatarUri={avatarUri}
          fallbackIcon={fallbackIcon}
          showLogo={!!avatarUri || !!fallbackIcon}
        />
      ) : (
        /* lit while the model is enabled */
        <View style={[styles.sheetCard, enabled && styles.contentCardLit]}>
          <View style={styles.toggleGroupRow}>
            <View style={styles.toggleGroupContent}>
              <Text style={[styles.settingLabel, enabled && styles.litText]}>
                {model}
              </Text>
              <Text
                style={[
                  styles.llamaDetailMeta,
                  styles.modelServerLine,
                  enabled && styles.litText,
                ]}
              >
                {serverLabel}
              </Text>
            </View>
            <Toggle checked={enabled} onToggle={onToggle} />
          </View>
        </View>
      )}
      <ModelCapabilityToggles
        key={`${url}|${model}`}
        model={model}
        service={service}
        url={url}
        onCapabilitiesChange={onCapabilitiesChange}
        onOpenCapability={onOpenCapability}
      />
      <View style={styles.sheetCard}>
        <PromptTierSelector
          key={`${url}|${model}`}
          model={model}
          service={service}
          url={url}
          onPromptTierChange={onPromptTierChange}
          first
        />
      </View>
    </>
  );
});

const ServerReconnectCard = memo(function ServerReconnectCard({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.sheetCard}>
      <Group>
        <ActionButton
          icon={reconnectIcon}
          label={label}
          disabled={disabled}
          onPress={onPress}
        />
      </Group>
    </View>
  );
});

//local search avoids drawer redraws
const ModelToggleList = memo(function ModelToggleList({
  models,
  cacheKey,
  loading,
  disabled = NO_DISABLED_MODELS,
  onChange,
  onShowAll,
  onOpenModel,
  showAll = false,
  enabledOnly = false,
  autoFocusSearch = false,
  onSearchFocus,
  hideSearch = false,
  searchQuery,
  style,
  labelOf,
  iconOf,
  avatarOf,
}: {
  models: string[];
  cacheKey?: string;
  //models are keys here, these show them
  labelOf?: (model: string) => string;
  iconOf?: (model: string) => IconSource | undefined;
  avatarOf?: (model: string) => string | undefined;
  loading: boolean;
  disabled?: string[];
  onChange: (next: string[]) => void;
  //show more opens the full list instead of paging
  onShowAll?: (search: string) => void;
  onOpenModel: (model: string) => void;
  showAll?: boolean;
  enabledOnly?: boolean;
  autoFocusSearch?: boolean;
  onSearchFocus?: () => void;
  //search input moved outside the card
  hideSearch?: boolean;
  searchQuery?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const pageSize = showAll
    ? Infinity
    : onShowAll
      ? MODEL_PREVIEW_SIZE
      : MODEL_PAGE_SIZE;
  const [localSearch, setLocalSearch] = useState("");
  const search = searchQuery !== undefined ? searchQuery : localSearch;
  const [limit, setLimit] = useState(pageSize);

  const disabledSet = useMemo(() => new Set(disabled), [disabled]);
  const shown = useMemo(() => {
    const base = enabledOnly
      ? models.filter((m) => !disabledSet.has(m))
      : models;
    const query = search.trim().toLowerCase();
    return query
      ? base.filter((m) => (labelOf?.(m) ?? m).toLowerCase().includes(query))
      : base;
  }, [models, search, labelOf, enabledOnly, disabledSet]);
  const enabledCount = models.filter((m) => !disabledSet.has(m)).length;

  //bulk buttons act on the filtered rows
  const bulkTargets = enabledOnly ? models : shown;
  const setShown = (enabled: boolean) => {
    const targetSet = new Set(bulkTargets);
    onChange(
      enabled
        ? disabled.filter((m) => !targetSet.has(m))
        : [...new Set([...disabled, ...bulkTargets])],
    );
  };

  const visible = shown.slice(0, limit);
  const allShownOn = bulkTargets.every((m) => !disabledSet.has(m));
  const remainingCount =
    (enabledOnly && onShowAll ? models.length : shown.length) - visible.length;

  const getSkeletonCount = () => {
    const cached = cacheKey ? getCachedModels(cacheKey) : [];
    const enabledCached = cached.filter((m) => !disabledSet.has(m)).length;
    const known =
      models.length > 0
        ? enabledOnly
          ? enabledCount
          : models.length
        : enabledOnly
          ? enabledCached
          : enabledCached + disabled.length;
    return known > 0
      ? Math.min(known, pageSize, MAX_SKELETON_COUNT)
      : DEFAULT_SKELETON_COUNT;
  };

  const stateOf = (on: boolean) =>
    t(on ? "settings.service.on" : "settings.service.off");
  const cardOf = (model: string): GridCard => {
    const on = !disabledSet.has(model);
    const label = labelOf?.(model) ?? model;
    return {
      key: model,
      //path prefixes stay in the detail sheet
      title: label.slice(label.lastIndexOf("/") + 1),
      icon: on ? plugInIcon : plugOutIcon,
      avatarUri: avatarOf?.(model),
      status: stateOf(on),
      active: on,
      badge: iconOf?.(model),
      onPress: () => onOpenModel(model),
      onLongPress: () =>
        onChange(
          on ? [...disabled, model] : disabled.filter((m) => m !== model),
        ),
    };
  };

  return (
    <View style={[styles.sheetCard, style]}>
      <View style={[styles.toggleGroupRow, styles.modelListHeader]}>
        <Text style={[styles.settingLabel, styles.toggleGroupContent]}>
          {!loading && models.length > 0
            ? t("settings.ollama.modelsCount", {
                count: `${enabledCount}/${models.length}`,
              })
            : t("settings.ollama.models")}
        </Text>
        {/* one box replaces enable all and disable all */}
        {!loading && bulkTargets.length > 0 && (
          <Checkbox checked={allShownOn} onToggle={setShown} />
        )}
      </View>
      {loading ? (
        <CardGridSkeleton count={getSkeletonCount()} />
      ) : models.length === 0 ? (
        <Text style={styles.helpText}>{t("settings.ollama.noModels")}</Text>
      ) : (
        <>
          {!hideSearch && models.length > MODEL_SEARCH_MIN && (
            <Group style={styles.modelListSearch}>
              <TextInputField
                variant="search"
                placeholder={t("settings.ollama.searchModels")}
                value={search}
                onChangeText={(v) => {
                  setLocalSearch(v);
                  setLimit(pageSize);
                }}
                autoFocus={autoFocusSearch}
                onFocus={onSearchFocus}
              />
            </Group>
          )}
          {shown.length === 0 && !enabledOnly ? (
            <Text style={[styles.helpText, { textAlign: "center" }]}>
              {t("settings.ollama.noMatch")}
            </Text>
          ) : (
            <View>
              {visible.length > 0 && <CardGrid cards={visible.map(cardOf)} />}
              {remainingCount > 0 && (
                <Pressable
                  onPress={
                    onShowAll
                      ? () => onShowAll(search)
                      : () => setLimit((l) => l + pageSize)
                  }
                  style={pressStyle(
                    [styles.modelRow, styles.modelListReconnect],
                    "surface",
                  )}
                >
                  <Text style={[styles.modelRowName, styles.modelRowNameOff]}>
                    {t("settings.ollama.showMore", {
                      count: remainingCount,
                    })}
                  </Text>
                  <AppIcon
                    source={arrowIcon}
                    style={styles.menuIcon}
                    tintColor={Colors.textMuted}
                  />
                </Pressable>
              )}
            </View>
          )}
        </>
      )}
    </View>
  );
});

export default function SettingsDrawer({
  visible,
  onClose,
  onDataChanged,
  isLargeScreen = false,
  isDesktop = false,
  windowed = false,
  initialSubPage,
  initialSheet,
  sheetOnly = false,
  hubPairLink = null,
  onHubPairLinkHandled,
}: SettingsDrawerProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { width } = useResponsive();
  const drawerWidth = drawerWidthFor(width);
  const isSplitLayout = isDesktop || isLargeScreen;
  const isTabletFull = isLargeScreen && !isDesktop && !windowed;
  const panDragWidth = isTabletFull ? width : drawerWidth;
  const progress = settingsProgress;
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) => {
          return (
            gestureState.dx > 10 &&
            Math.abs(gestureState.dx) > Math.abs(gestureState.dy)
          );
        },
        onPanResponderMove: (_, gestureState) => {
          dragDrawer(progress, 1 - gestureState.dx / panDragWidth);
        },
        onPanResponderRelease: (_, gestureState) => {
          const open = releaseOpens(
            1 - gestureState.dx / panDragWidth,
            -gestureState.vx,
          );
          settleDrawer(
            progress,
            open,
            -gestureVelocity(gestureState.vx, panDragWidth),
          );
          if (!open) onClose();
        },
        onPanResponderTerminate: () => {
          settleDrawer(progress, true);
        },
      }),
    [onClose, panDragWidth, progress],
  );

  const [activeSubPage, setActiveSubPage] = useState<SubPage>(
    subPageOf(initialSubPage),
  );
  const [llamaSheetVisible, setLlamaSheetVisible] = useState(
    visible && initialSubPage === "service:llama",
  );

  //entry page swaps in before paint, never while sliding out
  const [prevVisible, setPrevVisible] = useState(visible);
  const [prevInitialSubPage, setPrevInitialSubPage] = useState(initialSubPage);
  if (visible !== prevVisible || initialSubPage !== prevInitialSubPage) {
    setPrevVisible(visible);
    setPrevInitialSubPage(initialSubPage);
    if (visible) {
      setActiveSubPage(subPageOf(initialSubPage));
      if (initialSubPage === "service:llama") setLlamaSheetVisible(true);
    }
  }

  //navigate directly when already open
  useEffect(() => {
    if (!visible) return;
    const sub = DeviceEventEmitter.addListener(
      AppEvents.openSettings,
      (target?: SettingsTarget) => {
        setActiveSubPage(subPageOf(target));
        if (target === "service:llama") setLlamaSheetVisible(true);
      },
    );
    return () => sub.remove();
  }, [visible]);

  const wasVisibleRef = useRef(visible);
  useEffect(() => {
    //page stays mounted while closing, its input would keep the keyboard
    if (!visible && wasVisibleRef.current) {
      Keyboard.dismiss();
      //keep chat message playback
      if (!TTS.getSpeakingId()) TTS.stop();
    }
    wasVisibleRef.current = visible;
  }, [visible]);

  //stop voice test leaving maestro
  useEffect(() => {
    if (activeSubPage !== "maestro" && !TTS.getSpeakingId()) TTS.stop();
  }, [activeSubPage]);

  useEffect(
    () => () => {
      if (!TTS.getSpeakingId()) TTS.stop();
    },
    [],
  );

  //native back navigates back in the menu, then lets parent close the drawer
  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (activeSubPage === "main") return false;
      setActiveSubPage(SUB_PAGE_PARENT[activeSubPage]);
      return true;
    });
    return () => sub.remove();
  }, [visible, activeSubPage]);

  const [isScrolled, setIsScrolled] = useState(false);
  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null);
  const sliderDragging = useSliderDragging();

  const handleBack = useCallback(() => {
    if (activeSubPage === "main") {
      onClose();
    } else {
      setActiveSubPage(SUB_PAGE_PARENT[activeSubPage]);
    }
  }, [activeSubPage, onClose]);

  useEffect(() => {
    //a jump while sliding out would show
    if (!visible) return;
    setIsScrolled(false);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [activeSubPage, visible]);

  //detect scroll to morph button
  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      const scrolled = y > 10;
      setIsScrolled((prev) => (prev !== scrolled ? scrolled : prev));
    },
    [],
  );

  const [language, setLanguageState] = useState("en");
  const [theme, setThemeState] = useState("system");
  const [aiService, setAiServiceState] = useState("ollama");
  const [localAvailable, setLocalAvailable] = useState(false);
  const [localSheet, setLocalSheet] = useState<LocalModelSheet | null>(null);
  const [localSheetReady, setLocalSheetReady] = useState(false);
  const localSheetLoading =
    localAvailable && localSheet === null && !localSheetReady;
  const [localDownload, setLocalDownload] = useState<{
    progress: number;
    sizeStr: string;
  } | null>(null);
  const [selectedLocalModelId, setSelectedLocalModelId] = useState<
    string | null
  >(null);
  const shownLocalModelId = useRetainedValue(selectedLocalModelId);
  const selectedLocalModel =
    localSheet?.models.find((m) => m.id === selectedLocalModelId) ?? null;
  const shownLocalModel =
    localSheet?.models.find((m) => m.id === shownLocalModelId) ?? null;
  const [ollamaUrl, setOllamaUrlState] = useState("");
  const [ollamaServers, setOllamaServersState] = useState<OllamaServer[]>([]);
  const [enabledProviders, setEnabledProvidersState] = useState<string[]>([]);
  const [modelFailover, setModelFailoverState] = useState(true);
  //unreachable server url
  const [serverErrors, setServerErrors] = useState<Record<string, boolean>>({});
  //opened server index in the list
  const [ollamaDetailIndex, setOllamaDetailIndex] = useState<number | null>(
    null,
  );
  const [sheetWidth, setSheetWidth] = useState(0);
  const wideAt = (width: number) =>
    isDesktop
      ? width >= WIDE_SETTINGS_WIDTH
      : isLargeScreen && width >= TABLET_WIDE_SHEET_WIDTH;
  const isSheetWide = wideAt(sheetWidth);
  const sheetSliderStyle = isDesktop
    ? styles.sliderGroup
    : styles.tabletSliderGroup;
  //raw text of the tuning fields
  const [ollamaContextDraft, setOllamaContextDraft] = useState("");
  const [ollamaKeepAliveDraft, setOllamaKeepAliveDraft] = useState("");
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [ollamaModelsLoading, setOllamaModelsLoading] = useState(false);
  const [hubDetailUrl, setHubDetailUrl] = useState<string | null>(null);
  const shownHubUrl = useRetainedValue(hubDetailUrl);
  const hubModelsSnap = useHubModels(hubDetailUrl !== null);
  const hubModelAvatarOf = useCallback(
    (key: string) => {
      const { url, model } = splitHubModelKey(key);
      if (url === LLAMA_SERVER_URL) {
        const installed = hubModelsSnap.status?.installed.find(
          (m) =>
            m.file === model ||
            hubModelName(m.file, hubModelsSnap.catalog) === model,
        );
        const name = installed
          ? hubModelName(installed.file, hubModelsSnap.catalog)
          : model;
        return hubModelAvatar(name, installed?.repo ?? undefined);
      }
      return hubModelPublisher(model) ? hubModelAvatar(model) : undefined;
    },
    [hubModelsSnap.status, hubModelsSnap.catalog],
  );
  //hub server prefs live outside react state
  const [, setHubPrefsTick] = useState(0);
  //ignore stale server answers
  const ollamaModelsRequest = useRef(0);
  const [openaiServers, setOpenAIServersState] = useState<OllamaServer[]>([]);
  const [openaiDetailIndex, setOpenAIDetailIndex] = useState<number | null>(
    null,
  );
  const [openaiModels, setOpenAIModels] = useState<string[]>([]);
  const [openaiModelsLoading, setOpenAIModelsLoading] = useState(false);
  const openaiModelsRequest = useRef(0);
  //key text saved on blur
  const [openaiKeyDraft, setOpenAIKeyDraft] = useState("");
  const [openaiKeyOpen, setOpenAIKeyOpen] = useState(false);
  const [mcpHeaderOpen, setMcpHeaderOpen] = useState(false);
  const [mcpClientIdOpen, setMcpClientIdOpen] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<number | null>(null);
  const [lastSyncSize, setLastSyncSize] = useState<number | null>(null);

  const [capabilitySheet, setCapabilitySheet] = useState<{
    capability: ModelCapabilityId;
    enabled: boolean;
    onToggle: (on: boolean) => void;
  } | null>(null);
  const shownCapabilitySheet = useRetainedValue(capabilitySheet);
  const openCapabilitySheet = useCallback(
    (
      capability: ModelCapabilityId,
      enabled: boolean,
      onToggle: (on: boolean) => void,
    ) => {
      setCapabilitySheet({ capability, enabled, onToggle });
    },
    [],
  );
  const [onDeviceDisabledModels, setOnDeviceDisabledModelsState] = useState<
    string[]
  >([]);
  const [openaiAddVisible, setOpenAIAddVisible] = useState(false);
  //navigation inside provider server sheets
  const [serverPage, setServerPage] = useState<"main" | "list" | "search">(
    "main",
  );
  //desktop card hugs the active page
  const [serverPageHeight, setServerPageHeight] = useState(400);
  const [serverModelKind, setServerModelKind] =
    useState<ServerSheetKind | null>(null);
  const shownServerModelKind = useRetainedValue(serverModelKind);
  const [serverModel, setServerModel] = useState<string | null>(null);
  const shownServerModel = useRetainedValue(serverModel);
  const [serverModelsSearchQuery, setServerModelsSearchQuery] = useState("");
  const [serverModelsSearchHandoff, setServerModelsSearchHandoff] =
    useState(false);
  const [mcpAddVisible, setMcpAddVisible] = useState(false);
  const [profileEditVisible, setProfileEditVisible] = useState(false);
  const [searchSheetVisible, setSearchSheetVisible] = useState(false);
  const [settingsSearchQuery, setSettingsSearchQuery] = useState("");
  //keeps typing instant
  const deferredSearchQuery = useDeferredValue(settingsSearchQuery);
  //recently touched card ids
  const searchRecentsRef = useRef<string[]>([]);
  const [recentSearchIds, setRecentSearchIds] = useState<string[]>([]);
  useEffect(() => {
    Settings.getLocal(SEARCH_RECENTS_KEY)
      .then((raw) => {
        if (!raw) return;
        const ids = JSON.parse(raw);
        if (Array.isArray(ids)) searchRecentsRef.current = ids.map(String);
      })
      .catch(() => {});
  }, []);
  const clearSearchRecents = () => {
    searchRecentsRef.current = [];
    setRecentSearchIds([]);
    Settings.setLocal(SEARCH_RECENTS_KEY, "[]").catch(() => {});
  };
  //ref avoids reordering under finger
  const touchSearchEntry = (id: string) => {
    const next = [
      id,
      ...searchRecentsRef.current.filter((r) => r !== id),
    ].slice(0, MAX_SEARCH_RECENTS);
    searchRecentsRef.current = next;
    Settings.setLocal(SEARCH_RECENTS_KEY, JSON.stringify(next)).catch(() => {});
  };
  const [nameDraft, setNameDraft] = useState("");
  const [voiceDownloadVisible, setVoiceDownloadVisible] = useState(false);
  //id outlives the close so the sheet keeps its content
  const [cloudSetupVisible, setCloudSetupVisible] = useState(false);
  const [cloudSetupId, setCloudSetupId] = useState("");
  const [llamaBrowseVisible, setLlamaBrowseVisible] = useState(false);
  const [llamaSearchVisible, setLlamaSearchVisible] = useState(false);
  const [llamaDownloadVisible, setLlamaDownloadVisible] = useState(false);
  const [llamaDetail, setLlamaDetail] = useState<{
    repoId: string;
    entry: CatalogEntry | null;
    loading: boolean;
    //undefined while the card loads
    description?: string | null;
  } | null>(null);
  const shownLlamaDetail = useRetainedValue(llamaDetail);
  //installed model shown in detail sheet
  const [installedModel, setInstalledModel] = useState<{
    id: string;
    description?: string | null;
  } | null>(null);
  const shownInstalledModel = useRetainedValue(installedModel);
  const addModelScrollRef = useRef<ScrollView>(null);
  const profileCardRef = useRef<View>(null);
  //measured width, the slide's push distance
  const [llamaBodyWidth, setLlamaBodyWidth] = useState(320);
  const [addModelBodyWidth, setAddModelBodyWidth] = useState(320);
  const isLlamaSheetWide = wideAt(llamaBodyWidth);

  const hubSupported = SamplerHub.isSupported();
  const [pairedHub, setPairedHub] = useState<PairedHub | null>(null);
  const [hubStatus, setHubStatus] = useState<HubStatus | null>(null);
  const hubName = hubStatus?.name || pairedHub?.name || getHubLabel();
  //null until this device unlocks a profile
  const [hubProfile, setHubProfile] = useState<HubProfile | null>(null);
  const [syncPrefs, setSyncPrefs] = useState<SyncPrefs | null>(null);
  //another sync account was picked
  const [hubSyncPaused, setHubSyncPaused] = useState(false);
  //sampler syncs while the cloud keeps a daily backup
  const [cloudBackupMode, setCloudBackupMode] = useState(false);
  //backup turned on, its cloud not picked yet
  const [cloudBackupPicking, setCloudBackupPicking] = useState(false);

  const refreshHub = useCallback(async () => {
    const hub = await SamplerHub.getPairedHub();
    setPairedHub(hub);
    setHubProfile(await SamplerHub.getProfile());
    if (!hub) return;
    setHubSyncPaused(await HubSync.isPaused());
    SamplerHub.status(hub)
      .then(setHubStatus)
      .catch(() => {});
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the paired hub
    if (visible && SamplerHub.isSupported()) refreshHub();
  }, [visible, refreshHub]);

  useEffect(() => {
    if (!windowed || !SamplerHub.isSupported()) return;
    //stays visible while main window pairs
    const sub = DeviceEventEmitter.addListener(
      AppEvents.settingsSynced,
      refreshHub,
    );
    return () => sub.remove();
  }, [windowed, refreshHub]);

  const [personality, setPersonality] = useState(readPersonality);
  const [personalitySheetVisible, setPersonalitySheetVisible] = useState(false);
  const [instructionsSheetVisible, setInstructionsSheetVisible] =
    useState(false);
  const [instructionDraft, setInstructionDraft] = useState("");
  //open sheets keep the back press for themselves
  const [helpVisible, setHelpVisible] = useState(false);
  //topic stays through the close animation
  const [helpTopic, setHelpTopic] = useState<HelpTopic>("providers");
  const openHelp = (topic: HelpTopic) => {
    markHelpSeen(`settings:${topic}`);
    setHelpTopic(topic);
    setHelpVisible(true);
  };
  useEffect(() => {
    if (!visible || sheetOnly || initialSheet) return;
    const topicMap: Partial<Record<SubPage, HelpTopic>> = {
      syncchoices: "syncchoices",
      cloud: "cloud",
      service: "providers",
      tools: "tools",
      mcpservers: "mcp",
    };
    const topic = topicMap[activeSubPage];
    if (!topic) return;
    let cancelled = false;
    shouldAutoOpenHelp(`settings:${topic}`).then((shouldOpen) => {
      if (cancelled || !shouldOpen) return;
      openHelp(topic);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, sheetOnly, initialSheet, activeSubPage]);
  //question button for a page header
  const renderHelpButton = (topic: HelpTopic) => (
    <IconButton
      icon={infoIcon}
      label={t("settings.help.open")}
      onPress={() => openHelp(topic)}
      containerSize={40}
      iconOpacity={0.6}
      tintColor={Colors.textPrimary}
    />
  );
  const sheetOpen =
    helpVisible ||
    personalitySheetVisible ||
    instructionsSheetVisible ||
    profileEditVisible ||
    searchSheetVisible ||
    llamaSheetVisible ||
    llamaBrowseVisible ||
    llamaSearchVisible ||
    llamaDownloadVisible ||
    ollamaDetailIndex !== null ||
    hubDetailUrl !== null ||
    openaiAddVisible ||
    openaiDetailIndex !== null ||
    serverModel !== null ||
    capabilitySheet !== null ||
    mcpAddVisible ||
    voiceDownloadVisible ||
    cloudSetupVisible ||
    cloudBackupPicking;

  const [hfModelInput, setHfModelInput] = useState("");
  //entry fields hand their focus to the search page
  const [llamaSearchHandoff, setLlamaSearchHandoff] = useState(false);
  const [llamaForceLoad, setLlamaForceLoadState] = useState(false);
  const [llamaContextLength, setLlamaContextLengthState] = useState("8192");
  const [installedLlamaModels, setInstalledLlamaModels] = useState<
    LlamaModelInfo[]
  >([]);
  const [downloadingLlama, setDownloadingLlama] = useState<string | null>(
    null,
  );
  const shownDownloadingLlama = useRetainedValue(downloadingLlama);
  const [llamaDownloadProgress, setLlamaDownloadProgress] =
    useState<LlamaDownloadSnapshot | null>(null);
  //families browse as carousels
  const [llamaFamilies, setLlamaFamilies] = useState<ModelFamily[]>([]);
  const [llamaDeviceInfo, setLlamaDeviceInfo] =
    useState<LlamaDeviceInfo | null>(null);
  const [externalHubPaired, setExternalHubPaired] = useState(false);
  const [deletingLlama, setDeletingLlama] = useState(false);
  const [llamaSearchResults, setLlamaSearchResults] = useState<
    CatalogEntry[]
  >([]);
  const [llamaBrowserLoading, setLlamaBrowserLoading] = useState(false);
  const [llamaBrowserFailed, setLlamaBrowserFailed] = useState(false);
  //kept apart so the catalog never shows a search state
  const [llamaSearchLoading, setLlamaSearchLoading] = useState(false);
  const [llamaSearchFailed, setLlamaSearchFailed] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  //sheet may grow up to just under the status bar
  const sheetMaxHeight = windowHeight - insets.top - Spacing.xl2;
  const [alertModalVisible, setAlertModalVisible] = useState(false);
  const [exportScopeVisible, setExportScopeVisible] = useState(false);
  const [exportSelection, setExportSelection] = useState({
    settings: true,
    conversations: true,
  });
  const [alertConfig, setAlertConfig] = useState<{
    title: string;
    message: string;
    icon?: IconSource;
    image?: ImageSourcePropType;
    messageAlign?: "left" | "center";
    buttons?: ModalButton[];
    showInput?: boolean;
    inputValue?: string;
    onInputChange?: (text: string) => void;
    inputPlaceholder?: string;
    inputSecureTextEntry?: boolean;
    inputKeyboardType?: any;
    loading?: boolean;
  }>({ title: "", message: "" });

  const [changelog, setChangelog] = useState<ReleaseNotes | null>(null);
  const openChangelog = async () => {
    try {
      const notes = await getCurrentReleaseNotes();
      if (notes) {
        setChangelogFromUpdate(false);
        setChangelog(notes);
      } else
        showAlert(t("common.error"), t("settings.info.changelogUnavailable"));
    } catch {
      showAlert(t("common.error"), t("settings.info.changelogUnavailable"));
    }
  };

  //true when opened from banner
  const [changelogFromUpdate, setChangelogFromUpdate] = useState(false);
  const openUpdateNotes = async (update: AppRelease) => {
    try {
      const notes = await getCurrentReleaseNotes(update.version);
      if (notes) {
        setChangelogFromUpdate(true);
        setChangelog(notes);
        return;
      }
    } catch {}
    //fallback to release page
    notices.openUpdate();
  };

  const showAlert = (
    title: string,
    message: string,
    buttons?: ModalButton[],
    extraProps?: any,
  ) => {
    setAlertConfig({ title, message, buttons, ...extraProps });
    setAlertModalVisible(true);
  };
  //empty id means chores follow the main model, none disables smart flow
  const [quickFlowId, setQuickFlowIdState] = useState("");
  const voice = useVoice();
  const [ttsSpeed, setTtsSpeedState] = useState(
    () => Settings.getCached().ttsSpeed,
  );
  const voicePackInstalled = useVoicePackInstalled();
  const [quickFlowOptions, setQuickFlowOptions] = useState<SelectorOption[]>(
    [],
  );
  const [whisperModel, setWhisperModelState] = useState("none");
  const [, setWhisperInstalled] = useState<boolean>(false);
  const [installedWhisperModels, setInstalledWhisperModels] = useState<
    Record<string, boolean>
  >({});
  const [isDownloadingWhisper, setIsDownloadingWhisper] = useState(false);
  const [whisperDownloadProgress, setWhisperDownloadProgress] = useState<{
    progress: number;
    etaSeconds: number;
    speedStr: string;
    sizeStr: string;
  } | null>(null);
  const [, setWhisperLanguageState] = useState(() => {
    try {
      return (
        Intl.DateTimeFormat().resolvedOptions().locale.split("-")[0] || "auto"
      );
    } catch {
      return "auto";
    }
  });
  const notices = useSettingsNotices(visible);
  const [updateNotes, setUpdateNotes] = useState<ReleaseNotes | null>(null);
  const [loadedUpdateBanner, setLoadedUpdateBanner] = useState<string | null>(
    null,
  );
  useEffect(() => {
    if (!visible || activeSubPage !== "updates" || !notices.update) return;
    const version = notices.update.version;
    if (updateNotes?.version === version) return;
    let cancelled = false;
    getCurrentReleaseNotes(version)
      .then((notes) => {
        if (!cancelled && notes) setUpdateNotes(notes);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [visible, activeSubPage, notices.update, updateNotes?.version]);
  const { banner: updateBanner, notes: updateBody } = useMemo(
    () =>
      splitBanner(
        updateNotes && updateNotes.version === notices.update?.version
          ? updateNotes
          : null,
      ),
    [updateNotes, notices.update?.version],
  );
  const updateMarkdown = useMemo(
    () => (updateBody ? renderMarkdown(updateBody) : null),
    [updateBody, Colors],
  );
  useEffect(() => {
    if (!updateBanner) return;
    Image.prefetch(updateBanner)
      .then(() => setLoadedUpdateBanner(updateBanner))
      .catch(() => {});
  }, [updateBanner]);
  const { prompt: promptUpdate, modalProps: updateModalProps } =
    useDesktopUpdate();
  const [launchAtStartup, setLaunchAtStartupState] = useState(true);
  const [betaChannel, setBetaChannelState] = useState(false);
  const [updateChecks, setUpdateChecksState] = useState(true);
  //not part of synced settings
  useEffect(() => {
    if (!visible || !isTauri) return;
    getLaunchAtStartup()
      .then(setLaunchAtStartupState)
      .catch(() => {});
    getBetaChannel()
      .then(setBetaChannelState)
      .catch(() => {});
    getUpdateChecks()
      .then(setUpdateChecksState)
      .catch(() => {});
  }, [visible]);
  const [bugReportSheetVisible, setBugReportSheetVisible] = useState(false);
  const [logsSheetVisible, setLogsSheetVisible] = useState(false);
  const [instruction, setInstructionState] = useState("");
  const [name, setNameState] = useState("");
  //only feeds the card's look, so it doesn't redesign on every keystroke
  const [confirmedName, setConfirmedName] = useState("");
  const [alwaysWhisper, setAlwaysWhisperState] = useState(false);
  const [autoSpeak, setAutoSpeakState] = useState(true);
  const [applyMaestroColor, setApplyMaestroColorState] = useState(false);
  const [liveTranscription, setLiveTranscriptionState] = useState(false);
  const [dreamIncognitoButton, setDreamIncognitoButtonState] = useState(true);
  const [dreamAntiBurnIn, setDreamAntiBurnInState] = useState(true);
  const [dreamWakeWord, setDreamWakeWordState] = useState(true);
  const [showTechnicalDetails, setShowTechnicalDetailsState] = useState(false);
  const [editAiMessages, setEditAiMessagesState] = useState(false);
  const [showDetectionBoxes, setShowDetectionBoxesState] = useState(false);
  const [advancedMode, setAdvancedModeState] = useState(false);
  const [useAppContext, setUseAppContextState] = useState(true);
  const [autoStartMic, setAutoStartMicState] = useState(true);
  const [overlayEnabled, setOverlayEnabledState] = useState(true);
  const [overlayShortcut, setOverlayShortcutState] = useState(
    OVERLAY_SHORTCUTS[0].id,
  );
  const [closeToTray, setCloseToTrayState] = useState(true);
  const [overlayScreenSelection, setOverlayScreenSelectionState] =
    useState(false);
  const [shareInstanceUrl, setShareInstanceUrlState] = useState("");
  const [showRemoteImages, setShowRemoteImagesState] = useState(false);
  const [lockScreenConsent, setLockScreenConsentState] = useState(true);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  //plugin enabled states (tool name or widget id -> bool)
  const [pluginStates, setPluginStates] = useState<Record<string, boolean>>({});

  const [mcpServers, setMcpServers] = useState<McpServerConfig[]>([]);
  //mirrored from secret store for editing
  const [mcpHeaderValues, setMcpHeaderValues] = useState<
    Record<string, string>
  >({});
  const [mcpConnecting, setMcpConnecting] = useState<Record<string, boolean>>(
    {},
  );
  //shared draft for the add form
  const [serverDraft, setServerDraft] = useState({
    name: "",
    url: "",
    headerName: "",
    headerValue: "",
    clientId: "",
  });
  const [serverDraftBusy, setServerDraftBusy] = useState(false);
  //active detail server
  const [mcpDetailId, setMcpDetailId] = useState<string | null>(null);
  //tool shown on its page
  const [toolDetailName, setToolDetailName] = useState<string | null>(null);
  //triggers repaint on connection change
  const [mcpTick, setMcpTick] = useState(0);

  const allTools: ITool[] = ToolManager.getBuiltInTools();
  const generalTools = allTools.filter(
    (t) => !MOBILE_TOOL_NAMES.has(t.definition.function.name),
  );
  const mobileTools = allTools.filter((t) =>
    MOBILE_TOOL_NAMES.has(t.definition.function.name),
  );

  const [cloudProvider, setCloudProvider] = useState<string>("none");
  const [cloudUserInfo, setCloudUserInfo] = useState<CloudUserInfo | null>(
    null,
  );
  const [hasSyncPin, setHasSyncPin] = useState(false);
  const [hasCloudBackup, setHasCloudBackup] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const languageOptions = [
    { id: "en", label: "English" },
    { id: "fr", label: "Français" },
    { id: "de", label: "Deutsch" },
    { id: "it", label: "Italiano" },
    { id: "pt", label: "Português" },
    { id: "es", label: "Español" },
    { id: "tr", label: "Türkçe" },
  ];

  const cloudStorageOptions = [
    { id: "none", label: t("settings.cloud.none") },
    ...CLOUD_PROVIDERS.map((def) => ({ id: def.id, label: def.label })),
    ...(hubSupported && pairedHub
      ? [
          {
            id: HUB_SYNC_ID,
            label:
              hubStatus?.name || pairedHub?.name
                ? `Sampler ${hubName}`
                : "Sampler Hub",
          },
        ]
      : []),
  ];
  //active cloud wins over the hub, a backup cloud does not
  const syncAccount =
    (cloudProvider === "none" || cloudBackupMode) && pairedHub && !hubSyncPaused
      ? HUB_SYNC_ID
      : cloudBackupMode
        ? "none"
        : cloudProvider;

  const ollamaKeepAliveOptions = [
    { id: "300", label: "5m" },
    { id: "900", label: "10m" },
    { id: "1800", label: "30m" },
    { id: "3600", label: "1h" },
    { id: "7200", label: "2h" },
    { id: "18000", label: "5h" },
    { id: "43200", label: "12h" },
    { id: "86400", label: "24h" },
    { id: "-1", label: "∞" },
  ];

  //first step must fit the system prompt
  const withContextFloor = (
    service: string,
    options: { id: string; label: string }[],
  ) => {
    const floor = contextFloorTokens(service, instruction);
    return [
      { id: String(floor), label: `${(floor / 1024).toFixed(1)}k` },
      ...options.filter((o) => Number(o.id) > floor),
    ];
  };

  const llamaContextLengthOptions = withContextFloor(
    "llama",
    isTauri
      ? [
          { id: "2048", label: "2k" },
          { id: "4096", label: "4k" },
          { id: "8192", label: "8k" },
          { id: "16384", label: "16k" },
          { id: "32768", label: "32k" },
        ]
      : [
          { id: "1024", label: "1k" },
          { id: "2048", label: "2k" },
          { id: "4096", label: "4k" },
          { id: "8192", label: "8k" },
        ],
  );

  const ollamaContextLengthOptions = withContextFloor("ollama", [
    { id: "8192", label: "8k" },
    { id: "16384", label: "16k" },
    { id: "32768", label: "32k" },
    { id: "65536", label: "64k" },
    { id: "131072", label: "128k" },
    { id: "262144", label: "256k" },
    { id: "524288", label: "512k" },
  ]);

  type PermissionState = "granted" | "denied" | "undetermined";
  const [permissionStatuses, setPermissionStatuses] = useState<
    Record<PermissionKey, PermissionState>
  >({
    microphone: "undetermined",
    camera: "undetermined",
    location: "undetermined",
    photos: "undetermined",
    contacts: "undetermined",
    calendar: "undetermined",
  });

  const refreshPermissionStatuses = useCallback(async () => {
    const [mic, camera, location, photos, contacts, calendar] =
      await Promise.all([
        ExpoSpeechRecognitionModule.getPermissionsAsync().catch(() => null),
        ImagePicker.getCameraPermissionsAsync().catch(() => null),
        Location.getForegroundPermissionsAsync().catch(() => null),
        MediaLibrary.getPermissionsAsync().catch(() => null),
        Contacts.getPermissionsAsync().catch(() => null),
        Calendar.getCalendarPermissions().catch(() => null),
      ]);
    setPermissionStatuses({
      microphone: (mic?.status as PermissionState) ?? "undetermined",
      camera: (camera?.status as PermissionState) ?? "undetermined",
      location: (location?.status as PermissionState) ?? "undetermined",
      photos: (photos?.status as PermissionState) ?? "undetermined",
      contacts: (contacts?.status as PermissionState) ?? "undetermined",
      calendar: (calendar?.status as PermissionState) ?? "undetermined",
    });
  }, []);

  //ask os before opening settings
  const requestAppPermission = useCallback(async (key: PermissionKey) => {
    const handler = PERMISSION_HANDLERS[key];
    try {
      const current = await handler.get();
      if (current.granted || current.canAskAgain === false) {
        Linking.openSettings();
        return;
      }
      const next = await handler.request();
      setPermissionStatuses((prev) => ({
        ...prev,
        [key]: (next.status as PermissionState) ?? "undetermined",
      }));
    } catch {
      Linking.openSettings();
    }
  }, []);

  //keep badges in sync after the user flips a permission in system settings
  useEffect(() => {
    if (
      !visible ||
      activeSubPage !== "confidentiality" ||
      Platform.OS === "web"
    )
      return;
    refreshPermissionStatuses();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshPermissionStatuses();
    });
    return () => sub.remove();
  }, [visible, activeSubPage, refreshPermissionStatuses]);

  //hide card without assistant role
  const [assistantRoleAvailable, setAssistantRoleAvailable] = useState(true);
  useEffect(() => {
    isDefaultAssistant().then((held) =>
      setAssistantRoleAvailable(held !== null),
    );
  }, []);

  //hides the open settings card once opera is the screen saver
  const [screenSaverActive, setScreenSaverActive] = useState(false);

  const refreshScreenSaverStatus = useCallback(() => {
    isScreenSaverActive().then(setScreenSaverActive);
  }, []);

  //recheck after returning from system settings
  useEffect(() => {
    if (!visible || activeSubPage !== "screensaver") return;
    refreshScreenSaverStatus();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshScreenSaverStatus();
    });
    return () => sub.remove();
  }, [visible, activeSubPage, refreshScreenSaverStatus]);

  const renderPermissionBadge = (status: PermissionState) => (
    <View
      style={[
        styles.permissionBadge,
        status === "granted" && styles.permissionBadgeAllowed,
      ]}
    >
      <Text
        style={[
          styles.permissionBadgeText,
          status === "granted" && styles.permissionBadgeTextAllowed,
        ]}
      >
        {status === "granted"
          ? t("permissions.allowed")
          : status === "denied"
            ? t("permissions.denied")
            : t("permissions.undefined")}
      </Text>
    </View>
  );

  const handleExportData = () => {
    setExportSelection({ settings: true, conversations: true });
    setExportScopeVisible(true);
  };

  const runExport = async (
    includeSettings: boolean,
    includeConversations: boolean,
  ) => {
    setExportScopeVisible(false);
    try {
      const ok = await BackupService.exportData({
        includeSettings,
        includeConversations,
      });
      if (ok)
        showInAppNotification({
          icon: downloadedIcon,
          title: t("settings.data.exportSuccess"),
        });
    } catch {
      showAlert(t("common.error"), t("settings.data.exportFailed"));
    }
  };

  const handleImportData = async () => {
    try {
      const result = await BackupService.importData();
      if (result.success) {
        onDataChanged?.();
        if (result.warning) {
          showAlert(t("settings.data.import"), result.warning);
        } else {
          showInAppNotification({
            icon: downloadedIcon,
            title: t("settings.data.importSuccess"),
          });
        }
      }
    } catch (e) {
      const message =
        e instanceof Error && e.message
          ? e.message
          : t("settings.data.importFailed");
      showAlert(t("common.error"), message);
    }
  };

  const pendingDeleteAllRef = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    const flush = () => {
      const commit = pendingDeleteAllRef.current;
      pendingDeleteAllRef.current = null;
      if (commit) commit().catch(() => {});
    };
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") flush();
    });
    return () => {
      sub.remove();
      flush();
    };
  }, []);

  const handleDeleteAllConversations = () => {
    showAlert(
      t("settings.data.deleteAll.title"),
      t("settings.data.deleteAll.message"),
      [
        {
          text: t("settings.data.deleteAll.confirm"),
          style: "danger",
          onPress: () => {
            setAlertModalVisible(false);
            if (pendingDeleteAllRef.current) return;
            const commit = async () => {
              try {
                await BackupService.deleteAllConversations();
                onDataChanged?.();
              } catch {
                showAlert(t("common.error"), t("settings.data.deleteAll.failed"));
              }
            };
            pendingDeleteAllRef.current = commit;
            showInAppNotification({
              icon: deleteMaestroIcon,
              title: t("common.done"),
              description: t("settings.data.deleteAll.success"),
              actionIcon: returnIcon,
              onPress: () => {
                pendingDeleteAllRef.current = null;
              },
              onDismiss: () => {
                if (pendingDeleteAllRef.current !== commit) return;
                pendingDeleteAllRef.current = null;
                commit();
              },
            });
          },
        },
        {
          text: t("common.cancel"),
          onPress: () => setAlertModalVisible(false),
          style: "secondary",
        },
      ],
    );
  };

  const handleDeleteWhisper = () => {
    if (whisperModel === "none") return;
    showAlert(
      t("settings.whisper.delete.title"),
      t("settings.whisper.delete.message", { model: whisperModel }),
      [
        {
          text: t("common.cancel"),
          onPress: () => setAlertModalVisible(false),
          style: "secondary",
        },
        {
          text: t("common.delete"),
          style: "danger",
          onPress: async () => {
            setAlertModalVisible(false);
            try {
              await WhisperSTT.deleteModel(whisperModel);
              setWhisperInstalled(false);
              setInstalledWhisperModels((prev) => ({
                ...prev,
                [whisperModel]: false,
              }));
            } catch (e) {
              console.error("Failed to delete whisper model", e);
            }
          },
        },
      ],
    );
  };

  const whisperModelOptions = [
    { id: "none", label: t("settings.whisper.none") },
    {
      id: "tiny",
      label: t("settings.whisper.tiny"),
      isDownload: !installedWhisperModels["tiny"],
      ...(installedWhisperModels["tiny"] && whisperModel === "tiny"
        ? {
            rightIcon: deleteIcon,
            rightIconTintColor: Colors.surface,
            onRightIconPress: handleDeleteWhisper,
          }
        : {}),
    },
    {
      id: "base",
      label: t("settings.whisper.base"),
      isDownload: !installedWhisperModels["base"],
      ...(installedWhisperModels["base"] && whisperModel === "base"
        ? {
            rightIcon: deleteIcon,
            rightIconTintColor: Colors.surface,
            onRightIconPress: handleDeleteWhisper,
          }
        : {}),
    },
    {
      id: "small",
      label: t("settings.whisper.small"),
      isDownload: !installedWhisperModels["small"],
      ...(installedWhisperModels["small"] && whisperModel === "small"
        ? {
            rightIcon: deleteIcon,
            rightIconTintColor: Colors.surface,
            onRightIconPress: handleDeleteWhisper,
          }
        : {}),
    },
  ];

  const getWhisperSize = (model: string) => {
    switch (model) {
      case "tiny":
        return "31 MB";
      case "base":
        return "57 MB";
      case "small":
        return "180 MB";
      default:
        return "";
    }
  };

  useEffect(() => {
    //mirrors stored settings into the page
    const showSettings = (s: AppSettings) => {
      setLanguageState(s.language || "en");
      setThemeState(s.theme);
      setAiServiceState(s.aiService);
      setOllamaUrlState(s.ollamaUrl);
      setOllamaServersState(getOllamaServers());
      setOpenAIServersState(getOpenAIServers());
      setEnabledProvidersState(getEnabledProviders());
      setQuickFlowIdState(
        !s.quickFlowEnabled
          ? "none"
          : s.quickFlowModel
            ? quickFlowOptionId(
                s.quickFlowService,
                s.quickFlowUrl,
                s.quickFlowModel,
              )
            : "",
      );
      setWhisperModelState(s.whisperModel);
      setWhisperLanguageState(s.whisperLanguage);
      setInstructionState(s.instruction);
      setPersonality({
        maestroMood: s.maestroMood,
        maestroStyle: s.maestroStyle,
        maestroDepth: s.maestroDepth,
      });
      setNameState(s.name || "");
      setConfirmedName(s.name || "");
      setAlwaysWhisperState(s.alwaysWhisper);
      setAutoSpeakState(s.autoSpeak);
      setApplyMaestroColorState(s.applyMaestroColor);
      setLiveTranscriptionState(s.liveTranscription === "on");
      setDreamIncognitoButtonState(s.dreamIncognitoButton);
      setDreamAntiBurnInState(s.dreamAntiBurnIn);
      setDreamWakeWordState(s.dreamWakeWord);
      setShowTechnicalDetailsState(s.showTechnicalDetails);
      setEditAiMessagesState(s.editAiMessages);
      setShowDetectionBoxesState(s.showDetectionBoxes);
      setAdvancedModeState(s.advancedMode);
      setUseAppContextState(s.useAppContext);
      setAutoStartMicState(s.autoStartMic);
      setOverlayEnabledState(s.overlayEnabled);
      setOverlayShortcutState(s.overlayShortcut);
      setCloseToTrayState(s.closeToTray);
      setOverlayScreenSelectionState(s.overlayScreenSelection);
      setModelFailoverState(s.modelFailover);
      setShareInstanceUrlState(s.shareInstanceUrl || "");
      setShowRemoteImagesState(s.showRemoteImages);
      setLockScreenConsentState(s.lockScreenConsent);
      setLlamaForceLoadState(s.llamaForceLoad);
      setLlamaContextLengthState(String(s.llamaContextLength));
      setOnDeviceDisabledModelsState(getOnDeviceDisabledModels());
    };
    //other devices change settings through sync
    const sub = DeviceEventEmitter.addListener(AppEvents.settingsSynced, () =>
      showSettings(Settings.getCached()),
    );

    const loadSettings = async () => {
      try {
        await Settings.init();
        const s = await Settings.load();
        showSettings(s);
        //installed read is synchronous while rendering
        await Promise.all([hydrateLlamaCatalog(), hydrateLegacyLiteRTModels()]);
        setInstalledLlamaModels(getInstalledLlamaModels());
        //apply to services
        const tuning = getOllamaTuning(s.ollamaUrl);
        AIModule.configure(s.ollamaUrl, tuning.contextLength, tuning.keepAlive);
        AIModule.setMode(s.aiService);
        const localModeAvailable = await AIModule.isModeAvailable("local");
        setLocalAvailable(localModeAvailable);
        //preselect on-device provider if available and no explicit choice saved
        if (localModeAvailable && !(await Settings.has("aiService"))) {
          setAiServiceState("local");
          Settings.set("aiService", "local");
          AIModule.setMode("local");
        }
        WhisperSTT.setLanguage(s.whisperLanguage);
      } catch (e) {
        console.warn("Failed to load settings", e);
      }

      try {
        setSyncPrefs(await SyncPrefsStore.load());
        if (SamplerHub.isSupported()) {
          setPairedHub(await SamplerHub.getPairedHub());
          setHubSyncPaused(await HubSync.isPaused());
        }
        await CloudSync.init();
        setCloudProvider(CloudSync.getProviderName());
        setCloudBackupMode(CloudSync.isBackupMode());
        setHasSyncPin(CloudSync.hasPin());
        if (CloudSync.getProviderName() !== "none") {
          const ui = await CloudSync.getUserInfo();
          setCloudUserInfo(ui);
          const time = await CloudSync.getLastSyncTime();
          setLastSyncTime(time);
          const size = await CloudSync.getLastSyncSize();
          setLastSyncSize(size);
          setHasCloudBackup(await CloudSync.hasCloudBackup());
        }
      } catch (e) {
        console.warn("Failed to init CloudSync", e);
      } finally {
        setSettingsLoaded(true);
      }
    };
    loadSettings();
    return () => sub.remove();
  }, []);

  //all reachable models, one row each
  useEffect(() => {
    const onGeneral =
      activeSubPage === "general" ||
      (isSplitLayout && activeSubPage === "main");
    if (!visible || (!onGeneral && !searchSheetVisible)) {
      return;
    }
    let cancelled = false;
    (async () => {
      const sources = buildSources(localAvailable);
      const rows: SelectorOption[] = [
        { id: "none", label: t("settings.quickFlow.none") },
        { id: "", label: t("settings.quickFlow.sameAsMain") },
      ];
      //query all sources in parallel
      const modelsBySource = await Promise.all(
        sources.map((source) =>
          AIModule.getModelsFor(source.service, source.url),
        ),
      );
      sources.forEach((source, i) => {
        for (const model of [...modelsBySource[i]].sort((a, b) =>
          a.localeCompare(b),
        )) {
          rows.push({
            id: quickFlowOptionId(source.service, source.url, model),
            //source only matters when multiple
            label: sources.length > 1 ? `${model} — ${source.label}` : model,
          });
        }
      });
      if (!cancelled) setQuickFlowOptions(rows);
    })();
    return () => {
      cancelled = true;
    };
  }, [
    visible,
    activeSubPage,
    isSplitLayout,
    searchSheetVisible,
    localAvailable,
    ollamaServers,
    openaiServers,
    enabledProviders,
    t,
  ]);

  //warm model cache before opening sheets
  useEffect(() => {
    hydrateModelCache().catch(() => {});
  }, []);

  //built-in facts, read on page open
  useEffect(() => {
    if (!llamaSheetVisible || !localAvailable) return;
    let cancelled = false;
    AIModule.getLocalModelSheet()
      .then((sheet) => {
        if (!cancelled) setLocalSheet(sheet);
      })
      .catch((e) => console.warn("Failed to load local model sheet", e))
      .finally(() => {
        if (!cancelled) setLocalSheetReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [llamaSheetVisible, localAvailable]);

  //browsers need a user gesture
  const handleDownloadLocal = async (modelId: string) => {
    setLocalDownload({ progress: 0, sizeStr: "" });
    const reportProgress = throttleProgress(setLocalDownload);
    try {
      await AIModule.downloadFor(
        "local",
        undefined,
        modelId,
        (progress, _eta, _speed, sizeStr) =>
          reportProgress({ progress, sizeStr }),
      );
      setLocalSheet(await AIModule.getLocalModelSheet());
    } catch (e) {
      console.warn("Local model download failed", e);
      showAlert(t("common.error"), e instanceof Error ? e.message : String(e));
    } finally {
      setLocalDownload(null);
    }
  };

  const handleSelectQuickFlow = (id: string) => {
    setQuickFlowIdState(id);
    if (id === "none") {
      Settings.set("quickFlowEnabled", false);
      return;
    }
    const { service, url, model } = parseQuickFlowOptionId(id);
    Settings.setMany({
      quickFlowEnabled: true,
      quickFlowService: service,
      quickFlowUrl: url,
      quickFlowModel: model,
    });
  };

  //load plugin states when settings tab opens
  useEffect(() => {
    if (
      activeSubPage !== "tools" &&
      activeSubPage !== "tool" &&
      mcpDetailId === null
    )
      return;
    const states: Record<string, boolean> = {};
    for (const tool of ToolManager.getAllTools()) {
      const name = tool.definition.function.name;
      states[`tool:${name}`] = PluginRegistry.isEnabled(
        "tool",
        name,
        tool.enabledByDefault ?? false,
      );
    }
    setPluginStates(states);
  }, [activeSubPage, mcpTick, mcpDetailId]);

  //sync list when connections change
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(
      AppEvents.mcpServersChanged,
      () => {
        setMcpServers([...McpService.getServers()]);
        setMcpTick((t) => t + 1);
      },
    );
    return () => sub.remove();
  }, []);

  //read from secret store on mount
  useEffect(() => {
    if (activeSubPage !== "mcpservers" && mcpDetailId === null) return;
    const servers = McpService.getServers();
    //avoid flash of missing headers
    Promise.all(
      servers.map(
        async (server) =>
          [server.id, await McpService.getHeaderValue(server.id)] as const,
      ),
    )
      .then((entries) => {
        setMcpServers([...servers]);
        setMcpHeaderValues(Object.fromEntries(entries));
      })
      .catch(() => setMcpServers([...servers]));
  }, [activeSubPage, mcpDetailId]);

  //local spinner while connecting
  const connectMcpServer = async (id: string) => {
    setMcpConnecting((prev) => ({ ...prev, [id]: true }));
    try {
      const server = [
        ...McpService.getServers(),
        ...McpService.getHubServers(),
      ].find((s) => s.id === id);
      //check if server needs oauth
      if (McpService.getStatus(id).state === "needs_auth")
        await McpService.authorize(id);
      else if (server?.url.trim()) await McpService.connect(id);
    } finally {
      setMcpConnecting((prev) => ({ ...prev, [id]: false }));
    }
  };

  //shared label for list and detail
  //use registry for accurate count
  const mcpEnabledCount = (id: string): number =>
    McpService.getTools(id).filter((tool) =>
      PluginRegistry.isEnabled(
        "tool",
        tool.definition.function.name,
        tool.enabledByDefault ?? false,
      ),
    ).length;

  const mcpStatusLabel = (id: string): string => {
    if (mcpConnecting[id]) return t("settings.mcp.connecting");
    const status = McpService.getStatus(id);
    if (status.state === "connected") {
      const total = status.toolCount;
      if (total === 0) return t("settings.mcp.noTools");
      const enabled = mcpEnabledCount(id);
      //skip count when all enabled
      if (enabled === total)
        return total === 1
          ? t("settings.mcp.oneTool")
          : t("settings.mcp.toolCount", { count: total });
      return t("settings.mcp.toolsEnabled", { enabled, total });
    }
    if (status.state === "needs_auth") return t("settings.mcp.signInRequired");
    if (status.state === "error") return t("settings.mcp.unreachable");
    return t("settings.mcp.notConnected");
  };

  //red when connected, muted when off, error color on failure
  const mcpActive = (id: string) => {
    const state = McpService.getStatus(id).state;
    if (state === "error") return undefined;
    return !mcpConnecting[id] && state === "connected";
  };

  //the sign-in state shows an icon instead of a label
  const mcpNeedsAuth = (id: string): boolean =>
    !mcpConnecting[id] && McpService.getStatus(id).state === "needs_auth";

  //the overlay carries the sign-in itself
  const showMcpAuthInfo = (id: string) =>
    showAlert(
      t("settings.mcp.signInRequired"),
      t("settings.mcp.signInInfo"),
      [
        {
          text: t("common.cancel"),
          onPress: () => setAlertModalVisible(false),
          style: "secondary",
        },
        {
          text: t("settings.mcp.signIn"),
          onPress: () => {
            setAlertModalVisible(false);
            connectMcpServer(id);
          },
        },
      ],
      { messageAlign: "left" },
    );

  const refreshMcpHeaders = async () => {
    const entries = await Promise.all(
      McpService.getServers().map(
        async (server) =>
          [server.id, await McpService.getHeaderValue(server.id)] as const,
      ),
    );
    setMcpHeaderValues(Object.fromEntries(entries));
  };

  //server joins only once it answers
  const openMcpAddSheet = () => {
    setServerDraft({
      name: "",
      url: "",
      headerName: "",
      headerValue: "",
      clientId: "",
    });
    setMcpHeaderOpen(false);
    setMcpClientIdOpen(false);
    setServerDraftBusy(false);
    setMcpAddVisible(true);
  };

  const submitMcpDraft = async () => {
    const url = serverDraft.url.trim();
    if (mcpServers.some((s) => s.url.trim() === url)) {
      showAlert(t("settings.server.addFailed"), t("settings.server.duplicate"));
      return;
    }
    setServerDraftBusy(true);
    try {
      await McpService.addServer(serverDraft);
      setMcpServers([...McpService.getServers()]);
      await refreshMcpHeaders();
      setMcpAddVisible(false);
      showInAppNotification({
        icon: toolIcon,
        title: t("notifications.mcpAdded"),
        description: serverDraft.name.trim() || url,
      });
    } catch (e: any) {
      showAlert(
        t("settings.server.addFailed"),
        e?.message || t("settings.mcp.unreachable"),
        undefined,
        { messageAlign: "left" },
      );
    } finally {
      setServerDraftBusy(false);
    }
  };

  const openOpenAIAddSheet = () => {
    setServerDraft({
      name: "",
      url: "",
      headerName: "",
      headerValue: "",
      clientId: "",
    });
    setOpenAIKeyDraft("");
    setOpenAIKeyOpen(false);
    setServerDraftBusy(false);
    setOpenAIAddVisible(true);
  };

  //answering protocol picks the provider
  const submitServerDraft = async () => {
    const url = serverDraft.url.trim();
    if (
      [...ollamaServers, ...openaiServers].some((s) => s.url.trim() === url)
    ) {
      showAlert(t("settings.server.addFailed"), t("settings.server.duplicate"));
      return;
    }
    setServerDraftBusy(true);
    try {
      //ollama first, it also answers the openai route
      if (await AIModule.isSourceAvailable("ollama", url)) {
        saveOllamaServers([
          ...ollamaServers,
          { url, name: serverDraft.name.trim() },
        ]);
        setServerErrors((prev) => ({ ...prev, [url]: false }));
        setOpenAIAddVisible(false);
        showInAppNotification({
          icon: ollamaIcon,
          title: t("notifications.providerAdded"),
          description: serverDraft.name.trim() || "Ollama",
        });
        return;
      }
      //unsaved key probes with the draft
      if (!(await new OpenAIProvider(url, openaiKeyDraft).isAvailable())) {
        showAlert(
          t("settings.ollama.unreachableTitle"),
          `${t("settings.cloudapi.unreachableInfo")}\n\n${getModelsError(url)}`.trim(),
          undefined,
          { messageAlign: "left" },
        );
        return;
      }
      const id = newOpenAIServerId();
      await setOpenAIApiKey(id, openaiKeyDraft);
      saveOpenAIServers([
        ...openaiServers,
        { id, url, name: serverDraft.name.trim() },
      ]);
      //skip waiting for the next sweep
      setServerErrors((prev) => ({ ...prev, [url]: false }));
      setOpenAIAddVisible(false);
      showInAppNotification({
        icon: cloudIcon,
        title: t("notifications.providerAdded"),
        description: serverDraft.name.trim() || url,
      });
    } finally {
      setServerDraftBusy(false);
    }
  };

  const saveMcpServer = async (id: string, patch: Partial<McpServerConfig>) => {
    await McpService.updateServer(id, patch);
    setMcpServers([...McpService.getServers()]);
  };

  //empty link drops the server
  const handleMcpUrlBlur = async (id: string, url: string) => {
    if (!url.trim()) {
      await McpService.removeServer(id);
      setMcpServers([...McpService.getServers()]);
      setMcpDetailId(null);
      setActiveSubPage("mcpservers");
      return;
    }
    await saveMcpServer(id, { url });
  };

  const removeMcpServer = (id: string, label: string) => {
    showAlert(
      t("settings.mcp.remove.title"),
      t("settings.mcp.remove.message", { name: label }),
      [
        {
          text: t("common.cancel"),
          onPress: () => setAlertModalVisible(false),
          style: "secondary",
        },
        {
          text: t("common.remove"),
          style: "danger",
          onPress: async () => {
            setAlertModalVisible(false);
            await McpService.removeServer(id);
            setMcpServers([...McpService.getServers()]);
            setActiveSubPage("mcpservers");
          },
        },
      ],
    );
  };

  //save helpers
  const setLanguage = (v: string) => {
    setLanguageState(v);
    Settings.set("language", v);
  };

  const setTheme = (v: string) => {
    setThemeState(v);
    //skips the db round trip lag
    setThemeMode(v as "system" | "light" | "dark");
    Settings.set("theme", v);
  };

  const setAiService = (v: string) => {
    setAiServiceState(v);
    Settings.set("aiService", v);
    AIModule.setMode(v);
  };

  //prefer the given name
  const ollamaServerLabel = (server: OllamaServer): string =>
    server.name.trim() ||
    server.url
      .trim()
      .replace(/^https?:\/\//, "")
      .replace(/\/+$/, "") ||
    t("settings.ollama.newServer");

  const openAIServerLabel = (index: number): string =>
    openAIServerNames(openaiServers)[index] ||
    ollamaServerLabel(openaiServers[index]);

  //undefined falls back to global
  const serverContextLength = (server: OllamaServer) =>
    server.contextLength && server.contextLength > 0
      ? server.contextLength
      : Settings.getCached().ollamaContextLength;

  const serverKeepAlive = (server: OllamaServer) =>
    server.keepAlive ?? Settings.getCached().ollamaKeepAlive;

  //unknown until the first ping answers
  const ollamaStatusLabel = (server: OllamaServer): string => {
    const url = server.url.trim();
    if (!url) return t("settings.ollama.noLink");
    const failed = serverErrors[url];
    if (failed === undefined) return t("settings.ollama.checking");
    return failed
      ? t("settings.ollama.unreachable")
      : t("settings.ollama.connected");
  };

  //move url only while ollama active
  const saveOllamaServers = (servers: OllamaServer[]) => {
    setOllamaServersState(servers);
    Settings.set("ollamaUrls", serializeServers(servers));
    if (aiService !== "ollama") return;
    const filled = servers.filter((s) => s.url.trim().length > 0);
    const active =
      filled.find((s) => s.url.trim() === ollamaUrl.trim()) ?? filled[0];
    const activeUrl = active?.url.trim() ?? "";
    if (activeUrl === ollamaUrl) return;
    setOllamaUrlState(activeUrl);
    Settings.set("ollamaUrl", activeUrl);
    if (active)
      AIModule.configure(
        activeUrl,
        serverContextLength(active),
        serverKeepAlive(active),
      );
  };

  const patchOllamaServer = (index: number, patch: Partial<OllamaServer>) => {
    saveOllamaServers(
      ollamaServers.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    );
  };

  //tune only the active server
  const tuneOllamaServer = (index: number, patch: Partial<OllamaServer>) => {
    const next = ollamaServers.map((s, i) =>
      i === index ? { ...s, ...patch } : s,
    );
    saveOllamaServers(next);
    const server = next[index];
    if (server.url.trim() === ollamaUrl.trim()) {
      AIModule.configure(
        server.url.trim(),
        serverContextLength(server),
        serverKeepAlive(server),
      );
    }
  };

  const setOllamaServerContext = (index: number, v: string) => {
    const next = v.replace(/[^0-9]/g, "");
    setOllamaContextDraft(next);
    const parsed = parseInt(next, 10);
    tuneOllamaServer(index, {
      contextLength: isNaN(parsed) ? undefined : parsed,
    });
  };

  //leading minus keeps -1 typable
  const setOllamaServerKeepAlive = (index: number, v: string) => {
    const next = (v.startsWith("-") ? "-" : "") + v.replace(/[^0-9]/g, "");
    setOllamaKeepAliveDraft(next);
    const parsed = parseInt(next, 10);
    tuneOllamaServer(index, { keepAlive: isNaN(parsed) ? undefined : parsed });
  };

  const cacheEnabledModels = (
    key: string,
    models: string[],
    disabled: string[] = [],
  ) => {
    const disabledSet = new Set(disabled);
    setCachedModels(
      key,
      models.filter((m) => !disabledSet.has(m)),
    );
  };

  const loadOllamaModels = async (url: string, service = "ollama") => {
    const target = url.trim();
    const request = ++ollamaModelsRequest.current;
    if (!target) {
      setOllamaModels([]);
      return;
    }
    setOllamaModelsLoading(true);
    try {
      await hydrateModelCache();
      const models = await AIModule.getModelsFor(service, target, true);
      if (ollamaModelsRequest.current === request) {
        setOllamaModels(models);
        cacheEnabledModels(
          activeSourceKey(service, target),
          models,
          ollamaServers.find((s) => s.url.trim() === target)?.disabledModels,
        );
      }
    } catch {
      if (ollamaModelsRequest.current === request) setOllamaModels([]);
    } finally {
      if (ollamaModelsRequest.current === request)
        setOllamaModelsLoading(false);
    }
  };

  const resetServerSheet = () => {
    setServerPage("main");
    setServerModelKind(null);
    setServerModel(null);
    setServerModelsSearchQuery("");
    setServerModelsSearchHandoff(false);
  };

  const openServerModel = (model: string) => {
    Keyboard.dismiss();
    const kind: ServerSheetKind | null =
      ollamaDetailIndex !== null
        ? "ollama"
        : openaiDetailIndex !== null
          ? "openai"
          : hubDetailUrl !== null
            ? "hub"
            : null;
    setServerModelKind(kind);
    setServerModel(model);
  };

  const handleServerPageBack = () => {
    if (serverPage === "main") return false;
    Keyboard.dismiss();
    setServerPage(serverPage === "search" ? "list" : "main");
    return true;
  };

  const openServerModelsList = () => {
    setServerModelsSearchQuery("");
    setServerModelsSearchHandoff(false);
    setServerPage("list");
  };

  const openServerListSearch = () => {
    setServerModelsSearchQuery("");
    setServerModelsSearchHandoff(true);
    setServerPage("search");
  };

  const openOllamaServer = (index: number) => {
    const server = ollamaServers[index];
    resetServerSheet();
    setOllamaDetailIndex(index);
    setOllamaContextDraft(
      server?.contextLength != null ? String(server.contextLength) : "",
    );
    setOllamaKeepAliveDraft(
      server?.keepAlive != null ? String(server.keepAlive) : "",
    );
    setOllamaModels([]);
    loadOllamaModels(server?.url ?? "");
  };

  const openHubServer = (server: OllamaServer) => {
    resetServerSheet();
    setHubDetailUrl(server.url);
    //the llama.cpp options ride the hub status
    if (server.url === LLAMA_SERVER_URL) refreshHub();
    setOllamaModels([]);
    loadHubModels();
  };

  //hub servers in one list
  const loadHubModels = async () => {
    const request = ++ollamaModelsRequest.current;
    setOllamaModelsLoading(true);
    await hydrateModelCache();
    const lists = await Promise.all(
      getHubServers().map((s) =>
        AIModule.getModelsFor(HUB_PROVIDER_ID, s.url, true)
          .catch(() => [] as string[])
          .then((models) => models.map((m) => hubModelKeyOf(s.url, m))),
      ),
    );
    if (ollamaModelsRequest.current !== request) return;
    const allModels = lists.flat();
    setOllamaModels(allModels);
    cacheEnabledModels(
      HUB_PROVIDER_ID,
      allModels,
      getHubServers().flatMap((s) =>
        (s.disabledModels ?? []).map((m) => hubModelKeyOf(s.url, m)),
      ),
    );
    setOllamaModelsLoading(false);
  };

  //active server picks up new tuning
  const patchHubServerPrefs = async (
    url: string,
    patch: Partial<OllamaServer>,
  ) => {
    await patchHubServer(url, patch);
    setHubPrefsTick((tick) => tick + 1);
    if (url === ollamaUrl.trim()) {
      const tuning = getOllamaTuning(url);
      AIModule.configure(url, tuning.contextLength, tuning.keepAlive);
    }
  };

  //merged list hands back keys, split per server
  const setHubDisabledKeys = async (keys: string[]) => {
    for (const s of getHubServers()) {
      const disabledModels = keys
        .map(splitHubModelKey)
        .filter((k) => k.url === s.url)
        .map((k) => k.model);
      await patchHubServerPrefs(s.url, { disabledModels });
    }
  };

  const removeOllamaServer = (index: number) => {
    const server = ollamaServers[index];
    showAlert(
      t("settings.ollama.remove.title"),
      t("settings.ollama.remove.message", { name: ollamaServerLabel(server) }),
      [
        {
          text: t("common.cancel"),
          onPress: () => setAlertModalVisible(false),
          style: "secondary",
        },
        {
          text: t("common.remove"),
          style: "danger",
          onPress: () => {
            setAlertModalVisible(false);
            saveOllamaServers(ollamaServers.filter((_, i) => i !== index));
            resetServerSheet();
            setOllamaDetailIndex(null);
          },
        },
      ],
    );
  };

  //empty link drops the server
  const handleOllamaUrlBlur = (index: number) => {
    const url = ollamaServers[index]?.url.trim() ?? "";
    if (!url) {
      saveOllamaServers(ollamaServers.filter((_, i) => i !== index));
      resetServerSheet();
      setOllamaDetailIndex(null);
      return;
    }
    checkServers();
    loadOllamaModels(url);
  };

  const reconnectOllamaServer = async (index: number) => {
    await checkServers();
    await loadOllamaModels(ollamaServers[index]?.url ?? "");
  };

  //move url only while openai active
  const saveOpenAIServers = (servers: OllamaServer[]) => {
    setOpenAIServersState(servers);
    Settings.set("openaiUrls", serializeServers(servers));
    if (aiService !== OPENAI_PROVIDER_ID) return;
    const filled = servers.filter((s) => s.url.trim().length > 0);
    const active =
      filled.find((s) => s.url.trim() === ollamaUrl.trim()) ?? filled[0];
    const activeUrl = active?.url.trim() ?? "";
    if (activeUrl === ollamaUrl) return;
    setOllamaUrlState(activeUrl);
    Settings.set("ollamaUrl", activeUrl);
    AIModule.configure(activeUrl);
  };

  const patchOpenAIServer = (index: number, patch: Partial<OllamaServer>) => {
    saveOpenAIServers(
      openaiServers.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    );
  };

  const loadOpenAIModels = async (url: string) => {
    const target = url.trim();
    const request = ++openaiModelsRequest.current;
    if (!target) {
      setOpenAIModels([]);
      return;
    }
    setOpenAIModelsLoading(true);
    try {
      await hydrateModelCache();
      const models = await AIModule.getModelsFor(
        OPENAI_PROVIDER_ID,
        target,
        true,
      );
      if (openaiModelsRequest.current === request) {
        setOpenAIModels(models);
        cacheEnabledModels(
          activeSourceKey(OPENAI_PROVIDER_ID, target),
          models,
          openaiServers.find((s) => s.url.trim() === target)?.disabledModels,
        );
      }
    } catch {
      if (openaiModelsRequest.current === request) setOpenAIModels([]);
    } finally {
      if (openaiModelsRequest.current === request)
        setOpenAIModelsLoading(false);
    }
  };

  const openOpenAIServer = (index: number) => {
    const server = openaiServers[index];
    resetServerSheet();
    setOpenAIDetailIndex(index);
    setOpenAIKeyDraft("");
    if (server?.id) getOpenAIApiKeyById(server.id).then(setOpenAIKeyDraft);
    setOpenAIModels([]);
    loadOpenAIModels(server?.url ?? "");
  };

  //empty link drops the server
  const handleOpenAIUrlBlur = (index: number) => {
    const server = openaiServers[index];
    const url = server?.url.trim() ?? "";
    if (!url) {
      if (server?.id) setOpenAIApiKey(server.id, "");
      saveOpenAIServers(openaiServers.filter((_, i) => i !== index));
      resetServerSheet();
      setOpenAIDetailIndex(null);
      return;
    }
    checkServers();
    loadOpenAIModels(url);
  };

  //providers cache the key so rebuild
  const handleOpenAIKeyBlur = async (index: number) => {
    const server = openaiServers[index];
    if (!server) return;
    //legacy entries get an id here
    const id = server.id ?? newOpenAIServerId();
    if (!server.id) patchOpenAIServer(index, { id });
    await setOpenAIApiKey(id, openaiKeyDraft);
    const url = server.url.trim();
    if (aiService === OPENAI_PROVIDER_ID && url === ollamaUrl.trim()) {
      AIModule.configure(url);
    }
    checkServers();
    loadOpenAIModels(url);
  };

  const reconnectOpenAIServer = async (index: number) => {
    await checkServers();
    await loadOpenAIModels(openaiServers[index]?.url ?? "");
  };

  const removeOpenAIServer = (index: number) => {
    const server = openaiServers[index];
    showAlert(
      t("settings.ollama.remove.title"),
      t("settings.ollama.remove.message", { name: openAIServerLabel(index) }),
      [
        {
          text: t("common.cancel"),
          onPress: () => setAlertModalVisible(false),
          style: "secondary",
        },
        {
          text: t("common.remove"),
          style: "danger",
          onPress: () => {
            setAlertModalVisible(false);
            if (server.id) setOpenAIApiKey(server.id, "");
            saveOpenAIServers(openaiServers.filter((_, i) => i !== index));
            resetServerSheet();
            setOpenAIDetailIndex(null);
          },
        },
      ],
    );
  };

  const refreshLlamaDeviceInfo = useCallback(async () => {
    if (!isTauri) return;
    const [info, paired, host] = await Promise.all([
      getLlamaDeviceInfo(),
      SamplerHub.getPairedHub().catch(() => null),
      SamplerHub.canHost()
        ? SamplerHub.hostStatus().catch(() => null)
        : Promise.resolve(null),
    ]);
    setLlamaDeviceInfo(info);
    setExternalHubPaired(
      Boolean(
        info?.externalHubRunning &&
        paired?.id &&
        host?.id &&
        paired.id === host.id &&
        !host.embedded,
      ),
    );
  }, []);

  const refreshLlamaModels = useCallback(async () => {
    if (isTauri) {
      try {
        setInstalledLlamaModels(await refreshInstalledLlamaModels());
        return;
      } catch {
        //fall back to cached list
      }
    }
    setInstalledLlamaModels(getInstalledLlamaModels());
  }, []);

  const setLlamaForceLoad = (v: boolean) => {
    setLlamaForceLoadState(v);
    Settings.set("llamaForceLoad", v);
  };

  const setLlamaContextLength = (v: string) => {
    setLlamaContextLengthState(v);
    const parsed = parseInt(v, 10);
    if (!isNaN(parsed)) {
      Settings.set("llamaContextLength", parsed);
      if (isTauri) {
        configureLlamaDesktop(enabledProviders.includes("llama"), parsed)
          .then(() => refreshLlamaDeviceInfo())
          .catch((e) => console.warn("Could not configure desktop llama:", e));
      }
    }
  };

  const saveOnDeviceDisabledModels = (next: string[]) => {
    setOnDeviceDisabledModelsState(next);
    setOnDeviceDisabledModels(next);
  };

  const toggleOnDeviceModel = (modelId: string, enabled: boolean) => {
    saveOnDeviceDisabledModels(
      enabled
        ? onDeviceDisabledModels.filter((m) => m !== modelId)
        : [...new Set([...onDeviceDisabledModels, modelId])],
    );
  };

  const handleDownloadLlama = async (entry: CatalogEntry) => {
    setLlamaDetail(null);
    setLlamaSearchVisible(false);
    setLlamaBrowseVisible(false);
    setDownloadingLlama(entry.repoId);
    setLlamaDownloadProgress(null);
    try {
      //progress arrives through the shared subscription below
      await downloadLlamaModel(entry.repoId);
    } catch (e) {
      //failures alert, cancels do not
      if (!(e instanceof LlamaDownloadCancelled)) {
        showAlert(
          t("common.error"),
          e instanceof Error ? e.message : String(e),
        );
      }
    } finally {
      setDownloadingLlama(null);
      setLlamaDownloadProgress(null);
      setLlamaDownloadVisible(false);
      refreshLlamaModels();
    }
  };

  const handleCancelLlama = () => {
    if (!downloadingLlama) return;
    const target = downloadingLlama;
    showAlert(
      t("settings.llama.cancelTitle", {
        name: getLlamaModelLabel(target),
      }),
      t("settings.llama.cancelMessage"),
      [
        {
          text: t("common.stop"),
          style: "danger",
          onPress: () => {
            setAlertModalVisible(false);
            cancelLlamaDownload(target);
          },
        },
        {
          text: t("common.cancel"),
          style: "secondary",
          onPress: () => setAlertModalVisible(false),
        },
      ],
    );
  };

  const confirmDownloadLlama = (entry: CatalogEntry) => {
    showAlert(
      t("settings.llama.downloadTitle", { name: entry.label }),
      t("settings.llama.downloadMessage", {
        name: entry.label,
        size: formatBytes(entry.sizeBytes),
      }),
      [
        {
          text: t("settings.llama.downloadAction"),
          style: "primary",
          onPress: () => {
            setAlertModalVisible(false);
            handleDownloadLlama(entry);
          },
        },
        {
          text: t("common.cancel"),
          style: "secondary",
          onPress: () => setAlertModalVisible(false),
        },
      ],
    );
  };

  const handleDeleteLlama = (model: LlamaModelInfo) => {
    showAlert(
      t("settings.llama.deleteTitle", { name: model.label }),
      t("settings.llama.deleteMessage"),
      [
        {
          text: t("common.delete"),
          style: "danger",
          onPress: async () => {
            setAlertModalVisible(false);
            setDeletingLlama(true);
            try {
              if (isTauri) {
                await deleteLlamaModelAsync(model.id);
              } else {
                deleteLlamaModel(model.id);
              }
              if (onDeviceDisabledModels.includes(model.id)) {
                saveOnDeviceDisabledModels(
                  onDeviceDisabledModels.filter((m) => m !== model.id),
                );
              }
              setInstalledModel(null);
            } catch (e) {
              console.warn("Could not delete the model:", e);
              showAlert(
                t("common.error"),
                e instanceof Error ? e.message : String(e),
              );
            } finally {
              setDeletingLlama(false);
              await refreshLlamaModels();
              await refreshLlamaDeviceInfo();
            }
          },
        },
        {
          text: t("common.cancel"),
          style: "secondary",
          onPress: () => setAlertModalVisible(false),
        },
      ],
    );
  };

  const removeLegacyLlama = (modelId: string) => {
    try {
      deleteLlamaModel(modelId);
    } catch (e) {
      console.warn("Could not delete the model:", e);
    }
    refreshLlamaModels();
    if (onDeviceDisabledModels.includes(modelId)) {
      saveOnDeviceDisabledModels(
        onDeviceDisabledModels.filter((m) => m !== modelId),
      );
    }
    const cached = Settings.getCached();
    if (cached.aiService === "llama" && cached.ollamaModel === modelId) {
      Settings.set("ollamaModel", "");
    }
  };

  const promptLegacyLlama = (model: LlamaModelInfo) => {
    Keyboard.dismiss();
    showAlert(
      t("settings.llama.legacyTitle"),
      t("settings.llama.legacyMessage", { name: model.label }),
      [
        {
          text: t("common.delete"),
          style: "secondary",
          onPress: () => {
            setAlertModalVisible(false);
            removeLegacyLlama(model.id);
          },
        },
        {
          text: t("settings.llama.legacySearch"),
          style: "primary",
          onPress: () => {
            const query = legacySearchQuery(model.id);
            setAlertModalVisible(false);
            removeLegacyLlama(model.id);
            askHuggingFace(() => openAddModelSearchWith(query));
          },
        },
      ],
    );
  };

  const openLlamaSheet = () => {
    void refreshLlamaModels();
    void refreshLlamaDeviceInfo();
    setLlamaSearchHandoff(false);
    setLlamaBrowseVisible(false);
    setLlamaSearchVisible(false);
    setLlamaDetail(null);
    setInstalledModel(null);
    setSelectedLocalModelId(null);
    setLlamaDownloadVisible(false);
    setLlamaSheetVisible(true);
  };

  //ask once before hugging face
  const askHuggingFace = async (then: () => void) => {
    if (await Settings.getLocal("huggingFaceAllowed")) {
      then();
      return;
    }
    showAlert(
      t("settings.llama.huggingFaceTitle"),
      t("settings.llama.huggingFaceMessage"),
      [
        {
          text: t("common.cancel"),
          style: "secondary",
          onPress: () => setAlertModalVisible(false),
        },
        {
          text: t("settings.llama.huggingFaceAllow"),
          style: "primary",
          onPress: () => {
            setAlertModalVisible(false);
            Settings.setLocal("huggingFaceAllowed", "1");
            then();
          },
        },
      ],
    );
  };

  const openAddModelSheet = async () => {
    setLlamaDetail(null);
    setHfModelInput("");
    setLlamaSearchVisible(false);
    setLlamaSearchHandoff(false);
    setLlamaSearchResults([]);
    setLlamaBrowseVisible(true);
    //cache paints, hub refreshes behind
    const cached = getCachedFamilies();
    setLlamaFamilies(cached);
    setLlamaBrowserFailed(false);
    setLlamaBrowserLoading(cached.length === 0);
    try {
      setLlamaFamilies(await fetchFamilies());
    } catch (e) {
      console.warn("Could not list the hugging face models:", e);
      setLlamaBrowserFailed(cached.length === 0);
    } finally {
      setLlamaBrowserLoading(false);
    }
  };

  const openAddModelSearchWith = async (query: string) => {
    const trimmed = query.trim();
    setLlamaDetail(null);
    setHfModelInput(trimmed);
    setLlamaSearchHandoff(false);
    setLlamaSearchResults([]);
    setLlamaSearchFailed(false);
    setLlamaSearchLoading(trimmed.length >= MIN_SEARCH_LENGTH);
    setLlamaBrowseVisible(true);
    setLlamaSearchVisible(true);
    setLlamaSheetVisible(true);
    const cached = getCachedFamilies();
    setLlamaFamilies(cached);
    setLlamaBrowserFailed(false);
    setLlamaBrowserLoading(cached.length === 0);
    try {
      setLlamaFamilies(await fetchFamilies());
    } catch (e) {
      console.warn("Could not list the hugging face models:", e);
      setLlamaBrowserFailed(cached.length === 0);
    } finally {
      setLlamaBrowserLoading(false);
    }
  };

  //queries hit the hub, not families
  const runLlamaSearch = useCallback(
    async (query: string, signal: AbortSignal) => {
      setLlamaSearchFailed(false);
      setLlamaSearchLoading(true);
      try {
        const results = await searchModels(query, signal);
        if (!signal.aborted) setLlamaSearchResults(results);
      } catch (e) {
        console.warn("Could not search the hugging face models:", e);
        if (!signal.aborted) setLlamaSearchFailed(true);
      } finally {
        if (!signal.aborted) setLlamaSearchLoading(false);
      }
    },
    [],
  );

  const openLlamaSearch = () => {
    setHfModelInput("");
    setLlamaSearchResults([]);
    setLlamaSearchLoading(false);
    setLlamaSearchFailed(false);
    setLlamaSearchHandoff(true);
    setLlamaSearchVisible(true);
  };

  //sizes resolve on open, not on listing
  const openLlamaDetail = async (repoId: string) => {
    //keyboard slides away with the push
    Keyboard.dismiss();
    if (llamaDetail !== null) {
      //similar model swaps in place
      addModelScrollRef.current?.scrollTo({ y: 0, animated: false });
    }
    setLlamaDetail({ repoId, entry: null, loading: true });
    fetchModelDescription(repoId).then((description) =>
      setLlamaDetail((prev) =>
        prev?.repoId === repoId ? { ...prev, description } : prev,
      ),
    );
    const entry = await fetchCatalogEntry(repoId);
    setLlamaDetail((prev) =>
      prev?.repoId === repoId ? { ...prev, entry, loading: false } : prev,
    );
  };

  const openInstalledLlama = (repoId: string) => {
    Keyboard.dismiss();
    setInstalledModel({ id: repoId });
    if (repoId.includes("/")) {
      fetchModelDescription(repoId).then((description) =>
        setInstalledModel((prev) =>
          prev?.id === repoId ? { ...prev, description } : prev,
        ),
      );
    } else {
      setInstalledModel((prev) =>
        prev?.id === repoId ? { ...prev, description: null } : prev,
      );
    }
  };

  const openLocalModel = (modelId: string) => {
    Keyboard.dismiss();
    setSelectedLocalModelId(modelId);
  };

  const openLlamaDownload = () => {
    Keyboard.dismiss();
    setLlamaDownloadVisible(true);
  };

  const llamaFamilyName = (family: ModelFamily) =>
    family.id === OTHER_FAMILY_ID
      ? t("settings.llama.familyOther")
      : family.label;

  const setProviderEnabled = (ids: string | string[], enabled: boolean) => {
    const list = typeof ids === "string" ? [ids] : ids;
    const rest = enabledProviders.filter((p) => !list.includes(p));
    const next = enabled ? [...rest, ...list] : rest;
    setEnabledProvidersState(next);
    Settings.set("enabledProviders", serializeProviders(next));
    if (isTauri && list.includes("llama")) {
      const parsedCtx = parseInt(llamaContextLength, 10);
      configureLlamaDesktop(
        next.includes("llama"),
        !isNaN(parsedCtx) ? parsedCtx : 8192,
      )
        .then(() => refreshLlamaDeviceInfo())
        .catch((e) => console.warn("Could not configure desktop llama:", e));
    }
    //the active service has to stay on an enabled provider
    if (!enabled && list.includes(aiService) && next.length > 0) {
      setAiService(next[0]);
    } else if (enabled && !enabledProviders.includes(aiService)) {
      setAiService(list[0]);
    }
  };

  //built-in models live under on-device
  const llamaSupported = isProviderSupported("llama");
  const onDeviceProviders = [
    ...(llamaSupported ? ["llama"] : []),
    ...(localAvailable ? ["local"] : []),
  ];

  //opens the picked provider sheet once its servers load
  const initialSheetDone = useRef<typeof initialSheet>(null);
  useEffect(() => {
    if (!(visible || sheetOnly) || !initialSheet) {
      initialSheetDone.current = null;
      return;
    }
    //each request is a new object, so the same provider can reopen
    if (initialSheetDone.current === initialSheet) return;
    const { service, url } = initialSheet;
    if (service === "add") {
      openOpenAIAddSheet();
    } else if (service === "local" || service === "llama") {
      openLlamaSheet();
      if (initialSheet.search) {
        const q = initialSheet.search;
        askHuggingFace(() => openAddModelSearchWith(q));
      }
    } else if (service === "ollama") {
      const index = ollamaServers.findIndex((s) => s.url === url);
      if (index < 0) return;
      openOllamaServer(index);
    } else if (service === OPENAI_PROVIDER_ID) {
      const index = openaiServers.findIndex((s) => s.url === url);
      if (index < 0) return;
      openOpenAIServer(index);
    } else if (service === HUB_PROVIDER_ID) {
      const hubServers = getHubServers();
      const server =
        hubServers.find((s) => s.url === LLAMA_SERVER_URL) ?? hubServers[0];
      if (!server) return;
      openHubServer(server);
    }
    initialSheetDone.current = initialSheet;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openers are plain functions over these lists
  }, [visible, sheetOnly, initialSheet, ollamaServers, openaiServers]);

  //dead downloads resume from disk
  useEffect(() => {
    if (!llamaSheetVisible || downloadingLlama) return;
    let dropped = false;
    getPendingLlamaDownload().then((pending) => {
      if (dropped || !pending) return;
      const entry = getCatalogEntry(pending);
      if (entry?.url) handleDownloadLlama(entry);
    });
    return () => {
      dropped = true;
    };
    //eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llamaSheetVisible]);

  //typing settles before a round trip
  useEffect(() => {
    const query = hfModelInput.trim();
    if (
      !llamaSheetVisible ||
      !llamaBrowseVisible ||
      !llamaSearchVisible ||
      query.length < MIN_SEARCH_LENGTH
    )
      return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => runLlamaSearch(query, controller.signal),
      400,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    hfModelInput,
    llamaSheetVisible,
    llamaBrowseVisible,
    llamaSearchVisible,
    runLlamaSearch,
  ]);

  //external downloads still drive this bar
  useEffect(() => {
    const reportProgress = throttleProgress(setLlamaDownloadProgress);
    return subscribeLlamaDownload((modelId, snapshot) => {
      if (snapshot) {
        setDownloadingLlama(modelId);
        reportProgress(snapshot);
      } else {
        setDownloadingLlama((current) =>
          current === modelId ? null : current,
        );
        setLlamaDownloadProgress(null);
        setLlamaDownloadVisible(false);
        void refreshLlamaModels();
        void refreshLlamaDeviceInfo();
      }
    });
  }, [refreshLlamaModels, refreshLlamaDeviceInfo]);

  //keep desktop llama state live
  useEffect(() => {
    if (!isTauri || !(visible || sheetOnly || llamaSheetVisible)) return;
    const syncDesktopState = () => {
      refreshInstalledLlamaModels()
        .then(setInstalledLlamaModels)
        .catch(() => {});
      void refreshLlamaDeviceInfo();
    };
    if (llamaSheetVisible) syncDesktopState();
    let stopped = false;
    let unlisten: (() => void) | undefined;
    const syncedSub = DeviceEventEmitter.addListener(
      AppEvents.settingsSynced,
      syncDesktopState,
    );
    import("@tauri-apps/api/event")
      .then(({ listen }) => listen("llama-models-changed", syncDesktopState))
      .then((fn) => {
        if (stopped) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      stopped = true;
      syncedSub.remove();
      unlisten?.();
    };
  }, [visible, sheetOnly, llamaSheetVisible, refreshLlamaDeviceInfo]);

  useEffect(() => {
    if (
      !isTauri ||
      !llamaSheetVisible ||
      llamaDeviceInfo?.state !== "installing"
    )
      return;
    const timer = setInterval(() => {
      void refreshLlamaDeviceInfo();
    }, 1500);
    return () => clearInterval(timer);
  }, [llamaSheetVisible, llamaDeviceInfo?.state, refreshLlamaDeviceInfo]);

  const setWhisperModel = (v: string) => {
    setWhisperModelState(v);
    Settings.set("whisperModel", v);
    if (v && v !== "none") {
      WhisperSTT.isModelInstalled(v).then((installed) => {
        setWhisperInstalled(installed);
        setInstalledWhisperModels((prev) => ({ ...prev, [v]: installed }));
        if (installed) {
          WhisperSTT.init(v).then((success) => {
            if (!success) {
              showAlert(
                t("common.error"),
                t("settings.whisper.loadFailed", { model: v }),
              );
              setWhisperInstalled(false);
              setInstalledWhisperModels((prev) => ({ ...prev, [v]: false }));
            }
          });
        }
      });
    } else {
      setWhisperInstalled(false);
    }
  };

  const setInstruction = (v: string) => {
    setInstructionState(v);
    Settings.set("instruction", v);
  };

  const setName = (v: string) => {
    setNameState(v);
    Settings.set("name", v);
  };

  const setShareInstanceUrl = (v: string) => {
    setShareInstanceUrlState(v);
    Settings.set("shareInstanceUrl", v.trim());
  };

  const setAlwaysWhisper = (v: boolean) => {
    setAlwaysWhisperState(v);
    Settings.set("alwaysWhisper", v);
  };

  const setAutoSpeak = (v: boolean) => {
    setAutoSpeakState(v);
    Settings.set("autoSpeak", v);
  };

  const setApplyMaestroColor = (v: boolean) => {
    setApplyMaestroColorState(v);
    Settings.set("applyMaestroColor", v);
  };

  const setLiveTranscription = (v: boolean) => {
    setLiveTranscriptionState(v);
    Settings.set("liveTranscription", v ? "on" : "off");
  };

  const setDreamIncognitoButton = (v: boolean) => {
    setDreamIncognitoButtonState(v);
    Settings.set("dreamIncognitoButton", v);
  };

  const setDreamAntiBurnIn = (v: boolean) => {
    setDreamAntiBurnInState(v);
    Settings.set("dreamAntiBurnIn", v);
  };

  const setDreamWakeWord = async (v: boolean) => {
    setDreamWakeWordState(v);
    //dream cannot show the mic prompt
    if (v && !(await STT.requestPermissions())) {
      setDreamWakeWordState(false);
      return;
    }
    Settings.set("dreamWakeWord", v);
  };

  const setShowTechnicalDetails = (v: boolean) => {
    setShowTechnicalDetailsState(v);
    Settings.set("showTechnicalDetails", v);
  };

  const setEditAiMessages = (v: boolean) => {
    setEditAiMessagesState(v);
    Settings.set("editAiMessages", v);
  };

  const setShowDetectionBoxes = (v: boolean) => {
    setShowDetectionBoxesState(v);
    Settings.set("showDetectionBoxes", v);
  };

  const setAdvancedMode = (v: boolean) => {
    setAdvancedModeState(v);
    Settings.set("advancedMode", v);
  };

  const setModelFailover = (v: boolean) => {
    setModelFailoverState(v);
    Settings.set("modelFailover", v);
  };

  const setUseAppContext = (v: boolean) => {
    setUseAppContextState(v);
    Settings.set("useAppContext", v);
  };

  const setAutoStartMic = (v: boolean) => {
    setAutoStartMicState(v);
    Settings.set("autoStartMic", v);
  };

  //each change reaches the native shortcut at once
  const setOverlayConfig = (patch: {
    overlayEnabled?: boolean;
    overlayShortcut?: string;
    closeToTray?: boolean;
    overlayScreenSelection?: boolean;
  }) => {
    const next = {
      overlayEnabled,
      overlayShortcut,
      closeToTray,
      overlayScreenSelection,
      ...patch,
    };
    setOverlayEnabledState(next.overlayEnabled);
    setOverlayShortcutState(next.overlayShortcut);
    setCloseToTrayState(next.closeToTray);
    setOverlayScreenSelectionState(next.overlayScreenSelection);
    Settings.setMany(patch);
    pushDesktopOverlayConfig(next);
  };

  //macos blanks captures without permission
  const setScreenSelection = async (v: boolean) => {
    setOverlayConfig({ overlayScreenSelection: v });
    if (!v) return;
    const granted = await invoke<boolean>("stage_screen_access", {
      request: true,
    }).catch(() => true);
    if (granted) return;
    showAlert(
      t("settings.overlay.screenAccessTitle"),
      t("settings.overlay.screenAccessMessage"),
      [
        {
          text: t("settings.overlay.screenAccessOpen"),
          onPress: () => {
            setAlertModalVisible(false);
            invoke("stage_open_screen_settings").catch(() => {});
          },
        },
        {
          text: t("common.cancel"),
          onPress: () => setAlertModalVisible(false),
          style: "secondary",
        },
      ],
    );
  };

  const setLaunchAtStartupValue = (v: boolean) => {
    setLaunchAtStartupState(v);
    setLaunchAtStartup(v).catch(() => setLaunchAtStartupState(!v));
  };

  //manual check ignores the setting
  const checkUpdateNow = async () => {
    try {
      const release = await getAvailableUpdate(true);
      if (release) {
        promptUpdate(release);
        return;
      }
      showAlert(
        t("update.checkTitle"),
        t("update.upToDate", { version: appVersion }),
        [
          {
            text: t("common.ok"),
            onPress: () => setAlertModalVisible(false),
            style: "secondary",
          },
        ],
      );
    } catch (e) {
      showAlert(t("update.checkTitle"), t("update.checkFailed"), [
        {
          text: t("common.ok"),
          onPress: () => setAlertModalVisible(false),
          style: "secondary",
        },
      ]);
    }
  };

  const setUpdateChecksValue = (v: boolean) => {
    setUpdateChecksState(v);
    setUpdateChecks(v).catch(() => setUpdateChecksState(!v));
  };

  //betas can break things
  const setBetaChannelValue = (v: boolean) => {
    if (!v) {
      setBetaChannelState(false);
      setBetaChannel(false).catch(() => {});
      return;
    }
    showAlert(
      t("settings.update.betaWarning.title"),
      t("settings.update.betaWarning.message"),
      [
        {
          text: t("common.cancel"),
          onPress: () => setAlertModalVisible(false),
          style: "secondary",
        },
        {
          text: t("settings.update.betaWarning.confirm"),
          style: "danger",
          onPress: () => {
            setAlertModalVisible(false);
            setBetaChannelState(true);
            setBetaChannel(true).catch(() => {});
          },
        },
      ],
    );
  };

  const setShowRemoteImages = (v: boolean) => {
    setShowRemoteImagesState(v);
    Settings.set("showRemoteImages", v);
  };

  const setLockScreenConsent = (v: boolean) => {
    setLockScreenConsentState(v);
    Settings.set("lockScreenConsent", v);
  };

  //same modal stays open between cloud steps
  const showCloudProgress = (
    message: string,
    providerName = CloudSync.getProviderName(),
  ) => {
    showAlert(
      getCloudProviderDefinition(providerName)?.label ??
        t("settings.cloud.storage"),
      message,
      undefined,
      { loading: true, messageAlign: "center" },
    );
  };

  const completeCloudConnect = async (v: string) => {
    const pinSet = CloudSync.hasPin();
    setHasSyncPin(pinSet);
    if (v !== "none") {
      const ui = await CloudSync.getUserInfo();
      setCloudUserInfo(ui);

      //paused account resumes with its stored pin
      if (pinSet) {
        showCloudProgress(t("cloudSync.syncing"));
        handleSyncNow();
        return;
      }

      //wait to avoid ui lag
      setTimeout(async () => {
        showCloudProgress(t("settings.cloud.progress.checking"));
        const cloudBackupExists = await CloudSync.hasCloudBackup();
        setHasCloudBackup(cloudBackupExists);
        if (cloudBackupExists) {
          handleUnlockSyncPin();
        } else {
          handleCreateSyncPin();
        }
      }, 100);
    } else {
      setCloudUserInfo(null);
      setHasSyncPin(false);
      setHasCloudBackup(false);
    }
  };

  const connectProvider = async (providerName: string) => {
    setCloudProvider(providerName);
    showCloudProgress(t("settings.cloud.progress.connecting"), providerName);
    const success = await CloudSync.setProvider(providerName);
    if (success) {
      if (pairedHub && !CloudSync.isBackupMode()) await pauseHubSync(true);
      await completeCloudConnect(providerName);
    } else {
      setCloudProvider("none");
      setCloudUserInfo(null);
      if (CloudSync.isBackupMode()) {
        await CloudSync.setBackupMode(false);
        setCloudBackupMode(false);
      }
      showAlert(
        t("settings.cloud.connectionError"),
        t("settings.cloud.connectFailed", {
          provider:
            getCloudProviderDefinition(providerName)?.label ?? providerName,
        }),
      );
    }
  };

  const pauseHubSync = async (paused: boolean) => {
    await HubSync.setPaused(paused);
    setHubSyncPaused(paused);
  };

  //cloud stays linked while paused
  const selectHubSync = async () => {
    if (CloudSync.getProviderName() !== "none" && !CloudSync.isBackupMode()) {
      setCloudProvider("none");
      await CloudSync.setProvider("none");
      await completeCloudConnect("none");
    }
    await pauseHubSync(false);
  };

  const handleSetCloudProvider = async (v: string) => {
    //a cloud sync account replaces the backup
    if (v !== HUB_SYNC_ID) {
      setCloudBackupPicking(false);
      if (CloudSync.isBackupMode()) {
        await CloudSync.setBackupMode(false);
        setCloudBackupMode(false);
      }
    }
    if (v === HUB_SYNC_ID) {
      if (pairedHub) {
        await selectHubSync();
      }
      return;
    }

    if (v === "none") {
      setCloudProvider("none");
      if (pairedHub) await pauseHubSync(true);
      const success = await CloudSync.setProvider("none");
      if (success) {
        await completeCloudConnect("none");
      }
      return;
    }

    const def = getCloudProviderDefinition(v);
    if (!def) return;

    //setup happens in a sheet, current storage stays until it connects
    if (def.SetupComponent && !(await CloudSync.isProviderConfigured(v))) {
      setCloudSetupId(v);
      setCloudSetupVisible(true);
      return;
    }

    await connectProvider(v);
  };

  const setCloudBackup = async (on: boolean) => {
    if (on) {
      setCloudBackupPicking(true);
      return;
    }
    setCloudBackupPicking(false);
    if (cloudProvider === "none" && !cloudBackupMode) return;
    setCloudProvider("none");
    await CloudSync.setProvider("none");
    await CloudSync.setBackupMode(false);
    setCloudBackupMode(false);
    await completeCloudConnect("none");
  };

  const pickBackupCloud = async (v: string) => {
    const def = getCloudProviderDefinition(v);
    if (!def) return;
    await CloudSync.setBackupMode(true);
    setCloudBackupMode(true);
    setCloudBackupPicking(false);
    if (def.SetupComponent && !(await CloudSync.isProviderConfigured(v))) {
      setCloudSetupId(v);
      setCloudSetupVisible(true);
      return;
    }
    await connectProvider(v);
  };

  const handleDisconnectCloud = () => {
    const label =
      getCloudProviderDefinition(cloudProvider)?.label ??
      t("settings.cloud.storage");
    showAlert(
      t("settings.cloud.disconnect.title", { name: label }),
      t("settings.cloud.disconnect.message"),
      [
        {
          text: t("cloudSync.disconnect"),
          style: "danger",
          onPress: async () => {
            setAlertModalVisible(false);
            //full unlink, the selector only pauses
            await CloudSync.disconnect();
            setCloudProvider("none");
            setCloudBackupMode(false);
            setCloudBackupPicking(false);
            await completeCloudConnect("none");
            await refreshLastSync();
          },
        },
        {
          text: t("common.cancel"),
          onPress: () => setAlertModalVisible(false),
          style: "secondary",
        },
      ],
    );
  };

  const setSyncPref = async (key: keyof SyncPrefs, enabled: boolean) => {
    setSyncPrefs(await SyncPrefsStore.set(key, enabled));
    //changes made while off go up now
    if (!enabled) return;
    HubSync.request(0);
    CloudSync.requestAutoSync(0);
  };

  const handleCreateSyncPin = () => {
    let currentInput = "";
    showAlert(
      t("settings.pin.create.title"),
      t("settings.pin.create.message"),
      [
        {
          text: t("common.cancel"),
          onPress: () => setAlertModalVisible(false),
          style: "secondary",
        },
        {
          text: t("settings.pin.create.confirm"),
          style: "primary",
          onPress: async () => {
            if (currentInput.length >= 4 && currentInput.length <= 6) {
              showCloudProgress(t("cloudSync.syncing"));
              await CloudSync.setPin(currentInput);
              setHasSyncPin(true);
              handleSyncNow();
            } else {
              setAlertModalVisible(false);
              setTimeout(
                () => showAlert(t("common.error"), t("settings.pin.invalid")),
                300,
              );
            }
          },
        },
      ],
      {
        showInput: true,
        inputPlaceholder: t("settings.pin.placeholder"),
        inputSecureTextEntry: true,
        inputKeyboardType: "numeric",
        onInputChange: (text: string) => {
          currentInput = text;
          setAlertConfig((prev) => ({ ...prev, inputValue: text }));
        },
      },
    );
  };

  const handleUnlockSyncPin = () => {
    let currentInput = "";
    showAlert(
      t("settings.pin.unlock.title"),
      t("settings.pin.unlock.message"),
      [
        {
          text: t("settings.pin.forgot"),
          onPress: handleForgetSyncPin,
          style: "secondary",
        },
        {
          text: t("settings.pin.unlock.confirm"),
          style: "primary",
          onPress: async () => {
            showCloudProgress(t("settings.cloud.progress.unlocking"));
            const success = await CloudSync.verifyAndSetPin(currentInput);
            if (success) {
              setHasSyncPin(true);
              //first sync runs right away
              showCloudProgress(t("cloudSync.syncing"));
              handleSyncNow();
            } else {
              showAlert(t("common.error"), t("settings.pin.incorrect"), [
                {
                  text: t("settings.pin.tryAgain"),
                  onPress: handleUnlockSyncPin,
                  style: "primary",
                },
                {
                  text: t("common.cancel"),
                  onPress: () => setAlertModalVisible(false),
                  style: "secondary",
                },
              ]);
            }
          },
        },
      ],
      {
        showInput: true,
        inputPlaceholder: t("settings.pin.placeholder"),
        inputSecureTextEntry: true,
        inputKeyboardType: "numeric",
        onInputChange: (text: string) => {
          currentInput = text;
          setAlertConfig((prev) => ({ ...prev, inputValue: text }));
        },
      },
    );
  };

  const handleForgetSyncPin = () => {
    showAlert(t("settings.pin.reset.title"), t("settings.pin.reset.message"), [
      {
        text: t("common.cancel"),
        onPress: () => setAlertModalVisible(false),
        style: "secondary",
      },
      {
        text: t("settings.pin.reset.confirm"),
        style: "danger",
        onPress: async () => {
          showCloudProgress(t("settings.cloud.progress.resetting"));
          await CloudSync.forgetCode();
          setHasSyncPin(false);
          handleCreateSyncPin();
        },
      },
    ]);
  };

  const handleSyncNow = async () => {
    setIsSyncing(true);
    const result = await CloudSync.sync();
    setIsSyncing(false);
    if (result.success) {
      onDataChanged?.();
      await refreshLastSync();
      setAlertModalVisible(false);
      showInAppNotification({
        icon: cloudIcon,
        title: t("settings.cloud.syncSuccess"),
      });
    } else {
      showAlert(
        t("settings.cloud.syncError"),
        result.error || t("settings.cloud.unknownError"),
      );
    }
  };

  const refreshLastSync = useCallback(async () => {
    const time = await CloudSync.getLastSyncTime();
    setLastSyncTime(time);
    const size = await CloudSync.getLastSyncSize();
    setLastSyncSize(size);
  }, []);

  useEffect(() => {
    if (visible) {
      CloudSync.requestAutoSync(DRAWER_SYNC_DELAY_MS);
      refreshLastSync();
    }
  }, [visible, refreshLastSync]);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(AppEvents.syncCompleted, () => {
      refreshLastSync();
    });
    return () => sub.remove();
  }, [refreshLastSync]);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(
      AppEvents.syncPinInvalidated,
      async () => {
        setHasSyncPin(false);
        setHasCloudBackup(await CloudSync.hasCloudBackup());
      },
    );
    return () => sub.remove();
  }, []);

  //ping every server of both providers
  const checkServers = useCallback(async () => {
    if (!settingsLoaded) return;
    const targets = [
      ...ollamaServers.map((s) => ({ service: "ollama", url: s.url.trim() })),
      ...openaiServers.map((s) => ({
        service: OPENAI_PROVIDER_ID,
        url: s.url.trim(),
      })),
    ].filter((target) => target.url.length > 0);
    const results = await Promise.all(
      targets.map((target) =>
        AIModule.isSourceAvailable(target.service, target.url),
      ),
    );
    const errors: Record<string, boolean> = {};
    targets.forEach((target, i) => {
      errors[target.url] = !results[i];
    });
    setServerErrors(errors);
  }, [settingsLoaded, ollamaServers, openaiServers]);

  useEffect(() => {
    if (visible) {
      setTimeout(() => {
        checkServers();
        if (Platform.OS === "web") {
          ["tiny", "base", "small"].forEach((m) => {
            WhisperSTT.isModelInstalled(m).then((installed) => {
              setInstalledWhisperModels((prev) => ({
                ...prev,
                [m]: installed,
              }));
            });
          });
          if (whisperModel && whisperModel !== "none") {
            WhisperSTT.isModelInstalled(whisperModel).then(setWhisperInstalled);
          }
        }
      }, 300);
    }
  }, [visible, checkServers, whisperModel]);

  const handleDownloadWhisper = async (modelToDownload?: string) => {
    const model = modelToDownload || whisperModel;
    if (model === "none") return;
    setIsDownloadingWhisper(true);
    setWhisperDownloadProgress(null);
    const reportProgress = throttleProgress(setWhisperDownloadProgress);
    try {
      await WhisperSTT.downloadModel(
        model,
        (progress, etaSeconds, speedStr, sizeStr) => {
          reportProgress({
            progress,
            etaSeconds,
            speedStr,
            sizeStr,
          });
        },
      );
      setWhisperInstalled(true);
      setInstalledWhisperModels((prev) => ({ ...prev, [model]: true }));
      setWhisperModel(model);
      showInAppNotification({
        icon: downloadedIcon,
        title: t("notifications.modelDownloaded", { name: `Whisper ${model}` }),
        actionIcon: arrowIcon,
        onPress: () => DeviceEventEmitter.emit(AppEvents.openSettings, "maestro"),
      });
    } catch (e) {
      console.error("Failed to download whisper model", e);
      showAlert(t("common.error"), t("settings.whisper.downloadFailed"));
    } finally {
      setIsDownloadingWhisper(false);
      setWhisperDownloadProgress(null);
    }
  };

  const handleSelectWhisperModel = (v: string) => {
    if (v === "none" || installedWhisperModels[v]) {
      setWhisperModel(v);
      return;
    }
    showAlert(
      t("settings.whisper.download.title"),
      t("settings.whisper.download.message", {
        model: v,
        size: getWhisperSize(v),
      }),
      [
        {
          text: t("common.cancel"),
          onPress: () => setAlertModalVisible(false),
          style: "secondary",
        },
        {
          text: t("settings.whisper.download.confirm"),
          onPress: () => {
            setAlertModalVisible(false);
            handleDownloadWhisper(v);
          },
        },
      ],
    );
  };

  const largeScreenAnim = useAnimatedValue(visible ? 1 : 0);
  //closed overlay leaves the tree, a live page layer would still catch clicks on the web
  const [desktopMounted, setDesktopMounted] = useState(visible);
  if (visible && !desktopMounted) setDesktopMounted(true);
  //sheets outlive their request so they can slide out
  const [sheetHostMounted, setSheetHostMounted] = useState(sheetOnly);
  if (sheetOnly && !sheetHostMounted) setSheetHostMounted(true);
  const [navScrolled, setNavScrolled] = useState(false);
  const [desktopPageWidth, setDesktopPageWidth] = useState(0);
  //initial page width before layout
  const initialDesktopPageWidth = isSplitLayout
    ? windowed || isTabletFull
      ? width - 320
      : Math.min(width - Spacing.xxl2 * 2, DESKTOP_WINDOW_MAX_WIDTH) - 320
    : 0;
  const isWide =
    isSplitLayout &&
    (desktopPageWidth || initialDesktopPageWidth) >= WIDE_SETTINGS_WIDTH;
  const desktopPage =
    activeSubPage === "main" ? DESKTOP_ENTRY_PAGE : activeSubPage;
  const desktopSection = sectionOf(desktopPage);

  const sheetOnlyRef = useRef(sheetOnly);
  useEffect(() => {
    sheetOnlyRef.current = sheetOnly;
  }, [sheetOnly]);
  //skip close reset before any open
  const wasOpenRef = useRef(visible);

  useEffect(() => {
    if (visible) {
      wasOpenRef.current = true;
      Keyboard.dismiss();
      if (isSplitLayout && !isTabletFull) {
        settleLayoutDrawer(largeScreenAnim, true);
      } else {
        settleDrawer(progress, true);
      }
      return;
    }
    if (!wasOpenRef.current) return;
    wasOpenRef.current = false;
    //reset once the close settles
    const reset = () => {
      setActiveSubPage("main");
      //keep standalone provider sheet opened from picker
      if (sheetOnlyRef.current) return;
      setLlamaSheetVisible(false);
      setLlamaBrowseVisible(false);
      setLlamaSearchVisible(false);
      setLlamaDetail(null);
      setInstalledModel(null);
      setSelectedLocalModelId(null);
      setLlamaDownloadVisible(false);
      setOllamaDetailIndex(null);
      setHubDetailUrl(null);
      setOpenAIDetailIndex(null);
      resetServerSheet();
    };
    if (isTabletFull) {
      settleDrawer(progress, false, undefined, undefined, () => {
        reset();
        setNavScrolled(false);
      });
    } else if (isSplitLayout) {
      settleLayoutDrawer(largeScreenAnim, false, () => {
        reset();
        setDesktopMounted(false);
        setNavScrolled(false);
      });
    } else {
      settleDrawer(progress, false, undefined, undefined, reset);
    }
  }, [visible, isSplitLayout, isTabletFull, largeScreenAnim, progress]);

  //back header for subpages
  const renderSubPageHeader = (title: string, right?: ReactNode) => (
    <View style={styles.header}>
      <View style={styles.headerSpacer} />
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.headerSpacer, styles.headerRight]}>{right}</View>
    </View>
  );

  //desktop nav keeps the open section highlighted
  const navItemStyle = (page: SubPage, last = false) =>
    pressStyle(
      [
        styles.navItem,
        last && styles.navItemLast,
        isSplitLayout && styles.sidebarButton,
        isSplitLayout && desktopSection === page && styles.navItemPressed,
      ],
      styles.navItemPressed,
    );

  //windowed nav lists the settings sections
  const renderSidebar = () => {
    const groups = [
      [
        {
          page: "profile",
          icon: profilIcon,
          label: name || t("settings.nav.profile.title"),
        },
        {
          page: "cloud",
          icon: cloudIcon,
          label: t("settings.nav.cloud.title"),
        },
        {
          page: "maestro",
          icon: operaIcon,
          label: t("settings.nav.maestro.title"),
        },
      ],
      [
        {
          page: "general",
          icon: generalIcon,
          label: t("settings.nav.general.title"),
        },
        {
          page: "service",
          icon: samplerNavIcon,
          label: t("settings.nav.service.title"),
        },
        { page: "tools", icon: toolIcon, label: t("settings.nav.tools.title") },
        {
          page: "advanced",
          icon: advancedIcon,
          label: t("settings.nav.advanced.title"),
          show: advancedMode,
        },
      ],
      [
        {
          page: "confidentiality",
          icon: confidentialityIcon,
          label: t("settings.nav.privacy.title"),
        },
        {
          page: "reports",
          icon: reportsIcon,
          label: t("settings.nav.support.title"),
        },
        {
          page: "sociallinks",
          icon: informationIcon,
          label: t("settings.nav.info.title"),
        },
      ],
    ];

    return (
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: Spacing.lg, paddingBottom: 96 }}
      >
        {groups.map((items, index) => (
          <Group key={index} style={styles.sidebarActions}>
            {items
              .filter((item) => item.show !== false)
              .map((item) => (
                <ActionButton
                  key={item.page}
                  icon={item.icon}
                  iconBadge
                  haptic={false}
                  label={item.label}
                  style={[
                    styles.sidebarButton,
                    desktopSection === item.page && styles.navItemPressed,
                  ]}
                  onPress={() => {
                    setActiveSubPage(item.page as SubPage);
                  }}
                />
              ))}
          </Group>
        ))}
      </ScrollView>
    );
  };

  //main navigation page content
  const renderMainPage = () => (
    <View style={styles.menuContainer}>
      {/* desktop keeps the row for its close button */}
      <View style={styles.header}>
        <View style={styles.headerSpacer} />
        {!isSplitLayout && (
          <Text style={styles.title} numberOfLines={1}>
            {t("settings.title")}
          </Text>
        )}
        <View style={styles.headerSpacer} />
      </View>

      {!!notices.update && (
        <NotificationBanner
          icon={download2Icon}
          label={t("settings.notice.update", {
            version: notices.update.version,
          })}
          onPress={() => setActiveSubPage("updates")}
          style={[styles.groupSpacing, styles.mainPageGroup]}
        />
      )}

      {/* profile section */}
      <Group style={[styles.groupSpacing, styles.mainPageGroup]}>
        <Pressable
          style={navItemStyle("profile")}
          onPress={() => setActiveSubPage("profile")}
        >
          <View style={styles.menuIconWrap}>
            <AppIcon
              source={profilIcon}
              style={styles.menuIcon}
              tintColor={Colors.textOnPrimary}
            />
          </View>
          <View style={styles.navTextContainer}>
            <Text style={styles.navTitle}>
              {name || t("settings.nav.profile.title")}
            </Text>
          </View>
        </Pressable>

        <Pressable
          style={navItemStyle("cloud")}
          onPress={() => setActiveSubPage("cloud")}
        >
          <View style={styles.menuIconWrap}>
            <AppIcon
              source={cloudIcon}
              style={styles.menuIcon}
              tintColor={Colors.textOnPrimary}
            />
          </View>
          <View style={styles.navTextContainer}>
            <Text style={styles.navTitle}>{t("settings.nav.cloud.title")}</Text>
          </View>
        </Pressable>

        <Pressable
          style={navItemStyle("maestro", true)}
          onPress={() => setActiveSubPage("maestro")}
        >
          <View style={styles.menuIconWrap}>
            <AppIcon
              source={operaIcon}
              style={styles.menuIcon}
              tintColor={Colors.textOnPrimary}
            />
          </View>
          <View style={styles.navTextContainer}>
            <Text style={styles.navTitle}>
              {t("settings.nav.maestro.title")}
            </Text>
          </View>
        </Pressable>
      </Group>

      <Group style={[styles.groupSpacing, styles.mainPageGroup]}>
        <Pressable
          style={navItemStyle("general")}
          onPress={() => setActiveSubPage("general")}
        >
          <View style={styles.menuIconWrap}>
            <AppIcon
              source={generalIcon}
              style={styles.menuIcon}
              tintColor={Colors.textOnPrimary}
            />
          </View>
          <View style={styles.navTextContainer}>
            <Text style={styles.navTitle}>
              {t("settings.nav.general.title")}
            </Text>
          </View>
        </Pressable>

        <Pressable
          style={navItemStyle("service")}
          onPress={() => setActiveSubPage("service")}
        >
          <View style={styles.menuIconWrap}>
            <AppIcon
              source={samplerNavIcon}
              style={styles.menuIcon}
              tintColor={Colors.textOnPrimary}
            />
          </View>
          <View style={styles.navTextContainer}>
            <Text style={styles.navTitle}>
              {t("settings.nav.service.title")}
            </Text>
          </View>
        </Pressable>

        <Pressable
          style={navItemStyle("tools", !advancedMode)}
          onPress={() => setActiveSubPage("tools")}
        >
          <View style={styles.menuIconWrap}>
            <AppIcon
              source={toolIcon}
              style={styles.menuIcon}
              tintColor={Colors.textOnPrimary}
            />
          </View>
          <View style={styles.navTextContainer}>
            <Text style={styles.navTitle}>{t("settings.nav.tools.title")}</Text>
          </View>
        </Pressable>

        {advancedMode && (
          <Pressable
            style={navItemStyle("advanced", true)}
            onPress={() => setActiveSubPage("advanced")}
          >
            <View style={styles.menuIconWrap}>
              <AppIcon
                source={advancedIcon}
                style={styles.menuIcon}
                tintColor={Colors.textOnPrimary}
              />
            </View>
            <View style={styles.navTextContainer}>
              <Text style={styles.navTitle}>
                {t("settings.nav.advanced.title")}
              </Text>
            </View>
          </Pressable>
        )}
      </Group>

      <Group style={[styles.groupSpacing, styles.mainPageGroup]}>
        <Pressable
          style={navItemStyle("confidentiality")}
          onPress={() => setActiveSubPage("confidentiality")}
        >
          <View style={styles.menuIconWrap}>
            <AppIcon
              source={confidentialityIcon}
              style={styles.menuIcon}
              tintColor={Colors.textOnPrimary}
            />
          </View>
          <View style={styles.navTextContainer}>
            <Text style={styles.navTitle}>
              {t("settings.nav.privacy.title")}
            </Text>
          </View>
        </Pressable>

        <Pressable
          style={navItemStyle("reports")}
          onPress={() => setActiveSubPage("reports")}
        >
          <View style={styles.menuIconWrap}>
            <AppIcon
              source={reportsIcon}
              style={styles.menuIcon}
              tintColor={Colors.textOnPrimary}
            />
          </View>
          <View style={styles.navTextContainer}>
            <Text style={styles.navTitle}>
              {t("settings.nav.support.title")}
            </Text>
          </View>
        </Pressable>

        <Pressable
          style={navItemStyle("sociallinks", true)}
          onPress={() => setActiveSubPage("sociallinks")}
        >
          <View style={styles.menuIconWrap}>
            <AppIcon
              source={informationIcon}
              style={styles.menuIcon}
              tintColor={Colors.textOnPrimary}
            />
          </View>
          <View style={styles.navTextContainer}>
            <Text style={styles.navTitle}>{t("settings.nav.info.title")}</Text>
          </View>
        </Pressable>
      </Group>
    </View>
  );

  // social links subpage content
  const renderSocialLinksSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(t("settings.nav.info.title"))}

      <Group style={styles.groupSpacing}>
        {renderToolsNavRow(
          "updates",
          t("update.checkTitle"),
          `Opera v${appVersion}`,
        )}
      </Group>

      <View style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <Text style={styles.settingLabel}>{t("settings.info.links")}</Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {t("settings.info.linksHelp")}
          </Text>

          <Group>
            <ActionButton
              icon={websiteIcon}
              label={t("settings.info.website")}
              onPress={() =>
                openExternalUrl("https://maestroai.company").catch(() => {})
              }
            />
            <ActionButton
              icon={githubIcon}
              label="Github"
              onPress={() =>
                openExternalUrl(
                  "https://github.com/MaestroAI-Company/opera",
                ).catch(() => {})
              }
            />
          </Group>
        </View>
      </View>

      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Text style={[styles.helpText, { textAlign: "center" }]}>
          Maestroai.Company
        </Text>
      </View>
    </View>
  );

  // version update subpage content
  const renderUpdatesSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(t("update.checkTitle"))}

      {!!notices.update && (
        <View style={styles.contentCard}>
          {updateBanner && updateBanner === loadedUpdateBanner && (
            <ImageCard
              source={{ uri: updateBanner, ...BANNER_SIZE }}
              width="100%"
              style={styles.updateBannerImage}
            />
          )}
          <Text style={styles.updateBannerTitle}>
            {t("settings.notice.update", { version: notices.update.version })}
          </Text>
          {updateMarkdown && (
            <View style={styles.updateBannerNotes}>
              {updateMarkdown}
              <LinearGradient
                colors={[`${Colors.surface}00`, Colors.surface]}
                style={styles.updateBannerFade}
                pointerEvents="none"
              />
            </View>
          )}
          <Group style={styles.updateBannerAction}>
            <ActionButton
              icon={infoIcon}
              label={t("settings.info.changelog")}
              onPress={() => openUpdateNotes(notices.update!)}
            />
          </Group>
          <Group style={styles.highlightGroup}>
            <ActionButton
              icon={download2Icon}
              label={t("update.install")}
              onPress={() =>
                isTauri ? promptUpdate(notices.update!) : notices.openUpdate()
              }
              variant="highlight"
            />
          </Group>
        </View>
      )}

      {isTauri && (
        <View style={styles.contentCard}>
          <View
            style={[styles.settingRowVertical, { marginBottom: Spacing.md }]}
          >
            <View style={styles.toggleGroupRow}>
              <View style={styles.toggleGroupContent}>
                <Text style={styles.settingLabel}>
                  {t("settings.update.beta")}
                </Text>
                <Text style={styles.helpText}>
                  {t("settings.update.betaHelp")}
                </Text>
              </View>
              <Toggle checked={betaChannel} onToggle={setBetaChannelValue} />
            </View>
          </View>
          <View
            style={[styles.settingRowVertical, { marginBottom: Spacing.md }]}
          >
            <View style={styles.toggleGroupRow}>
              <View style={styles.toggleGroupContent}>
                <Text style={styles.settingLabel}>
                  {t("settings.update.checks")}
                </Text>
                <Text style={styles.helpText}>
                  {t("settings.update.checksHelp")}
                </Text>
              </View>
              <Toggle checked={updateChecks} onToggle={setUpdateChecksValue} />
            </View>
          </View>
          <Group>
            <ActionButton
              icon={reconnectIcon}
              label={t("settings.update.checkNow")}
              onPress={checkUpdateNow}
            />
          </Group>
        </View>
      )}

      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable
          onPress={openChangelog}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          <Text style={[styles.helpText, { textAlign: "center" }]}>
            Opera v{appVersion}
          </Text>
        </Pressable>
      </View>
    </View>
  );

  const exportProfileCard = async () => {
    let uri: string | null = null;
    try {
      uri = await captureRef(profileCardRef, { format: "png", quality: 1 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: "image/png",
          UTI: "public.png",
        });
      }
    } catch (e) {
      console.warn("[Profile] card export failed:", e);
    } finally {
      //drop the cached png
      if (uri) releaseCapture(uri);
    }
  };

  // profile subpage
  const renderProfileSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(t("settings.nav.profile.title"))}

      {/* android needs a real view */}
      <View ref={profileCardRef} collapsable={false} style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <ProfileCard
            name={confirmedName}
            //same date as the card on the hub
            createdAt={hubProfile ? hubProfile.createdAt * 1000 : undefined}
            active={visible}
          />
        </View>
      </View>

      <View style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <Group>
            <ActionButton
              icon={edit2Icon}
              label={t("settings.profile.personalize")}
              onPress={() => {
                setNameDraft(name);
                setProfileEditVisible(true);
              }}
            />
            {/* export ends in the mobile share sheet */}
            {(!isDesktop || Platform.OS === "android") && (
              <ActionButton
                icon={exportIcon}
                label={t("settings.profile.exportCard")}
                onPress={exportProfileCard}
              />
            )}
          </Group>
        </View>
      </View>
    </View>
  );

  // general subpage
  const renderGeneralSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(t("settings.nav.general.title"))}

      {/* language, appearance and modes card */}
      <View style={styles.contentCard}>
        <View
          style={[styles.settingRowVertical, isWide && styles.toggleGroupRow]}
        >
          <Text
            style={[
              styles.settingLabel,
              isWide ? styles.toggleGroupContent : { marginBottom: Spacing.md },
            ]}
          >
            {t("settings.general.language")}
          </Text>
          <Group style={isWide && styles.sliderGroup}>
            <Selector
              options={languageOptions}
              selectedValue={language}
              onSelect={setLanguage}
              title={t("settings.general.selectLanguage")}
              fullWidth
            />
          </Group>
        </View>

        <View
          style={[styles.settingRowVertical, isWide && styles.toggleGroupRow]}
        >
          {/* desktop puts the slider at the right of the label */}
          <Text
            style={[
              styles.settingLabel,
              isWide ? styles.toggleGroupContent : { marginBottom: Spacing.md },
            ]}
          >
            {t("settings.general.theme")}
          </Text>
          <Group style={isWide && styles.sliderGroup}>
            <SliderToggle selectedValue={theme} onSelect={setTheme} />
          </Group>
        </View>

        <View style={styles.settingRowVertical}>
          <View style={styles.toggleGroupRow}>
            <View style={styles.toggleGroupContent}>
              <Text style={styles.settingLabel}>
                {t("settings.privacy.remoteImages")}
              </Text>
              <Text style={styles.helpText}>
                {t("settings.privacy.remoteImagesHelp")}
              </Text>
            </View>
            <Toggle checked={showRemoteImages} onToggle={setShowRemoteImages} />
          </View>
        </View>

        <View
          style={[styles.settingRowVertical, !isTauri && { marginBottom: 0 }]}
        >
          <View style={styles.toggleGroupRow}>
            <View style={styles.toggleGroupContent}>
              <Text style={styles.settingLabel}>
                {t("settings.general.advancedMode")}
              </Text>
              <Text style={styles.helpText}>
                {t("settings.general.advancedModeHelp")}
              </Text>
            </View>
            <Toggle checked={advancedMode} onToggle={setAdvancedMode} />
          </View>
        </View>

        {isTauri && (
          <>
            <View style={styles.settingRowVertical}>
              <View style={styles.toggleGroupRow}>
                <View style={styles.toggleGroupContent}>
                  <Text style={styles.settingLabel}>
                    {t("settings.overlay.closeToTray")}
                  </Text>
                  <Text style={styles.helpText}>
                    {t("settings.overlay.closeToTrayHelp")}
                  </Text>
                </View>
                <Toggle
                  checked={closeToTray}
                  onToggle={(v) => setOverlayConfig({ closeToTray: v })}
                />
              </View>
            </View>

            <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
              <View style={styles.toggleGroupRow}>
                <View style={styles.toggleGroupContent}>
                  <Text style={styles.settingLabel}>
                    {t("settings.startup.launch")}
                  </Text>
                  <Text style={styles.helpText}>
                    {t("settings.startup.launchHelp")}
                  </Text>
                </View>
                <Toggle
                  checked={launchAtStartup}
                  onToggle={setLaunchAtStartupValue}
                />
              </View>
            </View>
          </>
        )}
      </View>

      {/* smart flow card */}
      <View style={styles.contentCard}>
        <View
          style={[
            styles.settingRowVertical,
            { marginBottom: 0 },
            isWide && styles.toggleGroupRow,
          ]}
        >
          <View
            style={
              isWide ? styles.toggleGroupContent : { marginBottom: Spacing.md }
            }
          >
            <Text style={styles.settingLabel}>
              {t("settings.quickFlow.label")}
            </Text>
            <Text style={styles.helpText}>{t("settings.quickFlow.help")}</Text>
          </View>
          <Group style={isWide && styles.sliderGroup}>
            <Selector
              options={quickFlowOptions}
              selectedValue={quickFlowId}
              onSelect={handleSelectQuickFlow}
              title={t("settings.quickFlow.select")}
              fullWidth
            />
          </Group>
        </View>
      </View>

      {/* overlay and screen saver links */}
      {Platform.OS !== "ios" &&
        (!isDesktop || isTauri || Platform.OS === "android") && (
          <Group style={styles.groupSpacing}>
            {(!isDesktop || isTauri || Platform.OS === "android") &&
              renderToolsNavRow(
                "assistantoverlay",
                t("settings.nav.overlay.title"),
                t("settings.nav.overlay.subtitle"),
              )}
            {/* standby is android dream service */}
            {Platform.OS === "android" &&
              renderToolsNavRow(
                "screensaver",
                t("settings.nav.screenSaver.title"),
                t("settings.nav.screenSaver.subtitle"),
              )}
          </Group>
        )}
    </View>
  );

  // screen saver subpage
  const renderScreenSaverSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(t("settings.nav.screenSaver.title"))}

      {/* screen saver settings card */}
      {Platform.OS === "android" && !screenSaverActive && (
        <View style={styles.contentCard}>
          <ImageCard
            source={standbyInfoImage}
            width="100%"
            style={{ marginBottom: Spacing.lg2 }}
          />
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Text style={styles.settingLabel}>
              {t("settings.nav.screenSaver.title")}
            </Text>
            <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
              {t("settings.screenSaver.help")}
            </Text>
            <Group>
              <ActionButton
                icon={hyperlinkIcon}
                label={t("settings.screenSaver.open")}
                onPress={openScreenSaverSettings}
              />
            </Group>
          </View>
        </View>
      )}

      {/* anti burn-in and incognito card */}
      {Platform.OS === "android" && (
        <View style={styles.contentCard}>
          {screenSaverActive && (
            <ImageCard
              source={standbyInfoImage}
              width="100%"
              style={{ marginBottom: Spacing.lg2 }}
            />
          )}
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <View style={styles.toggleGroupRow}>
              <View style={styles.toggleGroupContent}>
                <Text style={styles.settingLabel}>
                  {t("settings.screenSaver.antiBurnIn")}
                </Text>
                <Text style={styles.helpText}>
                  {t("settings.screenSaver.antiBurnInHelp")}
                </Text>
              </View>
              <Toggle checked={dreamAntiBurnIn} onToggle={setDreamAntiBurnIn} />
            </View>
            <View style={[styles.toggleGroupRow, { marginTop: Spacing.lg }]}>
              <View style={styles.toggleGroupContent}>
                <Text style={styles.settingLabel}>
                  {t("settings.screenSaver.incognito")}
                </Text>
                <Text style={styles.helpText}>
                  {t("settings.screenSaver.incognitoHelp")}
                </Text>
              </View>
              <Toggle
                checked={dreamIncognitoButton}
                onToggle={setDreamIncognitoButton}
              />
            </View>
            {hasPlatformFeature("android.hardware.microphone") && (
              <View style={[styles.toggleGroupRow, { marginTop: Spacing.lg }]}>
                <View style={styles.toggleGroupContent}>
                  <Text style={styles.settingLabel}>
                    {t("settings.screenSaver.wakeWord")}
                  </Text>
                  <Text style={styles.helpText}>
                    {t("settings.screenSaver.wakeWordHelp")}
                  </Text>
                </View>
                <Toggle checked={dreamWakeWord} onToggle={setDreamWakeWord} />
              </View>
            )}
          </View>
        </View>
      )}
    </View>
  );

  const renderAdvancedSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(t("settings.nav.advanced.title"))}

      {/* audio and technical card */}
      <View style={styles.contentCard}>
        <View style={styles.settingRowVertical}>
          <View style={styles.toggleGroupRow}>
            <View style={styles.toggleGroupContent}>
              <Text style={styles.settingLabel}>
                {t("settings.transcribeLocally.label")}
              </Text>
              <Text style={styles.helpText}>
                {Platform.OS === "web"
                  ? t("settings.transcribeLocally.helpWeb")
                  : t("settings.transcribeLocally.help")}
              </Text>
            </View>
            <Toggle checked={alwaysWhisper} onToggle={setAlwaysWhisper} />
          </View>
        </View>

        <View style={styles.settingRowVertical}>
          <View style={styles.toggleGroupRow}>
            <View style={styles.toggleGroupContent}>
              <Text style={styles.settingLabel}>
                {t("settings.general.technicalDetails")}
              </Text>
              <Text style={styles.helpText}>
                {t("settings.general.technicalDetailsHelp")}
              </Text>
            </View>
            <Toggle
              checked={showTechnicalDetails}
              onToggle={setShowTechnicalDetails}
            />
          </View>
        </View>

        <View style={styles.settingRowVertical}>
          <View style={styles.toggleGroupRow}>
            <View style={styles.toggleGroupContent}>
              <Text style={styles.settingLabel}>
                {t("settings.general.editAiMessages")}
              </Text>
              <Text style={styles.helpText}>
                {t("settings.general.editAiMessagesHelp")}
              </Text>
            </View>
            <Toggle checked={editAiMessages} onToggle={setEditAiMessages} />
          </View>
        </View>

        {(Platform.OS === "android" || isTauri) && (
          <View style={styles.settingRowVertical}>
            <View style={styles.toggleGroupRow}>
              <View style={styles.toggleGroupContent}>
                <Text style={styles.settingLabel}>
                  {t("settings.general.detectionBoxes")}
                </Text>
                <Text style={styles.helpText}>
                  {t("settings.general.detectionBoxesHelp")}
                </Text>
              </View>
              <Toggle
                checked={showDetectionBoxes}
                onToggle={setShowDetectionBoxes}
              />
            </View>
          </View>
        )}

        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <View style={styles.toggleGroupRow}>
            <View style={styles.toggleGroupContent}>
              <Text style={styles.settingLabel}>
                {t("settings.llama.forceLoad")}
              </Text>
              <Text style={[styles.helpText, { marginBottom: 0 }]}>
                {t("settings.llama.forceLoadHelp")}
              </Text>
            </View>
            <Toggle checked={llamaForceLoad} onToggle={setLlamaForceLoad} />
          </View>
        </View>
      </View>

      {/* sharing instance card */}
      <View style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <Text style={styles.settingLabel}>{t("settings.sharing.label")}</Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.xs }]}>
            {t("settings.sharing.help")}
          </Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {t("settings.sharing.instanceHelp")}
          </Text>

          <Group>
            <TextInputField
              icon={server2Icon}
              placeholder="https://privatebin.net/"
              value={shareInstanceUrl}
              onChangeText={setShareInstanceUrl}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
          </Group>
        </View>
      </View>

      {/* opera logs card */}
      <View style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <Text style={styles.settingLabel}>{t("settings.support.logs")}</Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {t("settings.support.logsHelp")}
          </Text>
          <Group>
            <ActionButton
              icon={visionIcon}
              label={t("logs.show")}
              onPress={() => setLogsSheetVisible(true)}
            />
            <ActionButton
              icon={exportIcon}
              label={t("logs.export")}
              onPress={() =>
                loadOperaLogs()
                  .then(({ header, lines }) =>
                    exportLogs(header, lines, logsFileName("opera-logs")),
                  )
                  .catch(() => {})
              }
            />
          </Group>
        </View>
      </View>
    </View>
  );

  // maestro subpage
  const renderMaestroSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(t("settings.nav.maestro.title"))}

      <View
        style={{ paddingVertical: Spacing.xxl2, marginBottom: Spacing.xxl2 }}
      >
        <MaestroCard />
      </View>

      {/* personality card */}
      <View style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
            {t("settings.personality.title")}
          </Text>
          <Text style={styles.personalitySentence}>
            {personalityParts(t("settings.personality.sentence"))
              .map((part) =>
                part === "mood"
                  ? slotWord(t, part, personality.maestroMood)
                  : part === "style"
                    ? slotWord(t, part, personality.maestroStyle)
                    : part === "depth"
                      ? slotWord(t, part, personality.maestroDepth)
                      : part,
              )
              .join("")}
          </Text>
          <Group>
            <ActionButton
              icon={edit2Icon}
              label={t("settings.personality.edit")}
              onPress={() => setPersonalitySheetVisible(true)}
            />
          </Group>
        </View>
      </View>

      {/* butterfly selector card */}
      {voicePackInstalled && (
        <View style={styles.contentCard}>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("settings.maestro.voice")}
            </Text>
            <IconSelector
              options={VOICE_OPTIONS}
              selectedValue={voice}
              onSelect={selectVoice}
            />
            {/* desktop puts the slider at the right of the label */}
            <View
              style={[
                { marginTop: Spacing.xxl },
                isWide && styles.toggleGroupRow,
              ]}
            >
              <Text
                style={[
                  styles.settingLabel,
                  isWide
                    ? styles.toggleGroupContent
                    : { marginBottom: Spacing.md },
                ]}
              >
                {t("settings.tts.speed")}
              </Text>
              <Group style={isWide && styles.sliderGroup}>
                <Slider
                  icon={time2Icon}
                  options={TTS_SPEEDS.map((id) => ({ id, label: `${id}×` }))}
                  selectedValue={ttsSpeed}
                  onSelect={(v) => {
                    setTtsSpeedState(v);
                    Settings.set("ttsSpeed", v);
                  }}
                />
              </Group>
            </View>
          </View>
        </View>
      )}

      {/* voice engine card */}
      <VoiceEngineCard onOpenDownload={() => setVoiceDownloadVisible(true)} />

      {/* navigation to maestro subpages */}
      <Group style={styles.groupSpacing}>
        {renderToolsNavRow(
          "maestropreferences",
          t("settings.nav.maestroPreferences.title"),
          t("settings.nav.maestroPreferences.subtitle"),
        )}
      </Group>
    </View>
  );

  //maestro preferences subpage
  const renderMaestroPreferencesSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(t("settings.nav.maestroPreferences.title"))}

      {/* instructions card */}
      <View style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
            {t("settings.profile.instructions")}
          </Text>
          {instruction.trim() ? (
            <Text style={styles.personalitySentence}>{instruction.trim()}</Text>
          ) : null}
          <Group>
            <ActionButton
              icon={edit2Icon}
              label={t("settings.personality.edit")}
              onPress={() => {
                setInstructionDraft(instruction);
                setInstructionsSheetVisible(true);
              }}
            />
          </Group>
        </View>
      </View>

      {/* voice and appearance preferences card */}
      <View style={styles.contentCard}>
        <View style={styles.settingRowVertical}>
          <View style={styles.toggleGroupRow}>
            <View style={styles.toggleGroupContent}>
              <Text style={styles.settingLabel}>
                {t("settings.general.autoRead")}
              </Text>
              <Text style={styles.helpText}>
                {t("settings.general.autoReadHelp")}
              </Text>
            </View>
            <Toggle checked={autoSpeak} onToggle={setAutoSpeak} />
          </View>
        </View>

        <View style={styles.settingRowVertical}>
          <View style={styles.toggleGroupRow}>
            <View style={styles.toggleGroupContent}>
              <Text style={styles.settingLabel}>
                {t("settings.general.liveTranscription")}
              </Text>
              <Text style={styles.helpText}>
                {t("settings.general.liveTranscriptionHelp")}
              </Text>
            </View>
            <Toggle
              checked={liveTranscription}
              onToggle={setLiveTranscription}
            />
          </View>
        </View>

        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <View style={styles.toggleGroupRow}>
            <View style={styles.toggleGroupContent}>
              <Text style={styles.settingLabel}>
                {t("settings.maestro.applyColor")}
              </Text>
              <Text style={styles.helpText}>
                {t("settings.maestro.applyColorHelp")}
              </Text>
            </View>
            <Toggle
              checked={applyMaestroColor}
              onToggle={setApplyMaestroColor}
            />
          </View>
        </View>
      </View>
    </View>
  );

  // assistant overlay subpage
  const renderAssistantOverlaySubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(t("settings.nav.overlay.title"))}

      {/* default assistant card */}
      {Platform.OS === "android" && assistantRoleAvailable && (
        <View style={styles.contentCard}>
          <View style={{ marginBottom: Spacing.lg2 }}>
            <AssistantOverlayAnimation />
          </View>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Text style={styles.settingLabel}>
              {t("settings.overlay.default")}
            </Text>
            <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
              {t("settings.overlay.defaultHelp")}
            </Text>
            <Group>
              <ActionButton
                icon={hyperlinkIcon}
                label={t("settings.overlay.setDefault")}
                onPress={openAssistantSettings}
              />
            </Group>
          </View>
        </View>
      )}

      {/* app store build has no overlay */}
      {isAppStore && (
        <View style={styles.contentCard}>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Text style={styles.helpText}>
              {t("settings.overlay.appStoreUnavailable")}
            </Text>
          </View>
        </View>
      )}

      {/* desktop shortcut card */}
      {isTauri && !isAppStore && (
        <View style={styles.contentCard}>
          <View style={{ marginBottom: Spacing.lg2 }}>
            <AssistantOverlayAnimation desktop />
          </View>
          <View
            style={[
              styles.settingRowVertical,
              !overlayEnabled && { marginBottom: 0 },
            ]}
          >
            <View style={styles.toggleGroupRow}>
              <View style={styles.toggleGroupContent}>
                <Text style={styles.settingLabel}>
                  {t("settings.overlay.desktopEnabled")}
                </Text>
                <Text style={styles.helpText}>
                  {t("settings.overlay.desktopEnabledHelp")}
                </Text>
              </View>
              <Toggle
                checked={overlayEnabled}
                onToggle={(v) => setOverlayConfig({ overlayEnabled: v })}
              />
            </View>
          </View>

          {overlayEnabled && (
            <View style={styles.settingRowVertical}>
              <View style={styles.toggleGroupRow}>
                <View style={styles.toggleGroupContent}>
                  <Text style={styles.settingLabel}>
                    {t("settings.overlay.screenSelection")}
                  </Text>
                  <Text style={styles.helpText}>
                    {t("settings.overlay.screenSelectionHelp")}
                  </Text>
                </View>
                <Toggle
                  checked={overlayScreenSelection}
                  onToggle={setScreenSelection}
                />
              </View>
            </View>
          )}

          {overlayEnabled && (
            <View
              style={[
                styles.settingRowVertical,
                isWide && styles.toggleGroupRow,
                { marginBottom: 0 },
              ]}
            >
              <Text
                style={[
                  styles.settingLabel,
                  isWide
                    ? styles.toggleGroupContent
                    : { marginBottom: Spacing.md },
                ]}
              >
                {t("settings.overlay.shortcut")}
              </Text>
              <Group style={isWide && styles.sliderGroup}>
                <Selector
                  options={OVERLAY_SHORTCUTS}
                  selectedValue={overlayShortcut}
                  onSelect={(v) => setOverlayConfig({ overlayShortcut: v })}
                  title={t("settings.overlay.selectShortcut")}
                  fullWidth
                />
              </Group>
            </View>
          )}
        </View>
      )}

      {/* mobile overlay options card */}
      {!isTauri && (
        <View style={styles.contentCard}>
          <View
            style={[
              styles.settingRowVertical,
              Platform.OS !== "android" && { marginBottom: 0 },
            ]}
          >
            <View style={styles.toggleGroupRow}>
              <View style={styles.toggleGroupContent}>
                <Text style={styles.settingLabel}>
                  {t("settings.overlay.autoMic")}
                </Text>
                <Text style={styles.helpText}>
                  {t("settings.overlay.autoMicHelp")}
                </Text>
              </View>
              <Toggle checked={autoStartMic} onToggle={setAutoStartMic} />
            </View>
          </View>

          {Platform.OS === "android" && (
            <>
              <View style={styles.settingRowVertical}>
                <View style={styles.toggleGroupRow}>
                  <View style={styles.toggleGroupContent}>
                    <Text style={styles.settingLabel}>
                      {t("settings.overlay.appContext")}
                    </Text>
                    <Text style={styles.helpText}>
                      {t("settings.overlay.appContextHelp")}
                    </Text>
                  </View>
                  <Toggle checked={useAppContext} onToggle={setUseAppContext} />
                </View>
              </View>

              <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
                <View style={styles.toggleGroupRow}>
                  <View style={styles.toggleGroupContent}>
                    <Text style={styles.settingLabel}>
                      {t("settings.overlay.lockScreen")}
                    </Text>
                    <Text style={styles.helpText}>
                      {t("settings.overlay.lockScreenHelp")}
                    </Text>
                  </View>
                  <Toggle
                    checked={lockScreenConsent}
                    onToggle={setLockScreenConsent}
                  />
                </View>
              </View>
            </>
          )}
        </View>
      )}
    </View>
  );

  // cloud subpage
  //sync choices subpage content
  const renderSyncChoicesSubPage = () => {
    const viaHub = syncAccount === HUB_SYNC_ID;
    //providers only travel through the hub
    const syncRows = [
      {
        key: "data",
        label: t("settings.hub.syncData"),
        help: t("settings.hub.syncDataHelp"),
        hubOnly: false,
      },
      {
        key: "settings",
        label: t("settings.hub.syncSettings"),
        help: viaHub
          ? t("settings.hub.syncSettingsHelp")
          : t("settings.hub.syncSettingsHelpCloud"),
        hubOnly: false,
      },
      {
        key: "providers",
        label: t("settings.hub.syncProviders"),
        help: viaHub
          ? t("settings.hub.syncProvidersHelp", { hub: hubName })
          : t("settings.hub.syncHubOnly"),
        hubOnly: true,
      },
    ] as const;

    return (
      <View style={styles.subPageContainer}>
        {renderSubPageHeader(
          t("settings.nav.syncChoices.title"),
          renderHelpButton("syncchoices"),
        )}

        {/* sync choices card */}
        {syncAccount !== "none" && syncPrefs && (
          <View style={styles.contentCard}>
            {syncRows.map((row, index) => {
              const locked = row.hubOnly && !viaHub;
              return renderHubToggle(
                row.label,
                row.help,
                !locked && syncPrefs[row.key],
                (value) => setSyncPref(row.key, value),
                index === syncRows.length - 1,
                locked,
              );
            })}
          </View>
        )}
      </View>
    );
  };

  //data management subpage content
  const renderDataManagementSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(t("settings.data.management"))}

      {/* data management card */}
      <View style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <Text style={styles.settingLabel}>
            {t("settings.data.management")}
          </Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {t("settings.data.managementHelp")}
          </Text>

          <Group>
            <ActionButton
              icon={exportIcon}
              label={t("settings.data.exportAction")}
              onPress={handleExportData}
            />
            <ActionButton
              icon={download2Icon}
              label={t("settings.data.importAction")}
              onPress={handleImportData}
            />
          </Group>

          <Group style={[styles.highlightGroup, { marginTop: Spacing.md }]}>
            <ActionButton
              icon={deleteIcon}
              label={t("settings.data.deleteAllAction")}
              onPress={handleDeleteAllConversations}
              variant="highlight"
            />
          </Group>
        </View>
      </View>
    </View>
  );

  const renderCloudAccountCard = () => {
    const cloudDef = getCloudProviderDefinition(cloudProvider);
    if (!cloudDef || !cloudUserInfo) return null;
    //details only once a backup went up
    const cloudRows =
      hasSyncPin && lastSyncTime
        ? [
            {
              label: cloudBackupMode
                ? t("cloudSync.lastBackup")
                : t("cloudSync.lastSynced"),
              value: new Date(lastSyncTime).toLocaleString(),
            },
            ...(lastSyncSize != null
              ? [
                  {
                    label: t("cloudSync.backupSize"),
                    value: formatBytes(lastSyncSize),
                  },
                ]
              : []),
          ]
        : [];
    return (
      <View style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <View style={styles.cloudAccount}>
            {cloudUserInfo.picture ? (
              <Image
                source={{ uri: cloudUserInfo.picture }}
                style={styles.cloudAvatar}
              />
            ) : (
              <View style={styles.cloudAvatar}>
                <AppIcon
                  source={profilIcon}
                  style={styles.cloudAvatarIcon}
                  tintColor={Colors.textMuted}
                />
              </View>
            )}
            {!!cloudUserInfo.name && (
              <Text style={styles.cloudName} numberOfLines={1}>
                {cloudUserInfo.name}
              </Text>
            )}
            <Text style={styles.cloudEmail} numberOfLines={1}>
              {cloudUserInfo.email}
            </Text>
          </View>

          {cloudRows.length > 0 && (
            <Group style={[styles.infoGroup, styles.groupSpacingTight]}>
              {cloudRows.map((row) => (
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
          )}

          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {!hasSyncPin
              ? t("cloudSync.setupIncomplete")
              : cloudBackupMode
                ? t("cloudSync.backupReady")
                : t("cloudSync.ready")}
          </Text>

          {!hasSyncPin && (
            <Group
              style={[
                styles.highlightGroup,
                styles.groupSpacingTight,
                isSyncing && styles.highlightGroupDisabled,
              ]}
            >
              <ActionButton
                icon={codepinIcon}
                label={
                  hasCloudBackup
                    ? t("cloudSync.enterPin")
                    : t("cloudSync.createPin")
                }
                variant="highlight"
                disabled={isSyncing}
                onPress={
                  hasCloudBackup ? handleUnlockSyncPin : handleCreateSyncPin
                }
              />
            </Group>
          )}

          <Group>
            {hasSyncPin && (
              <ActionButton
                icon={reconnectIcon}
                label={
                  isSyncing
                    ? cloudBackupMode
                      ? t("cloudSync.backingUp")
                      : t("cloudSync.syncing")
                    : cloudBackupMode
                      ? t("cloudSync.backupNow")
                      : t("cloudSync.syncNow")
                }
                disabled={isSyncing}
                style={isSyncing && styles.highlightGroupDisabled}
                onPress={handleSyncNow}
              />
            )}
            <ActionButton
              icon={disconnectIcon}
              label={t("cloudSync.disconnect")}
              onPress={handleDisconnectCloud}
            />
          </Group>
        </View>
      </View>
    );
  };

  const cloudBackupEnabled =
    cloudBackupPicking ||
    (cloudBackupMode && (cloudProvider !== "none" || cloudSetupVisible));

  //account and daily backup subpage
  const renderCloudBackupSubPage = () => {
    const accountCard = renderCloudAccountCard();
    const cloudDef = getCloudProviderDefinition(cloudProvider);

    return (
      <View style={styles.subPageContainer}>
        {renderSubPageHeader(t("settings.cloud.backup"))}

        {/* toggle card, lit while cloud backup is enabled */}
        <View
          style={[
            styles.contentCard,
            cloudBackupEnabled && styles.contentCardLit,
          ]}
        >
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <View style={styles.toggleGroupRow}>
              <View style={styles.toggleGroupContent}>
                <Text
                  style={[
                    styles.settingLabel,
                    cloudBackupEnabled && styles.litText,
                  ]}
                >
                  {t("settings.cloud.backup")}
                </Text>
                <Text
                  style={[
                    styles.helpText,
                    cloudBackupEnabled && styles.litText,
                  ]}
                >
                  {hubProfile
                    ? t("settings.cloud.backupDetailHelp")
                    : t("settings.cloud.backupNeedsProfile")}
                </Text>
              </View>
              <Toggle
                checked={cloudBackupEnabled}
                onToggle={setCloudBackup}
                disabled={!hubProfile}
              />
            </View>
          </View>
        </View>

        {hubProfile &&
          cloudBackupMode &&
          cloudProvider !== "none" &&
          (accountCard ?? (
            <View style={styles.contentCard}>
              <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
                <Text
                  style={[styles.settingLabel, { marginBottom: Spacing.md }]}
                >
                  {cloudDef?.label ?? t("settings.cloud.backupAccount")}
                </Text>
                <Group>
                  <ActionButton
                    icon={disconnectIcon}
                    label={t("cloudSync.disconnect")}
                    onPress={handleDisconnectCloud}
                  />
                </Group>
              </View>
            </View>
          ))}
      </View>
    );
  };

  const renderCloudSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(
        t("settings.nav.cloud.title"),
        renderHelpButton("cloud"),
      )}

      {/* sync account card, red while a sync account is active */}
      <View
        style={[
          styles.contentCard,
          syncAccount !== "none" && styles.activeCard,
        ]}
      >
        <View
          style={[
            styles.settingRowVertical,
            { marginBottom: 0 },
            isWide && styles.toggleGroupRow,
          ]}
        >
          <Text
            style={[
              styles.settingLabel,
              syncAccount !== "none" && styles.activeLabel,
              isWide ? styles.toggleGroupContent : { marginBottom: Spacing.md },
            ]}
          >
            {t("settings.cloud.syncAccount")}
          </Text>
          <Group style={isWide && styles.sliderGroup}>
            <Selector
              options={cloudStorageOptions}
              selectedValue={syncAccount}
              onSelect={handleSetCloudProvider}
              title={t("settings.cloud.selectSyncAccount")}
              fullWidth
            />
          </Group>
        </View>
      </View>

      {!cloudBackupMode && renderCloudAccountCard()}

      {/* daily profile backup while sampler syncs */}
      {syncAccount === HUB_SYNC_ID && (
        <Group style={styles.groupSpacing}>
          <Pressable
            style={
              hubProfile
                ? pressStyle(
                    styles.toggleGroupRowItem,
                    styles.toggleGroupCardPressed,
                  )
                : styles.toggleGroupRowItem
            }
            disabled={!hubProfile}
            onPress={() => setActiveSubPage("cloudbackup")}
          >
            <View style={styles.toggleGroupRow}>
              <View style={styles.toggleGroupContent}>
                <Text style={styles.settingLabel}>
                  {t("settings.cloud.backup")}
                </Text>
                <Text style={styles.helpText}>
                  {hubProfile
                    ? t("settings.cloud.backupHelp")
                    : t("settings.cloud.backupNeedsProfile")}
                </Text>
              </View>
              <View style={styles.toggleDivider} />
              <Toggle
                checked={cloudBackupEnabled}
                onToggle={setCloudBackup}
                disabled={!hubProfile}
              />
            </View>
          </Pressable>
        </Group>
      )}

      {/* navigation to sync choices and data management */}
      <Group style={styles.groupSpacing}>
        {syncAccount !== "none" &&
          syncPrefs &&
          renderToolsNavRow(
            "syncchoices",
            t("settings.nav.syncChoices.title"),
            t("settings.nav.syncChoices.subtitle"),
          )}
        {renderToolsNavRow(
          "datamanagement",
          t("settings.data.management"),
          t("settings.nav.dataManagement.subtitle"),
        )}
      </Group>
    </View>
  );

  //one toggle row of the hub page
  const renderHubToggle = (
    label: string,
    help: string,
    checked: boolean,
    onToggle: (value: boolean) => void,
    last = false,
    disabled = false,
  ) => (
    <View
      key={label}
      style={[styles.settingRowVertical, last && { marginBottom: 0 }]}
    >
      <View style={styles.toggleGroupRow}>
        <View style={styles.toggleGroupContent}>
          <Text style={styles.settingLabel}>{label}</Text>
          <Text style={styles.helpText}>{help}</Text>
        </View>
        <Toggle checked={checked} onToggle={onToggle} disabled={disabled} />
      </View>
    </View>
  );

  // service subpage content
  //the hub row shows once a provider is detected
  const showHubProvider =
    isProviderSupported(HUB_PROVIDER_ID) && getHubServers().length > 0;
  const hubMainServer =
    getHubServers().find((s) => s.url === LLAMA_SERVER_URL) ??
    getHubServers()[0];

  //turning a server on also brings its provider back
  const serverSwitch = (
    provider: string,
    server: OllamaServer,
    patch: (disabled: true | undefined) => void,
  ) => ({
    checked: enabledProviders.includes(provider) && !server.disabled,
    onToggle: (v: boolean) => {
      if (v && !enabledProviders.includes(provider))
        setProviderEnabled(provider, true);
      patch(v ? undefined : true);
    },
  });

  //off wins over the connection state
  const serverCardActive = (provider: string, server: OllamaServer) =>
    enabledProviders.includes(provider) && !server.disabled;
  const serverCardStatus = (provider: string, server: OllamaServer) =>
    serverCardActive(provider, server)
      ? ollamaStatusLabel(server)
      : t("settings.service.off");

  //enable switch of a provider, shown in its own detail
  const renderProviderToggle = (
    ids: string | string[],
    label: string,
    help: string,
    //one server of the provider instead of all of it
    server?: { checked: boolean; onToggle: (v: boolean) => void },
    //sheets pass the card without margin
    card: StyleProp<ViewStyle> = styles.contentCard,
  ) => {
    const list = typeof ids === "string" ? [ids] : ids;
    const on =
      server?.checked ?? list.some((id) => enabledProviders.includes(id));
    return (
      <View style={[card, on && styles.contentCardLit]}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <View style={styles.toggleGroupRow}>
            <View style={styles.toggleGroupContent}>
              <Text style={[styles.settingLabel, on && styles.litText]}>
                {label}
              </Text>
              <Text style={[styles.helpText, on && styles.litText]}>
                {help}
              </Text>
            </View>
            <Toggle
              checked={on}
              onToggle={(v) =>
                server ? server.onToggle(v) : setProviderEnabled(ids, v)
              }
            />
          </View>
        </View>
      </View>
    );
  };

  const renderServiceSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(
        t("settings.nav.service.title"),
        renderHelpButton("providers"),
      )}

      {/* every provider as a tile, the icon tells where it comes from */}
      {(onDeviceProviders.length > 0 ||
        ollamaServers.length > 0 ||
        openaiServers.length > 0 ||
        showHubProvider) && (
        <View style={styles.contentCard}>
          <CardGrid
            cards={[
              ...(onDeviceProviders.length > 0
                ? [
                    {
                      key: "ondevice",
                      icon:
                        Platform.OS === "android" || Platform.OS === "ios"
                          ? phoneIcon
                          : laptopIcon,
                      title: t("settings.service.llama"),
                      active: onDeviceProviders.some((id) =>
                        enabledProviders.includes(id),
                      ),
                      status: t(
                        onDeviceProviders.some((id) =>
                          enabledProviders.includes(id),
                        )
                          ? "settings.service.on"
                          : "settings.service.off",
                      ),
                      onPress: openLlamaSheet,
                    },
                  ]
                : []),
              ...ollamaServers.map((server, index) => ({
                key: `ollama-${index}`,
                icon: ollamaIcon,
                title: ollamaServerLabel(server),
                status: serverCardStatus("ollama", server),
                active: serverCardActive("ollama", server),
                error: serverErrors[server.url.trim()] === true,
                onPress: () => openOllamaServer(index),
              })),
              ...openaiServers.map((server, index) => ({
                key: `cloud-${index}`,
                icon: providerCloudIcon,
                title: openAIServerLabel(index),
                status: serverCardStatus(OPENAI_PROVIDER_ID, server),
                active: serverCardActive(OPENAI_PROVIDER_ID, server),
                error: serverErrors[server.url.trim()] === true,
                onPress: () => openOpenAIServer(index),
              })),
              ...(showHubProvider && hubMainServer
                ? [
                    {
                      key: "hub",
                      //local servers live inside the hub sheet
                      icon: sampler2Icon,
                      title: hubMainServer.provider,
                      active:
                        enabledProviders.includes(HUB_PROVIDER_ID) &&
                        !hubMainServer.disabled,
                      status: t(
                        enabledProviders.includes(HUB_PROVIDER_ID) &&
                          !hubMainServer.disabled
                          ? "settings.service.on"
                          : "settings.service.off",
                      ),
                      onPress: () => openHubServer(hubMainServer),
                    },
                  ]
                : []),
            ]}
          />
        </View>
      )}

      {/* model failover card */}
      <View style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <View style={styles.toggleGroupRow}>
            <View style={styles.toggleGroupContent}>
              <Text style={styles.settingLabel}>
                {t("settings.service.failover")}
              </Text>
              <Text style={styles.helpText}>
                {t("settings.service.failoverHelp")}
              </Text>
            </View>
            <Toggle checked={modelFailover} onToggle={setModelFailover} />
          </View>
        </View>
      </View>

      {/* local whisper transcription for web */}
      {Platform.OS === "web" && (
        <View style={styles.contentCard}>
          <View
            style={[styles.settingRowVertical, { zIndex: 9, marginBottom: 0 }]}
          >
            <View style={isWide && styles.toggleGroupRow}>
              <View style={isWide && styles.toggleGroupContent}>
                <Text style={styles.settingLabel}>
                  {t("settings.whisper.label")}
                </Text>
                <Text
                  style={[
                    styles.helpText,
                    !isWide && { marginBottom: Spacing.md },
                  ]}
                >
                  {t("settings.whisper.help")}
                </Text>
              </View>
              <Group style={isWide && styles.sliderGroup}>
                <Selector
                  options={whisperModelOptions}
                  selectedValue={whisperModel}
                  onSelect={handleSelectWhisperModel}
                  title={t("settings.whisper.select")}
                  fullWidth
                />
              </Group>
            </View>
            {isDownloadingWhisper && (
              <DownloadProgress
                title={t("settings.whisper.downloading", {
                  model: whisperModel,
                })}
                progress={whisperDownloadProgress?.progress || 0}
                sizeStr={whisperDownloadProgress?.sizeStr}
                etaSeconds={whisperDownloadProgress?.etaSeconds}
              />
            )}
          </View>
        </View>
      )}
    </View>
  );

  //hub server drawer content like the ollama one
  const renderHubServerContent = (
    server: ReturnType<typeof getHubServers>[number],
  ) => {
    const url = server.url;
    const hubServers = getHubServers();
    //per server prefs merged under url keys
    const disabledKeys = hubServers.flatMap((s) =>
      (s.disabledModels ?? []).map((m) => hubModelKeyOf(s.url, m)),
    );

    return (
      <>
        {renderProviderToggle(
          HUB_PROVIDER_ID,
          server.provider,
          t("settings.service.hubHelp"),
          serverSwitch(HUB_PROVIDER_ID, server, (disabled) =>
            patchHubServerPrefs(url, { disabled }),
          ),
          styles.sheetCard,
        )}
        {!ollamaModelsLoading && ollamaModels.length === 0 && (
          <ServerReconnectCard
            label={t("settings.ollama.reconnect")}
            onPress={loadHubModels}
          />
        )}

        <ModelToggleList
          key={url}
          models={ollamaModels}
          cacheKey={HUB_PROVIDER_ID}
          loading={ollamaModelsLoading}
          disabled={disabledKeys}
          labelOf={hubModelLabel}
          iconOf={hubModelIcon}
          avatarOf={hubModelAvatarOf}
          onChange={setHubDisabledKeys}
          onShowAll={openServerModelsList}
          onOpenModel={openServerModel}
          enabledOnly
          hideSearch
        />

        {/* llama.cpp options, set in the sampler screen */}
        {url === LLAMA_SERVER_URL && hubStatus?.ctxSize != null && (
          <View style={styles.sheetCard}>
            <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
              <View
                style={[styles.toggleGroupRow, { marginBottom: Spacing.md }]}
              >
                <Text style={styles.settingLabel}>
                  {t("sampler.model.title")}
                </Text>
                <Text
                  style={[
                    styles.helpText,
                    { flexShrink: 1, textAlign: "right", marginTop: 0 },
                  ]}
                >
                  {t("sampler.model.readOnly", { hub: hubName })}
                </Text>
              </View>
              <Group style={styles.infoGroup}>
                {[
                  {
                    label: t("sampler.model.ctx"),
                    value: optionLabel(CTX_SIZE_OPTIONS, hubStatus.ctxSize),
                  },
                  {
                    label: t("sampler.model.keepAlive"),
                    value: optionLabel(
                      KEEP_ALIVE_OPTIONS,
                      hubStatus.keepAlive ?? 0,
                    ),
                  },
                  {
                    label: t("sampler.model.parallel"),
                    value: optionLabel(
                      PARALLEL_OPTIONS,
                      hubStatus.parallel ?? 0,
                    ),
                  },
                ].map((row) => (
                  <ActionButton
                    key={row.label}
                    label={row.label}
                    //same inset as the title above
                    style={{ paddingHorizontal: Spacing.md }}
                    rightElement={
                      <Text style={styles.infoValue} numberOfLines={1}>
                        {row.value}
                      </Text>
                    }
                  />
                ))}
              </Group>
            </View>
          </View>
        )}
      </>
    );
  };

  //on-device provider, models and options
  const renderLlamaContent = () => {
    const localModels = localSheet?.models ?? [];
    const runnableLlamaModels = installedLlamaModels.filter((m) => !m.legacy);
    const legacyLlamaModels = installedLlamaModels.filter((m) => m.legacy);
    const allModelIds = [
      ...localModels.map((m) => m.id),
      ...runnableLlamaModels.map((m) => m.id),
    ];
    const disabledSet = new Set(onDeviceDisabledModels);
    const enabledCount = allModelIds.filter(
      (id) => !disabledSet.has(id),
    ).length;
    const allOn =
      allModelIds.length > 0 && allModelIds.every((id) => !disabledSet.has(id));
    const setAllOn = (enabled: boolean) => {
      const idSet = new Set(allModelIds);
      saveOnDeviceDisabledModels(
        enabled
          ? onDeviceDisabledModels.filter((id) => !idSet.has(id))
          : [...new Set([...onDeviceDisabledModels, ...allModelIds])],
      );
    };

    const cachedLocal = getCachedModels("local");
    const cachedLocalCount =
      cachedLocal.length > 0
        ? cachedLocal.length
        : getCachedModels("llama").filter(isLocalModel).length;
    const localSkeletonCount =
      cachedLocalCount +
        installedLlamaModels.length +
        (downloadingLlama ? 1 : 0) || DEFAULT_SKELETON_COUNT;

    const desktopStatus = (() => {
      if (!isTauri || !llamaDeviceInfo) return null;
      if (llamaDeviceInfo.externalHubRunning && !externalHubPaired) {
        return { text: t("settings.llama.externalHub"), error: true };
      }
      if (llamaDeviceInfo.state === "installing") {
        return { text: t("settings.llama.installing"), error: false };
      }
      if (llamaDeviceInfo.state === "failed") {
        return {
          text: t("hubModels.startFailed", {
            error: llamaDeviceInfo.message ?? "",
          }),
          error: true,
        };
      }
      if (llamaDeviceInfo.state === "running" || llamaDeviceInfo.build) {
        return {
          text: t("settings.llama.ready", {
            backend: llamaDeviceInfo.backend ?? "cpu",
          }),
          error: false,
        };
      }
      return null;
    })();

    return (
      <>
        {renderProviderToggle(
          onDeviceProviders,
          t("settings.service.llama"),
          t(
            llamaSupported
              ? "settings.service.llamaHelp"
              : "settings.service.localHelp",
          ),
          undefined,
          styles.sheetCard,
        )}

        {desktopStatus && (
          <View style={styles.sheetCard}>
            <Text
              style={[
                styles.helpText,
                { marginTop: 0 },
                desktopStatus.error && { color: Colors.error },
              ]}
            >
              {desktopStatus.text}
            </Text>
          </View>
        )}

        <View style={styles.sheetCard}>
          <View style={[styles.toggleGroupRow, styles.modelListHeader]}>
            <Text style={[styles.settingLabel, styles.toggleGroupContent]}>
              {!localSheetLoading && allModelIds.length > 0
                ? t("settings.ollama.modelsCount", {
                    count: `${enabledCount}/${allModelIds.length}`,
                  })
                : t("settings.llama.modelTitle")}
            </Text>
            {!localSheetLoading && allModelIds.length > 0 && (
              <Checkbox checked={allOn} onToggle={setAllOn} />
            )}
          </View>

          {localSheetLoading ? (
            <CardGridSkeleton count={localSkeletonCount} />
          ) : allModelIds.length === 0 &&
            legacyLlamaModels.length === 0 &&
            !downloadingLlama ? (
            <Text style={styles.helpText}>
              {t(
                llamaSupported
                  ? "settings.llama.help"
                  : "settings.local.help",
              )}
            </Text>
          ) : (
            <CardGrid
              cards={[
                ...(downloadingLlama
                  ? [
                      {
                        key: "downloading",
                        title: getLlamaModelLabel(downloadingLlama),
                        avatarUri: modelAvatarUrl(
                          getCatalogEntry(downloadingLlama),
                          downloadingLlama,
                        ),
                        progress: llamaDownloadProgress?.progress ?? 0,
                        status: t("settings.llama.downloadingPercent", {
                          percent: Math.round(
                            (llamaDownloadProgress?.progress ?? 0) * 100,
                          ),
                        }),
                        onPress: openLlamaDownload,
                      },
                    ]
                  : []),
                ...[
                  ...localModels.map((model) => ({
                    id: model.id,
                    label: model.label,
                    avatar: localModelAvatar(model.id),
                    avatarUri: undefined,
                    onPress: () => openLocalModel(model.id),
                  })),
                  ...runnableLlamaModels.map((model) => {
                    const entry = getCatalogEntry(model.id);
                    const hasRepo =
                      model.id.includes("/") || !!entry?.baseModel;
                    return {
                      id: model.id,
                      label: model.label,
                      avatar: undefined,
                      avatarUri: hasRepo
                        ? modelAvatarUrl(entry, model.id)
                        : undefined,
                      onPress: () => openInstalledLlama(model.id),
                    };
                  }),
                ].map((model) => {
                  const on = !disabledSet.has(model.id);
                  return {
                    key: model.id,
                    title: model.label,
                    avatar: model.avatar,
                    avatarUri: model.avatarUri,
                    icon: on ? plugInIcon : plugOutIcon,
                    active: on,
                    status: t(
                      on ? "settings.service.on" : "settings.service.off",
                    ),
                    onPress: model.onPress,
                    onLongPress: () => toggleOnDeviceModel(model.id, !on),
                  };
                }),
                ...legacyLlamaModels.map((model) => ({
                  key: model.id,
                  title: model.label,
                  icon: plugOutIcon,
                  active: false,
                  error: true,
                  status: t("settings.llama.legacyStatus"),
                  onPress: () => promptLegacyLlama(model),
                  onLongPress: () => promptLegacyLlama(model),
                })),
              ]}
            />
          )}

          {/* web has the built-in model only */}
          {llamaSupported && (
            <Group
              style={[
                styles.highlightGroup,
                styles.modelListReconnect,
                !!downloadingLlama && styles.highlightGroupDisabled,
              ]}
            >
              <ActionButton
                icon={add2Icon}
                label={t("settings.llama.addModel")}
                variant="highlight"
                disabled={!!downloadingLlama}
                onPress={() => askHuggingFace(openAddModelSheet)}
              />
            </Group>
          )}
        </View>

        {llamaSupported && (
          <View style={styles.sheetCard}>
            <View
              style={[
                styles.settingRowVertical,
                { marginBottom: 0 },
                isLlamaSheetWide && styles.toggleGroupRow,
              ]}
            >
              <View style={isLlamaSheetWide && styles.toggleGroupContent}>
                <Text style={styles.settingLabel}>
                  {t("settings.llama.contextTitle")}
                </Text>
                <Text
                  style={[
                    styles.helpText,
                    !isLlamaSheetWide && { marginBottom: Spacing.md },
                  ]}
                >
                  {t("settings.llama.contextHelp")}
                </Text>
              </View>
              <Group style={isLlamaSheetWide && sheetSliderStyle}>
                <Slider
                  icon={message2Icon}
                  options={llamaContextLengthOptions}
                  selectedValue={llamaContextLength}
                  onSelect={setLlamaContextLength}
                />
              </Group>
            </View>
          </View>
        )}
      </>
    );
  };

  // confidentiality subpage content
  const renderConfidentialitySubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(t("settings.nav.privacy.title"))}

      {/* privacy policy card */}
      <View style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <Text style={styles.settingLabel}>{t("settings.privacy.data")}</Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.xs }]}>
            {t("settings.privacy.intro")}
          </Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.xs }]}>
            {t("settings.privacy.externalServices")}
          </Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {t("settings.privacy.noTracking")}
          </Text>
          <Group>
            <ActionButton
              icon={hyperlinkIcon}
              label={t("settings.privacy.policy")}
              onPress={() =>
                openExternalUrl("https://maestroai.company/privacy").catch(
                  () => {},
                )
              }
            />
          </Group>
        </View>
      </View>

      {/* permissions card */}
      <View style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <Text style={styles.settingLabel}>{t("permissions.title")}</Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {Platform.OS === "web"
              ? t("settings.privacy.permissionsWeb")
              : t("settings.privacy.permissionsNative")}
          </Text>

          <Group>
            {hasPlatformFeature("android.hardware.microphone") && (
              <ActionButton
                icon={micIcon}
                label={t("permissions.microphone.label")}
                onPress={
                  Platform.OS !== "web"
                    ? () => requestAppPermission("microphone")
                    : undefined
                }
                disabled={Platform.OS === "web"}
                rightElement={
                  Platform.OS !== "web"
                    ? renderPermissionBadge(permissionStatuses.microphone)
                    : undefined
                }
              />
            )}
            {hasPlatformFeature("android.hardware.camera.any") && (
              <ActionButton
                icon={cameraIcon}
                label={t("permissions.camera.label")}
                onPress={
                  Platform.OS !== "web"
                    ? () => requestAppPermission("camera")
                    : undefined
                }
                disabled={Platform.OS === "web"}
                rightElement={
                  Platform.OS !== "web"
                    ? renderPermissionBadge(permissionStatuses.camera)
                    : undefined
                }
              />
            )}
            <ActionButton
              icon={locationIcon}
              label={t("permissions.location.label")}
              onPress={
                Platform.OS !== "web"
                  ? () => requestAppPermission("location")
                  : undefined
              }
              disabled={Platform.OS === "web"}
              rightElement={
                Platform.OS !== "web"
                  ? renderPermissionBadge(permissionStatuses.location)
                  : undefined
              }
            />
            {Platform.OS !== "web" && Platform.OS !== "android" && (
              <ActionButton
                icon={photoIcon}
                label={t("permissions.photos.label")}
                onPress={() => requestAppPermission("photos")}
                rightElement={renderPermissionBadge(permissionStatuses.photos)}
              />
            )}
            {Platform.OS !== "web" && (
              <ActionButton
                icon={personIcon}
                label={t("permissions.contacts.label")}
                onPress={() => requestAppPermission("contacts")}
                rightElement={renderPermissionBadge(
                  permissionStatuses.contacts,
                )}
              />
            )}
            {Platform.OS !== "web" && (
              <ActionButton
                icon={calendarIcon}
                label={t("permissions.calendar.label")}
                onPress={() => requestAppPermission("calendar")}
                rightElement={renderPermissionBadge(
                  permissionStatuses.calendar,
                )}
              />
            )}
          </Group>
        </View>
      </View>
    </View>
  );

  //settings window asks chat window
  const loadOperaLogs = async () => ({
    header: getReportContext("other")[0],
    lines: recentLogs(2000, await collectRawLogs()),
  });

  // reports subpage content
  const renderReportsSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(t("settings.nav.support.title"))}

      {/* bug report card */}
      <View style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <Text style={styles.settingLabel}>
            {t("settings.support.report")}
          </Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {t("settings.support.reportHelp")}
          </Text>
          <Group style={styles.highlightGroup}>
            <ActionButton
              icon={reportIcon}
              label={t("settings.support.reportButton")}
              onPress={() => setBugReportSheetVisible(true)}
              variant="highlight"
            />
          </Group>
        </View>
      </View>

      {/* contact support card */}
      <View style={styles.contentCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <Text style={styles.settingLabel}>{t("settings.support.more")}</Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {t("settings.support.moreHelp")}
          </Text>
          <Group>
            <ActionButton
              icon={supportIcon}
              label={t("settings.support.contact")}
              onPress={() =>
                openExternalUrl("https://maestroai.company/contact").catch(
                  () => {},
                )
              }
            />
          </Group>
        </View>
      </View>
    </View>
  );

  // tools subpage content: assistant and mobile tools stay inline, mcp links out
  //whole row opens the subpage
  const renderToolsNavRow = (page: SubPage, title: string, help: string) => (
    <Pressable
      style={pressStyle(
        styles.toggleGroupRowItem,
        styles.toggleGroupCardPressed,
      )}
      onPress={() => setActiveSubPage(page)}
    >
      <View style={styles.toggleGroupRow}>
        <View style={styles.toggleGroupContent}>
          <Text style={styles.settingLabel}>{title}</Text>
          <Text style={styles.helpText}>{help}</Text>
        </View>
        <AppIcon
          source={arrowIcon}
          style={[styles.menuIcon, { marginRight: Spacing.md }]}
          tintColor={Colors.textMuted}
        />
      </View>
    </Pressable>
  );

  const setToolEnabled = async (tool: ITool, v: boolean) => {
    const name = tool.definition.function.name;
    setPluginStates((prev) => ({ ...prev, [`tool:${name}`]: v }));
    await PluginRegistry.setEnabled("tool", name, v);
    if (v) await tool.requestPermission?.();
  };

  const optionOn = (name: string, id: string, defaultOn: boolean) =>
    pluginStates[`option:${name}.${id}`] ??
    PluginRegistry.isEnabled("option", `${name}.${id}`, defaultOn);

  const setOption = async (name: string, id: string, v: boolean) => {
    setPluginStates((prev) => ({ ...prev, [`option:${name}.${id}`]: v }));
    await PluginRegistry.setEnabled("option", `${name}.${id}`, v);
  };

  const toolRequiredNames = (tool: ITool) =>
    (tool.requires ?? []).map(
      (id) =>
        ToolManager.getAllTools().find((x) => x.definition.function.name === id)
          ?.displayName ?? id,
    );

  const toolOptions = (tool: ITool) => [
    ...(tool.options ?? []).map((o) => ({ ...o })),
    ...(tool.widget
      ? [
          {
            id: WIDGET_OPTION,
            label: "settings.tools.option.widget" as const,
            help: "settings.tools.option.widgetHelp" as const,
            default: true,
          },
        ]
      : []),
  ];

  //nav rows with a trailing toggle, shared by the assistant and mobile tool cards
  const renderToolToggles = (list: ITool[]) =>
    list.map((tool) => {
      const name = tool.definition.function.name;
      const enabled =
        pluginStates[`tool:${name}`] ?? tool.enabledByDefault ?? false;
      const label = (
        <View style={styles.toggleGroupContent}>
          <Text style={styles.settingLabel}>{tool.displayName ?? name}</Text>
          {tool.displayDescription ? (
            <Text style={styles.helpText}>
              {shortDescription(tool.displayDescription)}
            </Text>
          ) : null}
        </View>
      );
      const toggle = (
        <Toggle checked={enabled} onToggle={(v) => setToolEnabled(tool, v)} />
      );
      //no subpage without requirements or options
      if (!toolRequiredNames(tool).length && !toolOptions(tool).length)
        return (
          <View key={name} style={styles.toggleGroupRowItem}>
            <View style={styles.toggleGroupRow}>
              {label}
              {toggle}
            </View>
          </View>
        );
      return (
        <Pressable
          key={name}
          style={pressStyle(
            styles.toggleGroupRowItem,
            styles.toggleGroupCardPressed,
          )}
          onPress={() => {
            setToolDetailName(name);
            setActiveSubPage("tool");
          }}
        >
          <View style={styles.toggleGroupRow}>
            {label}
            <View style={styles.toggleDivider} />
            {toggle}
          </View>
        </Pressable>
      );
    });

  //one tool: info and options
  const renderToolSubPage = () => {
    const tool = ToolManager.getBuiltInTools().find(
      (x) => x.definition.function.name === toolDetailName,
    );
    if (!tool) return renderToolsSubPage();
    const name = tool.definition.function.name;
    const title = tool.displayName ?? name;
    const enabled =
      pluginStates[`tool:${name}`] ?? tool.enabledByDefault ?? false;
    const required = toolRequiredNames(tool);
    const options = toolOptions(tool);
    return (
      <View style={styles.subPageContainer}>
        {renderSubPageHeader(title)}

        {/* toggle card turns the tool on or off */}
        {renderProviderToggle(name, title, tool.displayDescription ?? "", {
          checked: enabled,
          onToggle: (v) => setToolEnabled(tool, v),
        })}

        {required.length > 0 && (
          <View style={styles.contentCard}>
            <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
              <Group style={styles.infoGroup}>
                <ActionButton
                  label={t("settings.tools.info.requires")}
                  rightElement={
                    <Text
                      style={styles.infoValue}
                      numberOfLines={1}
                      ellipsizeMode="middle"
                    >
                      {required.join(", ")}
                    </Text>
                  }
                />
              </Group>
            </View>
          </View>
        )}

        {/* options show while the tool is on */}
        {enabled && options.length > 0 && (
          <View style={styles.contentCard}>
            {options.map((option, index) => (
              <View
                key={option.id}
                style={[
                  styles.settingRowVertical,
                  index === options.length - 1 && { marginBottom: 0 },
                ]}
              >
                <View style={styles.toggleGroupRow}>
                  <View style={styles.toggleGroupContent}>
                    <Text style={styles.settingLabel}>{t(option.label)}</Text>
                    <Text style={styles.helpText}>{t(option.help)}</Text>
                  </View>
                  <Toggle
                    checked={optionOn(name, option.id, option.default)}
                    onToggle={(v) => setOption(name, option.id, v)}
                  />
                </View>
              </View>
            ))}
          </View>
        )}
      </View>
    );
  };

  const renderToolsSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(
        t("settings.nav.tools.title"),
        renderHelpButton("tools"),
      )}

      {/* mcp link on top */}
      <Group style={styles.groupSpacing}>
        {renderToolsNavRow(
          "mcpservers",
          t("settings.tools.mcp.title"),
          t("settings.tools.mcp.help"),
        )}
      </Group>

      {/* built-in tools card */}
      <Group style={styles.groupSpacing}>
        {renderToolToggles(generalTools)}
      </Group>

      {/* mobile actions card, phone only */}
      {(!isDesktop || Platform.OS === "android") && (
        <Group style={styles.groupSpacing}>
          {renderToolToggles(mobileTools)}
        </Group>
      )}
    </View>
  );

  //mcp list page
  const renderMcpServersSubPage = () => (
    <View style={styles.subPageContainer}>
      {renderSubPageHeader(
        t("settings.tools.mcp.title"),
        renderHelpButton("mcp"),
      )}

      {mcpServers.length === 0 && McpService.getHubServers().length === 0 && (
        <Text style={styles.helpText}>{t("settings.tools.mcp.empty")}</Text>
      )}
      {(mcpServers.length > 0 || McpService.getHubServers().length > 0) && (
        <View style={styles.contentCard}>
          <CardGrid
            cards={[
              ...mcpServers.map((server) => ({
                key: server.id,
                title: server.name,
                status: mcpStatusLabel(server.id),
                error: McpService.getStatus(server.id).state === "error",
                active: mcpActive(server.id),
                onPress: () => {
                  setMcpDetailId(server.id);
                },
              })),
              //hosted by the sampler
              ...McpService.getHubServers().map((server) => ({
                key: server.id,
                icon: samplerIcon,
                title: server.name,
                status: mcpStatusLabel(server.id),
                error: McpService.getStatus(server.id).state === "error",
                active: mcpActive(server.id),
                onPress: () => {
                  setMcpDetailId(server.id);
                },
              })),
            ]}
          />
        </View>
      )}
    </View>
  );

  const getSubPageContent = (page: SubPage) => {
    switch (page) {
      case "tool":
        return renderToolSubPage();
      case "profile":
        return renderProfileSubPage();
      case "cloud":
        return renderCloudSubPage();
      case "cloudbackup":
        return renderCloudBackupSubPage();
      case "general":
        return renderGeneralSubPage();
      case "maestro":
        return renderMaestroSubPage();
      case "maestropreferences":
        return renderMaestroPreferencesSubPage();
      case "assistantoverlay":
        return renderAssistantOverlaySubPage();
      case "screensaver":
        return renderScreenSaverSubPage();
      case "service":
        return renderServiceSubPage();
      case "confidentiality":
        return renderConfidentialitySubPage();
      case "syncchoices":
        return renderSyncChoicesSubPage();
      case "datamanagement":
        return renderDataManagementSubPage();
      case "advanced":
        return renderAdvancedSubPage();
      case "reports":
        return renderReportsSubPage();
      case "tools":
        return renderToolsSubPage();
      case "mcpservers":
        return renderMcpServersSubPage();
      case "sociallinks":
        return renderSocialLinksSubPage();
      case "updates":
        return renderUpdatesSubPage();
      case "main":
      default:
        return renderMainPage();
    }
  };

  //add action of the page, lives inside it so it slides with it
  const pageAddAction = (page: SubPage) =>
    page === "service"
      ? openOpenAIAddSheet
      : page === "mcpservers"
        ? openMcpAddSheet
        : null;

  const renderFloatingSearchBar = () => (
    <FloatingSearchBar
      label={t("settings.nav.search.title")}
      onPress={() => {
        setSettingsSearchQuery("");
        setRecentSearchIds(searchRecentsRef.current);
        setSearchSheetVisible(true);
      }}
      bottom={Spacing.xl2 + (isDesktop ? 0 : insets.bottom)}
    />
  );

  const renderScrollPage = (page: SubPage, active: boolean) => {
    const onAdd = pageAddAction(page);
    return (
      <View style={{ flex: 1 }}>
        {/* focused field scrolls just above the keyboard */}
        <KeyboardAwareScrollView
          ref={active ? scrollRef : undefined}
          scrollEnabled={!sliderDragging}
          bounces={false}
          showsHorizontalScrollIndicator={false}
          bottomOffset={Spacing.xl2}
          onScroll={active ? handleScroll : undefined}
          scrollEventThrottle={16}
          //edge to edge so held controls overflow unclipped
          style={[
            { marginHorizontal: -Spacing.lg2 },
            Platform.OS === "web" && ({ overflowX: "clip" } as ViewStyle),
          ]}
          contentContainerStyle={{
            paddingHorizontal: Spacing.lg2,
            paddingTop: isSplitLayout ? Spacing.xxl2 : 60,
            paddingBottom:
              page === "main"
                ? 96 + (isDesktop ? 0 : insets.bottom)
                : 40 + (isTabletFull ? insets.bottom : 0),
            flexGrow: 1,
          }}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[{ flex: 1 }, isSplitLayout && styles.desktopPageContent]}
          >
            {getSubPageContent(page)}
          </View>
        </KeyboardAwareScrollView>
        {/* in the page so the add button sits above it */}
        {!isSplitLayout && (
          <LinearGradient
            colors={[
              Colors.groupedBackgroundClear,
              Colors.groupedBackgroundFade,
              Colors.groupedBackground,
            ]}
            style={styles.gradientBottom}
            pointerEvents="none"
          />
        )}
        {page === "main" && renderFloatingSearchBar()}
        {onAdd && (
          <View
            style={[
              styles.addButtonWrapper,
              { bottom: Spacing.xl2 + (isDesktop ? 0 : insets.bottom) },
            ]}
            pointerEvents="box-none"
          >
            <FloatingButton icon={addIcon} onPress={onAdd} />
          </View>
        )}
      </View>
    );
  };

  const innerContent = (
    <View style={styles.innerContainer}>
      <View style={[styles.backWrapper, { top: 60 }]} pointerEvents="box-none">
        <View style={styles.backColumn} pointerEvents="box-none">
          <DrawerBackButton
            kind={activeSubPage === "main" ? "close" : "back"}
            onPress={handleBack}
            scrolled={isScrolled}
            pulseKey={activeSubPage}
          />
        </View>
      </View>

      <PageStack
        page={activeSubPage}
        visible={visible}
        //push travels the whole panel, padding included
        width={drawerWidth}
        parentOf={subPageParent}
        gestureEnabled={!sheetOpen && !sliderDragging}
        onBack={handleBack}
        renderPage={renderScrollPage}
      />

      <LinearGradient
        colors={[
          Colors.groupedBackground,
          Colors.groupedBackgroundFade,
          Colors.groupedBackgroundClear,
        ]}
        style={styles.gradientTop}
        pointerEvents="none"
      />
    </View>
  );

  const notificationModal = (
    <>
      <NotificationModal {...updateModalProps} />
      <WhatsNewSheet
        release={changelog}
        onClose={() => setChangelog(null)}
        onOpenGithub={changelogFromUpdate ? notices.openUpdate : undefined}
        onInstall={
          changelogFromUpdate && isTauri && notices.update
            ? () => {
                setChangelog(null);
                promptUpdate(notices.update!);
              }
            : undefined
        }
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <NotificationModal
        visible={alertModalVisible}
        title={alertConfig.title}
        icon={alertConfig.icon}
        image={alertConfig.image}
        message={alertConfig.message}
        messageAlign={alertConfig.messageAlign}
        onClose={() => setAlertModalVisible(false)}
        buttons={alertConfig.buttons}
        showInput={alertConfig.showInput}
        inputValue={alertConfig.inputValue}
        onInputChange={alertConfig.onInputChange}
        inputPlaceholder={alertConfig.inputPlaceholder}
        inputSecureTextEntry={alertConfig.inputSecureTextEntry}
        inputKeyboardType={alertConfig.inputKeyboardType}
        loading={alertConfig.loading}
      />
      <NotificationModal
        visible={exportScopeVisible}
        title={t("settings.data.exportAction")}
        message={t("settings.data.exportScope")}
        onClose={() => setExportScopeVisible(false)}
        options={[
          {
            label: t("settings.data.conversations"),
            checked: exportSelection.conversations,
            onToggle: (checked) =>
              setExportSelection((prev) => ({
                ...prev,
                conversations: checked,
              })),
          },
          {
            label: t("settings.title"),
            checked: exportSelection.settings,
            onToggle: (checked) =>
              setExportSelection((prev) => ({ ...prev, settings: checked })),
          },
        ]}
        buttons={[
          {
            text: t("settings.data.export"),
            style: "primary",
            disabled:
              !exportSelection.settings && !exportSelection.conversations,
            onPress: () =>
              runExport(
                exportSelection.settings,
                exportSelection.conversations,
              ),
          },
          {
            text: t("common.cancel"),
            style: "secondary",
            onPress: () => setExportScopeVisible(false),
          },
        ]}
      />
    </>
  );

  //the hub query waits for enough chars
  const isLlamaQuerying = hfModelInput.trim().length >= MIN_SEARCH_LENGTH;

  const isLlamaMobile = !isLargeScreen && !isDesktop;
  const llamaColumns = isLlamaMobile ? 1 : isDesktop ? 3 : 2;
  const llamaGridInnerWidth = Math.max(
    0,
    addModelBodyWidth - Spacing.lg2 * 2 - Spacing.md * 2,
  );
  //leave a peek of the next column on the right edge to hint horizontal scroll
  const llamaCardWidth =
    llamaGridInnerWidth > 0
      ? Math.floor(
          (llamaGridInnerWidth - Spacing.lg2 * llamaColumns - 28) /
            llamaColumns,
        )
      : 280;

  const renderLlamaCard = (repoId: string) => {
    const entry = getCatalogEntry(repoId);
    const uri = modelAvatarUrl(entry, repoId);
    const meta = isLlamaModelDownloaded(repoId)
      ? t("settings.llama.installed")
      : familyPublisher(entry?.family ?? "");
    return (
      <Pressable
        key={repoId}
        onPress={() => openLlamaDetail(repoId)}
        style={styles.llamaCard}
      >
        {({
          pressed,
          hovered,
        }: PressableStateCallbackType & { hovered?: boolean }) => {
          const active = pressed || hovered;
          return (
            <>
              {active && (
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <Image
                    source={{ uri }}
                    blurRadius={100}
                    style={styles.llamaCardBgImage}
                    resizeMode="cover"
                  />
                  <View style={styles.llamaCardBgTint} />
                </View>
              )}
              <View style={styles.llamaCardLogoBox}>
                <Image
                  source={{ uri }}
                  style={styles.llamaCardLogo}
                  resizeMode="cover"
                />
              </View>
              <View style={styles.llamaCardInfo}>
                <Text style={styles.llamaCardName} numberOfLines={2}>
                  {entry?.label ?? repoId.split("/").pop()}
                </Text>
                <Text style={styles.llamaCardMeta} numberOfLines={1}>
                  {meta}
                </Text>
              </View>
            </>
          );
        }}
      </Pressable>
    );
  };

  //pair models into two-row columns for horizontal scrolling
  const renderLlamaCarousel = (repoIds: string[]) => {
    const columnsList: string[][] = [];
    for (let i = 0; i < repoIds.length; i += 2) {
      columnsList.push(repoIds.slice(i, i + 2));
    }
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.llamaCarousel}
        snapToInterval={!isDesktop ? llamaCardWidth + Spacing.lg2 : undefined}
        snapToAlignment="start"
        decelerationRate={!isDesktop ? "fast" : "normal"}
      >
        {columnsList.map((col, colIndex) => (
          <View
            key={col[0] ?? colIndex}
            style={[styles.llamaCarouselColumn, { width: llamaCardWidth }]}
          >
            {col.map(renderLlamaCard)}
          </View>
        ))}
      </ScrollView>
    );
  };

  const renderLlamaSearchResult = (entry: CatalogEntry) => {
    const uri = modelAvatarUrl(entry, entry.repoId);
    return (
      <Pressable
        key={entry.repoId}
        onPress={() => openLlamaDetail(entry.repoId)}
        style={styles.llamaSearchResultRow}
      >
        {({
          pressed,
          hovered,
        }: PressableStateCallbackType & { hovered?: boolean }) => {
          const active = pressed || hovered;
          return (
            <>
              {active && (
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <Image
                    source={{ uri }}
                    blurRadius={100}
                    style={styles.llamaCardBgImage}
                    resizeMode="cover"
                  />
                  <View style={styles.llamaCardBgTint} />
                </View>
              )}
              <View style={styles.llamaSearchResultLogoBox}>
                <Image
                  source={{ uri }}
                  style={styles.llamaSearchResultLogo}
                  resizeMode="cover"
                />
              </View>
              <View style={styles.llamaSearchResultInfo}>
                <Text style={styles.llamaSearchResultName} numberOfLines={1}>
                  {entry.label}
                </Text>
                <Text style={styles.llamaRowMeta} numberOfLines={1}>
                  {isLlamaModelDownloaded(entry.repoId)
                    ? t("settings.llama.installed")
                    : formatBytes(entry.sizeBytes)}
                </Text>
              </View>
              <AppIcon
                source={arrowIcon}
                style={styles.menuIcon}
                tintColor={Colors.textMuted}
              />
            </>
          );
        }}
      </Pressable>
    );
  };

  const renderLlamaDetail = () => {
    if (!shownLlamaDetail) return null;
    const { repoId, entry: resolved, loading, description } = shownLlamaDetail;
    const entry = resolved ?? getCatalogEntry(repoId);
    const installed = isLlamaModelDownloaded(repoId);
    const canDownload = !!resolved && !installed && !downloadingLlama;
    const publisher = familyPublisher(entry?.family ?? "");
    const capabilities = (resolved?.capabilities ?? [])
      .filter((c): c is ModelCapabilityId =>
        LLAMA_CAPABILITY_IDS.includes(c as ModelCapabilityId),
      )
      .map((c) => ({
        id: c,
        label: t(MODEL_CAPABILITY_KEYS[c]),
        icon: MODEL_CAPABILITY_ICONS[c],
      }));
    //both carousels share one card
    const sections = [
      {
        title: t("settings.llama.otherModels"),
        repoIds: similarModels(repoId),
      },
      {
        title: t("settings.llama.sameFamily"),
        repoIds: sameFamilyModels(repoId),
      },
    ].filter((section) => section.repoIds.length > 0);

    const avatarUri = modelAvatarUrl(entry, repoId);

    return (
      <>
        <View style={styles.sheetCard}>
          <ModelHeaderBackdrop uri={avatarUri} />
          <View style={styles.llamaDetailHeader}>
            <ModelHeaderLogo uri={avatarUri} />
            <View style={styles.llamaDetailInfo}>
              <Text style={styles.llamaDetailName}>
                {entry?.label ?? repoId.split("/").pop()}
              </Text>
              {!!publisher && (
                <Text style={styles.llamaDetailMeta}>{publisher}</Text>
              )}
              {loading ? (
                <Skeleton
                  width={72}
                  height={14}
                  borderRadius={Radius.sm}
                  style={{ marginTop: Spacing.xs2 }}
                />
              ) : (
                <Text style={styles.llamaDetailMeta}>
                  {resolved
                    ? formatBytes(resolved.sizeBytes)
                    : t("settings.llama.unavailable")}
                </Text>
              )}
            </View>
          </View>

          <Group
            style={[
              styles.highlightGroup,
              styles.llamaDetailDownload,
              !canDownload && styles.highlightGroupDisabled,
            ]}
          >
            <ActionButton
              icon={download2Icon}
              label={
                installed
                  ? t("settings.llama.installed")
                  : t("settings.llama.downloadAction")
              }
              variant="highlight"
              disabled={!canDownload}
              onPress={() => resolved && confirmDownloadLlama(resolved)}
            />
          </Group>

          {capabilities.length > 0 && (
            <>
              <Text style={[styles.settingLabel, styles.llamaDetailSection]}>
                {t("settings.ollama.capabilities")}
              </Text>
              <View style={styles.llamaCapabilitiesRow}>
                {capabilities.map((capability) => (
                  <View key={capability.id} style={styles.llamaCapability}>
                    <AppIcon
                      source={capability.icon}
                      style={styles.llamaCapabilityIcon}
                      tintColor={Colors.textSecondary}
                    />
                    <Text style={styles.llamaDetailMeta}>
                      {capability.label}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {description !== null && description !== "" && (
            <>
              <Text style={[styles.settingLabel, styles.llamaDetailSection]}>
                {t("settings.llama.description")}
              </Text>
              {description === undefined ? (
                <DescriptionSkeleton />
              ) : (
                <Text style={styles.helpText}>{description}</Text>
              )}
            </>
          )}
        </View>

        {sections.length > 0 && (
          <View style={[styles.sheetCard, styles.llamaFamilies]}>
            {sections.map((section) => (
              <View key={section.title}>
                <Text style={[styles.settingLabel, styles.llamaFamilyTitle]}>
                  {section.title}
                </Text>
                {renderLlamaCarousel(section.repoIds)}
              </View>
            ))}
          </View>
        )}
      </>
    );
  };

  const llamaList = llamaBrowserLoading ? (
    <View style={styles.llamaFamilies}>
      {[0, 1].map((familyIndex) => (
        <View key={familyIndex}>
          <Skeleton
            width={120}
            height={18}
            borderRadius={Radius.sm}
            style={styles.llamaFamilyTitle}
          />
          <View style={styles.llamaCarouselSkeleton}>
            {[0, 1].map((colIndex) => (
              <View
                key={colIndex}
                style={[
                  styles.llamaCarouselColumn,
                  { width: llamaCardWidth },
                ]}
              >
                <Skeleton height={88} borderRadius={Radius.huge} />
                <Skeleton height={88} borderRadius={Radius.huge} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  ) : llamaBrowserFailed ? (
    <Text style={styles.helpText}>{t("settings.llama.loadFailed")}</Text>
  ) : (
    <View style={styles.llamaFamilies}>
      {llamaFamilies.map((family) => (
        <View key={family.id}>
          <Text style={[styles.settingLabel, styles.llamaFamilyTitle]}>
            {llamaFamilyName(family)}
          </Text>
          {renderLlamaCarousel(family.repoIds)}
        </View>
      ))}
    </View>
  );

  //nothing until a query goes out
  const llamaSearchList = llamaSearchLoading ? (
    <View style={[styles.sheetCard, styles.llamaSearchResultsCard]}>
      {Array.from({ length: DEFAULT_SKELETON_COUNT }, (_, i) => (
        <Skeleton key={i} height={72} borderRadius={Radius.huge} />
      ))}
    </View>
  ) : llamaSearchFailed ? (
    <Text style={[styles.helpText, { textAlign: "center" }]}>
      {t("settings.llama.loadFailed")}
    </Text>
  ) : llamaSearchResults.length > 0 ? (
    <>
      <View style={styles.llamaSearchResultsHeader}>
        <Text style={styles.llamaSearchResultsTitle}>
          {t("conversations.search.results")}
        </Text>
      </View>
      <View style={[styles.sheetCard, styles.llamaSearchResultsCard]}>
        {llamaSearchResults.map(renderLlamaSearchResult)}
      </View>
    </>
  ) : (
    isLlamaQuerying && (
      <Text style={[styles.helpText, { textAlign: "center" }]}>
        {t("settings.llama.noResults")}
      </Text>
    )
  );

  const renderLlamaSearchField = () => (
    <Group>
      <TextInputField
        variant="search"
        placeholder={t("settings.llama.addModelPlaceholder")}
        value={hfModelInput}
        onChangeText={setHfModelInput}
        onFocus={() => setLlamaSearchHandoff(false)}
        autoFocus={llamaSearchHandoff}
      />
    </Group>
  );

  //installed model detail adapted to the provider model sheet
  const renderInstalledLlamaDetail = () => {
    if (!shownInstalledModel) return null;
    const modelId = shownInstalledModel.id;
    const entry = getCatalogEntry(modelId);
    const installedInfo = installedLlamaModels.find((m) => m.id === modelId);
    const label =
      entry?.label ?? installedInfo?.label ?? getLlamaModelLabel(modelId);
    const family = entry?.family ?? inferModelFamily(modelId);
    const publisher = familyPublisher(family);
    const sizeLabel =
      entry && entry.sizeBytes > 0
        ? formatBytes(entry.sizeBytes)
        : (installedInfo?.sizeStr ?? "");
    const hasRepo = modelId.includes("/") || !!entry?.baseModel;
    const enabled = !onDeviceDisabledModels.includes(modelId);

    return (
      <>
        <ModelToggleHeaderCard
          title={label}
          meta={[publisher, sizeLabel]}
          enabled={enabled}
          onToggle={(on) => toggleOnDeviceModel(modelId, on)}
          avatarUri={hasRepo ? modelAvatarUrl(entry, modelId) : undefined}
          fallbackIcon={hasRepo ? undefined : bot2Icon}
        >
          {shownInstalledModel.description !== null &&
            shownInstalledModel.description !== "" && (
              <>
                <Text style={[styles.settingLabel, styles.llamaDetailSection]}>
                  {t("settings.llama.description")}
                </Text>
                {shownInstalledModel.description === undefined ? (
                  <DescriptionSkeleton />
                ) : (
                  <Text style={styles.helpText}>
                    {shownInstalledModel.description}
                  </Text>
                )}
              </>
            )}
        </ModelToggleHeaderCard>

        <ModelCapabilityToggles
          key={modelId}
          model={modelId}
          service="llama"
          url=""
          rows={LLAMA_CAPABILITY_IDS}
          onCapabilitiesChange={setOnDeviceCapabilities}
          onOpenCapability={openCapabilitySheet}
        />

        <View style={styles.sheetCard}>
          <PromptTierSelector
            key={modelId}
            model={modelId}
            service="llama"
            url=""
            first
            onPromptTierChange={setLlamaPromptTier}
          />
        </View>

        <View style={styles.sheetCard}>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Group
              style={[
                styles.highlightGroup,
                deletingLlama && styles.highlightGroupDisabled,
              ]}
            >
              <ActionButton
                icon={deleteIcon}
                label={t("settings.llama.deleteModel")}
                variant="highlight"
                disabled={deletingLlama}
                onPress={() =>
                  handleDeleteLlama({
                    id: modelId,
                    label,
                    sizeStr: sizeLabel,
                  })
                }
              />
            </Group>
          </View>
        </View>
      </>
    );
  };

  //built-in model detail adapted to the provider model sheet
  const renderLocalModelDetail = () => {
    if (!shownLocalModel) return null;
    const enabled = !onDeviceDisabledModels.includes(shownLocalModel.id);
    const avatar = localModelAvatar(shownLocalModel.id);
    const facts = (
      [
        ["family", localSheet?.family],
        ["runtime", localSheet?.runtime],
        ["browser", localSheet?.browser],
        ["version", shownLocalModel.version],
        [
          "context",
          shownLocalModel.contextTokens !== undefined
            ? t("settings.local.sheet.tokens", {
                count: shownLocalModel.contextTokens.toLocaleString(),
              })
            : undefined,
        ],
        [
          "thinking",
          shownLocalModel.thinking !== undefined
            ? t(
                shownLocalModel.thinking
                  ? "settings.local.sheet.yes"
                  : "settings.local.sheet.no",
              )
            : undefined,
        ],
      ] as const
    ).filter(([, value]) => !!value);
    const canDownloadLocal =
      !!localSheet?.canDownload &&
      (shownLocalModel.status === "downloadable" ||
        shownLocalModel.status === "downloading");

    return (
      <>
        <ModelToggleHeaderCard
          title={shownLocalModel.label}
          meta={[
            localSheet?.family !== shownLocalModel.label && localSheet?.family,
            localSheet?.runtime,
          ]}
          enabled={enabled}
          onToggle={(on) => toggleOnDeviceModel(shownLocalModel.id, on)}
          avatarSource={avatar}
          showLogo={!!avatar}
        />

        {(facts.length > 0 || canDownloadLocal || !!localDownload) && (
          <View style={styles.sheetCard}>
            {facts.length > 0 && (
              <Group style={styles.infoGroup}>
                {facts.map(([key, value]) => (
                  <ActionButton
                    key={key}
                    label={t(`settings.local.sheet.${key}`)}
                    rightElement={
                      <Text
                        style={styles.localModelFactValue}
                        numberOfLines={1}
                        ellipsizeMode="middle"
                      >
                        {value}
                      </Text>
                    }
                  />
                ))}
              </Group>
            )}

            {canDownloadLocal && (
              <Group
                style={[
                  styles.highlightGroup,
                  facts.length > 0 && styles.llamaDetailDownload,
                  !!localDownload && styles.highlightGroupDisabled,
                ]}
              >
                <ActionButton
                  icon={download2Icon}
                  label={t("settings.local.download")}
                  variant="highlight"
                  disabled={!!localDownload}
                  onPress={() => handleDownloadLocal(shownLocalModel.id)}
                />
              </Group>
            )}

            {!!localDownload && (
              <DownloadProgress
                title={t("settings.local.downloading")}
                progress={localDownload.progress}
                sizeStr={localDownload.sizeStr}
              />
            )}
          </View>
        )}

        {Platform.OS === "android" && (
          <ModelCapabilityToggles
            key={shownLocalModel.id}
            model={shownLocalModel.id}
            service="local"
            url=""
            rows={LOCAL_CAPABILITY_IDS}
            onCapabilitiesChange={setOnDeviceCapabilities}
            onOpenCapability={openCapabilitySheet}
          />
        )}

        <View style={styles.sheetCard}>
          <PromptTierSelector
            key={shownLocalModel.id}
            model={shownLocalModel.id}
            service="local"
            url=""
            first
            onPromptTierChange={setLlamaPromptTier}
          />
        </View>
      </>
    );
  };

  //active on-device download page
  const renderLlamaDownloadDetail = () => {
    const target = downloadingLlama ?? shownDownloadingLlama;
    if (!target) return null;
    const entry = getCatalogEntry(target);
    const publisher = entry ? familyPublisher(entry.family) : "";

    return (
      <>
        {entry && (
          <View style={styles.sheetCard}>
            <ModelHeaderBackdrop uri={modelAvatarUrl(entry, entry.repoId)} />
            <View style={styles.llamaDetailHeader}>
              <ModelHeaderLogo uri={modelAvatarUrl(entry, entry.repoId)} />
              <View style={styles.llamaDetailInfo}>
                <Text style={styles.llamaDetailName}>{entry.label}</Text>
                {!!publisher && (
                  <Text style={styles.llamaDetailMeta}>{publisher}</Text>
                )}
                <Text style={styles.llamaDetailMeta}>
                  {formatBytes(entry.sizeBytes)}
                </Text>
              </View>
            </View>
          </View>
        )}

        <View style={styles.sheetCard}>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("settings.llama.downloadingModel", {
                name: getLlamaModelLabel(target),
              })}
            </Text>

            <Group style={styles.infoGroup}>
              <ProgressBar progress={llamaDownloadProgress?.progress ?? 0} />
              <ActionButton
                label={t("settings.llama.downloaded")}
                rightElement={
                  <Text style={styles.llamaDownloadMeta}>
                    {llamaDownloadProgress?.sizeStr ?? t("download.starting")}
                  </Text>
                }
              />
              <ActionButton
                label={t("settings.llama.speed")}
                rightElement={
                  <Text style={styles.llamaDownloadMeta}>
                    {llamaDownloadProgress?.speedStr ?? t("download.starting")}
                  </Text>
                }
              />
              <ActionButton
                label={t("settings.llama.timeLeft")}
                rightElement={
                  <Text style={styles.llamaDownloadMeta}>
                    {llamaDownloadProgress?.etaSeconds
                      ? `${Math.round(llamaDownloadProgress.etaSeconds)}s`
                      : t("download.starting")}
                  </Text>
                }
              />
            </Group>
          </View>
        </View>

        <View style={styles.sheetCard}>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Group style={styles.highlightGroup}>
              <ActionButton
                icon={cancelIcon}
                label={t("settings.llama.cancelDownload")}
                variant="highlight"
                onPress={handleCancelLlama}
              />
            </Group>
          </View>
        </View>
      </>
    );
  };

  type LlamaModelKind = "installed" | "local" | "download";

  const llamaModelKind: LlamaModelKind | null =
    installedModel !== null
      ? "installed"
      : selectedLocalModelId !== null && !!selectedLocalModel
        ? "local"
        : llamaDownloadVisible && !!downloadingLlama
          ? "download"
          : null;
  const shownLlamaModelKind = useRetainedValue(llamaModelKind);

  type LlamaAddModelPage = "browse" | "search";

  const llamaAddModelPage: LlamaAddModelPage = llamaSearchVisible
    ? "search"
    : "browse";

  const handleLlamaAddModelBack = () => {
    if (llamaAddModelPage === "browse") return false;
    Keyboard.dismiss();
    setLlamaSearchVisible(false);
    setLlamaSearchHandoff(false);
    return true;
  };

  //on-device provider sheet
  const llamaSheet = (
    <DrawerSheet
      visible={llamaSheetVisible}
      onClose={() => {
        setLlamaSheetVisible(false);
        setLlamaBrowseVisible(false);
        setLlamaSearchVisible(false);
        setLlamaDetail(null);
        setInstalledModel(null);
        setSelectedLocalModelId(null);
        setLlamaDownloadVisible(false);
      }}
      title={t("settings.service.llama")}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.addModelSheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.searchSheetDesktop}
    >
      <SheetScrollView
        contentContainerStyle={styles.addModelSheetContent}
        keyboardShouldPersistTaps="handled"
        onLayout={(e) => {
          const width = e.nativeEvent.layout.width;
          setLlamaBodyWidth((prev) => (prev !== width ? width : prev));
        }}
      >
        {renderLlamaContent()}
      </SheetScrollView>
    </DrawerSheet>
  );

  //on device model detail sheet
  const llamaModelSheet = (
    <DrawerSheet
      visible={llamaModelKind !== null}
      onClose={() => {
        setInstalledModel(null);
        setSelectedLocalModelId(null);
        setLlamaDownloadVisible(false);
      }}
      title={
        shownLlamaModelKind === "installed"
          ? (shownInstalledModel?.id ?? t("settings.service.llama"))
          : shownLlamaModelKind === "local"
            ? (shownLocalModel?.label ?? t("settings.service.llama"))
            : shownLlamaModelKind === "download"
              ? (shownDownloadingLlama ?? t("settings.service.llama"))
              : t("settings.service.llama")
      }
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.addModelSheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.serverSheetDesktop}
    >
      <SheetScrollView
        contentContainerStyle={styles.addModelSheetContent}
        keyboardShouldPersistTaps="handled"
      >
        {shownLlamaModelKind === "installed" && renderInstalledLlamaDetail()}
        {shownLlamaModelKind === "local" && renderLocalModelDetail()}
        {shownLlamaModelKind === "download" && renderLlamaDownloadDetail()}
      </SheetScrollView>
    </DrawerSheet>
  );

  const llamaAddModelTitle = (p: LlamaAddModelPage) =>
    p === "search" ? t("settings.nav.search.title") : "Hugging Face";

  //add-model browser sheet over on-device sheet
  const llamaAddModelSheet = (
    <DrawerSheet
      visible={llamaBrowseVisible}
      onClose={() => {
        setLlamaBrowseVisible(false);
        setLlamaSearchVisible(false);
        setLlamaSearchHandoff(false);
        setLlamaDetail(null);
      }}
      onBack={
        llamaAddModelPage !== "browse" ? handleLlamaAddModelBack : undefined
      }
      backPulseKey={llamaAddModelPage}
      title={llamaAddModelTitle(llamaAddModelPage)}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.addModelSheet,
        {
          //stacked pages cannot size the sheet
          height: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.llamaStoreSheetDesktop}
    >
      <SheetBody
        style={styles.llamaSheetBody}
        onLayout={(e) => {
          const width = e.nativeEvent.layout.width;
          setAddModelBodyWidth((prev) => (prev !== width ? width : prev));
        }}
      >
        <PageStack
          page={llamaAddModelPage}
          parentOf={(p) => (p === "search" ? "browse" : null)}
          onBack={handleLlamaAddModelBack}
          titleOf={llamaAddModelTitle}
          renderPage={(page) => (
            <SheetScrollView
              contentContainerStyle={styles.addModelSheetContent}
              keyboardShouldPersistTaps="handled"
            >
              {page === "browse" && (
                <>
                  <View style={styles.sheetCard}>{llamaList}</View>
                  <View style={styles.floatingSearchSpacer} />
                </>
              )}
              {page === "search" && (
                <>
                  <View style={styles.sheetCard}>
                    {renderLlamaSearchField()}
                  </View>
                  {llamaSearchList}
                </>
              )}
            </SheetScrollView>
          )}
        />
        {llamaAddModelPage === "browse" && (
          <FloatingSearchBar
            label={t("settings.llama.addModelPlaceholder")}
            onPress={openLlamaSearch}
            bottom={Spacing.xl2 + (isDesktop ? 0 : insets.bottom)}
          />
        )}
      </SheetBody>
    </DrawerSheet>
  );

  //model detail sheet over the add-model browser
  const llamaDetailSheet = (
    <DrawerSheet
      visible={llamaDetail !== null}
      onClose={() => setLlamaDetail(null)}
      title={shownLlamaDetail?.repoId ?? "Hugging Face"}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      sheetStyle={[
        styles.addModelSheet,
        {
          height: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.llamaStoreSheetDesktop}
    >
      <SheetScrollView
        ref={addModelScrollRef}
        contentContainerStyle={styles.addModelSheetContent}
        keyboardShouldPersistTaps="handled"
      >
        {renderLlamaDetail()}
      </SheetScrollView>
    </DrawerSheet>
  );

  const helpCards: Record<
    HelpTopic,
    {
      title: string;
      animation?: React.ReactNode;
      cards: HelpSection[][];
    }
  > = {
    providers: {
      title: t("settings.nav.service.title"),
      animation: <ProvidersAnimation />,
      cards: [
        [
          { body: t("settings.service.helpIntro") },
          {
            title: t("settings.service.helpTypesTitle"),
            body: t("settings.service.helpTypes"),
          },
        ],
        [
          {
            title: t("help.howToUse"),
            body: t("settings.service.helpSteps"),
          },
        ],
      ],
    },
    cloud: {
      title: t("settings.nav.cloud.title"),
      animation: <CloudAnimation />,
      cards: [
        [{ body: t("settings.cloud.helpIntro") }],
        [
          {
            title: t("settings.cloud.helpSamplerTitle"),
            body: t("settings.cloud.helpSampler"),
          },
          {
            title: t("settings.cloud.helpCloudTitle"),
            body: t("settings.cloud.helpCloud"),
          },
          {
            title: t("settings.cloud.helpPinTitle"),
            body: t("settings.cloud.helpPin"),
          },
        ],
      ],
    },
    syncchoices: {
      title: t("settings.nav.syncChoices.title"),
      cards: [
        [{ body: t("settings.syncChoices.helpIntro") }],
        [
          {
            title: t("settings.hub.syncData"),
            body: t("settings.hub.syncDataHelp"),
          },
          {
            title: t("settings.hub.syncSettings"),
            body: t("settings.hub.syncSettingsHelpCloud"),
          },
          {
            title: t("settings.hub.syncProviders"),
            body: t("settings.syncChoices.helpProviders"),
          },
        ],
      ],
    },
    tools: {
      title: t("settings.nav.tools.title"),
      animation: <ToolsAnimation />,
      cards: [
        [{ body: t("settings.tools.helpIntro") }],
        [
          {
            title: t("settings.tools.helpBuiltinTitle"),
            body: t("settings.tools.helpBuiltin"),
          },
          {
            title: t("settings.tools.mcp.title"),
            body: t("settings.tools.helpMcp"),
          },
        ],
      ],
    },
    mcp: {
      title: t("settings.tools.mcp.title"),
      cards: [
        [{ body: t("settings.tools.helpMcpWhat") }],
        [
          {
            title: t("help.howToUse"),
            body: t("settings.tools.helpMcpSteps"),
          },
        ],
      ],
    },
  };

  const helpSheet = (
    <HelpSheet
      visible={helpVisible}
      onClose={() => setHelpVisible(false)}
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      title={helpCards[helpTopic].title}
      animation={helpCards[helpTopic].animation}
      cards={helpCards[helpTopic].cards}
    />
  );

  const liveOllamaServer =
    ollamaDetailIndex !== null ? ollamaServers[ollamaDetailIndex] : undefined;
  //closing clears the index, the slide out keeps the last server
  const [shownOllama, setShownOllama] = useState<{
    index: number;
    server: OllamaServer;
  } | null>(null);
  if (
    ollamaDetailIndex !== null &&
    liveOllamaServer &&
    (shownOllama?.index !== ollamaDetailIndex ||
      shownOllama.server !== liveOllamaServer)
  ) {
    setShownOllama({ index: ollamaDetailIndex, server: liveOllamaServer });
  }
  const ollamaDetailServer = shownOllama?.server;
  const shownOllamaIndex = shownOllama?.index ?? null;
  const ollamaDetailUrl = ollamaDetailServer?.url.trim() ?? "";
  const ollamaDetailConnected =
    ollamaDetailUrl.length > 0 && serverErrors[ollamaDetailUrl] === false;

  //ollama server detail content
  const ollamaServerContent =
    ollamaDetailServer && shownOllamaIndex !== null ? (
      <>
        {renderProviderToggle(
          "ollama",
          ollamaServerLabel(ollamaDetailServer),
          t("settings.service.ollamaHelp"),
          serverSwitch("ollama", ollamaDetailServer, (disabled) =>
            patchOllamaServer(shownOllamaIndex, { disabled }),
          ),
          styles.sheetCard,
        )}
        {!ollamaDetailConnected && (
          <ServerReconnectCard
            label={
              ollamaModelsLoading
                ? t("settings.ollama.connecting")
                : t("settings.ollama.reconnect")
            }
            disabled={ollamaModelsLoading || ollamaDetailUrl.length === 0}
            onPress={() => reconnectOllamaServer(shownOllamaIndex)}
          />
        )}
        <View style={styles.sheetCard}>
          <View style={styles.settingRowVertical}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("settings.server.link")}
            </Text>
            <Group>
              <TextInputField
                icon={linkIcon}
                placeholder={t("settings.service.serverLink")}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                value={ollamaDetailServer.url}
                onChangeText={(v) =>
                  patchOllamaServer(shownOllamaIndex, { url: v })
                }
                onBlur={() => handleOllamaUrlBlur(shownOllamaIndex)}
                rightIcon={
                  serverErrors[ollamaDetailUrl] ? errorIcon : undefined
                }
                rightIconLabel={t("common.error")}
                onRightIconPress={() =>
                  showAlert(
                    t("settings.ollama.unreachableTitle"),
                    t("settings.ollama.unreachableInfo"),
                    undefined,
                    { icon: errorIcon, messageAlign: "left" },
                  )
                }
              />
            </Group>
            {isLocalUrl(ollamaDetailServer.url) && (
              <Text style={[styles.helpText, { marginTop: Spacing.md }]}>
                {t("settings.server.localNotSynced")}
              </Text>
            )}
          </View>

          <View
            style={[
              styles.settingRowVertical,
              isSheetWide && styles.toggleGroupRow,
            ]}
          >
            <View style={isSheetWide && styles.toggleGroupContent}>
              <Text style={styles.settingLabel}>
                {t("settings.ollama.contextLength")}
              </Text>
              <Text
                style={[
                  styles.helpText,
                  !isSheetWide && { marginBottom: Spacing.md },
                ]}
              >
                {t("settings.ollama.contextHelp")}
              </Text>
            </View>
            <Group style={isSheetWide && sheetSliderStyle}>
              {advancedMode ? (
                <TextInputField
                  icon={message2Icon}
                  placeholder="8192"
                  value={ollamaContextDraft}
                  onChangeText={(v) =>
                    setOllamaServerContext(shownOllamaIndex, v)
                  }
                  keyboardType="numeric"
                />
              ) : (
                <Slider
                  icon={message2Icon}
                  options={ollamaContextLengthOptions}
                  selectedValue={String(
                    serverContextLength(ollamaDetailServer),
                  )}
                  onSelect={(v) => setOllamaServerContext(shownOllamaIndex, v)}
                />
              )}
            </Group>
          </View>

          <View
            style={[
              styles.settingRowVertical,
              { marginBottom: 0 },
              isSheetWide && styles.toggleGroupRow,
            ]}
          >
            <View style={isSheetWide && styles.toggleGroupContent}>
              <Text style={styles.settingLabel}>
                {t("settings.ollama.keepAlive")}
              </Text>
              <Text
                style={[
                  styles.helpText,
                  !isSheetWide && { marginBottom: Spacing.md },
                ]}
              >
                {advancedMode
                  ? t("settings.ollama.keepAliveHelpAdvanced")
                  : t("settings.ollama.keepAliveHelp")}
              </Text>
            </View>
            <Group style={isSheetWide && sheetSliderStyle}>
              {advancedMode ? (
                <TextInputField
                  icon={time2Icon}
                  placeholder="300"
                  value={ollamaKeepAliveDraft}
                  onChangeText={(v) =>
                    setOllamaServerKeepAlive(shownOllamaIndex, v)
                  }
                  keyboardType="numeric"
                />
              ) : (
                <Slider
                  icon={time2Icon}
                  options={ollamaKeepAliveOptions}
                  selectedValue={String(serverKeepAlive(ollamaDetailServer))}
                  onSelect={(v) =>
                    setOllamaServerKeepAlive(shownOllamaIndex, v)
                  }
                />
              )}
            </Group>
          </View>
        </View>

        <ModelToggleList
          key={ollamaDetailUrl}
          models={ollamaModels}
          cacheKey={activeSourceKey("ollama", ollamaDetailUrl)}
          loading={ollamaModelsLoading}
          disabled={ollamaDetailServer.disabledModels}
          onChange={(next) =>
            patchOllamaServer(shownOllamaIndex, { disabledModels: next })
          }
          onShowAll={openServerModelsList}
          onOpenModel={openServerModel}
          enabledOnly
          hideSearch
        />

        <View style={styles.sheetCard}>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Group style={styles.highlightGroup}>
              <ActionButton
                icon={deleteIcon}
                label={t("settings.ollama.remove.action")}
                variant="highlight"
                onPress={() => removeOllamaServer(shownOllamaIndex)}
              />
            </Group>
          </View>
        </View>
      </>
    ) : null;

  const shownHubServer = getHubServers().find((s) => s.url === shownHubUrl);

  const personalitySheet = (
    <PersonalitySheet
      visible={personalitySheetVisible}
      onClose={() => setPersonalitySheetVisible(false)}
      onSaved={setPersonality}
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
    />
  );

  const bugReportSheet = (
    <>
      <BugReportSheet
        visible={bugReportSheetVisible}
        onClose={() => setBugReportSheetVisible(false)}
        autoFocus
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <LogsSheet
        visible={logsSheetVisible}
        onClose={() => setLogsSheetVisible(false)}
        title={t("settings.support.logs")}
        load={loadOperaLogs}
        fileName={logsFileName("opera-logs")}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
    </>
  );

  const renderHubModelContent = (
    server: ReturnType<typeof getHubServers>[number],
    model: string,
  ) => {
    const disabled = server.disabledModels ?? NO_DISABLED_MODELS;
    const key = hubModelKeyOf(server.url, model);
    return (
      <ProviderModelDetail
        model={model}
        serverLabel={server.name}
        service={HUB_PROVIDER_ID}
        url={server.url}
        enabled={!disabled.includes(model)}
        headerCard
        avatarUri={hubModelAvatarOf(key)}
        fallbackIcon={hubModelIcon(key)}
        onToggle={(on) =>
          patchHubServerPrefs(server.url, {
            disabledModels: on
              ? disabled.filter((m) => m !== model)
              : [...disabled, model],
          })
        }
        onCapabilitiesChange={(m, caps) =>
          patchHubServerPrefs(server.url, {
            capabilities: { ...server.capabilities, [m]: caps },
          })
        }
        onOpenCapability={openCapabilitySheet}
        onPromptTierChange={(m, tier) => {
          const { [m]: _removed, ...rest } = server.promptTiers ?? {};
          patchHubServerPrefs(server.url, {
            promptTiers: tier ? { ...rest, [m]: tier } : rest,
          });
        }}
      />
    );
  };

  const liveOpenAIServer =
    openaiDetailIndex !== null ? openaiServers[openaiDetailIndex] : undefined;
  const [shownOpenAI, setShownOpenAI] = useState<{
    index: number;
    server: OllamaServer;
  } | null>(null);
  if (
    openaiDetailIndex !== null &&
    liveOpenAIServer &&
    (shownOpenAI?.index !== openaiDetailIndex ||
      shownOpenAI.server !== liveOpenAIServer)
  ) {
    setShownOpenAI({ index: openaiDetailIndex, server: liveOpenAIServer });
  }
  const openaiDetailServer = shownOpenAI?.server;
  const shownOpenAIIndex = shownOpenAI?.index ?? null;
  const openaiDetailUrl = openaiDetailServer?.url.trim() ?? "";
  const openaiDetailConnected =
    openaiDetailUrl.length > 0 && serverErrors[openaiDetailUrl] === false;
  const openaiDetailLabel =
    shownOpenAIIndex !== null && openaiDetailServer
      ? openaiServers[shownOpenAIIndex]
        ? openAIServerLabel(shownOpenAIIndex)
        : ollamaServerLabel(openaiDetailServer)
      : "";

  //openai server detail content
  const openaiServerContent =
    openaiDetailServer && shownOpenAIIndex !== null ? (
      <>
        {renderProviderToggle(
          OPENAI_PROVIDER_ID,
          openaiDetailLabel,
          t("settings.service.cloudapiHelp"),
          serverSwitch(OPENAI_PROVIDER_ID, openaiDetailServer, (disabled) =>
            patchOpenAIServer(shownOpenAIIndex, { disabled }),
          ),
          styles.sheetCard,
        )}
        {!openaiDetailConnected && (
          <ServerReconnectCard
            label={
              openaiModelsLoading
                ? t("settings.ollama.connecting")
                : t("settings.ollama.reconnect")
            }
            disabled={openaiModelsLoading || openaiDetailUrl.length === 0}
            onPress={() => reconnectOpenAIServer(shownOpenAIIndex)}
          />
        )}
        <View style={styles.sheetCard}>
          <View style={styles.settingRowVertical}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("settings.server.link")}
            </Text>
            <Group>
              <TextInputField
                icon={linkIcon}
                placeholder={t("settings.service.serverLink")}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                value={openaiDetailServer.url}
                onChangeText={(v) =>
                  patchOpenAIServer(shownOpenAIIndex, { url: v })
                }
                onBlur={() => handleOpenAIUrlBlur(shownOpenAIIndex)}
                rightIcon={
                  serverErrors[openaiDetailUrl] ? errorIcon : undefined
                }
                rightIconLabel={t("common.error")}
                onRightIconPress={() =>
                  showAlert(
                    t("settings.ollama.unreachableTitle"),
                    `${t("settings.cloudapi.unreachableInfo")}\n\n${getModelsError(openaiDetailUrl)}`.trim(),
                    undefined,
                    { messageAlign: "left" },
                  )
                }
              />
            </Group>
            {isLocalUrl(openaiDetailServer.url) && (
              <Text style={[styles.helpText, { marginTop: Spacing.md }]}>
                {t("settings.server.localNotSynced")}
              </Text>
            )}
          </View>

          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Text style={styles.settingLabel}>
              {t("settings.cloudapi.apiKey")}
            </Text>
            <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
              {t("settings.cloudapi.apiKeyHelp")}
            </Text>
            <Group>
              <TextInputField
                icon={keyIcon}
                placeholder={t("settings.cloudapi.apiKeyPlaceholder")}
                variant="password"
                value={openaiKeyDraft}
                onChangeText={setOpenAIKeyDraft}
                onBlur={() => handleOpenAIKeyBlur(shownOpenAIIndex)}
              />
            </Group>
          </View>
        </View>

        <ModelToggleList
          key={openaiDetailUrl}
          models={openaiModels}
          cacheKey={activeSourceKey(OPENAI_PROVIDER_ID, openaiDetailUrl)}
          loading={openaiModelsLoading}
          disabled={openaiDetailServer.disabledModels}
          onChange={(next) =>
            patchOpenAIServer(shownOpenAIIndex, { disabledModels: next })
          }
          onShowAll={openServerModelsList}
          onOpenModel={openServerModel}
          enabledOnly
          hideSearch
        />

        <View style={styles.sheetCard}>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Group style={styles.highlightGroup}>
              <ActionButton
                icon={deleteIcon}
                label={t("settings.ollama.remove.action")}
                variant="highlight"
                onPress={() => removeOpenAIServer(shownOpenAIIndex)}
              />
            </Group>
          </View>
        </View>
      </>
    ) : null;

  const renderServerModelDetail = (kind: ServerSheetKind, model: string) => {
    if (kind === "hub") {
      const target = splitHubModelKey(model);
      const server = getHubServers().find((s) => s.url === target.url);
      return server ? renderHubModelContent(server, target.model) : null;
    }
    const isOllama = kind === "ollama";
    const server = isOllama ? ollamaDetailServer : openaiDetailServer;
    const index = isOllama ? shownOllamaIndex : shownOpenAIIndex;
    if (!server || index === null) return null;
    const disabled = server.disabledModels ?? NO_DISABLED_MODELS;
    const patchServer = isOllama ? patchOllamaServer : patchOpenAIServer;
    return (
      <ProviderModelDetail
        model={model}
        serverLabel={isOllama ? ollamaServerLabel(server) : openaiDetailLabel}
        service={isOllama ? "ollama" : OPENAI_PROVIDER_ID}
        url={isOllama ? ollamaDetailUrl : openaiDetailUrl}
        enabled={!disabled.includes(model)}
        onToggle={(on) =>
          patchServer(index, {
            disabledModels: on
              ? disabled.filter((m) => m !== model)
              : [...disabled, model],
          })
        }
        onCapabilitiesChange={(m, caps) =>
          patchServer(index, {
            capabilities: {
              ...server.capabilities,
              [m]: caps,
            },
          })
        }
        onOpenCapability={openCapabilitySheet}
        onPromptTierChange={(m, tier) => {
          const { [m]: _removed, ...rest } = server.promptTiers ?? {};
          patchServer(index, {
            promptTiers: tier ? { ...rest, [m]: tier } : rest,
          });
        }}
      />
    );
  };

  type ServerModelsConfig = {
    key: string;
    cacheKey: string;
    models: string[];
    loading: boolean;
    disabled?: string[];
    labelOf?: (model: string) => string;
    iconOf?: (model: string) => IconSource | undefined;
    avatarOf?: (model: string) => string | undefined;
    onChange: (next: string[]) => void;
  };

  const serverListConfigFor = (
    kind: ServerSheetKind,
  ): ServerModelsConfig | null => {
    if (kind === "ollama" && ollamaDetailServer && shownOllamaIndex !== null) {
      return {
        key: `ollama:${ollamaDetailUrl}`,
        cacheKey: activeSourceKey("ollama", ollamaDetailUrl),
        models: ollamaModels,
        loading: ollamaModelsLoading,
        disabled: ollamaDetailServer.disabledModels,
        onChange: (next: string[]) =>
          patchOllamaServer(shownOllamaIndex, { disabledModels: next }),
      };
    }
    if (kind === "openai" && openaiDetailServer && shownOpenAIIndex !== null) {
      return {
        key: `openai:${openaiDetailUrl}`,
        cacheKey: activeSourceKey(OPENAI_PROVIDER_ID, openaiDetailUrl),
        models: openaiModels,
        loading: openaiModelsLoading,
        disabled: openaiDetailServer.disabledModels,
        onChange: (next: string[]) =>
          patchOpenAIServer(shownOpenAIIndex, { disabledModels: next }),
      };
    }
    if (kind === "hub" && shownHubServer) {
      const disabledKeys = getHubServers().flatMap((s) =>
        (s.disabledModels ?? []).map((m) => hubModelKeyOf(s.url, m)),
      );
      return {
        key: `hub:${shownHubServer.url}`,
        cacheKey: HUB_PROVIDER_ID,
        models: ollamaModels,
        loading: ollamaModelsLoading,
        disabled: disabledKeys,
        labelOf: hubModelLabel,
        iconOf: hubModelIcon,
        avatarOf: hubModelAvatarOf,
        onChange: setHubDisabledKeys,
      };
    }
    return null;
  };

  //provider server sheet with model pages
  const renderServerSheet = (
    kind: ServerSheetKind,
    visible: boolean,
    onClose: () => void,
    mainContent: ReactNode,
    onMainLayout?: (e: LayoutChangeEvent) => void,
    sheetTitle?: ReactNode,
  ) => {
    const listConfig = visible ? serverListConfigFor(kind) : null;
    const titleOf = (p: "main" | "list" | "search") =>
      p === "main"
        ? sheetTitle
        : p === "search"
          ? t("settings.nav.search.title")
          : t("settings.ollama.models");
    return (
      <DrawerSheet
        visible={visible}
        onClose={onClose}
        onBack={serverPage !== "main" ? handleServerPageBack : undefined}
        backPulseKey={serverPage}
        title={titleOf(serverPage)}
        mode="overlay"
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
        handleContainerStyle={styles.sheetHandleContainer}
        avoidKeyboard
        sheetStyle={[
          styles.addModelSheet,
          {
            //stacked pages cannot size the sheet
            height: sheetMaxHeight,
          },
        ]}
        //desktop card height follows the page
        desktopStyle={styles.serverSheetDesktop}
      >
        <SheetBody
          style={[
            styles.llamaSheetBody,
            isDesktop && {
              flexGrow: 0,
              flexShrink: 1,
              flexBasis: "auto",
              height: serverPageHeight,
            },
          ]}
        >
          <PageStack
            page={serverPage}
            parentOf={(p) =>
              p === "search" ? "list" : p === "list" ? "main" : null
            }
            gestureEnabled={serverModel === null}
            onBack={handleServerPageBack}
            titleOf={titleOf}
            renderPage={(page, active) => (
              <SheetKeyboardAwareScrollView
                bottomOffset={Spacing.xl2}
                contentContainerStyle={styles.addModelSheetContent}
                keyboardShouldPersistTaps="handled"
                onLayout={page === "main" ? onMainLayout : undefined}
                onContentSizeChange={
                  //keep list height when opening search
                  visible && active && isDesktop && page !== "search"
                    ? (_, height) => setServerPageHeight(height)
                    : undefined
                }
              >
                {page === "main" && mainContent}
                {page === "list" && listConfig && (
                  <>
                    <ModelToggleList
                      key={listConfig.key}
                      models={listConfig.models}
                      cacheKey={listConfig.cacheKey}
                      loading={listConfig.loading}
                      disabled={listConfig.disabled}
                      labelOf={listConfig.labelOf}
                      iconOf={listConfig.iconOf}
                      avatarOf={listConfig.avatarOf}
                      onChange={listConfig.onChange}
                      onOpenModel={openServerModel}
                      showAll
                      hideSearch
                    />
                    {listConfig.models.length > MODEL_SEARCH_MIN && (
                      <View style={styles.floatingSearchSpacer} />
                    )}
                  </>
                )}
                {page === "search" && (
                  <>
                    <View style={styles.sheetCard}>
                      <Group>
                        <TextInputField
                          variant="search"
                          placeholder={t("settings.ollama.searchModels")}
                          value={serverModelsSearchQuery}
                          onChangeText={setServerModelsSearchQuery}
                          autoFocus={serverModelsSearchHandoff}
                          onFocus={() => setServerModelsSearchHandoff(false)}
                        />
                      </Group>
                    </View>
                    {listConfig &&
                      serverModelsSearchQuery.trim().length > 0 && (
                        <ModelToggleList
                          key={listConfig.key}
                          models={listConfig.models}
                          cacheKey={listConfig.cacheKey}
                          loading={listConfig.loading}
                          disabled={listConfig.disabled}
                          labelOf={listConfig.labelOf}
                          iconOf={listConfig.iconOf}
                          avatarOf={listConfig.avatarOf}
                          onChange={listConfig.onChange}
                          onOpenModel={openServerModel}
                          showAll
                          hideSearch
                          searchQuery={serverModelsSearchQuery}
                        />
                      )}
                  </>
                )}
              </SheetKeyboardAwareScrollView>
            )}
          />
          {/* stays pinned above page transitions */}
          {serverPage === "list" &&
            listConfig &&
            listConfig.models.length > MODEL_SEARCH_MIN && (
              <FloatingSearchBar
                label={t("settings.ollama.searchModels")}
                onPress={openServerListSearch}
                bottom={Spacing.xl2 + (isDesktop ? 0 : insets.bottom)}
              />
            )}
        </SheetBody>
      </DrawerSheet>
    );
  };

  const ollamaServerSheet = renderServerSheet(
    "ollama",
    ollamaDetailIndex !== null && !!liveOllamaServer,
    () => {
      setOllamaDetailIndex(null);
      resetServerSheet();
    },
    ollamaServerContent,
    (e) => setSheetWidth(e.nativeEvent.layout.width),
    ollamaDetailServer && shownOllamaIndex !== null ? (
      <ServerSheetHeader
        title={ollamaServerLabel(ollamaDetailServer)}
        visible={ollamaDetailIndex !== null && !!liveOllamaServer}
        serverKey={shownOllamaIndex}
        onSave={(name) => patchOllamaServer(shownOllamaIndex, { name })}
      />
    ) : undefined,
  );

  const hubServerSheet = renderServerSheet(
    "hub",
    hubDetailUrl !== null && !!shownHubServer,
    () => {
      setHubDetailUrl(null);
      resetServerSheet();
    },
    shownHubServer ? renderHubServerContent(shownHubServer) : null,
    undefined,
    shownHubServer?.provider,
  );

  const openaiServerSheet = renderServerSheet(
    "openai",
    openaiDetailIndex !== null && !!liveOpenAIServer,
    () => {
      setOpenAIDetailIndex(null);
      resetServerSheet();
    },
    openaiServerContent,
    undefined,
    openaiDetailServer && shownOpenAIIndex !== null ? (
      <ServerSheetHeader
        title={openaiDetailLabel}
        visible={openaiDetailIndex !== null && !!liveOpenAIServer}
        serverKey={shownOpenAIIndex}
        onSave={(name) => patchOpenAIServer(shownOpenAIIndex, { name })}
      />
    ) : undefined,
  );

  //model detail sheet over server sheets
  const activeServerKind: ServerSheetKind | null =
    ollamaDetailIndex !== null && liveOllamaServer
      ? "ollama"
      : openaiDetailIndex !== null && liveOpenAIServer
        ? "openai"
        : hubDetailUrl !== null && shownHubServer
          ? "hub"
          : null;

  const serverModelSheet = (
    <DrawerSheet
      visible={serverModel !== null && activeServerKind !== null}
      onClose={() => setServerModel(null)}
      title={
        shownServerModel
          ? shownServerModelKind === "hub"
            ? hubModelLabel(shownServerModel)
            : shownServerModel
          : undefined
      }
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.addModelSheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.searchSheetDesktop}
    >
      <SheetKeyboardAwareScrollView
        bottomOffset={Spacing.xl2}
        contentContainerStyle={styles.addModelSheetContent}
        keyboardShouldPersistTaps="handled"
      >
        {shownServerModelKind &&
          shownServerModel &&
          renderServerModelDetail(shownServerModelKind, shownServerModel)}
      </SheetKeyboardAwareScrollView>
    </DrawerSheet>
  );

  const openaiAddServerSheet = (
    <DrawerSheet
      visible={openaiAddVisible}
      onClose={() => setOpenAIAddVisible(false)}
      title={t("settings.service.newProvider")}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.addModelSheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.addModelSheetDesktop}
    >
      <SheetScrollView
        contentContainerStyle={styles.addModelSheetContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.sheetCard}>
          <View style={styles.settingRowVertical}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("settings.server.name")}
            </Text>
            <Group>
              <TextInputField
                icon={edit2Icon}
                placeholder={t("settings.server.namePlaceholder")}
                value={serverDraft.name}
                onChangeText={(v) =>
                  setServerDraft((prev) => ({ ...prev, name: v }))
                }
              />
            </Group>
          </View>

          <View style={styles.settingRowVertical}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("settings.server.link")}
            </Text>
            <Group>
              <TextInputField
                icon={linkIcon}
                placeholder={t("settings.service.serverLink")}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                value={serverDraft.url}
                onChangeText={(v) =>
                  setServerDraft((prev) => ({ ...prev, url: v }))
                }
              />
            </Group>
          </View>

          <View style={styles.settingRowVertical}>
            <View style={styles.apiKeyHeader}>
              <Text style={styles.settingLabel}>
                {t("settings.cloudapi.apiKey")}
              </Text>
              <Checkbox
                checked={openaiKeyOpen}
                onToggle={(v) => {
                  setOpenAIKeyOpen(v);
                  if (!v) setOpenAIKeyDraft("");
                }}
              />
            </View>
            {openaiKeyOpen ? (
              <>
                <Text
                  style={[
                    styles.helpText,
                    { marginTop: Spacing.sm, marginBottom: Spacing.md },
                  ]}
                >
                  {t("settings.cloudapi.apiKeyHelp")}
                </Text>
                <Group>
                  <TextInputField
                    icon={keyIcon}
                    placeholder={t("settings.cloudapi.apiKeyPlaceholder")}
                    variant="password"
                    value={openaiKeyDraft}
                    onChangeText={setOpenAIKeyDraft}
                  />
                </Group>
              </>
            ) : null}
          </View>

          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Group
              style={[
                styles.highlightGroup,
                (serverDraftBusy || !serverDraft.url.trim()) &&
                  styles.highlightGroupDisabled,
              ]}
            >
              <ActionButton
                icon={add2Icon}
                label={
                  serverDraftBusy
                    ? t("settings.server.checking")
                    : t("settings.service.addProvider")
                }
                variant="highlight"
                disabled={serverDraftBusy || !serverDraft.url.trim()}
                onPress={submitServerDraft}
              />
            </Group>
          </View>
        </View>
      </SheetScrollView>
    </DrawerSheet>
  );

  const mcpAddServerSheet = (
    <DrawerSheet
      visible={mcpAddVisible}
      onClose={() => setMcpAddVisible(false)}
      title={t("sampler.home.mcp")}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.addModelSheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.addModelSheetDesktop}
    >
      {/* too tall to ride the keyboard */}
      <SheetKeyboardAwareScrollView
        bottomOffset={Spacing.xl2}
        contentContainerStyle={styles.addModelSheetContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.sheetCard}>
          <View style={styles.settingRowVertical}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("settings.server.name")}
            </Text>
            <Group>
              <TextInputField
                icon={edit2Icon}
                placeholder={t("settings.server.namePlaceholder")}
                value={serverDraft.name}
                onChangeText={(v) =>
                  setServerDraft((prev) => ({ ...prev, name: v }))
                }
              />
            </Group>
          </View>

          <View style={styles.settingRowVertical}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("settings.server.link")}
            </Text>
            <Group>
              <TextInputField
                icon={linkIcon}
                placeholder={t("settings.service.serverLink")}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                value={serverDraft.url}
                onChangeText={(v) =>
                  setServerDraft((prev) => ({ ...prev, url: v }))
                }
              />
            </Group>
          </View>

          <View style={styles.settingRowVertical}>
            <View style={styles.apiKeyHeader}>
              <Text style={styles.settingLabel}>
                {t("settings.mcp.headerLabel")}
              </Text>
              <Checkbox
                checked={mcpHeaderOpen}
                onToggle={(v) => {
                  setMcpHeaderOpen(v);
                  if (!v)
                    setServerDraft((prev) => ({
                      ...prev,
                      headerName: "",
                      headerValue: "",
                    }));
                }}
              />
            </View>
            {mcpHeaderOpen ? (
              <>
                <Text
                  style={[
                    styles.helpText,
                    { marginTop: Spacing.sm, marginBottom: Spacing.md },
                  ]}
                >
                  {t("settings.mcp.headerHelp")}
                </Text>
                <Group>
                  <TextInputField
                    icon={edit2Icon}
                    placeholder={t("settings.mcp.headerName")}
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={serverDraft.headerName}
                    onChangeText={(v) =>
                      setServerDraft((prev) => ({ ...prev, headerName: v }))
                    }
                  />
                  <TextInputField
                    icon={edit2Icon}
                    placeholder={t("settings.mcp.headerValue")}
                    variant="password"
                    value={serverDraft.headerValue}
                    onChangeText={(v) =>
                      setServerDraft((prev) => ({ ...prev, headerValue: v }))
                    }
                  />
                </Group>
              </>
            ) : null}
          </View>

          <View style={styles.settingRowVertical}>
            <View style={styles.apiKeyHeader}>
              <Text style={styles.settingLabel}>
                {t("settings.mcp.clientIdLabel")}
              </Text>
              <Checkbox
                checked={mcpClientIdOpen}
                onToggle={(v) => {
                  setMcpClientIdOpen(v);
                  if (!v) setServerDraft((prev) => ({ ...prev, clientId: "" }));
                }}
              />
            </View>
            {mcpClientIdOpen ? (
              <>
                <Text
                  style={[
                    styles.helpText,
                    { marginTop: Spacing.sm, marginBottom: Spacing.md },
                  ]}
                >
                  {t("settings.mcp.clientIdHelp")}
                </Text>
                <Group>
                  <TextInputField
                    icon={edit2Icon}
                    placeholder={t("settings.mcp.clientId")}
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={serverDraft.clientId}
                    onChangeText={(v) =>
                      setServerDraft((prev) => ({ ...prev, clientId: v }))
                    }
                  />
                </Group>
              </>
            ) : null}
          </View>

          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Group
              style={[
                styles.highlightGroup,
                (serverDraftBusy || !serverDraft.url.trim()) &&
                  styles.highlightGroupDisabled,
              ]}
            >
              <ActionButton
                icon={add2Icon}
                label={
                  serverDraftBusy
                    ? t("settings.server.checking")
                    : t("settings.server.add")
                }
                variant="highlight"
                disabled={serverDraftBusy || !serverDraft.url.trim()}
                onPress={submitMcpDraft}
              />
            </Group>
          </View>
        </View>
      </SheetKeyboardAwareScrollView>
    </DrawerSheet>
  );

  const liveMcpServer =
    mcpDetailId !== null
      ? (McpService.getHubServers().find((s) => s.id === mcpDetailId) ??
        mcpServers.find((s) => s.id === mcpDetailId))
      : undefined;
  const liveMcpHosted =
    mcpDetailId !== null
      ? McpService.getHubServers().some((s) => s.id === mcpDetailId)
      : false;
  //keep last server during close animation
  const [shownMcp, setShownMcp] = useState<{
    server: McpServerConfig;
    hosted: boolean;
  } | null>(null);
  if (
    mcpDetailId !== null &&
    liveMcpServer &&
    (shownMcp?.server !== liveMcpServer || shownMcp.hosted !== liveMcpHosted)
  ) {
    setShownMcp({ server: liveMcpServer, hosted: liveMcpHosted });
  }

  const mcpDetailSheet = (
    <DrawerSheet
      visible={mcpDetailId !== null && !!liveMcpServer}
      onClose={() => setMcpDetailId(null)}
      title={
        shownMcp ? (
          <ServerSheetHeader
            title={shownMcp.server.name}
            visible={mcpDetailId !== null && !!liveMcpServer}
            serverKey={shownMcp.server.id}
            onSave={
              !shownMcp.hosted
                ? (name) => saveMcpServer(shownMcp.server.id, { name })
                : undefined
            }
          />
        ) : undefined
      }
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.addModelSheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.providerSheetDesktop}
    >
      {shownMcp &&
        (() => {
          const { server, hosted } = shownMcp;
          const status = McpService.getStatus(server.id);
          const tools = McpService.getTools(server.id);
          const busy = mcpConnecting[server.id];

          return (
            <SheetKeyboardAwareScrollView
              bottomOffset={Spacing.xl2}
              contentContainerStyle={styles.addModelSheetContent}
              keyboardShouldPersistTaps="handled"
            >
              <Text
                style={[
                  styles.serverHeaderSubtitle,
                  { textAlign: "center" },
                  !!status.error && { color: Colors.error },
                ]}
                numberOfLines={2}
              >
                {status.error ?? mcpStatusLabel(server.id)}
              </Text>

              {status.state !== "connected" && (
                <ServerReconnectCard
                  label={
                    busy
                      ? t("settings.mcp.connecting")
                      : t("settings.mcp.reconnect")
                  }
                  disabled={busy || !server.url.trim()}
                  onPress={() => connectMcpServer(server.id)}
                />
              )}

              {tools.length > 0 && (
                <View style={styles.sheetCard}>
                  <View
                    style={[styles.settingRowVertical, { marginBottom: 0 }]}
                  >
                    {tools.map((tool, index) => {
                      const name = tool.definition.function.name;
                      const key = `tool:${name}`;
                      const enabled =
                        pluginStates[key] ?? tool.enabledByDefault ?? false;
                      return (
                        <View
                          key={name}
                          style={
                            index < tools.length - 1 && {
                              marginBottom: Spacing.xxl,
                            }
                          }
                        >
                          <View style={styles.toggleGroupRow}>
                            <View style={styles.toggleGroupContent}>
                              <Text style={styles.settingLabel}>
                                {tool.displayName ?? name}
                              </Text>
                              {tool.displayDescription ? (
                                <Text style={styles.helpText}>
                                  {shortDescription(tool.displayDescription)}
                                </Text>
                              ) : null}
                            </View>
                            <Toggle
                              checked={enabled}
                              onToggle={async (v) => {
                                setPluginStates((prev) => ({
                                  ...prev,
                                  [key]: v,
                                }));
                                await PluginRegistry.setEnabled(
                                  "tool",
                                  name,
                                  v,
                                );
                              }}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}

              {!hosted && (
                <View style={styles.sheetCard}>
                  <View style={styles.settingRowVertical}>
                    <Text
                      style={[
                        styles.settingLabel,
                        { marginBottom: Spacing.md },
                      ]}
                    >
                      {t("settings.server.link")}
                    </Text>
                    <Group>
                      <TextInputField
                        icon={linkIcon}
                        placeholder={t("settings.service.serverLink")}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="url"
                        value={server.url}
                        onChangeText={(v) =>
                          setMcpServers((prev) =>
                            prev.map((s) =>
                              s.id === server.id ? { ...s, url: v } : s,
                            ),
                          )
                        }
                        onBlur={() => handleMcpUrlBlur(server.id, server.url)}
                        rightIcon={
                          mcpNeedsAuth(server.id) ? infoIcon : undefined
                        }
                        rightIconTint={Colors.textMuted}
                        rightIconLabel={t("common.info")}
                        onRightIconPress={() => showMcpAuthInfo(server.id)}
                      />
                    </Group>
                  </View>

                  <View style={styles.settingRowVertical}>
                    <Text style={styles.settingLabel}>
                      {t("settings.mcp.headerLabel")}
                    </Text>
                    <Text
                      style={[styles.helpText, { marginBottom: Spacing.md }]}
                    >
                      {t("settings.mcp.headerHelp")}
                    </Text>
                    <Group>
                      <TextInputField
                        icon={edit2Icon}
                        placeholder={t("settings.mcp.headerName")}
                        autoCapitalize="none"
                        autoCorrect={false}
                        value={server.headerName}
                        onChangeText={(v) =>
                          setMcpServers((prev) =>
                            prev.map((s) =>
                              s.id === server.id ? { ...s, headerName: v } : s,
                            ),
                          )
                        }
                        onBlur={() =>
                          saveMcpServer(server.id, {
                            headerName: server.headerName,
                          })
                        }
                      />
                      <TextInputField
                        icon={edit2Icon}
                        placeholder={t("settings.mcp.headerValue")}
                        variant="password"
                        value={mcpHeaderValues[server.id] ?? ""}
                        onChangeText={(v) =>
                          setMcpHeaderValues((prev) => ({
                            ...prev,
                            [server.id]: v,
                          }))
                        }
                        onBlur={() =>
                          McpService.setHeaderValue(
                            server.id,
                            mcpHeaderValues[server.id] ?? "",
                          )
                        }
                      />
                    </Group>
                  </View>

                  <View
                    style={[styles.settingRowVertical, { marginBottom: 0 }]}
                  >
                    <Text style={styles.settingLabel}>
                      {t("settings.mcp.clientIdLabel")}
                    </Text>
                    <Text
                      style={[styles.helpText, { marginBottom: Spacing.md }]}
                    >
                      {t("settings.mcp.clientIdHelp")}
                    </Text>
                    <Group>
                      <TextInputField
                        icon={edit2Icon}
                        placeholder={t("settings.mcp.clientId")}
                        autoCapitalize="none"
                        autoCorrect={false}
                        value={server.clientId ?? ""}
                        onChangeText={(v) =>
                          setMcpServers((prev) =>
                            prev.map((s) =>
                              s.id === server.id ? { ...s, clientId: v } : s,
                            ),
                          )
                        }
                        onBlur={() =>
                          saveMcpServer(server.id, {
                            clientId: server.clientId ?? "",
                          })
                        }
                      />
                    </Group>
                  </View>
                </View>
              )}

              {!hosted && (
                <View style={styles.sheetCard}>
                  <View
                    style={[styles.settingRowVertical, { marginBottom: 0 }]}
                  >
                    <Group style={styles.highlightGroup}>
                      <ActionButton
                        icon={deleteIcon}
                        label={t("settings.mcp.remove.action")}
                        variant="highlight"
                        onPress={() => removeMcpServer(server.id, server.name)}
                      />
                    </Group>
                  </View>
                </View>
              )}
            </SheetKeyboardAwareScrollView>
          );
        })()}
    </DrawerSheet>
  );

  //storage switches only once the setup connects
  const CloudSetup = getCloudProviderDefinition(cloudSetupId)?.SetupComponent;

  const cloudSetupSheet = (
    <DrawerSheet
      visible={cloudSetupVisible || cloudBackupPicking}
      onClose={() => {
        setCloudBackupPicking(false);
        setCloudSetupVisible(false);
        if (cloudBackupMode && cloudProvider === "none") {
          setCloudBackupMode(false);
          CloudSync.setBackupMode(false);
        }
      }}
      title={
        cloudBackupPicking && !cloudSetupVisible
          ? t("settings.cloud.backupAccount")
          : getCloudProviderDefinition(cloudSetupId)?.label
      }
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.addModelSheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.addModelSheetDesktop}
    >
      <SheetScrollView
        contentContainerStyle={styles.addModelSheetContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.sheetCard}>
          {cloudBackupPicking && !cloudSetupVisible ? (
            <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
              <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
                {t("settings.cloud.backupHelp")}
              </Text>
              <Group>
                {CLOUD_PROVIDERS.map((def) => (
                  <ActionButton
                    key={def.id}
                    icon={def.icon}
                    label={def.label}
                    onPress={() => pickBackupCloud(def.id)}
                  />
                ))}
              </Group>
            </View>
          ) : (
            CloudSetup && (
              <CloudSetup
                onDone={() => {
                  setCloudSetupVisible(false);
                  connectProvider(cloudSetupId);
                }}
              />
            )
          )}
        </View>
      </SheetScrollView>
    </DrawerSheet>
  );

  const capabilityDetailSheet = (
    <DrawerSheet
      visible={capabilitySheet !== null}
      onClose={() => setCapabilitySheet(null)}
      title={
        shownCapabilitySheet
          ? t(MODEL_CAPABILITY_KEYS[shownCapabilitySheet.capability])
          : undefined
      }
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      sheetStyle={[
        styles.addModelSheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.addModelSheetDesktop}
    >
      <SheetScrollView contentContainerStyle={styles.addModelSheetContent}>
        {shownCapabilitySheet && (
          <>
            <View
              style={[
                styles.sheetCard,
                shownCapabilitySheet.enabled && styles.contentCardLit,
              ]}
            >
              <View style={styles.toggleGroupRow}>
                <Text
                  style={[
                    styles.settingLabel,
                    shownCapabilitySheet.enabled && styles.litText,
                  ]}
                >
                  {t(MODEL_CAPABILITY_KEYS[shownCapabilitySheet.capability])}
                </Text>
                <Toggle
                  checked={shownCapabilitySheet.enabled}
                  onToggle={(on) => {
                    shownCapabilitySheet.onToggle(on);
                    setCapabilitySheet((prev) =>
                      prev ? { ...prev, enabled: on } : null,
                    );
                  }}
                />
              </View>
            </View>
            <View style={styles.sheetCard}>
              <Text style={styles.helpText}>
                {t(MODEL_CAPABILITY_HELP_KEYS[shownCapabilitySheet.capability])}
              </Text>
            </View>
          </>
        )}
      </SheetScrollView>
    </DrawerSheet>
  );

  //voice pack download detail sheet
  const voiceDownloadSheet = (
    <VoiceDownloadSheet
      visible={voiceDownloadVisible}
      onClose={() => setVoiceDownloadVisible(false)}
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
    />
  );

  const instructionChanged = instructionDraft.trim() !== instruction.trim();

  const saveInstruction = () => {
    if (!instructionChanged) return;
    setInstruction(instructionDraft);
    setInstructionsSheetVisible(false);
  };

  const instructionsSheet = (
    <DrawerSheet
      visible={instructionsSheetVisible}
      onClose={() => setInstructionsSheetVisible(false)}
      title={t("settings.profile.instructions")}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.addModelSheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.addModelSheetDesktop}
    >
      <SheetScrollView
        contentContainerStyle={styles.addModelSheetContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.sheetCard}>
          <View style={styles.settingRowVertical}>
            <Group>
              <TextInputField
                icon={edit2Icon}
                placeholder={t("settings.profile.instructionsPlaceholder")}
                value={instructionDraft}
                onChangeText={setInstructionDraft}
                variant="large"
                autoFocus
              />
            </Group>
          </View>

          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Group
              style={[
                styles.highlightGroup,
                !instructionChanged && styles.highlightGroupDisabled,
              ]}
            >
              <ActionButton
                icon={activateIcon}
                label={t("settings.personality.save")}
                variant="highlight"
                disabled={!instructionChanged}
                onPress={saveInstruction}
              />
            </Group>
          </View>
        </View>
      </SheetScrollView>
    </DrawerSheet>
  );

  const nameChanged = nameDraft.trim() !== name.trim();

  const saveProfileName = () => {
    if (!nameChanged) return;
    setName(nameDraft);
    setConfirmedName(nameDraft);
    setProfileEditVisible(false);
    HubSync.renameProfile(nameDraft).catch((e) =>
      console.warn("[HubSync] profile rename failed:", e),
    );
  };

  const profileEditSheet = (
    <DrawerSheet
      visible={profileEditVisible}
      onClose={() => setProfileEditVisible(false)}
      title={t("settings.profile.name")}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.addModelSheet,
        {
          maxHeight: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.addModelSheetDesktop}
    >
      <SheetScrollView
        contentContainerStyle={styles.addModelSheetContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.sheetCard}>
          <View style={styles.settingRowVertical}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("settings.profile.name")}
            </Text>
            <Group>
              <TextInputField
                icon={edit2Icon}
                placeholder={t("onboarding.name.placeholder")}
                value={nameDraft}
                onChangeText={setNameDraft}
                onSubmitEditing={saveProfileName}
                autoFocus
              />
            </Group>
          </View>

          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Group
              style={[
                styles.highlightGroup,
                !nameChanged && styles.highlightGroupDisabled,
              ]}
            >
              <ActionButton
                icon={activateIcon}
                label={t("settings.personality.save")}
                variant="highlight"
                disabled={!nameChanged}
                onPress={saveProfileName}
              />
            </Group>
          </View>
        </View>
      </SheetScrollView>
    </DrawerSheet>
  );

  //rows matching the query
  const settingsSearchResults = (() => {
    const tokens = normalizeSearch(deferredSearchQuery)
      .split(/\s+/)
      .filter(Boolean);
    if (!searchSheetVisible) return [];

    const toggle = (
      id: string,
      label: string,
      help: string,
      checked: boolean,
      onToggle: (v: boolean) => void,
    ): SettingsSearchEntry => ({
      id,
      label,
      help,
      body: (
        <View style={styles.toggleGroupRow}>
          <View style={styles.toggleGroupContent}>
            <Text style={styles.settingLabel}>{label}</Text>
            <Text style={styles.helpText}>{help}</Text>
          </View>
          <Toggle checked={checked} onToggle={onToggle} />
        </View>
      ),
    });

    //side by side on wide
    const control = (
      id: string,
      label: string,
      node: ReactNode,
      framed = true,
    ): SettingsSearchEntry => ({
      id,
      label,
      body: (
        <View style={isWide && framed ? styles.toggleGroupRow : undefined}>
          <Text
            style={[
              styles.settingLabel,
              isWide && framed
                ? styles.toggleGroupContent
                : { marginBottom: Spacing.md },
            ]}
          >
            {label}
          </Text>
          {framed ? (
            <Group style={isWide && styles.sliderGroup}>{node}</Group>
          ) : (
            node
          )}
        </View>
      ),
    });

    //opens the page from search
    const nav = (
      page: SubPage,
      label: string,
      help: string,
    ): SettingsSearchEntry => ({
      id: `page:${page}`,
      label,
      help,
      onPress: () => {
        setSearchSheetVisible(false);
        setActiveSubPage(page);
      },
      body: (
        <View style={styles.toggleGroupRow}>
          <View style={styles.toggleGroupContent}>
            <Text style={styles.settingLabel}>{label}</Text>
            <Text style={styles.helpText}>{help}</Text>
          </View>
          <AppIcon
            source={arrowIcon}
            style={[styles.menuIcon, { marginRight: Spacing.md }]}
            tintColor={Colors.textMuted}
          />
        </View>
      ),
    });

    const entries: SettingsSearchEntry[] = [
      nav(
        "profile",
        name || t("settings.nav.profile.title"),
        t("settings.nav.profile.subtitle"),
      ),
      nav(
        "cloud",
        t("settings.nav.cloud.title"),
        t("settings.nav.cloud.subtitle"),
      ),
      ...(syncAccount === HUB_SYNC_ID
        ? [
            nav(
              "cloudbackup",
              t("settings.cloud.backup"),
              t("settings.cloud.backupHelp"),
            ),
          ]
        : []),
      nav(
        "syncchoices",
        t("settings.nav.syncChoices.title"),
        t("settings.nav.syncChoices.subtitle"),
      ),
      nav(
        "datamanagement",
        t("settings.data.management"),
        t("settings.nav.dataManagement.subtitle"),
      ),
      nav(
        "maestro",
        t("settings.nav.maestro.title"),
        t("settings.nav.maestro.subtitle"),
      ),
      nav(
        "maestropreferences",
        t("settings.nav.maestroPreferences.title"),
        t("settings.nav.maestroPreferences.subtitle"),
      ),
      nav(
        "general",
        t("settings.nav.general.title"),
        t("settings.nav.general.subtitle"),
      ),
      ...(Platform.OS !== "ios" &&
      (!isDesktop || isTauri || Platform.OS === "android")
        ? [
            nav(
              "assistantoverlay",
              t("settings.nav.overlay.title"),
              t("settings.nav.overlay.subtitle"),
            ),
          ]
        : []),
      ...(Platform.OS === "android"
        ? [
            nav(
              "screensaver",
              t("settings.nav.screenSaver.title"),
              t("settings.nav.screenSaver.subtitle"),
            ),
          ]
        : []),
      nav(
        "service",
        t("settings.nav.service.title"),
        t("settings.nav.service.subtitle"),
      ),
      nav(
        "tools",
        t("settings.nav.tools.title"),
        t("settings.nav.tools.subtitle"),
      ),
      nav(
        "mcpservers",
        t("settings.tools.mcp.title"),
        t("settings.tools.mcp.help"),
      ),
      ...(advancedMode
        ? [
            nav(
              "advanced",
              t("settings.nav.advanced.title"),
              t("settings.nav.advanced.subtitle"),
            ),
          ]
        : []),
      nav(
        "confidentiality",
        t("settings.nav.privacy.title"),
        t("settings.nav.privacy.subtitle"),
      ),
      nav(
        "reports",
        t("settings.nav.support.title"),
        t("settings.nav.support.subtitle"),
      ),
      nav(
        "sociallinks",
        t("settings.nav.info.title"),
        t("settings.nav.info.subtitle"),
      ),
      control(
        "language",
        t("settings.general.language"),
        <Selector
          options={languageOptions}
          selectedValue={language}
          onSelect={setLanguage}
          title={t("settings.general.selectLanguage")}
          fullWidth
        />,
      ),
      control(
        "theme",
        t("settings.general.theme"),
        <SliderToggle selectedValue={theme} onSelect={setTheme} />,
      ),
      toggle(
        "remoteImages",
        t("settings.privacy.remoteImages"),
        t("settings.privacy.remoteImagesHelp"),
        showRemoteImages,
        setShowRemoteImages,
      ),
      ...(Platform.OS === "android"
        ? [
            toggle(
              "lockScreenConsent",
              t("settings.overlay.lockScreen"),
              t("settings.overlay.lockScreenHelp"),
              lockScreenConsent,
              setLockScreenConsent,
            ),
          ]
        : []),
      toggle(
        "advancedMode",
        t("settings.general.advancedMode"),
        t("settings.general.advancedModeHelp"),
        advancedMode,
        setAdvancedMode,
      ),
      control(
        "quickFlow",
        t("settings.quickFlow.label"),
        <Selector
          options={quickFlowOptions}
          selectedValue={quickFlowId}
          onSelect={handleSelectQuickFlow}
          title={t("settings.quickFlow.select")}
          fullWidth
        />,
      ),
      ...(isTauri
        ? [
            toggle(
              "closeToTray",
              t("settings.overlay.closeToTray"),
              t("settings.overlay.closeToTrayHelp"),
              closeToTray,
              (v) => setOverlayConfig({ closeToTray: v }),
            ),
            toggle(
              "launchAtStartup",
              t("settings.startup.launch"),
              t("settings.startup.launchHelp"),
              launchAtStartup,
              setLaunchAtStartupValue,
            ),
          ]
        : []),
      ...(voicePackInstalled
        ? [
            control(
              "voice",
              t("settings.maestro.voice"),
              <IconSelector
                options={VOICE_OPTIONS}
                selectedValue={voice}
                onSelect={selectVoice}
              />,
              false,
            ),
            control(
              "ttsSpeed",
              t("settings.tts.speed"),
              <Slider
                icon={time2Icon}
                options={TTS_SPEEDS.map((id) => ({ id, label: `${id}×` }))}
                selectedValue={ttsSpeed}
                onSelect={(v) => {
                  setTtsSpeedState(v);
                  Settings.set("ttsSpeed", v);
                }}
              />,
            ),
          ]
        : []),
      toggle(
        "autoRead",
        t("settings.general.autoRead"),
        t("settings.general.autoReadHelp"),
        autoSpeak,
        setAutoSpeak,
      ),
      toggle(
        "liveTranscription",
        t("settings.general.liveTranscription"),
        t("settings.general.liveTranscriptionHelp"),
        liveTranscription,
        setLiveTranscription,
      ),
      toggle(
        "applyColor",
        t("settings.maestro.applyColor"),
        t("settings.maestro.applyColorHelp"),
        applyMaestroColor,
        setApplyMaestroColor,
      ),
      //advanced page needs advanced mode
      ...(advancedMode
        ? [
            toggle(
              "transcribeLocally",
              t("settings.transcribeLocally.label"),
              Platform.OS === "web"
                ? t("settings.transcribeLocally.helpWeb")
                : t("settings.transcribeLocally.help"),
              alwaysWhisper,
              setAlwaysWhisper,
            ),
            toggle(
              "technicalDetails",
              t("settings.general.technicalDetails"),
              t("settings.general.technicalDetailsHelp"),
              showTechnicalDetails,
              setShowTechnicalDetails,
            ),
            toggle(
              "editAiMessages",
              t("settings.general.editAiMessages"),
              t("settings.general.editAiMessagesHelp"),
              editAiMessages,
              setEditAiMessages,
            ),
            ...(Platform.OS === "android" || isTauri
              ? [
                  toggle(
                    "detectionBoxes",
                    t("settings.general.detectionBoxes"),
                    t("settings.general.detectionBoxesHelp"),
                    showDetectionBoxes,
                    setShowDetectionBoxes,
                  ),
                ]
              : []),
            toggle(
              "forceLoad",
              t("settings.llama.forceLoad"),
              t("settings.llama.forceLoadHelp"),
              llamaForceLoad,
              setLlamaForceLoad,
            ),
          ]
        : []),
    ];

    //empty query shows recents
    if (tokens.length === 0) {
      return recentSearchIds
        .map((id) => entries.find((e) => e.id === id))
        .filter((e): e is SettingsSearchEntry => !!e);
    }

    //label hits rank before help hits
    const matches: { entry: SettingsSearchEntry; rank: number }[] = [];
    for (const entry of entries) {
      const label = normalizeSearch(entry.label);
      const help = entry.help ? normalizeSearch(entry.help) : "";
      let rank = 0;
      let found = true;
      for (const token of tokens) {
        if (label.includes(token)) continue;
        if (help.includes(token)) rank = 1;
        else {
          found = false;
          break;
        }
      }
      if (found) matches.push({ entry, rank });
    }
    return matches.sort((a, b) => a.rank - b.rank).map((m) => m.entry);
  })();

  const searchTopics = [
    {
      id: "providers",
      icon: server2Icon,
      label: t("settings.nav.service.title"),
      query: t("settings.nav.service.title"),
    },
    {
      id: "sync",
      icon: providerCloudIcon,
      label: t("settings.nav.search.topicSync"),
      query: t("settings.nav.search.topicSyncQuery"),
    },
    {
      id: "data",
      icon: exportIcon,
      label: t("settings.nav.search.topicData"),
      query: t("settings.nav.search.topicData"),
    },
    {
      id: "mcp",
      icon: tool2Icon,
      label: t("settings.nav.search.topicMcp"),
      query: t("settings.nav.search.topicMcp"),
    },
    {
      id: "maestro",
      icon: operaIcon,
      label: t("settings.nav.maestro.title"),
      query: t("settings.nav.maestro.title"),
    },
    {
      id: "voice",
      icon: micIcon,
      label: t("settings.maestro.voice"),
      query: t("settings.maestro.voice"),
    },
  ];

  const settingsSearchSheet = (
    <DrawerSheet
      visible={searchSheetVisible}
      onClose={() => setSearchSheetVisible(false)}
      title={t("settings.nav.search.title")}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.addModelSheet,
        {
          //fixed so typing never resizes the sheet
          height: sheetMaxHeight,
        },
      ]}
      desktopStyle={styles.searchSheetDesktop}
    >
      <SheetScrollView
        contentContainerStyle={styles.addModelSheetContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.sheetCard}>
          <Group>
            <TextInputField
              variant="search"
              placeholder={t("settings.nav.search.title")}
              value={settingsSearchQuery}
              onChangeText={setSettingsSearchQuery}
              autoFocus
            />
          </Group>
        </View>
        {settingsSearchResults.length > 0 && (
          <View style={styles.searchRecentHeader}>
            <Text style={styles.searchRecentTitle}>
              {settingsSearchQuery.trim() === ""
                ? t("settings.nav.search.recent")
                : t("settings.nav.search.results")}
            </Text>
            {settingsSearchQuery.trim() === "" && (
              <IconButton
                icon={cancelIcon}
                label={t("common.clear")}
                onPress={clearSearchRecents}
                tintColor={Colors.textPrimary}
              />
            )}
          </View>
        )}
        {settingsSearchResults.map((entry) =>
          entry.onPress ? (
            <Pressable
              key={entry.id}
              style={pressStyle(
                styles.sheetCard,
                styles.toggleGroupCardPressed,
              )}
              onPress={() => {
                touchSearchEntry(entry.id);
                entry.onPress?.();
              }}
            >
              {entry.body}
            </Pressable>
          ) : (
            <View
              key={entry.id}
              style={styles.sheetCard}
              //record touch without responding
              onStartShouldSetResponderCapture={() => {
                touchSearchEntry(entry.id);
                return false;
              }}
            >
              {entry.body}
            </View>
          ),
        )}
        {settingsSearchQuery.trim() === "" && (
          <>
            <View style={styles.searchRecentHeader}>
              <Text style={styles.searchRecentTitle}>
                {t("settings.nav.search.topics")}
              </Text>
            </View>
            <View style={[styles.sheetCard, styles.searchTopicGrid]}>
              {Array.from(
                { length: Math.ceil(searchTopics.length / 2) },
                (_, rowIndex) => {
                  const row = searchTopics.slice(
                    rowIndex * 2,
                    rowIndex * 2 + 2,
                  );
                  return (
                    <View key={rowIndex} style={styles.searchTopicRow}>
                      {row.map((topic) => (
                        <View key={topic.id} style={styles.searchTopicCell}>
                          <Group>
                            <ActionButton
                              icon={topic.icon}
                              label={topic.label}
                              onPress={() =>
                                setSettingsSearchQuery(topic.query)
                              }
                            />
                          </Group>
                        </View>
                      ))}
                      {row.length === 1 && (
                        <View style={styles.searchTopicCell} />
                      )}
                    </View>
                  );
                },
              )}
            </View>
          </>
        )}
        {deferredSearchQuery.trim() !== "" &&
          settingsSearchResults.length === 0 && (
            <Text style={[styles.helpText, { textAlign: "center" }]}>
              {t("settings.nav.search.empty")}
            </Text>
          )}
      </SheetScrollView>
    </DrawerSheet>
  );

  const overlaySheets = (
    <>
      {llamaSheet}
      {llamaModelSheet}
      {llamaAddModelSheet}
      {llamaDetailSheet}
      {helpSheet}
      {ollamaServerSheet}
      {hubServerSheet}
      {openaiServerSheet}
      {serverModelSheet}
      {personalitySheet}
      {bugReportSheet}
      {openaiAddServerSheet}
      {mcpAddServerSheet}
      {mcpDetailSheet}
      {cloudSetupSheet}
      {capabilityDetailSheet}
      {voiceDownloadSheet}
      {instructionsSheet}
      {profileEditSheet}
      {settingsSearchSheet}
    </>
  );

  if (isSplitLayout) {
    if (!isTabletFull && (!desktopMounted || (!visible && sheetOnly))) {
      if (!sheetHostMounted) return null;
      //drawer closed, only the provider sheets show
      return (
        <View style={styles.root} pointerEvents="box-none">
          {overlaySheets}
          {notificationModal}
        </View>
      );
    }
    const windowTranslateY = largeScreenAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [-10, 0],
    });
    const tabletTranslateX = progress.interpolate({
      inputRange: [0, 1],
      outputRange: [width, 0],
    });

    return (
      <View
        style={styles.root}
        pointerEvents={visible ? "auto" : sheetOnly ? "box-none" : "none"}
      >
        {!windowed && !isTabletFull && (
          <Animated.View style={[styles.overlay, { opacity: largeScreenAnim }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          </Animated.View>
        )}

        <View
          style={[
            styles.desktopWindowWrapper,
            (windowed || isTabletFull) && styles.windowedWrapper,
            //clears the android caption bar
            { top: isTabletFull ? 0 : insets.top },
          ]}
          pointerEvents="box-none"
        >
          <Animated.View
            style={[
              styles.desktopWindow,
              (windowed || isTabletFull) && styles.windowedWindow,
              isTabletFull
                ? { transform: [{ translateX: tabletTranslateX }] }
                : {
                    opacity: largeScreenAnim,
                    transform: [{ translateY: windowTranslateY }],
                  },
            ]}
            pointerEvents={visible ? "auto" : "none"}
            {...(isTabletFull ? panResponder.panHandlers : {})}
          >
            <View
              style={[
                styles.desktopNav,
                windowed && styles.windowedColumn,
                isTabletFull && { paddingTop: insets.top },
              ]}
            >
              {windowed ? (
                renderSidebar()
              ) : (
                <View style={styles.innerContainer}>
                  {/* the os window already has its own close button */}
                  {!windowed && (
                    <View
                      style={[styles.fixedBackWrapper, { top: Spacing.xxl2 }]}
                      pointerEvents="box-none"
                    >
                      <DrawerBackButton
                        kind="close"
                        onPress={onClose}
                        scrolled={navScrolled}
                      />
                    </View>
                  )}
                  <ScrollView
                    onScroll={(e) =>
                      setNavScrolled(e.nativeEvent.contentOffset.y > 10)
                    }
                    scrollEventThrottle={16}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={{
                      paddingTop: Spacing.xxl2,
                      paddingBottom: 96 + (isTabletFull ? insets.bottom : 0),
                    }}
                  >
                    {renderMainPage()}
                  </ScrollView>
                </View>
              )}
              {renderFloatingSearchBar()}
            </View>

            <View
              style={[
                styles.desktopPage,
                windowed && styles.windowedColumn,
                isTabletFull && { paddingTop: insets.top },
              ]}
              onLayout={(e) => setDesktopPageWidth(e.nativeEvent.layout.width)}
            >
              <View style={styles.innerContainer}>
                {SUB_PAGE_PARENT[desktopPage] !== "main" && (
                  <View
                    style={[styles.backWrapper, { top: Spacing.xxl2 }]}
                    pointerEvents="box-none"
                  >
                    <View style={styles.backColumn} pointerEvents="box-none">
                      <DrawerBackButton
                        kind="back"
                        onPress={handleBack}
                        scrolled={isScrolled}
                        pulseKey={desktopPage}
                      />
                    </View>
                  </View>
                )}
                {/* switching section swaps pages, only nested pages push */}
                <PageStack
                  key={desktopSection}
                  page={desktopPage}
                  visible={visible}
                  width={desktopPageWidth || DESKTOP_WINDOW_MAX_WIDTH}
                  parentOf={subPageParent}
                  gestureEnabled={!sheetOpen && !sliderDragging}
                  onBack={handleBack}
                  renderPage={renderScrollPage}
                />
              </View>
            </View>

            {!isTabletFull && overlaySheets}
          </Animated.View>
        </View>
        {isTabletFull && overlaySheets}
        {notificationModal}
      </View>
    );
  }

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [drawerWidth, 0],
  });

  //settle before state change
  const dismiss = () => {
    settleDrawer(progress, false);
    onClose();
  };

  const mobileDrawer = (
    <View
      style={styles.root}
      pointerEvents={visible ? "auto" : sheetOnly ? "box-none" : "none"}
    >
      <Animated.View
        style={[styles.overlay, { opacity: progress }]}
        pointerEvents={visible ? "auto" : "none"}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />
      </Animated.View>

      <Animated.View
        style={[
          styles.content,
          { width: drawerWidth },
          { transform: [{ translateX }] },
        ]}
        pointerEvents={visible ? "auto" : "none"}
        {...panResponder.panHandlers}
      >
        {innerContent}
      </Animated.View>

      {notificationModal}
      {overlaySheets}
    </View>
  );

  return mobileDrawer;
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    root: {
      ...StyleSheet.absoluteFill,
      zIndex: 1000,
      elevation: 1000,
    },
    overlay: {
      ...StyleSheet.absoluteFill,
      backgroundColor: Colors.scrimDrawer,
    },
    content: {
      position: "absolute",
      top: 0,
      bottom: 0,
      right: 0,
      backgroundColor: Colors.groupedBackground,
      paddingHorizontal: Spacing.lg2,
      overflow: "hidden",
    },
    desktopWindowWrapper: {
      ...StyleSheet.absoluteFill,
      padding: Spacing.xxl2,
      //clears the tauri title bar
      paddingTop:
        Spacing.xxl2 +
        (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window
          ? 32
          : 0),
    },
    desktopWindow: {
      flex: 1,
      width: "100%",
      maxWidth: DESKTOP_WINDOW_MAX_WIDTH,
      alignSelf: "center",
      flexDirection: "row",
      backgroundColor: Colors.groupedBackground,
      borderRadius: Radius.window,
      borderWidth: 2,
      borderColor: Colors.border,
      overflow: CLIP_OVERFLOW,
    },
    //the os window frames it, the title bar strip stays inside each column
    windowedWrapper: {
      padding: 0,
      paddingTop: 0,
    },
    windowedWindow: {
      maxWidth: "100%",
      borderRadius: 0,
      borderWidth: 0,
    },
    windowedColumn: {
      paddingTop: 32,
    },
    sidebarButton: {
      borderRadius: Radius.pill,
    },
    sidebarActions: {
      marginBottom: Spacing.xxl,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
    },
    desktopNav: {
      backgroundColor: Colors.surface,
      width: 320,
      paddingHorizontal: Spacing.lg2,
      borderRightWidth: 2,
      borderRightColor: Colors.border,
    },
    desktopPage: {
      flex: 1,
      paddingHorizontal: Spacing.lg2,
      overflow: CLIP_OVERFLOW,
    },
    desktopPageContent: {
      width: "100%",
      maxWidth: PAGE_MAX_WIDTH,
      alignSelf: "center",
    },
    innerContainer: {
      flex: 1,
      position: "relative",
    },
    addButtonWrapper: {
      position: "absolute",
      right: 0,
      zIndex: 100,
      elevation: 10,
    },
    floatingSearchSpacer: {
      height: FLOATING_SEARCH_SPACER_HEIGHT,
    },
    fixedBackWrapper: {
      position: "absolute",
      left: 0,
      zIndex: 100,
      elevation: 10,
      width: 40,
      height: 40,
    },
    backWrapper: {
      position: "absolute",
      left: 0,
      right: 0,
      zIndex: 100,
      elevation: 10,
    },
    backColumn: {
      width: "100%",
      maxWidth: PAGE_MAX_WIDTH,
      alignSelf: "center",
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: Spacing.xxxl,
      minHeight: 40,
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
    menuContainer: {
      flex: 1,
    },
    subPageContainer: {
      flex: 1,
    },
    contentCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
      padding: Spacing.md,
      marginBottom: Spacing.xxl2,
    },
    contentCardLit: {
      backgroundColor: Colors.primary,
    },
    litText: {
      color: Colors.textOnPrimary,
    },
    //sheet sections, the sheet content spaces them
    sheetCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
      padding: Spacing.md,
      overflow: "hidden",
    },
    gradientTop: {
      position: "absolute",
      top: 0,
      left: -Spacing.lg2,
      right: -Spacing.lg2,
      height: 60,
      zIndex: 10,
    },
    gradientBottom: {
      position: "absolute",
      bottom: 0,
      left: -Spacing.lg2,
      right: -Spacing.lg2,
      height: 60,
      zIndex: 10,
    },
    headerSpacer: {
      width: 40,
      height: 40,
    },
    headerRight: {
      alignItems: "flex-end",
      justifyContent: "center",
    },
    addModelSheet: {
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
    personalitySentence: {
      fontSize: FontSizes.lg,
      lineHeight: 26,
      color: Colors.textPrimary,
      fontFamily: Fonts.body,
      textAlign: "center",
      marginBottom: Spacing.md,
      paddingHorizontal: Spacing.md,
    },
    addModelSheetDesktop: {
      width: 560,
    },
    //provider details need room for the model grid
    providerSheetDesktop: {
      width: DESKTOP_SHEET_WIDTH,
    },
    searchRecentHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingLeft: Spacing.md,
    },
    searchRecentTitle: {
      fontSize: FontSizes.label,
      fontFamily: Fonts.mono,
      color: Colors.textMuted,
      textTransform: "uppercase",
    },
    searchTopicGrid: {
      gap: Spacing.md,
    },
    searchTopicRow: {
      flexDirection: "row",
      gap: Spacing.md,
    },
    searchTopicCell: {
      flex: 1,
      minWidth: 0,
    },
    searchSheetDesktop: {
      width: DESKTOP_SHEET_WIDTH,
      height: 560,
    },
    //match sampler hub model store dimensions
    llamaStoreSheetDesktop: {
      width: 840,
      height: "100%",
    },
    serverSheetDesktop: {
      width: DESKTOP_SHEET_WIDTH,
    },
    //rows like the chat details sheet
    infoGroup: {
      borderWidth: 0,
    },
    localModelFactValue: {
      flexShrink: 1,
      maxWidth: "60%",
      textAlign: "right",
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      fontSize: FontSizes.label,
    },
    llamaDetailHeader: {
      flexDirection: "row",
      gap: Spacing.lg2,
    },
    llamaDetailInfo: {
      flex: 1,
    },
    llamaDetailName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.lg,
      color: Colors.textPrimary,
      marginBottom: Spacing.xs,
    },
    llamaDetailMeta: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.textSecondary,
      lineHeight: 20,
    },
    llamaCapabilitiesRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: Spacing.lg2,
      marginTop: Spacing.xs,
      paddingHorizontal: Spacing.md,
    },
    llamaCapability: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.xs2,
    },
    llamaCapabilityIcon: {
      width: 14,
      height: 14,
    },
    llamaDetailDownload: {
      marginTop: Spacing.lg2,
    },
    llamaDetailSection: {
      marginTop: Spacing.xxl,
    },
    //server line inset like the label
    modelServerLine: {
      marginTop: Spacing.xs,
      paddingHorizontal: Spacing.md,
    },
    llamaFamilies: {
      gap: Spacing.xxl,
    },
    llamaFamilyTitle: {
      marginBottom: Spacing.md,
    },
    llamaCarousel: {
      gap: Spacing.lg2,
    },
    llamaCarouselSkeleton: {
      flexDirection: "row",
      gap: Spacing.lg2,
      overflow: "hidden",
    },
    llamaCarouselColumn: {
      gap: Spacing.lg2,
    },
    llamaCard: {
      width: "100%",
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: Colors.surface,
      borderRadius: Radius.huge,
      padding: Spacing.lg2,
      gap: Spacing.lg2,
      overflow: "hidden",
    },
    llamaCardBgImage: {
      ...StyleSheet.absoluteFill,
      width: "100%",
      height: "100%",
    },
    llamaCardBgTint: {
      ...StyleSheet.absoluteFill,
      backgroundColor: Colors.surfaceBlurTint,
    },
    llamaCardLogoBox: {
      width: 64,
      height: 64,
      borderRadius: Radius.lg2,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    llamaCardLogo: {
      width: "100%",
      height: "100%",
      borderRadius: Radius.lg2,
    },
    llamaCardInfo: {
      flex: 1,
      justifyContent: "center",
      gap: Spacing.xs2,
    },
    llamaCardName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.bodyMd,
      lineHeight: 18,
      color: Colors.textPrimary,
    },
    llamaCardMeta: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.textMuted,
    },
    llamaRowMeta: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.micro,
      color: Colors.textMuted,
    },
    llamaDownloadMeta: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.micro,
      color: Colors.textMuted,
    },
    modelListHeader: {
      marginBottom: Spacing.md,
    },
    modelListSearch: {
      marginBottom: Spacing.md,
    },
    modelListReconnect: {
      marginTop: Spacing.md,
    },
    //pressed fill stays concentric with the card
    //match capability row icon and font
    modelRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.md,
      paddingVertical: Spacing.xs,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.xxl,
    },
    modelRowName: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.textSecondary,
      lineHeight: 20,
    },
    modelRowNameOff: {
      color: Colors.textMuted,
    },
    modelRowTag: {
      color: Colors.textMuted,
    },
    llamaSearchResultsHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingLeft: Spacing.md,
    },
    llamaSearchResultsTitle: {
      fontSize: FontSizes.label,
      fontFamily: Fonts.mono,
      color: Colors.textMuted,
      textTransform: "uppercase",
    },
    llamaSearchResultRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: Colors.surface,
      borderRadius: Radius.huge,
      padding: Spacing.lg2,
      gap: Spacing.lg2,
      overflow: "hidden",
    },
    llamaSearchResultsCard: {
      gap: Spacing.md,
    },
    llamaSearchResultLogoBox: {
      width: 48,
      height: 48,
      borderRadius: Radius.lg2,
      overflow: "hidden",
    },
    llamaSearchResultLogo: {
      width: "100%",
      height: "100%",
      borderRadius: Radius.lg2,
    },
    llamaSearchResultInfo: {
      flex: 1,
      gap: Spacing.xs2,
    },
    llamaSearchResultName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
    },
    llamaSheetBody: {
      flex: 1,
    },
    addModelSheetContent: {
      paddingHorizontal: Spacing.lg2,
      gap: Spacing.xxl2,
    },
    serverSheetHeader: {
      alignItems: "center",
    },
    serverHeaderNameRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      alignSelf: "center",
      maxWidth: "100%",
      gap: Spacing.xs,
    },
    serverHeaderNameWrap: {
      flexShrink: 1,
      minWidth: 0,
    },
    serverHeaderName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.lg,
      color: Colors.textPrimary,
      textAlign: "center",
    },
    serverHeaderInput: {
      padding: 0,
    },
    serverHeaderEditSpacer: {
      width: 32,
    },
    serverHeaderSubtitle: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.bodyMd,
      color: Colors.textMuted,
      textAlign: "center",
      marginTop: Spacing.xs,
    },
    groupSpacing: {
      marginBottom: Spacing.xxl,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
    },
    mainPageGroup: {
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
    },
    groupSpacingTight: {
      marginBottom: Spacing.lg2,
    },
    navItem: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: Spacing.lg2,
      paddingHorizontal: Spacing.lg2,
      gap: Spacing.lg2,
    },
    navItemLast: {
      marginBottom: 0,
    },
    navItemPressed: {
      backgroundColor: Colors.surfacePressed,
    },
    menuIcon: {
      width: 18,
      height: 18,
    },
    menuIconWrap: {
      width: 36,
      height: 36,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.primary,
      borderWidth: 2,
      borderColor: Colors.borderOnPrimary,
      alignItems: "center",
      justifyContent: "center",
    },
    navTextContainer: {
      flex: 1,
    },
    //same as the image preview rows
    infoValue: {
      flexShrink: 1,
      maxWidth: "60%",
      textAlign: "right",
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      fontSize: FontSizes.label,
    },
    cloudAccount: {
      alignItems: "center",
      paddingVertical: Spacing.xl2,
      paddingHorizontal: Spacing.md,
      marginBottom: Spacing.lg2,
    },
    cloudAvatar: {
      width: 80,
      height: 80,
      //stays a circle at this size
      borderRadius: Radius.pill * 2,
      borderWidth: 2,
      borderColor: Colors.border,
      backgroundColor: Colors.surfaceSubtle,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: Spacing.lg2,
    },
    cloudAvatarIcon: {
      width: 32,
      height: 32,
    },
    cloudName: {
      fontSize: FontSizes.lg,
      fontFamily: Fonts.mono,
      color: Colors.textPrimary,
      textAlign: "center",
      marginBottom: Spacing.xs2,
    },
    cloudEmail: {
      fontSize: FontSizes.bodyMd,
      fontFamily: Fonts.body,
      color: Colors.textMuted,
      textAlign: "center",
    },
    navTitle: {
      fontSize: FontSizes.lg,
      fontFamily: Fonts.mono,
      color: Colors.textPrimary,
    },
    permissionBadge: {
      paddingVertical: 3,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.md,
      borderWidth: 2,
      borderColor: Colors.border,
      backgroundColor: Colors.surface,
    },
    permissionBadgeAllowed: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    permissionBadgeText: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.labelSm,
      color: Colors.textSecondary,
    },
    permissionBadgeTextAllowed: {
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
    toggleRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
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
    sliderGroup: {
      width: SLIDER_WIDTH,
    },
    tabletSliderGroup: {
      width: TABLET_SHEET_SLIDER_WIDTH,
    },
    toggleGroupRowItem: {
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.md,
    },
    toggleGroupCardPressed: {
      backgroundColor: Colors.surfacePressed,
    },
    toggleDivider: {
      width: 2,
      height: 34,
      backgroundColor: Colors.border,
      marginRight: Spacing.lg2,
    },
    apiKeyHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    checkboxRow: {
      flex: 1,
      justifyContent: "space-between",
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
    highlightGroup: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    updateBannerImage: {
      marginBottom: Spacing.md,
    },
    updateBannerTitle: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.lg,
      color: Colors.textPrimary,
      textAlign: "center",
      marginVertical: Spacing.md,
    },
    updateBannerNotes: {
      paddingHorizontal: Spacing.md,
      marginBottom: Spacing.lg2,
      maxHeight: 140,
      overflow: "hidden",
      position: "relative",
    },
    updateBannerFade: {
      position: "absolute",
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    },
    updateBannerAction: {
      marginBottom: Spacing.md,
    },
    highlightGroupDisabled: {
      opacity: 0.5,
    },
    activeCard: {
      backgroundColor: Colors.primary,
    },
    activeLabel: {
      color: Colors.textOnPrimary,
    },
  });
