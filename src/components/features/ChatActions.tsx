import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { Spacing } from "../../../constants/theme";
import { useAnimatedValue } from "../../hooks/useAnimatedValue";
import { useShadowShift } from "../../hooks/useShadowShift";
import { TTS } from "../../services/speech/TTSService";
import { BarButton, Pill } from "./TopBar";
import arrowIcon from "../../../assets/icons/arrow.svg";
import playIcon from "../../../assets/icons/play.svg";
import pauseIcon from "../../../assets/icons/pause.svg";

type ChatActionsProps = {
  showScrollDown: boolean;
  onScrollDown: () => void;
};

type Shown = { scrollDown: boolean; speaking: boolean; paused: boolean };

const readSpeech = () => ({ speaking: TTS.isSpeaking(), paused: TTS.isPaused() });

//shortcuts floating over the chat, above the chat bar
export default function ChatActions({ showScrollDown, onScrollDown }: ChatActionsProps) {
  const shadowShift = useShadowShift();
  const progress = useAnimatedValue(0);
  const [speech, setSpeech] = useState(readSpeech);

  useEffect(() => TTS.subscribe(() => setSpeech(readSpeech())), []);

  const live: Shown = { scrollDown: showScrollDown, ...speech };
  const visible = live.scrollDown || live.speaking;

  //last buttons stay while the pill leaves
  const [shown, setShown] = useState<Shown>(live);
  const [mounted, setMounted] = useState(visible);
  if (visible && (shown.scrollDown !== live.scrollDown || shown.speaking !== live.speaking || shown.paused !== live.paused)) {
    setShown(live);
  }
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    const animation = visible
      ? Animated.spring(progress, { toValue: 1, damping: 16, stiffness: 260, mass: 0.8, useNativeDriver: true })
      : Animated.timing(progress, { toValue: 0, duration: 140, easing: Easing.in(Easing.cubic), useNativeDriver: true });
    animation.start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
    return () => animation.stop();
  }, [visible, progress]);

  if (!mounted) return null;

  const toggleSpeech = () => (TTS.isPaused() ? TTS.resume() : TTS.pause());

  return (
    <View style={styles.anchor} pointerEvents="box-none">
      <Animated.View
        pointerEvents={visible ? "box-none" : "none"}
        style={[
          styles.float,
          {
            opacity: progress,
            transform: [
              { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [Spacing.md, 0] }) },
              { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) },
            ],
          },
        ]}
      >
        <Pill shift={shadowShift}>
          {shown.scrollDown && (
            <BarButton icon={arrowIcon} iconStyle={styles.down} onPress={onScrollDown} />
          )}
          {shown.speaking && (
            <BarButton icon={shown.paused ? playIcon : pauseIcon} onPress={toggleSpeech} />
          )}
        </Pill>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  //same column as the chat bar, takes no room
  anchor: {
    width: "100%",
    maxWidth: 800,
    alignSelf: "center",
    height: 0,
  },
  //centered so it clears the reply toolbar
  float: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: Spacing.lg2,
    alignItems: "center",
    transformOrigin: "center bottom",
  },
  //arrow points right by default
  down: {
    transform: [{ rotate: "90deg" }],
  },
});
