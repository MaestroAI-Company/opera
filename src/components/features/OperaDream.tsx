import { File } from "expo-file-system";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  DeviceEventEmitter,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import HeadlessWebView from "../../../components/HeadlessWebView";
import { SYSTEM_PROMPTS } from "../../../constants/prompts";
import { FontSizes, Fonts, Radius, Spacing, ThemeColors } from "../../../constants/theme";
import { useAnimatedValue } from "../../hooks/useAnimatedValue";
import { ColorsOverride, initTheme, useColors, useDarkColors, useThemedStyles } from "../../hooks/useTheme";
import { getLocale, initI18n, useT } from "../../i18n";
import { AIModule } from "../../services/ai/AIModule";
import { buildSystemPrompt } from "../../services/ai/generation/chatGeneration";
import { GenerationService } from "../../services/ai/generation/GenerationService";
import { hydrateLiteRTCatalog } from "../../services/ai/providers/huggingFaceCatalog";
import { getLiteRTModelLabel, isLiteRTModel } from "../../services/ai/providers/LiteRTProvider";
import { getLocalModelLabel, isLocalModel } from "../../services/ai/providers/LocalProvider";
import { getOllamaTuning, migrateModelSources } from "../../services/ai/providers/sources";
import { resolveQuickFlow } from "../../services/ai/quickFlow";
import { arrayBufferToBase64 } from "../../services/ai/utils/base64";
import { Conversation, DB } from "../../services/db/DatabaseService";
import { AppEvents } from "../../services/events";
import { McpService } from "../../services/mcp/McpService";
import { PluginRegistry } from "../../services/plugins/PluginRegistry";
import { AppSettings, Settings } from "../../services/settings/SettingsService";
import { isRemoteSttConfigured, transcribeWithRemoteStt } from "../../services/speech/RemoteSTTService";
import { STT, WhisperSTT } from "../../services/speech/STTService";
import { NEURAL_ENGINES } from "../../services/speech/engines";
import { TTS } from "../../services/speech/TTSService";
import { onWakeWord, startWakeWord, stopWakeWord } from "../../services/speech/WakeWord";
import "../../services/widgets/registerWidgets";
import { deriveChatDisplay, describeToolCall, LiveTool, renderMarkdown } from "../ui/MarkdownText";
import { StandbyCardData, StandbyCardWidget } from "../widgets/StandbyCardWidget";
import NotificationModal from "../ui/NotificationModal";
import { pressStyle } from "../ui/pressStyle";
import ThinkingIcon from "../ui/ThinkingIcon";
import ButterflyCluster from "./ButterflyCluster";
import { FlashingText } from "./ChatView";
import VoiceGrid from "./VoiceGrid";
import AppIcon from "../ui/AppIcon";
import { ModelSelectorDrawer } from "./ModelSelector";
import { vibrate } from "@/services/haptics";
import micIcon from "../../../assets/icons/microphone.svg";
import stopIcon from "../../../assets/icons/stop.svg";
import linkIcon from "../../../assets/icons/hyperlink2.svg";
import { buzzPress } from "../ui/buzzPress";

const STANDBY_SEGMENT = `\n\n---\n\n${SYSTEM_PROMPTS.STANDBY}`;
const CARD_FENCE = /```widget id="standby_card"[^\n]*\n?([\s\S]*?)(```|$)/;
const WIDGET_FENCE = /```(?:widget|toolwidget)\b[^\n]*\n?[\s\S]*?(?:```|$)/g;

//same silence window as the chat bar
const VAD_SILENCE_MS = 1500;
//recognizer may never send its end event
//web whisper only starts after stop
const STOP_TIMEOUT_MS = Platform.OS === "web" ? 30000 : 3000;
//follow up gives up without speech
//under the web recorder own timeout
const FOLLOW_UP_SILENCE_MS = 4000;
//ambient noise can hold the vad open
const MAX_LISTEN_MS = 20000;
//inactivity before the sleep phase
const SLEEP_DELAY_MS = 15000;
//counted from the last spoken word
const REPLY_SLEEP_DELAY_MS = 10000;
const SLEEP_OPACITY = 0.65;
const SLEEP_SCALE = 1.1;
const BUTTON_HEIGHT = 44;
//anti burn-in distance from the section center
const BURN_IN_SHIFT = 15;

//the router layout never mounts here
//static web render has no window
if (typeof window !== "undefined") {
  initTheme();
  initI18n();
}

type Turn = { role: "user" | "assistant"; content: string };
type VoiceState = "idle" | "listening" | "transcribing";

//random point on a circle around the center
function randomShift(): { x: number; y: number } {
  const angle = Math.random() * 2 * Math.PI;
  return { x: Math.cos(angle) * BURN_IN_SHIFT, y: Math.sin(angle) * BURN_IN_SHIFT };
}

function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const delay = 60000 - (now.getSeconds() * 1000 + now.getMilliseconds());
    const timer = setTimeout(() => setNow(new Date()), delay);
    return () => clearTimeout(timer);
  }, [now]);
  return now;
}

//locale clock without am pm
function formatTime(date: Date): string {
  return new Intl.DateTimeFormat(getLocale(), { hour: "numeric", minute: "2-digit" })
    .formatToParts(date)
    .filter((part) => part.type !== "dayPeriod")
    .map((part) => part.value)
    .join("")
    .trim();
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat(getLocale(), { weekday: "short", day: "numeric", month: "short" }).format(date);
}

function parseCard(content: string): StandbyCardData | null {
  const match = content.match(CARD_FENCE);
  if (!match || match[2] !== "```") return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

//widgets go to the right section
function splitWidgets(content: string): { text: string; card: StandbyCardData | null; widgets: string } {
  const card = parseCard(content);
  const rest = content.replace(CARD_FENCE, "");
  const widgets = rest.match(WIDGET_FENCE) ?? [];
  return { text: rest.replace(WIDGET_FENCE, "").trim(), card, widgets: widgets.join("\n\n") };
}

//spoken text ending on a question
function asksBack(content: string): boolean {
  const { finalContent } = deriveChatDisplay(content, false, null);
  return /[?？]$/.test(finalContent.replace(/```[\s\S]*?(?:```|$)/g, "").trim());
}

//any link with a scheme and a label
function cardAction(card: StandbyCardData | null): { label: string; url: string } | null {
  const open = card?.open;
  if (!open?.label || typeof open.url !== "string" || !/^[a-z][a-z0-9+.-]*:/i.test(open.url)) return null;
  return open;
}

function modelLabel(model: string): string {
  if (isLocalModel(model)) return getLocalModelLabel(model, true);
  if (isLiteRTModel(model)) return getLiteRTModelLabel(model);
  return model;
}

export default function OperaDreamRoot() {
  const darkColors = useDarkColors();
  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <GestureHandlerRootView style={rootStyles.fill}>
          {/* dark screen ignores the app theme */}
          <ColorsOverride.Provider value={darkColors}>
            <OperaDream />
          </ColorsOverride.Provider>
        </GestureHandlerRootView>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

function OperaDream() {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const insets = useSafeAreaInsets();
  const now = useMinute();

  const [landscape, setLandscape] = useState(true);
  const [butterflySize, setButterflySize] = useState(0);

  const [selectedModel, setSelectedModel] = useState("");
  const [aiService, setAiService] = useState("ollama");
  const [ollamaUrl, setOllamaUrl] = useState("");
  const [selectedReflection, setSelectedReflection] = useState("none");
  const [modelCapabilities, setModelCapabilities] = useState<string[]>([]);
  const [modelSelectorVisible, setModelSelectorVisible] = useState(false);
  const modelSelectorProgress = useAnimatedValue(0);
  const [incognito, setIncognito] = useState(false);
  const [showIncognitoButton, setShowIncognitoButton] = useState(true);
  const [antiBurnIn, setAntiBurnIn] = useState(true);
  const [wakeWord, setWakeWord] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [whisperMissing, setWhisperMissing] = useState(false);
  const [voiceMissing, setVoiceMissing] = useState(false);
  //keeps the wake word off the mic
  const [awaitingFollowUp, setAwaitingFollowUp] = useState(false);

  const [answer, setAnswer] = useState<{ msgId: string; content: string } | null>(null);
  const [generatingConvId, setGeneratingConvId] = useState<string | null>(null);
  const [voice, setVoice] = useState<VoiceState>("idle");
  //mic level read by the voice wave
  const volumeRef = useRef(0);
  const getVolume = useCallback(() => volumeRef.current, []);
  const [sleeping, setSleeping] = useState(false);
  const [lastTouch, setLastTouch] = useState(0);
  const actionsOpacity = useAnimatedValue(1);

  //async voice and generation flows read these
  const selectedModelRef = useRef("");
  const reflectionRef = useRef("none");
  const incognitoRef = useRef(false);
  const capabilitiesRef = useRef<string[]>([]);
  useEffect(() => { selectedModelRef.current = selectedModel; }, [selectedModel]);
  useEffect(() => { reflectionRef.current = selectedReflection; }, [selectedReflection]);
  useEffect(() => { incognitoRef.current = incognito; }, [incognito]);
  useEffect(() => { capabilitiesRef.current = modelCapabilities; }, [modelCapabilities]);

  const convRef = useRef<Conversation | null>(null);
  const historyRef = useRef<Turn[]>([]);

  const liveTextRef = useRef("");
  const audioUriRef = useRef<string | null>(null);
  const vadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listenCapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  //reply whose end reopens the mic
  const followUpRef = useRef<string | null>(null);
  //first of end event or timeout wins
  const settledRef = useRef(true);

  const applySettings = useCallback((loaded: AppSettings) => {
    const s = migrateModelSources(loaded);
    if (s.ollamaModel) setSelectedModel(s.ollamaModel);
    setAiService(s.aiService);
    setOllamaUrl(s.ollamaUrl);
    setShowIncognitoButton(s.dreamIncognitoButton);
    setAntiBurnIn(s.dreamAntiBurnIn);
    setWakeWord(s.dreamWakeWord);
    const tuning = getOllamaTuning(s.ollamaUrl);
    AIModule.configure(s.ollamaUrl, tuning.contextLength, tuning.keepAlive);
    AIModule.setMode(s.aiService);
    STT.setLanguage(s.whisperLanguage);
  }, []);

  useEffect(() => {
    const init = async () => {
      try {
        await Promise.all([DB.init(), Settings.init()]);
        await hydrateLiteRTCatalog();
        applySettings(await Settings.load());
      } catch (e) {
        console.warn("Failed to load settings in the dream", e);
      }
      PluginRegistry.init().then(() => PluginRegistry.loadAll()).catch(() => { });
      McpService.init().then(() => McpService.connectAll()).catch(() => { });
    };
    init();
  }, [applySettings]);

  //settings edited elsewhere in this process
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(AppEvents.settingsChanged, () => {
      Settings.load().then(applySettings).catch(() => { });
    });
    return () => sub.remove();
  }, [applySettings]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedModel) return;
    AIModule.getModelCapabilities(selectedModel).then((caps) => {
      if (!cancelled) setModelCapabilities(caps);
    });
    return () => { cancelled = true; };
  }, [selectedModel, aiService, ollamaUrl]);

  useEffect(() => {
    return GenerationService.subscribe((run) => {
      if (run.status !== "streaming") return;
      setAnswer((prev) => (prev && prev.msgId === run.msgId ? { msgId: prev.msgId, content: run.content } : prev));
    });
  }, []);

  useEffect(() => TTS.subscribe(() => setSpeaking(TTS.isSpeaking())), []);

  //voice leaves the mic free on exit
  useEffect(() => {
    return () => {
      clearTimeout(vadTimerRef.current);
      clearTimeout(stopTimerRef.current);
      clearTimeout(silenceTimerRef.current);
      clearTimeout(listenCapTimerRef.current);
      followUpRef.current = null;
      STT.abort();
      TTS.stop();
    };
  }, []);

  //tool running right now
  const [liveTool, setLiveTool] = useState<LiveTool>(null);
  useEffect(() => {
    if (!generatingConvId) return;
    const read = () => setLiveTool({
      name: AIModule.SharedGenerationState.activeToolName,
      args: AIModule.SharedGenerationState.activeToolArgs,
    });
    const unsub = AIModule.SharedGenerationState.subscribe(read);
    //catch up with the store missed before subscribing
    read();
    return unsub;
  }, [generatingConvId]);

  const generateTitle = async (convId: string, userMessage: string) => {
    try {
      let title = "";
      await AIModule.sendOn(
        resolveQuickFlow(selectedModelRef.current),
        SYSTEM_PROMPTS.SUMMARIZE,
        [{ role: "user", content: userMessage }],
        (chunk) => { title += chunk; },
        undefined,
        { think: false }
      );
      const cleaned = title.trim();
      if (cleaned.length > 0) await DB.renameConversation(convId, cleaned);
    } catch (e) {
      //a failed title is not worth surfacing
      console.warn("Title generation skipped:", (e as any)?.message ?? e);
    }
  };

  //same flow as the app home
  const ask = async (text: string) => {
    //covers the gap before the db rows exist
    setAnswer({ msgId: "", content: "…" });
    const model = selectedModelRef.current;
    const isIncognito = incognitoRef.current;
    let conv = convRef.current;
    const isFirstMessage = !conv;
    if (!conv) {
      const name = text.length > 30 ? text.slice(0, 30) + "…" : text;
      conv = isIncognito
        ? { id: "incognito_" + Date.now(), name, model: model || "unknown", createdAt: Date.now(), updatedAt: Date.now() }
        : await DB.createConversation(model || "unknown", name);
      convRef.current = conv;
    }

    const history: Turn[] = [...historyRef.current, { role: "user", content: text }];
    historyRef.current = history;
    let msgId = "msg_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
    if (!isIncognito) {
      await DB.addMessage(conv.id, "user", text);
      msgId = (await DB.addMessage(conv.id, "assistant", "…")).id;
    }
    setAnswer({ msgId, content: "…" });
    setGeneratingConvId(conv.id);

    const reflection = reflectionRef.current;
    const run = await GenerationService.start({
      convId: conv.id,
      msgId,
      prompt: text,
      model,
      systemPrompt: buildSystemPrompt(model, Settings.getCached().instruction, STANDBY_SEGMENT),
      history,
      think: reflection === "none" ? false : reflection,
      persist: !isIncognito,
      noModelMessage: t("dream.noModel"),
    });

    setAnswer({ msgId, content: run.content });
    setGeneratingConvId(null);
    historyRef.current = [...historyRef.current, { role: "assistant", content: run.content }];

    const isError = run.status === "error";
    if (isFirstMessage && !isIncognito && !isError) generateTitle(conv.id, text);
    //dream replies are always spoken
    if (!isError) {
      followUpRef.current = asksBack(run.content) ? msgId : null;
      setAwaitingFollowUp(!!followUpRef.current);
      TTS.speak(run.content, {
        language: Settings.getCached().language,
        id: msgId,
        //ref filters out stopped speech
        onDone: () => {
          if (followUpRef.current !== msgId) return;
          followUpRef.current = null;
          startListeningRef.current(true);
        },
      });
    }
  };

  //audio models and remote stt hear the raw recording
  const resolveTranscript = async (localText: string | null): Promise<string | null> => {
    const uri = audioUriRef.current;
    audioUriRef.current = null;
    if (!uri) return localText;
    const s = Settings.getCached();
    const model = selectedModelRef.current;
    const canRemoteStt = !s.alwaysWhisper && isRemoteSttConfigured(s);
    const canAudioModel = !s.alwaysWhisper && capabilitiesRef.current.includes("audio") && !!model;
    if (!canRemoteStt && !canAudioModel) return localText;
    try {
      //web recordings are blob urls
      const wavBuffer = Platform.OS === "web" ? await (await fetch(uri)).arrayBuffer() : await new File(uri).arrayBuffer();
      if (canRemoteStt) {
        try {
          const remoteText = await transcribeWithRemoteStt(wavBuffer, s.whisperLanguage);
          return remoteText || localText;
        } catch (e) {
          console.warn("Remote STT failed, falling back", e);
        }
      }
      if (!canAudioModel) return localText;
      let transcription = "";
      await AIModule.sendMessage(
        model,
        SYSTEM_PROMPTS.TRANSCRIBE,
        [{ role: "user", content: "Transcribe this audio.", images: ["data:audio/wav;base64," + arrayBufferToBase64(wavBuffer)] }],
        (chunk) => { transcription += chunk; },
        undefined,
        { think: false }
      );
      return transcription.trim() || localText;
    } catch (e) {
      console.warn("Remote transcription failed, keeping the local transcript", e);
      return localText;
    }
  };

  const settle = async () => {
    if (settledRef.current) return;
    settledRef.current = true;
    clearTimeout(vadTimerRef.current);
    clearTimeout(stopTimerRef.current);
    clearTimeout(silenceTimerRef.current);
    clearTimeout(listenCapTimerRef.current);
    const text = await resolveTranscript(liveTextRef.current.trim() || null);
    liveTextRef.current = "";
    setVoice("idle");
    if (text) ask(text).catch((e) => console.warn("Dream question failed", e));
  };

  const stopListening = () => {
    clearTimeout(vadTimerRef.current);
    clearTimeout(silenceTimerRef.current);
    clearTimeout(listenCapTimerRef.current);
    setVoice("transcribing");
    STT.stop();
    stopTimerRef.current = setTimeout(settle, STOP_TIMEOUT_MS);
  };

  const startListening = async (followUp = false) => {
    followUpRef.current = null;
    //the mic would hear the previous reply
    TTS.stop();
    //stt needs the mic to itself
    await stopWakeWord();
    const granted = await STT.requestPermissions();
    if (!granted) {
      setAwaitingFollowUp(false);
      setAnswer({ msgId: "", content: t("chatbar.micPermission.message") });
      return;
    }
    let locale = Settings.getCached().whisperLanguage || "en-US";
    if (locale === "auto" || locale.length > 5) locale = "en-US";
    const cachedSettings = Settings.getCached();
    const canTranscribeRemotely =
      !cachedSettings.alwaysWhisper &&
      (isRemoteSttConfigured(cachedSettings) ||
        (capabilitiesRef.current.includes("audio") && !!selectedModelRef.current));
    //web needs whisper or audio model
    if (Platform.OS === "web" && !canTranscribeRemotely) {
      const whisperModel = Settings.getCached().whisperModel || "base";
      if (whisperModel === "none" || !(await WhisperSTT.isModelInstalled(whisperModel))) {
        setWhisperMissing(true);
        setAwaitingFollowUp(false);
        return;
      }
    }
    //replies need the neural voice
    const engine = NEURAL_ENGINES[Settings.getCached().ttsEngine];
    if (engine?.isSupported() && !engine.isInstalled()) {
      setVoiceMissing(true);
      setAwaitingFollowUp(false);
      return;
    }
    liveTextRef.current = "";
    audioUriRef.current = null;
    settledRef.current = false;
    setVoice("listening");
    setAwaitingFollowUp(false);
    const fail = (e: unknown) => {
      console.warn("Dream voice input failed:", e);
      settledRef.current = true;
      clearTimeout(vadTimerRef.current);
      clearTimeout(stopTimerRef.current);
      clearTimeout(silenceTimerRef.current);
      clearTimeout(listenCapTimerRef.current);
      setVoice("idle");
    };
    //unanswered follow up closes the mic
    if (followUp) {
      silenceTimerRef.current = setTimeout(() => {
        settledRef.current = true;
        clearTimeout(vadTimerRef.current);
        clearTimeout(listenCapTimerRef.current);
        STT.abort();
        liveTextRef.current = "";
        setVoice("idle");
      }, FOLLOW_UP_SILENCE_MS);
    }
    listenCapTimerRef.current = setTimeout(stopListening, MAX_LISTEN_MS);
    try {
      STT.start(locale, {
        onPartial: (text) => {
          if (!text) return;
          liveTextRef.current = text;
          clearTimeout(silenceTimerRef.current);
        },
        onFinal: (text) => { if (text) liveTextRef.current = text; },
        onVolume: (v) => { volumeRef.current = v > 0 ? v / 10 : 0; },
        onSpeechStart: () => {
          clearTimeout(vadTimerRef.current);
          clearTimeout(silenceTimerRef.current);
        },
        //stop once the speaker stays quiet
        onSpeechEnd: () => {
          clearTimeout(vadTimerRef.current);
          vadTimerRef.current = setTimeout(stopListening, VAD_SILENCE_MS);
        },
        onAudioFile: (uri) => { audioUriRef.current = uri; },
        onError: fail,
        onDone: settle,
      }, canTranscribeRemotely && STT.supportsRecording());
    } catch (e) {
      fail(e);
    }
  };

  const handleMicPress = () => {
    vibrate(10);
    if (generatingConvId) GenerationService.stop(generatingConvId);
    else if (voice === "listening") stopListening();
    else if (voice === "idle") startListening();
  };

  const busy = voice !== "idle" || !!generatingConvId;

  //only while the mic is free
  useEffect(() => {
    if (!wakeWord || busy || speaking || whisperMissing || voiceMissing || awaitingFollowUp) return;
    startWakeWord();
    return () => { stopWakeWord(); };
  }, [wakeWord, busy, speaking, whisperMissing, voiceMissing, awaitingFollowUp]);

  //detection acts like a mic tap
  const startListeningRef = useRef(startListening);
  useEffect(() => { startListeningRef.current = startListening; });
  useEffect(() => onWakeWord(() => {
    vibrate(10);
    setSleeping(false);
    setLastTouch(Date.now());
    startListeningRef.current();
  }), []);

  //every touch or spoken reply restarts the countdown
  const hasReply = answer !== null;
  useEffect(() => {
    if (sleeping || busy || speaking || awaitingFollowUp || modelSelectorVisible) return;
    const timer = setTimeout(() => setSleeping(true), hasReply ? REPLY_SLEEP_DELAY_MS : SLEEP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [sleeping, busy, speaking, awaitingFollowUp, modelSelectorVisible, lastTouch, hasReply]);

  //sleep drops the conversation back to the clock
  useEffect(() => {
    if (!sleeping) return;
    followUpRef.current = null;
    setAwaitingFollowUp(false);
    TTS.stop();
    setAnswer(null);
    convRef.current = null;
    historyRef.current = [];
  }, [sleeping]);

  useEffect(() => {
    Animated.timing(actionsOpacity, { toValue: sleeping ? 0 : 1, duration: 300, useNativeDriver: true }).start();
  }, [sleeping, actionsOpacity]);

  //clock and butterflies dim while sleeping
  const contentOpacity = actionsOpacity.interpolate({ inputRange: [0, 1], outputRange: [SLEEP_OPACITY, 1] });
  //left and right sections grow while sleeping
  const sleepScale = { transform: [{ scale: actionsOpacity.interpolate({ inputRange: [0, 1], outputRange: [SLEEP_SCALE, 1] }) }] };
  const actionsStyle = [
    styles.buttonRow,
    landscape && [styles.floatingRow, { bottom: insets.bottom + Spacing.xxl, left: insets.left + Spacing.xxl }],
    { opacity: actionsOpacity, pointerEvents: sleeping ? "none" : "auto" } as const,
  ];
  const conversing = answer !== null || voice !== "idle";
  const { text: answerText, card, widgets } = useMemo(() => splitWidgets(answer?.content ?? ""), [answer?.content]);
  const cardOpen = cardAction(card);
  const canThink = modelCapabilities.includes("thinking") && selectedReflection !== "none";
  const display = useMemo(
    () => (hasReply ? deriveChatDisplay(answerText, !!generatingConvId, liveTool, canThink) : null),
    [hasReply, answerText, generatingConvId, liveTool, canThink]
  );
  const showMarkdown = !!display?.showMarkdown;
  const finalContent = display?.finalContent ?? "";
  //reparse only when the text changes
  const markdown = useMemo(
    () => (showMarkdown ? renderMarkdown(finalContent, incognito, true) : null),
    [showMarkdown, finalContent, incognito]
  );
  const widgetsMarkdown = useMemo(
    () => (widgets ? renderMarkdown(widgets, incognito, true) : null),
    [widgets, incognito]
  );
  //steps only when reflection is on
  const thought = canThink && display?.showThinkingRow ? display.currentThought : "";
  const toolCalls = display?.showToolsRow ? display.toolCalls : [];
  const lastTool = toolCalls.length > 0 ? describeToolCall(toolCalls[toolCalls.length - 1]) : null;
  const working = voice === "transcribing" || !!display?.showThinkingRow || !!lastTool;
  const answerView = (
    <>
      {working && (
        <View style={styles.activityRow}>
          <ThinkingIcon incognito={incognito} />
          <View style={styles.activityLines}>
            {!!thought && <FlashingText text={thought} style={styles.activityText} />}
            {!!lastTool && (
              <FlashingText
                text={`${toolCalls.length}. ${lastTool.name}${lastTool.detail ? ` · ${lastTool.detail}` : ""}`}
                style={styles.activityText}
              />
            )}
          </View>
        </View>
      )}
      {!display?.showThinkingRow && markdown}
    </>
  );

  const time = formatTime(now);

  //sections drift every minute but only while sleeping
  const shifts = useMemo(
    () => (antiBurnIn && sleeping ? { left: randomShift(), right: randomShift() } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [antiBurnIn, sleeping, now]
  );
  const sectionStyle = (side: "left" | "right") => [
    StyleSheet.absoluteFill,
    styles.center,
    {
      transform: [
        ...sleepScale.transform,
        { translateX: shifts?.[side].x ?? 0 },
        { translateY: shifts?.[side].y ?? 0 },
      ],
    },
  ];

  const micButton = (
    <Pressable
      onPress={handleMicPress}
      style={pressStyle(
        [styles.button, styles.micButton, incognito && styles.micButtonIncognito, busy ? styles.stopButton : conversing && styles.wideButton],
        incognito ? { backgroundColor: Colors.incognitoPressed } : "primary"
      )}
    >
      <AppIcon source={busy ? stopIcon : micIcon} style={styles.micIcon} tintColor={Colors.textOnPrimary} />
    </Pressable>
  );

  const modelButton = (
    <Pressable
      onPress={buzzPress(() => setModelSelectorVisible((v) => !v))}
      style={pressStyle([styles.button, styles.surfaceButton], { backgroundColor: Colors.surfacePressed })}
    >
      <Text style={styles.buttonLabel} numberOfLines={1}>
        {selectedModel ? modelLabel(selectedModel) : t("dream.model")}
      </Text>
    </Pressable>
  );

  const incognitoButton = (
    <Pressable
      onPress={() => {
        vibrate(10);
        setIncognito((v) => !v);
      }}
      style={pressStyle(
        [styles.button, styles.surfaceButton, incognito && styles.incognitoButtonActive],
        incognito ? { backgroundColor: Colors.incognitoPressed } : { backgroundColor: Colors.surfacePressed }
      )}
    >
      <Text style={[styles.buttonLabel, incognito && styles.buttonLabelActive]} numberOfLines={1}>
        {t("dream.incognito")}
      </Text>
    </Pressable>
  );

  //landscape floats the row over the content
  const actions = (withIncognito: boolean) => (
    <Animated.View style={actionsStyle}>
      {micButton}
      {voice === "idle" && modelButton}
      {withIncognito && incognitoButton}
    </Animated.View>
  );

  const idleLayout = (
    <>
      <View style={[styles.fill, landscape ? styles.row : styles.column]}>
        <View style={styles.fill}>
          <Animated.View style={sectionStyle("left")}>
            <View style={styles.clockGroup}>
              <Text style={styles.time} numberOfLines={1} adjustsFontSizeToFit>{time}</Text>
              <Text style={styles.date} numberOfLines={1}>{formatDate(now)}</Text>
            </View>
          </Animated.View>
        </View>
        <View
          style={styles.fill}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            setButterflySize(Math.min(width, height));
          }}
        >
          <Animated.View style={sectionStyle("right")}>
            {butterflySize > 0 && (
              <ButterflyCluster incognito={incognito} style={{ width: butterflySize, height: butterflySize }} />
            )}
          </Animated.View>
        </View>
      </View>
      {!landscape && actions(showIncognitoButton)}
    </>
  );

  const answerScroll = (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={[styles.answerContent, landscape && (cardOpen ? styles.linkClearance : styles.floatingClearance)]}
    >
      {answerView}
    </ScrollView>
  );

  const sideView = (!!card || !!widgetsMarkdown) && (
    <View style={[styles.fill, styles.column, styles.sideColumn]}>
      {!!widgetsMarkdown && (
        <ScrollView style={styles.fill} contentContainerStyle={styles.widgetsContent}>
          {widgetsMarkdown}
        </ScrollView>
      )}
      {!!card && <StandbyCardWidget.component data={card} incognito={incognito} />}
    </View>
  );

  const linkButton = cardOpen && (
    <Pressable
      onPress={buzzPress(() => Linking.openURL(cardOpen.url).catch(() => { }))}
      style={pressStyle([styles.button, styles.surfaceButton, styles.linkButton], { backgroundColor: Colors.surfacePressed })}
    >
      <AppIcon source={linkIcon} style={styles.micIcon} tintColor={Colors.textSecondary} />
      <Text style={styles.buttonLabel} numberOfLines={1}>{cardOpen.label}</Text>
    </Pressable>
  );

  const conversationLayout = landscape ? (
    <View style={[styles.fill, styles.row]}>
      <View style={[styles.fill, styles.column]}>
        {answerScroll}
      </View>
      <View style={styles.fill}>{sideView}</View>
    </View>
  ) : (
    <View style={[styles.fill, styles.column]}>
      {answerScroll}
      {sideView}
      {linkButton}
      {actions(false)}
    </View>
  );

  return (
    <View
      style={styles.root}
      //a sleep tap only wakes the screen
      onTouchStart={() => {
        setSleeping(false);
        setLastTouch(Date.now());
      }}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setLandscape(width > height);
      }}
    >
      {/* under the content so the buttons stay tappable */}
      {voice === "listening" && (
        <VoiceGrid
          getVolume={getVolume}
          color={incognito ? Colors.incognito : Colors.primary}
          style={styles.voiceBand}
        />
      )}
      <Animated.View
        style={[
          styles.content,
          {
            opacity: contentOpacity,
            paddingTop: insets.top + Spacing.xxl,
            paddingBottom: insets.bottom + Spacing.xxl,
            paddingLeft: insets.left + Spacing.xxl,
            paddingRight: insets.right + Spacing.xxl,
          },
        ]}
      >
        {conversing ? conversationLayout : idleLayout}
      </Animated.View>

      {landscape && conversing && !!linkButton && (
        <View style={[styles.floatingLink, { bottom: insets.bottom + Spacing.xxl + BUTTON_HEIGHT + Spacing.lg, left: insets.left + Spacing.xxl }]}>
          {linkButton}
        </View>
      )}
      {landscape && actions(!conversing && showIncognitoButton)}

      <ModelSelectorDrawer
        visible={modelSelectorVisible}
        onClose={() => setModelSelectorVisible(false)}
        progress={modelSelectorProgress}
        selectedModel={selectedModel}
        selectedReflection={selectedReflection}
        showReflection={modelCapabilities.includes("thinking")}
        aiService={aiService}
        ollamaUrl={ollamaUrl}
        onServiceChange={(service, url) => {
          setAiService(service);
          setOllamaUrl(url);
          Settings.set("aiService", service);
          Settings.set("ollamaUrl", url);
          AIModule.setMode(service);
          if (url) {
            const tuning = getOllamaTuning(url);
            AIModule.configure(url, tuning.contextLength, tuning.keepAlive);
          }
        }}
        onModelChange={(model) => {
          setSelectedModel(model);
          Settings.set("ollamaModel", model);
          AIModule.preloadModel(model).catch(() => { });
        }}
        onReflectionChange={setSelectedReflection}
        //no trigger to anchor to, so always the bottom sheet
        isLargeScreen={false}
      />

      <NotificationModal
        visible={whisperMissing}
        title={t("whisper.notInstalled.title")}
        message={t("dream.whisperRequired")}
        buttons={[{ text: "OK", onPress: () => setWhisperMissing(false), style: "primary" }]}
        onClose={() => setWhisperMissing(false)}
      />

      <NotificationModal
        visible={voiceMissing}
        title={t("dream.voiceMissing.title")}
        message={t("dream.voiceRequired")}
        buttons={[{ text: "OK", onPress: () => setVoiceMissing(false), style: "primary" }]}
        onClose={() => setVoiceMissing(false)}
      />

      <HeadlessWebView />
    </View>
  );
}

const rootStyles = StyleSheet.create({
  fill: { flex: 1 },
});

const makeStyles = (Colors: ThemeColors) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.screensaverBackground,
  },
  content: {
    flex: 1,
    gap: Spacing.xxl,
  },
  fill: {
    flex: 1,
  },
  row: {
    flexDirection: "row",
    gap: Spacing.xxl,
  },
  column: {
    flexDirection: "column",
    gap: Spacing.xxl,
  },
  center: {
    alignItems: "center",
    justifyContent: "center",
  },
  clockGroup: {
    alignItems: "center",
    justifyContent: "center",
  },
  time: {
    fontFamily: Fonts.display,
    fontSize: FontSizes.displayClock,
    //tight line box so the digits sit centered
    lineHeight: FontSizes.displayClock,
    includeFontPadding: false,
    color: Colors.textPrimary,
    textAlign: "center",
  },
  date: {
    fontFamily: Fonts.mono,
    fontSize: FontSizes.xxxl,
    includeFontPadding: false,
    color: Colors.textPrimary,
    textAlign: "center",
  },
  answerContent: {
    paddingBottom: Spacing.xxl,
  },
  buttonRow: {
    flexDirection: "row",
    gap: Spacing.lg,
  },
  //half width, bottom left over the content
  floatingRow: {
    position: "absolute",
    width: "50%",
  },
  //keeps text clear of the floating row
  floatingClearance: {
    paddingBottom: BUTTON_HEIGHT + Spacing.xxl,
  },
  //same layout as the chat thinking row
  activityRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.lg2,
  },
  activityLines: {
    flexShrink: 1,
    gap: Spacing.sm,
  },
  //read from across the room
  activityText: {
    fontSize: FontSizes.lg,
  },
  //centered when alone in the section
  widgetsContent: {
    flexGrow: 1,
    justifyContent: "center",
  },
  //card sits at the bottom and grows up
  sideColumn: {
    justifyContent: "flex-end",
  },
  //row plus the source link above it
  linkClearance: {
    paddingBottom: BUTTON_HEIGHT * 2 + Spacing.lg + Spacing.xxl,
  },
  floatingLink: {
    position: "absolute",
    width: "50%",
  },
  linkButton: {
    flex: 0,
    flexDirection: "row",
    gap: Spacing.md,
    alignSelf: "flex-start",
  },
  button: {
    flex: 1,
    height: BUTTON_HEIGHT,
    borderRadius: Radius.xxl,
    borderWidth: 2,
    paddingHorizontal: Spacing.lg2,
    alignItems: "center",
    justifyContent: "center",
  },
  //same glow as the chat composer
  micButton: {
    backgroundColor: Colors.primary,
    borderColor: Colors.borderOnPrimary,
    boxShadow: `2px 6px 22px ${Colors.primary}`,
    elevation: 8,
  },
  micButtonIncognito: {
    backgroundColor: Colors.incognito,
    boxShadow: `2px 6px 15px ${Colors.incognito}`,
  },
  wideButton: {
    flex: 2,
  },
  //square stop button while busy
  stopButton: {
    flex: 0,
    width: BUTTON_HEIGHT,
  },
  micIcon: {
    width: 18,
    height: 18,
  },
  surfaceButton: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
  },
  incognitoButtonActive: {
    backgroundColor: Colors.incognito,
    borderColor: Colors.borderOnPrimary,
  },
  buttonLabel: {
    fontFamily: Fonts.mono,
    fontSize: FontSizes.caption,
    color: Colors.textSecondary,
  },
  buttonLabelActive: {
    color: Colors.textOnPrimary,
  },
  //full width band along the bottom edge
  voiceBand: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 120,
  },
});

