import { useEffect, useRef } from "react";
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { vibrate } from "@/services/haptics";
import { Spacing } from "../../../constants/theme";
import { useColors } from "../../hooks/useTheme";
import { useIconLabel } from "./IconLabel";
import AppIcon, { IconSource } from "./AppIcon";

export type IconButtonProps = {
  icon: IconSource;
  label?: string;
  name?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
  disabled?: boolean;
  size?: number;
  tintColor?: string;
  iconOpacity?: number;
  hitSlop?: number;
  //fixed touch target with a circular pressed/hover background, eg. chat toolbar buttons
  containerSize?: number;
  pressedColor?: string;
  style?: StyleProp<ViewStyle>;
};

export default function IconButton({
  icon,
  label,
  name,
  onPress,
  onLongPress,
  delayLongPress,
  disabled,
  size = 22,
  tintColor,
  iconOpacity,
  hitSlop = 8,
  containerSize,
  pressedColor,
  style,
}: IconButtonProps) {
  const Colors = useColors();
  const buttonRef = useRef<View>(null);
  const isHoveredRef = useRef(false);
  const { showLabel, hideLabel } = useIconLabel();
  const iconLabelText = label ?? name;
  const circleSize = containerSize ?? size + Spacing.lg;
  //preserve white tint overrides on colored surfaces
  const hoverFill =
    pressedColor && pressedColor !== Colors.surfacePressed
      ? pressedColor
      : Colors.overlaySubtle;
  const pressFill = pressedColor ?? Colors.surfacePressed;

  //dismiss label when button unmounts
  useEffect(() => {
    return () => {
      hideLabel();
    };
  }, [hideLabel]);

  const handleHoverIn = () => {
    isHoveredRef.current = true;
    if (iconLabelText && !disabled) {
      showLabel(iconLabelText, buttonRef);
    }
  };

  const handleHoverOut = () => {
    isHoveredRef.current = false;
    if (iconLabelText) {
      hideLabel();
    }
  };

  const handlePressIn = () => {
    if (iconLabelText && !disabled) {
      showLabel(iconLabelText, buttonRef);
    }
  };

  const handlePressOut = () => {
    //keep label on web hover
    if (iconLabelText && !isHoveredRef.current) {
      hideLabel();
    }
  };

  return (
    <Pressable
      ref={buttonRef}
      onPress={onPress && (() => {
        vibrate(10);
        onPress();
      })}
      onLongPress={onLongPress}
      delayLongPress={delayLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onHoverIn={handleHoverIn}
      onHoverOut={handleHoverOut}
      disabled={disabled}
      hitSlop={hitSlop}
      style={[
        {
          width: circleSize,
          height: circleSize,
          justifyContent: "center",
          alignItems: "center",
          borderRadius: circleSize / 2,
        },
        style,
        disabled && { opacity: 0.3 },
      ]}
    >
      {({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => {
        const circleColor =
          !disabled && (pressed ? pressFill : hovered ? hoverFill : undefined);
        return (
          <>
            {circleColor && (
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  { borderRadius: circleSize / 2, backgroundColor: circleColor },
                ]}
              />
            )}
            <AppIcon
              source={icon}
              size={size}
              tintColor={tintColor}
              style={iconOpacity != null ? { opacity: iconOpacity } : undefined}
            />
          </>
        );
      }}
    </Pressable>
  );
}
