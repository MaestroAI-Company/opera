import { useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Fonts, FontSizes, Radius, Spacing, ThemeColors } from "../../../constants/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import { LIVE_PROMPT_TAG, STANDBY_PROMPT_TAG } from "../../services/ai/generation/chatGeneration";
import type { ToolCall } from "../../services/ai/tools/ITool";
import { MessageMetrics } from "../../services/db/DatabaseService";
import ActionButton from "../ui/ActionButton";
import Group from "../ui/Group";
import { describeToolCall } from "../ui/MarkdownText";
import DrawerSheet, { SheetScrollView } from "./DrawerSheet";

const DESKTOP_CARD_WIDTH = 560;

const REFLECTION_KEYS = {
  none: "reflection.none",
  low: "reflection.low",
  high: "reflection.high",
} as const;

export type PreviewDetails = { model?: string; metrics?: MessageMetrics; thinkingText: string; toolCalls: ToolCall[] };

type MessageDetailsSheetProps = {
  details: PreviewDetails | null;
  onClose: () => void;
  showAdvanced?: boolean;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//technical details of an assistant reply
export default function MessageDetailsSheet({ details, onClose, showAdvanced = false, isLargeScreen = false, isDesktop = false }: MessageDetailsSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  //last details stay during close animation
  const [shown, setShown] = useState<PreviewDetails | null>(details);
  if (details && details !== shown) setShown(details);

  const metrics = shown?.metrics;
  const thinking = metrics?.thinking;
  const reflectionKey = thinking && thinking in REFLECTION_KEYS ? REFLECTION_KEYS[thinking as keyof typeof REFLECTION_KEYS] : null;
  const rows = [
    shown?.model ? { label: t("messageDetails.model"), value: shown.model } : null,
    metrics?.timeSec != null ? { label: t("messageDetails.time"), value: `${metrics.timeSec.toFixed(1)}s` } : null,
    showAdvanced && metrics?.ttftSec != null ? { label: t("messageDetails.ttft"), value: `${metrics.ttftSec.toFixed(1)}s` } : null,
    showAdvanced && metrics?.tokens != null ? { label: t("messageDetails.tokens"), value: String(metrics.tokens) } : null,
    showAdvanced && metrics?.tokensPerSec != null ? { label: t("messageDetails.speed"), value: metrics.tokensPerSec.toFixed(1) } : null,
    showAdvanced && metrics?.systemPrompt ? { label: t("messageDetails.prompt"), value: metrics.systemPrompt } : null,
    thinking ? { label: t("messageDetails.thinking"), value: reflectionKey ? t(reflectionKey) : thinking } : null,
  ].filter((r): r is { label: string; value: string } => r !== null);
  //reasoning only when the model was asked to think
  const reasoning = showAdvanced && thinking !== "none" ? shown?.thinkingText ?? "" : "";
  //rows are truncated so errors get their own block
  const error = metrics?.error ?? "";

  return (
    <DrawerSheet
      visible={!!details}
      onClose={onClose}
      title={t("common.details")}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      //sheet may grow up to just under the status bar
      sheetStyle={[styles.sheet, { maxHeight: windowHeight - insets.top - Spacing.xl2 }]}
      desktopStyle={styles.desktopCard}
    >
      <SheetScrollView contentContainerStyle={styles.content}>
        {shown && (
          <>
            {rows.length > 0 && (
              <View>
                <Group style={styles.infoGroup}>
                  {rows.map(row => (
                    <ActionButton
                      key={row.label}
                      label={row.label}
                      rightElement={<Text style={styles.infoValue} numberOfLines={1} ellipsizeMode="middle">{row.value}</Text>}
                    />
                  ))}
                </Group>
                {showAdvanced && !!metrics?.systemPrompt?.endsWith(STANDBY_PROMPT_TAG) && (
                  <Text style={styles.helpText}>{t("messageDetails.standbyNote")}</Text>
                )}
                {showAdvanced && !!metrics?.systemPrompt?.endsWith(LIVE_PROMPT_TAG) && (
                  <Text style={styles.helpText}>{t("messageDetails.liveNote")}</Text>
                )}
              </View>
            )}
            {!!error && (
              <View style={styles.card}>
                <Text style={styles.cardLabel}>{t("messageDetails.error")}</Text>
                <Text style={styles.errorText} selectable={true}>{error}</Text>
              </View>
            )}
            {showAdvanced && shown.toolCalls.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.cardLabel}>{t("messageDetails.tools")}</Text>
                {shown.toolCalls.map((call, i) => (
                  <View key={i} style={styles.toolRow}>
                    <Text style={styles.toolName}>{`${i + 1}. ${describeToolCall(call).name}`}</Text>
                    {Object.keys(call.function.arguments).length > 0 && (
                      <Text style={styles.toolArgs} selectable={true}>
                        {Object.entries(call.function.arguments)
                          .map(([key, value]) => `${key}: ${[value].flat().map(v => typeof v === "string" ? v : JSON.stringify(v)).join(", ")}`)
                          .join("\n")}
                      </Text>
                    )}
                  </View>
                ))}
              </View>
            )}
            {!!reasoning && (
              <View style={styles.card}>
                <Text style={styles.cardLabel}>{t("messageDetails.reasoning")}</Text>
                <Text style={styles.reasoningText} selectable={true}>{reasoning}</Text>
              </View>
            )}
          </>
        )}
      </SheetScrollView>
    </DrawerSheet>
  );
}

const makeStyles = (Colors: ThemeColors) => StyleSheet.create({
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
  infoGroup: {
    borderRadius: Radius.xxl + Spacing.md,
    borderWidth: 0,
  },
  helpText: {
    fontFamily: Fonts.body,
    fontSize: FontSizes.bodyMd,
    color: Colors.textMuted,
    lineHeight: 20,
    paddingHorizontal: Spacing.md,
    marginTop: Spacing.md,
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
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xxl + Spacing.md,
    padding: Spacing.md,
  },
  cardLabel: {
    fontSize: FontSizes.body,
    color: Colors.textPrimary,
    fontFamily: Fonts.mono,
    paddingTop: Spacing.xs,
    paddingHorizontal: Spacing.md,
  },
  toolRow: {
    marginTop: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.xs,
    gap: Spacing.xs2,
  },
  toolName: {
    fontSize: FontSizes.bodyMd,
    color: Colors.textSecondary,
    fontFamily: Fonts.mono,
  },
  toolArgs: {
    fontSize: FontSizes.label,
    color: Colors.textMuted,
    fontFamily: Fonts.body,
    lineHeight: 18,
  },
  reasoningText: {
    fontSize: FontSizes.bodyMd,
    color: Colors.textMuted,
    fontFamily: Fonts.body,
    marginTop: Spacing.xs,
    lineHeight: 20,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.xs,
  },
  errorText: {
    fontSize: FontSizes.bodyMd,
    color: Colors.error,
    fontFamily: Fonts.mono,
    marginTop: Spacing.xs,
    lineHeight: 20,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.xs,
  },
});
