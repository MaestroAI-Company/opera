import { View } from "react-native";
import Animated, { css } from "react-native-reanimated";
import { Radius, ThemeColors } from "../../../constants/theme";
import { useThemedStyles } from "../../hooks/useTheme";
import HelpAnimationFrame, {
  cursorAt,
  cursorBase,
  cursorDown,
  fade,
  loopFor,
  press,
  swap,
} from "./HelpAnimationFrame";

const loop = loopFor(13);

const SELECT_TAP = 7;
const PICK_TAP = 15;
const PIN_TAP = 28;
const FIELD_TAP = 33;
const CONFIRM_TAP = 46;

const spin = (from: number) => ({
  "0%": { transform: [{ rotate: "0deg" }] },
  [`${from}%`]: { transform: [{ rotate: "0deg" }] },
  [`${from + 7}%`]: { transform: [{ rotate: "720deg" }] },
  "100%": { transform: [{ rotate: "720deg" }] },
});

//real flow: pick a cloud, create the pin, sync
export default function CloudAnimation() {
  const styles = useThemedStyles(makeStyles);
  const pinDots = [styles.pin0, styles.pin1, styles.pin2, styles.pin3];

  return (
    <HelpAnimationFrame background={styles.background.backgroundColor}>
      <Animated.View style={[styles.layer, styles.scene]}>
        <View style={styles.back} />
        <View style={styles.title} />
        <View style={styles.info} />

        {/* sync account card turns red once a cloud is picked */}
        <Animated.View
          style={[styles.card, styles.syncCard, styles.syncCardOn]}
        >
          <Animated.View
            style={[styles.label, { width: 100 }, styles.labelOn]}
          />
          <Animated.View style={[styles.selector, styles.selectorPress]}>
            <View style={styles.chevronDown} />
            <Animated.View style={[styles.value, styles.valuePicked]} />
          </Animated.View>
        </Animated.View>

        <Animated.View style={[styles.card, styles.dataCard, styles.dataOut]}>
          <View style={[styles.label, { width: 110 }]} />
          <View style={[styles.line, { width: 180, top: 22 }]} />
          <View style={styles.navChevron} />
        </Animated.View>

        {/* account card */}
        <Animated.View
          style={[styles.card, styles.accountCard, styles.accountIn]}
        >
          <View style={styles.avatar} />
          <View
            style={[styles.centered, { top: 32, width: 80 }, styles.nameBar]}
          />
          <View
            style={[styles.centered, { top: 41, width: 110 }, styles.emailBar]}
          />
          <Animated.View style={[styles.help, styles.helpReady]} />
          <Animated.View style={[styles.pinButton, styles.pinOut]}>
            <View style={styles.pinGlyph}>
              <View style={styles.pinGlyphDot} />
              <View style={styles.pinGlyphDot} />
              <View style={styles.pinGlyphDot} />
            </View>
            <View style={styles.pinLabel} />
          </Animated.View>
          <Animated.View style={[styles.infoRow, styles.syncedIn]}>
            <View style={[styles.text, { width: 70 }]} />
            <View style={[styles.text, { width: 56 }]} />
          </Animated.View>
          <Animated.View style={[styles.syncButton, styles.syncedIn]}>
            <Animated.View style={[styles.syncIcon, styles.syncSpin]} />
            <View style={[styles.text, { width: 66 }]} />
          </Animated.View>
        </Animated.View>

        {/* account dropdown */}
        <Animated.View style={[styles.dropdown, styles.dropdownOpen]}>
          <View style={styles.dropdownTitle} />
          <Animated.View style={[styles.option, { top: 16 }, styles.optionOff]}>
            <Animated.View
              style={[styles.text, { width: 40 }, styles.optionTextOff]}
            />
          </Animated.View>
          <Animated.View style={[styles.option, { top: 40 }, styles.optionOn]}>
            <Animated.View
              style={[styles.text, { width: 70 }, styles.optionTextOn]}
            />
          </Animated.View>
          <View style={[styles.option, { top: 64 }]}>
            <View style={[styles.text, { width: 56 }]} />
          </View>
        </Animated.View>

        <Animated.View style={[styles.scrim, styles.scrimFade]} />

        {/* pin modal */}
        <Animated.View style={[styles.modal, styles.modalIn]}>
          <View style={[styles.centered, styles.modalTitle]} />
          <View
            style={[styles.centered, { top: 32, width: 170 }, styles.modalLine]}
          />
          <View
            style={[styles.centered, { top: 40, width: 130 }, styles.modalLine]}
          />
          <Animated.View style={[styles.pinField, styles.pinFocus]}>
            {pinDots.map((dot, i) => (
              <Animated.View key={i} style={[styles.pinDot, dot]} />
            ))}
          </Animated.View>
          <View style={[styles.modalButton, styles.cancel]} />
          <Animated.View
            style={[styles.modalButton, styles.confirm, styles.confirmPress]}
          >
            <View style={styles.confirmText} />
          </Animated.View>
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
    scene: {
      ...loop,
      animationName: fade({ "0%": 0, "2%": 1, "94%": 1, "98%": 0, "100%": 0 }),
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
      left: 113,
      top: 12,
      width: 110,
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
    syncCard: { top: 40, height: 56 },
    syncCardOn: {
      ...loop,
      animationName: swap(
        "backgroundColor",
        Colors.surface,
        Colors.primary,
        PICK_TAP + 3,
      ),
    },
    label: {
      position: "absolute",
      left: 12,
      top: 10,
      height: 6,
      borderRadius: 3,
      backgroundColor: Colors.textMuted,
    },
    labelOn: {
      ...loop,
      animationName: swap(
        "backgroundColor",
        Colors.textMuted,
        Colors.textOnPrimary,
        PICK_TAP + 3,
      ),
    },
    line: {
      position: "absolute",
      left: 12,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.surfacePressed,
    },
    text: {
      height: 5,
      borderRadius: 3,
      backgroundColor: Colors.textMuted,
    },
    selector: {
      position: "absolute",
      left: 8,
      top: 24,
      width: 292,
      height: 24,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
    },
    selectorPress: { ...loop, animationName: press(SELECT_TAP) },
    chevronDown: {
      width: 6,
      height: 6,
      marginTop: -3,
      borderRightWidth: 2,
      borderBottomWidth: 2,
      borderColor: Colors.textMuted,
      transform: [{ rotate: "45deg" }],
    },
    value: {
      height: 5,
      borderRadius: 3,
      backgroundColor: Colors.textSecondary,
    },
    valuePicked: { ...loop, animationName: swap("width", 32, 64, PICK_TAP) },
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
    dataCard: { top: 104, height: 40 },
    dataOut: {
      ...loop,
      animationName: fade({
        "0%": 1,
        [`${PICK_TAP + 3}%`]: 1,
        [`${PICK_TAP + 5}%`]: 0,
        "100%": 0,
      }),
    },
    accountCard: { top: 102, height: 112 },
    accountIn: {
      ...loop,
      animationName: {
        "0%": { opacity: 0, transform: [{ translateY: 8 }] },
        [`${PICK_TAP + 5}%`]: { opacity: 0, transform: [{ translateY: 8 }] },
        [`${PICK_TAP + 7}%`]: { opacity: 1, transform: [{ translateY: 0 }] },
        "100%": { opacity: 1, transform: [{ translateY: 0 }] },
      },
    },
    avatar: {
      position: "absolute",
      left: 144,
      top: 6,
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: Colors.surfacePressed,
    },
    centered: {
      position: "absolute",
      alignSelf: "center",
      height: 5,
      borderRadius: 3,
    },
    nameBar: { backgroundColor: Colors.textSecondary },
    emailBar: { backgroundColor: Colors.surfacePressed },
    help: {
      position: "absolute",
      left: 12,
      top: 52,
      height: 4,
      borderRadius: 2,
      backgroundColor: Colors.textMuted,
    },
    helpReady: {
      ...loop,
      animationName: swap("width", 110, 84, CONFIRM_TAP + 3),
    },
    pinButton: {
      position: "absolute",
      left: 8,
      top: 62,
      width: 292,
      height: 24,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.primary,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 12,
    },
    pinOut: {
      ...loop,
      animationName: [
        fade({
          "0%": 1,
          [`${CONFIRM_TAP + 3}%`]: 1,
          [`${CONFIRM_TAP + 4}%`]: 0,
          "100%": 0,
        }),
        press(PIN_TAP),
      ],
    },
    pinGlyph: { flexDirection: "row", gap: 2 },
    pinGlyphDot: {
      width: 3,
      height: 3,
      borderRadius: 2,
      backgroundColor: Colors.textOnPrimary,
    },
    pinLabel: {
      width: 80,
      height: 5,
      borderRadius: 3,
      backgroundColor: Colors.whiteSoft,
    },
    infoRow: {
      position: "absolute",
      left: 8,
      top: 62,
      width: 292,
      height: 20,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surfaceSubtle,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
    },
    syncButton: {
      position: "absolute",
      left: 8,
      top: 86,
      width: 292,
      height: 20,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surfaceSubtle,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 12,
    },
    syncedIn: {
      ...loop,
      animationName: fade({
        "0%": 0,
        [`${CONFIRM_TAP + 4}%`]: 0,
        [`${CONFIRM_TAP + 6}%`]: 1,
        "100%": 1,
      }),
    },
    syncIcon: {
      width: 10,
      height: 10,
      borderRadius: 5,
      borderWidth: 2,
      borderColor: Colors.textPrimary,
      borderTopColor: "transparent",
    },
    //spins on the first sync
    syncSpin: { ...loop, animationName: spin(CONFIRM_TAP + 6) },
    dropdown: {
      position: "absolute",
      left: 20,
      top: 92,
      width: 296,
      height: 92,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
    },
    dropdownOpen: {
      ...loop,
      animationName: {
        "0%": { opacity: 0, transform: [{ translateY: -6 }] },
        [`${SELECT_TAP + 1}%`]: { opacity: 0, transform: [{ translateY: -6 }] },
        [`${SELECT_TAP + 3}%`]: { opacity: 1, transform: [{ translateY: 0 }] },
        [`${PICK_TAP + 1}%`]: { opacity: 1, transform: [{ translateY: 0 }] },
        [`${PICK_TAP + 3}%`]: { opacity: 0, transform: [{ translateY: -6 }] },
        "100%": { opacity: 0, transform: [{ translateY: -6 }] },
      },
    },
    dropdownTitle: {
      position: "absolute",
      left: 12,
      top: 7,
      width: 100,
      height: 3,
      borderRadius: 2,
      backgroundColor: Colors.textMuted,
    },
    option: {
      position: "absolute",
      left: 6,
      width: 280,
      height: 22,
      borderRadius: Radius.xl,
      justifyContent: "center",
      paddingHorizontal: 10,
    },
    optionOff: {
      ...loop,
      animationName: swap(
        "backgroundColor",
        Colors.primary,
        "transparent",
        PICK_TAP,
      ),
    },
    optionTextOff: {
      ...loop,
      animationName: swap(
        "backgroundColor",
        Colors.textOnPrimary,
        Colors.textMuted,
        PICK_TAP,
      ),
    },
    optionOn: {
      ...loop,
      animationName: swap(
        "backgroundColor",
        "transparent",
        Colors.primary,
        PICK_TAP,
      ),
    },
    optionTextOn: {
      ...loop,
      animationName: swap(
        "backgroundColor",
        Colors.textMuted,
        Colors.textOnPrimary,
        PICK_TAP,
      ),
    },
    scrim: {
      position: "absolute",
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      backgroundColor: Colors.scrimModal,
    },
    scrimFade: {
      ...loop,
      animationName: fade({
        "0%": 0,
        [`${PIN_TAP + 1}%`]: 0,
        [`${PIN_TAP + 3}%`]: 1,
        [`${CONFIRM_TAP + 1}%`]: 1,
        [`${CONFIRM_TAP + 3}%`]: 0,
        "100%": 0,
      }),
    },
    modal: {
      position: "absolute",
      left: 58,
      top: 40,
      width: 220,
      height: 134,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.window,
      backgroundColor: Colors.surface,
    },
    modalIn: {
      ...loop,
      animationName: {
        "0%": { opacity: 0, transform: [{ scale: 0.94 }] },
        [`${PIN_TAP + 1}%`]: { opacity: 0, transform: [{ scale: 0.94 }] },
        [`${PIN_TAP + 3}%`]: { opacity: 1, transform: [{ scale: 1 }] },
        [`${CONFIRM_TAP + 1}%`]: { opacity: 1, transform: [{ scale: 1 }] },
        [`${CONFIRM_TAP + 3}%`]: { opacity: 0, transform: [{ scale: 0.94 }] },
        "100%": { opacity: 0, transform: [{ scale: 0.94 }] },
      },
    },
    modalTitle: {
      top: 14,
      width: 100,
      height: 7,
      backgroundColor: Colors.textMuted,
    },
    modalLine: { height: 4, backgroundColor: Colors.surfacePressed },
    pinField: {
      position: "absolute",
      left: 16,
      top: 54,
      width: 184,
      height: 28,
      borderWidth: 2,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
    },
    pinFocus: {
      ...loop,
      animationName: swap(
        "borderColor",
        Colors.border,
        Colors.primary,
        FIELD_TAP,
      ),
    },
    pinDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: Colors.textSecondary,
    },
    pin0: {
      ...loop,
      animationName: fade({ "0%": 0, "35%": 0, "36%": 1, "100%": 1 }),
    },
    pin1: {
      ...loop,
      animationName: fade({ "0%": 0, "37%": 0, "38%": 1, "100%": 1 }),
    },
    pin2: {
      ...loop,
      animationName: fade({ "0%": 0, "39%": 0, "40%": 1, "100%": 1 }),
    },
    pin3: {
      ...loop,
      animationName: fade({ "0%": 0, "41%": 0, "42%": 1, "100%": 1 }),
    },
    modalButton: {
      position: "absolute",
      top: 94,
      width: 88,
      height: 28,
      borderRadius: Radius.xxl,
      alignItems: "center",
      justifyContent: "center",
    },
    cancel: { left: 16, backgroundColor: Colors.surfacePressed },
    confirm: { left: 112, backgroundColor: Colors.primary },
    confirmPress: { ...loop, animationName: press(CONFIRM_TAP) },
    confirmText: {
      width: 44,
      height: 5,
      borderRadius: 3,
      backgroundColor: Colors.whiteSoft,
    },
    cursor: {
      ...cursorBase(Colors),
      ...loop,
      animationName: {
        "0%": cursorAt(240, 170, 1, 0),
        "3%": cursorAt(240, 170),
        //account selector
        [`${SELECT_TAP - 1}%`]: cursorAt(168, 78),
        [`${SELECT_TAP}%`]: cursorDown(168, 78),
        [`${SELECT_TAP + 1}%`]: cursorAt(168, 78),
        //google drive
        [`${PICK_TAP - 3}%`]: cursorAt(168, 78),
        [`${PICK_TAP - 1}%`]: cursorAt(168, 146),
        [`${PICK_TAP}%`]: cursorDown(168, 146),
        [`${PICK_TAP + 1}%`]: cursorAt(168, 146),
        //create pin
        [`${PIN_TAP - 4}%`]: cursorAt(168, 146),
        [`${PIN_TAP - 1}%`]: cursorAt(168, 177),
        [`${PIN_TAP}%`]: cursorDown(168, 177),
        [`${PIN_TAP + 1}%`]: cursorAt(168, 177),
        //pin field
        [`${FIELD_TAP - 2}%`]: cursorAt(168, 177),
        [`${FIELD_TAP - 1}%`]: cursorAt(170, 110),
        [`${FIELD_TAP}%`]: cursorDown(170, 110),
        [`${FIELD_TAP + 1}%`]: cursorAt(170, 110),
        //confirm
        [`${CONFIRM_TAP - 3}%`]: cursorAt(170, 110),
        [`${CONFIRM_TAP - 1}%`]: cursorAt(218, 150),
        [`${CONFIRM_TAP}%`]: cursorDown(218, 150),
        [`${CONFIRM_TAP + 1}%`]: cursorAt(218, 150),
        [`${CONFIRM_TAP + 3}%`]: cursorAt(218, 150),
        [`${CONFIRM_TAP + 5}%`]: cursorAt(218, 150, 1, 0),
        "100%": cursorAt(218, 150, 1, 0),
      },
    },
  });
