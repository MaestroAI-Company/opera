import { View } from "react-native";
import Animated, { css } from "react-native-reanimated";
import { Radius, ThemeColors } from "../../../constants/theme";
import { useThemedStyles } from "../../hooks/useTheme";
import AssistantOverlayDesktopAnimation from "./AssistantOverlayDesktopAnimation";
import HelpAnimationFrame, {
  cursorAt,
  cursorBase,
  cursorDown,
  fade,
  loopFor,
} from "./HelpAnimationFrame";

const loop = loopFor(12);

//phone timeline
const HOLD_START = 7;
const HOLD_END = 13;
const LASSO_START = 25;
const SEND_TAP = 50;

//summon the overlay, circle or pick something, ask
export default function AssistantOverlayAnimation({
  desktop = false,
}: {
  desktop?: boolean;
}) {
  return desktop ? <AssistantOverlayDesktopAnimation /> : <PhoneAnimation />;
}

//android: hold power, circle the content, send
function PhoneAnimation() {
  const styles = useThemedStyles(makeStyles);
  return (
    <HelpAnimationFrame background={styles.background.backgroundColor}>
      <Animated.View style={[styles.layer, styles.scene]}>
        <View style={styles.phone}>
          {/* any app underneath */}
          <View
            style={[styles.bar, { left: 12, top: 24, width: 60, height: 6 }]}
          />
          <View
            style={[styles.block, { left: 12, top: 38, width: 98, height: 56 }]}
          />
          {[98, 86, 92, 60, 94, 70].map((width, i) => (
            <View
              key={i}
              style={[styles.line, { left: 12, top: 104 + i * 9, width }]}
            />
          ))}
          <View style={styles.homeBar} />

          <Animated.View style={[styles.phoneDim, styles.overlayOn]} />
          <Animated.View style={[styles.phoneHalo, styles.haloOn]} />

          {/* lasso drawn quarter by quarter */}
          <Animated.View
            style={[
              styles.lasso,
              { borderTopColor: styles.accent.color },
              styles.lasso0,
            ]}
          />
          <Animated.View
            style={[
              styles.lasso,
              { borderRightColor: styles.accent.color },
              styles.lasso1,
            ]}
          />
          <Animated.View
            style={[
              styles.lasso,
              { borderBottomColor: styles.accent.color },
              styles.lasso2,
            ]}
          />
          <Animated.View
            style={[
              styles.lasso,
              { borderLeftColor: styles.accent.color },
              styles.lasso3,
            ]}
          />

          <Animated.View style={[styles.modelLabel, styles.overlayOn]}>
            <View style={styles.modelText} />
            <View style={styles.modelChevron} />
          </Animated.View>

          <Animated.View
            style={[styles.roundButton, { left: 8 }, styles.replyIn]}
          >
            <View style={styles.closeGlyph} />
          </Animated.View>
          <Animated.View
            style={[styles.roundButton, { right: 8 }, styles.replyIn]}
          >
            <View style={styles.chatGlyph} />
          </Animated.View>
          <Animated.View
            style={[
              styles.reply,
              { left: 12, top: 40, width: 92 },
              styles.reply0,
            ]}
          />
          <Animated.View
            style={[
              styles.reply,
              { left: 12, top: 50, width: 100 },
              styles.reply1,
            ]}
          />
          <Animated.View
            style={[
              styles.reply,
              { left: 12, top: 60, width: 70 },
              styles.reply2,
            ]}
          />

          <Animated.View style={[styles.phoneBar, styles.phoneBarIn]}>
            <View style={styles.plus}>
              <View style={styles.plusH} />
              <View style={styles.plusV} />
            </View>
            <Animated.View style={[styles.chip, styles.chipIn]} />
            <View style={styles.askText} />
            <Animated.View style={[styles.send, styles.sendPress]} />
          </Animated.View>
        </View>
        <Animated.View style={[styles.powerButton, styles.powerHold]} />
      </Animated.View>
      <Animated.View style={[styles.cursor, styles.phoneCursor]} />
    </HelpAnimationFrame>
  );
}

const lassoQuarter = (at: number) => ({
  ...loop,
  animationName: fade({
    "0%": 0,
    [`${at}%`]: 0,
    [`${at + 2}%`]: 1,
    [`${SEND_TAP + 1}%`]: 1,
    [`${SEND_TAP + 3}%`]: 0,
    "100%": 0,
  }),
});

const replyLine = (at: number) => ({
  ...loop,
  animationName: fade({ "0%": 0, [`${at}%`]: 0, [`${at + 2}%`]: 1, "100%": 1 }),
});

const makeStyles = (Colors: ThemeColors) =>
  css.create({
    background: { backgroundColor: Colors.surfaceSubtle },
    accent: { color: Colors.primary },
    layer: {
      position: "absolute",
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
    },
    scene: {
      ...loop,
      animationName: fade({ "0%": 0, "2%": 1, "93%": 1, "97%": 0, "100%": 0 }),
    },
    bar: {
      position: "absolute",
      borderRadius: 3,
      backgroundColor: Colors.textMuted,
    },
    block: {
      position: "absolute",
      borderRadius: Radius.xl,
      backgroundColor: Colors.surfacePressed,
    },
    line: {
      position: "absolute",
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.surfacePressed,
    },
    phone: {
      position: "absolute",
      left: 104,
      top: 6,
      width: 128,
      height: 212,
      borderWidth: 3,
      borderColor: Colors.textMuted,
      borderRadius: 22,
      overflow: "hidden",
      backgroundColor: Colors.surface,
    },
    homeBar: {
      position: "absolute",
      left: 41,
      top: 196,
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.textMuted,
    },
    powerButton: {
      position: "absolute",
      left: 232,
      top: 48,
      width: 4,
      height: 26,
      borderRadius: 2,
      backgroundColor: Colors.textMuted,
    },
    //pushed in while held
    powerHold: {
      ...loop,
      animationName: {
        "0%": { transform: [{ translateX: 0 }] },
        [`${HOLD_START}%`]: { transform: [{ translateX: 0 }] },
        [`${HOLD_START + 1}%`]: { transform: [{ translateX: -2 }] },
        [`${HOLD_END}%`]: { transform: [{ translateX: -2 }] },
        [`${HOLD_END + 1}%`]: { transform: [{ translateX: 0 }] },
        "100%": { transform: [{ translateX: 0 }] },
      },
    },
    phoneDim: {
      position: "absolute",
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      backgroundColor: Colors.scrimModal,
    },
    overlayOn: {
      ...loop,
      animationName: fade({
        "0%": 0,
        [`${HOLD_END}%`]: 0,
        [`${HOLD_END + 3}%`]: 1,
        "100%": 1,
      }),
    },
    phoneHalo: {
      position: "absolute",
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      borderWidth: 3,
      borderColor: Colors.primary,
      borderRadius: 19,
    },
    //halo flares on arrival then settles
    haloOn: {
      ...loop,
      animationName: fade({
        "0%": 0,
        [`${HOLD_END}%`]: 0,
        [`${HOLD_END + 2}%`]: 1,
        [`${HOLD_END + 6}%`]: 0.5,
        "100%": 0.5,
      }),
    },
    lasso: {
      position: "absolute",
      left: 2,
      top: 28,
      width: 118,
      height: 76,
      borderRadius: 38,
      borderWidth: 2,
      borderColor: "transparent",
    },
    lasso0: lassoQuarter(LASSO_START),
    lasso1: lassoQuarter(LASSO_START + 4),
    lasso2: lassoQuarter(LASSO_START + 8),
    lasso3: lassoQuarter(LASSO_START + 12),
    modelLabel: {
      position: "absolute",
      left: 0,
      right: 0,
      top: 12,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
    },
    modelText: {
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.whiteSoft,
    },
    modelChevron: {
      width: 4,
      height: 4,
      borderRightWidth: 1.5,
      borderTopWidth: 1.5,
      borderColor: Colors.whiteSoft,
      transform: [{ rotate: "45deg" }],
    },
    roundButton: {
      position: "absolute",
      top: 8,
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: Colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    closeGlyph: {
      width: 6,
      height: 6,
      borderRadius: 1,
      borderWidth: 1.5,
      borderColor: Colors.textPrimary,
      transform: [{ rotate: "45deg" }],
    },
    chatGlyph: {
      width: 8,
      height: 6,
      borderRadius: 2,
      borderWidth: 1.5,
      borderColor: Colors.textPrimary,
    },
    replyIn: {
      ...loop,
      animationName: fade({
        "0%": 0,
        [`${SEND_TAP + 3}%`]: 0,
        [`${SEND_TAP + 5}%`]: 1,
        "100%": 1,
      }),
    },
    reply: {
      position: "absolute",
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.responseText,
    },
    reply0: replyLine(SEND_TAP + 6),
    reply1: replyLine(SEND_TAP + 9),
    reply2: replyLine(SEND_TAP + 12),
    phoneBar: {
      position: "absolute",
      left: 6,
      top: 174,
      width: 110,
      height: 22,
      borderRadius: Radius.lg,
      backgroundColor: Colors.primary,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 8,
    },
    phoneBarIn: {
      ...loop,
      animationName: {
        "0%": { opacity: 0, transform: [{ translateY: 30 }] },
        [`${HOLD_END}%`]: { opacity: 0, transform: [{ translateY: 30 }] },
        [`${HOLD_END + 3}%`]: { opacity: 1, transform: [{ translateY: 0 }] },
        "100%": { opacity: 1, transform: [{ translateY: 0 }] },
      },
    },
    plus: {
      width: 8,
      height: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    plusH: {
      position: "absolute",
      width: 8,
      height: 1.5,
      backgroundColor: Colors.textOnPrimary,
    },
    plusV: {
      position: "absolute",
      width: 1.5,
      height: 8,
      backgroundColor: Colors.textOnPrimary,
    },
    chip: {
      width: 12,
      height: 12,
      borderRadius: Radius.sm,
      borderWidth: 1.5,
      borderColor: Colors.textOnPrimary,
      backgroundColor: Colors.surfacePressed,
    },
    //the circled content lands in the bar
    chipIn: {
      ...loop,
      animationName: {
        "0%": { opacity: 0, width: 0, marginRight: -6 },
        [`${LASSO_START + 16}%`]: { opacity: 0, width: 0, marginRight: -6 },
        [`${LASSO_START + 18}%`]: { opacity: 1, width: 12, marginRight: 0 },
        [`${SEND_TAP}%`]: { opacity: 1, width: 12, marginRight: 0 },
        [`${SEND_TAP + 1}%`]: { opacity: 0, width: 0, marginRight: -6 },
        "100%": { opacity: 0, width: 0, marginRight: -6 },
      },
    },
    askText: {
      width: 30,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.whiteDim,
    },
    send: {
      position: "absolute",
      right: 10,
      width: 6,
      height: 6,
      borderRightWidth: 1.5,
      borderTopWidth: 1.5,
      borderColor: Colors.textOnPrimary,
      transform: [{ rotate: "45deg" }],
    },
    sendPress: {
      ...loop,
      animationName: {
        "0%": { transform: [{ rotate: "45deg" }, { scale: 1 }] },
        [`${SEND_TAP - 1}%`]: {
          transform: [{ rotate: "45deg" }, { scale: 1 }],
        },
        [`${SEND_TAP}%`]: { transform: [{ rotate: "45deg" }, { scale: 0.7 }] },
        [`${SEND_TAP + 1}%`]: {
          transform: [{ rotate: "45deg" }, { scale: 1 }],
        },
        "100%": { transform: [{ rotate: "45deg" }, { scale: 1 }] },
      },
    },
    cursor: cursorBase(Colors),
    phoneCursor: {
      ...loop,
      animationName: {
        "0%": cursorAt(250, 150, 1, 0),
        "3%": cursorAt(250, 150),
        //hold the power button
        [`${HOLD_START - 1}%`]: cursorAt(240, 61),
        [`${HOLD_START}%`]: cursorDown(240, 61),
        [`${HOLD_END}%`]: cursorDown(240, 61),
        [`${HOLD_END + 1}%`]: cursorAt(240, 61),
        //lasso around the picture
        [`${LASSO_START - 3}%`]: cursorAt(240, 61),
        [`${LASSO_START - 1}%`]: cursorAt(168, 36),
        [`${LASSO_START}%`]: cursorDown(168, 36),
        [`${LASSO_START + 2}%`]: cursorDown(212, 47),
        [`${LASSO_START + 4}%`]: cursorDown(230, 75),
        [`${LASSO_START + 6}%`]: cursorDown(212, 103),
        [`${LASSO_START + 8}%`]: cursorDown(168, 114),
        [`${LASSO_START + 10}%`]: cursorDown(124, 103),
        [`${LASSO_START + 12}%`]: cursorDown(106, 75),
        [`${LASSO_START + 14}%`]: cursorDown(124, 47),
        [`${LASSO_START + 16}%`]: cursorDown(168, 36),
        [`${LASSO_START + 17}%`]: cursorAt(168, 36),
        //send
        [`${SEND_TAP - 4}%`]: cursorAt(168, 36),
        [`${SEND_TAP - 1}%`]: cursorAt(210, 195),
        [`${SEND_TAP}%`]: cursorDown(210, 195),
        [`${SEND_TAP + 1}%`]: cursorAt(210, 195),
        [`${SEND_TAP + 5}%`]: cursorAt(210, 195),
        [`${SEND_TAP + 8}%`]: cursorAt(210, 195, 1, 0),
        "100%": cursorAt(210, 195, 1, 0),
      },
    },
  });
