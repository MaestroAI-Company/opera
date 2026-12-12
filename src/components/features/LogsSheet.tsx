import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
    Fonts,
    FontSizes,
    Radius,
    Spacing,
    ThemeColors,
} from "../../../constants/theme";
import { useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import { hubErrorText } from "../../services/hub/SamplerHubService";
import { exportLogs } from "../../services/logging/exportLogs";
import ActionButton from "../ui/ActionButton";
import Group from "../ui/Group";
import DrawerSheet, { SheetScrollView } from "./DrawerSheet";

import copyIcon from "../../../assets/icons/copy2.svg";
import exportIcon from "../../../assets/icons/export2.svg";

const DESKTOP_CARD_WIDTH = 720;

//the export keeps every line
const SHOWN_LINES = 200;

export type LogsContent = { header: string; lines: string[] };

type LogsSheetProps = {
  visible: boolean;
  onClose: () => void;
  title: string;
  load: () => Promise<LogsContent>;
  fileName: string;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//opera or hub recent lines
export default function LogsSheet({
  visible,
  onClose,
  title,
  load,
  fileName,
  isLargeScreen = false,
  isDesktop = false,
}: LogsSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [content, setContent] = useState<LogsContent | null>(null);
  const [error, setError] = useState<string | null>(null);
  //parent rebuilds loader each render
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });

  useEffect(() => {
    if (!visible) return;
    let live = true;
    loader
      .current()
      .then((result) => live && setContent(result))
      .catch((e) => live && setError(hubErrorText(e)));
    //the next opening starts empty
    return () => {
      live = false;
      setContent(null);
      setError(null);
    };
  }, [visible]);

  const shown = content?.lines.slice(-SHOWN_LINES) ?? [];
  const text = shown.length ? shown.join("\n") : t("logs.empty");
  const help = error ?? (content ? t("logs.sheetHelp", { count: shown.length }) : t("logs.loading"));

  return (
    <DrawerSheet
      visible={visible}
      onClose={onClose}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      sheetStyle={[
        styles.sheet,
        { maxHeight: windowHeight - insets.top - Spacing.xl2 },
      ]}
      desktopStyle={styles.desktopCard}
    >
      <SheetScrollView contentContainerStyle={styles.content}>
        <View style={styles.sheetCard}>
          <Text style={styles.settingLabel}>{title}</Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {help}
          </Text>
          {content && (
            <Group style={styles.groupSpacingTight}>
              <Text style={styles.previewText} selectable>
                {text}
              </Text>
            </Group>
          )}
          <Group style={!content && styles.groupDisabled}>
            <ActionButton
              icon={copyIcon}
              label={t("common.copy")}
              disabled={!content}
              onPress={() => Clipboard.setStringAsync(text)}
            />
            <ActionButton
              icon={exportIcon}
              label={t("logs.export")}
              disabled={!content}
              onPress={() =>
                content && exportLogs(content.header, content.lines, fileName)
              }
            />
          </Group>
        </View>
      </SheetScrollView>
    </DrawerSheet>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    sheet: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: Colors.groupedBackground,
      borderTopLeftRadius: Radius.huge2,
      borderTopRightRadius: Radius.huge2,
      paddingTop: Spacing.lg2,
      overflow: "hidden",
    },
    desktopCard: {
      width: DESKTOP_CARD_WIDTH,
    },
    sheetHandleContainer: {
      //floats so top edge matches sides
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: Spacing.lg2,
      alignItems: "center",
      justifyContent: "center",
    },
    content: {
      paddingHorizontal: Spacing.lg2,
      gap: Spacing.xxl2,
    },
    sheetCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      padding: Spacing.md,
    },
    settingLabel: {
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
      fontFamily: Fonts.mono,
      paddingTop: Spacing.xs,
      paddingHorizontal: Spacing.md,
    },
    helpText: {
      fontSize: FontSizes.bodyMd,
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      marginTop: Spacing.xs,
      lineHeight: 20,
      paddingHorizontal: Spacing.md,
    },
    groupSpacingTight: {
      marginBottom: Spacing.lg2,
    },
    groupDisabled: {
      opacity: 0.5,
    },
    previewText: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.code,
      lineHeight: 18,
      color: Colors.textSecondary,
      padding: Spacing.lg2,
    },
  });
