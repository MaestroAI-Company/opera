import { ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Radius, ThemeColors } from "../../../constants/theme";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import AppIcon, { type IconSource } from "../ui/AppIcon";
import moreIcon from "../../../assets/icons/more.svg";
import addIcon from "../../../assets/icons/add.svg";
import chatIcon from "../../../assets/icons/message.svg";
import samplerIcon from "../../../assets/icons/sampler.svg";
import settingsIcon from "../../../assets/icons/settings.svg";

//help animations draw on this canvas then scale to the card
export const CANVAS_W = 336;
export const CANVAS_H = 224;
export const CURSOR = 22;

//every track of one animation shares one clock
export const loopFor = (seconds: number) =>
  ({
    animationDuration: `${seconds}s`,
    animationIterationCount: "infinite",
    animationTimingFunction: "ease-in-out",
  }) as const;

export const fade = (stops: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(stops).map(([at, opacity]) => [at, { opacity }]),
  );

export const cursorAt = (x: number, y: number, scale = 1, opacity = 0.3) => ({
  transform: [
    { translateX: x - CURSOR / 2 },
    { translateY: y - CURSOR / 2 },
    { scale },
  ],
  opacity,
});

//pressed cursor keyframe
export const cursorDown = (x: number, y: number) => cursorAt(x, y, 0.75, 0.5);

//a tap dips the scale for one keyframe
export const press = (at: number) => ({
  "0%": { transform: [{ scale: 1 }] },
  [`${at - 1}%`]: { transform: [{ scale: 1 }] },
  [`${at}%`]: { transform: [{ scale: 0.94 }] },
  [`${at + 1}%`]: { transform: [{ scale: 1 }] },
  "100%": { transform: [{ scale: 1 }] },
});

//one value switch at a keyframe
export const swap = (
  key: string,
  from: string | number,
  to: string | number,
  at: number,
) => ({
  "0%": { [key]: from },
  [`${at}%`]: { [key]: from },
  [`${at + 1}%`]: { [key]: to },
  "100%": { [key]: to },
});

//bottom sheet rises then drops back
export const slide = (distance: number, openAt: number, closeAt: number) => {
  const y = (translateY: number) => ({ transform: [{ translateY }] });
  return {
    "0%": y(distance),
    [`${openAt}%`]: y(distance),
    [`${openAt + 3}%`]: y(0),
    [`${closeAt}%`]: y(0),
    [`${closeAt + 3}%`]: y(distance),
    "100%": y(distance),
  };
};

export const cursorBase = (Colors: ThemeColors) =>
  ({
    position: "absolute",
    left: 0,
    top: 0,
    width: CURSOR,
    height: CURSOR,
    borderRadius: CURSOR / 2,
    backgroundColor: Colors.textPrimary,
  }) as const;

//card that scales the fixed canvas to its width
export default function HelpAnimationFrame({
  background,
  children,
}: {
  background: string;
  children: ReactNode;
}) {
  const [width, setWidth] = useState(0);

  return (
    <View
      style={[styles.frame, { backgroundColor: background }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 && (
        <View
          style={[
            styles.canvas,
            {
              left: (width - CANVAS_W) / 2,
              top: (width / 1.5 - CANVAS_H) / 2,
              transform: [{ scale: width / CANVAS_W }],
            },
          ]}
        >
          {children}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: "100%",
    aspectRatio: 1.5,
    borderRadius: Radius.xxl,
    overflow: "hidden",
  },
  canvas: {
    position: "absolute",
    width: CANVAS_W,
    height: CANVAS_H,
  },
});

//real top bar scaled from 44 to 30
const BAR_H = 30;
const BAR_SIDE = 11;
const SWITCH_W = 82;
//real icons are 18 in a 44 bar
const BAR_ICON = 12;

//menu and new, chat switch, settings
export function ChatTopBar({
  sampler = false,
  middleOnly = false,
}: {
  sampler?: boolean;
  //sampler before a hub is ready
  middleOnly?: boolean;
}) {
  const bar = useThemedStyles(makeBarStyles);
  const Colors = useColors();
  const icon = (source: IconSource, onPrimary = false) => (
    <View style={bar.slot}>
      <AppIcon
        source={source}
        size={BAR_ICON}
        resizeMode="contain"
        tintColor={onPrimary ? Colors.textOnPrimary : Colors.textPrimary}
      />
    </View>
  );
  const chat = (
    <View style={sampler ? bar.slot : bar.segment}>
      {icon(chatIcon, !sampler)}
    </View>
  );
  const samplerSlot = (
    <View style={sampler ? bar.segment : bar.slot}>
      {icon(samplerIcon, sampler)}
    </View>
  );
  //no new chat button on the sampler
  const leftButtons = sampler ? 1 : 2;
  return (
    <>
      {!middleOnly && (
        <View
          style={[
            bar.pill,
            { left: BAR_SIDE, width: BAR_H * 0.9 * leftButtons },
          ]}
        >
          {icon(moreIcon)}
          {!sampler && icon(addIcon)}
        </View>
      )}
      <View
        style={[
          bar.pill,
          bar.switch,
          { left: (CANVAS_W - SWITCH_W) / 2, width: SWITCH_W },
        ]}
      >
        {chat}
        {samplerSlot}
      </View>
      {!middleOnly && (
        <View
          style={[
            bar.pill,
            { left: CANVAS_W - BAR_SIDE - BAR_H, width: BAR_H },
          ]}
        >
          {icon(settingsIcon)}
        </View>
      )}
    </>
  );
}

const makeBarStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    pill: {
      position: "absolute",
      top: 6,
      height: BAR_H,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
      flexDirection: "row",
      alignItems: "center",
    },
    switch: { paddingHorizontal: 2, gap: 2 },
    slot: { flex: 1, alignItems: "center", justifyContent: "center" },
    segment: {
      flex: 1,
      justifyContent: "center",
      height: 22,
      borderRadius: Radius.xl,
      backgroundColor: Colors.primary,
    },
  });
