import * as Clipboard from "expo-clipboard";
import { useState } from "react";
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
import { downloadCodeFile } from "../../services/codeDownload";
import ActionButton from "../ui/ActionButton";
import Group from "../ui/Group";
import { CodeContent, codeLanguageName } from "../ui/MarkdownText";
import DrawerSheet, { SheetScrollView } from "./DrawerSheet";

import copyIcon from "../../../assets/icons/copy2.svg";
import downloadIcon from "../../../assets/icons/import2.svg";

const DESKTOP_CARD_WIDTH = 840;

export type PreviewCode = {
  code: string;
  language?: string;
  title?: string;
  incognito?: boolean;
};

type CodePreviewSheetProps = {
  code: PreviewCode | null;
  onClose: () => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//full view of a chat code block
export default function CodePreviewSheet({
  code,
  onClose,
  isLargeScreen = false,
  isDesktop = false,
}: CodePreviewSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  //last code stays during close animation
  const [shown, setShown] = useState<PreviewCode | null>(code);
  const [copied, setCopied] = useState(false);
  if (code && code !== shown) {
    setShown(code);
    setCopied(false);
  }

  const language = codeLanguageName(shown?.language);
  const rows = shown
    ? [
        shown.title
          ? { label: t("codePreview.name"), value: shown.title }
          : null,
        language ? { label: t("codePreview.language"), value: language } : null,
        {
          label: t("codePreview.lines"),
          value: String(shown.code.split("\n").length),
        },
        {
          label: t("codePreview.characters"),
          value: String(shown.code.length),
        },
      ].filter((r): r is { label: string; value: string } => r !== null)
    : [];

  const handleCopy = async () => {
    if (!shown) return;
    await Clipboard.setStringAsync(shown.code);
    setCopied(true);
  };

  const handleDownload = () => {
    if (!shown) return;
    downloadCodeFile(shown.code, shown.language, shown.title).catch(() => {});
  };

  return (
    <DrawerSheet
      visible={!!code}
      onClose={onClose}
      title={shown?.title || shown?.language}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      //sheet may grow up to just under the status bar
      sheetStyle={[
        styles.sheet,
        { maxHeight: windowHeight - insets.top - Spacing.xl2 },
      ]}
      desktopStyle={styles.desktopCard}
    >
      <SheetScrollView contentContainerStyle={styles.content}>
        {shown && (
          <>
            <Group style={styles.infoGroup}>
              <View style={styles.codeContainer}>
                <CodeContent
                  code={shown.code}
                  language={shown.language}
                  incognito={shown.incognito}
                  radius={Radius.xxl}
                />
              </View>
              {rows.map((row) => (
                <ActionButton
                  key={row.label}
                  label={row.label}
                  rightElement={
                    <Text
                      style={styles.infoValue}
                      numberOfLines={1}
                      ellipsizeMode="middle"
                    >
                      {row.value}
                    </Text>
                  }
                />
              ))}
            </Group>
            <View style={styles.buttonCard}>
              <Group>
                <ActionButton
                  icon={copyIcon}
                  label={copied ? t("chat.copied") : t("common.copy")}
                  onPress={handleCopy}
                />
                <ActionButton
                  icon={downloadIcon}
                  label={t("common.download")}
                  onPress={handleDownload}
                />
              </Group>
            </View>
          </>
        )}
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
    codeContainer: {
      padding: Spacing.md,
    },
    infoGroup: {
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
    },
    buttonCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      padding: Spacing.md,
    },
    //label takes the rest of the row
    infoValue: {
      flexShrink: 1,
      maxWidth: "60%",
      textAlign: "right",
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      fontSize: FontSizes.label,
    },
  });
