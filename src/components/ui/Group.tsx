import { ReactNode, useState } from "react";
import { StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { Radius, ThemeColors } from "../../../constants/theme";
import { useThemedStyles } from "../../hooks/useTheme";
import { LiftFrameContext } from "./holdLift";

type GroupProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

//shared bordered frame: place multiple borderless elements (inputs, selectors, sliders, action buttons) inside to get one outline instead of each managing its own
export default function Group({ children, style }: GroupProps) {
  const styles = useThemedStyles(makeStyles);
  const [unclipped, setUnclipped] = useState(false);
  return (
    <LiftFrameContext.Provider value={setUnclipped}>
      <View style={[styles.layer, unclipped && styles.layerElevated]}>
        <View style={[styles.box, style, unclipped && styles.boxUnclipped]}>{children}</View>
      </View>
    </LiftFrameContext.Provider>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    layer: {
      position: "relative",
    },
    layerElevated: {
      zIndex: 10,
    },
    box: {
      position: "relative",
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
      zIndex: 1,
      overflow: "hidden",
    },
    boxUnclipped: {
      overflow: "visible",
    },
  });
