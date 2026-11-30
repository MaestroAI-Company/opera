import type { ErrorBoundaryProps } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
    Fonts,
    FontSizes,
    Radius,
    Spacing,
    ThemeColors,
} from "../../../constants/theme";
import { useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import { saveCrash } from "../../services/logging/CrashReporter";
import ActionButton from "../ui/ActionButton";
import Group from "../ui/Group";

import reloadIcon from "../../../assets/icons/reload2.svg";

//render crash reported after reload
export default function CrashScreen({ error, retry }: ErrorBoundaryProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();

  useEffect(() => {
    saveCrash(error);
  }, [error]);

  return (
    <View style={styles.root}>
      <Text style={styles.title}>{t("crashScreen.title")}</Text>
      <Text style={styles.help}>{t("crashScreen.help")}</Text>
      <View style={styles.actions}>
        <Group style={styles.highlightGroup}>
          <ActionButton
            icon={reloadIcon}
            label={t("crashScreen.retry")}
            onPress={retry}
            variant="highlight"
          />
        </Group>
      </View>
    </View>
  );
}

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: Spacing.xxl,
      backgroundColor: Colors.background,
    },
    title: {
      fontFamily: Fonts.display,
      fontSize: FontSizes.displayLg,
      color: Colors.textPrimary,
      textAlign: "center",
      marginBottom: Spacing.md,
    },
    help: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.bodyMd,
      lineHeight: 20,
      color: Colors.textMuted,
      textAlign: "center",
      maxWidth: 420,
      marginBottom: Spacing.xxl2,
    },
    actions: {
      width: 260,
    },
    highlightGroup: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
      borderRadius: Radius.xxl,
    },
  });
