import { View } from "react-native";
import Animated, { css, steps } from "react-native-reanimated";
import { Radius, ThemeColors } from "../../../constants/theme";
import { useThemedStyles } from "../../hooks/useTheme";
import HelpAnimationFrame, {
  ChatTopBar,
  cursorAt,
  cursorBase,
  cursorDown,
  fade,
  loopFor,
  press,
  swap,
} from "./HelpAnimationFrame";

const loop = loopFor(12);

const TOGGLE_TAP = 10;
const FIELD_TAP = 30;
const SEND_TAP = 40;

//real flow: turn a tool on, ask, maestro runs it
export default function ToolsAnimation() {
  const styles = useThemedStyles(makeStyles);

  return (
    <HelpAnimationFrame background={styles.background.backgroundColor}>
      {/* tools page */}
      <Animated.View style={[styles.layer, styles.pageScene]}>
        <View style={styles.back} />
        <View style={styles.title} />
        <View style={styles.info} />

        <View style={[styles.card, { top: 40, height: 40 }]}>
          <View style={[styles.label, { width: 90 }]} />
          <View style={[styles.line, { width: 210, top: 22 }]} />
          <View style={styles.navChevron} />
        </View>

        <View style={[styles.card, { top: 88, height: 40 }]}>
          <View style={[styles.label, { width: 100 }]} />
          <View style={[styles.line, { width: 190, top: 22 }]} />
          <Animated.View style={[styles.toggle, { top: 10 }, styles.trackOn]}>
            <Animated.View style={[styles.knob, styles.knobOn]} />
          </Animated.View>
        </View>

        <View style={[styles.card, { top: 136, height: 80 }]}>
          <View style={[styles.label, { width: 60 }]} />
          <View style={[styles.line, { width: 200, top: 22 }]} />
          <View style={[styles.toggle, styles.toggleOn, { top: 10 }]}>
            <View style={[styles.knob, styles.knobRight]} />
          </View>
          <View style={[styles.label, { width: 110, top: 46 }]} />
          <View style={[styles.line, { width: 170, top: 58 }]} />
          <View style={[styles.toggle, styles.toggleOn, { top: 46 }]}>
            <View style={[styles.knob, styles.knobRight]} />
          </View>
        </View>
      </Animated.View>

      {/* chat */}
      <Animated.View style={[styles.layer, styles.chatScene]}>
        <ChatTopBar />
        <View style={styles.modelLabel} />

        <Animated.View style={[styles.userBubble, styles.bubbleIn]}>
          <View style={[styles.bubbleText, { width: 92 }]} />
          <View style={[styles.bubbleText, { width: 60 }]} />
        </Animated.View>

        <Animated.View style={[styles.toolPill, styles.toolPillIn]}>
          <View style={styles.toolArrow} />
          <Animated.View style={[styles.toolText, styles.toolFlash]} />
        </Animated.View>

        <Animated.View
          style={[styles.answer, { top: 132, width: 250 }, styles.answer0]}
        />
        <Animated.View
          style={[styles.answer, { top: 144, width: 220 }, styles.answer1]}
        />
        <Animated.View
          style={[styles.answer, { top: 156, width: 140 }, styles.answer2]}
        />

        <Animated.View style={[styles.composer, styles.composerPress]}>
          <Animated.View style={[styles.placeholder, styles.placeholderOut]} />
          <Animated.View style={[styles.typed, styles.typing]} />
          <View style={styles.send} />
        </Animated.View>
      </Animated.View>

      <Animated.View style={styles.cursor} />
    </HelpAnimationFrame>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  css.create({
    background: { backgroundColor: Colors.surfaceSubtle },
    layer: {
      position: "absolute",
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
    },
    pageScene: {
      ...loop,
      animationName: fade({ "0%": 0, "2%": 1, "22%": 1, "25%": 0, "100%": 0 }),
    },
    chatScene: {
      ...loop,
      animationName: fade({
        "0%": 0,
        "24%": 0,
        "27%": 1,
        "94%": 1,
        "98%": 0,
        "100%": 0,
      }),
    },
    back: {
      position: "absolute",
      left: 18,
      top: 14,
      width: 8,
      height: 8,
      borderLeftWidth: 2,
      borderBottomWidth: 2,
      borderColor: Colors.textMuted,
      transform: [{ rotate: "45deg" }],
    },
    title: {
      position: "absolute",
      left: 138,
      top: 12,
      width: 60,
      height: 10,
      borderRadius: Radius.sm,
      backgroundColor: Colors.textMuted,
    },
    info: {
      position: "absolute",
      left: 306,
      top: 11,
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 2,
      borderColor: Colors.textMuted,
    },
    card: {
      position: "absolute",
      left: 12,
      width: 312,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
    },
    label: {
      position: "absolute",
      left: 12,
      top: 10,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.textMuted,
    },
    line: {
      position: "absolute",
      left: 12,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.surfacePressed,
    },
    navChevron: {
      position: "absolute",
      right: 16,
      top: 13,
      width: 8,
      height: 8,
      borderRightWidth: 2,
      borderTopWidth: 2,
      borderColor: Colors.textMuted,
      transform: [{ rotate: "45deg" }],
    },
    toggle: {
      position: "absolute",
      right: 12,
      width: 30,
      height: 16,
      borderRadius: 8,
      justifyContent: "center",
      paddingHorizontal: 2,
    },
    toggleOn: { backgroundColor: Colors.primary },
    knob: {
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: Colors.surface,
    },
    knobRight: { transform: [{ translateX: 14 }] },
    trackOn: {
      ...loop,
      animationName: swap(
        "backgroundColor",
        Colors.surfacePressed,
        Colors.primary,
        TOGGLE_TAP,
      ),
    },
    knobOn: {
      ...loop,
      animationName: {
        "0%": { transform: [{ translateX: 0 }] },
        [`${TOGGLE_TAP}%`]: { transform: [{ translateX: 0 }] },
        [`${TOGGLE_TAP + 1}%`]: { transform: [{ translateX: 14 }] },
        "100%": { transform: [{ translateX: 14 }] },
      },
    },
    modelLabel: {
      position: "absolute",
      left: 146,
      top: 46,
      width: 44,
      height: 5,
      borderRadius: 3,
      backgroundColor: Colors.textSecondary,
    },
    userBubble: {
      position: "absolute",
      right: 12,
      top: 58,
      width: 124,
      height: 34,
      borderRadius: Radius.window,
      borderWidth: 2,
      borderColor: Colors.borderOnPrimary,
      backgroundColor: Colors.primary,
      justifyContent: "center",
      gap: 5,
      paddingHorizontal: 12,
    },
    bubbleIn: {
      ...loop,
      animationName: {
        "0%": { opacity: 0, transform: [{ translateY: 8 }] },
        [`${SEND_TAP + 1}%`]: { opacity: 0, transform: [{ translateY: 8 }] },
        [`${SEND_TAP + 3}%`]: { opacity: 1, transform: [{ translateY: 0 }] },
        "100%": { opacity: 1, transform: [{ translateY: 0 }] },
      },
    },
    bubbleText: {
      height: 5,
      borderRadius: 3,
      backgroundColor: Colors.whiteSoft,
    },
    toolPill: {
      position: "absolute",
      left: 12,
      top: 100,
      width: 150,
      height: 24,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 12,
    },
    toolPillIn: {
      ...loop,
      animationName: fade({ "0%": 0, "46%": 0, "48%": 1, "100%": 1 }),
    },
    toolArrow: {
      width: 6,
      height: 6,
      marginTop: -3,
      borderRightWidth: 2,
      borderBottomWidth: 2,
      borderColor: Colors.textPrimary,
      transform: [{ rotate: "45deg" }],
    },
    toolText: {
      width: 96,
      height: 5,
      borderRadius: 3,
      backgroundColor: Colors.textSecondary,
    },
    //the running tool flashes like the real pill
    toolFlash: {
      ...loop,
      animationName: fade({
        "0%": 1,
        "48%": 1,
        "51%": 0.35,
        "54%": 1,
        "57%": 0.35,
        "60%": 1,
        "100%": 1,
      }),
    },
    answer: {
      position: "absolute",
      left: 14,
      height: 5,
      borderRadius: 3,
      backgroundColor: Colors.textMuted,
    },
    answer0: {
      ...loop,
      animationName: fade({ "0%": 0, "61%": 0, "63%": 1, "100%": 1 }),
    },
    answer1: {
      ...loop,
      animationName: fade({ "0%": 0, "64%": 0, "66%": 1, "100%": 1 }),
    },
    answer2: {
      ...loop,
      animationName: fade({ "0%": 0, "67%": 0, "69%": 1, "100%": 1 }),
    },
    composer: {
      position: "absolute",
      left: 10,
      top: 186,
      width: 316,
      height: 30,
      borderRadius: Radius.xl,
      backgroundColor: Colors.primary,
      justifyContent: "center",
    },
    composerPress: { ...loop, animationName: press(FIELD_TAP) },
    placeholder: {
      position: "absolute",
      left: 14,
      top: 13,
      width: 80,
      height: 5,
      borderRadius: 3,
      backgroundColor: Colors.whiteDim,
    },
    //placeholder comes back once the message is sent
    placeholderOut: {
      ...loop,
      animationName: fade({
        "0%": 1,
        [`${FIELD_TAP}%`]: 1,
        [`${FIELD_TAP + 1}%`]: 0,
        [`${SEND_TAP}%`]: 0,
        [`${SEND_TAP + 1}%`]: 1,
        "100%": 1,
      }),
    },
    typed: {
      position: "absolute",
      left: 14,
      top: 12,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.textOnPrimary,
    },
    typing: {
      ...loop,
      animationName: {
        "0%": { width: 0 },
        //keystrokes land one block at a time
        [`${FIELD_TAP + 1}%`]: {
          width: 0,
          animationTimingFunction: steps(8, "jump-start"),
        },
        [`${SEND_TAP - 2}%`]: { width: 120 },
        [`${SEND_TAP}%`]: { width: 120 },
        [`${SEND_TAP + 1}%`]: { width: 0 },
        "100%": { width: 0 },
      },
    },
    send: {
      position: "absolute",
      right: 16,
      top: 11,
      width: 8,
      height: 8,
      borderRightWidth: 2,
      borderTopWidth: 2,
      borderColor: Colors.textOnPrimary,
      transform: [{ rotate: "45deg" }],
    },
    cursor: {
      ...cursorBase(Colors),
      ...loop,
      animationName: {
        "0%": cursorAt(220, 150, 1, 0),
        "3%": cursorAt(220, 150),
        //math tool toggle
        [`${TOGGLE_TAP - 2}%`]: cursorAt(295, 108),
        [`${TOGGLE_TAP}%`]: cursorDown(295, 108),
        [`${TOGGLE_TAP + 1}%`]: cursorAt(295, 108),
        "18%": cursorAt(295, 108),
        "22%": cursorAt(295, 108, 1, 0),
        "26%": cursorAt(160, 150, 1, 0),
        //composer
        "27%": cursorAt(160, 150),
        [`${FIELD_TAP - 1}%`]: cursorAt(120, 201),
        [`${FIELD_TAP}%`]: cursorDown(120, 201),
        [`${FIELD_TAP + 1}%`]: cursorAt(120, 201),
        //send
        [`${SEND_TAP - 3}%`]: cursorAt(120, 201),
        [`${SEND_TAP - 1}%`]: cursorAt(308, 201),
        [`${SEND_TAP}%`]: cursorDown(308, 201),
        [`${SEND_TAP + 1}%`]: cursorAt(308, 201),
        "45%": cursorAt(308, 201),
        "48%": cursorAt(308, 201, 1, 0),
        "100%": cursorAt(308, 201, 1, 0),
      },
    },
  });
