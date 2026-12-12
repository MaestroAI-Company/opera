import { useRef, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { getLocale, useT } from "../../i18n";
import { Conversation } from "../../services/db/DatabaseService";
import ActionButton from "../ui/ActionButton";
import AutoWidthInput from "../ui/AutoWidthInput";
import Group from "../ui/Group";
import IconButton from "../ui/IconButton";
import NotificationModal from "../ui/NotificationModal";
import DrawerSheet, { SheetScrollView } from "./DrawerSheet";

import activateIcon from "../../../assets/icons/check2.svg";
import deleteIcon from "../../../assets/icons/delete2.svg";
import editIcon from "../../../assets/icons/edit2.svg";
import pinIcon from "../../../assets/icons/pin2.svg";
import shareIcon from "../../../assets/icons/share2.svg";
import unpinIcon from "../../../assets/icons/unpin2.svg";

const DESKTOP_OPTIONS_WIDTH = 560;

type ConversationOptionsSheetProps = {
  conversation: Conversation | null;
  onClose: () => void;
  onRenameConversation?: (id: string, name: string) => void | Promise<void>;
  onDeleteConversation?: (id: string) => void;
  onTogglePinConversation?: (id: string, pinned: boolean) => void;
  onShareConversation?: (conv: Conversation) => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//details and actions for the selected discussion
export default function ConversationOptionsSheet({
  conversation,
  onClose,
  onRenameConversation,
  onDeleteConversation,
  onTogglePinConversation,
  onShareConversation,
  isLargeScreen = false,
  isDesktop = false,
}: ConversationOptionsSheetProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  //last conversation stays during close animation
  const [shown, setShown] = useState<Conversation | null>(conversation);
  if (conversation && conversation !== shown) setShown(conversation);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(conversation?.name ?? "");
  const [nameWidth, setNameWidth] = useState(0);
  //blur saves before the button press lands
  const blurSavedAt = useRef(0);

  const [prevConvId, setPrevConvId] = useState(conversation?.id);
  const [wasOpen, setWasOpen] = useState(!!conversation);
  if (conversation?.id !== prevConvId || (!!conversation && !wasOpen)) {
    setPrevConvId(conversation?.id);
    setWasOpen(!!conversation);
    setEditing(false);
    setDraft(conversation?.name ?? "");
  } else if (!!conversation !== wasOpen) {
    setWasOpen(!!conversation);
  }

  const handleClose = () => {
    setDeleteConfirmId(null);
    setEditing(false);
    onClose();
  };

  const saveName = () => {
    if (!shown) return;
    const trimmed = draft.trim();
    if (!trimmed || trimmed === shown.name.trim()) {
      setDraft(shown.name);
      setEditing(false);
      return;
    }
    onRenameConversation?.(shown.id, trimmed);
    setEditing(false);
  };

  const formattedDate = shown
    ? new Intl.DateTimeFormat(getLocale(), {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(shown.updatedAt))
    : "";

  return (
    <DrawerSheet
      visible={!!conversation}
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
      desktopStyle={styles.optionsDesktopCard}
    >
      <SheetScrollView
        contentContainerStyle={styles.sheetContent}
        keyboardShouldPersistTaps="handled"
      >
        {shown && (
          <>
            <View style={styles.optionsHeader}>
              <View style={styles.optionsHeaderNameRow}>
                {onRenameConversation && (
                  <IconButton
                    icon={editing ? activateIcon : editIcon}
                    label={
                      editing
                        ? t("settings.hub.renameSave")
                        : t("hubDevice.rename")
                    }
                    size={18}
                    containerSize={32}
                    tintColor={Colors.textPrimary}
                    onPress={() => {
                      if (Date.now() - blurSavedAt.current < 300) return;
                      if (editing) saveName();
                      else {
                        setDraft(shown.name);
                        setEditing(true);
                      }
                    }}
                  />
                )}
                <View style={styles.optionsHeaderNameWrap}>
                  {onRenameConversation && editing ? (
                    <AutoWidthInput
                      initialWidth={nameWidth}
                      style={[
                        styles.optionsHeaderName,
                        styles.optionsHeaderInput,
                      ]}
                      value={draft}
                      onChangeText={setDraft}
                      onBlur={() => {
                        blurSavedAt.current = Date.now();
                        saveName();
                      }}
                      onSubmitEditing={saveName}
                      returnKeyType="done"
                      maxLength={100}
                      autoCorrect={false}
                      autoFocus
                    />
                  ) : (
                    <Text
                      style={styles.optionsHeaderName}
                      numberOfLines={2}
                      onLayout={
                        onRenameConversation
                          ? (e) => setNameWidth(e.nativeEvent.layout.width)
                          : undefined
                      }
                    >
                      {shown.name}
                    </Text>
                  )}
                </View>
                {onRenameConversation && (
                  <View style={styles.optionsHeaderEditSpacer} />
                )}
              </View>
              <Text style={styles.optionsHeaderDate}>{formattedDate}</Text>
            </View>

            <View style={styles.contentCard}>
              <Group>
                <ActionButton
                  icon={shareIcon}
                  label={t("common.share")}
                  onPress={() => {
                    handleClose();
                    onShareConversation?.(shown);
                  }}
                />
                <ActionButton
                  icon={shown.pinned ? unpinIcon : pinIcon}
                  label={shown.pinned ? t("common.unpin") : t("common.pin")}
                  onPress={() => {
                    onTogglePinConversation?.(shown.id, !shown.pinned);
                    handleClose();
                  }}
                />
              </Group>
            </View>

            <View style={styles.contentCard}>
              <Group style={styles.highlightGroup}>
                <ActionButton
                  icon={deleteIcon}
                  label={t("common.delete")}
                  variant="highlight"
                  onPress={() => setDeleteConfirmId(shown.id)}
                />
              </Group>
            </View>
          </>
        )}
      </SheetScrollView>

      <NotificationModal
        visible={!!deleteConfirmId}
        title={t("conversations.delete.title")}
        message={t("conversations.delete.message")}
        onClose={() => setDeleteConfirmId(null)}
        buttons={[
          {
            text: t("common.delete"),
            style: "danger",
            onPress: () => {
              if (deleteConfirmId) {
                onDeleteConversation?.(deleteConfirmId);
              }
              handleClose();
            },
          },
          {
            text: t("common.cancel"),
            style: "secondary",
            onPress: () => setDeleteConfirmId(null),
          },
        ]}
      />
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
    sheetContent: {
      paddingHorizontal: Spacing.lg2,
      gap: Spacing.xxl2,
    },
    contentCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
      padding: Spacing.md,
    },
    optionsDesktopCard: {
      width: DESKTOP_OPTIONS_WIDTH,
    },
    optionsHeader: {
      alignItems: "center",
      gap: Spacing.xs,
      paddingTop: Spacing.lg2,
    },
    optionsHeaderNameRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      alignSelf: "center",
      maxWidth: "100%",
      gap: Spacing.xs,
    },
    optionsHeaderNameWrap: {
      flexShrink: 1,
      minWidth: 0,
    },
    optionsHeaderName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.lg,
      color: Colors.textPrimary,
      textAlign: "center",
    },
    optionsHeaderInput: {
      padding: 0,
    },
    optionsHeaderEditSpacer: {
      width: 32,
    },
    optionsHeaderDate: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.bodyMd,
      color: Colors.textMuted,
      textAlign: "center",
    },
    highlightGroup: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
  });
