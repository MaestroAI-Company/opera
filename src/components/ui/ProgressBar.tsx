import { StyleSheet, Text, View } from "react-native";
import { FontSizes, Fonts, Radius, Spacing, ThemeColors } from "../../../constants/theme";
import { useThemedStyles } from "../../hooks/useTheme";
import { ProgressFill } from "./Skeleton";

type ProgressBarProps = {
  progress: number;
  fillColor?: string;
  animated?: boolean;
};

//full-width progress bar matching row height
export default function ProgressBar({
  progress,
  fillColor,
  animated = true,
}: ProgressBarProps) {
  const styles = useThemedStyles(makeStyles);
  const clamped = Math.max(0, Math.min(1, progress));

  return (
    <View style={styles.track}>
      <ProgressFill progress={clamped} color={fillColor} animated={animated} />
      <Text style={styles.percentText}>{Math.round(clamped * 100)}%</Text>
    </View>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    track: {
      position: "relative",
      width: "100%",
      height: 44,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-end",
      paddingHorizontal: Spacing.lg2,
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl,
      borderWidth: 2,
      borderColor: Colors.border,
      overflow: "hidden",
    },
    percentText: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.label,
      color: Colors.textPrimary,
    },
  });
