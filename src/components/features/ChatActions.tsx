import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Spacing } from "../../../constants/theme";
import { TTS } from "../../services/speech/TTSService";
import { BarButton, FloatingPill } from "./TopBar";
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
  const [speech, setSpeech] = useState(readSpeech);

  useEffect(() => TTS.subscribe(() => setSpeech(readSpeech())), []);

  const live: Shown = { scrollDown: showScrollDown, ...speech };
  const visible = live.scrollDown || live.speaking;

  //last buttons stay while the pill leaves
  const [shown, setShown] = useState<Shown>(live);
  if (visible && (shown.scrollDown !== live.scrollDown || shown.speaking !== live.speaking || shown.paused !== live.paused)) {
    setShown(live);
  }

  const toggleSpeech = () => (TTS.isPaused() ? TTS.resume() : TTS.pause());

  return (
    <View style={styles.anchor} pointerEvents="box-none">
      <FloatingPill visible={visible} bottom={Spacing.lg2}>
        {shown.scrollDown && (
          <BarButton icon={arrowIcon} iconStyle={styles.down} onPress={onScrollDown} />
        )}
        {shown.speaking && (
          <BarButton icon={shown.paused ? playIcon : pauseIcon} onPress={toggleSpeech} />
        )}
      </FloatingPill>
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
  //arrow points right by default
  down: {
    transform: [{ rotate: "90deg" }],
  },
});
