import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import { useQuickActionCallback } from "expo-quick-actions/hooks";
import { useRouter } from "expo-router";
import { useShareIntentContext } from "expo-share-intent";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Animated,
  AppState,
  BackHandler,
  DeviceEventEmitter,
  Easing,
  ImageBackground,
  Keyboard,
  PanResponder,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { KeyboardController } from "react-native-keyboard-controller";
import Reanimated, { useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import addIcon from "../../assets/icons/add2.svg";
import nextIcon from "../../assets/icons/arrow2.svg";
import deleteIcon from "../../assets/icons/delete.svg";
import chatIcon from "../../assets/icons/message.svg";
import returnIcon from "../../assets/icons/return2.svg";
import samplerIcon from "../../assets/icons/sampler.svg";
import settingsIcon from "../../assets/icons/settings.svg";
import HeadlessWebView from "../../components/HeadlessWebView";
import { SYSTEM_PROMPTS } from "../../constants/prompts";
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../constants/theme";
import AssistantSheet from "../components/features/AssistantSheet";
import AttachmentSheet, {
  useAttachments,
} from "../components/features/AttachmentSheet";
import BugReportSheet from "../components/features/BugReportSheet";
import ButterflyCluster from "../components/features/ButterflyCluster";
import ChatBar, { type ChatBarHandle } from "../components/features/ChatBar";
import ChatActions from "../components/features/ChatActions";
import ChatView, { type ChatViewHandle } from "../components/features/ChatView";
import CodePreviewSheet, {
  PreviewCode,
} from "../components/features/CodePreviewSheet";
import ConversationOptionsSheet from "../components/features/ConversationOptionsSheet";
import ConversationsDrawer, {
  ConversationSearchSheet,
} from "../components/features/ConversationsDrawer";
import {
  conversationsProgress,
  dragDrawer,
  isSheetOpen,
  drawerWidthFor,
  gestureVelocity,
  releaseOpens,
  samplerDrawerProgress,
  settingsProgress,
  settleDrawer,
  settleLayoutDrawer,
  useDockedWidth,
} from "../components/features/drawerAnimation";
import { sheetTravel } from "../components/features/DrawerSheet";
import ImagePreviewSheet, {
  PreviewImage,
} from "../components/features/ImagePreviewSheet";
import MessageDetailsSheet, {
  PreviewDetails,
} from "../components/features/MessageDetailsSheet";
import {
  displayName,
  ModelSelectorDrawer,
  ModelSelectorTrigger,
  REFLECTION_ICONS,
  truncateModel,
} from "../components/features/ModelSelector";
import SamplerScreen from "../components/features/SamplerScreen";
import { isHomeEditing } from "../components/features/homeEditing";
import SettingsDrawer, { SettingsTarget } from "../components/features/SettingsDrawer";
import TopBar from "../components/features/TopBar";
import WhatsNewSheet from "../components/features/WhatsNewSheet";
import ActionButton from "../components/ui/ActionButton";
import AppIcon from "../components/ui/AppIcon";
import { buzzPress } from "../components/ui/buzzPress";
import Group from "../components/ui/Group";
import { isReplyThinking } from "../components/ui/MarkdownText";
import NotificationModal from "../components/ui/NotificationModal";
import { pressStyle } from "../components/ui/pressStyle";
import SliderToggle from "../components/ui/SliderToggle";
import { isWidgetTouchActive } from "../components/widgets/WidgetTouchArea";
import { useAnimatedValue } from "../hooks/useAnimatedValue";
import { useBugReportTrigger } from "../hooks/useBugReportTrigger";
import { useDesktopUpdate } from "../hooks/useDesktopUpdate";
import { useKeyboardLift } from "../hooks/useKeyboardLift";
import { useResponsive } from "../hooks/useResponsive";
import { useShadowShift } from "../hooks/useShadowShift";
import { useColors, useThemedStyles } from "../hooks/useTheme";
import { t, useT, type TranslationFn } from "../i18n";
import { AIModule } from "../services/ai/AIModule";
import {
  buildSystemPrompt,
  LIVE_PROMPT_SEGMENT,
  livePromptLabel,
  screenContextSegment,
} from "../services/ai/generation/chatGeneration";
import { GenerationService } from "../services/ai/generation/GenerationService";
import {
  generateSuggestions,
  Suggestion,
} from "../services/ai/generation/suggestions";
import { hydrateLlamaCatalog } from "../services/ai/providers/huggingFaceCatalog";
import {
  deleteLlamaModel,
  getLlamaModelLabel,
  hydrateLegacyLiteRTModels,
  isLegacyLiteRTModel,
  legacySearchQuery,
} from "../services/ai/providers/LlamaProvider";
import {
  getOllamaTuning,
  migrateModelSources,
} from "../services/ai/providers/sources";
import { resolveQuickFlow } from "../services/ai/quickFlow";
import { arrayBufferToBase64 } from "../services/ai/utils/base64";
import {
  dismissAssistantPrompt,
  shouldOfferAssistantRole,
} from "../services/assistant/DefaultAssistant";
import { CloudSync } from "../services/CloudSyncService";
import {
  Conversation,
  DB,
  Message,
  type MessageMetrics,
} from "../services/db/DatabaseService";
import {
  getInitialDeepLink,
  parseDeepLink,
  subscribeToDeepLinks,
  type DeepLinkRoute,
} from "../services/deeplinks/DeepLinkService";
import { applyLaunchAtStartupDefault } from "../services/desktop/launchAtStartup";
import { splitDocumentBlocks } from "../services/documents/DocumentService";
import { AppEvents } from "../services/events";
import { HubSync } from "../services/hub/HubSync";
import { PairedHub, SamplerHub } from "../services/hub/SamplerHubService";
import { liveBackend } from "../services/live/liveBackend";
import {
  hasLiveCallPermission,
  requestLiveCallPermission,
} from "../services/live/LiveCall";
import { LocationService } from "../services/location/LocationService";
import {
  takePendingCrash,
  type Crash,
} from "../services/logging/CrashReporter";
import { captureScreen } from "../services/logging/ReportScreenshot";
import { McpService } from "../services/mcp/McpService";
import { showInAppNotification } from "../services/notifications/InAppNotifications";
import {
  subscribeToNotificationPress,
  takePendingNotificationConvId,
} from "../services/notifications/NotificationService";
import { pushDesktopOverlayConfig } from "../services/overlay/desktopOverlay";
import { OverlayPresence } from "../services/overlay/overlayPresence";
import { hasPlatformFeature, isAppStore, loadPlatformFeatures } from "../services/platform";
import { PluginRegistry } from "../services/plugins/PluginRegistry";
import { NEW_CHAT_ACTION_ID } from "../services/quickActions/QuickActionsService";
import { Settings } from "../services/settings/SettingsService";
import {
  openSettingsWindow,
  settingsInWindow,
  watchSettingsWindow,
} from "../services/settingsWindow";
import {
  clearShareFromUrl,
  fetchSharedConversation,
  resolvePasteHost,
  shareConversation,
  tryOpenSharedInApp,
  usesDefaultPasteHost,
} from "../services/share/ShareService";
import { speakReplyLive } from "../services/speech/liveReply";
import { STT, WhisperSTT } from "../services/speech/STTService";
import { TTS } from "../services/speech/TTSService";
import {
  getAvailableUpdate,
  ReleaseNotes,
  takeReleaseNotes,
} from "../services/updates/UpdateService";
import { vibrate } from "@/services/haptics";

const texture2 = require("../../assets/images/texture/texture2.png");

function shareConsentMessage(): string {
  const host = resolvePasteHost()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
  const retention = usesDefaultPasteHost()
    ? t("share.consent.retentionDefault")
    : t("share.consent.retentionCustom");
  return t("share.consent.body", { host, retention });
}

//unified modal for both directions
type ShareNotice =
  | { kind: "confirm"; conv: Conversation }
  | { kind: "creating" }
  | { kind: "link"; link: string }
  | { kind: "opening" }
  | { kind: "untrusted" }
  | { kind: "error"; message: string };

//matches welcomeText's lineHeight, reserved upfront so the second line doesn't shift layout
const WELCOME_LINE_HEIGHT = 40;
const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const isBrowserWeb = Platform.OS === "web" && !isTauri;

//time-of-day greeting shown on the home screen
function getGreeting(t: TranslationFn): string {
  const hour = new Date().getHours();
  if (hour < 12) return t("home.greeting.morning");
  if (hour < 18) return t("home.greeting.afternoon");
  return t("home.greeting.evening");
}

//fades up the welcome text, same motion as the onboarding reveal
function WelcomeText({
  text,
  style,
  reserveLines = 1,
}: {
  text: string;
  style: any;
  reserveLines?: number;
}) {
  const progress = useAnimatedValue(0);

  useEffect(() => {
    progress.setValue(0);
    //fade in while the butterfly lands
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 420,
      delay: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [text, progress]);

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [14, 0],
  });

  return (
    <Animated.Text
      style={[
        style,
        {
          opacity: progress,
          transform: [{ translateY }],
          minHeight: WELCOME_LINE_HEIGHT * reserveLines,
        },
      ]}
    >
      {text}
    </Animated.Text>
  );
}

//fades a child in after a delay, later than the welcome text reveal
function DissolveIn({
  delay,
  style,
  children,
}: {
  delay: number;
  style?: any;
  children: ReactNode;
}) {
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const startDelay = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }).start();
    }, delay);
    return () => clearTimeout(startDelay);
  }, [opacity, delay]);

  return <Animated.View style={[style, { opacity }]}>{children}</Animated.View>;
}

//both labels have a different length, so the pill eases between their widths instead of jumping
function IncognitoToggle({
  incognito,
  onPress,
}: {
  incognito: boolean;
  onPress: () => void;
}) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const [widths, setWidths] = useState({ on: 0, off: 0 });
  const [label, setLabel] = useState(incognito);
  const width = useAnimatedValue(0);
  const labelOpacity = useAnimatedValue(1);
  const sizedFor = useRef<boolean | null>(null);

  const target = incognito ? widths.on : widths.off;
  const measured = widths.on > 0 && widths.off > 0;

  useEffect(() => {
    if (!target) return;
    //only a mode change is worth easing, a fresh measure just sets the size
    const modeChanged =
      sizedFor.current !== null && sizedFor.current !== incognito;
    sizedFor.current = incognito;
    if (!modeChanged) {
      width.setValue(target);
      return;
    }
    Animated.timing(width, {
      toValue: target,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [target, incognito, width]);

  //swaps the label while it is faded out, so the text is never clipped mid resize
  useEffect(() => {
    if (label === incognito) return;
    Animated.timing(labelOpacity, {
      toValue: 0,
      duration: 110,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (!finished) return;
      setLabel(incognito);
      Animated.timing(labelOpacity, {
        toValue: 1,
        duration: 190,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
    });
  }, [incognito, label, labelOpacity]);

  return (
    <>
      <View style={styles.incognitoMeasure}>
        <View
          style={styles.incognitoBox}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            setWidths((prev) => (prev.off === w ? prev : { ...prev, off: w }));
          }}
        >
          <Text style={styles.incognitoButtonText}>
            {t("home.incognito.enable")}
          </Text>
        </View>
        <View
          style={styles.incognitoBox}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            setWidths((prev) => (prev.on === w ? prev : { ...prev, on: w }));
          }}
        >
          <Text style={styles.incognitoButtonText}>
            {t("home.incognito.disable")}
          </Text>
        </View>
      </View>
      <Animated.View style={measured ? { width } : null}>
        <Pressable
          onPress={onPress}
          style={pressStyle(
            [styles.incognitoBox, incognito && styles.incognitoBoxActive],
            incognito ? { backgroundColor: Colors.incognitoBright } : "surface",
          )}
        >
          <Animated.Text
            numberOfLines={1}
            style={[
              styles.incognitoButtonText,
              label && styles.incognitoButtonTextActive,
              { opacity: labelOpacity },
            ]}
          >
            {label ? t("home.incognito.disable") : t("home.incognito.enable")}
          </Animated.Text>
        </Pressable>
      </Animated.View>
    </>
  );
}

export default function Index() {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width, isTablet, isLargeScreen, isDesktop } = useResponsive();
  //tablets dock the sidebar like desktop
  const sidebarDocked = isLargeScreen;
  const { dockedWidth } = useDockedWidth();
  const settingsShadowShift = useShadowShift();
  //edge drag maps to drawer progress
  const dragWidth = drawerWidthFor(width);
  //computed once per mount so it doesn't shift mid-session
  const greeting = useMemo(() => getGreeting(t), [t]);
  const [selectedModel, setSelectedModel] = useState("");
  const [selectedReflection, setSelectedReflection] = useState("none");
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [samplerDrawerVisible, setSamplerDrawerVisible] = useState(false);
  const [conversationSearchVisible, setConversationSearchVisible] =
    useState(false);
  const [optionsConversation, setOptionsConversation] =
    useState<Conversation | null>(null);
  const [multiSelectRequest, setMultiSelectRequest] = useState<{
    convId?: string;
    nonce: number;
  } | null>(null);
  const [settingsDrawerVisible, setSettingsDrawerVisible] = useState(false);
  const [modelSelectorVisible, setModelSelectorVisible] = useState(false);
  //sampler holds the hub settings for everyone
  const [samplerMode, setSamplerMode] = useState(false);
  const [samplerReady, setSamplerReady] = useState(false);
  const [activeConversation, setActiveConversation] =
    useState<Conversation | null>(null);
  //held in memory until reader saves it
  const [sharedPreviewId, setSharedPreviewId] = useState<string | null>(null);
  const sharedPreviewIdRef = useRef<string | null>(null);
  useEffect(() => {
    sharedPreviewIdRef.current = sharedPreviewId;
  }, [sharedPreviewId]);
  const [shareNotice, setShareNotice] = useState<ShareNotice | null>(null);
  //avoids flashing sampler gate on shared links
  const [pendingSharedLink, setPendingSharedLink] = useState(
    () =>
      isBrowserWeb &&
      typeof window !== "undefined" &&
      parseDeepLink(window.location.href).type === "shared",
  );
  //a hub hosted here comes back with the app
  useEffect(() => {
    SamplerHub.startHostedHub().catch((e) =>
      console.warn("[Sampler] hub not started:", e),
    );
  }, []);
  const isSharedPreview =
    !!sharedPreviewId && activeConversation?.id === sharedPreviewId;
  const viewingShared =
    isSharedPreview || shareNotice?.kind === "opening" || pendingSharedLink;
  //browser web stays on sampler until hub is online
  const webGated = isBrowserWeb && !samplerReady && !viewingShared;
  const webSharedOnly = isBrowserWeb && !samplerReady && viewingShared;
  const prevWebGatedRef = useRef(webGated);
  useEffect(() => {
    const entered = webGated && !prevWebGatedRef.current;
    prevWebGatedRef.current = webGated;
    if (!entered) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- closes open drawers when gate returns
    setDrawerVisible(false);
    setSettingsDrawerVisible(false);
    setModelSelectorVisible(false);
    setSamplerDrawerVisible(false);
  }, [webGated]);
  const showSamplerSwitch =
    !isDesktop || SamplerHub.canHost() || SamplerHub.isSupported();
  const inSampler =
    webGated || (samplerMode && (!isDesktop || showSamplerSwitch));
  //slide between chat and sampler
  const samplerAnim = useAnimatedValue(inSampler ? 1 : 0);

  useEffect(() => {
    Animated.timing(samplerAnim, {
      toValue: inSampler ? 1 : 0,
      duration: 380,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [inSampler, samplerAnim]);

  const chatTranslateX = useMemo(
    () =>
      samplerAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0, -width],
      }),
    [samplerAnim, width],
  );
  const samplerTranslateX = useMemo(
    () =>
      samplerAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [width, 0],
      }),
    [samplerAnim, width],
  );
  //desktop sidebar, shared by chat and sampler
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const sidebarAnim = useAnimatedValue(1);
  useEffect(() => {
    settleLayoutDrawer(sidebarAnim, sidebarOpen);
  }, [sidebarOpen, sidebarAnim]);
  //sampler onboarding has no sidebar
  const topBarLeft = useMemo(
    () =>
      !sidebarDocked
        ? 0
        : Animated.multiply(
            sidebarAnim,
            Platform.OS === "web"
              ? samplerAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [dockedWidth, samplerReady ? dockedWidth : 0],
                })
              : !inSampler || samplerReady
                ? dockedWidth
                : 0,
          ),
    [
      sidebarDocked,
      sidebarAnim,
      samplerAnim,
      dockedWidth,
      samplerReady,
      inSampler,
    ],
  );
  const [incognitoMode, setIncognitoMode] = useState(false);
  const samplerSwitchOptions = useMemo(
    () => [
      { id: "chat", label: t("sampler.switch.chat"), icon: chatIcon },
      { id: "sampler", label: t("sampler.switch.sampler"), icon: samplerIcon },
    ],
    [t],
  );
  const samplerSwitch = showSamplerSwitch ? (
    <SliderToggle
      selectedValue={inSampler ? "sampler" : "chat"}
      onSelect={(value) => setSamplerMode(value === "sampler")}
      options={samplerSwitchOptions}
      radius={Radius.lg2}
      iconOnly
      withLabel={isDesktop}
      incognito={incognitoMode}
    />
  ) : undefined;
  //shared with the panResponder below so the swipe-up gesture can drag it live
  const modelSelectorProgress = useAnimatedValue(0);
  const [settingsInitialSubPage, setSettingsInitialSubPage] =
    useState<SettingsTarget>("main");
  const [settingsInitialSheet, setSettingsInitialSheet] = useState<{
    service: string;
    url: string;
    search?: string;
  } | null>(null);
  //a hub release waiting for the user
  const [hubUpdate, setHubUpdate] = useState<{
    hub: PairedHub;
    version: string;
    current: string;
  } | null>(null);
  const [hubUpdateError, setHubUpdateError] = useState<string | null>(null);
  //a cloud another device uses, to sign in here
  //a hub pairing link waiting for confirmation
  const [hubPairLink, setHubPairLink] = useState<string | null>(null);
  const [dbReady, setDbReady] = useState(false);
  const [dbFailed, setDbFailed] = useState(false);
  const [showDataWarning, setShowDataWarning] = useState(false);
  const [legacyModelModal, setLegacyModelModal] = useState<string | null>(null);

  const drawerVisibleRef = useRef(drawerVisible);
  useEffect(() => {
    drawerVisibleRef.current = drawerVisible;
  }, [drawerVisible]);

  const samplerDrawerVisibleRef = useRef(samplerDrawerVisible);
  useEffect(() => {
    samplerDrawerVisibleRef.current = samplerDrawerVisible;
  }, [samplerDrawerVisible]);

  const inSamplerRef = useRef(inSampler);
  useEffect(() => {
    inSamplerRef.current = inSampler;
  }, [inSampler]);

  const settingsDrawerVisibleRef = useRef(settingsDrawerVisible);
  useEffect(() => {
    settingsDrawerVisibleRef.current = settingsDrawerVisible;
  }, [settingsDrawerVisible]);

  //desktop: opening discussions or settings closes the model dropdown behind it
  useEffect(() => {
    if (isDesktop && (drawerVisible || settingsDrawerVisible)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- closes a sibling panel on desktop
      setModelSelectorVisible(false);
    }
  }, [drawerVisible, settingsDrawerVisible, isDesktop]);

  //fades the incognito blurb in and out instead of snapping it
  const incognitoProgress = useAnimatedValue(0);
  useEffect(() => {
    Animated.timing(incognitoProgress, {
      toValue: incognitoMode ? 1 : 0,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [incognitoMode, incognitoProgress]);
  const [userName, setUserName] = useState("");
  const [userInstruction, setUserInstruction] = useState("");
  const [aiService, setAiService] = useState("ollama");
  const [ollamaUrl, setOllamaUrl] = useState("");
  const [speakerEnabled, setSpeakerEnabled] = useState(false);
  const [modelCapabilities, setModelCapabilities] = useState<string[]>([]);
  //bumped so edited capabilities reload
  const [capsRevision, setCapsRevision] = useState(0);
  const [alwaysWhisper, setAlwaysWhisper] = useState(false);
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  const [editAiEnabled, setEditAiEnabled] = useState(false);
  const attachments = useAttachments(modelCapabilities);
  const attachmentsRef = useRef(attachments);
  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);
  const chatBarRef = useRef<ChatBarHandle>(null);
  const chatViewRef = useRef<ChatViewHandle>(null);
  const [chatAway, setChatAway] = useState(false);
  const pendingShareTextRef = useRef<string | null>(null);
  const { hasShareIntent, shareIntent, resetShareIntent } =
    useShareIntentContext();

  //conversation state
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  //held in the chatbar until confirmed
  const [editSession, setEditSession] = useState<{
    messageId: string;
    role: "user" | "assistant";
    text: string;
    images?: string[];
  } | null>(null);

  const editSessionRef = useRef(editSession);
  useEffect(() => {
    editSessionRef.current = editSession;
  }, [editSession]);
  //per conversation, tied to their reply
  const [suggestionsByConv, setSuggestionsByConv] = useState<
    Record<string, { msgId: string; items: Suggestion[] }>
  >({});

  const setSuggestions = useCallback(
    (convId: string, value: { msgId: string; items: Suggestion[] }) => {
      setSuggestionsByConv((prev) => ({ ...prev, [convId]: value }));
    },
    [],
  );

  //only match the newest reply
  const activeSuggestions = useMemo(() => {
    const suggestions = activeConversation
      ? suggestionsByConv[activeConversation.id]
      : undefined;
    if (!suggestions) return undefined;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") {
        return messages[i].id === suggestions.msgId
          ? suggestions.items
          : undefined;
      }
    }
    return undefined;
  }, [messages, suggestionsByConv, activeConversation]);

  //edited message lives in the chatbar
  //its successors wait outside
  const displayMessages = useMemo(() => {
    if (!editSession) return messages;
    const idx = messages.findIndex((m) => m.id === editSession.messageId);
    if (idx === -1) return messages;
    if (editSession.role === "user") return messages.slice(0, idx);
    return messages.filter((m) => m.id !== editSession.messageId);
  }, [messages, editSession]);

  //one stable draft per session
  const editDraft = useMemo(
    () =>
      editSession
        ? { id: editSession.messageId, text: editSession.text }
        : null,
    [editSession],
  );

  //message files load as removable chips
  const editFiles = useMemo(
    () =>
      editSession?.role === "user"
        ? (editSession.images ?? []).map((uri, i) => ({
            uri,
            type: "image",
            name: `image-${i}`,
          }))
        : null,
    [editSession],
  );

  //an edit dies on conv switch
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the composer session on switch
    setEditSession(null);
  }, [activeConversation?.id]);

  //ref serves streaming callbacks
  const streamingMsgIdRef = useRef<string | null>(null);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const setStreamingMessageId = useCallback((id: string | null) => {
    streamingMsgIdRef.current = id;
    setStreamingMsgId(id);
  }, []);
  const streamingContentRef = useRef<string>("");

  const [generatingConvId, setGeneratingConvId] = useState<string | null>(null);

  //refs for background processing
  const activeConversationRef = useRef<Conversation | null>(null);
  useEffect(() => {
    activeConversationRef.current = activeConversation;
  }, [activeConversation]);

  //live mode for models that speak
  const [liveOpen, setLiveOpen] = useState(false);
  const liveConvRef = useRef<Conversation | null>(null);
  //turns saved in order so one conversation is created
  const liveQueueRef = useRef<Promise<void>>(Promise.resolve());
  //reply slot a spoken question opened, waiting for its answer
  const livePendingRef = useRef<{ convId: string; id: string } | null>(null);
  const [livePending, setLivePending] = useState<{
    convId: string;
    id: string;
  } | null>(null);
  const setLivePendingSlot = useCallback(
    (next: { convId: string; id: string } | null) => {
      livePendingRef.current = next;
      setLivePending(next);
    },
    [],
  );
  //a slot still empty belongs to an answer that never came
  const dropLiveSlot = useCallback(async () => {
    const pending = livePendingRef.current;
    if (!pending) return;
    setLivePendingSlot(null);
    if (!pending.convId.startsWith("incognito_"))
      await DB.deleteMessage(pending.id);
    setMessages((prev) => prev.filter((m) => m.id !== pending.id));
  }, [setLivePendingSlot]);
  const closeLive = useCallback(() => {
    setLiveOpen(false);
    //hanging up leaves no empty reply behind
    liveQueueRef.current = liveQueueRef.current.then(dropLiveSlot);
  }, [dropLiveSlot]);

  const currentLiveBackend = useMemo(
    () => liveBackend(aiService, ollamaUrl, selectedModel, modelCapabilities),
    [aiService, ollamaUrl, selectedModel, modelCapabilities],
  );
  const liveInstructions = useMemo(
    () =>
      buildSystemPrompt(selectedModel, userInstruction, LIVE_PROMPT_SEGMENT),
    [selectedModel, userInstruction],
  );

  const [liveAskVisible, setLiveAskVisible] = useState(false);
  const [liveTranscribe, setLiveTranscribe] = useState(false);
  const [liveNotifVisible, setLiveNotifVisible] = useState(false);
  const [liveLockedVisible, setLiveLockedVisible] = useState(false);
  //read by callbacks that must not change identity
  const liveOpenRef = useRef(false);
  useEffect(() => {
    liveOpenRef.current = liveOpen;
  }, [liveOpen]);
  const openLive = useCallback(async () => {
    //no call card without notifications
    if (!(await hasLiveCallPermission())) {
      setLiveNotifVisible(true);
      return;
    }
    liveConvRef.current = activeConversationRef.current;
    const choice = Settings.getCached().liveTranscription;
    //transcription costs extra
    if (
      currentLiveBackend &&
      currentLiveBackend.kind !== "gemini" &&
      choice === "ask"
    ) {
      setLiveAskVisible(true);
      return;
    }
    setLiveTranscribe(choice === "on");
    setLiveOpen(true);
  }, [currentLiveBackend]);
  const allowLiveNotif = useCallback(async () => {
    setLiveNotifVisible(false);
    if (await requestLiveCallPermission()) openLive();
  }, [openLive]);
  const answerLiveAsk = useCallback((transcribe: boolean) => {
    Settings.set("liveTranscription", transcribe ? "on" : "off");
    setLiveAskVisible(false);
    setLiveTranscribe(transcribe);
    setLiveOpen(true);
  }, []);

  //each live message joins the conversation
  const handleLiveTurn = useCallback(
    (role: "user" | "assistant", content: string, metrics?: MessageMetrics) => {
      liveQueueRef.current = liveQueueRef.current
        .then(async () => {
          let conv = liveConvRef.current;
          const isNew = !conv;
          const isIncognitoTask = conv
            ? conv.id.startsWith("incognito_")
            : incognitoMode;
          if (!dbReady && !isIncognitoTask) return;
          if (!conv) {
            const name = (role === "user" ? content : t("chatbar.live")).slice(
              0,
              30,
            );
            if (isIncognitoTask) {
              conv = {
                id: "incognito_" + Date.now(),
                name,
                model: selectedModel || "unknown",
                createdAt: Date.now(),
                updatedAt: Date.now(),
              };
            } else {
              conv = await DB.createConversation(
                selectedModel || "unknown",
                name,
              );
              setConversations((prev) => [conv!, ...prev]);
            }
            liveConvRef.current = conv;
            setActiveConversation(conv);
          }
          const convId = conv.id;
          const save = async (
            role: "user" | "assistant",
            content: string,
          ): Promise<Message> =>
            isIncognitoTask
              ? {
                  id:
                    "msg_" +
                    Date.now() +
                    "_" +
                    Math.random().toString(36).slice(2, 7),
                  conversationId: convId,
                  role,
                  content,
                  createdAt: Date.now(),
                }
              : DB.addMessage(convId, role, content);
          const shown = isNew || activeConversationRef.current?.id === convId;
          const replyMetrics = {
            ...metrics,
            systemPrompt: livePromptLabel(selectedModel),
          };

          //an answer fills the slot its question opened
          const pending = livePendingRef.current;
          if (role === "assistant" && pending?.convId === convId) {
            setLivePendingSlot(null);
            if (!isIncognitoTask) {
              await DB.updateMessageContent(pending.id, content);
              await DB.updateMessageMetrics(pending.id, replyMetrics);
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === pending.id
                  ? { ...m, content, metrics: replyMetrics }
                  : m,
              ),
            );
            return;
          }

          const msg = await save(role, content);
          if (role === "assistant") {
            msg.metrics = replyMetrics;
            if (!isIncognitoTask)
              await DB.updateMessageMetrics(msg.id, msg.metrics);
            if (shown) setMessages((prev) => [...prev, msg]);
            return;
          }

          //the slot opens with the question, so the view moves once
          await dropLiveSlot();
          const slot = await save("assistant", "…");
          setLivePendingSlot({ convId, id: slot.id });
          if (shown) setMessages((prev) => [...prev, msg, slot]);
        })
        .catch((e) => console.error("Failed to save live turn:", e));
    },
    [
      dbReady,
      incognitoMode,
      selectedModel,
      t,
      dropLiveSlot,
      setLivePendingSlot,
    ],
  );

  //the slot streams like a typed reply, so the chat pins it the same way
  const liveSlotId =
    livePending && livePending.convId === activeConversation?.id
      ? livePending.id
      : null;

  //every close path must pick up what changed in settings
  const closeSettings = useCallback(() => {
    setSettingsDrawerVisible(false);
    setSettingsInitialSubPage("main");
    setSettingsInitialSheet(null);
    const cached = Settings.getCached();
    if (cached.ollamaModel || cached.aiService === "llama") {
      setSelectedModel(cached.ollamaModel);
    }
    setAiService(cached.aiService);
    setOllamaUrl(cached.ollamaUrl);
    setSpeakerEnabled(cached.speaker);
    setAlwaysWhisper(cached.alwaysWhisper);
    setShowTechnicalDetails(cached.showTechnicalDetails);
    setEditAiEnabled(cached.editAiMessages);
    const tuning = getOllamaTuning(cached.ollamaUrl);
    AIModule.configure(cached.ollamaUrl, tuning.contextLength, tuning.keepAlive);
    AIModule.setMode(cached.aiService);
    setCapsRevision((r) => r + 1);
  }, []);

  useEffect(() => {
    const handleBackButton = () => {
      //cancel edit mode
      if (editSessionRef.current) {
        setEditSession(null);
        return true;
      }
      //close drawers on android back press, after drawer-level handlers
      if (settingsDrawerVisibleRef.current) {
        closeSettings();
        return true;
      }
      if (samplerDrawerVisibleRef.current) {
        setSamplerDrawerVisible(false);
        return true;
      }
      if (drawerVisibleRef.current) {
        setDrawerVisible(false);
        return true;
      }
      if (inSamplerRef.current) {
        setSamplerMode(false);
        return true;
      }
      return false;
    };

    const backHandler = BackHandler.addEventListener(
      "hardwareBackPress",
      handleBackButton,
    );
    return () => backHandler.remove();
  }, [closeSettings]);

  const openDrawerSafely = useCallback((openFn: () => void) => {
    //skip pointless native round trip
    if (!KeyboardController.isVisible()) {
      openFn();
      return;
    }
    //wait for keyboard retract so drawer opens at full height
    let opened = false;
    const run = () => {
      if (opened) return;
      opened = true;
      openFn();
    };
    //cap wait to one hide animation
    const fallback = setTimeout(run, 250);
    KeyboardController.dismiss().then(() => {
      clearTimeout(fallback);
      run();
    });
  }, []);

  //desktop panel hangs under this button
  const modelTriggerRef = useRef<View | null>(null);

  //reopen crash report from last run
  const [pendingCrash, setPendingCrash] = useState<Crash | null>(
    takePendingCrash,
  );
  const [bugReportVisible, setBugReportVisible] = useState(
    pendingCrash !== null,
  );
  const [previewImage, setPreviewImage] = useState<PreviewImage | null>(null);
  const [previewCode, setPreviewCode] = useState<PreviewCode | null>(null);
  const [previewDetails, setPreviewDetails] = useState<PreviewDetails | null>(
    null,
  );
  const [releaseNotes, setReleaseNotes] = useState<ReleaseNotes | null>(null);
  const { prompt: promptUpdate, modalProps: updateModalProps } =
    useDesktopUpdate();
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const rootRef = useRef<View>(null);

  const bugReportVisibleRef = useRef(bugReportVisible);
  useEffect(() => {
    bugReportVisibleRef.current = bugReportVisible;
  }, [bugReportVisible]);

  //external entry points must land on top
  const closeOverlays = useCallback(() => {
    setDrawerVisible(false);
    setSamplerDrawerVisible(false);
    setConversationSearchVisible(false);
    setOptionsConversation(null);
    setModelSelectorVisible(false);
    setPreviewImage(null);
    setPreviewCode(null);
    setPreviewDetails(null);
  }, []);

  const [assistantSheetVisible, setAssistantSheetVisible] = useState(false);

  //dbReady only comes after onboarding, flag set on open so it never returns
  useEffect(() => {
    if (!dbReady) return;
    shouldOfferAssistantRole()
      .then((offer) => {
        if (!offer) return;
        dismissAssistantPrompt().catch(() => {});
        setAssistantSheetVisible(true);
      })
      .catch(() => {});
  }, [dbReady]);

  //overlay inputs must not lift the chat
  const keyboardLift = useKeyboardLift(
    !drawerVisible &&
      !samplerDrawerVisible &&
      !settingsDrawerVisible &&
      !bugReportVisible &&
      !inSampler,
  );
  const keyboardLiftStyle = useAnimatedStyle(() => ({
    //bar's safe area spacer sits under the keyboard
    paddingBottom: Math.max(keyboardLift.value - insets.bottom, 0),
  }));

  const openBugReport = useCallback(async () => {
    //shakes ignored while sheet is open
    if (bugReportVisibleRef.current) return;
    if (!Settings.getCached().shakeToReport) return;
    vibrate(30);
    //capture first or sheet shoots itself
    setScreenshot(await captureScreen(rootRef));
    openDrawerSafely(() => setBugReportVisible(true));
  }, [openDrawerSafely]);

  useBugReportTrigger(openBugReport);

  const [pendingConvIds, setPendingConvIds] = useState<string[]>([]);
  const [pendingMsgIds, setPendingMsgIds] = useState<string[]>([]);
  const requestQueueRef = useRef<
    {
      convId: string;
      task: () => Promise<void>;
      assistantMsgId: string;
      isIncognito: boolean;
    }[]
  >([]);
  const isProcessingRef = useRef(false);
  const generatingConvIdRef = useRef<string | null>(null);
  //composer owns its own drags, text selection is not a swipe
  const touchInComposerRef = useRef(false);

  //grant resets dx and dy, so the axis is picked before it
  const swipeAxisRef = useRef<"x" | "y">("x");

  const settingsDragWidth = isLargeScreen ? width : dragWidth;

  //state read lets compiler memoize
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (evt, gestureState) => {
          //a sheet blocks the side drawers
          if (isSheetOpen() || isHomeEditing()) return false;
          //an open panel covers the screen and owns its gestures
          if (
            drawerVisible ||
            samplerDrawerVisible ||
            settingsDrawerVisible ||
            modelSelectorVisible
          )
            return false;
          //an interactive widget owns the gesture it started
          if (isWidgetTouchActive()) return false;
          //locked for the whole drag, a diagonal must not flip it
          if (Math.abs(gestureState.dx) > Math.abs(gestureState.dy)) {
            swipeAxisRef.current = "x";
            if (Math.abs(gestureState.dx) <= 10) return false;
            if (isLargeScreen) {
              return gestureState.dx < 0 || !sidebarOpen;
            }
            const isLeftEdge = gestureState.x0 < 40;
            return gestureState.dx < 0 || isLeftEdge;
          }
          swipeAxisRef.current = "y";

          if (touchInComposerRef.current) return false;

          //swipe up on homepage opens model selector
          return !inSampler && !activeConversation && gestureState.dy < -15;
        },
        onPanResponderGrant: () => {
          //retract before keyboard shrinks panel
          KeyboardController.dismiss();
        },
        onPanResponderMove: (evt, gestureState) => {
          if (swipeAxisRef.current === "x") {
            //clamp keeps the other panel out
            if (isLargeScreen) {
              if (sidebarOpen) {
                if (gestureState.dx < 0) {
                  sidebarAnim.setValue(
                    Math.max(0, Math.min(1, 1 + gestureState.dx / dockedWidth)),
                  );
                }
              } else {
                if (gestureState.dx > 0) {
                  sidebarAnim.setValue(
                    Math.max(0, Math.min(1, gestureState.dx / dockedWidth)),
                  );
                }
                dragDrawer(
                  settingsProgress,
                  -gestureState.dx / settingsDragWidth,
                );
              }
            } else {
              dragDrawer(
                inSampler ? samplerDrawerProgress : conversationsProgress,
                gestureState.dx / dragWidth,
              );
              dragDrawer(
                settingsProgress,
                -gestureState.dx / settingsDragWidth,
              );
            }
          } else {
            //carries the model selector up with the finger, same as the horizontal drawers
            dragDrawer(
              modelSelectorProgress,
              -gestureState.dy / sheetTravel(modelSelectorProgress),
            );
          }
        },
        onPanResponderRelease: (evt, gestureState) => {
          if (swipeAxisRef.current === "y") {
            const travel = sheetTravel(modelSelectorProgress);
            const opens = releaseOpens(
              -gestureState.dy / travel,
              -gestureState.vy,
            );
            settleDrawer(
              modelSelectorProgress,
              opens,
              -gestureVelocity(gestureState.vy, travel),
            );
            if (opens) setModelSelectorVisible(true);
            return;
          }

          const leftProgress = inSampler
            ? samplerDrawerProgress
            : conversationsProgress;
          const velocity = gestureVelocity(gestureState.vx, dragWidth);
          const settingsVelocity = gestureVelocity(
            gestureState.vx,
            settingsDragWidth,
          );
          //same release rule as the drawers
          if (isLargeScreen) {
            if (sidebarOpen) {
              if (gestureState.dx < 0) {
                const remainsOpen = releaseOpens(
                  1 + gestureState.dx / dockedWidth,
                  gestureState.vx,
                );
                settleLayoutDrawer(sidebarAnim, remainsOpen);
                if (!remainsOpen) setSidebarOpen(false);
              } else {
                settleLayoutDrawer(sidebarAnim, true);
              }
              settleDrawer(settingsProgress, false, -settingsVelocity);
            } else if (gestureState.dx > 0) {
              const opens = releaseOpens(
                gestureState.dx / dockedWidth,
                gestureState.vx,
              );
              settleLayoutDrawer(sidebarAnim, opens);
              if (opens) setSidebarOpen(true);
              settleDrawer(settingsProgress, false, -settingsVelocity);
            } else if (
              gestureState.dx < 0 &&
              releaseOpens(-gestureState.dx / settingsDragWidth, -gestureState.vx)
            ) {
              settleDrawer(settingsProgress, true, -settingsVelocity);
              setSettingsDrawerVisible(true);
            } else {
              settleLayoutDrawer(sidebarAnim, false);
              settleDrawer(settingsProgress, false, -settingsVelocity);
            }
          } else if (
            gestureState.dx > 0 &&
            releaseOpens(gestureState.dx / dragWidth, gestureState.vx)
          ) {
            settleDrawer(leftProgress, true, velocity);
            if (inSampler) setSamplerDrawerVisible(true);
            else setDrawerVisible(true);
          } else if (
            gestureState.dx < 0 &&
            releaseOpens(-gestureState.dx / settingsDragWidth, -gestureState.vx)
          ) {
            settleDrawer(settingsProgress, true, -settingsVelocity);
            setSettingsDrawerVisible(true);
          } else {
            //send peeked panel back off
            settleDrawer(leftProgress, false, velocity);
            settleDrawer(settingsProgress, false, -settingsVelocity);
          }
        },
        onPanResponderTerminate: () => {
          if (isLargeScreen) {
            settleLayoutDrawer(sidebarAnim, sidebarOpen);
          } else {
            settleDrawer(
              inSampler ? samplerDrawerProgress : conversationsProgress,
              false,
            );
          }
          settleDrawer(settingsProgress, false);
          settleDrawer(modelSelectorProgress, false);
        },
      }),
    [
      drawerVisible,
      samplerDrawerVisible,
      settingsDrawerVisible,
      modelSelectorVisible,
      inSampler,
      dragWidth,
      settingsDragWidth,
      dockedWidth,
      sidebarOpen,
      sidebarAnim,
      isLargeScreen,
      activeConversation,
      modelSelectorProgress,
    ],
  );

  //trackpad two-finger horizontal swipe like mobile gesture
  useEffect(() => {
    if (
      Platform.OS !== "web" &&
      Platform.OS !== "windows" &&
      Platform.OS !== "macos"
    )
      return;

    const SWIPE_THRESHOLD = 40;
    //short rearm for next swipe
    const IDLE_DELAY = 120;
    //below it's inertia tail
    const TAIL_DELTA = 6;
    let accumulator = 0;
    let handled = false;
    let lastDelta = 0;
    let resetTimer: ReturnType<typeof setTimeout> | null = null;

    const resetGesture = () => {
      accumulator = 0;
      handled = false;
      lastDelta = 0;
    };

    const commitSwipe = (total: number) => {
      handled = true;
      if (isSheetOpen() || isHomeEditing()) return;
      if (total >= SWIPE_THRESHOLD) {
        if (settingsDrawerVisibleRef.current) {
          closeSettings();
        } else if (sidebarDocked) {
          setSidebarOpen(true);
        } else if (inSamplerRef.current) {
          openDrawerSafely(() => setSamplerDrawerVisible(true));
        } else {
          openDrawerSafely(() => setDrawerVisible(true));
        }
      } else if (total <= -SWIPE_THRESHOLD) {
        if (!sidebarDocked && drawerVisibleRef.current) {
          setDrawerVisible(false);
        } else if (!sidebarDocked && samplerDrawerVisibleRef.current) {
          setSamplerDrawerVisible(false);
        } else {
          openDrawerSafely(() => setSettingsDrawerVisible(true));
        }
      }
    };

    const isOverHorizontalScroll = (target: EventTarget | null): boolean => {
      let node = target instanceof Element ? target : null;
      while (
        node &&
        node !== document.documentElement &&
        node !== document.body
      ) {
        const overflowX = window.getComputedStyle(node).overflowX;
        if (
          (overflowX === "auto" || overflowX === "scroll") &&
          node.scrollWidth > node.clientWidth
        ) {
          return true;
        }
        node = node.parentElement;
      }
      return false;
    };

    const handleWheel = (e: WheelEvent) => {
      const factor = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
      const deltaX = e.deltaX * factor;
      if (Math.abs(deltaX) <= Math.abs(e.deltaY * factor)) return;
      if (isOverHorizontalScroll(e.target)) return;
      e.preventDefault();

      //reversal unlocks after inertia tail
      if (handled) {
        const reversed =
          lastDelta !== 0 && Math.sign(deltaX) !== Math.sign(lastDelta);
        const pushedAgain =
          Math.abs(deltaX) > Math.abs(lastDelta) &&
          Math.abs(lastDelta) < TAIL_DELTA;
        if (reversed || pushedAgain) resetGesture();
      }
      lastDelta = deltaX;

      //rearm on every event
      if (resetTimer) clearTimeout(resetTimer);
      resetTimer = setTimeout(resetGesture, IDLE_DELAY);
      if (handled) return;
      accumulator += deltaX;
      if (Math.abs(accumulator) >= SWIPE_THRESHOLD) {
        commitSwipe(accumulator);
        accumulator = 0;
      }
    };

    window.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      window.removeEventListener("wheel", handleWheel);
      if (resetTimer) clearTimeout(resetTimer);
    };
  }, [openDrawerSafely, closeSettings, sidebarDocked]);

  const processQueue = async () => {
    if (isProcessingRef.current) return;
    isProcessingRef.current = true;

    try {
      while (requestQueueRef.current.length > 0) {
        const item = requestQueueRef.current.shift();
        setPendingConvIds([...requestQueueRef.current.map((i) => i.convId)]);
        setPendingMsgIds(requestQueueRef.current.map((i) => i.assistantMsgId));
        if (!item) continue;
        try {
          await item.task();
        } catch (e) {
          //failed task must not drop queue
          console.error("Generation task failed:", e);
        }
      }
    } finally {
      //always release the lock
      isProcessingRef.current = false;
      setGeneratingConvId(null);
      generatingConvIdRef.current = null;
      setStreamingMessageId(null);
    }
  };

  //latest messages ref via effect
  const messagesRef = useRef<Message[]>([]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  //write final content if chat visible
  const showAssistantContent = useCallback(
    (msgId: string, convId: string, content: string) => {
      if (activeConversationRef.current?.id !== convId) return;
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, content } : m)),
      );
    },
    [],
  );

  const streamRafRef = useRef<number | null>(null);
  const selectConversationRef = useRef<((conv: Conversation) => Promise<void>) | null>(null);

  //follow any run, whichever surface started it
  useEffect(() => {
    return GenerationService.subscribe((run) => {
      const isViewingRun =
        activeConversationRef.current?.id === run.convId &&
        !inSamplerRef.current &&
        !settingsDrawerVisibleRef.current;

      //notify when reply finishes off-screen
      if (
        (run.status === "done" || run.status === "error") &&
        AppState.currentState === "active" &&
        !isViewingRun
      ) {
        const description =
          run.prompt.trim().replace(/\s+/g, " ") || undefined;
        const canOpen =
          run.persist || activeConversationRef.current?.id === run.convId;
        showInAppNotification({
          icon: chatIcon,
          title:
            run.status === "error"
              ? t("notifications.replyFailed")
              : t("notifications.replyReady"),
          description,
          ...(canOpen
            ? {
                actionIcon: nextIcon,
                onPress: () => {
                  closeOverlays();
                  if (settingsDrawerVisibleRef.current) closeSettings();
                  setSamplerMode(false);
                  if (activeConversationRef.current?.id === run.convId) return;
                  if (!run.persist) return;
                  DB.getConversations().then((convs) => {
                    const target = convs.find((c) => c.id === run.convId);
                    if (target) selectConversationRef.current?.(target);
                  });
                },
              }
            : {}),
        });
      }

      if (activeConversationRef.current?.id !== run.convId) return;

      if (run.status === "streaming") {
        if (generatingConvIdRef.current !== run.convId) {
          setGeneratingConvId(run.convId);
          generatingConvIdRef.current = run.convId;
        }
        //the spinner needs this even when the conversation did not change
        if (streamingMsgIdRef.current !== run.msgId)
          setStreamingMessageId(run.msgId);
        streamingContentRef.current = run.content;

        //coalesce tokens into one frame update
        if (streamRafRef.current === null) {
          const msgId = run.msgId;
          streamRafRef.current = requestAnimationFrame(() => {
            streamRafRef.current = null;
            const latest = streamingContentRef.current;
            setMessages((prev) =>
              prev.some((m) => m.id === msgId)
                ? prev.map((m) =>
                    m.id === msgId ? { ...m, content: latest } : m,
                  )
                : prev,
            );
          });
        }
        return;
      }

      if (streamRafRef.current !== null) {
        cancelAnimationFrame(streamRafRef.current);
        streamRafRef.current = null;
      }
      //the queue clears its own state once it drains
      if (isProcessingRef.current) return;
      setGeneratingConvId(null);
      generatingConvIdRef.current = null;
      setStreamingMessageId(null);
      //incognito runs have no db row to read back
      if (run.persist) DB.getMessages(run.convId).then(setMessages);
    });
  }, [setStreamingMessageId, closeOverlays, closeSettings, t]);

  const pendingDeletesRef = useRef<Map<string, () => Promise<void>>>(new Map());
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") return;
      const commits = Array.from(pendingDeletesRef.current.values());
      pendingDeletesRef.current.clear();
      commits.forEach((commit) => {
        commit().catch((e) => console.warn("Pending delete failed", e));
      });
    });
    return () => sub.remove();
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const convs = await DB.getConversations();
      const pending = pendingDeletesRef.current;
      setConversations(
        pending.size > 0 ? convs.filter((c) => !pending.has(c.id)) : convs,
      );
    } catch (e) {
      //read failure never aborts task
      console.warn("Failed to load conversations", e);
    }
  }, []);

  //init database and settings on mount
  useEffect(() => {
    const init = async () => {
      try {
        await DB.init();
      } catch {
        //no db, show real error
        setDbFailed(true);
        return;
      }
      loadConversations();
      //warm cached location if granted
      LocationService.hasPermission().then((granted) => {
        if (granted) LocationService.refresh().catch(() => {});
      });
      //load and apply settings
      try {
        await Settings.init();
        await loadPlatformFeatures();
        const s = migrateModelSources(await Settings.load());
        //defer heavy integrity scan after startup
        if (!s.dataWarningDismissed) {
          setTimeout(() => {
            DB.detectDataIssues()
              .then((hasIssues) => {
                if (hasIssues) setShowDataWarning(true);
              })
              .catch(() => {});
          }, 3000);
        }
        //arms background sync at launch
        CloudSync.init().catch((e) =>
          console.warn("Could not start cloud sync:", e),
        );
        await HubSync.init().catch((e) =>
          console.warn("Could not start hub sync:", e),
        );
        await PluginRegistry.init();
        await PluginRegistry.loadAll();
        //mcp tools register as servers connect
        McpService.init()
          .then(() => McpService.connectAll())
          .catch((e) => console.warn("Could not connect MCP servers:", e));

        //onboarding flow is native/desktop only, browser web skips straight to the app
        //before onboarding so fresh installs skip it
        takeReleaseNotes(!s.hasSeenOnboarding)
          .then(setReleaseNotes)
          .catch((e) => console.warn("Could not load release notes:", e));
        if (isTauri) {
          //no overlay window pushes it
          if (isAppStore) pushDesktopOverlayConfig(s);
          applyLaunchAtStartupDefault().catch((e) =>
            console.warn("Could not set launch at startup:", e),
          );
          getAvailableUpdate()
            .then((release) => release && promptUpdate(release))
            .catch((e) => console.warn("Could not check for updates:", e));
        }
        if (!s.hasSeenOnboarding && !isBrowserWeb) {
          router.replace("/onboarding");
          return;
        }

        setUserName(s.name);
        setUserInstruction(s.instruction);
        if (s.ollamaModel) {
          setSelectedModel(s.ollamaModel);
        }
        setAiService(s.aiService);
        setOllamaUrl(s.ollamaUrl);
        setSpeakerEnabled(s.speaker);
        setAlwaysWhisper(s.alwaysWhisper);
        setShowTechnicalDetails(s.showTechnicalDetails);
        setEditAiEnabled(s.editAiMessages);
        const tuning = getOllamaTuning(s.ollamaUrl);
        AIModule.configure(s.ollamaUrl, tuning.contextLength, tuning.keepAlive);
        AIModule.setMode(s.aiService);
        //model name comes from the catalog
        await Promise.all([
          hydrateLlamaCatalog(),
          hydrateLegacyLiteRTModels(),
        ]);
        STT.setLanguage(s.whisperLanguage);
      } catch (e) {
        console.warn("Failed to load settings at boot", e);
      }

      setDbReady(true);
    };
    init();
  }, [loadConversations, router, promptUpdate]);

  //fetch model capabilities when selectedModel changes
  useEffect(() => {
    const fetchCapabilities = async () => {
      if (selectedModel) {
        const caps = await AIModule.getModelCapabilities(selectedModel);
        setModelCapabilities(caps);
      } else {
        setModelCapabilities([]);
      }
    };
    fetchCapabilities();
  }, [selectedModel, aiService, ollamaUrl, capsRevision]);

  //leaving the app silences the voice
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") TTS.stop();
    });
    return () => {
      sub.remove();
      TTS.stop();
    };
  }, []);

  //switching chats silences the voice
  const prevConvIdRef = useRef<string | null>(null);
  useEffect(() => {
    const id = activeConversation?.id ?? null;
    if (prevConvIdRef.current && prevConvIdRef.current !== id) TTS.stop();
    prevConvIdRef.current = id;
  }, [activeConversation?.id]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      //overlay resume is not app resume
      if (nextAppState === "active" && dbReady && !OverlayPresence.isShown()) {
        loadConversations();
        if (
          activeConversationRef.current &&
          activeConversationRef.current.id !== sharedPreviewIdRef.current
        ) {
          DB.getMessages(activeConversationRef.current.id).then((msgs) => {
            // keep streaming content if generating
            if (
              generatingConvIdRef.current ===
                activeConversationRef.current?.id &&
              streamingMsgIdRef.current
            ) {
              const patched = msgs.map((m) =>
                m.id === streamingMsgIdRef.current
                  ? { ...m, content: streamingContentRef.current || "…" }
                  : m,
              );
              setMessages(patched);
            } else {
              setMessages(msgs);
            }
          });
        }
      }
    });

    return () => {
      subscription.remove();
    };
  }, [dbReady, loadConversations]);

  //refresh conversation list on any db change (including cloud merges)
  useEffect(() => {
    if (!dbReady) return;
    //one reload per write burst
    let reloadTimer: ReturnType<typeof setTimeout> | null = null;
    let reloadAfterOverlay = false;
    const scheduleReload = () => {
      //hidden list rerender stalls overlay
      if (OverlayPresence.isShown()) {
        reloadAfterOverlay = true;
        return;
      }
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(loadConversations, 300);
    };

    const conversationsSub = DeviceEventEmitter.addListener(
      AppEvents.conversationsChanged,
      scheduleReload,
    );
    const overlaySub = DeviceEventEmitter.addListener(
      AppEvents.overlayVisibility,
      (shown: boolean) => {
        if (shown || !reloadAfterOverlay) return;
        reloadAfterOverlay = false;
        scheduleReload();
      },
    );
    //sync ai service on change
    const applyCachedSettings = () => {
      const cached = Settings.getCached();
      //another device may switch the model
      if (cached.ollamaModel || cached.aiService === "llama") {
        setSelectedModel(cached.ollamaModel);
      }
      setSpeakerEnabled(cached.speaker);
      setAlwaysWhisper(cached.alwaysWhisper);
      setAiService(cached.aiService);
      setOllamaUrl(cached.ollamaUrl);
      setUserName(cached.name);
      setShowTechnicalDetails(cached.showTechnicalDetails);
      setEditAiEnabled(cached.editAiMessages);
      setCapsRevision((r) => r + 1);
    };
    const settingsSub = DeviceEventEmitter.addListener(
      AppEvents.settingsChanged,
      applyCachedSettings,
    );
    const settingsSyncedSub = DeviceEventEmitter.addListener(
      AppEvents.settingsSynced,
      () => {
        applyCachedSettings();
        const cached = Settings.getCached();
        const tuning = getOllamaTuning(cached.ollamaUrl);
        AIModule.configure(cached.ollamaUrl, tuning.contextLength, tuning.keepAlive);
        AIModule.setMode(cached.aiService);
      },
    );
    const modelSelectorSub = DeviceEventEmitter.addListener(
      AppEvents.openModelSelector,
      () => {
        openDrawerSafely(() => setModelSelectorVisible(true));
      },
    );
    const openSettingsSub = DeviceEventEmitter.addListener(
      AppEvents.openSettings,
      (subPage?: SettingsTarget) => {
        setSettingsInitialSubPage(subPage ?? "main");
        openDrawerSafely(() => setSettingsDrawerVisible(true));
      },
    );
    const openSamplerSub = DeviceEventEmitter.addListener(
      AppEvents.openSampler,
      () => {
        closeOverlays();
        if (settingsDrawerVisibleRef.current) closeSettings();
        setSamplerMode(true);
      },
    );
    const codePreviewSub = DeviceEventEmitter.addListener(
      AppEvents.openCodePreview,
      setPreviewCode,
    );
    const imagePreviewSub = DeviceEventEmitter.addListener(
      AppEvents.openImagePreview,
      setPreviewImage,
    );
    const hubUpdateSub = DeviceEventEmitter.addListener(
      AppEvents.hubUpdateAvailable,
      setHubUpdate,
    );
    //overlay writes from another window
    const overlayClosed = isTauri
      ? import("@tauri-apps/api/event").then(({ listen }) =>
          listen("overlay-closed", scheduleReload),
        )
      : null;

    return () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      overlayClosed?.then((un) => un());
      conversationsSub.remove();
      overlaySub.remove();
      settingsSub.remove();
      settingsSyncedSub.remove();
      modelSelectorSub.remove();
      openSettingsSub.remove();
      openSamplerSub.remove();
      codePreviewSub.remove();
      imagePreviewSub.remove();
      hubUpdateSub.remove();
    };
  }, [dbReady, loadConversations, openDrawerSafely, closeOverlays, closeSettings]);

  //load messages when a conversation is selected
  const selectConversation = useCallback(async (conv: Conversation) => {
    if (liveOpenRef.current) {
      setLiveLockedVisible(true);
      return;
    }
    setActiveConversation(conv);
    const msgs = await DB.getMessages(conv.id);

    //back to the level of the last reply
    const lastThinking = [...msgs].reverse().find((m) => m.metrics?.thinking)
      ?.metrics?.thinking;
    if (
      lastThinking === "none" ||
      lastThinking === "low" ||
      lastThinking === "high"
    ) {
      setSelectedReflection(lastThinking);
    }

    if (generatingConvIdRef.current === conv.id && streamingMsgIdRef.current) {
      const patched = msgs.map((m) =>
        m.id === streamingMsgIdRef.current
          ? { ...m, content: streamingContentRef.current || "…" }
          : m,
      );
      setMessages(patched);
    } else {
      setMessages(msgs);
    }
  }, []);

  useEffect(() => {
    selectConversationRef.current = selectConversation;
  }, [selectConversation]);

  //start new empty conversation
  const startNewConversation = useCallback(() => {
    if (liveOpenRef.current) closeLive();
    setActiveConversation(null);
    setMessages([]);
  }, [closeLive]);

  //desktop shells open settings in their own os window instead of the drawer
  const settingsWindowOpenRef = useRef(false);
  useEffect(() => {
    if (!settingsInWindow || !settingsDrawerVisible) return;
    settingsWindowOpenRef.current = true;
    openSettingsWindow(settingsInitialSubPage, hubPairLink).catch((e) =>
      console.warn("Could not open the settings window:", e),
    );
    /* eslint-disable react-hooks/set-state-in-effect -- the window replaces the drawer */
    setSettingsDrawerVisible(false);
    setSettingsInitialSubPage("main");
    setHubPairLink(null);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [settingsDrawerVisible, settingsInitialSubPage, hubPairLink]);

  useEffect(() => {
    if (!settingsInWindow) return;
    let cancelled = false;
    let stop: (() => void) | undefined;
    watchSettingsWindow(
      () => settingsWindowOpenRef.current,
      () => {
        settingsWindowOpenRef.current = false;
        closeSettings();
      },
      () => {
        loadConversations();
        startNewConversation();
      },
    ).then((unlisten) => {
      if (cancelled) unlisten();
      else stop = unlisten;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [closeSettings, loadConversations, startNewConversation]);

  //stable ref keeps drawer rows memoized
  const closeConversationsDrawer = useCallback(() => {
    if (!isDesktop) setDrawerVisible(false);
  }, [isDesktop]);

  //defer upload until accepted
  const askToShareConversation = useCallback((conv: Conversation) => {
    setShareNotice({ kind: "confirm", conv });
  }, []);

  //encrypt, upload, return link
  const createShareLink = useCallback(
    async (conv: Conversation) => {
      setShareNotice({ kind: "creating" });
      try {
        const msgs = await DB.getMessages(conv.id);
        if (msgs.length === 0) {
          setShareNotice({ kind: "error", message: t("share.error.empty") });
          return;
        }
        const link = await shareConversation(conv, msgs);
        //native has share sheet, web needs display
        if (Platform.OS === "web") {
          setShareNotice({ kind: "link", link });
          return;
        }
        setShareNotice(null);
        //android share only reads message
        await Share.share(
          Platform.OS === "ios" ? { url: link } : { message: link },
        );
      } catch (e: any) {
        setShareNotice({
          kind: "error",
          message: e?.message || t("share.error.create"),
        });
      }
    },
    [t],
  );

  //decrypt shared convo, no db write yet
  const openSharedConversation = useCallback(
    async (pasteId: string, secret: string) => {
      tryOpenSharedInApp(pasteId, secret);
      setShareNotice({ kind: "opening" });
      try {
        const { conversation, messages: sharedMessages } =
          await fetchSharedConversation(pasteId, secret);
        setSharedPreviewId(conversation.id);
        setActiveConversation(conversation);
        setMessages(sharedMessages);
        //warn upfront instead of a footer
        setShareNotice({ kind: "untrusted" });
        clearShareFromUrl();
      } catch (e: any) {
        setShareNotice({
          kind: "error",
          message: e?.message || t("share.error.open"),
        });
      } finally {
        setPendingSharedLink(false);
      }
    },
    [t],
  );

  const saveSharedConversation = useCallback(async () => {
    if (!activeConversation || activeConversation.id !== sharedPreviewId)
      return;
    await DB.replaceConversationWithMessages(activeConversation, messages);
    setSharedPreviewId(null);
    await loadConversations();
  }, [activeConversation, sharedPreviewId, messages, loadConversations]);

  //handle deeplinks (cold + warm start, mobile + tauri)
  const pendingDeepLinkRef = useRef<DeepLinkRoute | null>(null);
  const initialLinkHandledRef = useRef(false);
  useEffect(() => {
    let cancelled = false;
    const apply = (route: DeepLinkRoute) => {
      if (route.type === "unknown") return;
      closeOverlays();
      //keep settings for its own routes
      if (route.type !== "settings" && route.type !== "hub-pair") {
        if (settingsDrawerVisibleRef.current) closeSettings();
        setSamplerMode(false);
      }
      if (route.type === "new-chat") {
        startNewConversation();
      } else if (route.type === "camera") {
        //photo goes to the new chat
        startNewConversation();
        attachmentsRef.current.openCamera();
      } else if (route.type === "shared") {
        openSharedConversation(route.pasteId, route.secret);
      } else if (route.type === "conversation") {
        if (!dbReady) {
          pendingDeepLinkRef.current = route;
          return;
        }
        DB.getConversations().then((convs) => {
          if (cancelled) return;
          const target = convs.find((c) => c.id === route.convId);
          if (target) selectConversation(target);
        });
      } else if (route.type === "settings") {
        openDrawerSafely(() => {
          setSettingsInitialSubPage("main");
          setSettingsDrawerVisible(true);
        });
      } else if (route.type === "hub-pair") {
        //sampler screen confirms the pairing link
        setSamplerMode(true);
        setHubPairLink(route.link);
      }
    };
    getInitialDeepLink().then((route) => {
      if (cancelled) return;
      if (!route || route.type !== "shared") setPendingSharedLink(false);
      if (!route) return;
      //cold link applies once across re-runs
      if (initialLinkHandledRef.current) return;
      initialLinkHandledRef.current = true;
      apply(route);
    });
    const unsubscribe = subscribeToDeepLinks(apply);
    //a finished background generation opens its conversation
    const drainNotification = () => {
      takePendingNotificationConvId().then((convId) => {
        if (!cancelled && convId) apply({ type: "conversation", convId });
      });
    };
    const unsubscribeNotification =
      subscribeToNotificationPress(drainNotification);
    //a tap from the background may land before or after the app is back
    const resumeSub = AppState.addEventListener("change", (state) => {
      if (state === "active") drainNotification();
    });
    drainNotification();
    return () => {
      cancelled = true;
      unsubscribe();
      unsubscribeNotification();
      resumeSub.remove();
    };
  }, [
    dbReady,
    selectConversation,
    startNewConversation,
    openSharedConversation,
    openDrawerSafely,
    closeOverlays,
    closeSettings,
  ]);

  //apply pending conversation deeplink once the db is ready
  useEffect(() => {
    if (!dbReady) return;
    const route = pendingDeepLinkRef.current;
    if (route?.type === "conversation") {
      pendingDeepLinkRef.current = null;
      DB.getConversations().then((convs) => {
        const target = convs.find((c) => c.id === route.convId);
        if (target) selectConversation(target);
      });
    }
  }, [dbReady, selectConversation]);

  //open a new chat when the home screen shortcut is pressed
  useQuickActionCallback((action) => {
    if (action.id === NEW_CHAT_ACTION_ID) {
      startNewConversation();
    }
  });

  //populate composer with incoming shared items
  useEffect(() => {
    if (!hasShareIntent) return;

    let sharedText = "";
    if (shareIntent.text && shareIntent.webUrl) {
      sharedText = shareIntent.text.includes(shareIntent.webUrl)
        ? shareIntent.text
        : `${shareIntent.text}\n${shareIntent.webUrl}`;
    } else if (shareIntent.text) {
      sharedText = shareIntent.text;
    } else if (shareIntent.webUrl) {
      sharedText = shareIntent.webUrl;
    }

    if (sharedText.trim()) {
      if (chatBarRef.current) {
        chatBarRef.current.appendText(sharedText.trim());
        chatBarRef.current.focus();
      } else {
        pendingShareTextRef.current = sharedText.trim();
      }
    }

    if (shareIntent.files && shareIntent.files.length > 0) {
      attachmentsRef.current.addSharedFiles(
        shareIntent.files.map((f) => ({
          path: f.path,
          fileName: f.fileName,
          mimeType: f.mimeType,
        })),
      );
    }

    //close overlay sheets on incoming share
    setSettingsDrawerVisible(false);
    setDrawerVisible(false);
    setConversationSearchVisible(false);
    setOptionsConversation(null);
    setSamplerMode(false);

    resetShareIntent();
  }, [hasShareIntent, shareIntent, resetShareIntent]);

  //flush pending shared text after mount
  useEffect(() => {
    if (pendingShareTextRef.current && chatBarRef.current) {
      chatBarRef.current.appendText(pendingShareTextRef.current);
      chatBarRef.current.focus();
      pendingShareTextRef.current = null;
    }
  });

  //toggle pin conversation
  const togglePinConversation = useCallback(
    async (convId: string, pinned: boolean) => {
      await DB.togglePinConversation(convId, pinned);
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId ? { ...c, pinned: pinned ? 1 : 0 } : c,
        ),
      );
      if (activeConversation?.id === convId) {
        setActiveConversation((prev) =>
          prev ? { ...prev, pinned: pinned ? 1 : 0 } : prev,
        );
      }
    },
    [activeConversation],
  );

  //rename conversation
  const renameConversation = useCallback(
    async (convId: string, name: string) => {
      await DB.renameConversation(convId, name);
      const now = Date.now();
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId ? { ...c, name, updatedAt: now } : c,
        ),
      );
      if (activeConversation?.id === convId) {
        setActiveConversation((prev) =>
          prev ? { ...prev, name, updatedAt: now } : prev,
        );
      }
    },
    [activeConversation],
  );

  //delete conversation with undo window before committing
  const deleteConversation = useCallback(
    async (convId: string) => {
      if (pendingDeletesRef.current.has(convId)) return;
      const target = conversations.find((c) => c.id === convId);
      const wasActive = activeConversation?.id === convId;
      if (!target) {
        await DB.deleteConversation(convId);
        setConversations((prev) => prev.filter((c) => c.id !== convId));
        if (wasActive) startNewConversation();
        showInAppNotification({
          icon: deleteIcon,
          title: t("notifications.conversationDeleted"),
        });
        return;
      }
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (wasActive) startNewConversation();
      const commit = async () => {
        await DB.deleteConversation(convId);
      };
      pendingDeletesRef.current.set(convId, commit);
      showInAppNotification({
        icon: deleteIcon,
        title: t("notifications.conversationDeleted"),
        description: target.name || undefined,
        actionIcon: returnIcon,
        onPress: () => {
          if (!pendingDeletesRef.current.delete(convId)) return;
          setConversations((prev) =>
            prev.some((c) => c.id === convId)
              ? prev
              : [...prev, target].sort(
                  (a, b) =>
                    Number(!!b.pinned) - Number(!!a.pinned) ||
                    b.updatedAt - a.updatedAt,
                ),
          );
          if (wasActive) selectConversationRef.current?.(target);
        },
        onDismiss: () => {
          if (!pendingDeletesRef.current.delete(convId)) return;
          commit().catch((e) => console.warn("Failed to delete conversation", e));
        },
      });
    },
    [activeConversation, conversations, startNewConversation, t],
  );

  //batch delete with undo window
  const deleteConversations = useCallback(
    async (convIds: string[]) => {
      const uniqueIds = Array.from(new Set(convIds)).filter(
        (id) => !pendingDeletesRef.current.has(id),
      );
      if (uniqueIds.length === 0) return;
      if (uniqueIds.length === 1) {
        await deleteConversation(uniqueIds[0]);
        return;
      }
      const idSet = new Set(uniqueIds);
      const targets = conversations.filter((c) => idSet.has(c.id));
      const activeTarget =
        activeConversation && idSet.has(activeConversation.id)
          ? (targets.find((c) => c.id === activeConversation.id) ?? null)
          : null;
      const batchKey = `batch:${Date.now()}:${uniqueIds[0]}`;
      setConversations((prev) => prev.filter((c) => !idSet.has(c.id)));
      if (activeTarget) startNewConversation();
      const commit = async () => {
        await DB.deleteConversations(uniqueIds);
      };
      pendingDeletesRef.current.set(batchKey, commit);
      showInAppNotification({
        icon: deleteIcon,
        title: t("notifications.conversationsDeleted", {
          count: uniqueIds.length,
        }),
        actionIcon: returnIcon,
        onPress: () => {
          if (!pendingDeletesRef.current.delete(batchKey)) return;
          setConversations((prev) => {
            const existing = new Set(prev.map((c) => c.id));
            const restored = targets.filter((c) => !existing.has(c.id));
            if (restored.length === 0) return prev;
            return [...prev, ...restored].sort(
              (a, b) =>
                Number(!!b.pinned) - Number(!!a.pinned) ||
                b.updatedAt - a.updatedAt,
            );
          });
          if (activeTarget) selectConversationRef.current?.(activeTarget);
        },
        onDismiss: () => {
          if (!pendingDeletesRef.current.delete(batchKey)) return;
          commit().catch((e) =>
            console.warn("Failed to delete conversations", e),
          );
        },
      });
    },
    [
      activeConversation,
      conversations,
      deleteConversation,
      startNewConversation,
      t,
    ],
  );

  //generate title from first message
  const generateTitle = useCallback(
    async (convId: string, userMessage: string, images?: string[]) => {
      if (!Settings.getCached().quickFlowEnabled) return;
      try {
        let title = "";
        //title prompt only needs doc names
        const { names, text } = splitDocumentBlocks(userMessage);
        const summarized =
          names.length > 0 ? `${names.join(", ")}\n${text}` : text;
        await AIModule.sendOn(
          resolveQuickFlow(selectedModel),
          SYSTEM_PROMPTS.SUMMARIZE,
          [{ role: "user", content: summarized, images }],
          (chunk) => {
            title += chunk;
          },
          undefined,
          { think: false },
        );
        const cleaned = title.trim();
        if (cleaned.length > 0) {
          await DB.renameConversation(convId, cleaned);
          setConversations((prev) =>
            prev.map((c) => (c.id === convId ? { ...c, name: cleaned } : c)),
          );
          setActiveConversation((prev) =>
            prev && prev.id === convId ? { ...prev, name: cleaned } : prev,
          );
        }
      } catch (e) {
        //best-effort title keep on failure
        console.warn("Title generation skipped:", (e as any)?.message ?? e);
      }
    },
    [selectedModel],
  );

  //legacy models need redownload
  const blockIfLegacyModel = useCallback(() => {
    if (
      aiService === "llama" &&
      selectedModel &&
      isLegacyLiteRTModel(selectedModel)
    ) {
      Keyboard.dismiss();
      setLegacyModelModal(selectedModel);
      return true;
    }
    return false;
  }, [aiService, selectedModel]);

  //send a message — creates conversation on first send
  const handleSend = useCallback(
    async (text: string, images?: string[], viaVoice?: boolean) => {
      if (!dbReady && !incognitoMode) return;
      if (blockIfLegacyModel()) return;

      let conv = activeConversation;
      let isFirstMessage = false;
      const isIncognitoTask = conv
        ? conv.id.startsWith("incognito_")
        : incognitoMode;

      //create conversation if this is the first message
      if (!conv) {
        isFirstMessage = true;
        const name = text.length > 30 ? text.slice(0, 30) + "…" : text;
        if (isIncognitoTask) {
          conv = {
            id: "incognito_" + Date.now(),
            name,
            model: selectedModel || "unknown",
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
        } else {
          conv = await DB.createConversation(selectedModel || "unknown", name);
        }
      }

      //save user message immediately
      let userMsg: Message;
      if (isIncognitoTask) {
        userMsg = {
          id:
            "msg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
          conversationId: conv.id,
          role: "user",
          content: text,
          createdAt: Date.now(),
        };
      } else {
        userMsg = await DB.addMessage(conv.id, "user", text, images);
      }

      //attach images to incognito message as well if needed
      if (images && images.length > 0) {
        userMsg.images = images;
      }

      //build history for this task
      const taskHistory = messagesRef.current
        .filter((m) => m.content !== "…")
        .map((m) => ({ role: m.role, content: m.content, images: m.images }));
      taskHistory.push({ role: "user", content: text, images });

      const taskSelectedModel = selectedModel;
      const taskSystemPrompt = buildSystemPrompt(
        selectedModel,
        userInstruction,
        screenContextSegment(messagesRef.current),
      );
      const taskReflection = selectedReflection;
      const taskConv = conv;

      //create empty assistant message for streaming immediately
      let assistantMsg: Message;
      if (isIncognitoTask) {
        assistantMsg = {
          id:
            "msg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
          conversationId: conv.id,
          role: "assistant",
          content: "…",
          createdAt: Date.now(),
        };
      } else {
        assistantMsg = await DB.addMessage(conv.id, "assistant", "…");
      }

      //the chat opens with its question already in
      if (isFirstMessage) {
        if (!isIncognitoTask) setConversations((prev) => [taskConv, ...prev]);
        setActiveConversation(taskConv);
      }

      //both land together, so the view moves once on send
      if (isFirstMessage || activeConversationRef.current?.id === conv.id) {
        setMessages((prev) => [...prev, userMsg, assistantMsg]);
      }

      const task = async () => {
        setGeneratingConvId(taskConv.id);
        generatingConvIdRef.current = taskConv.id;

        setStreamingMessageId(assistantMsg.id);
        streamingContentRef.current = "";

        //speak voice replies as they stream
        const finishSpeech =
          viaVoice && Settings.getCached().autoSpeak
            ? speakReplyLive(assistantMsg.id)
            : null;
        const run = await GenerationService.start({
          convId: taskConv.id,
          msgId: assistantMsg.id,
          prompt: text,
          model: taskSelectedModel,
          systemPrompt: taskSystemPrompt,
          history: taskHistory,
          think: taskReflection === "none" ? false : taskReflection,
          persist: !isIncognitoTask,
          noModelMessage: t("chat.noModel"),
        });
        finishSpeech?.(run);

        const isError = run.status === "error";
        const isAborted = run.status === "aborted";
        streamingContentRef.current = run.content;
        showAssistantContent(assistantMsg.id, taskConv.id, run.content);
        if (activeConversationRef.current?.id === taskConv.id) {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMsg.id
                ? {
                    ...msg,
                    sources: run.sources ?? msg.sources,
                    metrics: run.metrics ?? msg.metrics,
                  }
                : msg,
            ),
          );
        }
        //refresh conversation list (updatedAt changed)
        if (!isIncognitoTask && !isError) await loadConversations();

        //generate AI title for new conversations
        if (isFirstMessage && !isIncognitoTask && !isError) {
          generateTitle(taskConv.id, text, images);
        }

        //propose follow-ups once the reply landed whole
        if (!isError && !isAborted && taskSelectedModel) {
          generateSuggestions({
            model: taskSelectedModel,
            userMessage: text,
            assistantMessage: streamingContentRef.current,
            //show each pill once complete
            onPartial: (items) =>
              setSuggestions(taskConv.id, { msgId: assistantMsg.id, items }),
          }).then((items) => {
            if (items.length > 0)
              setSuggestions(taskConv.id, { msgId: assistantMsg.id, items });
          });
        }
      };

      requestQueueRef.current.push({
        convId: conv.id,
        task,
        assistantMsgId: assistantMsg.id,
        isIncognito: isIncognitoTask,
      });
      setPendingConvIds([...requestQueueRef.current.map((i) => i.convId)]);
      setPendingMsgIds(requestQueueRef.current.map((i) => i.assistantMsgId));
      processQueue().catch((e) => console.error("Queue processing failed:", e));
    },
    //processQueue is recreated every render, keeping it out avoids churn
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      dbReady,
      incognitoMode,
      activeConversation,
      selectedModel,
      selectedReflection,
      generateTitle,
      userInstruction,
      aiService,
      ollamaUrl,
      blockIfLegacyModel,
    ],
  );

  //switch active provider or server
  const handleServiceChange = useCallback((service: string, url: string) => {
    setAiService(service);
    setOllamaUrl(url);
    //atomic pair, no half-saved state
    Settings.setMany({ aiService: service, ollamaUrl: url });
    AIModule.setMode(service);
    if (url) {
      const tuning = getOllamaTuning(url);
      AIModule.configure(url, tuning.contextLength, tuning.keepAlive);
    }
  }, []);

  //use remote model unless local forced
  //native transcript used instead of whisper
  const handleTranscribe = useCallback(
    async (
      wavBuffer: ArrayBuffer,
      localFallback?: string | null,
    ): Promise<string | null> => {
      const useRemote =
        !alwaysWhisper && modelCapabilities.includes("audio") && selectedModel;

      const transcribeLocally = async () => {
        if (localFallback !== undefined) return localFallback;
        if (!WhisperSTT.isAvailable()) {
          const modelName = Settings.getCached().whisperModel || "base";
          if (
            modelName !== "none" &&
            (await WhisperSTT.isModelInstalled(modelName))
          ) {
            await WhisperSTT.init(modelName);
          }
        }
        if (WhisperSTT.isAvailable()) {
          return WhisperSTT.transcribeData(wavBuffer);
        }
        console.error(
          "Whisper fallback failed because Whisper is not initialized or installed.",
        );
        return null;
      };

      if (!useRemote) {
        return transcribeLocally();
      }
      try {
        //encode wav as data uri
        const base64Audio =
          "data:audio/wav;base64," + arrayBufferToBase64(wavBuffer);

        //send to remote model with TRANSCRIBE prompt
        let transcription = "";
        await AIModule.sendMessage(
          selectedModel,
          SYSTEM_PROMPTS.TRANSCRIBE,
          [
            {
              role: "user",
              content: "Transcribe this audio.",
              images: [base64Audio],
            },
          ],
          (chunk) => {
            transcription += chunk;
          },
          undefined,
          { think: false },
        );
        return transcription.trim() || null;
      } catch (e) {
        console.error("Remote transcription failed, falling back to local:", e);
        return transcribeLocally();
      }
    },
    [alwaysWhisper, modelCapabilities, selectedModel],
  );

  const handleRegenerate = useCallback(
    async (aiMessageId: string) => {
      if (!activeConversation) return;
      if (blockIfLegacyModel()) return;

      if (generatingConvId === activeConversation.id) {
        GenerationService.stop(activeConversation.id);
      }
      //queued replies get deleted below
      requestQueueRef.current = requestQueueRef.current.filter(
        (i) => i.convId !== activeConversation.id,
      );
      setPendingConvIds([...requestQueueRef.current.map((i) => i.convId)]);
      setPendingMsgIds(requestQueueRef.current.map((i) => i.assistantMsgId));

      const msgIndex = messagesRef.current.findIndex(
        (m) => m.id === aiMessageId,
      );
      if (msgIndex === -1) return;

      const historyUpToHere = messagesRef.current.slice(0, msgIndex);
      const taskHistory = historyUpToHere
        .filter((m) => m.content !== "…")
        .map((m) => ({ role: m.role, content: m.content, images: m.images }));

      const messagesToDelete = messagesRef.current.slice(msgIndex);

      if (!incognitoMode) {
        for (const m of messagesToDelete) {
          await DB.deleteMessage(m.id);
        }
      }
      setMessages([...historyUpToHere]);

      const taskSelectedModel = selectedModel;
      const taskSystemPrompt = buildSystemPrompt(
        selectedModel,
        userInstruction,
        screenContextSegment(historyUpToHere),
      );
      const taskReflection = selectedReflection;
      const taskConv = activeConversation;
      const isIncognitoTask = taskConv.id.startsWith("incognito_");

      let assistantMsg: Message;
      if (isIncognitoTask) {
        assistantMsg = {
          id:
            "msg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
          conversationId: taskConv.id,
          role: "assistant",
          content: "…",
          createdAt: Date.now(),
        };
      } else {
        assistantMsg = await DB.addMessage(taskConv.id, "assistant", "…");
      }

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== aiMessageId),
        assistantMsg,
      ]);

      const task = async () => {
        setGeneratingConvId(taskConv.id);
        generatingConvIdRef.current = taskConv.id;
        setStreamingMessageId(assistantMsg.id);
        streamingContentRef.current = "";

        //the reply changed, so do the follow-ups
        const lastUser = [...taskHistory]
          .reverse()
          .find((m) => m.role === "user");

        const run = await GenerationService.start({
          convId: taskConv.id,
          msgId: assistantMsg.id,
          prompt: lastUser?.content ?? "",
          model: taskSelectedModel,
          systemPrompt: taskSystemPrompt,
          history: taskHistory,
          think: taskReflection === "none" ? false : taskReflection,
          persist: !isIncognitoTask,
          noModelMessage: t("chat.noModel"),
        });

        const isError = run.status === "error";
        const isAborted = run.status === "aborted";
        streamingContentRef.current = run.content;
        showAssistantContent(assistantMsg.id, taskConv.id, run.content);
        if (activeConversationRef.current?.id === taskConv.id) {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMsg.id
                ? {
                    ...msg,
                    sources: run.sources ?? msg.sources,
                    metrics: run.metrics ?? msg.metrics,
                  }
                : msg,
            ),
          );
        }
        if (!isIncognitoTask && !isError) await loadConversations();
        if (!isError && !isAborted && taskSelectedModel && lastUser) {
          generateSuggestions({
            model: taskSelectedModel,
            userMessage: lastUser.content,
            assistantMessage: streamingContentRef.current,
            //show each pill once complete
            onPartial: (items) =>
              setSuggestions(taskConv.id, { msgId: assistantMsg.id, items }),
          }).then((items) => {
            if (items.length > 0)
              setSuggestions(taskConv.id, { msgId: assistantMsg.id, items });
          });
        }
      };

      requestQueueRef.current.push({
        convId: taskConv.id,
        task,
        assistantMsgId: assistantMsg.id,
        isIncognito: isIncognitoTask,
      });
      setPendingConvIds([...requestQueueRef.current.map((i) => i.convId)]);
      setPendingMsgIds(requestQueueRef.current.map((i) => i.assistantMsgId));
      processQueue().catch((e) => console.error("Queue processing failed:", e));

      //processQueue is recreated every render, keeping it out avoids churn
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [
      activeConversation,
      generatingConvId,
      incognitoMode,
      selectedModel,
      ollamaUrl,
      aiService,
      userInstruction,
      selectedReflection,
      blockIfLegacyModel,
    ],
  );

  const handleEditStart = useCallback(
    (item: Message) => {
      if (editSession) return;
      //live or queued reply owns composer
      if (
        generatingConvId === activeConversation?.id ||
        pendingConvIds.includes(activeConversation?.id ?? "")
      )
        return;
      if (item.content === "…") return;
      setEditSession({
        messageId: item.id,
        role: item.role,
        text: item.content,
        images: item.images,
      });
    },
    [editSession, generatingConvId, pendingConvIds, activeConversation],
  );

  const handleEditCancel = useCallback(() => {
    //nothing written cancel just closes
    setEditSession(null);
  }, []);

  const confirmEdit = useCallback(
    async (text: string, images?: string[]) => {
      const session = editSession;
      const conv = activeConversation;
      if (!session || !conv) return;
      if (!dbReady && !conv.id.startsWith("incognito_")) return;
      if (blockIfLegacyModel()) return;

      const msgIndex = messagesRef.current.findIndex(
        (m) => m.id === session.messageId,
      );
      if (msgIndex === -1) {
        setEditSession(null);
        return;
      }
      const original = messagesRef.current[msgIndex];

      //ai reply rewrites text only
      if (session.role === "assistant") {
        if (!incognitoMode)
          await DB.updateMessageContent(session.messageId, text);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === session.messageId ? { ...m, content: text } : m,
          ),
        );
        setEditSession(null);
        return;
      }

      //queued replies for this conv replaced
      requestQueueRef.current = requestQueueRef.current.filter(
        (i) => i.convId !== conv.id,
      );
      setPendingConvIds([...requestQueueRef.current.map((i) => i.convId)]);
      setPendingMsgIds(requestQueueRef.current.map((i) => i.assistantMsgId));

      const historyUpToHere = messagesRef.current.slice(0, msgIndex);
      const taskHistory = historyUpToHere
        .filter((m) => m.content !== "…")
        .map((m) => ({ role: m.role, content: m.content, images: m.images }));

      const messagesToDelete = messagesRef.current.slice(msgIndex);
      if (!incognitoMode) {
        for (const m of messagesToDelete) {
          await DB.deleteMessage(m.id);
        }
      }
      setMessages([...historyUpToHere]);

      //tray owns attachments while editing
      const newImages = images ?? original.images;
      const isIncognitoTask = conv.id.startsWith("incognito_");

      let userMsg: Message;
      if (isIncognitoTask) {
        userMsg = {
          id:
            "msg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
          conversationId: conv.id,
          role: "user",
          content: text,
          createdAt: Date.now(),
          images: newImages,
          screenContext: original.screenContext,
        };
      } else {
        userMsg = await DB.addMessage(
          conv.id,
          "user",
          text,
          newImages,
          original.screenContext,
        );
      }
      taskHistory.push({ role: "user", content: text, images: newImages });

      let assistantMsg: Message;
      if (isIncognitoTask) {
        assistantMsg = {
          id:
            "msg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
          conversationId: conv.id,
          role: "assistant",
          content: "…",
          createdAt: Date.now(),
        };
      } else {
        assistantMsg = await DB.addMessage(conv.id, "assistant", "…");
      }
      //both land together, so the view moves once on send
      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      setEditSession(null);

      const taskSelectedModel = selectedModel;
      const taskSystemPrompt = buildSystemPrompt(
        selectedModel,
        userInstruction,
        screenContextSegment(historyUpToHere),
      );
      const taskReflection = selectedReflection;
      const taskConv = conv;

      const task = async () => {
        setGeneratingConvId(taskConv.id);
        generatingConvIdRef.current = taskConv.id;
        setStreamingMessageId(assistantMsg.id);
        streamingContentRef.current = "";

        const run = await GenerationService.start({
          convId: taskConv.id,
          msgId: assistantMsg.id,
          prompt: text,
          model: taskSelectedModel,
          systemPrompt: taskSystemPrompt,
          history: taskHistory,
          think: taskReflection === "none" ? false : taskReflection,
          persist: !isIncognitoTask,
          noModelMessage: t("chat.noModel"),
        });

        const isError = run.status === "error";
        const isAborted = run.status === "aborted";
        streamingContentRef.current = run.content;
        showAssistantContent(assistantMsg.id, taskConv.id, run.content);
        if (activeConversationRef.current?.id === taskConv.id) {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMsg.id
                ? {
                    ...msg,
                    sources: run.sources ?? msg.sources,
                    metrics: run.metrics ?? msg.metrics,
                  }
                : msg,
            ),
          );
        }
        if (!isIncognitoTask && !isError) await loadConversations();
        if (!isError && !isAborted && taskSelectedModel) {
          generateSuggestions({
            model: taskSelectedModel,
            userMessage: text,
            assistantMessage: streamingContentRef.current,
            //show each pill once complete
            onPartial: (items) =>
              setSuggestions(taskConv.id, { msgId: assistantMsg.id, items }),
          }).then((items) => {
            if (items.length > 0)
              setSuggestions(taskConv.id, { msgId: assistantMsg.id, items });
          });
        }
      };

      requestQueueRef.current.push({
        convId: taskConv.id,
        task,
        assistantMsgId: assistantMsg.id,
        isIncognito: isIncognitoTask,
      });
      setPendingConvIds([...requestQueueRef.current.map((i) => i.convId)]);
      setPendingMsgIds(requestQueueRef.current.map((i) => i.assistantMsgId));
      processQueue().catch((e) => console.error("Queue processing failed:", e));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      editSession,
      activeConversation,
      dbReady,
      incognitoMode,
      selectedModel,
      userInstruction,
      selectedReflection,
      loadConversations,
      setSuggestions,
      blockIfLegacyModel,
    ],
  );

  const handleStop = useCallback(async () => {
    const currentConvId = activeConversation?.id;
    if (!currentConvId) return;

    if (generatingConvId === currentConvId) {
      GenerationService.stop(currentConvId);
    } else if (pendingConvIds.includes(currentConvId)) {
      //cancel all pending tasks for this conversation
      const tasksToCancel = requestQueueRef.current.filter(
        (i) => i.convId === currentConvId,
      );
      requestQueueRef.current = requestQueueRef.current.filter(
        (i) => i.convId !== currentConvId,
      );
      setPendingConvIds([...requestQueueRef.current.map((i) => i.convId)]);
      setPendingMsgIds(requestQueueRef.current.map((i) => i.assistantMsgId));

      for (const item of tasksToCancel) {
        if (!item.isIncognito) {
          await DB.updateMessageContent(
            item.assistantMsgId,
            "\n\n_The user interrupted the response_",
          );
        }
      }
      setMessages((prev) =>
        prev.map((m) => {
          if (tasksToCancel.some((t) => t.assistantMsgId === m.id)) {
            return { ...m, content: "\n\n_The user interrupted the response_" };
          }
          return m;
        }),
      );
    }
  }, [activeConversation, generatingConvId, pendingConvIds]);

  const clearHubPairLink = useCallback(() => {
    setHubPairLink(null);
    if (
      isBrowserWeb &&
      typeof window !== "undefined" &&
      window.location.pathname.endsWith("hub/pair")
    ) {
      try {
        window.history.replaceState(null, "", "/");
      } catch {}
    }
  }, []);

  if (dbFailed) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <Text style={styles.welcomeText}>{t("home.dbFailed.title")}</Text>
        <Text style={styles.incognitoDescription}>
          {t("home.dbFailed.message")}
        </Text>
      </View>
    );
  }

  if (!dbReady) {
    return <View style={styles.container} />;
  }

  const shareNoticeButtons =
    shareNotice?.kind === "confirm"
      ? [
          {
            text: t("common.cancel"),
            style: "secondary" as const,
            onPress: () => setShareNotice(null),
          },
          {
            text: t("share.createLink"),
            style: "primary" as const,
            onPress: () => createShareLink(shareNotice.conv),
          },
        ]
      : shareNotice?.kind === "link"
        ? [
            {
              text: t("common.close"),
              style: "secondary" as const,
              onPress: () => setShareNotice(null),
            },
            {
              text: t("share.copyLink"),
              style: "primary" as const,
              onPress: () => {
                Clipboard.setStringAsync(shareNotice.link);
                setShareNotice(null);
              },
            },
          ]
        : [
            {
              text:
                shareNotice?.kind === "untrusted"
                  ? t("common.ok")
                  : t("common.close"),
              style: "secondary" as const,
              onPress: () => setShareNotice(null),
            },
          ];

  const modelTrigger = (
    <ModelSelectorTrigger
      viewRef={modelTriggerRef}
      selectedModel={selectedModel}
      flat={isDesktop}
      onPress={() => {
        if (!isDesktop && (drawerVisible || settingsDrawerVisible)) return;
        openDrawerSafely(() => setModelSelectorVisible((prev) => !prev));
      }}
    />
  );

  //opens the settings, in the chat and sampler bars
  const settingsButton = (
    <View style={styles.settingsShadowLayer}>
      <Animated.View
        style={[
          styles.settingsShadowBlock,
          { transform: settingsShadowShift.getTranslateTransform() },
        ]}
      />
      <Pressable
        style={pressStyle(
          [
            styles.settingsButton,
            !isDesktop && { paddingHorizontal: 0, width: 44 },
          ],
          "surface",
        )}
        onPress={buzzPress(() => {
          if (!isDesktop && (drawerVisible || samplerDrawerVisible)) return;
          openDrawerSafely(() => {
            if (settingsDrawerVisible) {
              closeSettings();
            } else {
              setSettingsDrawerVisible(true);
            }
          });
        })}
      >
        <AppIcon
          source={settingsIcon}
          style={[styles.settingsIcon, !isDesktop && { marginRight: 0 }]}
        />
        {isDesktop && (
          <Text style={styles.settingsButtonText}>{t("home.settings")}</Text>
        )}
      </Pressable>
    </View>
  );

  const conversationsDrawer = (
    <ConversationsDrawer
      isDesktop={sidebarDocked}
      visible={sidebarDocked ? true : drawerVisible}
      transitionProgress={samplerAnim}
      collapseProgress={sidebarAnim}
      onClose={closeConversationsDrawer}
      conversations={conversations}
      selectedConversationId={activeConversation?.id ?? null}
      onSelectConversation={selectConversation}
      onNewConversation={startNewConversation}
      onDeleteConversations={deleteConversations}
      multiSelectRequest={multiSelectRequest}
      onTogglePinConversation={togglePinConversation}
      onOpenOptions={setOptionsConversation}
      onOpenSearch={() => setConversationSearchVisible(true)}
      onOpenSampler={() => setSamplerMode(true)}
    />
  );

  //the sheet host stays out of the way until a provider is picked
  const settingsDrawer =
    settingsInWindow && !settingsInitialSheet ? null : (
      <SettingsDrawer
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
        visible={settingsInWindow ? false : settingsDrawerVisible}
        initialSubPage={settingsInitialSubPage}
        initialSheet={settingsInitialSheet}
        sheetOnly={
          (settingsInWindow || !settingsDrawerVisible) && !!settingsInitialSheet
        }
        hubPairLink={hubPairLink}
        onHubPairLinkHandled={() => setHubPairLink(null)}
        onClose={closeSettings}
        onDataChanged={async () => {
          await loadConversations();
          startNewConversation();
        }}
      />
    );

  const isChatGenerating = activeConversation
    ? generatingConvId === activeConversation.id ||
      pendingConvIds.includes(activeConversation.id)
    : false;
  const activeReply = isChatGenerating
    ? generatingConvId === activeConversation?.id
      ? messages.find((m) => m.id === streamingMsgId)
      : messages.find((m) => pendingMsgIds.includes(m.id))
    : undefined;
  const isChatThinking =
    isChatGenerating && (!activeReply || isReplyThinking(activeReply.content));

  return (
    <View style={styles.container} ref={rootRef} collapsable={false}>
      <ImageBackground
        source={texture2}
        style={[StyleSheet.absoluteFill, { pointerEvents: "none" }]}
        imageStyle={styles.backgroundTexture}
        resizeMode="cover"
        resizeMethod="resize"
      />
      <LinearGradient
        colors={[
          Colors.background,
          `${Colors.background}EB`,
          `${Colors.background}D6`,
          `${Colors.background}C2`,
          `${Colors.background}66`,
          `${Colors.background}2E`,
          "transparent",
        ]}
        locations={[0.1, 0.4, 0.5, 0.75, 0.8, 0.9, 0.95]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[StyleSheet.absoluteFill, { pointerEvents: "none" }]}
      />
      <Reanimated.View
        style={[
          styles.container,
          { backgroundColor: "transparent" },
          keyboardLiftStyle,
        ]}
        {...(isDesktop || webGated || webSharedOnly
          ? {}
          : panResponder.panHandlers)}
      >
        <View style={styles.pagesContainer} pointerEvents="box-none">
          <View
            style={[
              StyleSheet.absoluteFill,
              { flexDirection: isLargeScreen ? "row" : "column" },
            ]}
            pointerEvents={inSampler ? "none" : "box-none"}
          >
            {/* only the desktop panels take part in layout, the overlay ones live outside the
                keyboard avoiding view or they get clipped to its shrunken height */}
            {sidebarDocked && !webSharedOnly ? conversationsDrawer : null}

            <Animated.View
              style={{
                flex: 1,
                backgroundColor: "transparent",
                transform: [{ translateX: chatTranslateX }],
              }}
              pointerEvents="box-none"
            >
              {!isDesktop && !webSharedOnly && (
                <Pressable
                  style={[
                    styles.modelInfoRow,
                    {
                      top:
                        insets.top +
                        (typeof window !== "undefined" &&
                        "__TAURI_INTERNALS__" in window
                          ? 32
                          : 0) +
                        44 +
                        Spacing.md * 2 +
                        Spacing.lg2,
                    },
                  ]}
                  onPress={buzzPress(() => {
                    if (drawerVisible || settingsDrawerVisible) return;
                    openDrawerSafely(() =>
                      setModelSelectorVisible((prev) => !prev),
                    );
                  })}
                >
                  <Text style={styles.modelInfoText} numberOfLines={1}>
                    {truncateModel(
                      selectedModel
                        ? displayName(selectedModel)
                        : t("modelSelector.none"),
                    )}
                  </Text>
                  {/* reflection level replaces the arrow */}
                  {modelCapabilities.includes("thinking") ? (
                    <AppIcon
                      source={
                        REFLECTION_ICONS[
                          selectedReflection as keyof typeof REFLECTION_ICONS
                        ] ?? REFLECTION_ICONS.none
                      }
                      style={styles.modelInfoReflection}
                      resizeMode="contain"
                      tintColor={Colors.textMuted}
                    />
                  ) : (
                    <AppIcon
                      source={nextIcon}
                      style={styles.modelInfoArrow}
                      resizeMode="contain"
                      tintColor={Colors.textMuted}
                    />
                  )}
                </Pressable>
              )}
              {!activeConversation && (
                <Reanimated.View style={styles.centerContent}>
                  <ButterflyCluster
                    flap
                    incognito={incognitoMode}
                    style={styles.butterfly}
                  />
                  <WelcomeText
                    text={userName ? `${greeting}\n${userName}` : greeting}
                    style={styles.welcomeText}
                    reserveLines={userName ? 2 : 1}
                  />
                  {isDesktop && (
                    <DissolveIn delay={2200}>
                      <IncognitoToggle
                        incognito={incognitoMode}
                        onPress={() => {
                          vibrate(10);
                          setIncognitoMode((prev) => !prev);
                        }}
                      />
                    </DissolveIn>
                  )}
                  <Animated.Text
                    style={[
                      styles.incognitoDescription,
                      {
                        opacity: incognitoProgress,
                        transform: [
                          {
                            translateY: incognitoProgress.interpolate({
                              inputRange: [0, 1],
                              outputRange: [6, 0],
                            }),
                          },
                        ],
                      },
                    ]}
                  >
                    Welcome to incognito mode. You can ask quick questions
                    without leaving a trace. Once you close the window, your
                    conversation disappears forever.
                  </Animated.Text>
                </Reanimated.View>
              )}

              {activeConversation && (
                <ChatView
                  ref={chatViewRef}
                  onAwayChange={setChatAway}
                  suggestions={editSession ? undefined : activeSuggestions}
                  onSuggestionPress={handleSend}
                  messages={displayMessages}
                  conversation={activeConversation}
                  contentTopPadding={insets.top + 72}
                  contentBottomPadding={88 + insets.bottom}
                  incognito={activeConversation.id.startsWith("incognito_")}
                  onRegenerate={handleRegenerate}
                  onEditMessage={handleEditStart}
                  editAiEnabled={editAiEnabled}
                  speakerEnabled={speakerEnabled}
                  generatingMessageId={
                    generatingConvId === activeConversation.id
                      ? streamingMsgId
                      : liveSlotId
                  }
                  queuedMessageIds={pendingMsgIds}
                  hideGradients={isDesktop}
                  onOpenConfidentiality={() => {
                    openDrawerSafely(() => {
                      setSettingsInitialSubPage("confidentiality");
                      setSettingsDrawerVisible(true);
                    });
                  }}
                  canThink={
                    modelCapabilities.includes("thinking") &&
                    selectedReflection !== "none"
                  }
                  onImagePress={setPreviewImage}
                  onDetailsPress={setPreviewDetails}
                />
              )}

              {/* bottom bar overlay */}
              <View
                style={[styles.bottomBarOverlay]}
                pointerEvents="box-none"
                onTouchStart={() => {
                  touchInComposerRef.current = true;
                }}
                onTouchEnd={() => {
                  touchInComposerRef.current = false;
                }}
                onTouchCancel={() => {
                  touchInComposerRef.current = false;
                }}
              >
                {activeConversation && !liveOpen && (
                  <ChatActions
                    showScrollDown={chatAway}
                    onScrollDown={() => chatViewRef.current?.scrollToBottom()}
                  />
                )}
                {isSharedPreview ? (
                  <View style={styles.addSharedContainer}>
                    <View style={styles.addSharedInner}>
                      <View style={styles.addSharedWrapper}>
                        <Group style={styles.addSharedGroup}>
                          <ActionButton
                            icon={webSharedOnly ? samplerIcon : addIcon}
                            label={
                              webSharedOnly
                                ? t("sampler.linkHub")
                                : t("share.preview.add")
                            }
                            labelStyle={styles.addSharedLabel}
                            onPress={
                              webSharedOnly
                                ? () => {
                                    setSharedPreviewId(null);
                                    setActiveConversation(null);
                                    setMessages([]);
                                  }
                                : saveSharedConversation
                            }
                            style={styles.addSharedButton}
                          />
                        </Group>
                      </View>
                    </View>
                    <View style={{ width: "100%", height: insets.bottom }} />
                  </View>
                ) : webSharedOnly ? null : (
                  <ChatBar
                    ref={chatBarRef}
                    onFocus={
                      isTablet ? () => setSidebarOpen(false) : undefined
                    }
                    onSend={(text, images, viaVoice) => {
                      if (blockIfLegacyModel()) return false;
                      return editSession
                        ? confirmEdit(text, images)
                        : handleSend(text, images, viaVoice);
                    }}
                    editing={!!editSession}
                    onEditCancel={handleEditCancel}
                    editDraft={editDraft}
                    editFiles={editFiles}
                    incognito={
                      activeConversation
                        ? activeConversation.id.startsWith("incognito_")
                        : incognitoMode
                    }
                    isGenerating={isChatGenerating}
                    isThinking={isChatThinking}
                    isHome={!activeConversation && !inSampler}
                    onStop={handleStop}
                    onTranscribe={handleTranscribe}
                    canTranscribeRemotely={
                      !alwaysWhisper &&
                      modelCapabilities.includes("audio") &&
                      !!selectedModel
                    }
                    modelCapabilities={modelCapabilities}
                    onOpenSettings={() => {
                      openDrawerSafely(() => {
                        setSettingsInitialSubPage("main");
                        setSettingsDrawerVisible(true);
                      });
                    }}
                    picker={attachments}
                    leadingElement={isDesktop ? modelTrigger : undefined}
                    onOpenLive={
                      currentLiveBackend &&
                      !editSession &&
                      hasPlatformFeature("android.hardware.microphone")
                        ? openLive
                        : undefined
                    }
                    live={
                      currentLiveBackend
                        ? {
                            open: liveOpen,
                            backend: currentLiveBackend,
                            instructions: liveInstructions,
                            transcribe: liveTranscribe,
                            onTurn: handleLiveTurn,
                            onClose: closeLive,
                          }
                        : null
                    }
                  />
                )}
              </View>
            </Animated.View>
          </View>

          <NotificationModal
            visible={liveNotifVisible}
            title={t("live.notifPerm.title")}
            message={t("live.notifPerm.message")}
            buttons={[
              {
                text: t("live.notifPerm.cancel"),
                style: "secondary",
                onPress: () => setLiveNotifVisible(false),
              },
              {
                text: t("live.notifPerm.allow"),
                style: "primary",
                onPress: allowLiveNotif,
              },
            ]}
            onClose={() => setLiveNotifVisible(false)}
          />

          <NotificationModal
            visible={liveLockedVisible}
            title={t("live.locked.title")}
            message={t("live.locked.message")}
            onClose={() => setLiveLockedVisible(false)}
          />

          <NotificationModal
            visible={liveAskVisible}
            title={t("live.transcribe.title")}
            message={t("live.transcribe.message")}
            buttons={[
              {
                text: t("live.transcribe.skip"),
                style: "secondary",
                onPress: () => answerLiveAsk(false),
              },
              {
                text: t("live.transcribe.enable"),
                style: "primary",
                onPress: () => answerLiveAsk(true),
              },
            ]}
            onClose={() => setLiveAskVisible(false)}
          />

          {(showSamplerSwitch || !isDesktop) && (
            <SamplerScreen
              visible={inSampler}
              transitionProgress={samplerAnim}
              mainTranslateX={samplerTranslateX}
              isLargeScreen={isLargeScreen}
              isDesktop={isDesktop}
              docked={sidebarDocked}
              drawerVisible={samplerDrawerVisible}
              onCloseDrawer={() => setSamplerDrawerVisible(false)}
              onOpenChat={() => setSamplerMode(false)}
              onReadyChange={setSamplerReady}
              collapseProgress={sidebarAnim}
              required={isBrowserWeb}
              pairLink={hubPairLink}
              onPairLinkHandled={clearHubPairLink}
              onUnpaired={() => {
                startNewConversation();
                setSharedPreviewId(null);
                loadConversations();
              }}
            />
          )}

          <Animated.View
            style={[
              styles.topBarOverlay,
              {
                left: topBarLeft,
                paddingTop:
                  insets.top +
                  (typeof window !== "undefined" &&
                  "__TAURI_INTERNALS__" in window
                    ? 32
                    : 0),
                zIndex: 100,
              },
            ]}
            pointerEvents="box-none"
          >
            <TopBar
              onMenuPress={() => {
                if (!isDesktop && settingsDrawerVisible) return;
                openDrawerSafely(() => {
                  if (inSampler) setSamplerDrawerVisible((prev) => !prev);
                  else setDrawerVisible((prev) => !prev);
                });
              }}
              onNewPress={startNewConversation}
              showNewButton={!inSampler && !!activeConversation}
              isDesktop={isDesktop}
              docked={sidebarDocked}
              middleElement={
                webGated || webSharedOnly ? undefined : samplerSwitch
              }
              middleOnly={
                webGated ||
                webSharedOnly ||
                (inSampler && !isDesktop && !samplerReady)
              }
              rightElement={settingsButton}
              showIncognitoButton={
                !isDesktop && !inSampler && !activeConversation
              }
              incognito={incognitoMode}
              onIncognitoPress={() => {
                vibrate(10);
                setIncognitoMode((prev) => !prev);
              }}
              onSidebarPress={
                webGated || webSharedOnly
                  ? undefined
                  : !inSampler || samplerReady
                    ? () => setSidebarOpen((prev) => !prev)
                    : undefined
              }
              hideWhileEditing={inSampler}
            />
          </Animated.View>
        </View>
      </Reanimated.View>

      {sidebarDocked ? null : conversationsDrawer}

      <ModelSelectorDrawer
        visible={modelSelectorVisible}
        onClose={() => setModelSelectorVisible(false)}
        progress={modelSelectorProgress}
        selectedModel={selectedModel}
        selectedReflection={selectedReflection}
        showReflection={modelCapabilities.includes("thinking")}
        aiService={aiService}
        ollamaUrl={ollamaUrl}
        onServiceChange={handleServiceChange}
        onModelChange={(model) => {
          setSelectedModel(model);
          Settings.set("ollamaModel", model);
        }}
        onReflectionChange={setSelectedReflection}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
        triggerRef={modelTriggerRef}
        messages={messages}
        onOpenProviderSettings={(source) => {
          //provider sheet stacks above the model selector
          openDrawerSafely(() =>
            setSettingsInitialSheet({
              service: source.service,
              url: source.url,
            }),
          );
        }}
        onAddProvider={() => {
          //add sheet stacks above the model selector
          openDrawerSafely(() =>
            setSettingsInitialSheet({ service: "add", url: "" }),
          );
        }}
      />

      {settingsDrawer}

      <AttachmentSheet
        visible={attachments.sheetVisible}
        incognito={
          activeConversation
            ? activeConversation.id.startsWith("incognito_")
            : incognitoMode
        }
        onClose={attachments.closeSheet}
        onCamera={attachments.openCamera}
        onPickFiles={attachments.pickFiles}
        onPhotos={attachments.pickPhotos}
        recentPhotos={attachments.recentPhotos}
        selectedFiles={attachments.files}
        onSelectRecentPhoto={attachments.toggleRecentPhoto}
        onLongPressRecentPhoto={attachments.toggleRecentPhoto}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />

      <NotificationModal
        visible={!!attachments.notice}
        title={attachments.notice?.title}
        message={attachments.notice?.message}
        onClose={attachments.clearNotice}
      />

      <ConversationSearchSheet
        visible={conversationSearchVisible}
        onClose={() => setConversationSearchVisible(false)}
        conversations={conversations}
        selectedConversationId={activeConversation?.id ?? null}
        onSelectConversation={(conv) => {
          selectConversation(conv);
          //mobile drawer sits behind the sheet
          closeConversationsDrawer();
        }}
        onDeleteConversation={deleteConversation}
        onTogglePinConversation={togglePinConversation}
        onShareConversation={askToShareConversation}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />

      <ConversationOptionsSheet
        conversation={
          optionsConversation
            ? (conversations.find((c) => c.id === optionsConversation.id) ??
              optionsConversation)
            : null
        }
        onClose={() => setOptionsConversation(null)}
        onRenameConversation={renameConversation}
        onDeleteConversation={deleteConversation}
        onTogglePinConversation={togglePinConversation}
        onShareConversation={askToShareConversation}
        onSelectConversation={
          conversations.some((c) => !c.pinned)
            ? (conv) =>
                setMultiSelectRequest({
                  convId: conv.pinned ? undefined : conv.id,
                  nonce: Date.now(),
                })
            : undefined
        }
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />

      <BugReportSheet
        visible={bugReportVisible}
        crash={pendingCrash}
        screenshot={screenshot}
        onClose={() => {
          setBugReportVisible(false);
          setPendingCrash(null);
          setScreenshot(null);
        }}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />

      <AssistantSheet
        visible={assistantSheetVisible}
        onClose={() => setAssistantSheetVisible(false)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />

      <ImagePreviewSheet
        image={previewImage}
        onClose={() => setPreviewImage(null)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />

      <CodePreviewSheet
        code={previewCode}
        onClose={() => setPreviewCode(null)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />

      <MessageDetailsSheet
        details={previewDetails}
        onClose={() => setPreviewDetails(null)}
        showAdvanced={showTechnicalDetails}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />

      <NotificationModal {...updateModalProps} />

      <WhatsNewSheet
        release={releaseNotes}
        onClose={() => setReleaseNotes(null)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />

      <HeadlessWebView />

      <NotificationModal
        visible={!!shareNotice}
        title={
          shareNotice?.kind === "opening" || shareNotice?.kind === "untrusted"
            ? t("share.modal.openTitle")
            : t("share.modal.title")
        }
        message={
          shareNotice?.kind === "confirm"
            ? shareConsentMessage()
            : shareNotice?.kind === "creating"
              ? t("share.modal.creating")
              : shareNotice?.kind === "opening"
                ? t("share.modal.opening")
                : shareNotice?.kind === "untrusted"
                  ? t("share.preview.warning")
                  : shareNotice?.kind === "error"
                    ? shareNotice.message
                    : shareNotice?.kind === "link"
                      ? shareNotice.link
                      : undefined
        }
        onClose={() => setShareNotice(null)}
        buttons={shareNoticeButtons}
      />

      <NotificationModal
        visible={!!hubUpdate}
        title={t("hubUpdate.title")}
        message={
          hubUpdate
            ? t("hubUpdate.message", {
                version: hubUpdate.version,
                hub: hubUpdate.hub.name,
                current: hubUpdate.current,
              })
            : undefined
        }
        onClose={() => setHubUpdate(null)}
        buttons={[
          {
            text: t("hubUpdate.later"),
            style: "secondary",
            onPress: () => {
              if (hubUpdate) HubSync.declineUpdate(hubUpdate.version);
              setHubUpdate(null);
            },
          },
          {
            text: t("hubUpdate.install"),
            style: "primary",
            onPress: () => {
              const update = hubUpdate;
              setHubUpdate(null);
              if (!update) return;
              SamplerHub.updateHub(update.hub, update.version).catch(
                (e: Error) => setHubUpdateError(e?.message ?? String(e)),
              );
            },
          },
        ]}
      />

      <NotificationModal
        visible={!!hubUpdateError}
        title={t("hubUpdate.title")}
        message={
          hubUpdateError
            ? t("hubUpdate.failed", { error: hubUpdateError })
            : undefined
        }
        onClose={() => setHubUpdateError(null)}
        buttons={[
          {
            text: t("common.ok"),
            style: "primary",
            onPress: () => setHubUpdateError(null),
          },
        ]}
      />

      <NotificationModal
        visible={showDataWarning}
        title={t("home.dataWarning.title")}
        message={t("home.dataWarning.message")}
        onClose={() => setShowDataWarning(false)}
        buttons={[
          {
            text: t("home.dataWarning.goToSettings"),
            style: "primary",
            onPress: () => {
              setShowDataWarning(false);
              openDrawerSafely(() => {
                setSettingsInitialSubPage("confidentiality");
                setSettingsDrawerVisible(true);
              });
            },
          },
          {
            text: t("home.dataWarning.later"),
            style: "secondary",
            onPress: () => {
              Settings.set("dataWarningDismissed", true);
              setShowDataWarning(false);
            },
          },
        ]}
      />

      <NotificationModal
        visible={!!legacyModelModal}
        title={t("settings.llama.legacyTitle")}
        message={
          legacyModelModal
            ? t("settings.llama.legacyMessage", {
                name: getLlamaModelLabel(legacyModelModal),
              })
            : undefined
        }
        onClose={() => setLegacyModelModal(null)}
        buttons={[
          {
            text: t("common.delete"),
            style: "secondary",
            onPress: () => {
              const target = legacyModelModal;
              setLegacyModelModal(null);
              if (!target) return;
              try {
                deleteLlamaModel(target);
              } catch (e) {
                console.warn("Could not delete legacy model:", e);
              }
              if (selectedModel === target) {
                setSelectedModel("");
                Settings.set("ollamaModel", "");
              }
            },
          },
          {
            text: t("settings.llama.legacySearch"),
            style: "primary",
            onPress: () => {
              const target = legacyModelModal;
              setLegacyModelModal(null);
              if (!target) return;
              const query = legacySearchQuery(target);
              try {
                deleteLlamaModel(target);
              } catch (e) {
                console.warn("Could not delete legacy model:", e);
              }
              if (selectedModel === target) {
                setSelectedModel("");
                Settings.set("ollamaModel", "");
              }
              openDrawerSafely(() =>
                setSettingsInitialSheet({
                  service: "llama",
                  url: "",
                  search: query,
                }),
              );
            },
          },
        ]}
      />
    </View>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: Colors.background,
    },
    pagesContainer: {
      flex: 1,
      overflow: "hidden",
    },
    backgroundTexture: { opacity: 0.02, width: "100%", height: "100%" },
    topBarOverlay: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
    },
    bottomBarOverlay: {
      position: "absolute",
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      justifyContent: "flex-end",
      zIndex: 100,
    },
    modelInfoRow: {
      position: "absolute",
      left: 0,
      right: 0,
      zIndex: 5,
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      gap: 6,
    },
    modelInfoText: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.bodyMd,
      color: Colors.textMuted,
    },
    modelInfoArrow: {
      width: 14,
      height: 14,
      transform: [{ rotate: "90deg" }],
    },
    modelInfoReflection: {
      width: 14,
      height: 14,
    },
    centerContent: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
    },
    //same frame as the composer
    addSharedContainer: {
      width: "100%",
      maxWidth: 840,
      alignSelf: "center",
    },
    addSharedInner: {
      width: "100%",
      maxWidth: 800,
      alignSelf: "center",
    },
    addSharedWrapper: {
      marginHorizontal: 16,
      marginBottom: 16,
      borderRadius: Radius.window,
      backgroundColor: Colors.surface,
      shadowColor: Colors.shadowInk,
      shadowOffset: { width: -6, height: 6 },
      shadowOpacity: 1,
      shadowRadius: 0,
      elevation: 2,
    },
    addSharedGroup: {
      borderWidth: 0,
      borderRadius: Radius.window,
    },
    addSharedButton: {
      height: 56,
      justifyContent: "center",
    },
    //auto basis or the label collapses
    addSharedLabel: {
      flex: 0,
      flexGrow: 0,
      flexShrink: 1,
      flexBasis: "auto",
    },
    butterfly: {
      width: 250,
      height: 250,
      marginBottom: 16,
    },
    welcomeText: {
      fontSize: FontSizes.displayLg,
      lineHeight: WELCOME_LINE_HEIGHT,
      color: Colors.textPrimary,
      letterSpacing: 1,
      fontFamily: Fonts.display,
      marginVertical: 20,
      textAlign: "center",
    },
    settingsShadowLayer: {
      position: "relative",
      marginLeft: 6,
      zIndex: 6,
    },
    settingsShadowBlock: {
      position: "absolute",
      top: 4,
      left: -4,
      right: 4,
      height: 44,
      backgroundColor: Colors.shadowInk,
      borderRadius: Radius.window,
    },
    settingsButton: {
      height: 44,
      paddingHorizontal: 12,
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      backgroundColor: Colors.surface,
      borderRadius: Radius.window,
      position: "relative",
      zIndex: 1,
    },
    settingsIcon: {
      width: 18,
      height: 18,
      marginRight: 8,
      tintColor: Colors.textPrimary,
    },
    settingsButtonText: {
      fontSize: FontSizes.bodyMd,
      fontFamily: Fonts.mono,
      color: Colors.textSecondary,
    },
    incognitoBox: {
      position: "relative",
      borderRadius: Radius.xxl,
      paddingVertical: 8,
      paddingHorizontal: 16,
      backgroundColor: Colors.surface,
      zIndex: 1,
      marginTop: 20,
    },
    //off screen copies of the pill, measured to know both target widths up front
    incognitoMeasure: {
      position: "absolute",
      width: 400,
      alignItems: "flex-start",
      opacity: 0,
      pointerEvents: "none",
    },
    incognitoBoxActive: {
      backgroundColor: Colors.incognito,
    },
    incognitoButtonText: {
      fontSize: FontSizes.caption,
      color: Colors.textSecondary,
      fontFamily: Fonts.mono,
      textAlign: "center",
    },
    incognitoButtonTextActive: {
      color: Colors.textOnPrimary,
    },
    incognitoDescription: {
      marginTop: 14,
      fontSize: FontSizes.label,
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      textAlign: "center",
      lineHeight: 18,
      maxWidth: 300,
      alignSelf: "center",
    },
  });
