import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { TextInputWrapper } from "expo-paste-input";
import {
  forwardRef,
  Fragment,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BackHandler,
  DeviceEventEmitter,
  Image,
  Keyboard,
  LayoutChangeEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextLayoutEventData,
  TextLayoutLine,
  Vibration,
  View,
} from "react-native";
import Reanimated, {
  cancelAnimation,
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import addIcon from "../../../assets/icons/add.svg";
import nextWhiteIcon from "../../../assets/icons/arrow.svg";
import cancelIcon from "../../../assets/icons/cancel2.svg";
import widgetIcon from "../../../assets/icons/code2.svg";
import pencilIcon from "../../../assets/icons/edit2.svg";
import fileIcon from "../../../assets/icons/file.svg";
import liveIcon from "../../../assets/icons/live.svg";
import micIcon from "../../../assets/icons/microphone.svg";
import stopIcon from "../../../assets/icons/stop.svg";
import toolIcon from "../../../assets/icons/tool2.svg";
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import { useResponsive } from "../../hooks/useResponsive";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import {
  findMentionSpans,
  listMentionables,
  MentionSpan,
} from "../../services/ai/mentions";
import {
  extractDocument,
  formatDocumentsForPrompt,
  type ExtractedDocument,
} from "../../services/documents/DocumentService";
import { AppEvents } from "../../services/events";
import { isOverlayWindow } from "../../services/overlay/desktopOverlay";
import { hasPlatformFeature } from "../../services/platform";
import { Settings } from "../../services/settings/SettingsService";
import { playCue, preloadCues } from "../../services/speech/CuePlayer";
import { STT, WhisperSTT } from "../../services/speech/STTService";
import { TTS } from "../../services/speech/TTSService";
import { buildWavBuffer } from "../../services/speech/wav";
import AppIcon from "../ui/AppIcon";
import { buzzPress } from "../ui/buzzPress";
import { LIFT_IN, LIFT_OUT } from "../ui/holdLift";
import IconButton from "../ui/IconButton";
import NotificationModal from "../ui/NotificationModal";
import { pressStyle } from "../ui/pressStyle";
import {
  classifyAttachment,
  type AttachmentKind,
  type Attachments,
  type SelectedFile,
} from "./AttachmentSheet";
import ChatBarGlow from "./ChatBarGlow";
import {
  LiveControls,
  LiveExtras,
  useLiveMode,
  type LiveModeConfig,
} from "./LiveScreen";
import VoiceGrid from "./VoiceGrid";

//buttons are 28px in a 56px bar, slop fills its height
const HIT_SLOP = { top: 14, bottom: 14, left: 6, right: 6 };
const LIVE_LAYOUT_SPRING = { damping: 23, stiffness: 300, mass: 0.9 };

const IMAGE_MAX_WIDTH = 1280;
const IMAGE_COMPRESS_QUALITY = 0.7;

//@query typed at the text end
const MENTION_QUERY_RE = /(^|\s)@([\w-]*)$/;

//compress and resize an image to a base64 data uri
const compressImageToDataUri = async (uri: string): Promise<string> => {
  try {
    const context = ImageManipulator.manipulate(uri);
    const preview = await context.renderAsync();
    if (preview.width > IMAGE_MAX_WIDTH) {
      context.reset();
      context.resize({ width: IMAGE_MAX_WIDTH });
    }
    const ref =
      preview.width > IMAGE_MAX_WIDTH ? await context.renderAsync() : preview;
    const result = await ref.saveAsync({
      compress: IMAGE_COMPRESS_QUALITY,
      format: SaveFormat.JPEG,
      base64: true,
    });
    if (result.base64) return `data:image/jpeg;base64,${result.base64}`;
  } catch (e) {
    console.error("Failed to compress image:", e);
  }
  return uri;
};

type ChatInputBarProps = {
  onSend?: (message: string, images?: string[], viaVoice?: boolean) => void;
  onStop?: () => void;
  onTranscribe?: (
    wavBuffer: ArrayBuffer,
    localFallback?: string | null,
  ) => Promise<string | null>;
  onTranscribeError?: () => void;
  placeholder?: string;
  incognito?: boolean;
  isGenerating?: boolean;
  isThinking?: boolean;
  modelCapabilities?: string[];
  //desktop element placed before the input actions
  leadingElement?: React.ReactNode;
  canTranscribeRemotely?: boolean;
  onOpenSettings?: () => void;
  picker: Attachments;
  autoStartMic?: boolean;
  //screen-selection attachment from overlay
  selection?: { uri: string; label: string } | null;
  onSelectionRemove?: () => void;
  //foreground-app chip from overlay
  appContextChip?: { icon: string; label: string } | null;
  onAppContextRemove?: () => void;
  //message edit mode
  editing?: boolean;
  onEditCancel?: () => void;
  editDraft?: { id: string; text: string } | null;
  editFiles?: SelectedFile[] | null;
  //host frame already spaces the bar
  flush?: boolean;
  //set only for models that speak live
  onOpenLive?: () => void;
  //live call mode rendered inside the same pill
  live?: LiveModeConfig | null;
  //triggers entry glow wave on home
  isHome?: boolean;
  onFocus?: () => void;
};

export type ChatBarHandle = {
  stopRecording: () => void;
  clear: () => void;
  focus: () => void;
  //push to talk from a held shortcut
  startVoice: () => void;
  sendVoice: () => void;
  setText: (text: string) => void;
  appendText: (extra: string) => void;
};

let currentAudioVolume = 0;
const getAudioVolume = () => currentAudioVolume;

//vad tuning: native relies on the os's own speechstart/speechend events, web on raw pcm rms
const VAD_SILENCE_MS = 1500;
const VAD_GRACE_MS = 600;
const VAD_WEB_RMS_THRESHOLD = 0.01;

//deletion inside a mention keeps @
function collapseMention(base: string, next: string): string | null {
  if (next.length >= base.length) return null;
  let start = 0;
  while (start < next.length && next[start] === base[start]) start++;
  let tail = 0;
  while (
    tail < next.length - start &&
    next[next.length - 1 - tail] === base[base.length - 1 - tail]
  )
    tail++;
  if (start + tail !== next.length) return null;
  const end = base.length - tail;
  const span = findMentionSpans(base).find(
    (m) => start > m.start && end <= m.end,
  );
  return span ? base.slice(0, span.start + 1) + base.slice(span.end) : null;
}

//detects a single inserted newline from native enter
function isSingleNewlineInsert(prev: string, next: string): boolean {
  if (next.length !== prev.length + 1) return false;
  let i = 0;
  while (i < prev.length && prev[i] === next[i]) i++;
  return next[i] === "\n" && prev.slice(i) === next.slice(i + 1);
}

//wall clock helper kept outside render scope
function nowMs(): number {
  return Date.now();
}

//matching mention candidates at the text end
function getMentionOptions(sourceText: string) {
  const query =
    sourceText.match(MENTION_QUERY_RE)?.[2]?.toLowerCase() ?? null;
  if (query === null) return [];
  return listMentionables()
    .filter((m) => m.id.toLowerCase().includes(query))
    .sort(
      (a, b) =>
        Number(b.id.toLowerCase().startsWith(query)) -
        Number(a.id.toLowerCase().startsWith(query)),
    );
}

const INPUT_PADDING_VERTICAL = 6;
const MENTION_LIST_MAX_HEIGHT = 240;
const INPUT_LINE_HEIGHT = 20;
const WEB_INPUT_LINE_HEIGHT = 22;
const INPUT_MAX_HEIGHT = 132;
const SINGLE_LINE_INPUT_HEIGHT = Platform.OS === "web" ? 22 : 32;

//mention boxes drawn behind the input
function MentionBoxes({
  text,
  spans,
  scrollY,
}: {
  text: string;
  spans: MentionSpan[];
  scrollY: number;
}) {
  const styles = useThemedStyles(makeStyles);
  const [lastLines, setLastLines] = useState<Record<string, TextLayoutLine>>(
    {},
  );
  const [widths, setWidths] = useState<Record<string, number>>({});
  const keys = spans.map((span) => `${span.start}:${text.slice(0, span.end)}`);
  //keep only measures of current mentions
  const withMeasure = <T,>(prev: Record<string, T>, key: string, value: T) => {
    const next: Record<string, T> = { [key]: value };
    keys.forEach((k) => {
      if (k !== key && k in prev) next[k] = prev[k];
    });
    return next;
  };

  return (
    <View pointerEvents="none" style={styles.inputMirrorClip}>
      {spans.map((span, i) => {
        //key drops stale measures
        const key = keys[i];
        const line = lastLines[key];
        const width = widths[key];
        return (
          <Fragment key={key}>
            {/* mention line from prefix end */}
            <Text
              style={[styles.input, styles.mentionMeasure]}
              textBreakStrategy="simple"
              onTextLayout={(e: NativeSyntheticEvent<TextLayoutEventData>) => {
                const lines = e.nativeEvent.lines;
                if (lines.length > 0)
                  setLastLines((prev) =>
                    withMeasure(prev, key, lines[lines.length - 1]),
                  );
              }}
            >
              {text.slice(0, span.end)}
            </Text>
            <Text
              style={[styles.input, styles.mentionMeasureWord]}
              numberOfLines={1}
              onTextLayout={(e: NativeSyntheticEvent<TextLayoutEventData>) => {
                const lines = e.nativeEvent.lines;
                if (lines.length > 0)
                  setWidths((prev) => withMeasure(prev, key, lines[0].width));
              }}
            >
              {text.slice(span.start, span.end)}
            </Text>
            {line && width != null && (
              <View
                style={[
                  styles.mentionBox,
                  {
                    left: line.x + line.width - width,
                    top: INPUT_PADDING_VERTICAL + line.y - scrollY,
                    width,
                    height: line.height,
                  },
                ]}
              />
            )}
          </Fragment>
        );
      })}
    </View>
  );
}

const ChatBar = forwardRef<ChatBarHandle, ChatInputBarProps>(function ChatBar(
  {
    onSend,
    onStop,
    onTranscribe,
    onTranscribeError,
    placeholder,
    incognito = false,
    isGenerating = false,
    isThinking = false,
    modelCapabilities = [],
    leadingElement,
    canTranscribeRemotely = false,
    onOpenSettings,
    picker,
    autoStartMic = false,
    selection = null,
    onSelectionRemove,
    appContextChip = null,
    onAppContextRemove,
    editing = false,
    onEditCancel,
    editDraft = null,
    editFiles = null,
    flush = false,
    onOpenLive,
    live = null,
    isHome = false,
    onFocus,
  },
  ref,
) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const insets = useSafeAreaInsets();
  const { isDesktop: wideScreen } = useResponsive();
  //overlay window is narrow but wears the desktop bar
  const isDesktop = wideScreen || isOverlayWindow;
  const supportsImages = modelCapabilities.includes("vision");
  const supportsAudio = modelCapabilities.includes("audio");
  const supportsVideo = modelCapabilities.includes("video");
  const supportsFiles = supportsImages || supportsAudio || supportsVideo;
  const [text, setText] = useState("");
  const [enterToSend, setEnterToSend] = useState(
    () => Settings.getCached().enterToSend,
  );
  const [nativeSyncTick, setNativeSyncTick] = useState(0);
  //latest text before react rerenders
  const textRef = useRef("");
  const lastNativeSubmitAtRef = useRef(0);
  const pendingNativeEnterRef = useRef<{ base: string; at: number } | null>(
    null,
  );
  const lastNativeNewlineRef = useRef<{
    prev: string;
    next: string;
    at: number;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const sync = () => {
      if (!cancelled) setEnterToSend(Settings.getCached().enterToSend);
    };
    //overlays mount before settings finish loading
    Settings.init()
      .then(() => Settings.load())
      .then(sync)
      .catch(() => {});
    const changedSub = DeviceEventEmitter.addListener(
      AppEvents.settingsChanged,
      sync,
    );
    const syncedSub = DeviceEventEmitter.addListener(
      AppEvents.settingsSynced,
      sync,
    );
    return () => {
      cancelled = true;
      changedSub.remove();
      syncedSub.remove();
    };
  }, []);
  //draft loads into the composer
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- draft arrives from the message being edited
    if (editDraft) setText(editDraft.text);
  }, [editDraft]);
  //leaving edit empties the composer
  const wasEditingRef = useRef(false);
  useEffect(() => {
    if (wasEditingRef.current && !editing) setText("");
    wasEditingRef.current = editing;
  }, [editing]);
  const lastCollapseRef = useRef<{ from: string; to: string } | null>(null);
  useEffect(() => {
    textRef.current = text;
  }, [text]);
  const [webInputHeight, setWebInputHeight] = useState<number | undefined>(
    undefined,
  );
  const [, setWhisperAvailable] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const {
    files: selectedFiles,
    setFiles: setSelectedFiles,
    sheetVisible: isAttachmentSheetVisible,
    closeSheet,
    toggleSheet: toggleAttachmentSheet,
    pickFiles: handlePickFiles,
    attachmentError,
  } = picker;
  //message files load as chips
  //leaving edit empties them
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- tray follows the edit session
    setSelectedFiles(editFiles ?? []);
  }, [editFiles, setSelectedFiles]);
  const [modalVisible, setModalVisible] = useState(false);
  const [modalConfig, setModalConfig] = useState<{
    title: string;
    message: string;
    buttons?: {
      text: string;
      onPress: () => void;
      style?: "primary" | "secondary" | "danger";
    }[];
  }>({ title: "", message: "" });
  const autoStartedRef = useRef(false);
  const inputRef = useRef<TextInput>(null);
  //web mirror follows the textarea scroll
  const [inputScrollY, setInputScrollY] = useState(0);
  const transcribeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  //cache extraction so send stays instant
  const documentsRef = useRef(new Map<string, Promise<ExtractedDocument>>());

  const readDocument = (file: SelectedFile): Promise<ExtractedDocument> => {
    let pending = documentsRef.current.get(file.uri);
    if (!pending) {
      pending = extractDocument({
        uri: file.uri,
        name: file.name,
        mimeType: file.mimeType,
      });
      documentsRef.current.set(file.uri, pending);
    }
    return pending;
  };

  //warm cache and drop unreadable files
  useEffect(() => {
    let cancelled = false;
    selectedFiles
      .filter((f) => f.type === "document" && !documentsRef.current.has(f.uri))
      .forEach((file) => {
        readDocument(file).catch((e: any) => {
          documentsRef.current.delete(file.uri);
          if (cancelled) return;
          setSelectedFiles((prev) => prev.filter((f) => f.uri !== file.uri));
          setModalConfig({
            title: t("chatbar.unreadableDocument"),
            message: `${file.name}: ${e.message}`,
          });
          setModalVisible(true);
        });
      });
    return () => {
      cancelled = true;
    };
  }, [selectedFiles, setSelectedFiles, t]);

  //voice handlers are declared below
  const voiceRef = useRef({ start: () => {}, send: () => {} });
  useImperativeHandle(ref, () => ({
    stopRecording: () => {
      setIsRecording(false);
    },
    clear: () => {
      setText("");
      setSelectedFiles([]);
    },
    focus: () => inputRef.current?.focus(),
    startVoice: () => voiceRef.current.start(),
    sendVoice: () => voiceRef.current.send(),
    setText: (newText: string) => {
      textRef.current = newText;
      setText(newText);
    },
    appendText: (extra: string) => {
      setText((prev) => {
        const next = prev ? `${prev} ${extra}` : extra;
        textRef.current = next;
        return next;
      });
    },
  }));

  const pcmChunksRef = useRef<ArrayBuffer[]>([]);
  const sampleRateRef = useRef<number>(16000);
  const pulseOpacity = useSharedValue(1);
  const pressProgress = useSharedValue(0);
  //input slot height follows the text lines
  const inputHeight = useSharedValue(SINGLE_LINE_INPUT_HEIGHT);
  const inputMeasuredRef = useRef(false);
  const liveOpen = !!live?.open;
  const [liveMounted, setLiveMounted] = useState(liveOpen);
  if (liveOpen && !liveMounted) setLiveMounted(true);
  const liveLayoutLocked = liveOpen || liveMounted;
  const preLiveInputHeightRef = useRef<number | null>(null);

  const liveTextRef = useRef<string>("");
  const nativeAudioUriRef = useRef<string | null>(null);
  const stopResolverRef = useRef<((text: string | null) => void) | null>(null);
  const sendCancelledRef = useRef(false);
  //repeat taps during a freeze resend stale text
  const sendingRef = useRef(false);
  const [sentCount, setSentCount] = useState(0);
  //unlock once the cleared input rendered
  useEffect(() => {
    sendingRef.current = false;
  }, [sentCount]);

  //web vad state (rms threshold)
  const vadHasSpeechRef = useRef(false);
  const vadLastSpeechAtRef = useRef(0);
  const vadStartAtRef = useRef(0);
  const vadTriggeredRef = useRef(false);
  //native vad state (os speechstart/speechend events)
  const vadSpeechEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const stopSTTVolume = () => {
    currentAudioVolume = 0;
  };

  //reset vad state at the start of a new recording
  const resetVad = () => {
    const now = Date.now();
    vadHasSpeechRef.current = false;
    vadLastSpeechAtRef.current = now;
    vadStartAtRef.current = now;
    vadTriggeredRef.current = false;
    clearTimeout(vadSpeechEndTimerRef.current);
    vadSpeechEndTimerRef.current = null;
  };

  //auto-stop recording after a sustained silence following detected speech (web rms)
  const checkVadSilence = (volume: number) => {
    if (!isRecordingRef.current || vadTriggeredRef.current) return;
    const now = Date.now();
    if (now - vadStartAtRef.current < VAD_GRACE_MS) return;
    if (volume > VAD_WEB_RMS_THRESHOLD) {
      vadHasSpeechRef.current = true;
      vadLastSpeechAtRef.current = now;
      return;
    }
    if (
      vadHasSpeechRef.current &&
      now - vadLastSpeechAtRef.current > VAD_SILENCE_MS
    ) {
      vadTriggeredRef.current = true;
      finishRecording();
    }
  };

  //native: os reported speech has stopped, auto-stop unless speech resumes before the timer fires
  const scheduleNativeVadStop = () => {
    if (vadTriggeredRef.current) return;
    clearTimeout(vadSpeechEndTimerRef.current);
    vadSpeechEndTimerRef.current = setTimeout(() => {
      if (!isRecordingRef.current || vadTriggeredRef.current) return;
      vadTriggeredRef.current = true;
      finishRecording();
    }, VAD_SILENCE_MS);
  };

  //native: os reported speech resumed, cancel any pending auto-stop
  const cancelNativeVadStop = () => {
    clearTimeout(vadSpeechEndTimerRef.current);
    vadSpeechEndTimerRef.current = null;
  };

  //generic entry points per platform, implementations are declared further down
  const startSTT = async () => {
    if (Platform.OS === "web") {
      // eslint-disable-next-line react-hooks/immutability
      await startBatchSTT();
    } else {
      await startContinuousSTT();
    }
  };

  const stopSTT = async (): Promise<string | null> => {
    if (Platform.OS === "web") {
      return stopBatchSTT();
    }
    return stopContinuousSTT();
  };

  //shared stop path for the mic button and the vad auto-stop
  const finishRecording = async () => {
    const transcribed = await stopSTT();
    if (transcribed) setText(transcribed);
  };

  //try remote model on persisted audio
  const resolveNativeTranscript = async (
    localText: string | null,
  ): Promise<string | null> => {
    const uri = nativeAudioUriRef.current;
    nativeAudioUriRef.current = null;
    if (!uri || !onTranscribe) return localText;
    try {
      const wavBuffer = await new File(uri).arrayBuffer();
      return await onTranscribe(wavBuffer, localText);
    } catch (e) {
      console.error(
        "failed to read native recording for remote transcription:",
        e,
      );
      return localText;
    }
  };

  //native continuous stt
  const startContinuousSTT = async () => {
    try {
      liveTextRef.current = "";
      nativeAudioUriRef.current = null;
      setText("");
      clearTimeout(transcribeTimerRef.current);
      setIsTranscribing(false);
      setIsRecording(true);
      resetVad();
      const granted = await STT.requestPermissions();
      if (!granted) {
        setIsRecording(false);
        setModalConfig({
          title: t("chatbar.micPermission.title"),
          message: t("chatbar.micPermission.message"),
          buttons: [
            {
              text: "OK",
              onPress: () => setModalVisible(false),
              style: "primary",
            },
          ],
        });
        setModalVisible(true);
        onTranscribeError?.();
        return;
      }
      let locale = Settings.getCached().whisperLanguage || "en-US";
      if (locale === "auto" || locale.length > 5) locale = "en-US";
      const recordAudio = canTranscribeRemotely && STT.supportsRecording();
      TTS.stop();
      STT.start(
        locale,
        {
          onPartial: (t) => {
            if (t) {
              liveTextRef.current = t;
              setText(t);
            }
          },
          onFinal: (t) => {
            if (t) liveTextRef.current = t;
          },
          onVolume: (v) => {
            currentAudioVolume = v > 0 ? v / 10 : 0;
          },
          onSpeechStart: cancelNativeVadStop,
          onSpeechEnd: scheduleNativeVadStop,
          onAudioFile: (uri) => {
            nativeAudioUriRef.current = uri;
          },
          onError: (msg) => {
            console.error("STT error:", msg);
            stopSTTVolume();
            setIsRecording(false);
            setIsTranscribing(false);
            stopResolverRef.current?.(null);
            stopResolverRef.current = null;
            onTranscribeError?.();
          },
          onDone: async () => {
            const text = liveTextRef.current.trim() || null;
            liveTextRef.current = "";
            const resolver = stopResolverRef.current;
            stopResolverRef.current = null;
            const finalText = await resolveNativeTranscript(text);
            setIsTranscribing(false);
            resolver?.(finalText);
          },
        },
        recordAudio,
      );
    } catch (e) {
      console.error("failed to start continuous STT:", e);
      stopSTTVolume();
      setIsRecording(false);
      setIsTranscribing(false);
      onTranscribeError?.();
    }
  };

  //stop stt resolve with transcript
  const stopContinuousSTT = (): Promise<string | null> => {
    stopSTTVolume();
    cancelNativeVadStop();
    setIsRecording(false);
    setIsTranscribing(true);
    STT.stop();
    clearTimeout(transcribeTimerRef.current);
    return new Promise<string | null>((resolve) => {
      stopResolverRef.current = resolve;
      transcribeTimerRef.current = setTimeout(async () => {
        const resolver = stopResolverRef.current;
        stopResolverRef.current = null;
        const finalText = await resolveNativeTranscript(
          liveTextRef.current.trim() || null,
        );
        setIsTranscribing(false);
        resolver?.(finalText);
        liveTextRef.current = "";
      }, 3000);
    });
  };

  const webAudioContextRef = useRef<AudioContext | null>(null);
  const webAudioStreamRef = useRef<MediaStream | null>(null);
  const webAudioProcessorRef = useRef<ScriptProcessorNode | null>(null);

  const isRecordingRef = useRef(false);

  useEffect(() => {
    const handleBackButton = () => {
      if (isAttachmentSheetVisible) {
        closeSheet();
        return true;
      }
      if (isTranscribing) {
        clearTimeout(transcribeTimerRef.current);
        stopResolverRef.current?.(null);
        stopResolverRef.current = null;
        sendCancelledRef.current = true;
        setIsTranscribing(false);
        return true;
      }
      if (isRecording) {
        if (Platform.OS === "web") {
          stopSTTVolume();
          if (webAudioProcessorRef.current)
            webAudioProcessorRef.current.disconnect();
          if (webAudioContextRef.current) webAudioContextRef.current.close();
          if (webAudioStreamRef.current)
            webAudioStreamRef.current.getTracks().forEach((t) => t.stop());
        } else {
          stopSTTVolume();
          cancelNativeVadStop();
          STT.abort();
        }
        setIsRecording(false);
        pcmChunksRef.current = [];
        return true;
      }
      return false;
    };

    const backHandler = BackHandler.addEventListener(
      "hardwareBackPress",
      handleBackButton,
    );

    return () => backHandler.remove();
  }, [isAttachmentSheetVisible, closeSheet, isRecording, isTranscribing]);

  //cleanup pending transcribe timer on unmount
  useEffect(() => {
    return () => {
      clearTimeout(transcribeTimerRef.current);
      clearTimeout(vadSpeechEndTimerRef.current);
      if (Platform.OS !== "web") STT.abort();
    };
  }, []);

  useEffect(() => {
    if (autoStartMic && !autoStartedRef.current) {
      autoStartedRef.current = true;
      setTimeout(() => startSTT(), 150);
    }
    //fires once, guarded by autoStartedRef
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartMic]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const checkWhisper = async () => {
      const modelName = Settings.getCached().whisperModel || "base";
      const isInstalled = await WhisperSTT.isModelInstalled(modelName);
      if (isInstalled) {
        WhisperSTT.init(modelName).then((ok) => setWhisperAvailable(ok));
      }
    };
    checkWhisper();
  }, []);

  useEffect(() => {
    preloadCues();
  }, []);

  //cue on dictation toggle, not mount
  const wasRecordingRef = useRef(isRecording);
  useEffect(() => {
    if (wasRecordingRef.current === isRecording) return;
    wasRecordingRef.current = isRecording;
    playCue(isRecording ? "micOn" : "micOff");
  }, [isRecording]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
    if (isRecording) {
      pulseOpacity.set(
        withRepeat(
          withSequence(
            withTiming(0.4, {
              duration: 600,
              easing: Easing.inOut(Easing.ease),
            }),
            withTiming(1, { duration: 600, easing: Easing.inOut(Easing.ease) }),
          ),
          -1,
          false,
        ),
      );
      return () => cancelAnimation(pulseOpacity);
    } else {
      cancelAnimation(pulseOpacity);
      pulseOpacity.set(1);
    }
  }, [isRecording, pulseOpacity]);

  const micPulseStyle = useAnimatedStyle(() => ({
    opacity: pulseOpacity.value,
  }));

  //pinned textarea never reports a smaller content height
  const fitWebInput = () => {
    const node = inputRef.current as any;
    if (liveLayoutLocked || Platform.OS !== "web" || !node?.style) return;
    const pinned = node.style.height;
    node.style.height = "0px";
    const natural = node.scrollHeight;
    node.style.height = pinned;
    if (natural > 0) setWebInputHeight(Math.min(132, Math.max(22, natural)));
  };
  useLayoutEffect(() => {
    if (text) fitWebInput();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  //window resize rewraps the lines
  const inputWidthRef = useRef(0);

  //input remounts after recording, first height snaps
  useEffect(() => {
    inputMeasuredRef.current = false;
  }, [isRecording]);

  const handleInputLayout = (e: LayoutChangeEvent) => {
    //keep live pill height fixed
    if (liveLayoutLocked) return;
    const { height, width } = e.nativeEvent.layout;
    if (width !== inputWidthRef.current) {
      inputWidthRef.current = width;
      if (text) fitWebInput();
    }
    if (!inputMeasuredRef.current) {
      inputMeasuredRef.current = true;
      inputHeight.set(height);
      return;
    }
    inputHeight.set(
      withTiming(height, {
        duration: 160,
        easing: Easing.out(Easing.cubic),
      }),
    );
  };

  const inputHeightStyle = useAnimatedStyle(() => ({
    height: inputHeight.value,
  }));

  const handlePressIn = () => {
    Vibration.vibrate(10);
    pressProgress.set(withTiming(1, LIFT_IN));
  };

  const handlePressOut = () => {
    pressProgress.set(withTiming(0, LIFT_OUT));
  };

  //pressed buttons can unmount before their pressOut fires
  useEffect(() => {
    pressProgress.set(withTiming(0, LIFT_OUT));
  }, [isRecording, isGenerating, isTranscribing, liveOpen, pressProgress]);

  const baseColor = incognito ? Colors.incognito : Colors.primary;
  const brightColor = incognito ? Colors.incognitoBright : Colors.primaryBright;

  const pressScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(pressProgress.value, [0, 1], [1, 1.05]) }],
  }));

  const barColorStyle = useAnimatedStyle(
    () => ({
      backgroundColor: interpolateColor(
        pressProgress.value,
        [0, 1],
        [baseColor, brightColor],
      ),
    }),
    [baseColor, brightColor],
  );

  const startRecording = async () => {
    try {
      pcmChunksRef.current = [];
      setIsRecording(true);
      resetVad();
      const ms = await navigator.mediaDevices.getUserMedia({ audio: true });
      webAudioStreamRef.current = ms;
      const AudioCtx =
        window.AudioContext || (window as any).webkitAudioContext;
      const context = new AudioCtx({ sampleRate: 16000 });
      webAudioContextRef.current = context;
      const source = context.createMediaStreamSource(ms);
      const processor = context.createScriptProcessor(4096, 1, 1);
      processor.onaudioprocess = (e) => {
        if (isRecordingRef.current) {
          const inputData = e.inputBuffer.getChannelData(0);
          const chunk = new Float32Array(inputData);
          pcmChunksRef.current.push(chunk.buffer);
          sampleRateRef.current = context.sampleRate;

          let sum = 0;
          for (let i = 0; i < chunk.length; i++) {
            sum += chunk[i] * chunk[i];
          }
          currentAudioVolume = Math.sqrt(sum / chunk.length);
          checkVadSilence(currentAudioVolume);
        }
      };
      source.connect(processor);
      processor.connect(context.destination);
      webAudioProcessorRef.current = processor;
    } catch (e) {
      console.error("failed to start audio stream:", e);
      setIsRecording(false);
    }
  };

  const stopBatchSTT = async (): Promise<string | null> => {
    try {
      stopSTTVolume();
      if (webAudioProcessorRef.current) {
        webAudioProcessorRef.current.disconnect();
        webAudioProcessorRef.current = null;
      }
      if (webAudioContextRef.current) {
        webAudioContextRef.current.close();
        webAudioContextRef.current = null;
      }
      if (webAudioStreamRef.current) {
        webAudioStreamRef.current.getTracks().forEach((track) => track.stop());
        webAudioStreamRef.current = null;
      }
      setIsRecording(false);
      const chunks = pcmChunksRef.current;
      pcmChunksRef.current = [];
      if (chunks.length === 0) return null;
      setIsTranscribing(true);
      const wavBuffer = buildWavBuffer(chunks, sampleRateRef.current);
      //delegate to parent or whisper
      const transcribed = onTranscribe
        ? await onTranscribe(wavBuffer)
        : await WhisperSTT.transcribeData(wavBuffer);
      setIsTranscribing(false);
      return transcribed;
    } catch (e) {
      console.error("transcription failed:", e);
      setIsTranscribing(false);
      return null;
    }
  };

  const startBatchSTT = async () => {
    if (!canTranscribeRemotely) {
      const modelName = Settings.getCached().whisperModel || "base";
      if (modelName === "none") {
        setModalConfig({
          title: t("whisper.notConfigured.title"),
          message: t("whisper.notConfigured.message"),
          buttons: [
            {
              text: t("common.cancel"),
              onPress: () => setModalVisible(false),
              style: "secondary",
            },
            {
              text: t("chatbar.settings"),
              onPress: () => {
                setModalVisible(false);
                if (onOpenSettings) onOpenSettings();
              },
              style: "primary",
            },
          ],
        });
        setModalVisible(true);
        setIsRecording(false);
        return;
      }

      const isInstalled = await WhisperSTT.isModelInstalled(modelName);
      if (!isInstalled) {
        setModalConfig({
          title: t("whisper.notInstalled.title"),
          message: t("whisper.notInstalled.messageInstall", {
            model: modelName,
          }),
          buttons: [
            {
              text: t("common.cancel"),
              onPress: () => setModalVisible(false),
              style: "secondary",
            },
            {
              text: t("chatbar.install"),
              onPress: () => {
                setModalVisible(false);
                if (onOpenSettings) onOpenSettings();
              },
              style: "primary",
            },
          ],
        });
        setModalVisible(true);
        setIsRecording(false);
        return;
      }

      const initialized = await WhisperSTT.init(modelName);
      if (!initialized) {
        setModalConfig({
          title: t("whisper.initError.title"),
          message: t("whisper.initError.messageReinstall", {
            model: modelName,
          }),
          buttons: [
            {
              text: t("common.cancel"),
              onPress: () => setModalVisible(false),
              style: "secondary",
            },
            {
              text: t("chatbar.settings"),
              onPress: () => {
                setModalVisible(false);
                if (onOpenSettings) onOpenSettings();
              },
              style: "primary",
            },
          ],
        });
        setModalVisible(true);
        setIsRecording(false);
        return;
      }
    }
    await startRecording();
  };

  const handleMicPress = async () => {
    if (isRecording) {
      await finishRecording();
    } else {
      await startSTT();
    }
  };

  //one chip row for both
  const attachments: {
    key: string;
    kind: string;
    uri: string;
    name: string;
    onRemove: () => void;
  }[] = [];
  if (selection) {
    attachments.push({
      key: "selection",
      kind: "image",
      uri: selection.uri,
      name: selection.label,
      onRemove: () => onSelectionRemove?.(),
    });
  }
  selectedFiles.forEach((file, index) => {
    attachments.push({
      key: `file-${index}`,
      kind: file.type,
      uri: file.uri,
      name: file.name,
      onRemove: () =>
        setSelectedFiles((prev) => prev.filter((_, i) => i !== index)),
    });
  });

  const hasAttachments = attachments.length > 0 || !!appContextChip;
  //attachment drawer doubles as banner
  const trayVisible = hasAttachments || !!editing;
  const [renderFiles, setRenderFiles] = useState(trayVisible);
  if (trayVisible && !renderFiles) setRenderFiles(true);
  const filesProgress = useSharedValue(trayVisible ? 1 : 0);
  const drawerHeight = useSharedValue(36);

  const filesDrawerStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: interpolate(
          filesProgress.value,
          [0, 1],
          [drawerHeight.value, 0],
        ),
      },
    ],
  }));

  //keep the drawer mounted through the close slide, unmount when it finishes
  useEffect(() => {
    if (trayVisible) {
      const raf = requestAnimationFrame(() => {
        filesProgress.set(
          withTiming(1, {
            duration: 160,
            easing: Easing.out(Easing.cubic),
          }),
        );
      });
      return () => cancelAnimationFrame(raf);
    } else {
      filesProgress.set(
        withTiming(
          0,
          {
            duration: 130,
            easing: Easing.in(Easing.quad),
          },
          (finished) => {
            if (finished) scheduleOnRN(setRenderFiles, false);
          },
        ),
      );
    }
  }, [trayVisible, filesProgress]);

  //compress only picked images
  const buildImages = async (): Promise<string[]> => {
    const picked = await Promise.all(
      selectedFiles
        .filter((f) => f.type !== "document")
        .map((f) =>
          f.type === "image"
            ? compressImageToDataUri(f.uri)
            : Promise.resolve(`${f.uri}?name=${encodeURIComponent(f.name)}`),
        ),
    );
    return selection?.uri ? [...picked, selection.uri] : picked;
  };

  const handleSend = async () => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    let sent = false;
    try {
      sent = await sendOnce();
    } finally {
      if (!sent) sendingRef.current = false;
    }
  };

  useEffect(() => {
    voiceRef.current = {
      start: () => {
        if (!isRecording) startSTT();
      },
      send: () => {
        if (isRecording) handleSend();
      },
    };
  });

  const sendOnce = async (): Promise<boolean> => {
    const wasRecording = isRecording;
    let voiceText: string | null = null;
    if (wasRecording) {
      voiceText = await stopSTT();
      const cancelled = sendCancelledRef.current;
      sendCancelledRef.current = false;
      if (cancelled) return false;
    }
    const finalText = (voiceText ?? text).trim();
    if ((finalText || attachments.length > 0) && onSend) {
      //camera and gallery never pass through the picker checks
      const blocked = selectedFiles
        .map((f) =>
          attachmentError(
            f.type as AttachmentKind,
            t("chatbar.unsupportedFile"),
          ),
        )
        .find((e) => e !== null);
      if (blocked) {
        setModalConfig(blocked);
        setModalVisible(true);
        return false;
      }

      let documents: ExtractedDocument[];
      try {
        documents = await Promise.all(
          selectedFiles.filter((f) => f.type === "document").map(readDocument),
        );
      } catch (e: any) {
        setModalConfig({
          title: t("chatbar.unreadableDocument"),
          message: e.message,
        });
        setModalVisible(true);
        return false;
      }
      const images = await buildImages();
      onSend(
        formatDocumentsForPrompt(documents) + finalText,
        [...images, ...documents.flatMap((d) => d.images)],
        voiceText != null,
      );
      setText("");
      textRef.current = "";
      if (Platform.OS !== "web") inputRef.current?.clear();
      if (Platform.OS === "web") setWebInputHeight(undefined);
      setSelectedFiles([]);
      documentsRef.current.clear();
      setSentCount((n) => n + 1);
      if (!isDesktop) Keyboard.dismiss();
      return true;
    } else if (voiceText === null && wasRecording && autoStartMic) {
      onTranscribeError?.();
    }
    return false;
  };

  //live list shows new items instantly
  const mentionQuery =
    isRecording || isTranscribing
      ? null
      : (text.match(MENTION_QUERY_RE)?.[2]?.toLowerCase() ?? null);
  const mentionOptions = useMemo(
    () => (isRecording || isTranscribing ? [] : getMentionOptions(text)),
    [isRecording, isTranscribing, text],
  );

  //tab cursor resets with the query
  const [mentionCursor, setMentionCursor] = useState({ query: "", index: 0 });
  const activeMention =
    mentionCursor.query === mentionQuery && mentionOptions.length > 0
      ? mentionCursor.index % mentionOptions.length
      : 0;
  const mentionListRef = useRef<ScrollView>(null);
  const mentionRowsRef = useRef<Record<number, { y: number; height: number }>>(
    {},
  );

  const moveMention = (step: number) => {
    const count = mentionOptions.length;
    const index = (activeMention + step + count) % count;
    setMentionCursor({ query: mentionQuery ?? "", index });
    const row = mentionRowsRef.current[index];
    if (row)
      mentionListRef.current?.scrollTo({
        y: Math.max(
          0,
          row.y + row.height + Spacing.md * 2 - MENTION_LIST_MAX_HEIGHT,
        ),
        animated: false,
      });
  };

  const pickMention = (id: string) => {
    setText((prev) => prev.replace(MENTION_QUERY_RE, `$1@${id} `));
    //web click blurs the input
    inputRef.current?.focus();
  };

  const mentionSpans = useMemo(() => findMentionSpans(text), [text]);

  //backspace inside a mention leaves @
  const handleChangeText = (next: string) => {
    if (Platform.OS !== "web" && enterToSend) {
      const pendingEnter = pendingNativeEnterRef.current;
      if (
        pendingEnter &&
        nowMs() - pendingEnter.at < 200 &&
        isSingleNewlineInsert(pendingEnter.base, next)
      ) {
        pendingNativeEnterRef.current = null;
        if (!textRef.current) inputRef.current?.clear();
        else setNativeSyncTick((n) => n + 1);
        return;
      }
      pendingNativeEnterRef.current = null;
      if (isSingleNewlineInsert(textRef.current, next)) {
        lastNativeNewlineRef.current = {
          prev: textRef.current,
          next,
          at: nowMs(),
        };
      } else {
        lastNativeNewlineRef.current = null;
      }
    }
    const last = lastCollapseRef.current;
    //fast backspaces carry uncollapsed text
    if (last && collapseMention(last.from, next) === last.to) {
      textRef.current = last.to;
      setText(last.to);
      return;
    }
    const collapsed = collapseMention(textRef.current, next);
    lastCollapseRef.current = collapsed
      ? { from: textRef.current, to: collapsed }
      : null;
    textRef.current = collapsed ?? next;
    setText(textRef.current);
  };

  //valid mentions styled, rest plain
  const renderInputText = () => {
    if (isTranscribing) return t("chatbar.transcribing");
    const parts: React.ReactNode[] = [];
    let cursor = 0;
    mentionSpans.forEach((span) => {
      if (span.start > cursor) parts.push(text.slice(cursor, span.start));
      parts.push(
        <Text
          key={span.start}
          style={[
            styles.inputMention,
            incognito && styles.inputMentionIncognito,
            Platform.OS === "web" && styles.inputMentionWeb,
          ]}
        >
          {text.slice(span.start, span.end)}
        </Text>,
      );
      cursor = span.end;
    });
    if (cursor < text.length) parts.push(text.slice(cursor));
    return parts;
  };

  const renderMentionName = (id: string, query: string, active: boolean) => {
    const highlight = active
      ? styles.mentionTextOnPrimary
      : incognito
        ? styles.mentionHighlightIncognito
        : styles.mentionHighlight;
    const start = Math.max(0, id.toLowerCase().indexOf(query));
    const end = start + query.length;
    return (
      <Text
        style={[
          styles.mentionName,
          incognito && styles.mentionNameIncognito,
          active && styles.mentionTextOnPrimary,
        ]}
      >
        <Text style={highlight}>@</Text>
        {id.slice(0, start)}
        <Text style={highlight}>{id.slice(start, end)}</Text>
        {id.slice(end)}
      </Text>
    );
  };

  const handleNativeSubmit = (sourceText = textRef.current) => {
    const now = nowMs();
    //hardware enter can fire both keyPress and submitEditing
    if (now - lastNativeSubmitAtRef.current < 100) return;
    lastNativeSubmitAtRef.current = now;
    const options =
      isRecording || isTranscribing ? [] : getMentionOptions(sourceText);
    if (options.length > 0) {
      const query =
        sourceText.match(MENTION_QUERY_RE)?.[2]?.toLowerCase() ?? null;
      const index =
        mentionCursor.query === query
          ? mentionCursor.index % options.length
          : 0;
      pickMention(options[index].id);
      return;
    }
    if (!isGenerating) {
      handleSend();
    }
  };

  const handleKeyPress = (e: any) => {
    if (Platform.OS === "web") {
      if (e.nativeEvent?.isComposing || e.nativeEvent?.keyCode === 229) return;
      const key = e.nativeEvent.key;
      if (mentionOptions.length > 0) {
        if (key === "Tab") {
          e.preventDefault();
          moveMention(e.nativeEvent.shiftKey ? -1 : 1);
          return;
        }
        if (key === "ArrowDown" || key === "ArrowUp") {
          e.preventDefault();
          moveMention(key === "ArrowDown" ? 1 : -1);
          return;
        }
      }
      if (key === "Enter" && !e.nativeEvent.shiftKey) {
        const hasSendModifier = Boolean(
          e.nativeEvent.ctrlKey || e.nativeEvent.metaKey,
        );
        if (mentionOptions.length > 0 && (!hasSendModifier || enterToSend)) {
          e.preventDefault();
          pickMention(mentionOptions[activeMention].id);
          return;
        }
        if (enterToSend || hasSendModifier) {
          e.preventDefault();
          if (!isGenerating) {
            handleSend();
          }
        }
      }
      return;
    }

    if (
      enterToSend &&
      e.nativeEvent?.key === "Enter" &&
      !e.nativeEvent?.shiftKey
    ) {
      const recentNewline = lastNativeNewlineRef.current;
      lastNativeNewlineRef.current = null;
      if (
        recentNewline &&
        nowMs() - recentNewline.at < 100 &&
        textRef.current === recentNewline.next
      ) {
        textRef.current = recentNewline.prev;
        setText(recentNewline.prev);
        if (!recentNewline.prev) inputRef.current?.clear();
        handleNativeSubmit(recentNewline.prev);
        return;
      }
      pendingNativeEnterRef.current = {
        base: textRef.current,
        at: nowMs(),
      };
      handleNativeSubmit(textRef.current);
    }
  };

  useEffect(() => {
    if (Platform.OS !== "web" || !supportsFiles) return;

    const handleGlobalPaste = (e: ClipboardEvent) => {
      const clipboardData = e.clipboardData || (window as any).clipboardData;
      if (!clipboardData) return;

      const pastedFiles = Array.from(clipboardData.files || []) as File[];
      if (pastedFiles.length > 0) {
        e.preventDefault();

        let rejection: { title: string; message: string } | null = null;
        const readable = pastedFiles.filter((file) => {
          const kind = classifyAttachment(
            file.name || "pasted_file",
            file.type,
          );
          const error = attachmentError(kind, t("chatbar.unsupportedFile"));
          if (error) rejection = error;
          return !error;
        });

        const promises = readable.map((file) => {
          return new Promise<SelectedFile | null>((resolve) => {
            const name = file.name || "pasted_file";
            const kind = classifyAttachment(name, file.type);
            const reader = new FileReader();
            reader.onload = (ev) => {
              resolve({
                uri: ev.target?.result as string,
                type: kind,
                name,
                mimeType: file.type,
              });
            };
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(file);
          });
        });

        Promise.all(promises).then((results) => {
          const validFiles = results.filter(
            (r) => r !== null,
          ) as SelectedFile[];

          if (rejection) {
            setModalConfig(rejection);
            setModalVisible(true);
          }

          if (validFiles.length > 0) {
            setSelectedFiles((prev) => [...prev, ...validFiles]);
          }
        });
      }
    };

    window.addEventListener("paste", handleGlobalPaste);
    return () => window.removeEventListener("paste", handleGlobalPaste);
  }, [supportsImages, supportsAudio, supportsVideo, t]);

  //camera, gallery and a model switch can leave an unreadable file attached
  useEffect(() => {
    const blocked = selectedFiles
      .map((f) =>
        attachmentError(f.type as AttachmentKind, t("chatbar.unsupportedFile")),
      )
      .find((e) => e !== null);
    if (!blocked) return;
    setModalConfig(blocked);
    setModalVisible(true);
  }, [selectedFiles, supportsImages, supportsAudio, supportsVideo, t]);

  const barFullWidth = useSharedValue(0);
  const liveProgress = useSharedValue(liveOpen ? 1 : 0);
  //separate value for layout width animation
  const liveLayoutProgress = useSharedValue(liveOpen ? 1 : 0);
  const liveCtrl = useLiveMode(live, incognito);
  //live states reuse chat glow layers
  const liveThinking = liveCtrl.waiting;
  const liveSpeaking = liveCtrl.state === "speaking";
  const liveListening = liveCtrl.state === "listening" && !liveCtrl.muted;
  //normalize raw mic level for glow
  const getLiveGlowVolume = useCallback(
    () => liveCtrl.getVoice() * (Platform.OS === "web" ? 1 : 10),
    [liveCtrl.getVoice],
  );

  useEffect(() => {
    if (liveOpen) {
      Keyboard.dismiss();
      if (preLiveInputHeightRef.current === null) {
        preLiveInputHeightRef.current = inputHeight.get();
      }
      if (inputHeight.get() !== SINGLE_LINE_INPUT_HEIGHT) {
        inputHeight.set(
          withTiming(SINGLE_LINE_INPUT_HEIGHT, {
            duration: 160,
            easing: Easing.out(Easing.cubic),
          }),
        );
      }
      liveProgress.set(
        withTiming(1, {
          duration: 260,
          easing: Easing.out(Easing.cubic),
        }),
      );
    } else {
      liveProgress.set(
        withTiming(0, {
          duration: 220,
          easing: Easing.inOut(Easing.cubic),
        }),
      );
    }
  }, [liveOpen, liveProgress, inputHeight]);

  //bar shrinks for live and for voice recording
  const barShrunk = liveOpen || isRecording;
  useEffect(() => {
    if (barShrunk) {
      liveLayoutProgress.set(withSpring(1, LIVE_LAYOUT_SPRING));
    } else {
      liveLayoutProgress.set(
        withSpring(0, LIVE_LAYOUT_SPRING, (finished) => {
          if (finished) scheduleOnRN(setLiveMounted, false);
        }),
      );
    }
  }, [barShrunk, liveLayoutProgress]);

  useEffect(() => {
    if (liveOpen || liveMounted || preLiveInputHeightRef.current === null) {
      return;
    }
    const saved = preLiveInputHeightRef.current;
    preLiveInputHeightRef.current = null;
    if (inputHeight.get() !== saved) {
      inputHeight.set(
        withTiming(saved, {
          duration: 160,
          easing: Easing.out(Easing.cubic),
        }),
      );
    }
    if (text) fitWebInput();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveOpen, liveMounted]);

  const barRowStyle = useAnimatedStyle(() => {
    const full = barFullWidth.value;
    if (full <= 0) return {};
    const target = Math.min(
      full,
      isDesktop ? 360 : Math.max(240, Math.round(full * 0.72)),
    );
    return {
      width: interpolate(liveLayoutProgress.value, [0, 1], [full, target]),
      alignSelf: "center",
    };
  }, [isDesktop]);

  const chatContentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(liveProgress.value, [0, 0.35, 1], [1, 0, 0]),
  }));
  const liveContentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(liveProgress.value, [0, 0.3, 0.85, 1], [0, 0, 1, 1]),
  }));

  const liveCameraActive = liveMounted && !!live && liveCtrl.cameraOn;
  const tauriTop =
    typeof window !== "undefined" && "__TAURI_INTERNALS__" in window ? 32 : 0;
  //below selector row or top bar
  const liveTopInset = isDesktop
    ? insets.top + tauriTop + 44 + Spacing.md * 3
    : insets.top + tauriTop + 44 + Spacing.md * 3 + Spacing.lg2 + 20;

  return (
    <View
      style={[
        { width: "100%", maxWidth: 840, alignSelf: "center" },
        liveCameraActive && { flex: 1, justifyContent: "flex-end" },
      ]}
      pointerEvents="box-none"
    >
      <View
        style={[
          { width: "100%", alignItems: "center", zIndex: 2, elevation: 9 },
          liveCameraActive && { flex: 1, justifyContent: "flex-end" },
        ]}
        pointerEvents="box-none"
      >
        <View
          style={[
            { width: "100%", maxWidth: 800, zIndex: 2, elevation: 9 },
            liveCameraActive && { flex: 1, justifyContent: "flex-end" },
          ]}
          pointerEvents="box-none"
        >
          {mentionOptions.length > 0 && mentionQuery !== null && (
            <View
              style={[
                styles.mentionPopup,
                flush && styles.mentionPopupFlush,
                incognito && styles.mentionPopupIncognito,
              ]}
            >
              <ScrollView
                ref={mentionListRef}
                style={styles.mentionList}
                contentContainerStyle={styles.mentionListContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="always"
              >
                <View style={styles.mentionOptionsList}>
                  {mentionOptions.map((option, index) => {
                    const isActive =
                      Platform.OS === "web" && index === activeMention;
                    return (
                      <Pressable
                        key={`${option.kind}-${option.id}`}
                        onPress={buzzPress(() => pickMention(option.id))}
                        onLayout={(e) => {
                          mentionRowsRef.current[index] = e.nativeEvent.layout;
                        }}
                        style={pressStyle(
                          [
                            styles.mentionRow,
                            isActive &&
                              (incognito
                                ? styles.mentionRowActiveIncognito
                                : styles.mentionRowActive),
                          ],
                          isActive
                            ? incognito
                              ? styles.mentionRowActivePressedIncognito
                              : "primary"
                            : incognito
                              ? styles.mentionRowPressedIncognito
                              : "surface",
                        )}
                      >
                        <AppIcon
                          source={
                            option.kind === "widget" ? widgetIcon : toolIcon
                          }
                          style={styles.mentionIcon}
                          tintColor={
                            isActive || incognito
                              ? Colors.textOnPrimary
                              : Colors.textSecondary
                          }
                        />
                        <View style={styles.mentionBody}>
                          <View style={styles.mentionHeader}>
                            {renderMentionName(
                              option.id,
                              mentionQuery,
                              isActive,
                            )}
                            {option.requires.length > 0 && (
                              <Text
                                style={[
                                  styles.mentionRequires,
                                  incognito && styles.mentionRequiresIncognito,
                                  isActive && styles.mentionTextOnPrimary,
                                ]}
                                numberOfLines={1}
                              >
                                {option.requires.map((r) => `+@${r}`).join(" ")}
                              </Text>
                            )}
                          </View>
                          {!!option.description && (
                            <Text
                              style={[
                                styles.mentionDescription,
                                incognito && styles.mentionDescriptionIncognito,
                                isActive && styles.mentionTextOnPrimary,
                              ]}
                              numberOfLines={1}
                            >
                              {option.description}
                            </Text>
                          )}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            </View>
          )}
          {liveMounted && live && (
            <LiveExtras
              ctrl={liveCtrl}
              progress={liveProgress}
              topInset={liveTopInset}
            />
          )}
          <Pressable
            onLayout={(e) => {
              const w = e.nativeEvent.layout.width;
              if (w > 0 && w !== barFullWidth.get()) barFullWidth.set(w);
            }}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            style={[
              styles.pressableWrapper,
              flush && styles.pressableWrapperFlush,
            ]}
          >
            <Reanimated.View style={pressScaleStyle}>
              {renderFiles ? (
                <Reanimated.View
                  onLayout={(e) =>
                    drawerHeight.set(e.nativeEvent.layout.height)
                  }
                  style={[filesDrawerStyle, barRowStyle]}
                >
                  <View
                    style={[
                      styles.filesContainerTop,
                      incognito && styles.filesContainerTopIncognito,
                      editing &&
                        !hasAttachments &&
                        styles.filesContainerTopEditOnly,
                    ]}
                  >
                    <View style={styles.fileChipsContainer}>
                      {editing && (
                        <View style={styles.editTrayRow}>
                          <AppIcon
                            source={pencilIcon}
                            style={styles.filePreviewDocumentIconTop}
                            tintColor={Colors.textMuted}
                          />
                          <Text style={styles.editTrayText} numberOfLines={1}>
                            {t("chatbar.editingMessage")}
                          </Text>
                          <IconButton
                            icon={cancelIcon}
                            label={t("common.cancel")}
                            onPress={onEditCancel}
                            size={18}
                            tintColor={Colors.textMuted}
                            containerSize={32}
                          />
                        </View>
                      )}
                      {appContextChip && (
                        <View style={styles.filePreviewContainerTop}>
                          <Image
                            source={{ uri: appContextChip.icon }}
                            style={styles.appContextChipIcon}
                            resizeMode="contain"
                          />
                          {onAppContextRemove && (
                            <Pressable
                              style={pressStyle(
                                styles.removeFileBtnTop,
                                "fadeLight",
                              )}
                              onPress={buzzPress(onAppContextRemove)}
                            >
                              <Text style={styles.removeFileBtnTextTop}>✕</Text>
                            </Pressable>
                          )}
                        </View>
                      )}
                      {attachments.map((chip) => (
                        <View
                          key={chip.key}
                          style={styles.filePreviewContainerTop}
                        >
                          {chip.kind === "image" ? (
                            <Image
                              source={{ uri: chip.uri }}
                              style={styles.filePreviewImageTop}
                            />
                          ) : (
                            <View style={styles.filePreviewAudioTop}>
                              {chip.kind === "document" ? (
                                <AppIcon
                                  source={fileIcon}
                                  style={styles.filePreviewDocumentIconTop}
                                  tintColor={Colors.textOnPrimary}
                                />
                              ) : (
                                <Text
                                  style={styles.filePreviewAudioTextTop}
                                  numberOfLines={1}
                                >
                                  {chip.name}
                                </Text>
                              )}
                            </View>
                          )}
                          <Pressable
                            style={pressStyle(
                              styles.removeFileBtnTop,
                              "fadeLight",
                            )}
                            onPress={buzzPress(chip.onRemove)}
                          >
                            <Text style={styles.removeFileBtnTextTop}>✕</Text>
                          </Pressable>
                        </View>
                      ))}
                    </View>
                  </View>
                </Reanimated.View>
              ) : null}

              <Reanimated.View style={[styles.barRow, barRowStyle]}>
                <ChatBarGlow
                  isRecording={liveOpen ? liveListening : isRecording}
                  isGenerating={
                    liveOpen ? liveThinking || liveSpeaking : isGenerating
                  }
                  isThinking={liveOpen ? liveThinking : isThinking}
                  incognito={incognito}
                  getVolume={liveOpen ? getLiveGlowVolume : getAudioVolume}
                  isHome={isHome}
                  isLive={liveOpen}
                />
                <Reanimated.View
                  style={[
                    styles.container,
                    styles.containerFill,
                    isDesktop && {
                      paddingHorizontal: 8,
                      paddingVertical: 6,
                      minHeight: 52,
                    },
                    barColorStyle,
                  ]}
                >
                  <View style={styles.barSlot}>
                    <Reanimated.View
                      style={[styles.innerRow, chatContentStyle]}
                      pointerEvents={liveOpen ? "none" : "auto"}
                    >
                      {leadingElement && (
                        <View style={{ marginRight: 8 }}>{leadingElement}</View>
                      )}

                      {supportsFiles && !isRecording && (
                        <Pressable
                          onPress={
                            Platform.OS === "web"
                              ? handlePickFiles
                              : toggleAttachmentSheet
                          }
                          onPressIn={handlePressIn}
                          onPressOut={handlePressOut}
                          hitSlop={HIT_SLOP}
                          style={pressStyle(styles.plusButton, "fadeLight")}
                        >
                          <AppIcon
                            source={addIcon}
                            style={styles.plusIcon}
                            tintColor={Colors.textOnPrimary}
                          />
                        </Pressable>
                      )}

                      {(Platform.OS !== "web" ||
                        Settings.getCached().whisperModel !== "none" ||
                        canTranscribeRemotely) &&
                        hasPlatformFeature("android.hardware.microphone") &&
                        !isRecording &&
                        !isGenerating && (
                          <Pressable
                            onPress={handleMicPress}
                            onPressIn={handlePressIn}
                            onPressOut={handlePressOut}
                            hitSlop={HIT_SLOP}
                            style={pressStyle(styles.micButton, "fadeLight")}
                          >
                            <Reanimated.View style={micPulseStyle}>
                              <AppIcon
                                source={micIcon}
                                style={styles.micIcon}
                                tintColor={Colors.textOnPrimary}
                              />
                            </Reanimated.View>
                          </Pressable>
                        )}

                      {isRecording ? (
                        //negative margin reaches the bar border
                        <Pressable
                          onPress={handleMicPress}
                          style={{ flex: 1, alignSelf: "stretch" }}
                        >
                          <VoiceGrid
                            getVolume={getAudioVolume}
                            color={Colors.textOnPrimary}
                            style={[
                              styles.voiceIndicatorContainer,
                              { marginVertical: -10 },
                            ]}
                          />
                        </Pressable>
                      ) : (
                        <View
                          style={{
                            flex: 1,
                            marginLeft: 8,
                            justifyContent: "center",
                          }}
                        >
                          {Platform.OS !== "web" &&
                            !isTranscribing &&
                            mentionSpans.length > 0 && (
                              <MentionBoxes
                                text={text}
                                spans={mentionSpans}
                                scrollY={inputScrollY}
                              />
                            )}
                          {/* mirror drawn behind the web textarea */}
                          {Platform.OS === "web" && mentionSpans.length > 0 && (
                            <View
                              pointerEvents="none"
                              style={styles.inputMirrorClip}
                            >
                              <Text
                                style={[
                                  styles.input,
                                  styles.inputMirror,
                                  {
                                    transform: [{ translateY: -inputScrollY }],
                                  },
                                ]}
                              >
                                {renderInputText()}
                              </Text>
                            </View>
                          )}
                          <Reanimated.View
                            style={[inputHeightStyle, { overflow: "hidden" }]}
                          >
                            {/* fixed box so yoga never caps the input at the animated height */}
                            <View
                              style={
                                Platform.OS !== "web" && {
                                  height: INPUT_MAX_HEIGHT,
                                }
                              }
                            >
                              <TextInputWrapper
                                onPaste={(payload) => {
                                  if (payload.type !== "images") return;
                                  //same rejection flow as the pickers
                                  const error = attachmentError(
                                    "image",
                                    t("chatbar.unsupportedFile"),
                                  );
                                  if (error) {
                                    setModalConfig(error);
                                    setModalVisible(true);
                                    return;
                                  }
                                  const newFiles: SelectedFile[] =
                                    payload.uris.map((uri) => {
                                      const name =
                                        uri.split("/").pop() ||
                                        "pasted_image.png";
                                      const extension = name
                                        .split(".")
                                        .pop()
                                        ?.toLowerCase();
                                      return {
                                        uri,
                                        type: "image",
                                        name,
                                        mimeType: `image/${extension === "jpg" ? "jpeg" : extension || "png"}`,
                                      };
                                    });
                                  setSelectedFiles((prev) => [
                                    ...prev,
                                    ...newFiles,
                                  ]);
                                }}
                              >
                                <TextInput
                                  ref={inputRef}
                                  style={[
                                    styles.input,
                                    {
                                      maxHeight: INPUT_MAX_HEIGHT,
                                      minHeight:
                                        Platform.OS === "web" ? 22 : 32,
                                      lineHeight:
                                        Platform.OS === "web"
                                          ? WEB_INPUT_LINE_HEIGHT
                                          : INPUT_LINE_HEIGHT,
                                    },
                                    //default edittext padding offsets the boxes
                                    Platform.OS === "android" && {
                                      paddingHorizontal: 0,
                                    },
                                    Platform.OS === "web" &&
                                      ({
                                        outlineStyle: "none",
                                        margin: 0,
                                        paddingHorizontal: 0,
                                        paddingVertical: 0,
                                        minHeight: 22,
                                        height: text ? webInputHeight : 22,
                                        overflow: "auto",
                                        resize: "none",
                                        fieldSizing: "content",
                                        scrollbarWidth: "none",
                                        msOverflowStyle: "none",
                                      } as any),
                                    Platform.OS === "web" &&
                                      mentionSpans.length > 0 && [
                                        styles.inputUnderMirror,
                                        {
                                          caretColor: Colors.textOnPrimary,
                                        } as any,
                                      ],
                                  ]}
                                  value={
                                    Platform.OS === "web"
                                      ? isTranscribing
                                        ? t("chatbar.transcribing")
                                        : text
                                      : undefined
                                  }
                                  onChangeText={
                                    isTranscribing
                                      ? undefined
                                      : (newText) => {
                                          if (
                                            !newText &&
                                            webInputHeight !== undefined
                                          )
                                            setWebInputHeight(undefined);
                                          handleChangeText(newText);
                                        }
                                  }
                                  onScroll={(e: any) =>
                                    setInputScrollY(
                                      e.nativeEvent.contentOffset?.y ??
                                        e.nativeEvent.target?.scrollTop ??
                                        0,
                                    )
                                  }
                                  placeholder={
                                    placeholder ?? t("chatbar.placeholder")
                                  }
                                  placeholderTextColor={Colors.whiteSoft}
                                  multiline={true}
                                  numberOfLines={
                                    Platform.OS === "web" ? 1 : undefined
                                  }
                                  onContentSizeChange={
                                    Platform.OS === "web"
                                      ? (e) => {
                                          if (liveLayoutLocked) return;
                                          const h =
                                            e.nativeEvent.contentSize?.height;
                                          if (h && h > 0) {
                                            setWebInputHeight(
                                              Math.min(132, Math.max(22, h)),
                                            );
                                          }
                                        }
                                      : undefined
                                  }
                                  editable={!isTranscribing}
                                  onLayout={handleInputLayout}
                                  onTouchStart={handlePressIn}
                                  onTouchEnd={handlePressOut}
                                  onTouchCancel={handlePressOut}
                                  onFocus={onFocus}
                                  onKeyPress={handleKeyPress}
                                  returnKeyType={
                                    Platform.OS !== "web" && enterToSend
                                      ? "send"
                                      : undefined
                                  }
                                  submitBehavior={
                                    Platform.OS !== "web"
                                      ? enterToSend
                                        ? "submit"
                                        : "newline"
                                      : undefined
                                  }
                                  onSubmitEditing={
                                    Platform.OS !== "web" && enterToSend
                                      ? () => handleNativeSubmit()
                                      : undefined
                                  }
                                  {...(Platform.OS === "web" &&
                                    ({
                                      dataSet: { chatbarInput: true },
                                    } as any))}
                                >
                                  {/* native span colors the mention */}
                                  {Platform.OS !== "web" && (
                                    <Text key={nativeSyncTick}>
                                      {renderInputText()}
                                    </Text>
                                  )}
                                </TextInput>
                              </TextInputWrapper>
                            </View>
                          </Reanimated.View>
                        </View>
                      )}

                      {isGenerating ? (
                        <Pressable
                          onPress={onStop}
                          onPressIn={handlePressIn}
                          onPressOut={handlePressOut}
                          hitSlop={HIT_SLOP}
                          style={pressStyle(styles.sendButton, "fadeLight")}
                        >
                          <AppIcon
                            source={stopIcon}
                            style={styles.sendIcon}
                            tintColor={Colors.textOnPrimary}
                          />
                        </Pressable>
                      ) : onOpenLive &&
                        !isRecording &&
                        !text.trim() &&
                        !/[\r\n]/.test(text) &&
                        attachments.length === 0 ? (
                        <Pressable
                          accessibilityLabel={t("chatbar.live")}
                          onPress={onOpenLive}
                          onPressIn={handlePressIn}
                          onPressOut={handlePressOut}
                          hitSlop={HIT_SLOP}
                          style={pressStyle(styles.sendButton, "fadeLight")}
                        >
                          <AppIcon
                            source={liveIcon}
                            style={styles.sendIcon}
                            tintColor={Colors.textOnPrimary}
                          />
                        </Pressable>
                      ) : (
                        <Pressable
                          onPress={handleSend}
                          onPressIn={handlePressIn}
                          onPressOut={handlePressOut}
                          hitSlop={HIT_SLOP}
                          style={pressStyle(styles.sendButton, "fadeLight")}
                        >
                          <AppIcon
                            source={nextWhiteIcon}
                            style={styles.sendIcon}
                            tintColor={Colors.textOnPrimary}
                          />
                        </Pressable>
                      )}
                    </Reanimated.View>
                    {liveMounted && live && (
                      <Reanimated.View
                        style={[styles.liveRowOverlay, liveContentStyle]}
                        pointerEvents={liveOpen ? "auto" : "none"}
                      >
                        <LiveControls
                          ctrl={liveCtrl}
                          backend={live.backend}
                          incognito={incognito}
                          isDesktop={isDesktop}
                          onPressIn={handlePressIn}
                          onPressOut={handlePressOut}
                          onButtonPressIn={() => Vibration.vibrate(10)}
                          onClose={live.onClose}
                        />
                      </Reanimated.View>
                    )}
                  </View>
                </Reanimated.View>
              </Reanimated.View>
            </Reanimated.View>
          </Pressable>
        </View>
      </View>

      {/* keeps the bar clear of the safe area */}
      <View style={{ width: "100%", height: insets.bottom }} />

      <NotificationModal
        visible={modalVisible}
        title={modalConfig.title}
        message={modalConfig.message}
        buttons={modalConfig.buttons}
        onClose={() => setModalVisible(false)}
      />
    </View>
  );
});

export default ChatBar;

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    pressableWrapper: {
      marginHorizontal: 16,
      marginBottom: 16,
    },
    pressableWrapperFlush: {
      marginHorizontal: 0,
      marginBottom: 0,
    },
    container: {
      zIndex: 2,
      flexDirection: "row",
      alignItems: "center",
      borderRadius: Radius.window,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderWidth: 2,
      borderColor: Colors.borderOnPrimary,
      minHeight: 56,
    },
    barRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: Spacing.md,
    },
    containerFill: {
      flex: 1,
    },
    barSlot: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      position: "relative",
    },
    innerRow: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
    },
    liveRowOverlay: {
      ...StyleSheet.absoluteFill,
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.md,
    },
    plusButton: {
      width: 28,
      height: 28,
      justifyContent: "center",
      alignItems: "center",
    },
    micButton: {
      width: 28,
      height: 28,
      justifyContent: "center",
      alignItems: "center",
      marginLeft: 6,
    },
    micIcon: {
      width: 18,
      height: 18,
    },
    plusIcon: {
      width: 18,
      height: 18,
    },
    input: {
      color: Colors.textOnPrimary,
      fontSize: FontSizes.md,
      paddingVertical: INPUT_PADDING_VERTICAL,
    },
    inputMention: {
      color: Colors.primary,
    },
    inputMentionIncognito: {
      color: Colors.incognito,
    },
    //ring outside, mirror stays aligned
    inputMentionWeb: {
      backgroundColor: Colors.textOnPrimary,
      borderRadius: Radius.sm,
      boxShadow: `0px 0px 0px 2px ${Colors.textOnPrimary}, 0px 0px 0px 4px ${Colors.borderOnPrimary}`,
    },
    mentionBox: {
      position: "absolute",
      backgroundColor: Colors.textOnPrimary,
      borderRadius: Radius.sm,
      boxShadow: `0px 0px 0px 2px ${Colors.textOnPrimary}, 0px 0px 0px 4px ${Colors.borderOnPrimary}`,
    },
    mentionMeasure: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      paddingVertical: 0,
      lineHeight: INPUT_LINE_HEIGHT,
      opacity: 0,
    },
    mentionMeasureWord: {
      position: "absolute",
      top: 0,
      left: 0,
      paddingVertical: 0,
      lineHeight: INPUT_LINE_HEIGHT,
      opacity: 0,
    },
    inputMirrorClip: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      overflow: "hidden",
    },
    //matches the web textarea metrics
    inputMirror: {
      lineHeight: WEB_INPUT_LINE_HEIGHT,
      paddingVertical: 0,
    },
    inputUnderMirror: {
      color: "transparent",
    },
    voiceIndicatorContainer: {
      flex: 1,
      alignSelf: "stretch",
      alignItems: "center",
      justifyContent: "flex-end",
      overflow: "hidden",
      marginLeft: 8,
      marginRight: 8,
    },
    sendButton: {
      width: 28,
      height: 28,
      justifyContent: "center",
      alignItems: "center",
    },
    sendIcon: {
      width: 18,
      height: 18,
    },
    filesContainerTop: {
      backgroundColor: Colors.surface,
      borderTopLeftRadius: Radius.lg2,
      borderTopRightRadius: Radius.lg2,
      overflow: "hidden",
      paddingHorizontal: 4,
      paddingTop: 4,
      paddingBottom: 10,
      marginBottom: -10,
      marginHorizontal: 10,
      minHeight: 52,
    },
    filesContainerTopIncognito: {
      backgroundColor: Colors.incognitoSurface,
    },
    fileChipsContainer: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 6,
    },
    filePreviewContainerTop: {
      position: "relative",
      flexDirection: "row",
      alignItems: "center",
    },
    filePreviewImageTop: {
      width: 44,
      height: 32,
      borderTopLeftRadius: Radius.lg,
      borderTopRightRadius: Radius.lg,
      borderBottomLeftRadius: 0,
      borderBottomRightRadius: 0,
      backgroundColor: Colors.textMuted,
    },
    appContextChipIcon: {
      width: 32,
      height: 32,
      backgroundColor: "transparent",
    },
    filePreviewAudioTop: {
      width: 44,
      height: 32,
      borderTopLeftRadius: Radius.lg,
      borderTopRightRadius: Radius.lg,
      borderBottomLeftRadius: 0,
      borderBottomRightRadius: 0,
      backgroundColor: Colors.textMuted,
      justifyContent: "center",
      alignItems: "center",
      padding: 2,
    },
    filePreviewAudioTextTop: {
      color: "white",
      fontSize: FontSizes.xxs,
      textAlign: "center",
    },
    filePreviewDocumentIconTop: {
      width: 18,
      height: 18,
    },
    removeFileBtnTop: {
      position: "absolute",
      right: 4,
      backgroundColor: Colors.overlayStrong,
      borderRadius: Radius.xl,
      width: 16,
      height: 16,
      justifyContent: "center",
      alignItems: "center",
    },
    removeFileBtnTextTop: {
      color: "white",
      fontSize: FontSizes.labelSm,
      fontWeight: "bold",
    },
    mentionPopup: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.huge,
      marginHorizontal: Spacing.xl2,
      marginBottom: Spacing.md,
      boxShadow: `0px 4px 12px ${Colors.overlay}`,
      elevation: 8,
    },
    mentionPopupFlush: {
      marginHorizontal: 0,
    },
    mentionPopupIncognito: {
      backgroundColor: Colors.incognitoSurface,
    },
    mentionList: {
      maxHeight: MENTION_LIST_MAX_HEIGHT,
    },
    mentionListContent: {
      padding: Spacing.md,
    },
    mentionOptionsList: {
      gap: Spacing.xs,
    },
    mentionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.lg2,
      paddingHorizontal: Spacing.lg2,
      paddingVertical: Spacing.md,
      borderRadius: Radius.xl,
      borderWidth: 2,
      borderColor: "transparent",
    },
    mentionRowActive: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    mentionRowActiveIncognito: {
      backgroundColor: Colors.incognito,
      borderColor: Colors.borderOnPrimary,
    },
    mentionRowActivePressedIncognito: {
      backgroundColor: Colors.incognitoBright,
    },
    mentionRowPressedIncognito: {
      backgroundColor: Colors.incognitoPressed,
    },
    mentionIcon: {
      width: 18,
      height: 18,
    },
    mentionBody: {
      flex: 1,
      gap: Spacing.xs2,
    },
    mentionHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.md,
    },
    mentionName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.bodyMd,
      color: Colors.textPrimary,
    },
    mentionNameIncognito: {
      color: Colors.textOnPrimary,
    },
    mentionHighlight: {
      color: Colors.primary,
    },
    mentionHighlightIncognito: {
      color: Colors.incognitoBright,
    },
    mentionRequires: {
      flexShrink: 1,
      fontFamily: Fonts.mono,
      fontSize: FontSizes.label,
      color: Colors.textMuted,
    },
    mentionRequiresIncognito: {
      color: Colors.whiteSoft,
    },
    mentionDescription: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      lineHeight: 18,
      color: Colors.textMuted,
    },
    mentionDescriptionIncognito: {
      color: Colors.whiteSoft,
    },
    mentionTextOnPrimary: {
      color: Colors.textOnPrimary,
    },
    filesContainerTopEditOnly: {
      minHeight: 0,
    },
    editTrayRow: {
      width: "100%",
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.md,
      paddingLeft: Spacing.md,
      minHeight: 32,
    },
    editTrayText: {
      flex: 1,
      fontFamily: Fonts.mono,
      color: Colors.textMuted,
      fontSize: FontSizes.bodyMd,
    },
  });
