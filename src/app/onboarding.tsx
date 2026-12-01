import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import * as MediaLibrary from "expo-media-library/legacy";
import { useRouter } from "expo-router";
import LottieView from "lottie-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  BackHandler,
  Easing,
  ImageBackground,
  Keyboard,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  Vibration,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextStyle,
} from "react-native";
import { KeyboardAvoidingView, useKeyboardState } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import arrowIcon from "../../assets/icons/arrow.svg";
import cameraIcon from "../../assets/icons/camera2.svg";
import cloudIcon from "../../assets/icons/cloud2.svg";
import pencilIcon from "../../assets/icons/edit2.svg";
import fileIcon from "../../assets/icons/file.svg";
import locationIcon from "../../assets/icons/location2.svg";
import micIcon from "../../assets/icons/microphone2.svg";
import photoIcon from "../../assets/icons/photo.svg";
import hubIcon from "../../assets/icons/server2.svg";
import timeIcon from "../../assets/icons/time2.svg";
import { FontSizes, Fonts, Radius, Spacing, ThemeColors } from "../../constants/theme";
import ButterflyCluster from "../components/features/ButterflyCluster";
import DrawerSheet, { SheetScrollView } from "../components/features/DrawerSheet";
import HubOnboarding, { isHubOnboardingDone } from "../components/features/HubOnboarding";
import HubPairingSheet from "../components/features/HubPairingSheet";
import HubProfileSheet from "../components/features/HubProfileSheet";
import { PersonalityPicker } from "../components/features/PersonalitySheet";
import VoiceDownloadSheet from "../components/features/VoiceDownloadSheet";
import VoiceEngineCard from "../components/features/VoiceEngineCard";
import { VOICE_OPTIONS, selectVoice, useVoice } from "../components/features/maestroButterfly";
import ActionButton from "../components/ui/ActionButton";
import AppIcon, { type IconSource } from "../components/ui/AppIcon";
import Group from "../components/ui/Group";
import IconSelector from "../components/ui/IconSelector";
import NotificationModal, { type ModalButton } from "../components/ui/NotificationModal";
import Reveal from "../components/ui/Reveal";
import Slider from "../components/ui/Slider";
import TextInputField from "../components/ui/TextInputField";
import { useSliderDragging } from "../components/ui/lockTextSelection";
import { pressStyle } from "../components/ui/pressStyle";
import { useAnimatedValue } from "../hooks/useAnimatedValue";
import { useResponsive } from "../hooks/useResponsive";
import { useColors, useThemedStyles } from "../hooks/useTheme";
import { useVoicePackInstalled } from "../hooks/useVoicePackInstalled";
import { useT } from "../i18n";
import { BackupService } from "../services/BackupService";
import { CloudSync } from "../services/CloudSyncService";
import { CLOUD_PROVIDERS, getCloudProviderDefinition } from "../services/cloud/registry";
import { HubSync } from "../services/hub/HubSync";
import { HubProfile, NearbyHub, PairedHub, SamplerHub } from "../services/hub/SamplerHubService";
import { LocationService } from "../services/location/LocationService";
import { hasPlatformFeature } from "../services/platform";
import { Settings } from "../services/settings/SettingsService";
import { STT } from "../services/speech/STTService";
import { TTS } from "../services/speech/TTSService";
import { TTS_SPEEDS, supportedEngineIds } from "../services/speech/engines";
import { buzzPress } from "../components/ui/buzzPress";

const texture2 = require("../../assets/images/texture/texture2.png");
const wordmarkAnimation = require("../../assets/animations/wordmark.json");
const startupSound = require("../../assets/sounds/startup.m4a");

const isWeb = Platform.OS === "web";

const BACK_BUTTON_SIZE = 56;
const DESKTOP_CARD_WIDTH = 720;

type IntroPhase = "logo" | "phrases";

const WORDMARK = { width: 260, height: 44 };
const WORDMARK_LARGE = { width: 360, height: 61 };

//colorFilters are ignored on web and miss on android
const tintWordmark = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const source = JSON.parse(JSON.stringify(wordmarkAnimation));
  for (const layer of source.layers)
    for (const group of layer.shapes)
      for (const item of group.it) if (item.ty === "fl") item.c.k = [r, g, b, 1];
  return source;
};

//logo ends at 4s with the sound's first part
const LOGO_HOLD_EXTRA_FRAMES = 13;

//pushes each bar's sweep out later
const holdWordmark = (source: any) => {
  for (const layer of source.layers) {
    layer.op += LOGO_HOLD_EXTRA_FRAMES;
    for (const mask of layer.masksProperties) for (const key of mask.pt.k.slice(2)) key.t += LOGO_HOLD_EXTRA_FRAMES;
  }
  source.op += LOGO_HOLD_EXTRA_FRAMES;
  return source;
};

//android can't set amplitude, so ticks spaced further apart read as weaker
const buildRumble = (fadeMs: number) => {
  //short close ticks blur into one soft buzz
  const baseTick = 6;
  //share of time spent buzzing, kept low to barely feel it
  const peakDuty = 0.2;
  //extra duty and tick length that hit hard at the start
  const startBoost = 0.6;
  const boostDecay = 800;
  //sparser ticks would just be stray taps
  const maxGap = 800;
  //no delay before the first tick
  const pattern = [0];
  let t = 0;
  while (t < fadeMs) {
    const boost = Math.exp(-t / boostDecay);
    //longer ticks hit harder than shorter ones
    const tick = Math.round(baseTick + 14 * boost);
    //boost fades fast then the base thins out linearly to nothing
    const duty = peakDuty * (1 - t / fadeMs) + startBoost * boost;
    const gap = Math.round(tick * (1 / duty - 1));
    if (gap > maxGap) break;
    pattern.push(tick, gap);
    t += tick + gap;
  }
  return pattern;
};
//starts with the sound and fades out around eight seconds
const INTRO_RUMBLE = buildRumble(8400);

//ios ignores vibration durations
const playIosRumble = (pattern: number[]) => {
  const timers: ReturnType<typeof setTimeout>[] = [];
  let elapsed = 0;
  let lastTap = -Infinity;
  for (let i = 1; i < pattern.length; i += 2) {
    const tick = pattern[i];
    const gap = pattern[i + 1] ?? 0;
    if (elapsed - lastTap >= 45) {
      const style =
        tick >= 14
          ? Haptics.ImpactFeedbackStyle.Heavy
          : tick >= 9
            ? Haptics.ImpactFeedbackStyle.Medium
            : tick >= 7
              ? Haptics.ImpactFeedbackStyle.Light
              : Haptics.ImpactFeedbackStyle.Soft;
      timers.push(
        setTimeout(() => {
          Haptics.impactAsync(style).catch(() => {});
        }, elapsed),
      );
      lastTap = elapsed;
    }
    elapsed += tick + gap;
  }
  return () => timers.forEach(clearTimeout);
};

const PHRASE_HOLD = 2000;
//blur is android 12+ and web only
const INTRO_BLUR = 8;
const TITLES_DURATION = 6000;
const INTRO_PHRASES = [
  "personal",
  "choice",
  "freedom",
  "pocket",
  "control",
  "cloud",
  "noTracking",
  "privacy",
  "noAccount",
  "openSource",
] as const;

type PermissionId = "microphone" | "camera" | "photos" | "location";
type PermissionStatus = "granted" | "denied";
type PermissionDef = {
  id: PermissionId;
  icon: IconSource;
  request: () => Promise<boolean>;
};

const requestLocation = async () => {
  const granted = await LocationService.requestPermission();
  if (granted) LocationService.refresh().catch(() => {});
  return granted;
};

//tracks only trigger the prompt
const requestMedia = async (constraints: MediaStreamConstraints) => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    stream.getTracks().forEach((track) => track.stop());
    return true;
  } catch {
    return false;
  }
};

const PERMISSIONS: PermissionDef[] = isWeb
  ? [
      { id: "microphone", icon: micIcon, request: () => requestMedia({ audio: true }) },
      { id: "camera", icon: cameraIcon, request: () => requestMedia({ video: true }) },
      { id: "location", icon: locationIcon, request: requestLocation },
    ]
  : [
      { id: "microphone", icon: micIcon, request: () => STT.requestPermissions() },
      { id: "camera", icon: cameraIcon, request: async () => (await ImagePicker.requestCameraPermissionsAsync()).granted },
      //android uses the system photo picker
      ...(Platform.OS === "android" ? [] : [{ id: "photos" as const, icon: photoIcon, request: async () => (await MediaLibrary.requestPermissionsAsync()).granted }]),
      { id: "location", icon: locationIcon, request: requestLocation },
    ];

type PhraseCyclerProps = {
  phrases: string[];
  style: StyleProp<TextStyle>;
};

//fades each phrase in then out
function PhraseCycler({ phrases, style }: PhraseCyclerProps) {
  const styles = useThemedStyles(makeStyles);
  const [index, setIndex] = useState(0);
  const cycle = useAnimatedValue(0);

  //native driver can't animate filter
  useEffect(() => {
    cycle.setValue(0);
    Animated.timing(cycle, { toValue: 1, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(({ finished }) => {
      if (!finished) return;
      Animated.timing(cycle, {
        toValue: 2,
        duration: 400,
        delay: PHRASE_HOLD,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: false,
      }).start(({ finished: done }) => done && setIndex((i) => (i + 1) % phrases.length));
    });
    return () => cycle.stopAnimation();
  }, [index, cycle, phrases.length]);

  //rises in then keeps rising out
  const animatedStyle = useMemo(
    () => ({
      opacity: cycle.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 1, 0] }),
      transform: [{ translateY: cycle.interpolate({ inputRange: [0, 1, 2], outputRange: [10, 0, -10] }) }],
      filter: cycle.interpolate({
        inputRange: [0, 1, 2],
        outputRange: [`blur(${INTRO_BLUR}px)`, "blur(0px)", "blur(0px)"],
      }),
    }),
    [cycle],
  );

  return (
    <Animated.View style={[styles.blurRoom, animatedStyle]}>
      <Text style={style}>{phrases[index]}</Text>
    </Animated.View>
  );
}

type IntroStageProps = {
  phase: IntroPhase;
  onLogoGone: () => void;
};

//logo sweep then the phrases
function IntroStage({ phase, onLogoGone }: IntroStageProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { isLargeScreen } = useResponsive();
  const phrases = useMemo(() => INTRO_PHRASES.map((id) => t(`onboarding.intro.${id}`)), [t]);
  const wordmark = useMemo(
    () => holdWordmark(tintWordmark(Colors.primary)),
    [Colors.primary],
  );
  const logoMotion = useAnimatedValue(0);

  //arrive, hold, leave timed to the lottie sweeps
  useEffect(() => {
    if (phase !== "logo") return;
    const motion = Animated.sequence([
      Animated.timing(logoMotion, { toValue: 1, duration: 1200, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(logoMotion, { toValue: 2, duration: 1500, easing: Easing.linear, useNativeDriver: false }),
      Animated.timing(logoMotion, { toValue: 3, duration: 1000, easing: Easing.in(Easing.cubic), useNativeDriver: false }),
    ]);
    motion.start();
    return () => motion.stop();
  }, [phase, logoMotion]);

  const logoStyle = useMemo(
    () => ({
      transform: [{ translateX: logoMotion.interpolate({ inputRange: [0, 1, 2, 3], outputRange: [-48, 0, 0, 72] }) }],
      filter: logoMotion.interpolate({
        inputRange: [0, 1, 2, 3],
        outputRange: [`blur(${INTRO_BLUR}px)`, "blur(0px)", "blur(0px)", `blur(${INTRO_BLUR}px)`],
      }),
    }),
    [logoMotion],
  );

  return (
    <View style={styles.stage}>
      {phase === "logo" && (
        <Animated.View style={[styles.blurRoom, logoStyle]}>
          <LottieView
            source={wordmark}
            autoPlay
            loop={false}
            style={isLargeScreen ? WORDMARK_LARGE : WORDMARK}
            resizeMode="contain"
            onAnimationFinish={(isCancelled) => {
              if (!isCancelled) onLogoGone();
            }}
          />
        </Animated.View>
      )}
      {phase === "phrases" && (
        <PhraseCycler phrases={phrases} style={[styles.phrase, isLargeScreen && styles.phraseLarge]} />
      )}
    </View>
  );
}

export default function OnboardingPage() {
  const sliderDragging = useSliderDragging();
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardState((s) => s.isVisible);
  const { isLargeScreen, isDesktop } = useResponsive();
  const { height: windowHeight } = useWindowDimensions();

  const [step, setStep] = useState(0);
  const [voiceDownloadVisible, setVoiceDownloadVisible] = useState(false);
  //no neural engine on this platform, nothing to pick
  const [hasVoiceEngines] = useState(() => supportedEngineIds().length > 0);
  const [name, setName] = useState(() => Settings.getCached().name);
  const [ttsSpeed, setTtsSpeedState] = useState(() => Settings.getCached().ttsSpeed);
  const voicePackInstalled = useVoicePackInstalled();
  const voice = useVoice();
  const [statuses, setStatuses] = useState<Partial<Record<PermissionId, PermissionStatus>>>({});
  const contentOpacity = useAnimatedValue(1);
  const backButtonProgress = useAnimatedValue(0);
  const launchCtaOpacity = useAnimatedValue(0);
  const [launchCtaReady, setLaunchCtaReady] = useState(false);
  const [introPhase, setIntroPhase] = useState<IntroPhase>("logo");
  const creditOpacity = useAnimatedValue(0);
  const startupPlayer = useAudioPlayer(startupSound);
  const busy = useRef(false);
  const showBack = step > 0;

  const [saveSheetVisible, setSaveSheetVisible] = useState(false);
  const [saveSheetStep, setSaveSheetStep] = useState<"root" | "cloud" | "setup">("root");
  const [cloudSetupId, setCloudSetupId] = useState("");
  const [hubPairingVisible, setHubPairingVisible] = useState(false);
  //the paired sampler whose profile is picked
  const [profileHub, setProfileHub] = useState<PairedHub | null>(null);
  //hub found by the network search
  const [nearbyHub, setNearbyHub] = useState<NearbyHub | null>(null);
  //just joined hub shows setup once
  const [joinedHub, setJoinedHub] = useState<PairedHub | null>(null);
  const [alertVisible, setAlertVisible] = useState(false);
  const [alertConfig, setAlertConfig] = useState<{
    title?: string;
    message?: string;
    messageAlign?: "left" | "center";
    loading?: boolean;
    showInput?: boolean;
    inputValue?: string;
    onInputChange?: (text: string) => void;
    inputPlaceholder?: string;
    inputSecureTextEntry?: boolean;
    inputKeyboardType?: "default" | "numeric" | "email-address" | "phone-pad";
    buttons?: ModalButton[];
  }>({});

  const showAlert = useCallback(
    (
      title: string,
      message: string,
      buttons?: ModalButton[],
      extra?: Partial<typeof alertConfig>,
    ) => {
      setAlertConfig({
        title,
        message,
        buttons,
        messageAlign: "left",
        loading: false,
        showInput: false,
        ...extra,
      });
      setAlertVisible(true);
    },
    [],
  );

  //same modal stays open between cloud steps
  const showCloudProgress = (
    message: string,
    providerName = CloudSync.getProviderName(),
  ) => {
    showAlert(
      getCloudProviderDefinition(providerName)?.label ?? t("settings.cloud.storage"),
      message,
      undefined,
      { loading: true, messageAlign: "center" },
    );
  };

  const closeSaveSheet = useCallback(() => {
    setSaveSheetVisible(false);
    setSaveSheetStep("root");
  }, []);

  const handleSaveSheetBack = useCallback(() => {
    if (saveSheetStep === "setup") {
      setSaveSheetStep("cloud");
      return true;
    }
    if (saveSheetStep === "cloud") {
      setSaveSheetStep("root");
      return true;
    }
    return false;
  }, [saveSheetStep]);

  const completeRestore = async () => {
    await Settings.set("hasSeenOnboarding", true);
    setAlertVisible(false);
    closeSaveSheet();
    router.replace("/");
  };

  const handleRestoreFromFile = async () => {
    try {
      const result = await BackupService.importData();
      if (result.success) {
        await completeRestore();
      }
    } catch (e) {
      const message =
        e instanceof Error && e.message
          ? e.message
          : t("settings.data.importFailed");
      showAlert(t("common.error"), message);
    }
  };

  //the profile brings its conversations and settings back
  const restoreFromHub = async (profile: HubProfile) => {
    setProfileHub(null);
    setNearbyHub(null);
    showAlert("Sampler", t("cloudSync.syncing"), undefined, { loading: true, messageAlign: "center" });
    try {
      await Settings.set("name", profile.name);
      await HubSync.init();
      await HubSync.joinedProfile();
      await HubSync.syncNow();
      const hub = await SamplerHub.getPairedHub();
      if (hub && !(await isHubOnboardingDone(hub.id))) {
        setAlertVisible(false);
        setJoinedHub(hub);
        return;
      }
      await completeRestore();
    } catch (e) {
      showAlert(t("common.error"), e instanceof Error && e.message ? e.message : t("settings.cloud.unknownError"));
    }
  };

  const syncAndFinish = async (providerName: string) => {
    showCloudProgress(t("cloudSync.syncing"), providerName);
    //cloud settings must win over fresh install defaults
    await Settings.setSettingsUpdatedAt(0);
    const result = await CloudSync.sync();
    if (result.success) {
      await completeRestore();
    } else {
      showAlert(
        t("settings.cloud.syncError"),
        result.error || t("settings.cloud.unknownError"),
      );
    }
  };

  const promptCloudPin = (providerName: string) => {
    let currentInput = "";
    showAlert(
      t("settings.pin.unlock.title"),
      t("settings.pin.unlock.message"),
      [
        {
          text: t("common.cancel"),
          onPress: async () => {
            setAlertVisible(false);
            await CloudSync.disconnect();
          },
          style: "secondary",
        },
        {
          text: t("settings.pin.unlock.confirm"),
          style: "primary",
          onPress: async () => {
            showCloudProgress(t("settings.cloud.progress.unlocking"), providerName);
            const ok = await CloudSync.verifyAndSetPin(currentInput);
            if (ok) {
              await syncAndFinish(providerName);
            } else {
              showAlert(t("common.error"), t("settings.pin.incorrect"), [
                {
                  text: t("settings.pin.tryAgain"),
                  onPress: () => promptCloudPin(providerName),
                  style: "primary",
                },
                {
                  text: t("common.cancel"),
                  onPress: async () => {
                    setAlertVisible(false);
                    await CloudSync.disconnect();
                  },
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

  //a profile backup opens with the profile password
  const promptProfilePassword = (providerName: string, profileName: string) => {
    let currentInput = "";
    const cancel = async () => {
      setAlertVisible(false);
      await CloudSync.disconnect();
    };
    showAlert(
      t("onboarding.restore.profileTitle", { name: profileName }),
      t("onboarding.restore.profileMessage"),
      [
        { text: t("common.cancel"), onPress: cancel, style: "secondary" },
        {
          text: t("hubProfile.unlock"),
          style: "primary",
          onPress: async () => {
            showCloudProgress(t("settings.cloud.progress.unlocking"), providerName);
            if (await CloudSync.unlockProfileBackup(currentInput)) {
              await syncAndFinish(providerName);
              return;
            }
            showAlert(t("common.error"), t("hubProfile.wrongPassword"), [
              {
                text: t("settings.pin.tryAgain"),
                onPress: () => promptProfilePassword(providerName, profileName),
                style: "primary",
              },
              { text: t("common.cancel"), onPress: cancel, style: "secondary" },
            ]);
          },
        },
      ],
      {
        showInput: true,
        inputPlaceholder: t("hubProfile.passwordPlaceholder"),
        inputSecureTextEntry: true,
        onInputChange: (text: string) => {
          currentInput = text;
          setAlertConfig((prev) => ({ ...prev, inputValue: text }));
        },
      },
    );
  };

  const connectCloudProvider = async (providerName: string) => {
    closeSaveSheet();
    await CloudSync.init();
    showCloudProgress(t("settings.cloud.progress.connecting"), providerName);
    const success = await CloudSync.setProvider(providerName);
    if (!success) {
      showAlert(
        t("settings.cloud.connectionError"),
        t("settings.cloud.connectFailed", {
          provider: getCloudProviderDefinition(providerName)?.label ?? providerName,
        }),
      );
      return;
    }
    if (CloudSync.hasPin()) {
      await syncAndFinish(providerName);
      return;
    }
    showCloudProgress(t("settings.cloud.progress.checking"), providerName);
    const hasBackup = await CloudSync.hasCloudBackup();
    if (!hasBackup) {
      await CloudSync.disconnect();
      showAlert(
        getCloudProviderDefinition(providerName)?.label ?? t("settings.cloud.storage"),
        t("onboarding.restore.noCloudBackup"),
      );
      return;
    }
    const profile = await CloudSync.cloudBackupProfile();
    if (profile) {
      promptProfilePassword(providerName, profile.name);
      return;
    }
    promptCloudPin(providerName);
  };

  const handleSelectCloudProvider = async (providerName: string) => {
    const def = getCloudProviderDefinition(providerName);
    if (!def) return;
    if (def.SetupComponent && !(await CloudSync.isProviderConfigured(providerName))) {
      setCloudSetupId(providerName);
      setSaveSheetStep("setup");
      return;
    }
    await connectCloudProvider(providerName);
  };

  const CloudSetup = getCloudProviderDefinition(cloudSetupId)?.SetupComponent;

  const goTo = useCallback((next: number) => {
    if (busy.current) return;
    busy.current = true;
    Keyboard.dismiss();
    Animated.timing(contentOpacity, {
      toValue: 0,
      duration: 160,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(() => setStep(next));
  }, [contentOpacity]);

  //restore after commit to avoid flashes
  useEffect(() => {
    contentOpacity.setValue(1);
    busy.current = false;
  }, [step, contentOpacity]);

  //stop voice test on leave
  useEffect(
    () => () => {
      if (!TTS.getSpeakingId()) TTS.stop();
    },
    [],
  );

  //sound and rumble ride the logo animation
  useEffect(() => {
    let cancelled = false;
    let stopRumble: (() => void) | undefined;

    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: "mixWithOthers" })
      .catch(() => {})
      .finally(() => {
        if (cancelled) return;
        startupPlayer.play();
        if (Platform.OS === "android") {
          Vibration.vibrate(INTRO_RUMBLE);
          stopRumble = () => Vibration.cancel();
        } else if (Platform.OS === "ios") {
          stopRumble = playIosRumble(INTRO_RUMBLE);
        }
      });

    return () => {
      cancelled = true;
      stopRumble?.();
    };
  }, [startupPlayer]);

  //hardware back walks steps backward
  useEffect(() => {
    if (step === 0) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      goTo(step - 1);
      return true;
    });
    return () => sub.remove();
  }, [step, goTo]);

  //slides the back button open, cta reflows with it
  useEffect(() => {
    Animated.timing(backButtonProgress, {
      toValue: showBack ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [showBack, backButtonProgress]);

  //cta waits for the titles to play
  const onLogoGone = useCallback(() => {
    setIntroPhase("phrases");
    Animated.timing(launchCtaOpacity, {
      toValue: 1,
      duration: 500,
      delay: TITLES_DURATION,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => setLaunchCtaReady(true));
  }, [launchCtaOpacity]);

  //credit lives only with the logo
  useEffect(() => {
    Animated.timing(creditOpacity, {
      toValue: introPhase === "logo" ? 1 : 0,
      duration: 400,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [introPhase, creditOpacity]);

  const requestPermission = async (perm: PermissionDef) => {
    if (statuses[perm.id]) return;
    const granted = await perm.request();
    setStatuses((prev) => ({ ...prev, [perm.id]: granted ? "granted" : "denied" }));
  };

  const finish = async () => {
    if (busy.current) return;
    busy.current = true;
    await Settings.setMany({ name: name.trim(), hasSeenOnboarding: true });
    router.replace("/");
  };

  const trimmedName = name.trim();

  const renderIntro = () => <IntroStage phase={introPhase} onLogoGone={onLogoGone} />;

  //same pill as the settings permissions page
  const renderPermissionBadge = (status?: PermissionStatus) => (
    <View style={[styles.permissionBadge, status === "granted" && styles.permissionBadgeAllowed]}>
      <Text style={[styles.permissionBadgeText, status === "granted" && styles.permissionBadgeTextAllowed]}>
        {status === "granted"
          ? t("permissions.allowed")
          : status === "denied"
            ? t("permissions.denied")
            : t("permissions.allow")}
      </Text>
    </View>
  );

  const renderProfile = () => (
    <>
      <Reveal>
        <Text style={styles.title}>{t("onboarding.profile.title")}</Text>
      </Reveal>
      <Reveal delay={100}>
        <View style={styles.contentCard}>
          <Text style={styles.settingLabel}>{t("settings.profile.name")}</Text>
          <Text style={styles.helpText}>{t("onboarding.profile.subtitle")}</Text>
          <Group>
            <TextInputField
              icon={pencilIcon}
              value={name}
              onChangeText={setName}
              placeholder={t("onboarding.name.placeholder")}
              returnKeyType="next"
              onSubmitEditing={() => goTo(step + 1)}
              autoCapitalize="words"
              autoCorrect={false}
            />
          </Group>
        </View>
      </Reveal>
    </>
  );

  const renderPersonality = () => (
    <>
      <Reveal>
        <Text style={styles.title}>{t("onboarding.personality.title")}</Text>
      </Reveal>
      <Reveal delay={100}>
        <Text style={styles.helpText}>{t("onboarding.personality.subtitle")}</Text>
      </Reveal>
      <Reveal delay={200}>
        <PersonalityPicker />
      </Reveal>
    </>
  );

  const renderVoice = () => (
    <>
      <Reveal>
        <Text style={styles.title}>{t("onboarding.voice.title")}</Text>
      </Reveal>
      <Reveal delay={100}>
        <ButterflyCluster parallax={false} intro={false} style={styles.voiceButterfly} />
      </Reveal>
      <Reveal delay={200}>
        <VoiceEngineCard onOpenDownload={() => setVoiceDownloadVisible(true)} />
        {voicePackInstalled && (
          <View style={styles.contentCard}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>{t("settings.maestro.voice")}</Text>
            <IconSelector options={VOICE_OPTIONS} selectedValue={voice} onSelect={selectVoice} />
            <Text style={[styles.settingLabel, { marginTop: Spacing.xxl, marginBottom: Spacing.md }]}>
              {t("settings.tts.speed")}
            </Text>
            <Group>
              <Slider
                icon={timeIcon}
                options={TTS_SPEEDS.map((id) => ({ id, label: `${id}×` }))}
                selectedValue={ttsSpeed}
                onSelect={(v) => {
                  setTtsSpeedState(v);
                  Settings.set("ttsSpeed", v);
                }}
              />
            </Group>
          </View>
        )}
      </Reveal>
    </>
  );

  const renderPermissions = () => (
    <>
      <Reveal>
        <Text style={styles.title}>{t("onboarding.permissions.title")}</Text>
      </Reveal>
      <Reveal delay={100}>
        <View style={styles.contentCard}>
          <Text style={styles.settingLabel}>{t("permissions.title")}</Text>
          <Text style={styles.helpText}>
            {isWeb ? (
              t("onboarding.permissions.subtitleWeb")
            ) : (
              <>
                {t("onboarding.permissions.subtitle")}{" "}
                <Text style={styles.link} onPress={() => Linking.openSettings()}>
                  {t("onboarding.permissions.settingsLink")}
                </Text>
              </>
            )}
          </Text>
          <Group>
            {PERMISSIONS.filter(
              (perm) =>
                (perm.id !== "microphone" ||
                  hasPlatformFeature("android.hardware.microphone")) &&
                (perm.id !== "camera" ||
                  hasPlatformFeature("android.hardware.camera.any")),
            ).map((perm) => {
              const status = statuses[perm.id];
              return (
                <ActionButton
                  key={perm.id}
                  icon={perm.icon}
                  label={t(`permissions.${perm.id}.label`)}
                  onPress={() => requestPermission(perm)}
                  disabled={!!status}
                  rightElement={renderPermissionBadge(status)}
                />
              );
            })}
          </Group>
        </View>
      </Reveal>
    </>
  );

  const renderReady = () => (
    <View style={styles.readyContent}>
      <ButterflyCluster style={styles.readyButterfly} />
      <Reveal delay={120}>
        <Text style={[styles.title, styles.centered]}>
          {trimmedName ? t("onboarding.ready.titleNamed", { name: trimmedName }) : t("onboarding.ready.title")}
        </Text>
      </Reveal>
      <Reveal delay={240}>
        <Text style={[styles.lead, styles.centered]}>{t("onboarding.ready.subtitle")}</Text>
      </Reveal>
    </View>
  );

  const steps = [renderIntro, renderProfile, renderPersonality, ...(hasVoiceEngines ? [renderVoice] : []), renderPermissions, renderReady];

  const isLast = step === steps.length - 1;
  const ctaLabel = step === 0 ? t("onboarding.welcome.cta") : isLast ? t("onboarding.ready.cta") : t("onboarding.next");

  if (joinedHub) {
    return <HubOnboarding mode="member" hub={joinedHub} profileName={Settings.getCached().name} onDone={completeRestore} />;
  }

  return (
    <View style={styles.container}>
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
          `${Colors.background}D9`,
          `${Colors.background}BF`,
          `${Colors.background}A6`,
          `${Colors.background}4D`,
          `${Colors.background}1A`,
          "transparent",
        ]}
        locations={[0, 0.2, 0.5, 0.75, 0.85, 0.95, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[StyleSheet.absoluteFill, { pointerEvents: "none" }]}
      />
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        <View
          style={[
            styles.frame,
            isLargeScreen && styles.frameLarge,
            {
              paddingTop: insets.top + Spacing.md,
              //the keyboard already covers the safe area, so don't squeeze the content with it
              paddingBottom: keyboardVisible ? Spacing.md : insets.bottom + Spacing.xxl,
            },
          ]}
        >
          <View style={styles.header} />

          <Animated.View style={[styles.flex, { opacity: contentOpacity }]}>
            {step === 0 ? (
              //scrollview would clip the logo's slide
              <View style={styles.scrollContent}>{steps[0]()}</View>
            ) : (
              <ScrollView
                key={step}
                scrollEnabled={!sliderDragging}
                contentContainerStyle={[styles.scrollContent, step > 0 && !isLast && styles.scrollContentTop]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {steps[step]()}
              </ScrollView>
            )}
          </Animated.View>

          {step === 0 && (
            <Animated.View
              pointerEvents={launchCtaReady ? "auto" : "none"}
              style={[styles.restoreWrap, { opacity: Animated.multiply(launchCtaOpacity, contentOpacity) }]}
            >
              <Pressable
                accessibilityRole="button"
                onPress={buzzPress(() => {
                  setSaveSheetStep("root");
                  setSaveSheetVisible(true);
                })}
                style={({ pressed }) => [styles.restoreButton, pressed && styles.restoreButtonPressed]}
              >
                <Text style={styles.restoreText}>{t("onboarding.restore.cta")}</Text>
              </Pressable>
            </Animated.View>
          )}

          <View style={styles.footer}>
            {step === 0 && (
              <Animated.View style={[styles.credit, { opacity: creditOpacity }]}>
                <Text style={styles.creditText}>by Maestroai.Company</Text>
              </Animated.View>
            )}
            <Animated.View
              pointerEvents={showBack ? "auto" : "none"}
              style={[
                styles.backButtonWrap,
                {
                  width: backButtonProgress.interpolate({ inputRange: [0, 1], outputRange: [0, BACK_BUTTON_SIZE] }),
                  marginRight: backButtonProgress.interpolate({ inputRange: [0, 1], outputRange: [0, Spacing.md] }),
                  opacity: backButtonProgress,
                },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("onboarding.back")}
                onPress={buzzPress(() => goTo(step - 1))}
                style={pressStyle(styles.backButton, styles.backButtonPressed)}
              >
                <AppIcon source={arrowIcon} style={styles.backIcon} tintColor={Colors.textPrimary} />
              </Pressable>
            </Animated.View>
            <Animated.View pointerEvents={launchCtaReady ? "auto" : "none"} style={[styles.ctaWrap, { opacity: launchCtaOpacity }]}>
              <Pressable
                onPress={buzzPress(isLast ? finish : () => goTo(step + 1))}
                style={pressStyle(styles.cta, styles.ctaPressed)}
              >
                <Text style={styles.ctaText}>{ctaLabel}</Text>
                <AppIcon source={arrowIcon} style={styles.ctaIcon} tintColor={Colors.textOnPrimary} />
              </Pressable>
            </Animated.View>
          </View>
        </View>
      </KeyboardAvoidingView>

      <DrawerSheet
        visible={saveSheetVisible}
        onClose={closeSaveSheet}
        onBackPress={handleSaveSheetBack}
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
        <SheetScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
          <View style={styles.contentCard}>
            {saveSheetStep === "root" && (
              <>
                <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
                  {t("onboarding.restore.cta")}
                </Text>
                <Group>
                  <ActionButton
                    icon={cloudIcon}
                    label={t("onboarding.restore.fromCloud")}
                    onPress={() => setSaveSheetStep("cloud")}
                  />
                  <ActionButton
                    icon={fileIcon}
                    label={t("onboarding.restore.fromFiles")}
                    onPress={handleRestoreFromFile}
                  />
                  {SamplerHub.isSupported() && (
                    <ActionButton
                      icon={hubIcon}
                      label={t("onboarding.restore.fromHub")}
                      onPress={() => {
                        closeSaveSheet();
                        setHubPairingVisible(true);
                      }}
                    />
                  )}
                </Group>
              </>
            )}
            {saveSheetStep === "cloud" && (
              <>
                <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
                  {t("settings.cloud.selectStorage")}
                </Text>
                <Group>
                  {CLOUD_PROVIDERS.map((def) => (
                    <ActionButton
                      key={def.id}
                      icon={def.icon}
                      label={def.label}
                      onPress={() => handleSelectCloudProvider(def.id)}
                    />
                  ))}
                </Group>
              </>
            )}
            {saveSheetStep === "setup" && CloudSetup && (
              <CloudSetup onDone={() => connectCloudProvider(cloudSetupId)} />
            )}
          </View>
        </SheetScrollView>
      </DrawerSheet>

      <VoiceDownloadSheet
        visible={voiceDownloadVisible}
        onClose={() => setVoiceDownloadVisible(false)}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <HubPairingSheet
        visible={hubPairingVisible}
        onClose={() => setHubPairingVisible(false)}
        onPaired={(hub) => {
          setHubPairingVisible(false);
          setProfileHub(hub);
        }}
        discover
        onNearby={(hub) => {
          setHubPairingVisible(false);
          setNearbyHub(hub);
        }}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />
      <HubProfileSheet
        visible={!!profileHub || !!nearbyHub}
        hub={profileHub}
        nearby={profileHub ? null : nearbyHub}
        allowCreate={false}
        onClose={() => {
          setProfileHub(null);
          setNearbyHub(null);
        }}
        onDone={restoreFromHub}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
      />

      <NotificationModal
        visible={alertVisible}
        title={alertConfig.title}
        message={alertConfig.message}
        messageAlign={alertConfig.messageAlign}
        loading={alertConfig.loading}
        showInput={alertConfig.showInput}
        inputValue={alertConfig.inputValue}
        onInputChange={alertConfig.onInputChange}
        inputPlaceholder={alertConfig.inputPlaceholder}
        inputSecureTextEntry={alertConfig.inputSecureTextEntry}
        inputKeyboardType={alertConfig.inputKeyboardType}
        buttons={alertConfig.buttons}
        onClose={() => {
          if (!alertConfig.loading) setAlertVisible(false);
        }}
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
    backgroundTexture: {
      opacity: 0.02,
      width: "100%",
      height: "100%",
    },
    flex: {
      flex: 1,
    },
    frame: {
      flex: 1,
      width: "100%",
      paddingHorizontal: Spacing.xxl2,
    },
    frameLarge: {
      alignSelf: "center",
      maxWidth: 520,
    },
    //keeps step titles where they were
    header: {
      height: 44,
    },
    footer: {
      flexDirection: "row",
      alignItems: "center",
    },
    restoreWrap: {
      alignItems: "center",
      marginBottom: Spacing.md,
    },
    restoreButton: {
      paddingVertical: Spacing.xs,
      paddingHorizontal: Spacing.md,
    },
    restoreButtonPressed: {
      opacity: 0.6,
    },
    restoreText: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.bodyMd,
      color: Colors.textMuted,
      textDecorationLine: "underline",
    },
    sheet: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: Colors.groupedBackground,
      borderTopLeftRadius: Radius.huge2,
      borderTopRightRadius: Radius.huge2,
      paddingTop: Spacing.xxl,
    },
    desktopCard: {
      width: DESKTOP_CARD_WIDTH,
    },
    sheetHandleContainer: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      alignItems: "center",
      paddingVertical: Spacing.md,
    },
    sheetContent: {
      paddingHorizontal: Spacing.lg2,
    },
    //sits in the hidden cta slot
    credit: {
      position: "absolute",
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      alignItems: "center",
      justifyContent: "center",
      pointerEvents: "none",
    },
    creditText: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.textMuted,
    },
    //clips the button as its animated width reveals it
    backButtonWrap: {
      height: BACK_BUTTON_SIZE,
      overflow: "hidden",
    },
    backButton: {
      width: BACK_BUTTON_SIZE,
      height: BACK_BUTTON_SIZE,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: Radius.xxl,
      borderWidth: 2,
      borderColor: Colors.border,
      backgroundColor: Colors.surface,
    },
    backButtonPressed: {
      backgroundColor: Colors.surfacePressed,
    },
    //pixel arrow points right so flip
    backIcon: {
      width: 16,
      height: 16,
      transform: [{ scaleX: -1 }],
    },
    scrollContent: {
      flexGrow: 1,
      justifyContent: "center",
      paddingVertical: Spacing.xxl2,
      gap: Spacing.xxl,
    },
    //middle steps read top down, not centered
    scrollContentTop: {
      justifyContent: "flex-start",
      paddingTop: Spacing.xl,
    },
    stage: {
      alignItems: "center",
    },
    //filter clips to bounds, pad so the blur fits
    blurRoom: {
      padding: Spacing.xxxl,
      margin: -Spacing.xxxl,
    },
    phrase: {
      maxWidth: 320,
      fontFamily: Fonts.display,
      fontSize: FontSizes.displayMd,
      lineHeight: 32,
      textAlign: "center",
      color: Colors.textPrimary,
    },
    phraseLarge: {
      maxWidth: 480,
      fontSize: FontSizes.displayLg,
      lineHeight: 44,
    },
    title: {
      fontFamily: Fonts.display,
      fontSize: FontSizes.xxxl,
      lineHeight: 38,
      color: Colors.textPrimary,
    },
    lead: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.body,
      lineHeight: 22,
      color: Colors.textSecondary,
    },
    link: {
      color: Colors.primary,
      textDecorationLine: "underline",
    },
    centered: {
      textAlign: "center",
    },
    //same card, label and help text as the settings pages
    contentCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      padding: Spacing.md,
    },
    settingLabel: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
      paddingTop: Spacing.xs,
      paddingHorizontal: Spacing.md,
    },
    helpText: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.bodyMd,
      lineHeight: 20,
      color: Colors.textMuted,
      marginTop: Spacing.xs,
      marginBottom: Spacing.md,
      paddingHorizontal: Spacing.md,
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
      borderColor: Colors.primaryBright,
    },
    permissionBadgeText: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.labelSm,
      color: Colors.textSecondary,
    },
    permissionBadgeTextAllowed: {
      color: Colors.textOnPrimary,
    },
    voiceButterfly: {
      width: 200,
      height: 200,
      alignSelf: "center",
    },
    readyContent: {
      alignItems: "center",
      gap: Spacing.xxl,
    },
    readyButterfly: {
      width: 220,
      height: 220,
    },
    ctaWrap: {
      flex: 1,
    },
    cta: {
      height: 56,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: Spacing.xl2,
      borderRadius: Radius.xxl,
      borderWidth: 2,
      borderColor: Colors.borderOnPrimary,
      backgroundColor: Colors.primary,
    },
    ctaPressed: {
      backgroundColor: Colors.primaryBright,
    },
    ctaText: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.md,
      color: Colors.textOnPrimary,
    },
    ctaIcon: {
      width: 16,
      height: 16,
    },
  });
