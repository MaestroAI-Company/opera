import { useAudioPlayer, type AudioPlayer } from "expo-audio";
import { Camera } from "expo-camera";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    BackHandler,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Reanimated, {
    interpolate,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    type SharedValue,
} from "react-native-reanimated";

import cameraIcon from "../../../assets/icons/camera.svg";
import hangUpIcon from "../../../assets/icons/cancel.svg";
import micIcon from "../../../assets/icons/microphone.svg";
import micMutedIcon from "../../../assets/icons/microphone_muted.svg";
import {
    FontSizes,
    Fonts,
    Radius,
    Spacing,
    ThemeColors,
} from "../../../constants/theme";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import type { MessageMetrics } from "../../services/db/DatabaseService";
import type { LiveBackend } from "../../services/live/liveBackend";
import {
    loadLiveCallAvatar,
    showLiveCall,
    startLiveCall,
} from "../../services/live/LiveCall";
import {
    startLiveSession,
    type LiveSession,
    type LiveState,
} from "../../services/live/LiveSession";
import { hasPlatformFeature } from "../../services/platform";
import AppIcon from "../ui/AppIcon";
import Group from "../ui/Group";
import { pressStyle } from "../ui/pressStyle";
import Selector from "../ui/Selector";
import LiveCamera, {
    listCameras,
    type CameraDevice,
    type LiveCameraHandle,
} from "./LiveCamera";
import {
    MAESTRO_BUTTERFLIES,
    useMaestroButterfly,
    useVoiceColor,
} from "./maestroButterfly";
import VoiceGrid from "./VoiceGrid";

//buttons are 28px in a 56px bar, slop fills its height
const HIT_SLOP = { top: 14, bottom: 14, left: 6, right: 6 };
//finger may drift while the bar scales, the press stays alive
export const PRESS_RETENTION = { top: 40, bottom: 40, left: 40, right: 40 };

const FRAME_INTERVAL_MS = 1000;
const FRAME_QUALITY = 0.4;
//speech rms rarely passes 0.15
const VOICE_GRID_GAIN = 0.9;

const liveOnSound = require("../../../assets/sounds/live_on.m4a");
const liveOffSound = require("../../../assets/sounds/live_off.m4a");

//rewind so short cues replay
export function playCue(player: AudioPlayer) {
  try {
    void player.seekTo(0).catch(() => {});
    player.play();
  } catch {}
}

export type LiveModeConfig = {
  open: boolean;
  backend: LiveBackend;
  instructions: string;
  //second session transcribes local models
  transcribe: boolean;
  onTurn: (
    role: "user" | "assistant",
    content: string,
    metrics?: MessageMetrics,
  ) => void;
  onClose: () => void;
};

//live session state for the chat bar
export function useLiveMode(
  config: LiveModeConfig | null | undefined,
  incognito: boolean,
) {
  const Colors = useColors();
  const t = useT();
  const active = !!config?.open;
  const backend = config?.backend;
  const instructions = config?.instructions ?? "";
  const transcribe = config?.transcribe ?? false;

  const [state, setState] = useState<LiveState>("connecting");
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [cameraId, setCameraId] = useState("");

  //reset mute and errors per call
  const [prevActive, setPrevActive] = useState(active);
  if (active !== prevActive) {
    setPrevActive(active);
    if (active) {
      setState("connecting");
      setError(null);
      setMuted(false);
      setCameraOn(false);
    }
  }

  const sessionRef = useRef<LiveSession | null>(null);
  const cameraRef = useRef<LiveCameraHandle | null>(null);
  const bindCamera = useCallback((node: LiveCameraHandle | null) => {
    cameraRef.current = node;
  }, []);
  //raw mic level read by the pixel wave
  const voiceRef = useRef(0);
  const getVoice = useCallback(() => voiceRef.current, []);

  //latest callbacks without restarting the session
  const onTurnRef = useRef(config?.onTurn);
  useEffect(() => {
    onTurnRef.current = config?.onTurn;
  }, [config?.onTurn]);
  const onCloseRef = useRef(config?.onClose);
  useEffect(() => {
    onCloseRef.current = config?.onClose;
  }, [config?.onClose]);

  useEffect(() => {
    if (!active || !backend) return;
    let cancelled = false;
    startLiveSession(
      backend,
      instructions,
      {
        onState: setState,
        onVolume: (level) => {
          voiceRef.current = level * VOICE_GRID_GAIN;
        },
        onTranscript: () => {},
        onWidgets: () => {},
        onTool: () => {},
        onMessage: (role, content, metrics) =>
          onTurnRef.current?.(role, content, metrics),
        onError: setError,
      },
      { transcribe, voicePlaceholder: t("live.voiceMessage") },
    )
      .then((session) => {
        if (cancelled) session.stop();
        else sessionRef.current = session;
      })
      .catch((e) => !cancelled && setError(String(e?.message ?? e)));
    return () => {
      cancelled = true;
      voiceRef.current = 0;
      sessionRef.current?.stop();
      sessionRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, backend, instructions, transcribe]);

  //cue on live toggle, not mount
  const liveOnPlayer = useAudioPlayer(liveOnSound);
  const liveOffPlayer = useAudioPlayer(liveOffSound);
  const wasActiveRef = useRef(active);
  useEffect(() => {
    if (wasActiveRef.current === active) return;
    wasActiveRef.current = active;
    playCue(active ? liveOnPlayer : liveOffPlayer);
  }, [active, liveOnPlayer, liveOffPlayer]);

  //call card in the status bar while live
  const toggleMuteRef = useRef(() => {});
  useEffect(() => {
    if (!active) return;
    return startLiveCall((action) =>
      action === "hangup" ? onCloseRef.current?.() : toggleMuteRef.current(),
    );
  }, [active]);

  //label follows the mute state
  const butterfly = MAESTRO_BUTTERFLIES[useMaestroButterfly()];
  const voiceColor = useVoiceColor();
  useEffect(() => {
    if (!active || !backend) return;
    let cancelled = false;
    const labels = {
      title: "Maestro",
      text: backend.model,
      hangUp: t("live.hangUp"),
      mute: t(muted ? "live.unmute" : "live.mute"),
    };
    //butterfly follows personality and voice
    loadLiveCallAvatar(
      butterfly.base,
      butterfly.accent,
      incognito ? Colors.incognito : voiceColor,
    ).then((avatar) => {
      if (!cancelled) showLiveCall({ ...labels, avatar });
    });
    return () => {
      cancelled = true;
    };
  }, [active, backend, t, muted, butterfly, voiceColor, incognito, Colors]);

  useEffect(() => {
    if (!active) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onCloseRef.current?.();
      return true;
    });
    return () => sub.remove();
  }, [active]);

  //frames feed the model while the camera is on
  useEffect(() => {
    if (!active || !cameraOn) return;
    let busy = false;
    const timer = setInterval(async () => {
      if (busy || !cameraRef.current) return;
      busy = true;
      try {
        const frame = await cameraRef.current.capture(FRAME_QUALITY);
        if (frame) sessionRef.current?.sendFrame(frame);
      } catch {}
      busy = false;
    }, FRAME_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [active, cameraOn]);

  //desktop can pick among several cameras
  useEffect(() => {
    if (!active || !cameraOn) return;
    listCameras()
      .then((list) => {
        setCameras(list);
        setCameraId((id) => id || list[0]?.id || "");
      })
      .catch(() => {});
  }, [active, cameraOn]);

  const waiting = state === "thinking" || state === "tool";

  const toggleMute = () => {
    sessionRef.current?.setMicMuted(!muted);
    setMuted(!muted);
  };
  useEffect(() => {
    toggleMuteRef.current = toggleMute;
  });

  const toggleCamera = async () => {
    if (!cameraOn) {
      const current = await Camera.getCameraPermissionsAsync();
      if (
        !current.granted &&
        !(await Camera.requestCameraPermissionsAsync()).granted
      ) {
        return;
      }
    }
    setCameraOn(!cameraOn);
  };

  const interrupt = () => sessionRef.current?.interrupt();

  return {
    active,
    state,
    waiting,
    error,
    muted,
    cameraOn,
    cameras,
    cameraId,
    setCameraId,
    bindCamera,
    getVoice,
    toggleMute,
    toggleCamera,
    interrupt,
  };
}

export type LiveModeController = ReturnType<typeof useLiveMode>;

const CAMERA_SETTLE_SPRING = { damping: 24, stiffness: 280, mass: 0.8 };

const clamp = (value: number, min: number, max: number) => {
  "worklet";
  return Math.min(max, Math.max(min, value));
};

//floating error banner and camera preview
export function LiveExtras({
  ctrl,
  progress,
  topInset = 0,
}: {
  ctrl: LiveModeController;
  progress: SharedValue<number>;
  topInset?: number;
}) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { error, cameraOn, cameras, cameraId, setCameraId, bindCamera } = ctrl;

  const areaWidth = useSharedValue(0);
  const areaHeight = useSharedValue(0);
  const boxWidth = useSharedValue(0);
  const boxHeight = useSharedValue(0);
  const posX = useSharedValue(0);
  const posY = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(6)
        .onStart(() => {
          startX.set(posX.get());
          startY.set(posY.get());
        })
        .onUpdate((e) => {
          const minX = Math.min(0, -(areaWidth.get() - boxWidth.get()));
          const minY = Math.min(0, -(areaHeight.get() - boxHeight.get()));
          posX.set(clamp(startX.get() + e.translationX, minX, 0));
          posY.set(clamp(startY.get() + e.translationY, minY, 0));
        })
        .onEnd((e) => {
          const minX = Math.min(0, -(areaWidth.get() - boxWidth.get()));
          const minY = Math.min(0, -(areaHeight.get() - boxHeight.get()));
          const targetX = clamp(posX.get() + e.velocityX * 0.08, minX, 0);
          const targetY = clamp(posY.get() + e.velocityY * 0.08, minY, 0);
          posX.set(withSpring(targetX, CAMERA_SETTLE_SPRING));
          posY.set(withSpring(targetY, CAMERA_SETTLE_SPRING));
        }),
    [posX, posY, startX, startY, areaWidth, areaHeight, boxWidth, boxHeight],
  );

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: interpolate(progress.value, [0, 1], [12, 0]) }],
  }));

  const dragStyle = useAnimatedStyle(() => {
    const minX = Math.min(0, -(areaWidth.value - boxWidth.value));
    const minY = Math.min(0, -(areaHeight.value - boxHeight.value));
    return {
      transform: [
        { translateX: clamp(posX.value, minX, 0) },
        { translateY: clamp(posY.value, minY, 0) },
      ],
    };
  });

  if (!error && !cameraOn) return null;

  return (
    <Reanimated.View
      pointerEvents="box-none"
      style={[
        styles.extras,
        cameraOn && styles.extrasExpanded,
        cameraOn && { paddingTop: topInset },
        animStyle,
      ]}
    >
      {cameraOn && (
        <View
          pointerEvents="box-none"
          style={styles.cameraArea}
          onLayout={(e) => {
            const { width, height } = e.nativeEvent.layout;
            if (width > 0) areaWidth.set(width);
            if (height > 0) areaHeight.set(height);
          }}
        >
          <GestureDetector gesture={pan}>
            <Reanimated.View
              style={[
                styles.cameraBox,
                Platform.OS === "web" && ({ cursor: "grab" } as any),
                dragStyle,
              ]}
              onLayout={(e) => {
                const { width, height } = e.nativeEvent.layout;
                if (width > 0) boxWidth.set(width);
                if (height > 0) boxHeight.set(height);
              }}
            >
              <LiveCamera
                ref={(node) => bindCamera(node)}
                style={styles.camera}
                deviceId={cameraId || undefined}
              />
              {cameras.length > 1 && (
                <Group>
                  <Selector
                    options={cameras}
                    selectedValue={cameraId}
                    onSelect={setCameraId}
                    title={t("live.selectCamera")}
                    fullWidth
                  />
                </Group>
              )}
            </Reanimated.View>
          </GestureDetector>
        </View>
      )}
      {error && (
        <Text style={styles.error} numberOfLines={3}>
          {error}
        </Text>
      )}
    </Reanimated.View>
  );
}

//live controls inside the chat pill
export function LiveControls({
  ctrl,
  backend,
  incognito,
  isDesktop,
  onPressIn,
  onPressOut,
  onButtonPressIn,
  onClose,
}: {
  ctrl: LiveModeController;
  backend: LiveBackend;
  incognito: boolean;
  isDesktop: boolean;
  onPressIn: () => void;
  onPressOut: () => void;
  //buttons only vibrate, the bar scale would cancel the tap
  onButtonPressIn: () => void;
  onClose: () => void;
}) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();

  return (
    <>
      <Pressable
        accessibilityLabel={t(ctrl.muted ? "live.unmute" : "live.mute")}
        onPress={ctrl.toggleMute}
        onPressIn={onButtonPressIn}
        hitSlop={HIT_SLOP}
        pressRetentionOffset={PRESS_RETENTION}
        style={pressStyle(styles.iconButton, "fadeLight")}
      >
        <AppIcon
          source={ctrl.muted ? micMutedIcon : micIcon}
          style={styles.icon}
          tintColor={Colors.textOnPrimary}
        />
      </Pressable>

      {backend.camera && hasPlatformFeature("android.hardware.camera.any") && (
        <Pressable
          accessibilityLabel={t("live.camera")}
          onPress={ctrl.toggleCamera}
          onPressIn={onButtonPressIn}
          hitSlop={HIT_SLOP}
          pressRetentionOffset={PRESS_RETENTION}
          style={pressStyle(
            [styles.iconButton, ctrl.cameraOn && styles.iconButtonActive],
            "fadeLight",
          )}
        >
          <AppIcon
            source={cameraIcon}
            style={styles.icon}
            tintColor={
              ctrl.cameraOn
                ? incognito
                  ? Colors.incognito
                  : Colors.primary
                : Colors.textOnPrimary
            }
          />
        </Pressable>
      )}

      {/* tap stops the reply */}
      <Pressable
        onPress={ctrl.interrupt}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        style={[styles.center, { marginVertical: isDesktop ? -6 : -10 }]}
      >
        <VoiceGrid
          getVolume={ctrl.getVoice}
          color={ctrl.muted ? Colors.whiteSoft : Colors.textOnPrimary}
          style={styles.grid}
        />
      </Pressable>

      <Pressable
        accessibilityLabel={t("live.hangUp")}
        onPress={onClose}
        onPressIn={onButtonPressIn}
        hitSlop={HIT_SLOP}
        pressRetentionOffset={PRESS_RETENTION}
        style={pressStyle(styles.iconButton, "fadeLight")}
      >
        <AppIcon
          source={hangUpIcon}
          style={styles.icon}
          tintColor={Colors.textOnPrimary}
        />
      </Pressable>
    </>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    extras: {
      width: "100%",
      paddingHorizontal: Spacing.xl2,
      gap: Spacing.md,
      marginBottom: Spacing.md,
    },
    extrasExpanded: {
      flex: 1,
      justifyContent: "flex-end",
    },
    cameraArea: {
      flex: 1,
      justifyContent: "flex-end",
      alignItems: "flex-end",
    },
    error: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.error,
      textAlign: "center",
    },
    cameraBox: {
      width: 180,
      alignSelf: "flex-end",
      gap: Spacing.md,
    },
    camera: {
      width: "100%",
      aspectRatio: 3 / 4,
      borderRadius: Radius.window,
      borderWidth: 2,
      borderColor: Colors.border,
      overflow: "hidden",
    },
    iconButton: {
      width: 28,
      height: 28,
      borderRadius: Radius.xl,
      alignItems: "center",
      justifyContent: "center",
    },
    iconButtonActive: {
      backgroundColor: Colors.textOnPrimary,
    },
    icon: {
      width: 18,
      height: 18,
    },
    center: {
      flex: 1,
      alignSelf: "stretch",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: Spacing.md,
      overflow: "hidden",
    },
    grid: {
      flex: 1,
      alignSelf: "stretch",
      alignItems: "center",
      justifyContent: "flex-end",
    },
  });
