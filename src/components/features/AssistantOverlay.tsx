import { LinearGradient } from 'expo-linear-gradient';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  BackHandler,
  DeviceEventEmitter,
  ImageSourcePropType,
  Keyboard,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardAvoidingView, KeyboardProvider, useGenericKeyboardHandler } from 'react-native-keyboard-controller';
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { SYSTEM_PROMPTS } from '../../../constants/prompts';
import { DarkColors, Fonts, FontSizes, Radius, Spacing } from '../../../constants/theme';
import { useColors } from '../../hooks/useTheme';
import { isReplyThinking } from '../ui/MarkdownText';
import { pressStyle } from '../ui/pressStyle';
import AppIconComponent from '../ui/AppIcon';
import nextIcon from '../../../assets/icons/arrow2.svg';
import closeIcon from '../../../assets/icons/cancel.svg';
import chatIcon from '../../../assets/icons/message.svg';
import { AIModule } from '../../services/ai/AIModule';
import { getOllamaTuning, migrateModelSources } from '../../services/ai/providers/sources';
import { buildSystemPrompt, screenContextSegment } from '../../services/ai/generation/chatGeneration';
import { GenerationService } from '../../services/ai/generation/GenerationService';
import { generateSuggestions, Suggestion } from '../../services/ai/generation/suggestions';
import { resolveQuickFlow } from '../../services/ai/quickFlow';
import { arrayBufferToBase64 } from '../../services/ai/utils/base64';
import { CloudSync } from '../../services/CloudSyncService';
import { Conversation, DB, Message } from '../../services/db/DatabaseService';
import { AppEvents } from '../../services/events';
import { initI18n, useT } from '../../i18n';
import { AppSettings, Settings } from '../../services/settings/SettingsService';
import { STT, WhisperSTT } from "../../services/speech/STTService";
import { TTS } from "../../services/speech/TTSService";
import { speakReplyLive } from '../../services/speech/liveReply';
import NotificationModal from '../ui/NotificationModal';
import CodeDownloadHost from './CodeDownloadHost';
import VoicePackHost from './VoicePackHost';
import AttachmentSheet, { useAttachments } from './AttachmentSheet';
import ChatBar, { ChatBarHandle } from './ChatBar';
import ChatView from './ChatView';
import ScreenHalo, { SETTLED_BOOST } from './ScreenHalo';
import { displayName, ModelSelectorDrawer, truncateModel } from './ModelSelector';
import SelectionLayer from './SelectionLayer';
import TextLayer from './TextLayer';

import { useResponsive } from '../../hooks/useResponsive';
import { OverlayPresence } from '../../services/overlay/overlayPresence';
import { AppContext, AppIcon, ScreenCapture } from '../../services/overlay/screenCapture';
import { useScreenAccess } from '../../services/overlay/useScreenAccess';
import { useScreenDetections } from '../../services/overlay/useScreenDetections';
import { useScreenSelection } from '../../services/overlay/useScreenSelection';
import { useScreenText } from '../../services/overlay/useScreenText';

import HeadlessWebView from '../../../components/HeadlessWebView';
import { useAnimatedValue } from '../../hooks/useAnimatedValue';
import { PluginRegistry } from '../../services/plugins/PluginRegistry';
import { McpService } from '../../services/mcp/McpService';
import { BackgroundGeneration } from '../../services/notifications/BackgroundGeneration';
import '../../services/widgets/registerWidgets';
import { buzzPress } from "../ui/buzzPress";
import { vibrate } from "@/services/haptics";

//how far bars start offscreen
const BAR_ENTRY = 120;
//rim lights up around the screen
const HALO_IN_MS = 180;
//rim reaches 100 percent as the first wave peaks
const HALO_RAMP_MS = 300;
//slow swells rise from the bottom
const HALO_SWELL_MS = 3400;
//fade starts once the swells are faint
const HALO_HOLD_MS = 2500;
const HALO_FADE_MS = 700;
//top bar lands just after the bottom
const TOP_BAR_LAG_MS = 70;

//screen analyses wait for the bars to land
const ENTRY_SETTLE_MS = 500;
const assistantInfoImage = require('../../../assets/images/ImageCard/AssistantInfo.png');

//the router layout never mounts here
initI18n();
console.log('[OpenTiming] module eval');

//skip re-render per streamed token
const OverlayChatBar = memo(ChatBar);
const noop = () => { };
//tools survive between overlay opens
let toolsBooted = false;

export default function AssistantOverlayWrapper() {
  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <AssistantOverlay />
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

function AssistantOverlay() {
  useState(() => console.log('[OpenTiming] first render'));
  const t = useT();
  const insets = useSafeAreaInsets();
  const themeColors = useColors();
  const { isLargeScreen } = useResponsive();

  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  //tied to the reply they were generated for
  const [suggestions, setSuggestions] = useState<{ msgId: string; items: Suggestion[] } | null>(null);

  //ref mirror for fresh messages
  const messagesRef = useRef<Message[]>([]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  //cache avoids a name swap mid entry
  const [selectedModel, setSelectedModel] = useState(() => Settings.getCached().ollamaModel ?? '');
  const [aiService, setAiService] = useState('ollama');
  const [ollamaUrl, setOllamaUrl] = useState('');
  const [modelSelectorVisible, setModelSelectorVisible] = useState(false);
  const modelSelectorProgress = useAnimatedValue(0);
  const [userInstruction, setUserInstruction] = useState('');
  const [alwaysWhisper, setAlwaysWhisper] = useState(false);
  //autoStartMic setting from db
  const autoStartMicSetting = useRef(false);
  const [modelCapabilities, setModelCapabilities] = useState<string[]>([]);
  const attachments = useAttachments(modelCapabilities);
  //true once capabilities resolve
  const [capabilitiesReady, setCapabilitiesReady] = useState(false);

  //reflection in state and ref
  const [selectedReflection, setSelectedReflection] = useState('none');
  const selectedReflectionRef = useRef('none');
  const setReflection = useCallback((v: string) => {
    selectedReflectionRef.current = v;
    setSelectedReflection(v);
  }, []);

  //other settings as refs
  const selectedModelRef = useRef(selectedModel);
  const userInstructionRef = useRef('');
  useEffect(() => { selectedModelRef.current = selectedModel; }, [selectedModel]);
  useEffect(() => { userInstructionRef.current = userInstruction; }, [userInstruction]);

  const [generatingConvId, setGeneratingConvId] = useState<string | null>(null);
  const generatingConvIdRef = useRef<string | null>(null);
  useEffect(() => { generatingConvIdRef.current = generatingConvId; }, [generatingConvId]);
  const streamingMsgIdRef = useRef<string | null>(null);
  const streamingContentRef = useRef<string>('');
  const chatBarRef = useRef<ChatBarHandle>(null);

  //modal state for whisper errors
  const [modalVisible, setModalVisible] = useState(false);
  const [modalConfig, setModalConfig] = useState<{ title: string, message: string, image?: ImageSourcePropType, buttons?: any[] }>({ title: '', message: '' });

  //state re-renders while a tool runs
  const [, setActiveTool] = useState<{ name: string | null, args: any | null }>({ name: null, args: null });
  useEffect(() => {
    const unsub = AIModule.SharedGenerationState.subscribe(() => {
      setActiveTool({
        name: AIModule.SharedGenerationState.activeToolName,
        args: AIModule.SharedGenerationState.activeToolArgs
      });
    });
    return unsub;
  }, []);

  //raf-throttle streaming updates to ~60fps
  const rafPendingRef = useRef(false);
  const scheduleFlush = useCallback((msgId: string) => {
    if (rafPendingRef.current) return;
    rafPendingRef.current = true;
    requestAnimationFrame(() => {
      rafPendingRef.current = false;
      const content = streamingContentRef.current;
      setMessages(prev => prev.map(m => (m.id === msgId ? { ...m, content } : m)));
    });
  }, []);

  //render at the service cadence
  useEffect(() => {
    return GenerationService.subscribe(run => {
      if (run.status !== 'streaming') return;
      streamingContentRef.current = run.content;
      scheduleFlush(run.msgId);
    });
  }, [scheduleFlush]);

  //overlay phases select and respond
  const [phase, setPhase] = useState<'select' | 'respond'>('select');
  //bump forces fresh screenshot analysis
  const [session, setSession] = useState(0);
  //android settings gate every screen feature
  const screenAccess = useScreenAccess(session);
  //close bumps session, skip its analysis
  const [closed, setClosed] = useState(false);
  const screenLive = screenAccess && !closed;
  const [entrySettled, setEntrySettled] = useState(false);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const analysisLive = screenLive && entrySettled;
  //app under overlay pauses work
  useLayoutEffect(() => {
    if (closed) return;
    OverlayPresence.set(true);
    return () => OverlayPresence.set(false);
  }, [closed]);
  const { selection, select, clear: clearSelection, attachment } = useScreenSelection(session, screenLive);
  //selection works without it
  const detections = useScreenDetections(session, analysisLive);
  const screenText = useScreenText(session, analysisLive);
  //foreground app and screen text
  const appContextRef = useRef<AppContext | null>(null);
  //chip icon and label state
  const [appIconInfo, setAppIconInfo] = useState<AppIcon | null>(null);
  //dismissible chip strips screen context
  const [appContextDismissed, setAppContextDismissed] = useState(false);
  //hide chrome while drawing lasso
  const [isDrawingSelection, setIsDrawingSelection] = useState(false);
  const [showDetections, setShowDetections] = useState(false);

  //lift bottom bar above keyboard
  const keyboardHeight = useSharedValue(0);
  useGenericKeyboardHandler({
    onMove: (e) => { 'worklet'; keyboardHeight.value = e.height; },
    onEnd: (e) => { 'worklet'; keyboardHeight.value = e.height; },
  }, []);
  const liftBarInSelect = useSharedValue(1);
  useEffect(() => { liftBarInSelect.value = phase === 'select' ? 1 : 0; }, [phase, liftBarInSelect]);
  //bar rides in above keyboard
  const bottomBarEntry = useSharedValue(BAR_ENTRY);
  const bottomBarStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: bottomBarEntry.value - keyboardHeight.value * liftBarInSelect.value }],
  }));

  //entry bounce
  const mountOpacity = useAnimatedValue(0);
  const topBarEntry = useAnimatedValue(-BAR_ENTRY);
  const responseOpacity = useAnimatedValue(0);

  //activation rim rises then fades
  const haloGlow = useSharedValue(0);
  const haloBoost = useSharedValue(0);
  const haloSwell = useSharedValue(0);
  //exit runs once, a second dismiss must not cut it short
  const closingRef = useRef(false);
  //bumped on each close
  const closeCountRef = useRef(0);

  //replayed when the activity is reused instead of remounted
  const playEntry = useCallback(() => {
    console.log('[OpenTiming] entry start');
    requestAnimationFrame(() => console.log('[OpenTiming] entry first frame'));
    clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(() => setEntrySettled(true), ENTRY_SETTLE_MS);
    mountOpacity.setValue(0);
    topBarEntry.setValue(-BAR_ENTRY);
    bottomBarEntry.value = BAR_ENTRY;
    Animated.spring(mountOpacity, { toValue: 1, useNativeDriver: true, bounciness: 0, speed: 20 }).start();
    //top bar follows the bottom one, softer
    Animated.sequence([
      Animated.delay(TOP_BAR_LAG_MS),
      Animated.spring(topBarEntry, { toValue: 0, useNativeDriver: true, bounciness: 5, speed: 11 }),
    ]).start(() => console.log('[OpenTiming] entry end'));
    //bar slides up from the bottom, same feel as ModelSelector's sheet
    bottomBarEntry.value = withSpring(0, { duration: 500, dampingRatio: 0.65 });
    //each wave eases itself, keep time linear
    haloSwell.set(0);
    haloSwell.set(withTiming(1, { duration: HALO_SWELL_MS, easing: Easing.linear }));
    //first wave lifts the rim to 100 percent
    haloBoost.set(0);
    haloBoost.set(withTiming(SETTLED_BOOST, { duration: HALO_RAMP_MS, easing: Easing.out(Easing.sin) }));
    //rim shows at 80 percent then fades with the last swell
    haloGlow.set(0);
    haloGlow.set(withSequence(
      withTiming(1, { duration: HALO_IN_MS, easing: Easing.out(Easing.sin) }),
      withDelay(HALO_HOLD_MS - HALO_IN_MS, withTiming(0, { duration: HALO_FADE_MS, easing: Easing.inOut(Easing.sin) })),
    ));
  }, [mountOpacity, topBarEntry, bottomBarEntry, haloBoost, haloGlow, haloSwell]);

  //same springs as the entry, played back toward the offscreen start
  const playExit = useCallback((done: () => void) => {
    Animated.spring(topBarEntry, { toValue: -BAR_ENTRY, useNativeDriver: true, bounciness: 9, speed: 14 }).start();
    bottomBarEntry.value = withSpring(BAR_ENTRY, { duration: 500, dampingRatio: 0.65 });
    //fade owns the timing, everything is hidden once it lands
    //reopen interrupts it, keep new session
    Animated.spring(mountOpacity, { toValue: 0, useNativeDriver: true, bounciness: 0, speed: 20 }).start(({ finished }) => { if (finished) done(); });
  }, [mountOpacity, topBarEntry, bottomBarEntry]);

  useEffect(() => {
    playEntry();
    return () => clearTimeout(settleTimerRef.current);
  }, [playEntry]);

  //capture app context for the ai
  //defer assist and icon reads
  useEffect(() => {
    //reset already cleared it on close
    if (closed || !entrySettled) return;
    let cancelled = false;
    appContextRef.current = null;
    const idleId = requestIdleCallback(() => {
      if (cancelled) return;
      setAppIconInfo(null);
      setAppContextDismissed(false);
      console.log('[OpenTiming] app context start');
      ScreenCapture.getAppContext()
        .then(async ctx => {
          if (cancelled) return;
          appContextRef.current = ctx;
          if (ctx?.appPackage) {
            const info = await ScreenCapture.getAppIcon(ctx.appPackage);
            if (!cancelled && info) setAppIconInfo(info);
            console.log('[OpenTiming] app icon set');
          }
        })
        .catch(() => { });
    });
    return () => { cancelled = true; cancelIdleCallback(idleId); };
  }, [session, closed, entrySettled]);


  const activeConversationRef = useRef<Conversation | null>(null);
  useEffect(() => { activeConversationRef.current = activeConversation; }, [activeConversation]);

  const goToRespond = useCallback(() => {
    setPhase('respond');
    clearSelection();
    ScreenCapture.clearText();
    responseOpacity.setValue(0);
    Animated.timing(responseOpacity, {
      toValue: 1,
      duration: 350,
      useNativeDriver: true,
    }).start();
  }, [responseOpacity, clearSelection]);

  //push db settings into module and local state
  const applySettings = useCallback((loaded: AppSettings) => {
    //onboarding unfinished so open the app
    if (!loaded.hasSeenOnboarding) {
      ScreenCapture.openApp();
      return;
    }
    const s = migrateModelSources(loaded);
    setUserInstruction(s.instruction);
    if (s.ollamaModel) {
      setSelectedModel(s.ollamaModel);
      selectedModelRef.current = s.ollamaModel;
    }
    setAiService(s.aiService);
    setOllamaUrl(s.ollamaUrl);
    setAlwaysWhisper(s.alwaysWhisper);
    setShowDetections(s.showDetectionBoxes);
    //store setting for later
    autoStartMicSetting.current = s.autoStartMic ?? true;
    const tuning = getOllamaTuning(s.ollamaUrl);
    AIModule.configure(s.ollamaUrl, tuning.contextLength, tuning.keepAlive);
    AIModule.setMode(s.aiService);
    STT.setLanguage(s.whisperLanguage);
  }, []);

  //reload settings changed while overlay open
  const reloadSettings = useCallback(() => {
    Settings.load().then(applySettings).catch(() => { });
  }, [applySettings]);

  //init db settings and model
  useEffect(() => {
    const init = async () => {
      try {
        //parallel db and settings connections
        await Promise.all([DB.init(), Settings.init()]);
        const s = await Settings.load();
        console.log('[OpenTiming] settings loaded');
        applySettings(s);
        //app already took over
        if (!s.hasSeenOnboarding) return;

        //show once, first time this overlay is opened
        if (!s.hasSeenAssistantOverlay) {
          Settings.set('hasSeenAssistantOverlay', true);
          setModalConfig({
            title: t('overlay.welcome.title'),
            message: t('overlay.welcome.message'),
            image: assistantInfoImage,
            buttons: [{ text: t('common.ok'), onPress: () => setModalVisible(false), style: 'primary' }]
          });
          setModalVisible(true);
        }

        //defer model preload past animation
        if (s.ollamaModel) {
          requestIdleCallback(() => {
            AIModule.preloadModel(s.ollamaModel!).catch(() => { });
          });
        }
      } catch (e) {
        console.warn('Failed to load settings in AssistantOverlay', e);
      }
      //only needed once tools are used
      requestIdleCallback(() => {
        if (toolsBooted) return;
        toolsBooted = true;
        PluginRegistry.init().then(() => PluginRegistry.loadAll()).catch(() => { });
        McpService.init().then(() => McpService.connectAll()).catch(() => { });
      });
    };
    init();
  }, [applySettings, t]);

  //settings edited elsewhere in this process
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(AppEvents.settingsChanged, reloadSettings);
    return () => sub.remove();
  }, [reloadSettings]);

  //full overlay reset on close/reopen
  const resetOverlay = useCallback(() => {
    TTS.stop();
    chatBarRef.current?.stopRecording();
    chatBarRef.current?.clear();
    ScreenCapture.clearText();
    if (Platform.OS !== 'web') STT.abort();
    setActiveConversation(null);
    activeConversationRef.current = null;
    setMessages([]);
    setPhase('select');
    setGeneratingConvId(null);
    generatingConvIdRef.current = null;
    appContextRef.current = null;
    setAppIconInfo(null);
    setAppContextDismissed(false);
    //reset capture and selection
    setSession(s => s + 1);
  }, []);

  //let the reply finish in background
  const handOffGeneration = useCallback(() => {
    return BackgroundGeneration.begin(generatingConvIdRef.current ?? '');
  }, []);

  //hardware back
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (closingRef.current) return true;
      closingRef.current = true;
      closeCountRef.current++;
      setClosed(true);
      handOffGeneration();
      playExit(() => {
        resetOverlay();
        BackHandler.exitApp();
      });
      return true;
    });
    return () => handler.remove();
  }, [resetOverlay, playExit, handOffGeneration]);

  //reply continues in a notification
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      //a dismiss already handed it off
      if (state === 'background' && !closingRef.current) {
        handOffGeneration();
      } else if (state === 'active' && generatingConvIdRef.current) {
        BackgroundGeneration.cancel();
      }
    });
    return () => sub.remove();
  }, [handOffGeneration]);

  //text selection hides the chrome like the lasso
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(
      AppEvents.textSelectionDrag,
      (e: { dragging: boolean }) => setIsDrawingSelection(e.dragging)
    );
    return () => sub.remove();
  }, []);

  //reopen via same activity instance
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(AppEvents.overlayReopened, () => {
      //before the resume reaches the app
      OverlayPresence.set(true);
      closingRef.current = false;
      setClosed(false);
      setEntrySettled(false);
      resetOverlay();
      //settings may have changed while closed
      reloadSettings();
      //values were left at their exit end, wind them back
      playEntry();
    });
    return () => sub.remove();
  }, [resetOverlay, reloadSettings, playEntry]);

  //close overlay but keep app alive
  const closeOverlay = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    closeCountRef.current++;
    setClosed(true);
    handOffGeneration();
    //reset only once hidden, so the content does not blank mid exit
    playExit(() => {
      resetOverlay();
      ScreenCapture.close();
    });
  }, [playExit, resetOverlay, handOffGeneration]);

  //home leaves like any other close
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(AppEvents.overlayLeaving, closeOverlay);
    return () => sub.remove();
  }, [closeOverlay]);

  //hand off conversation then close
  const openConversationInApp = useCallback((convId: string) => {
    //app launches while the overlay plays out
    Linking.openURL(`opera://?convId=${convId}`).catch(() => { });
    if (closingRef.current) return;
    closingRef.current = true;
    closeCountRef.current++;
    setClosed(true);
    playExit(() => {
      resetOverlay();
      //close overlay only
      ScreenCapture.close();
    });
  }, [playExit, resetOverlay]);

  //model capabilities for mic auto-start
  useEffect(() => {
    let cancelled = false;
    //reset the gate while the new model's capabilities load
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCapabilitiesReady(false);
    if (selectedModel) {
      AIModule.getModelCapabilities(selectedModel).then(caps => {
        if (!cancelled) {
          setModelCapabilities(caps);
          setCapabilitiesReady(true);
        }
      });
    } else {
      setModelCapabilities([]);
      setCapabilitiesReady(true);
    }
    return () => { cancelled = true; };
  }, [selectedModel, aiService, ollamaUrl]);

  const generateTitle = useCallback(async (convId: string, userMessage: string, images?: string[]) => {
    try {
      let title = '';
      await AIModule.sendOn(
        resolveQuickFlow(selectedModelRef.current),
        SYSTEM_PROMPTS.SUMMARIZE,
        [{ role: 'user', content: userMessage, images }],
        chunk => { title += chunk; },
        undefined,
        { think: false }
      );
      const cleaned = title.trim();
      if (cleaned.length > 0) {
        await DB.renameConversation(convId, cleaned);
        setActiveConversation(prev =>
          prev && prev.id === convId ? { ...prev, name: cleaned } : prev
        );
      }
    } catch (e) {
      //best-effort title keep on failure
      console.warn('Title generation skipped:', (e as any)?.message ?? e);
    }
  }, []);

  const handleSend = useCallback(async (text: string, images?: string[], viaVoice?: boolean) => {
    const model = selectedModelRef.current;
    const instruction = userInstructionRef.current;
    const reflection = selectedReflectionRef.current; //always fresh
    const closes = closeCountRef.current;

    //switch to respond phase while streaming
    goToRespond();

    let conv = activeConversationRef.current;
    let isFirstMessage = false;

    if (!conv) {
      isFirstMessage = true;
      const name = text.length > 30 ? text.slice(0, 30) + '…' : text;
      conv = await DB.createConversation(model || 'unknown', name);
      setActiveConversation(conv);
      activeConversationRef.current = conv;
    }

    const userMsg = await DB.addMessage(conv.id, 'user', text, images);
    if (images && images.length > 0) userMsg.images = images;
    setMessages(prev => [...prev, userMsg]);

    const taskHistory = messagesRef.current
      .filter(m => m.content !== '…')
      .map(m => ({ role: m.role, content: m.content, images: m.images }));
    taskHistory.push({ role: 'user', content: text, images });

    //give model screen context
    //refetch if assist arrived late
    const appContextEnabled = Settings.getCached().useAppContext !== false;
    let ctx = appContextDismissed || !appContextEnabled ? null : appContextRef.current;
    if (appContextEnabled && !appContextDismissed && (!ctx || (!ctx.appPackage && !ctx.screenText))) {
      ctx = await ScreenCapture.getAppContext();
      appContextRef.current = ctx;
    }
    if (ctx && (ctx.appPackage || ctx.screenText)) {
      //reuse chip icon and label
      let iconInfo = appIconInfo;
      if (!iconInfo && ctx.appPackage) {
        iconInfo = await ScreenCapture.getAppIcon(ctx.appPackage);
      }
      const screenText = ctx.screenText?.trim() || null;
      const badge = {
        appPackage: ctx.appPackage ?? null,
        hasScreenText: !!screenText,
        icon: iconInfo?.icon ?? null,
        label: iconInfo?.label ?? null,
        //stored for retries and follow-ups
        text: screenText,
      };
      userMsg.screenContext = badge;
      //patch bubble to show badge
      setMessages(prev => prev.map(m => m.id === userMsg.id ? { ...m, screenContext: badge } : m));
      //persist badge across reloads
      DB.updateMessageScreenContext(userMsg.id, badge).catch(() => { });
    }
    //dismiss chip after first message
    setAppContextDismissed(true);

    const taskSystemPrompt = buildSystemPrompt(model, instruction, screenContextSegment([...messagesRef.current, userMsg]));

    const assistantMsg = await DB.addMessage(conv.id, 'assistant', '…');
    const params = {
      convId: conv.id,
      msgId: assistantMsg.id,
      prompt: text,
      model,
      systemPrompt: taskSystemPrompt,
      history: taskHistory,
      think: reflection === 'none' ? false : reflection,
    };

    //closed while preparing, reply in shade
    if (closeCountRef.current !== closes) {
      const pending = GenerationService.start(params);
      BackgroundGeneration.begin(conv.id);
      if (isFirstMessage) pending.then(run => { if (run.status !== 'error') generateTitle(conv.id, text, images); });
      return;
    }

    setMessages(prev => [...prev, assistantMsg]);

    setGeneratingConvId(conv.id);
    generatingConvIdRef.current = conv.id;
    streamingMsgIdRef.current = assistantMsg.id;
    streamingContentRef.current = '';

    //speak voice replies as they stream
    const finishSpeech = viaVoice && Settings.getCached().autoSpeak ? speakReplyLive(assistantMsg.id) : null;
    const pendingRun = GenerationService.start(params);
    //backgrounded, nothing handed off yet
    if (AppState.currentState === 'background') handOffGeneration();
    const run = await pendingRun;
    finishSpeech?.(run);

    const isError = run.status === 'error';
    const isAborted = run.status === 'aborted';
    streamingContentRef.current = run.content;
    setMessages(prev => prev.map(m =>
      m.id === assistantMsg.id ? { ...m, content: run.content, sources: run.sources ?? m.sources } : m
    ));
    if (!isError) CloudSync.requestAutoSync(0); //push completed ai message right away

    if (isFirstMessage && !isError) generateTitle(conv.id, text, images);

    //propose follow-ups once the reply landed whole
    if (!isError && !isAborted && model) {
      generateSuggestions({
        model,
        userMessage: text,
        assistantMessage: streamingContentRef.current,
        //show each pill once complete
        onPartial: items => setSuggestions({ msgId: assistantMsg.id, items }),
      }).then(items => {
        if (items.length > 0) setSuggestions({ msgId: assistantMsg.id, items });
      });
    }

    //a newer run may own it
    if (streamingMsgIdRef.current === assistantMsg.id) {
      setGeneratingConvId(null);
      generatingConvIdRef.current = null;
      streamingMsgIdRef.current = null;
    }
  }, [generateTitle, goToRespond, appContextDismissed, appIconInfo, handOffGeneration]);

  const handleStop = useCallback(() => {
    const convId = activeConversationRef.current?.id;
    if (convId) GenerationService.stop(convId);
  }, []);

  const handleRegenerate = useCallback(async (aiMessageId: string) => {
    const conv = activeConversationRef.current;
    if (!conv) return;

    if (generatingConvId) {
      GenerationService.stop(conv.id);
    }

    const msgIndex = messagesRef.current.findIndex(m => m.id === aiMessageId);
    if (msgIndex === -1) return;

    const historyUpToHere = messagesRef.current.slice(0, msgIndex);
    const taskHistory = historyUpToHere
      .filter(m => m.content !== '…')
      .map(m => ({ role: m.role, content: m.content, images: m.images }));

    const messagesToDelete = messagesRef.current.slice(msgIndex);
    for (const m of messagesToDelete) {
      await DB.deleteMessage(m.id);
    }
    setMessages([...historyUpToHere]);
    setSuggestions(null);

    //last user prompt drives system prompt
    let regenUserText = '';
    for (let i = historyUpToHere.length - 1; i >= 0; i--) {
      if (historyUpToHere[i].role === 'user') {
        regenUserText = historyUpToHere[i].content;
        break;
      }
    }

    const model = selectedModelRef.current;
    const instruction = userInstructionRef.current;
    const reflection = selectedReflectionRef.current;

    const assistantMsg = await DB.addMessage(conv.id, 'assistant', '…');
    setMessages(prev => [...prev, assistantMsg]);

    setGeneratingConvId(conv.id);
    generatingConvIdRef.current = conv.id;
    streamingMsgIdRef.current = assistantMsg.id;
    streamingContentRef.current = '';

    const run = await GenerationService.start({
      convId: conv.id,
      msgId: assistantMsg.id,
      prompt: regenUserText,
      model,
      systemPrompt: buildSystemPrompt(model, instruction, screenContextSegment(historyUpToHere)),
      history: taskHistory,
      think: reflection === 'none' ? false : reflection,
    });

    const isError = run.status === 'error';
    const isAborted = run.status === 'aborted';
    streamingContentRef.current = run.content;
    setMessages(prev => prev.map(m =>
      m.id === assistantMsg.id ? { ...m, content: run.content, sources: run.sources ?? m.sources } : m
    ));
    if (!isError) CloudSync.requestAutoSync(0); //push completed ai message right away

    if (!isError && !isAborted && model && regenUserText) {
      generateSuggestions({
        model,
        userMessage: regenUserText,
        assistantMessage: streamingContentRef.current,
        onPartial: items => setSuggestions({ msgId: assistantMsg.id, items }),
      }).then(items => {
        if (items.length > 0) setSuggestions({ msgId: assistantMsg.id, items });
      });
    }

    //a newer run may own it
    if (streamingMsgIdRef.current === assistantMsg.id) {
      setGeneratingConvId(null);
      generatingConvIdRef.current = null;
      streamingMsgIdRef.current = null;
    }
  }, [generatingConvId]);

  //native transcript used instead of whisper
  const handleTranscribe = useCallback(async (wavBuffer: ArrayBuffer, localFallback?: string | null): Promise<string | null> => {
    const model = selectedModelRef.current;
    const useRemote = !alwaysWhisper && modelCapabilities.includes('audio') && model;

    if (useRemote) {
      try {
        const base64Audio = 'data:audio/wav;base64,' + arrayBufferToBase64(wavBuffer);
        let transcription = '';
        await AIModule.sendMessage(
          model,
          SYSTEM_PROMPTS.TRANSCRIBE,
          [{ role: 'user', content: 'Transcribe this audio.', images: [base64Audio] }],
          chunk => { transcription += chunk; },
          undefined,
          { think: false }
        );
        const result = transcription.trim();
        if (result) return result;
      } catch (e) {
        console.warn('Remote transcription failed, falling back to local', e);
      }
    }

    if (localFallback !== undefined) return localFallback;

    //fallback or forced whisper
    try {
      const whisperModelName = Settings.getCached().whisperModel || "base";
      if (whisperModelName === "none") {
        setModalConfig({
          title: t("whisper.notConfigured.title"),
          message: t("whisper.notConfigured.message"),
          buttons: [{ text: "OK", onPress: () => setModalVisible(false), style: "primary" }]
        });
        setModalVisible(true);
        return null;
      }

      const isInstalled = await WhisperSTT.isModelInstalled(whisperModelName);
      if (!isInstalled) {
        setModalConfig({
          title: t("whisper.notInstalled.title"),
          message: t("whisper.notInstalled.messageMainApp", { model: whisperModelName }),
          buttons: [{ text: "OK", onPress: () => setModalVisible(false), style: "primary" }]
        });
        setModalVisible(true);
        return null;
      }

      const initialized = await WhisperSTT.init(whisperModelName);
      if (!initialized) {
        setModalConfig({
          title: t("whisper.initError.title"),
          message: t("whisper.initError.message", { model: whisperModelName }),
          buttons: [{ text: "OK", onPress: () => setModalVisible(false), style: "primary" }]
        });
        setModalVisible(true);
        return null;
      }

      return await WhisperSTT.transcribeData(wavBuffer);
    } catch (e) {
      console.error("Whisper transcription failed:", e);
      return null;
    }
  }, [alwaysWhisper, modelCapabilities, t]);

  //refs drive the render here, they are written from the async generation flow
  /* eslint-disable react-hooks/refs */
  const generatingMessageId = streamingMsgIdRef.current;
  const shouldAutoStartMic = capabilitiesReady && autoStartMicSetting.current;
  /* eslint-enable react-hooks/refs */

  //stable props keep the bar memoized
  const appContextEnabled = Settings.getCached().useAppContext !== false;
  const appContextChip = useMemo(
    () => (appContextEnabled && !appContextDismissed && appIconInfo ? { icon: appIconInfo.icon, label: appIconInfo.label } : null),
    [appContextEnabled, appContextDismissed, appIconInfo]
  );
  const dismissAppContext = useCallback(() => setAppContextDismissed(true), []);

  //latest assistant message via reverse scan
  let lastMsg: Message | null = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant') { lastMsg = messages[i]; break; }
  }

  return (
    <GestureHandlerRootView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior="height"
        enabled={phase === 'respond'}
      >
        <Animated.View
          style={[styles.phaseContainer, { opacity: mountOpacity }]}
        >
          {phase === 'select' ? (
            screenAccess ? (
              <>
                <SelectionLayer
                  selection={selection}
                  onChange={select}
                  onVibrate={() => vibrate(10)}
                  onDrawingChange={setIsDrawingSelection}
                  onDismiss={closeOverlay}
                  detections={detections}
                  showDetections={showDetections}
                />
                <TextLayer
                  codes={screenText.codes}
                  onVibrate={() => vibrate(10)}
                />
              </>
            ) : (
              /* nothing to select without screen access, a tap still leaves */
              <Pressable style={StyleSheet.absoluteFill} onPress={closeOverlay} />
            )
          ) : (
            <Animated.View style={[styles.phaseContainer, { opacity: responseOpacity }]} pointerEvents="box-none">
              <LinearGradient
                colors={['rgba(0,0,0,0.60)', 'rgba(0,0,0,1)']}
                style={styles.chatViewWrapper}
                pointerEvents="box-none"
              >
                <ChatView
                  messages={lastMsg ? [lastMsg] : []}
                  conversation={activeConversation}
                  contentTopPadding={insets.top + 56}
                  contentBottomPadding={insets.bottom + 96}
                  hideHeader={true}
                  hideGradients={true}
                  generatingMessageId={generatingMessageId}
                  speakerEnabled={true}
                  onRegenerate={handleRegenerate}
                  canThink={modelCapabilities.includes('thinking') && selectedReflection !== 'none'}
                  dark={true}
                  suggestions={suggestions && lastMsg && suggestions.msgId === lastMsg.id ? suggestions.items : undefined}
                  onSuggestionPress={handleSend}
                />
              </LinearGradient>
              <Pressable
                onPress={buzzPress(closeOverlay)}
                style={pressStyle([styles.floatingButton, styles.floatingButtonLeft, {
                  top: insets.top + 16,
                  backgroundColor: themeColors.surface,
                  boxShadow: `-4px 4px 0px ${themeColors.shadowInk}, 0px 8px 20px rgba(0,0,0,0.35)`,
                }], 'surface')}>
                <AppIconComponent source={closeIcon} style={styles.floatingIcon} tintColor={themeColors.textPrimary} />
              </Pressable>
              {lastMsg && (
                <Pressable
                  onPress={buzzPress(() => openConversationInApp(lastMsg.conversationId))}
                  style={pressStyle([styles.floatingButton, styles.floatingButtonRight, {
                    top: insets.top + 16,
                    backgroundColor: themeColors.surface,
                    boxShadow: `-4px 4px 0px ${themeColors.shadowInk}, 0px 8px 20px rgba(0,0,0,0.35)`,
                  }], 'surface')}>
                  <AppIconComponent source={chatIcon} style={styles.floatingIcon} tintColor={themeColors.textPrimary} />
                </Pressable>
              )}
            </Animated.View>
          )}

          {/* model selector top center, hidden while drawing a lasso */}
          <Animated.View
            style={[styles.topBar, { paddingTop: insets.top + 16, transform: [{ translateY: topBarEntry }] }, isDrawingSelection && styles.hiddenBar]}
            pointerEvents={isDrawingSelection ? 'none' : 'box-none'}
          >
            <Pressable
              style={styles.modelInfoRow}
              onPress={buzzPress(() => {
                Keyboard.dismiss();
                setModelSelectorVisible(v => !v);
              })}>
              <Text style={styles.modelInfoText} numberOfLines={1}>
                {truncateModel(selectedModel ? displayName(selectedModel) : t('modelSelector.none'))}
              </Text>
              <AppIconComponent source={nextIcon} style={styles.modelInfoArrow} resizeMode="contain" tintColor={DarkColors.textSecondary} />
            </Pressable>
          </Animated.View>

          <Reanimated.View
            style={[styles.bottomBarOverlay, isLargeScreen && styles.bottomBarOverlayLarge, bottomBarStyle, isDrawingSelection && styles.hiddenBar]}
            pointerEvents={isDrawingSelection ? 'none' : 'box-none'}
          >
            <OverlayChatBar
              ref={chatBarRef}
              onSend={handleSend}
              incognito={false}
              isGenerating={!!generatingConvId}
              isThinking={!!generatingConvId && (!lastMsg || isReplyThinking(lastMsg.content))}
              onStop={handleStop}
              onTranscribe={handleTranscribe}
              canTranscribeRemotely={!alwaysWhisper && modelCapabilities.includes('audio') && !!selectedModel}
              modelCapabilities={modelCapabilities}
              picker={attachments}
              onOpenSettings={noop}
              autoStartMic={shouldAutoStartMic}
              selection={attachment}
              onSelectionRemove={clearSelection}
              appContextChip={appContextChip}
              onAppContextRemove={dismissAppContext}
            />
          </Reanimated.View>
        </Animated.View>

        <ScreenHalo boost={haloBoost} glow={haloGlow} swell={haloSwell} />

        <NotificationModal
          visible={modalVisible}
          title={modalConfig.title}
          image={modalConfig.image}
          message={modalConfig.message}
          buttons={modalConfig.buttons}
          onClose={() => setModalVisible(false)}
        />

        <AttachmentSheet
          visible={attachments.sheetVisible}
          onClose={attachments.closeSheet}
          onCamera={attachments.openCamera}
          onPickFiles={attachments.pickFiles}
          onPhotos={attachments.pickPhotos}
          recentPhotos={attachments.recentPhotos}
          selectedFiles={attachments.files}
          onSelectRecentPhoto={attachments.toggleRecentPhoto}
          onLongPressRecentPhoto={attachments.toggleRecentPhoto}
          isLargeScreen={isLargeScreen}
        />

        <NotificationModal
          visible={!!attachments.notice}
          title={attachments.notice?.title}
          message={attachments.notice?.message}
          onClose={attachments.clearNotice}
        />

        <VoicePackHost />
        <CodeDownloadHost inOverlay />

        <ModelSelectorDrawer
          visible={modelSelectorVisible}
          onClose={() => setModelSelectorVisible(false)}
          progress={modelSelectorProgress}
          selectedModel={selectedModel}
          selectedReflection={selectedReflection}
          showReflection={modelCapabilities.includes('thinking')}
          aiService={aiService}
          ollamaUrl={ollamaUrl}
          onServiceChange={(service, url) => {
            setAiService(service);
            setOllamaUrl(url);
            //atomic pair, no half-saved state
            Settings.setMany({ aiService: service, ollamaUrl: url });
            AIModule.setMode(service);
            if (url) {
              const tuning = getOllamaTuning(url);
              AIModule.configure(url, tuning.contextLength, tuning.keepAlive);
            }
          }}
          onModelChange={model => {
            setSelectedModel(model);
            selectedModelRef.current = model;
            Settings.set('ollamaModel', model);
            //preload newly selected model
            AIModule.preloadModel(model).catch(() => { });
          }}
          onReflectionChange={setReflection}
          isLargeScreen={isLargeScreen}
          messages={messages}
        />

        <HeadlessWebView />
      </KeyboardAvoidingView>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  phaseContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  chatViewWrapper: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  hiddenBar: {
    opacity: 0,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 10,
  },
  //same as the home screen, fixed light for the dark scrim
  modelInfoRow: {
    //same height as the open chat button
    height: 44,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  modelInfoText: {
    fontFamily: Fonts.mono,
    fontSize: FontSizes.bodyMd,
    color: DarkColors.textSecondary,
  },
  modelInfoArrow: {
    width: 14,
    height: 14,
    transform: [{ rotate: '90deg' }],
  },
  floatingButton: {
    position: 'absolute',
    zIndex: 10,
    width: 44,
    height: 44,
    borderRadius: Radius.window,
    justifyContent: 'center',
    alignItems: 'center',
  } as any,
  floatingButtonLeft: {
    left: Spacing.lg2,
  },
  floatingButtonRight: {
    right: Spacing.lg2,
  },
  floatingIcon: {
    width: 18,
    height: 18,
  },
  bottomBarOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  bottomBarOverlayLarge: {
    bottom: 24,
    right: 24,
    left: 'auto',
    width: 450,
  },
});
