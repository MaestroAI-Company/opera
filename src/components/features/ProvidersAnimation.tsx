import { View } from "react-native";
import Animated, { css, steps } from "react-native-reanimated";
import { Radius, ThemeColors } from "../../../constants/theme";
import { useThemedStyles } from "../../hooks/useTheme";
import HelpAnimationFrame, {
  ChatTopBar,
  cursorAt,
  cursorBase,
  CANVAS_W,
  fade,
  loopFor,
  press,
  slide,
  swap,
} from "./HelpAnimationFrame";

const loop = loopFor(13);

const PLUS_TAP = 7;
const LINK_TAP = 15;
const ADD_TAP = 23;
const TILE_TAP = 31;
const LABEL_TAP = 63;
const MODEL_TAP = 76;

//real flow: add button, link, add, open tile, pick in chat
export default function ProvidersAnimation() {
  const styles = useThemedStyles(makeStyles);
  const modelTiles = [styles.modelTileA, styles.modelTileB, styles.modelTileC];
  const modelStatus = [styles.status0, styles.status1, styles.status2];
  const pickBars = [54, 60, 46];

  return (
    <HelpAnimationFrame background={styles.background.backgroundColor}>
      {/* providers page */}
      <Animated.View style={[styles.layer, styles.pageScene]}>
        <View style={styles.back} />
        <View style={styles.title} />
        <View style={styles.info} />

        <Animated.View style={[styles.providerTile, styles.providerTileIn]}>
          <View style={styles.cloud} />
          <View style={[styles.text, { width: 90 }]} />
          <View style={styles.connected} />
        </Animated.View>

        <Animated.View style={[styles.layer, styles.cardsShift]}>
          <View style={[styles.card, { top: 40, height: 46 }]}>
            <View style={[styles.label, { width: 110 }]} />
            <View style={[styles.line, { width: 200, top: 22 }]} />
            <View style={[styles.line, { width: 160, top: 30 }]} />
            <View style={styles.toggleOn}>
              <View style={styles.toggleKnob} />
            </View>
          </View>
          <View style={[styles.card, { top: 94, height: 40 }]}>
            <View style={[styles.label, { width: 90 }]} />
            <View style={[styles.line, { width: 170, top: 22 }]} />
          </View>
        </Animated.View>

        <Animated.View style={[styles.fab, styles.fabPress]}>
          <View style={styles.plusH} />
          <View style={styles.plusV} />
        </Animated.View>

        <Animated.View style={[styles.scrim, styles.pageScrim]} />

        {/* add server sheet */}
        <Animated.View style={[styles.sheet, styles.addSheet]}>
          <View style={styles.handle} />
          <View style={[styles.label, { top: 18, left: 16, width: 50 }]} />
          <View style={[styles.input, { top: 28 }]}>
            <View style={styles.placeholder} />
          </View>
          <View style={[styles.label, { top: 60, left: 16, width: 30 }]} />
          <Animated.View style={[styles.input, { top: 70 }, styles.linkFocus]}>
            <Animated.View
              style={[styles.placeholder, styles.placeholderOut]}
            />
            <Animated.View style={[styles.typed, styles.typing]} />
          </Animated.View>
          <Animated.View style={[styles.addButton, styles.addPress]}>
            <View style={styles.smallPlus}>
              <View style={styles.smallPlusH} />
              <View style={styles.smallPlusV} />
            </View>
            <View style={styles.buttonText} />
          </Animated.View>
        </Animated.View>

        {/* server sheet */}
        <Animated.View style={[styles.sheet, styles.serverSheet]}>
          <View style={styles.handle} />
          <View style={styles.serverHeader}>
            <View style={styles.headerName} />
            <View style={styles.headerSub} />
            <View style={styles.headerToggle}>
              <View style={styles.headerKnob} />
            </View>
          </View>
          <View style={styles.modelsCard}>
            <View style={[styles.label, { width: 70 }]} />
            <View style={styles.checkbox} />
            {modelTiles.map((tile, i) => (
              <View key={i} style={[styles.modelTile, tile]}>
                <View style={[styles.text, { width: 60 }]} />
                <Animated.View style={[styles.status, modelStatus[i]]} />
              </View>
            ))}
          </View>
        </Animated.View>
      </Animated.View>

      {/* chat */}
      <Animated.View style={[styles.layer, styles.chatScene]}>
        <ChatTopBar />
        <View style={styles.modelLabelRow}>
          <Animated.View style={[styles.modelLabel, styles.modelLabelPicked]} />
          <View style={styles.chevron} />
        </View>
        <View style={styles.hello} />
        <View style={styles.composer}>
          <View style={styles.composerText} />
        </View>

        <Animated.View style={[styles.scrim, styles.chatScrim]} />

        {/* model picker sheet */}
        <Animated.View style={[styles.sheet, styles.pickSheet]}>
          <View style={styles.handle} />
          <View style={styles.groupName} />
          <View style={styles.groupAdd} />
          <View style={styles.pickCard}>
            {pickBars.map((barWidth, i) => (
              <Animated.View
                key={i}
                style={[styles.pickRow, i === 1 && styles.pickRowOn]}
              >
                <Animated.View
                  style={[
                    styles.text,
                    { width: barWidth },
                    i === 1 && styles.pickTextOn,
                  ]}
                />
                <View style={styles.capabilities}>
                  <View style={styles.capability} />
                  <View style={styles.capability} />
                  <View style={styles.capability} />
                </View>
              </Animated.View>
            ))}
          </View>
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
      animationName: fade({ "0%": 0, "2%": 1, "55%": 1, "58%": 0, "100%": 0 }),
    },
    chatScene: {
      ...loop,
      animationName: fade({
        "0%": 0,
        "55%": 0,
        "58%": 1,
        "95%": 1,
        "99%": 0,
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
      left: 128,
      top: 12,
      width: 80,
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
    cardsShift: {
      ...loop,
      animationName: {
        "0%": { transform: [{ translateY: 0 }] },
        "26%": { transform: [{ translateY: 0 }] },
        "28%": { transform: [{ translateY: 60 }] },
        "100%": { transform: [{ translateY: 60 }] },
      },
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
    text: {
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.textMuted,
    },
    toggleOn: {
      position: "absolute",
      right: 12,
      top: 13,
      width: 30,
      height: 16,
      borderRadius: 8,
      backgroundColor: Colors.primary,
      justifyContent: "center",
      alignItems: "flex-end",
      paddingHorizontal: 2,
    },
    toggleKnob: {
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: Colors.surface,
    },
    providerTile: {
      position: "absolute",
      left: 12,
      top: 40,
      width: 312,
      height: 52,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
    },
    providerTileIn: {
      ...loop,
      animationName: {
        "0%": { opacity: 0, transform: [{ scale: 0.9 }] },
        "26%": { opacity: 0, transform: [{ scale: 0.9 }] },
        "28%": { opacity: 1, transform: [{ scale: 1 }] },
        [`${TILE_TAP - 1}%`]: { opacity: 1, transform: [{ scale: 1 }] },
        [`${TILE_TAP}%`]: { opacity: 1, transform: [{ scale: 0.96 }] },
        [`${TILE_TAP + 1}%`]: { opacity: 1, transform: [{ scale: 1 }] },
        "100%": { opacity: 1, transform: [{ scale: 1 }] },
      },
    },
    cloud: {
      width: 18,
      height: 10,
      borderRadius: 5,
      borderWidth: 2,
      borderColor: Colors.textPrimary,
    },
    connected: {
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.success,
    },
    fab: {
      position: "absolute",
      left: 284,
      top: 172,
      width: 40,
      height: 40,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    fabPress: { ...loop, animationName: press(PLUS_TAP) },
    plusH: {
      position: "absolute",
      width: 14,
      height: 2,
      borderRadius: 1,
      backgroundColor: Colors.textOnPrimary,
    },
    plusV: {
      position: "absolute",
      width: 2,
      height: 14,
      borderRadius: 1,
      backgroundColor: Colors.textOnPrimary,
    },
    scrim: {
      position: "absolute",
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      backgroundColor: Colors.scrimDrawer,
    },
    pageScrim: {
      ...loop,
      animationName: fade({
        "0%": 0,
        "9%": 0,
        "12%": 1,
        "24%": 1,
        "27%": 0,
        "33%": 0,
        "36%": 1,
        "50%": 1,
        "53%": 0,
        "100%": 0,
      }),
    },
    chatScrim: {
      ...loop,
      animationName: fade({
        "0%": 0,
        "65%": 0,
        "68%": 1,
        "88%": 1,
        "91%": 0,
        "100%": 0,
      }),
    },
    sheet: {
      position: "absolute",
      left: 0,
      width: CANVAS_W,
      borderTopLeftRadius: Radius.huge2,
      borderTopRightRadius: Radius.huge2,
      borderWidth: 2,
      borderColor: Colors.border,
      backgroundColor: Colors.groupedBackground,
    },
    handle: {
      position: "absolute",
      left: 148,
      top: 6,
      width: 40,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.textMuted,
    },
    addSheet: {
      top: 84,
      height: 150,
      ...loop,
      animationName: slide(150, 9, 24),
    },
    input: {
      position: "absolute",
      left: 12,
      width: 312,
      height: 24,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
    },
    placeholder: {
      position: "absolute",
      left: 12,
      top: 8,
      width: 70,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.surfacePressed,
    },
    placeholderOut: {
      ...loop,
      animationName: swap("opacity", 1, 0, LINK_TAP),
    },
    linkFocus: {
      ...loop,
      animationName: {
        "0%": { borderColor: Colors.border },
        [`${LINK_TAP}%`]: { borderColor: Colors.border },
        [`${LINK_TAP + 1}%`]: { borderColor: Colors.primary },
        [`${ADD_TAP - 1}%`]: { borderColor: Colors.primary },
        [`${ADD_TAP}%`]: { borderColor: Colors.border },
        "100%": { borderColor: Colors.border },
      },
    },
    typed: {
      position: "absolute",
      left: 12,
      top: 7,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.textSecondary,
    },
    typing: {
      ...loop,
      animationName: {
        "0%": { width: 0 },
        //keystrokes land one block at a time
        [`${LINK_TAP + 1}%`]: {
          width: 0,
          animationTimingFunction: steps(8, "jump-start"),
        },
        [`${ADD_TAP - 2}%`]: { width: 128 },
        "100%": { width: 128 },
      },
    },
    addButton: {
      position: "absolute",
      left: 12,
      top: 104,
      width: 312,
      height: 28,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.primary,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
    },
    addPress: { ...loop, animationName: press(ADD_TAP) },
    smallPlus: {
      width: 10,
      height: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    smallPlusH: {
      position: "absolute",
      width: 10,
      height: 2,
      borderRadius: 1,
      backgroundColor: Colors.textOnPrimary,
    },
    smallPlusV: {
      position: "absolute",
      width: 2,
      height: 10,
      borderRadius: 1,
      backgroundColor: Colors.textOnPrimary,
    },
    buttonText: {
      width: 90,
      height: 5,
      borderRadius: 3,
      backgroundColor: Colors.whiteSoft,
    },
    serverSheet: {
      top: 20,
      height: 210,
      ...loop,
      animationName: slide(210, 33, 50),
    },
    serverHeader: {
      position: "absolute",
      left: 12,
      top: 16,
      width: 312,
      height: 36,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.primary,
    },
    headerName: {
      position: "absolute",
      left: 12,
      top: 9,
      width: 90,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.textOnPrimary,
    },
    headerSub: {
      position: "absolute",
      left: 12,
      top: 21,
      width: 140,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.whiteDim,
    },
    headerToggle: {
      position: "absolute",
      right: 12,
      top: 10,
      width: 30,
      height: 16,
      borderRadius: 8,
      backgroundColor: Colors.whiteDim,
      justifyContent: "center",
      alignItems: "flex-end",
      paddingHorizontal: 2,
    },
    headerKnob: {
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: Colors.textOnPrimary,
    },
    modelsCard: {
      position: "absolute",
      left: 12,
      top: 60,
      width: 312,
      height: 134,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
    },
    checkbox: {
      position: "absolute",
      right: 12,
      top: 8,
      width: 12,
      height: 12,
      borderRadius: Radius.xs,
      backgroundColor: Colors.primary,
    },
    modelTile: {
      position: "absolute",
      height: 44,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
    },
    modelTileA: { left: 8, top: 28, width: 144 },
    modelTileB: { left: 160, top: 28, width: 144 },
    modelTileC: { left: 8, top: 80, width: 296 },
    status: {
      width: 30,
      height: 4,
      borderRadius: 2,
    },
    status0: {
      ...loop,
      animationName: swap(
        "backgroundColor",
        Colors.surfacePressed,
        Colors.success,
        38,
      ),
    },
    status1: {
      ...loop,
      animationName: swap(
        "backgroundColor",
        Colors.surfacePressed,
        Colors.success,
        40,
      ),
    },
    status2: {
      ...loop,
      animationName: swap(
        "backgroundColor",
        Colors.surfacePressed,
        Colors.success,
        42,
      ),
    },
    modelLabelRow: {
      position: "absolute",
      left: 0,
      right: 0,
      top: 44,
      height: 8,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
    },
    modelLabel: {
      height: 5,
      borderRadius: 3,
    },
    modelLabelPicked: {
      ...loop,
      animationName: {
        "0%": { width: 56, backgroundColor: Colors.textMuted },
        [`${MODEL_TAP}%`]: { width: 56, backgroundColor: Colors.textMuted },
        [`${MODEL_TAP + 1}%`]: {
          width: 44,
          backgroundColor: Colors.textSecondary,
        },
        "100%": { width: 44, backgroundColor: Colors.textSecondary },
      },
    },
    chevron: {
      width: 5,
      height: 5,
      marginTop: -3,
      borderRightWidth: 1.5,
      borderBottomWidth: 1.5,
      borderColor: Colors.textMuted,
      transform: [{ rotate: "45deg" }],
    },
    hello: {
      position: "absolute",
      left: 128,
      top: 104,
      width: 80,
      height: 12,
      borderRadius: Radius.sm,
      backgroundColor: Colors.textMuted,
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
    composerText: {
      marginLeft: 14,
      width: 80,
      height: 5,
      borderRadius: 3,
      backgroundColor: Colors.whiteSoft,
    },
    pickSheet: {
      top: 96,
      height: 130,
      ...loop,
      animationName: slide(130, 65, 88),
    },
    groupName: {
      position: "absolute",
      left: 16,
      top: 18,
      width: 50,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.primary,
    },
    groupAdd: {
      position: "absolute",
      left: 74,
      top: 14,
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: Colors.surfacePressed,
    },
    pickCard: {
      position: "absolute",
      left: 8,
      top: 34,
      width: 320,
      height: 84,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
      padding: 3,
      gap: 3,
    },
    pickRow: {
      height: 23,
      borderRadius: Radius.xl,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 10,
    },
    pickRowOn: {
      ...loop,
      animationName: swap(
        "backgroundColor",
        Colors.overlayFaint,
        Colors.primary,
        MODEL_TAP,
      ),
    },
    pickTextOn: {
      ...loop,
      animationName: swap(
        "backgroundColor",
        Colors.textMuted,
        Colors.textOnPrimary,
        MODEL_TAP,
      ),
    },
    capabilities: { flexDirection: "row", gap: 6 },
    capability: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.textMuted,
    },
    cursor: {
      ...cursorBase(Colors),
      ...loop,
      animationName: {
        "0%": cursorAt(230, 120, 1, 0),
        "3%": cursorAt(230, 120),
        //floating add button
        [`${PLUS_TAP - 1}%`]: cursorAt(304, 192),
        [`${PLUS_TAP}%`]: cursorAt(304, 192, 0.75, 0.5),
        [`${PLUS_TAP + 1}%`]: cursorAt(304, 192),
        //link field
        "12%": cursorAt(304, 192),
        [`${LINK_TAP - 1}%`]: cursorAt(168, 166),
        [`${LINK_TAP}%`]: cursorAt(168, 166, 0.75, 0.5),
        [`${LINK_TAP + 1}%`]: cursorAt(168, 166),
        //add server button
        "20%": cursorAt(168, 166),
        [`${ADD_TAP - 1}%`]: cursorAt(168, 202),
        [`${ADD_TAP}%`]: cursorAt(168, 202, 0.75, 0.5),
        [`${ADD_TAP + 1}%`]: cursorAt(168, 202),
        //new provider tile
        "27%": cursorAt(168, 202),
        [`${TILE_TAP - 1}%`]: cursorAt(168, 66),
        [`${TILE_TAP}%`]: cursorAt(168, 66, 0.75, 0.5),
        [`${TILE_TAP + 1}%`]: cursorAt(168, 66),
        "35%": cursorAt(168, 66, 1, 0),
        "58%": cursorAt(230, 120, 1, 0),
        //model label in chat
        "60%": cursorAt(230, 120),
        [`${LABEL_TAP - 1}%`]: cursorAt(168, 48),
        [`${LABEL_TAP}%`]: cursorAt(168, 48, 0.75, 0.5),
        [`${LABEL_TAP + 1}%`]: cursorAt(168, 48),
        //chosen model
        "70%": cursorAt(168, 48),
        [`${MODEL_TAP - 1}%`]: cursorAt(168, 172),
        [`${MODEL_TAP}%`]: cursorAt(168, 172, 0.75, 0.5),
        [`${MODEL_TAP + 1}%`]: cursorAt(168, 172),
        "81%": cursorAt(168, 172),
        "84%": cursorAt(168, 172, 1, 0),
        "100%": cursorAt(168, 172, 1, 0),
      },
    },
  });
