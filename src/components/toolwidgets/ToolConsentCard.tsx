import { useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Fonts, FontSizes, Radius, Spacing, ThemeColors } from '../../../constants/theme';
import { useColors, useIsDark, useThemedStyles } from '../../hooks/useTheme';
import { useT } from '../../i18n';
import { ToolConsent } from '../../services/ai/tools/ToolConsent';
import { pressStyle } from '../ui/pressStyle';
import { buzzPress } from "../ui/buzzPress";

//inline approval for a waiting tool
export default function ToolConsentCard({ data, incognito }: { data: { id: string }; incognito?: boolean }) {
  const Colors = useColors();
  const isDark = useIsDark();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const status = useSyncExternalStore(
    listener => ToolConsent.subscribe(listener),
    () => ToolConsent.status(data.id),
  );
  const prompt = ToolConsent.get(data.id);

  //answered cards leave the reply
  if (status === 'answered') return null;

  const cardBg = isDark ? Colors.responseSurface : Colors.surface;
  const titleColor = isDark ? Colors.responseTextStrong : Colors.textPrimary;
  const bodyColor = isDark ? Colors.responseText : Colors.textSecondary;

  //the turn died with the app
  if (!prompt) {
    return (
      <View style={[styles.card, { backgroundColor: cardBg }]}>
        <View style={styles.textBlock}>
          <Text style={[styles.message, { color: bodyColor }]}>{t('tools.consent.expired')}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: cardBg }]}>
      <View style={styles.textBlock}>
        <Text style={[styles.title, { color: titleColor }]}>{t(prompt.title, prompt.params)}</Text>
        <Text style={[styles.message, { color: bodyColor }]}>{t(prompt.message, prompt.params)}</Text>
      </View>
      <View style={styles.actionRow}>
        <Pressable
          onPress={buzzPress(() => ToolConsent.answer(data.id, 'deny'))}
          style={pressStyle(styles.buttonSecondary, 'surface')}
        >
          <Text style={[styles.buttonText, { color: titleColor }]}>{t('tools.consent.decline')}</Text>
        </Pressable>
        {!!prompt.always && (
          <Pressable
            onPress={buzzPress(() => ToolConsent.answer(data.id, 'always'))}
            style={pressStyle(styles.buttonSecondary, 'surface')}
          >
            <Text style={[styles.buttonText, { color: titleColor }]}>{t(prompt.always)}</Text>
          </Pressable>
        )}
        <Pressable
          onPress={buzzPress(() => ToolConsent.answer(data.id, 'allow'))}
          style={pressStyle(
            [styles.buttonPrimary, incognito && { backgroundColor: Colors.incognito }],
            {
              backgroundColor: incognito ? Colors.incognitoBright : Colors.primaryBright,
              borderColor: incognito ? Colors.incognitoBright : Colors.primaryBright,
            },
          )}
        >
          <Text style={[styles.buttonText, { color: Colors.textOnPrimary }]}>{t('tools.consent.allow')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

//widget inset keeps button corners concentric
const INSET = Radius.window - Radius.xxl;

//shared frame with remote images
const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      borderRadius: Radius.window,
      padding: INSET,
      marginVertical: Spacing.md,
      overflow: 'hidden',
    },
    textBlock: {
      gap: Spacing.lg2,
      paddingHorizontal: Spacing.md,
      paddingTop: Spacing.md,
      paddingBottom: Spacing.xl2,
    },
    title: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.lg,
      letterSpacing: 0.5,
      textAlign: 'center',
    },
    message: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      lineHeight: 18,
    },
    actionRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: INSET,
    },
    buttonSecondary: {
      flexGrow: 1,
      paddingVertical: Spacing.md,
      paddingHorizontal: Spacing.xl,
      borderRadius: Radius.xxl,
      borderWidth: 2,
      borderColor: Colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 40,
    },
    buttonPrimary: {
      flexGrow: 1,
      paddingVertical: Spacing.md,
      paddingHorizontal: Spacing.xl,
      borderRadius: Radius.xxl,
      borderWidth: 2,
      borderColor: Colors.borderOnPrimary,
      backgroundColor: Colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 40,
    },
    buttonText: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.label,
    },
  });
