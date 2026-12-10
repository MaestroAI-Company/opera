import { ReactNode, useState } from "react";
import {
  Animated,
  ImageStyle,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import { FontSizes, Fonts, Radius, Spacing, ThemeColors } from "../../../constants/theme";
import { useShadowShift } from "../../hooks/useShadowShift";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import AppIcon, { type IconSource } from "../ui/AppIcon";
import { LiftFrameContext } from "../ui/holdLift";
import { pressStyle } from "../ui/pressStyle";
import moreIcon from "../../../assets/icons/more.svg";
import addIcon from "../../../assets/icons/add.svg";
import sidebarIcon from "../../../assets/icons/sidebar.svg";
import incognitoOffIcon from "../../../assets/icons/operaicon.svg";
import { buzzPress } from "../ui/buzzPress";

const incognitoOnIcon = require("../../../assets/icons/operaiconEgg.png");

type TopBarProps = {
  onMenuPress: () => void;
  onNewPress: () => void;
  centerElement?: ReactNode;
  rightElement?: ReactNode;
  //centered in the bar, between both sides
  middleElement?: ReactNode;
  //only the middle and right elements, for the sampler screen
  middleOnly?: boolean;
  showNewButton?: boolean;
  isDesktop?: boolean;
  //sidebar docked beside the page, no drawer menu
  docked?: boolean;
  showIncognitoButton?: boolean;
  incognito?: boolean;
  onIncognitoPress?: () => void;
  //desktop, shown while the sidebar is closed
  onSidebarPress?: () => void;
};

export default function TopBar({
  onMenuPress,
  onNewPress,
  centerElement,
  rightElement,
  middleElement,
  middleOnly = false,
  showNewButton = true,
  isDesktop = false,
  docked = isDesktop,
  showIncognitoButton = false,
  incognito = false,
  onIncognitoPress,
  onSidebarPress,
}: TopBarProps) {
  const styles = useThemedStyles(makeStyles);
  const shadowShift = useShadowShift();
  const t = useT();

  const menuButton = docked ? (
    onSidebarPress && (
      <BarButton
        icon={sidebarIcon}
        label={isDesktop ? t("home.sidebar") : undefined}
        onPress={onSidebarPress}
      />
    )
  ) : (
    <BarButton icon={moreIcon} onPress={onMenuPress} />
  );
  const newButton = <BarButton icon={addIcon} onPress={onNewPress} />;

  const incognitoButton = showIncognitoButton && onIncognitoPress && (
    <BarButton
      icon={incognito ? incognitoOnIcon : incognitoOffIcon}
      onPress={onIncognitoPress}
    />
  );

  return (
    <View style={styles.topBar}>
      <View style={styles.leftSection}>
        {isDesktop && menuButton && (
          <Pill shift={shadowShift}>{menuButton}</Pill>
        )}
        {middleOnly ||
        isDesktop ||
        //an open docked sidebar can leave it empty
        !(menuButton || showNewButton || incognitoButton) ? null : (
          //mobile shares one segmented pill
          <Pill shift={shadowShift}>
            {menuButton}
            {showNewButton && newButton}
            {incognitoButton}
          </Pill>
        )}
      </View>

      {middleElement && (
        <Pill
          shift={shadowShift}
          style={[styles.middle, isDesktop && styles.middleDesktop]}
        >
          {middleElement}
        </Pill>
      )}

      <View style={styles.rightSection}>
        {!middleOnly && centerElement && (
          <View style={isDesktop ? styles.centerDesktop : styles.centerMobile}>
            {centerElement}
          </View>
        )}
        {rightElement}
      </View>
    </View>
  );
}

//surface with the offset sticker shadow
export function Pill({
  children,
  shift,
  style,
}: {
  children: ReactNode;
  shift: Animated.ValueXY;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useThemedStyles(makeStyles);
  const [unclipped, setUnclipped] = useState(false);
  return (
    <LiftFrameContext.Provider value={setUnclipped}>
      <View style={[styles.shadowLayer, unclipped && styles.shadowLayerElevated, style]}>
        <Animated.View
          style={[
            styles.shadowBlock,
            { transform: shift.getTranslateTransform() },
          ]}
        />
        <View style={[styles.pill, unclipped && styles.pillUnclipped]}>{children}</View>
      </View>
    </LiftFrameContext.Provider>
  );
}

export function BarButton({
  icon,
  iconStyle,
  label,
  onPress,
}: {
  icon: IconSource;
  iconStyle?: StyleProp<ImageStyle>;
  label?: string;
  onPress: () => void;
}) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={buzzPress(onPress)}
      style={pressStyle(
        [styles.button, label && styles.buttonWithLabel],
        "surface",
      )}
    >
      <AppIcon
        source={icon}
        style={[styles.buttonIcon, iconStyle]}
        resizeMode="contain"
        tintColor={Colors.textPrimary}
      />
      {label && <Text style={styles.buttonText}>{label}</Text>}
    </Pressable>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    topBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: Spacing.xl2,
      paddingVertical: Spacing.md,
    },
    leftSection: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
    },
    //fits the chat and sampler switch
    middle: {
      width: 120,
      marginHorizontal: Spacing.xl2,
    },
    //room for icon and label in each slot
    middleDesktop: {
      width: 260,
    },
    rightSection: {
      flex: 1,
      flexDirection: "row",
      justifyContent: "flex-end",
      alignItems: "center",
    },
    centerDesktop: {
      marginRight: Spacing.xl2,
    },
    centerMobile: {
      marginRight: Spacing.xs,
    },
    shadowLayer: {
      position: "relative",
      zIndex: 6,
    },
    shadowLayerElevated: {
      zIndex: 10,
    },
    shadowBlock: {
      position: "absolute",
      top: 4,
      left: -4,
      right: 4,
      height: 44,
      backgroundColor: Colors.shadowInk,
      borderRadius: Radius.window,
    },
    pill: {
      height: 44,
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: Colors.surface,
      borderRadius: Radius.window,
      position: "relative",
      zIndex: 1,
      overflow: "hidden",
    },
    pillUnclipped: {
      overflow: "visible",
    },
    button: {
      height: 44,
      paddingHorizontal: 11,
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
    },
    buttonWithLabel: {
      paddingHorizontal: Spacing.lg2,
      gap: Spacing.md,
    },
    buttonIcon: {
      width: 18,
      height: 18,
    },
    buttonText: {
      fontSize: FontSizes.bodyMd,
      fontFamily: Fonts.mono,
      color: Colors.textSecondary,
    },
  });
