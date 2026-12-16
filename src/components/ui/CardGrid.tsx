import { vibrate } from "@/services/haptics";
import { useState } from "react";
import {
    Image,
    ImageSourcePropType,
    LayoutChangeEvent,
    Pressable,
    StyleProp,
    StyleSheet,
    Text,
    View,
    ViewStyle,
} from "react-native";
import {
    FontSizes,
    Fonts,
    Radius,
    Spacing,
    ThemeColors,
} from "../../../constants/theme";
import { useResponsive } from "../../hooks/useResponsive";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import AppIcon, { IconSource } from "./AppIcon";
import Skeleton, { ProgressFill } from "./Skeleton";
import { pressStyle } from "./pressStyle";

export type GridCard = {
  key: string;
  title: string;
  status?: string;
  icon?: IconSource;
  //raster model avatar, takes precedence over icon
  avatarUri?: string | null;
  //local raster avatar, takes precedence over icon
  avatar?: ImageSourcePropType;
  //small mark left of the title
  badge?: IconSource;
  error?: boolean;
  //0 to 1, the card itself fills with the primary color
  progress?: number;
  //red tile of a picked choice
  selected?: boolean;
  disabled?: boolean;
  //green status when on, muted card when off
  active?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
};

type CardGridProps = {
  cards: GridCard[];
  //more than two columns on wide pages
  minCardWidth?: number;
  maxColumns?: number;
  //side of the card icon, 32 by default
  iconSize?: number;
  style?: StyleProp<ViewStyle>;
};

function useCardGridLayout(minCardWidth?: number, maxColumns?: number) {
  const { isMobile } = useResponsive();
  const [width, setWidth] = useState(0);

  const computedColumns = isMobile
    ? 1
    : minCardWidth
      ? Math.max(
          2,
          Math.floor((width + Spacing.md) / (minCardWidth + Spacing.md)),
        )
      : 2;
  const columns = maxColumns
    ? Math.min(maxColumns, computedColumns)
    : computedColumns;
  //prevent wrapping subpixel overflow
  const cardWidth =
    columns === 1
      ? ("100%" as const)
      : width > 0
        ? Math.floor((width - Spacing.md * (columns - 1)) / columns) - 1
        : ("47%" as const);

  const onLayout = (e: LayoutChangeEvent) => {
    const measured = e.nativeEvent.layout.width;
    if (measured > 0 && measured !== width) setWidth(measured);
  };

  return { columns, cardWidth, onLayout };
}

export function CardGridSkeleton({
  count,
  minCardWidth,
  maxColumns,
  style,
}: Pick<CardGridProps, "minCardWidth" | "maxColumns" | "style"> & {
  count: number;
}) {
  const styles = useThemedStyles(makeStyles);
  const { columns, cardWidth, onLayout } = useCardGridLayout(
    minCardWidth,
    maxColumns,
  );

  return (
    <View style={[styles.grid, style]} onLayout={onLayout}>
      {Array.from({ length: count }, (_, index) => {
        //a lone last card takes the row
        const lone = count % columns === 1 && index === count - 1;
        return (
          <Skeleton
            key={index}
            width={cardWidth}
            height={lone ? 70 : 68}
            borderRadius={Radius.xxl}
            style={styles.skeletonCard}
          />
        );
      })}
    </View>
  );
}

//framed tiles of the items a user added or installed
export default function CardGrid({
  cards,
  minCardWidth,
  maxColumns,
  iconSize,
  style,
}: CardGridProps) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useColors();
  const { columns, cardWidth, onLayout } = useCardGridLayout(
    minCardWidth,
    maxColumns,
  );

  return (
    <View style={[styles.grid, style]} onLayout={onLayout}>
      {cards.map((card, index) => {
        //a lone last card takes the row
        const lone = cards.length % columns === 1 && index === cards.length - 1;
        return (
          <Pressable
            key={card.key}
            disabled={card.disabled || !card.onPress}
            style={pressStyle(
              [
                styles.card,
                { width: cardWidth, flexGrow: 1 },
                lone && styles.cardWide,
                card.selected && styles.cardSelected,
              ],
              card.selected ? "primary" : "surface",
            )}
            onPress={() => {
              vibrate(8);
              card.onPress?.();
            }}
            onLongPress={
              card.onLongPress &&
              (() => {
                vibrate(8);
                card.onLongPress?.();
              })
            }
          >
            {card.progress !== undefined && (
              <ProgressFill progress={card.progress} />
            )}
            {card.avatar || card.avatarUri ? (
              <View
                style={[
                  styles.avatarBox,
                  iconSize !== undefined && {
                    width: iconSize,
                    height: iconSize,
                  },
                ]}
              >
                <Image
                  source={card.avatar ?? { uri: card.avatarUri! }}
                  style={styles.avatar}
                  resizeMode="cover"
                />
              </View>
            ) : (
              card.icon && (
                <AppIcon
                  source={card.icon}
                  style={[
                    styles.icon,
                    iconSize !== undefined && {
                      width: iconSize,
                      height: iconSize,
                    },
                  ]}
                  tintColor={
                    card.active === false
                      ? Colors.textMuted
                      : Colors.textPrimary
                  }
                />
              )
            )}
            <View style={styles.textCol}>
              <View
                style={[
                  styles.titleRow,
                  !!card.status && styles.titleRowWithStatus,
                ]}
              >
                {card.badge && (
                  <AppIcon
                    source={card.badge}
                    style={styles.badge}
                    tintColor={Colors.textMuted}
                  />
                )}
                <Text
                  style={[
                    styles.title,
                    card.active === false && styles.muted,
                    card.selected && styles.titleSelected,
                  ]}
                  numberOfLines={1}
                >
                  {card.title}
                </Text>
              </View>
              {!!card.status && (
                <Text
                  style={[
                    styles.status,
                    card.active === true && styles.statusActive,
                    card.active === false && styles.muted,
                    card.error && styles.error,
                    card.selected && styles.titleSelected,
                  ]}
                  numberOfLines={1}
                >
                  {card.status}
                </Text>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: Spacing.md,
    },
    skeletonCard: {
      flexGrow: 1,
    },
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.xl2,
      borderWidth: 0,
      borderRadius: Radius.xxl,
      backgroundColor: Colors.surface,
      paddingHorizontal: Spacing.lg2,
      paddingVertical: Spacing.lg,
      minHeight: 68,
      overflow: "hidden",
    },
    cardWide: {
      minHeight: 70,
    },
    cardSelected: {
      backgroundColor: Colors.primary,
    },
    titleSelected: {
      color: Colors.textOnPrimary,
    },
    icon: {
      width: 32,
      height: 32,
    },
    avatarBox: {
      width: 40,
      height: 40,
      borderRadius: Radius.xxl,
      overflow: "hidden",
    },
    avatar: {
      width: "100%",
      height: "100%",
      borderRadius: Radius.xxl,
    },
    textCol: {
      flex: 1,
      minWidth: 0,
      justifyContent: "center",
    },
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-start",
      gap: Spacing.sm,
      maxWidth: "100%",
    },
    titleRowWithStatus: {
      marginBottom: Spacing.xs,
    },
    badge: {
      width: 14,
      height: 14,
    },
    title: {
      flexShrink: 1,
      fontFamily: Fonts.mono,
      fontSize: FontSizes.body,
      lineHeight: 18,
      color: Colors.textPrimary,
      textAlign: "left",
    },
    status: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.textSecondary,
      textAlign: "left",
    },
    error: {
      color: Colors.error,
    },
    statusActive: {
      color: Colors.success,
    },
    muted: {
      color: Colors.textMuted,
    },
  });
