import { Image, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { LightColors, Radius, ThemeColors } from "../../../constants/theme";
import { useThemedStyles } from "../../hooks/useTheme";
import AppIcon, { IconSource } from "./AppIcon";

type LogoTileProps = {
  size: number;
  uri?: string | null;
  fallbackIcon?: IconSource;
  fallbackIconSize?: number;
  fallbackTintColor?: string;
  style?: StyleProp<ViewStyle>;
};

//rounded logo tile with inner border overlay
export default function LogoTile({
  size,
  uri,
  fallbackIcon,
  fallbackIconSize = 40,
  //tile stays white in dark mode
  fallbackTintColor = LightColors.textPrimary,
  style,
}: LogoTileProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.tile, { width: size, height: size }, style]}>
      {uri ? (
        <Image source={{ uri }} style={styles.image} />
      ) : fallbackIcon ? (
        <AppIcon
          source={fallbackIcon}
          size={fallbackIconSize}
          tintColor={fallbackTintColor}
        />
      ) : null}
      <View pointerEvents="none" style={styles.border} />
    </View>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    tile: {
      backgroundColor: Colors.logoTile,
      borderRadius: Radius.xxl,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    image: {
      width: "100%",
      height: "100%",
    },
    border: {
      ...StyleSheet.absoluteFill,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
    },
  });
