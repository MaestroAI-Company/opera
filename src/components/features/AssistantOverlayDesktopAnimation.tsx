import { LinearGradient } from "expo-linear-gradient";
import { View } from "react-native";
import Animated, { css } from "react-native-reanimated";
import { Radius, ThemeColors } from "../../../constants/theme";
import { useThemedStyles } from "../../hooks/useTheme";
import HelpAnimationFrame, {
  CANVAS_H,
  CANVAS_W,
  cursorAt,
  cursorBase,
  cursorDown,
  fade,
  loopFor,
  swap,
} from "./HelpAnimationFrame";

const loop = loopFor(12);

const KEYS_TAP = 8;
const CTRL_START = 22;
const PICK_TAP = 36;
const CTRL_END = 40;
const SEND_TAP = 50;

type Box = { x: number; y: number; w: number; h: number };
//detected elements of the app window
const PICTURE: Box = { x: 32, y: 36, w: 112, h: 72 };
const SIDE_TEXT: Box = { x: 148, y: 40, w: 162, h: 46 };
const PARAGRAPH: Box = { x: 32, y: 110, w: 268, h: 32 };

const SHELL_BOTTOM = 202;
const SHELL_SHORT = 38;
const SHELL_TALL = 104;

//frame stops: paragraph first, then glides to the picture
const FRAME_STOPS: [string, Box][] = [
  ["0%", PARAGRAPH],
  ["31%", PARAGRAPH],
  ["33%", PICTURE],
  ["100%", PICTURE],
];

//dim around the frame, one band per side
const band = (side: "top" | "bottom" | "left" | "right") =>
  Object.fromEntries(
    FRAME_STOPS.map(([at, b]) => {
      if (side === "top")
        return [at, { left: 0, top: 0, width: CANVAS_W, height: b.y }];
      if (side === "bottom")
        return [
          at,
          {
            left: 0,
            top: b.y + b.h,
            width: CANVAS_W,
            height: CANVAS_H - b.y - b.h,
          },
        ];
      if (side === "left")
        return [at, { left: 0, top: b.y, width: b.x, height: b.h }];
      return [
        at,
        { left: b.x + b.w, top: b.y, width: CANVAS_W - b.x - b.w, height: b.h },
      ];
    }),
  );

const replyLine = (at: number) => ({
  ...loop,
  animationName: fade({ "0%": 0, [`${at}%`]: 0, [`${at + 2}%`]: 1, "100%": 1 }),
});

//real flow: shortcut, hold ctrl to pick, send
export default function AssistantOverlayDesktopAnimation() {
  const styles = useThemedStyles(makeStyles);
  const halo = [styles.haloColor.color, styles.haloClear.color] as const;

  return (
    <HelpAnimationFrame background={styles.background.backgroundColor}>
      <Animated.View style={[styles.layer, styles.scene]}>
        <View style={styles.menuBar} />

        {/* any app on screen */}
        <View style={styles.window}>
          <View style={styles.windowDots}>
            <View style={styles.windowDot} />
            <View style={styles.windowDot} />
            <View style={styles.windowDot} />
          </View>
          <View style={styles.picture} />
          {[140, 120, 150, 90].map((width, i) => (
            <View
              key={i}
              style={[styles.line, { left: 130, top: 26 + i * 10, width }]}
            />
          ))}
          {[260, 220, 240].map((width, i) => (
            <View
              key={i}
              style={[styles.line, { left: 14, top: 96 + i * 10, width }]}
            />
          ))}
        </View>

        <View style={styles.dock}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={styles.dockIcon} />
          ))}
        </View>

        {/* ctrl selection: spotlight, detected boxes, frame */}
        <Animated.View style={[styles.layer, styles.selectOn]}>
          <Animated.View style={[styles.dim, styles.dimTop]} />
          <Animated.View style={[styles.dim, styles.dimBottom]} />
          <Animated.View style={[styles.dim, styles.dimLeft]} />
          <Animated.View style={[styles.dim, styles.dimRight]} />
          {[PICTURE, SIDE_TEXT, PARAGRAPH].map((b, i) => (
            <View
              key={i}
              style={[
                styles.detected,
                { left: b.x, top: b.y, width: b.w, height: b.h },
              ]}
            />
          ))}
          <Animated.View style={[styles.frame, styles.frameGlide]} />
        </Animated.View>

        {/* soft glow on the screen edges */}
        <Animated.View style={[styles.layer, styles.haloOn]}>
          <LinearGradient colors={halo} style={styles.haloTop} />
          <LinearGradient
            colors={[halo[1], halo[0]]}
            style={styles.haloBottom}
          />
          <LinearGradient
            colors={halo}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.haloLeft}
          />
          <LinearGradient
            colors={[halo[1], halo[0]]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.haloRight}
          />
        </Animated.View>

        {/* overlay shell above the dock, grows with the reply */}
        <Animated.View style={[styles.shell, styles.shellGrow]}>
          <Animated.View
            style={[styles.squareButton, { left: 6 }, styles.replyIn]}
          >
            <View style={styles.closeGlyph} />
          </Animated.View>
          <Animated.View
            style={[styles.squareButton, { right: 6 }, styles.replyIn]}
          >
            <View style={styles.chatGlyph} />
          </Animated.View>
          <Animated.View
            style={[styles.reply, { top: 32, width: 170 }, styles.reply0]}
          />
          <Animated.View
            style={[styles.reply, { top: 42, width: 190 }, styles.reply1]}
          />
          <Animated.View
            style={[styles.reply, { top: 52, width: 120 }, styles.reply2]}
          />

          <View style={styles.bar}>
            <View style={styles.modelText} />
            <View style={styles.modelChevron} />
            <Animated.View style={[styles.chip, styles.chipIn]} />
            <Animated.View style={[styles.send, styles.sendPress]} />
          </View>
        </Animated.View>

        {/* ctrl shift space, then ctrl alone */}
        <Animated.View style={[styles.keys, styles.shortcutIn]}>
          <Animated.View style={[styles.key, { width: 30 }, styles.keyPress]} />
          <Animated.View style={[styles.key, { width: 38 }, styles.keyPress]} />
          <Animated.View style={[styles.key, { width: 70 }, styles.keyPress]} />
        </Animated.View>
        <Animated.View style={[styles.keys, styles.ctrlIn]}>
          <View style={[styles.key, styles.keyDown, { width: 30 }]} />
        </Animated.View>
      </Animated.View>

      <Animated.View style={styles.cursor} />
    </HelpAnimationFrame>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  css.create({
    background: { backgroundColor: Colors.surfaceSubtle },
    haloColor: { color: Colors.overlayHalo },
    haloClear: { color: Colors.overlayHaloClear },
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
    menuBar: {
      position: "absolute",
      left: 0,
      top: 0,
      width: CANVAS_W,
      height: 8,
      backgroundColor: Colors.surface,
    },
    window: {
      position: "absolute",
      left: 20,
      top: 16,
      width: 296,
      height: 136,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xl,
      backgroundColor: Colors.surface,
    },
    windowDots: {
      position: "absolute",
      left: 8,
      top: 7,
      flexDirection: "row",
      gap: 4,
    },
    windowDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.surfacePressed,
    },
    picture: {
      position: "absolute",
      left: 14,
      top: 22,
      width: 104,
      height: 64,
      borderRadius: Radius.xl,
      backgroundColor: Colors.surfacePressed,
    },
    line: {
      position: "absolute",
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.surfacePressed,
    },
    dock: {
      position: "absolute",
      left: 118,
      top: 208,
      width: 100,
      height: 14,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.lg,
      backgroundColor: Colors.surface,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-evenly",
    },
    dockIcon: {
      width: 7,
      height: 7,
      borderRadius: Radius.xs,
      backgroundColor: Colors.surfacePressed,
    },
    selectOn: {
      ...loop,
      animationName: fade({
        "0%": 0,
        "26%": 0,
        "28%": 1,
        [`${CTRL_END}%`]: 1,
        [`${CTRL_END + 2}%`]: 0,
        "100%": 0,
      }),
    },
    dim: {
      position: "absolute",
      backgroundColor: Colors.selectionDim,
    },
    dimTop: { ...loop, animationName: band("top") },
    dimBottom: { ...loop, animationName: band("bottom") },
    dimLeft: { ...loop, animationName: band("left") },
    dimRight: { ...loop, animationName: band("right") },
    detected: {
      position: "absolute",
      borderWidth: 1,
      borderColor: Colors.primary,
    },
    frame: {
      position: "absolute",
      borderWidth: 2,
      borderColor: Colors.primary,
      borderRadius: Radius.xxl,
    },
    //glides between elements like the real frame
    frameGlide: {
      ...loop,
      animationName: Object.fromEntries(
        FRAME_STOPS.map(([at, b]) => [
          at,
          { left: b.x, top: b.y, width: b.w, height: b.h },
        ]),
      ),
    },
    haloOn: {
      ...loop,
      animationName: fade({
        "0%": 0,
        [`${KEYS_TAP + 2}%`]: 0,
        [`${KEYS_TAP + 5}%`]: 1,
        "100%": 1,
      }),
    },
    haloTop: { position: "absolute", top: 0, left: 0, right: 0, height: 24 },
    haloBottom: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      height: 24,
    },
    haloLeft: { position: "absolute", top: 0, bottom: 0, left: 0, width: 24 },
    haloRight: { position: "absolute", top: 0, bottom: 0, right: 0, width: 24 },
    shell: {
      position: "absolute",
      left: 58,
      width: 220,
      borderRadius: Radius.lg2,
      backgroundColor: Colors.overlayShell,
    },
    shellGrow: {
      ...loop,
      animationName: {
        "0%": {
          opacity: 0,
          top: SHELL_BOTTOM - SHELL_SHORT + 12,
          height: SHELL_SHORT,
        },
        [`${KEYS_TAP + 2}%`]: {
          opacity: 0,
          top: SHELL_BOTTOM - SHELL_SHORT + 12,
          height: SHELL_SHORT,
        },
        [`${KEYS_TAP + 5}%`]: {
          opacity: 1,
          top: SHELL_BOTTOM - SHELL_SHORT,
          height: SHELL_SHORT,
        },
        [`${SEND_TAP + 2}%`]: {
          opacity: 1,
          top: SHELL_BOTTOM - SHELL_SHORT,
          height: SHELL_SHORT,
        },
        [`${SEND_TAP + 5}%`]: {
          opacity: 1,
          top: SHELL_BOTTOM - SHELL_TALL,
          height: SHELL_TALL,
        },
        "100%": {
          opacity: 1,
          top: SHELL_BOTTOM - SHELL_TALL,
          height: SHELL_TALL,
        },
      },
    },
    bar: {
      position: "absolute",
      left: 4,
      right: 4,
      bottom: 4,
      height: 30,
      borderRadius: Radius.xl,
      backgroundColor: Colors.primary,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 10,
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
      marginTop: -2,
      borderRightWidth: 1.5,
      borderBottomWidth: 1.5,
      borderColor: Colors.whiteSoft,
      transform: [{ rotate: "45deg" }],
    },
    chip: {
      height: 14,
      borderRadius: Radius.sm,
      borderWidth: 1.5,
      borderColor: Colors.textOnPrimary,
      backgroundColor: Colors.surfacePressed,
    },
    //the picked element lands in the bar
    chipIn: {
      ...loop,
      animationName: {
        "0%": { opacity: 0, width: 0 },
        [`${CTRL_END + 1}%`]: { opacity: 0, width: 0 },
        [`${CTRL_END + 3}%`]: { opacity: 1, width: 18 },
        [`${SEND_TAP}%`]: { opacity: 1, width: 18 },
        [`${SEND_TAP + 1}%`]: { opacity: 0, width: 0 },
        "100%": { opacity: 0, width: 0 },
      },
    },
    send: {
      position: "absolute",
      right: 12,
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
    squareButton: {
      position: "absolute",
      top: 6,
      width: 18,
      height: 18,
      borderRadius: Radius.lg,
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
        [`${SEND_TAP + 4}%`]: 0,
        [`${SEND_TAP + 6}%`]: 1,
        "100%": 1,
      }),
    },
    reply: {
      position: "absolute",
      left: 12,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.textSecondary,
    },
    reply0: replyLine(SEND_TAP + 7),
    reply1: replyLine(SEND_TAP + 10),
    reply2: replyLine(SEND_TAP + 13),
    keys: {
      position: "absolute",
      left: 0,
      right: 0,
      top: 70,
      flexDirection: "row",
      justifyContent: "center",
      gap: 6,
    },
    shortcutIn: {
      ...loop,
      animationName: fade({
        "0%": 0,
        "3%": 0,
        "5%": 1,
        [`${KEYS_TAP + 4}%`]: 1,
        [`${KEYS_TAP + 6}%`]: 0,
        "100%": 0,
      }),
    },
    ctrlIn: {
      ...loop,
      animationName: fade({
        "0%": 0,
        [`${CTRL_START}%`]: 0,
        [`${CTRL_START + 2}%`]: 1,
        [`${CTRL_END}%`]: 1,
        [`${CTRL_END + 2}%`]: 0,
        "100%": 0,
      }),
    },
    key: {
      height: 26,
      borderWidth: 2,
      borderBottomWidth: 5,
      borderColor: Colors.textMuted,
      borderRadius: Radius.lg,
      backgroundColor: Colors.surface,
    },
    keyDown: {
      borderBottomWidth: 2,
      transform: [{ translateY: 3 }],
    },
    keyPress: {
      ...loop,
      animationName: [
        swap("borderBottomWidth", 5, 2, KEYS_TAP - 1),
        {
          "0%": { transform: [{ translateY: 0 }] },
          [`${KEYS_TAP - 1}%`]: { transform: [{ translateY: 0 }] },
          [`${KEYS_TAP}%`]: { transform: [{ translateY: 3 }] },
          "100%": { transform: [{ translateY: 3 }] },
        },
      ],
    },
    cursor: {
      ...cursorBase(Colors),
      ...loop,
      animationName: {
        "0%": cursorAt(260, 120, 1, 0),
        "20%": cursorAt(260, 120, 1, 0),
        "23%": cursorAt(260, 120),
        //over the paragraph while ctrl is held
        "28%": cursorAt(190, 126),
        "30%": cursorAt(190, 126),
        //onto the picture
        "33%": cursorAt(88, 74),
        [`${PICK_TAP - 1}%`]: cursorAt(88, 74),
        [`${PICK_TAP}%`]: cursorDown(88, 74),
        [`${PICK_TAP + 1}%`]: cursorAt(88, 74),
        //send
        [`${SEND_TAP - 5}%`]: cursorAt(88, 74),
        [`${SEND_TAP - 1}%`]: cursorAt(259, 183),
        [`${SEND_TAP}%`]: cursorDown(259, 183),
        [`${SEND_TAP + 1}%`]: cursorAt(259, 183),
        [`${SEND_TAP + 4}%`]: cursorAt(259, 183),
        [`${SEND_TAP + 7}%`]: cursorAt(259, 183, 1, 0),
        "100%": cursorAt(259, 183, 1, 0),
      },
    },
  });
