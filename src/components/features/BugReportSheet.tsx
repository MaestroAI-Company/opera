import * as Clipboard from "expo-clipboard";
import { useCallback, useEffect, useState } from "react";
import { Keyboard, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
    Fonts,
    FontSizes,
    Radius,
    Spacing,
    ThemeColors,
} from "../../../constants/theme";
import { useBugReport } from "../../hooks/useBugReport";
import { useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import { getHubLabel } from "../../services/ai/providers/sources";
import type { Crash } from "../../services/logging/CrashReporter";
import { REPORT_AREAS } from "../../services/logging/ReportContext";
import ActionButton from "../ui/ActionButton";
import Checkbox from "../ui/Checkbox";
import Group from "../ui/Group";
import NotificationModal, { ModalButton } from "../ui/NotificationModal";
import Selector from "../ui/Selector";
import TextInputField from "../ui/TextInputField";
import DrawerSheet, {
  DESKTOP_SHEET_WIDTH,
  SheetScrollView,
} from "./DrawerSheet";

import copyIcon from "../../../assets/icons/copy2.svg";
import deleteIcon from "../../../assets/icons/delete2.svg";
import penPlaceholderIcon from "../../../assets/icons/edit2.svg";
import githubIcon from "../../../assets/icons/github.svg";
import previewIcon from "../../../assets/icons/visibility2.svg";

type BugReportSheetProps = {
  visible: boolean;
  onClose: () => void;
  crash?: Crash | null;
  screenshot?: string | null;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
  //raises the keyboard when the sheet opens
  autoFocus?: boolean;
};

//opens on shake or after crash
export default function BugReportSheet({
  visible,
  onClose,
  crash = null,
  screenshot = null,
  isLargeScreen = false,
  isDesktop = false,
  autoFocus = false,
}: BugReportSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const [alertVisible, setAlertVisible] = useState(false);
  const [alertConfig, setAlertConfig] = useState<{
    title: string;
    message: string;
    buttons?: ModalButton[];
  }>({ title: "", message: "" });
  const [previewVisible, setPreviewVisible] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const notify = useCallback(
    (title: string, message: string, buttons?: ModalButton[]) => {
      setAlertConfig({ title, message, buttons });
      setAlertVisible(true);
    },
    [],
  );

  const report = useBugReport(notify);
  const { reset } = report;

  useEffect(() => {
    if (visible) reset(crash, screenshot);
  }, [visible, crash, screenshot, reset]);

  //close stacked preview together with report
  const handleClose = () => {
    setPreviewVisible(false);
    onClose();
  };

  const openPreview = () => {
    Keyboard.dismiss();
    setPreviewVisible(true);
  };

  const confirmDelete = () =>
    notify(t("bugReport.deleteConfirm.title"), t("bugReport.deleteConfirm.message"), [
      { text: t("common.cancel"), onPress: () => setAlertVisible(false), style: "secondary" },
      {
        text: t("common.delete"),
        style: "danger",
        onPress: () => {
          setAlertVisible(false);
          report.deleteCrash(handleClose);
        },
      },
    ]);

  const areaOptions = REPORT_AREAS.map((id) => ({
    id,
    label: t(`bugReport.area.${id}` as const),
  }));

  const crashTime = crash
    ? new Date(crash.at).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "";

  const renderInfoRow = (label: string, value: string) => (
    <ActionButton
      label={label}
      rightElement={
        <Text style={styles.infoValue} numberOfLines={1} ellipsizeMode="tail">
          {value}
        </Text>
      }
    />
  );

  const renderForm = () => (
    <>
      <View style={styles.sheetCard}>
        {crash ? (
          <View style={styles.settingRowVertical}>
            <Text style={styles.settingLabel}>{t("bugReport.crashTitle")}</Text>
            <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
              {t("bugReport.crashHelp")}
            </Text>
            <Group style={styles.infoGroup}>
              {renderInfoRow(t("bugReport.crashError"), crash.message)}
              {renderInfoRow(t("bugReport.crashWhen"), crashTime)}
              {crash.version &&
                renderInfoRow(t("bugReport.crashVersion"), crash.version)}
            </Group>
          </View>
        ) : (
          <Text style={[styles.settingLabel, styles.titleRow]}>
            {t("bugReport.title")}
          </Text>
        )}

        <View style={styles.settingRowVertical}>
          <Text style={styles.settingLabel}>{t("bugReport.area")}</Text>
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {t("bugReport.areaHelp")}
          </Text>
          <Group>
            <Selector
              options={areaOptions}
              selectedValue={report.area}
              onSelect={(v) => report.setArea(v as typeof report.area)}
              title={t("bugReport.area")}
              fullWidth
              scrollable={false}
            />
          </Group>
        </View>

        <View style={[styles.settingRowVertical, crash && { marginBottom: 0 }]}>
          <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
            {t("bugReport.goal")}
          </Text>
          <Group>
            <TextInputField
              icon={penPlaceholderIcon}
              placeholder={t("bugReport.goalPlaceholder")}
              value={report.goal}
              onChangeText={report.setGoal}
              variant="large"
              autoFocus={autoFocus}
            />
          </Group>
        </View>

        {/* a crash already says what happened */}
        {!crash && (
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("bugReport.happened")}
            </Text>
            <Group>
              <TextInputField
                icon={penPlaceholderIcon}
                placeholder={t("bugReport.happenedPlaceholder")}
                value={report.happened}
                onChangeText={report.setHappened}
                variant="large"
              />
            </Group>
          </View>
        )}
      </View>

      <View style={styles.sheetCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          <Text style={styles.settingLabel}>{t("bugReport.shared")}</Text>
          <Text style={styles.helpText}>{t("bugReport.sharedHelp")}</Text>
          <View style={styles.toggleRow}>
            <Checkbox
              label={t("bugReport.attachLogs", { count: report.logCount })}
              checked={report.attachLogs}
              onToggle={report.setAttachLogs}
              labelFirst
              style={styles.checkboxRow}
            />
          </View>
          {report.hubLogCount > 0 && (
            <View style={styles.toggleRow}>
              <Checkbox
                label={t("bugReport.attachHubLogs", {
                  count: report.hubLogCount,
                  hub: getHubLabel(),
                })}
                checked={report.attachHubLogs}
                onToggle={report.setAttachHubLogs}
                labelFirst
                style={styles.checkboxRow}
              />
            </View>
          )}
          <View style={styles.toggleRow}>
            <Checkbox
              label={t("bugReport.attachContext")}
              checked={report.attachContext}
              onToggle={report.setAttachContext}
              labelFirst
              style={styles.checkboxRow}
            />
          </View>
          {screenshot && (
            <View style={styles.toggleRow}>
              <Checkbox
                label={t("bugReport.attachScreenshot")}
                checked={report.screenshot !== null}
                onToggle={(v) => report.setScreenshot(v ? screenshot : null)}
                labelFirst
                style={styles.checkboxRow}
              />
            </View>
          )}
          {report.screenshot && (
            <Text style={styles.helpText}>{t("bugReport.screenshotHelp")}</Text>
          )}
          <Group style={styles.previewGroup}>
            <ActionButton
              icon={previewIcon}
              label={t("bugReport.preview")}
              onPress={openPreview}
            />
          </Group>
        </View>
      </View>

      <View style={styles.sheetCard}>
        <Text style={[styles.helpText, styles.consent]}>
          {t("bugReport.consent")}
        </Text>
        <Group
          style={[
            styles.highlightGroup,
            !report.canSend && styles.highlightGroupDisabled,
          ]}
        >
          <ActionButton
            icon={githubIcon}
            label={t("bugReport.send")}
            onPress={() => report.send(handleClose)}
            variant="highlight"
            disabled={!report.canSend}
          />
        </Group>
      </View>

      {/* user can drop the saved error */}
      {crash && (
        <Group style={styles.actionsGroup}>
          <ActionButton
            icon={deleteIcon}
            label={t("bugReport.deleteCrash")}
            onPress={confirmDelete}
          />
        </Group>
      )}
    </>
  );

  const renderPreview = () => (
    <View style={styles.sheetCard}>
      <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
        <Text style={styles.settingLabel}>{t("bugReport.previewTitle")}</Text>
        <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
          {t("bugReport.previewHelp")}
        </Text>
        <Group style={styles.groupSpacingTight}>
          <Text style={styles.previewText} selectable>
            {report.preview}
          </Text>
        </Group>
        <Group>
          <ActionButton
            icon={copyIcon}
            label={t("bugReport.copy")}
            onPress={() => Clipboard.setStringAsync(report.preview)}
          />
        </Group>
      </View>
    </View>
  );

  return (
    <>
      <DrawerSheet
        visible={visible}
        onClose={handleClose}
        mode="overlay"
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
        handleContainerStyle={styles.sheetHandleContainer}
        avoidKeyboard
        sheetStyle={[
          styles.sheet,
          { maxHeight: windowHeight - insets.top - Spacing.xl2 },
        ]}
        desktopStyle={styles.desktopCard}
      >
        <SheetScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {renderForm()}
        </SheetScrollView>
      </DrawerSheet>

      <DrawerSheet
        visible={previewVisible}
        onClose={() => setPreviewVisible(false)}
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
          {renderPreview()}
        </SheetScrollView>
      </DrawerSheet>

      <NotificationModal
        visible={alertVisible}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={alertConfig.buttons}
        onClose={() => setAlertVisible(false)}
      />
    </>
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
      width: DESKTOP_SHEET_WIDTH,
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
    settingRowVertical: {
      marginBottom: Spacing.xxl,
    },
    settingLabel: {
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
      fontFamily: Fonts.mono,
      paddingTop: Spacing.xs,
      paddingHorizontal: Spacing.md,
    },
    titleRow: {
      marginBottom: Spacing.xxl,
    },
    helpText: {
      fontSize: FontSizes.bodyMd,
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      marginTop: Spacing.xs,
      lineHeight: 20,
      paddingHorizontal: Spacing.md,
    },
    infoGroup: {
      borderWidth: 0,
    },
    infoValue: {
      flexShrink: 1,
      maxWidth: "60%",
      textAlign: "right",
      color: Colors.textMuted,
      fontFamily: Fonts.mono,
      fontSize: FontSizes.label,
    },
    toggleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: Spacing.md,
      paddingHorizontal: Spacing.md,
    },
    checkboxRow: {
      flex: 1,
      justifyContent: "space-between",
    },
    previewGroup: {
      marginTop: Spacing.lg2,
    },
    consent: {
      marginTop: 0,
      marginBottom: Spacing.md,
    },
    highlightGroup: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    highlightGroupDisabled: {
      opacity: 0.5,
    },
    actionsGroup: {
      borderWidth: 0,
      borderRadius: Radius.xxl + Spacing.md,
    },
    groupSpacingTight: {
      marginBottom: Spacing.lg2,
    },
    previewText: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.code,
      lineHeight: 18,
      color: Colors.textSecondary,
      padding: Spacing.lg2,
    },
  });
