import {
  Image,
  ImageSourcePropType,
  Platform,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import { LightColors } from "../../../constants/theme";
import { useColors } from "../../hooks/useTheme";

const webMaskCache = new Map<string, ViewStyle>();

//svg mask prevents corner bleed
function webRoundedMask(size: number, radius: number): ViewStyle | undefined {
  if (Platform.OS !== "web") return undefined;
  const key = `${size}:${radius}`;
  const cached = webMaskCache.get(key);
  if (cached) return cached;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="#000"/></svg>`;
  const style = {
    maskImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
    maskSize: "100% 100%",
    maskRepeat: "no-repeat",
  } as ViewStyle;
  webMaskCache.set(key, style);
  return style;
}

//composited white tile behind logo
export default function ModelLogoImage({
  source,
  size,
  radius,
  onError,
}: {
  source: ImageSourcePropType;
  size: number;
  radius?: number;
  onError?: () => void;
}) {
  const Colors = useColors();
  const resolvedRadius = radius ?? Math.round(size * 0.22);
  return (
    <View
      style={[
        styles.clip,
        {
          width: size,
          height: size,
          borderRadius: Platform.OS === "web" ? 0 : resolvedRadius,
        },
        webRoundedMask(size, resolvedRadius),
      ]}
    >
      <View
        style={[styles.backdrop, { backgroundColor: Colors.logoTile }]}
        shouldRasterizeIOS
        renderToHardwareTextureAndroid
      >
        <Image
          source={source}
          style={[styles.bleed, { width: size + 2, height: size + 2 }]}
          resizeMode="cover"
          onError={onError}
        />
        <View
          pointerEvents="none"
          style={[
            styles.border,
            { borderColor: LightColors.border, borderRadius: resolvedRadius },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: "hidden",
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  //subtle dark outline invisible on black
  border: {
    ...StyleSheet.absoluteFill,
    borderWidth: 2,
  },
  //bleed covers subpixel edge gaps
  bleed: {
    position: "absolute",
    top: -1,
    left: -1,
  },
});
