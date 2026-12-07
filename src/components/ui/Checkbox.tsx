import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { FontSizes, Fonts, Radius, Spacing, ThemeColors } from "../../../constants/theme";
import { useThemedStyles } from "../../hooks/useTheme";
import { pressStyle } from "./pressStyle";
import { vibrate } from "@/services/haptics";

type CheckboxProps = {
  label?: string;
  checked: boolean;
  onToggle: (value: boolean) => void;
  disabled?: boolean;
  labelFirst?: boolean;
  style?: StyleProp<ViewStyle>;
};

export default function Checkbox({ label, checked, onToggle, disabled = false, labelFirst = false, style }: CheckboxProps) {
  const styles = useThemedStyles(makeStyles);
  const box = (
    <Pressable
      style={pressStyle(
        [styles.box, disabled && { opacity: 0.5 }],
        !disabled && !checked && styles.boxActive
      )}
      onPress={() => {
        if (!disabled) {
          vibrate(10);
          onToggle(!checked);
        }
      }}
      disabled={disabled}
    >
      {/* hovered only exists on web and desktop */}
      {({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) =>
        checked ? (
          <View style={[styles.fill, !disabled && (pressed || hovered) && styles.fillActive]} />
        ) : null
      }
    </Pressable>
  );

  //row renders its own label
  if (!label) return box;

  return (
    <View style={[styles.container, style]}>
      {labelFirst ? (
        <>
          <Text style={styles.label}>{label}</Text>
          {box}
        </>
      ) : (
        <>
          {box}
          <Text style={styles.label}>{label}</Text>
        </>
      )}
    </View>
  );
}

const makeStyles = (Colors: ThemeColors) => StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  box: {
    width: 24,
    height: 24,
    padding: Spacing.xs2,
    borderRadius: Radius.xl,
    borderWidth: 2,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    justifyContent: "center",
    alignItems: "center",
  },
  fill: {
    flex: 1,
    alignSelf: "stretch",
    borderRadius: Radius.sm,
    borderWidth: 2,
    borderColor: Colors.borderOnPrimary,
    backgroundColor: Colors.primary,
  },
  fillActive: {
    backgroundColor: Colors.primaryBright,
  },
  boxActive: {
    backgroundColor: Colors.surfacePressed,
  },
  label: {
    fontSize: FontSizes.body,
    color: Colors.textPrimary,
    fontFamily: Fonts.mono,
    flex: 1,
  },
});
