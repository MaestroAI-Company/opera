import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import search2Icon from "../../../assets/icons/search2.svg";
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import { useShadowShift } from "../../hooks/useShadowShift";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import AppIcon from "./AppIcon";
import { buzzPress } from "./buzzPress";
import { pressStyle } from "./pressStyle";

export const FLOATING_SEARCH_BAR_HEIGHT = 44;
export const FLOATING_SEARCH_SPACER_HEIGHT =
  FLOATING_SEARCH_BAR_HEIGHT + Spacing.xl2;

type FloatingSearchBarProps = {
  label: string;
  onPress: () => void;
  bottom?: number;
};

//floating search pill matching the conversations and settings drawers
export default function FloatingSearchBar({
  label,
  onPress,
  bottom = Spacing.xl2,
}: FloatingSearchBarProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const shadowShift = useShadowShift();

  return (
    <View style={[styles.wrapper, { bottom }]} pointerEvents="box-none">
      <View style={styles.shadowLayer}>
        <Animated.View
          style={[
            styles.shadow,
            { transform: shadowShift.getTranslateTransform() },
          ]}
          pointerEvents="none"
        />
        <Pressable
          style={pressStyle(styles.bar, styles.barPressed)}
          onPress={buzzPress(onPress)}
        >
          <AppIcon
            source={search2Icon}
            style={styles.icon}
            tintColor={Colors.textPrimary}
          />
          <Text style={styles.label} numberOfLines={1}>
            {label}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      position: "absolute",
      left: 0,
      right: 0,
      alignItems: "center",
      zIndex: 100,
      elevation: 10,
    },
    shadowLayer: {
      position: "relative",
      width: "70%",
      maxWidth: 230,
    },
    shadow: {
      position: "absolute",
      top: 4,
      left: -4,
      right: 4,
      bottom: -4,
      backgroundColor: Colors.shadowInk,
      borderRadius: Radius.window,
    },
    bar: {
      height: FLOATING_SEARCH_BAR_HEIGHT,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: Spacing.xl,
      gap: Spacing.md,
      backgroundColor: Colors.surface,
      borderRadius: Radius.window,
      position: "relative",
      zIndex: 1,
    },
    barPressed: {
      backgroundColor: Colors.surfacePressed,
    },
    icon: {
      width: 18,
      height: 18,
    },
    label: {
      flex: 1,
      fontSize: FontSizes.bodyMd,
      fontFamily: Fonts.mono,
      color: Colors.textMuted,
    },
  });
