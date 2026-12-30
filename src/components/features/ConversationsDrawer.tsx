import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Animated,
  BackHandler,
  Keyboard,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  Platform,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import { useAnimatedValue } from "../../hooks/useAnimatedValue";
import { useResponsive } from "../../hooks/useResponsive";
import { useRetainedValue } from "../../hooks/useRetainedValue";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT, type TranslationFn } from "../../i18n";
import { CloudSync } from "../../services/CloudSyncService";
import { Conversation, DB } from "../../services/db/DatabaseService";
import ActionButton from "../ui/ActionButton";
import AppIcon from "../ui/AppIcon";
import Checkbox from "../ui/Checkbox";
import FloatingSearchBar from "../ui/FloatingSearchBar";
import Group from "../ui/Group";
import IconButton from "../ui/IconButton";
import NotificationModal from "../ui/NotificationModal";
import { pressStyle } from "../ui/pressStyle";
import TextInputField from "../ui/TextInputField";
import { BarButton, FloatingPill } from "./TopBar";
import {
  conversationsProgress,
  dragDrawer,
  DRAWER_NATIVE_DRIVER,
  drawerWidthFor,
  gestureVelocity,
  releaseOpens,
  settleDrawer,
  useDockedWidth,
} from "./drawerAnimation";
import DrawerBackButton from "./DrawerBackButton";
import DrawerSheet, { SheetScrollView } from "./DrawerSheet";

import newIcon from "../../../assets/icons/add.svg";
import arrowIcon from "../../../assets/icons/arrow2.svg";
import cancelIcon from "../../../assets/icons/cancel.svg";
import deleteBarIcon from "../../../assets/icons/delete.svg";
import deleteIcon from "../../../assets/icons/delete2.svg";
import optionsIcon from "../../../assets/icons/options2.svg";
import pinIcon from "../../../assets/icons/pin2.svg";
import selectAllIcon from "../../../assets/icons/select_all.svg";
import shareIcon from "../../../assets/icons/share2.svg";
import unpinIcon from "../../../assets/icons/unpin2.svg";
import { buzzPress } from "../ui/buzzPress";

const DRAWER_SYNC_DELAY_MS = 1500;
const DESKTOP_SEARCH_WIDTH = 720;
const DESKTOP_SEARCH_HEIGHT = 560;
const SEARCH_PAGE_SIZE = 10;
const CHECKBOX_SIZE = 24;
const CHECKBOX_GUTTER = Spacing.xs + CHECKBOX_SIZE + Spacing.sm;

type ConversationsDrawerProps = {
  visible: boolean;
  onClose: () => void;
  conversations: Conversation[];
  selectedConversationId: string | null;
  onSelectConversation: (conv: Conversation, highlightTerm?: string) => void;
  onNewConversation: () => void;
  onDeleteConversations?: (ids: string[]) => void | Promise<void>;
  multiSelectRequest?: { convId?: string; nonce: number } | null;
  onTogglePinConversation?: (id: string, pinned: boolean) => void;
  onOpenOptions?: (conv: Conversation) => void;
  onOpenSearch?: () => void;
  onOpenSampler?: () => void;
  isDesktop?: boolean;
  transitionProgress?: Animated.Value;
  //desktop sidebar open state, 1 open
  collapseProgress?: Animated.Value;
};

//format group title based on date
function getGroupTitle(timestamp: number, t: TranslationFn): string {
  const date = new Date(timestamp);
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const diffTime = startOfToday - timestamp;

  if (diffTime <= 0) return t("conversations.group.last");

  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays <= 3)
    return t("conversations.group.daysAgo", { count: diffDays });

  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");

  if (date.getFullYear() === now.getFullYear()) {
    return `${dd}/${mm}`;
  } else {
    const yy = String(date.getFullYear()).slice(-2);
    return `${dd}/${mm}/${yy}`;
  }
}

export default function ConversationsDrawer({
  visible,
  onClose,
  conversations,
  selectedConversationId,
  onSelectConversation,
  onNewConversation,
  onDeleteConversations,
  multiSelectRequest,
  onTogglePinConversation,
  onOpenOptions,
  onOpenSearch,
  onOpenSampler,
  isDesktop = false,
  transitionProgress,
  collapseProgress,
}: ConversationsDrawerProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width, isTablet } = useResponsive();
  const drawerWidth = drawerWidthFor(width);

  //one value drives slide and scrim
  const progress = conversationsProgress;
  const editProgress = useAnimatedValue(0);
  const [isScrolled, setIsScrolled] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editLayout, setEditLayout] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [deleteConfirmVisible, setDeleteConfirmVisible] = useState(false);

  const selectableConversations = useMemo(
    () => conversations.filter((c) => !c.pinned),
    [conversations],
  );

  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (!visible && !isDesktop && editing) {
      setEditing(false);
      setEditLayout(false);
      setSelectedIds(new Set());
      setDeleteConfirmVisible(false);
    }
  }
  if (editing && selectableConversations.length === 0) {
    setEditing(false);
    setSelectedIds(new Set());
    setDeleteConfirmVisible(false);
  }
  if (editing && !editLayout) setEditLayout(true);

  const validSelectedIds = useMemo(() => {
    if (!editing || selectedIds.size === 0) return selectedIds;
    const existing = new Set(selectableConversations.map((c) => c.id));
    const filtered = new Set<string>();
    selectedIds.forEach((id) => {
      if (existing.has(id)) filtered.add(id);
    });
    return filtered;
  }, [editing, selectedIds, selectableConversations]);

  //last selection state stays while the pill leaves
  const shownCount =
    useRetainedValue(editing ? validSelectedIds.size : null) ?? 0;

  useEffect(() => {
    const animation = Animated.spring(editProgress, {
      toValue: editing ? 1 : 0,
      stiffness: 420,
      damping: 34,
      useNativeDriver: DRAWER_NATIVE_DRIVER,
    });
    animation.start(({ finished }) => {
      if (finished && !editing) setEditLayout(false);
    });
    return () => animation.stop();
  }, [editing, editProgress]);

  const enterEditMode = useCallback((convId: string) => {
    setEditing(true);
    setSelectedIds(new Set([convId]));
    setDeleteConfirmVisible(false);
  }, []);

  //trigger selection from conversation options
  const [prevRequestNonce, setPrevRequestNonce] = useState<number | null>(
    multiSelectRequest?.nonce ?? null,
  );
  if (multiSelectRequest && multiSelectRequest.nonce !== prevRequestNonce) {
    setPrevRequestNonce(multiSelectRequest.nonce);
    if (selectableConversations.length > 0) {
      setEditing(true);
      setEditLayout(true);
      setSelectedIds(
        multiSelectRequest.convId
          ? new Set([multiSelectRequest.convId])
          : new Set(),
      );
      setDeleteConfirmVisible(false);
    }
  }

  const exitEditMode = useCallback(() => {
    setEditing(false);
    setSelectedIds(new Set());
    setDeleteConfirmVisible(false);
  }, []);

  const toggleChecked = useCallback((convId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(convId)) next.delete(convId);
      else next.add(convId);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    if (selectableConversations.length === 0) return;
    setSelectedIds((prev) => {
      const allSelected = selectableConversations.every((c) => prev.has(c.id));
      return allSelected
        ? new Set()
        : new Set(selectableConversations.map((c) => c.id));
    });
  }, [selectableConversations]);

  //escape exits edit mode on desktop
  useEffect(() => {
    if (!editing || !visible || deleteConfirmVisible || Platform.OS !== "web") {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        exitEditMode();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editing, visible, deleteConfirmVisible, exitEditMode]);

  //android back exits edit mode first
  useEffect(() => {
    if (!editing || !visible || isDesktop || deleteConfirmVisible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      exitEditMode();
      return true;
    });
    return () => sub.remove();
  }, [editing, visible, isDesktop, deleteConfirmVisible, exitEditMode]);

  //gpu transform avoids per frame layout
  const rowTranslateX = useMemo(
    () =>
      editProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [-CHECKBOX_GUTTER, 0],
      }),
    [editProgress],
  );
  const checkboxScale = useMemo(
    () =>
      editProgress.interpolate({
        inputRange: [0, 1],
        outputRange: [0.6, 1],
      }),
    [editProgress],
  );

  useEffect(() => {
    //a morph while sliding out would show
    if (!visible) return;
    setIsScrolled(false);
  }, [visible]);

  //detect scroll to morph close button
  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const scrolled = e.nativeEvent.contentOffset.y > 10;
      setIsScrolled((prev) => (prev !== scrolled ? scrolled : prev));
    },
    [],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) => {
          return (
            gestureState.dx < -10 &&
            Math.abs(gestureState.dx) > Math.abs(gestureState.dy)
          );
        },
        onPanResponderMove: (_, gestureState) => {
          dragDrawer(progress, 1 + gestureState.dx / drawerWidth);
        },
        onPanResponderRelease: (_, gestureState) => {
          const open = releaseOpens(
            1 + gestureState.dx / drawerWidth,
            gestureState.vx,
          );
          settleDrawer(
            progress,
            open,
            gestureVelocity(gestureState.vx, drawerWidth),
          );
          if (!open) onClose();
        },
        onPanResponderTerminate: () => {
          settleDrawer(progress, true);
        },
      }),
    [onClose, drawerWidth, progress],
  );

  const { dockedWidth, resizeResponder } = useDockedWidth();

  useEffect(() => {
    if (visible) {
      //sync deferred past opening
      CloudSync.requestAutoSync(DRAWER_SYNC_DELAY_MS);
      if (!isDesktop) {
        Keyboard.dismiss();
        settleDrawer(progress, true);
      }
    } else if (!isDesktop) {
      //reset once the close settles
      settleDrawer(progress, false);
    }
  }, [visible, isDesktop, progress]);

  //group only when list changes
  const { pinnedConversations, groups } = useMemo(() => {
    const pinned = conversations.filter((c) => c.pinned);
    const grouped: { title: string; data: Conversation[] }[] = [];
    const groupMap = new Map<string, Conversation[]>();

    conversations.forEach((c) => {
      if (c.pinned) return;
      const title = getGroupTitle(c.updatedAt, t);
      if (!groupMap.has(title)) {
        groupMap.set(title, []);
        grouped.push({ title, data: groupMap.get(title)! });
      }
      groupMap.get(title)!.push(c);
    });

    return { pinnedConversations: pinned, groups: grouped };
  }, [conversations, t]);

  const selectedCount = validSelectedIds.size;

  const confirmDelete = useCallback(async () => {
    const ids = Array.from(validSelectedIds);
    exitEditMode();
    if (ids.length > 0) {
      await onDeleteConversations?.(ids);
    }
  }, [validSelectedIds, exitEditMode, onDeleteConversations]);

  const deleteModal = (
    <NotificationModal
      visible={deleteConfirmVisible}
      title={
        selectedCount === 1
          ? t("conversations.delete.title")
          : t("conversations.deleteMany.title", { count: selectedCount })
      }
      message={
        selectedCount === 1
          ? t("conversations.delete.message")
          : t("conversations.deleteMany.message", { count: selectedCount })
      }
      onClose={() => setDeleteConfirmVisible(false)}
      buttons={[
        {
          text: t("common.delete"),
          style: "danger",
          onPress: confirmDelete,
        },
        {
          text: t("common.cancel"),
          style: "secondary",
          onPress: () => setDeleteConfirmVisible(false),
        },
      ]}
    />
  );

  const renderEditCheckbox = (checked: boolean, onToggle: () => void) => (
    <Animated.View
      style={[
        styles.editCheckbox,
        {
          opacity: editProgress,
          transform: [{ scale: checkboxScale }],
        },
      ]}
      pointerEvents={editing ? "auto" : "none"}
    >
      <Checkbox checked={checked} onToggle={onToggle} />
    </Animated.View>
  );

  const renderConversationRow = (conv: Conversation) => {
    const isSelected = conv.id === selectedConversationId;
    const showActiveStyle = isSelected && !editing;
    const isPinned = !!conv.pinned;
    const isChecked = !isPinned && validSelectedIds.has(conv.id);
    return (
      <View key={conv.id} style={styles.discussionRowWrapper}>
        {editLayout &&
          !isPinned &&
          renderEditCheckbox(isChecked, () => toggleChecked(conv.id))}
        <Animated.View
          style={[
            styles.discussionRow,
            showActiveStyle && styles.discussionRowSelected,
            editing && isChecked && styles.discussionRowChecked,
            editLayout &&
              !isPinned && [
                styles.discussionRowEditing,
                { transform: [{ translateX: rowTranslateX }] },
              ],
          ]}
        >
          <Pressable
            style={pressStyle(styles.discussionTextContainer, "fade")}
            onPress={() => {
              if (editing) return;
              onSelectConversation(conv);
              if (!isDesktop) onClose();
            }}
            onLongPress={
              !editing
                ? isPinned
                  ? buzzPress(onOpenOptions && (() => onOpenOptions(conv)))
                  : onDeleteConversations
                    ? buzzPress(() => enterEditMode(conv.id))
                    : undefined
                : undefined
            }
          >
            <Text
              style={[
                styles.discussionText,
                showActiveStyle && styles.discussionTextSelected,
              ]}
              numberOfLines={1}
              selectable={false}
            >
              {conv.name}
            </Text>
          </Pressable>

          <View
            style={styles.rowActions}
            pointerEvents={editing ? "none" : "auto"}
          >
            {showActiveStyle ? (
              <>
                {!!conv.pinned && (
                  <IconButton
                    icon={unpinIcon}
                    label={t("common.unpin")}
                    onPress={() => onTogglePinConversation?.(conv.id, false)}
                    size={18}
                    tintColor={Colors.textOnPrimary}
                    containerSize={28}
                    pressedColor={Colors.overlayHover}
                  />
                )}
                <IconButton
                  icon={optionsIcon}
                  label={t("conversations.options.label")}
                  onPress={() => onOpenOptions?.(conv)}
                  size={18}
                  tintColor={Colors.textOnPrimary}
                  containerSize={28}
                  pressedColor={Colors.overlayHover}
                />
              </>
            ) : conv.pinned ? (
              <View style={styles.pinnedIndicator}>
                <AppIcon
                  source={pinIcon}
                  style={styles.pinnedIcon}
                  tintColor={Colors.textMuted}
                />
              </View>
            ) : null}
          </View>

          {editing && !isPinned && (
            <Pressable
              style={pressStyle(styles.editRowHitbox, "subtle")}
              onPress={buzzPress(() => toggleChecked(conv.id))}
            />
          )}
        </Animated.View>
      </View>
    );
  };

  const innerContent = (
    <View style={styles.scrollListContainer}>
      {/* docked desktop panel toggles from the top bar */}
      {!isDesktop && (
        <View
          style={[styles.fixedCloseWrapper, { top: 60 }]}
          pointerEvents="box-none"
        >
          <DrawerBackButton
            kind="close"
            onPress={onClose}
            scrolled={isScrolled}
          />
        </View>
      )}

      <SectionList
        sections={[
          ...(pinnedConversations.length > 0
            ? [{ title: t("conversations.pins"), data: pinnedConversations }]
            : []),
          ...groups,
        ]}
        keyExtractor={(item) => item.id}
        extraData={{ editing, editLayout, validSelectedIds, selectedConversationId }}
        renderItem={({ item }) => renderConversationRow(item)}
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionTitle}>{section.title}</Text>
        )}
        renderSectionFooter={() => <View style={styles.section} />}
        ListHeaderComponent={
          <>
            {/*docked desktop panel has no title*/}
            {!isDesktop && (
              <View style={styles.header}>
                <View style={styles.headerSpacer} />
                <Text style={styles.title} numberOfLines={1}>
                  {t("conversations.title")}
                </Text>
                <View style={styles.headerSpacer} />
              </View>
            )}

            {/*tablet already has the new button in the top bar*/}
            {!isTablet && (
              <Group style={styles.quickActionsSpacing}>
                <ActionButton
                  icon={newIcon}
                  iconBadge
                  label={t("conversations.new")}
                  style={isDesktop && styles.desktopButton}
                  onPress={() => {
                    if (editing) exitEditMode();
                    onNewConversation();
                    if (!isDesktop) onClose();
                  }}
                />
              </Group>
            )}

            {conversations.length === 0 && (
              <Text style={styles.emptyText}>{t("conversations.empty")}</Text>
            )}
          </>
        }
        onScroll={handleScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
        initialNumToRender={15}
        maxToRenderPerBatch={10}
        windowSize={5}
        //desktop title level with the top bar buttons
        contentContainerStyle={{
          paddingTop: isDesktop ? Spacing.lg : 60,
          paddingBottom: 96 + insets.bottom,
        }}
      />
      {!isDesktop && (
        <>
          <LinearGradient
            colors={[
              Colors.groupedBackground,
              Colors.groupedBackgroundFade,
              Colors.groupedBackgroundClear,
            ]}
            style={styles.screenGradientTop}
            pointerEvents="none"
          />
          <LinearGradient
            colors={[
              Colors.groupedBackgroundClear,
              Colors.groupedBackgroundFade,
              Colors.groupedBackground,
            ]}
            style={styles.screenGradientBottom}
            pointerEvents="none"
          />
        </>
      )}
      {onOpenSearch && (
        <FloatingSearchBar
          visible={!editing}
          label={t("conversations.search.action")}
          onPress={onOpenSearch}
          bottom={Spacing.xl2 + insets.bottom}
        />
      )}
      <FloatingPill
        visible={editing}
        bottom={Spacing.xl2 + insets.bottom}
        style={styles.editBarFloat}
      >
        <BarButton icon={selectAllIcon} onPress={toggleAll} />
        {shownCount > 0 && (
          <BarButton
            icon={deleteBarIcon}
            label={String(shownCount)}
            onPress={() => setDeleteConfirmVisible(true)}
          />
        )}
        <BarButton icon={cancelIcon} onPress={exitEditMode} />
      </FloatingPill>
    </View>
  );

  //slides out left and fades before the sampler sidebar enters
  const desktopTranslateX = useMemo(
    () =>
      transitionProgress
        ? transitionProgress.interpolate({
            inputRange: [0, 0.5, 1],
            outputRange: [0, -dockedWidth, -dockedWidth],
          })
        : 0,
    [transitionProgress, dockedWidth],
  );
  const desktopOpacity = useMemo(
    () =>
      transitionProgress
        ? transitionProgress.interpolate({
            inputRange: [0, 0.45, 1],
            outputRange: [1, 0, 0],
          })
        : 1,
    [transitionProgress],
  );

  if (isDesktop) {
    return (
      <>
        {/*own view, width runs on the js driver*/}
        <Animated.View
          style={[
            styles.collapseClip,
            collapseProgress && {
              width: collapseProgress.interpolate({
                inputRange: [0, 1],
                outputRange: [0, dockedWidth],
              }),
            },
          ]}
        >
          <Animated.View
            style={[
              styles.largeScreenContainer,
              {
                width: dockedWidth,
                opacity: desktopOpacity,
                transform: [{ translateX: desktopTranslateX }],
              },
            ]}
          >
            <View style={[styles.dockedPanel, { width: dockedWidth }]}>
              <View style={[styles.dockedContent, { marginTop: insets.top }]}>
                {innerContent}
              </View>
            </View>
            <View
              //rn types only know pointer, the web takes any css cursor
              style={[styles.resizeHandle, { cursor: "col-resize" } as any]}
              {...resizeResponder.panHandlers}
            />
          </Animated.View>
        </Animated.View>
        {deleteModal}
      </>
    );
  }

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-drawerWidth, 0],
  });

  //settle before state change
  const dismiss = () => {
    settleDrawer(progress, false);
    onClose();
  };

  const mobileDrawer = (
    <View style={[styles.root, { pointerEvents: visible ? "auto" : "none" }]}>
      <Animated.View style={[styles.overlay, { opacity: progress }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />
      </Animated.View>

      <Animated.View
        style={[
          styles.content,
          { width: drawerWidth },
          { transform: [{ translateX }] },
        ]}
        {...panResponder.panHandlers}
      >
        {innerContent}
      </Animated.View>
      {deleteModal}
    </View>
  );

  return mobileDrawer;
}

type ConversationSearchSheetProps = {
  visible: boolean;
  onClose: () => void;
  conversations: Conversation[];
  selectedConversationId: string | null;
  onSelectConversation: (conv: Conversation, highlightTerm?: string) => void;
  onDeleteConversation?: (id: string) => void;
  onTogglePinConversation?: (id: string, pinned: boolean) => void;
  onShareConversation?: (conv: Conversation) => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//centered search drawer for desktop discussions
export function ConversationSearchSheet({
  visible,
  onClose,
  conversations,
  selectedConversationId,
  onSelectConversation,
  onDeleteConversation,
  onTogglePinConversation,
  onShareConversation,
  isLargeScreen = false,
  isDesktop = false,
}: ConversationSearchSheetProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Conversation[]>([]);
  const [visibleCount, setVisibleCount] = useState(SEARCH_PAGE_SIZE);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setSearchQuery("");
      setSearchResults([]);
      setVisibleCount(SEARCH_PAGE_SIZE);
    }
  }

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
    setVisibleCount(SEARCH_PAGE_SIZE);
  };

  useEffect(() => {
    if (!visible) return;
    if (searchQuery.trim().length === 0) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      DB.searchConversations(searchQuery)
        .then(setSearchResults)
        .catch(console.error);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, visible]);

  const hasQuery = searchQuery.trim().length > 0;
  const allResults = hasQuery ? searchResults : conversations;
  const displayed = allResults.slice(0, visibleCount);
  const hasMore = allResults.length > visibleCount;

  return (
    <DrawerSheet
      visible={visible}
      onClose={onClose}
      title={t("conversations.search.title")}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      avoidKeyboard
      sheetStyle={[
        styles.sheet,
        {
          //fixed so typing never resizes the sheet
          height: windowHeight - insets.top - Spacing.xl2,
        },
      ]}
      desktopStyle={styles.searchSheetDesktop}
    >
      <SheetScrollView
        contentContainerStyle={styles.searchSheetContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.contentCard}>
          <Group>
            <TextInputField
              variant="search"
              placeholder={t("conversations.search.placeholder")}
              value={searchQuery}
              onChangeText={handleSearchChange}
              autoFocus
            />
          </Group>
        </View>

        {displayed.length === 0 ? (
          <Text style={[styles.emptyText, styles.searchEmptyText]}>
            {hasQuery
              ? t("conversations.search.empty")
              : t("conversations.empty")}
          </Text>
        ) : (
          <>
            <View style={styles.searchResultsHeader}>
              <Text style={styles.searchResultsTitle}>
                {t("conversations.search.results")}
              </Text>
            </View>

            <View style={styles.contentCard}>
              {displayed.map((conv) => {
                const isSelected = conv.id === selectedConversationId;
                const formattedDate = new Intl.DateTimeFormat("en-GB", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                }).format(new Date(conv.updatedAt));

                return (
                  <View
                    key={conv.id}
                    style={[
                      styles.discussionRow,
                      isSelected && styles.discussionRowSelected,
                    ]}
                  >
                    <Pressable
                      style={pressStyle(styles.discussionTextContainer, "fade")}
                      onPress={buzzPress(() => {
                        Keyboard.dismiss();
                        onSelectConversation(
                          conv,
                          hasQuery ? searchQuery : undefined,
                        );
                        onClose();
                      })}
                    >
                      <Text
                        style={[
                          styles.discussionText,
                          isSelected && styles.discussionTextSelected,
                        ]}
                        numberOfLines={1}
                      >
                        {conv.name}
                      </Text>
                    </Pressable>

                    <View style={styles.rowActions}>
                      <Text
                        style={[
                          styles.searchDateText,
                          isSelected && { color: Colors.textOnPrimary },
                        ]}
                      >
                        {formattedDate}
                      </Text>
                      {isSelected && (
                        <>
                          <IconButton
                            icon={shareIcon}
                            label={t("common.share")}
                            onPress={() => onShareConversation?.(conv)}
                            size={18}
                            tintColor={Colors.textOnPrimary}
                            containerSize={28}
                            pressedColor={Colors.overlayHover}
                          />
                          <IconButton
                            icon={conv.pinned ? unpinIcon : pinIcon}
                            label={
                              conv.pinned ? t("common.unpin") : t("common.pin")
                            }
                            onPress={() =>
                              onTogglePinConversation?.(conv.id, !conv.pinned)
                            }
                            size={18}
                            tintColor={Colors.textOnPrimary}
                            containerSize={28}
                            pressedColor={Colors.overlayHover}
                          />
                          <IconButton
                            icon={deleteIcon}
                            label={t("common.delete")}
                            onPress={() => setDeleteConfirmId(conv.id)}
                            size={18}
                            tintColor={Colors.textOnPrimary}
                            containerSize={28}
                            pressedColor={Colors.overlayHover}
                          />
                        </>
                      )}
                    </View>
                  </View>
                );
              })}
              {hasMore && (
                <Pressable
                  onPress={buzzPress(() =>
                    setVisibleCount((c) => c + SEARCH_PAGE_SIZE),
                  )}
                  style={pressStyle(styles.showMoreRow, "surface")}
                >
                  <Text style={styles.showMoreText}>
                    {t("conversations.search.showMore", {
                      count: allResults.length - visibleCount,
                    })}
                  </Text>
                  <AppIcon
                    source={arrowIcon}
                    style={styles.showMoreIcon}
                    tintColor={Colors.textMuted}
                  />
                </Pressable>
              )}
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
              setDeleteConfirmId(null);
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
    root: {
      ...StyleSheet.absoluteFill,
      zIndex: 1000,
      elevation: 1000,
    },
    overlay: {
      ...StyleSheet.absoluteFill,
      backgroundColor: Colors.scrimDrawer,
    },
    content: {
      position: "absolute",
      top: 0,
      bottom: 0,
      left: 0,
      backgroundColor: Colors.groupedBackground,
      paddingHorizontal: Spacing.lg2,
      //pushed pages stay inside the panel
      overflow: "hidden",
    },
    //closed sidebar takes no width
    collapseClip: {
      zIndex: 10,
      overflow: "hidden",
    },
    largeScreenContainer: {
      flex: 1,
      backgroundColor: Colors.surface,
      zIndex: 10,
      overflow: "hidden",
    },
    //border rides the inner panel so a closed drawer takes no width
    dockedPanel: {
      flex: 1,
      borderRightWidth: 2,
      borderRightColor: Colors.border,
    },
    //sits over the border
    resizeHandle: {
      position: "absolute",
      top: 0,
      bottom: 0,
      right: 0,
      width: 8,
    },
    //desktop buttons round their own hover fill
    desktopButton: {
      borderRadius: Radius.pill,
    },
    dockedContent: {
      //clears the tauri title bar
      paddingTop:
        typeof window !== "undefined" && "__TAURI_INTERNALS__" in window
          ? 32
          : 0,
      paddingHorizontal: Spacing.lg2,
      flex: 1,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: Spacing.xxxl,
      minHeight: 40,
    },
    headerSpacer: {
      width: 40,
      height: 40,
    },
    title: {
      flex: 1,
      fontSize: FontSizes.xxxl,
      color: Colors.textPrimary,
      fontFamily: Fonts.display,
      textAlign: "center",
      includeFontPadding: false,
      lineHeight: 40,
    },
    contentCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
      padding: Spacing.md,
    },
    quickActionsSpacing: {
      marginBottom: Spacing.xxl,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
    },
    scrollListContainer: {
      flex: 1,
      position: "relative",
    },
    screenGradientTop: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: 60,
      zIndex: 10,
    },
    screenGradientBottom: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      height: 60,
      zIndex: 10,
    },
    fixedCloseWrapper: {
      position: "absolute",
      right: 0,
      zIndex: 100,
      elevation: 10,
      width: 40,
      height: 40,
    },
    section: {
      marginBottom: Spacing.xl2,
    },
    sectionTitle: {
      fontSize: FontSizes.label,
      color: Colors.textMuted,
      fontFamily: Fonts.mono,
      textTransform: "uppercase",
      marginBottom: Spacing.md,
      paddingHorizontal: Spacing.lg,
    },
    emptyText: {
      fontSize: FontSizes.bodyMd,
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      textAlign: "center",
      marginTop: Spacing.xxl,
    },
    discussionRowWrapper: {
      position: "relative",
      justifyContent: "center",
    },
    editCheckbox: {
      position: "absolute",
      left: Spacing.xs,
      top: 0,
      bottom: 0,
      justifyContent: "center",
      zIndex: 1,
    },
    discussionRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: Spacing.md,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.xxl,
      marginBottom: Spacing.xs2,
      borderWidth: 2,
      borderColor: "transparent",
    },
    discussionRowChecked: {
      backgroundColor: Colors.surfacePressed,
    },
    discussionRowEditing: {
      marginLeft: CHECKBOX_GUTTER,
    },
    editRowHitbox: {
      ...StyleSheet.absoluteFill,
      borderRadius: Radius.xxl,
    },
    editBarFloat: {
      zIndex: 100,
      elevation: 10,
    },
    discussionRowSelected: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
      paddingVertical: Spacing.xs,
    },
    discussionTextContainer: {
      flex: 1,
      marginRight: Spacing.md,
    },
    discussionText: {
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
      fontFamily: Fonts.body,
    },
    discussionTextSelected: {
      color: Colors.textOnPrimary,
    },
    rowActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.xs,
    },
    pinnedIndicator: {
      paddingHorizontal: Spacing.xs,
      justifyContent: "center",
      alignItems: "center",
    },
    pinnedIcon: {
      width: 18,
      height: 18,
      opacity: 0.5,
    },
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
    searchSheetDesktop: {
      width: DESKTOP_SEARCH_WIDTH,
      height: DESKTOP_SEARCH_HEIGHT,
    },
    searchSheetContent: {
      paddingHorizontal: Spacing.lg2,
      gap: Spacing.xxl2,
    },
    searchDateText: {
      fontSize: FontSizes.label,
      color: Colors.textMuted,
      fontFamily: Fonts.mono,
      marginRight: Spacing.xs,
    },
    //same as the providers show more row
    showMoreRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.md,
      paddingVertical: Spacing.lg,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.xxl,
    },
    showMoreText: {
      flex: 1,
      fontFamily: Fonts.mono,
      fontSize: FontSizes.body,
      color: Colors.textMuted,
    },
    showMoreIcon: {
      width: 18,
      height: 18,
      //points down since the list grows below
      transform: [{ rotate: "90deg" }],
    },
    searchResultsHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingLeft: Spacing.md,
    },
    searchResultsTitle: {
      fontSize: FontSizes.label,
      fontFamily: Fonts.mono,
      color: Colors.textMuted,
      textTransform: "uppercase",
    },
    //same as the settings search empty text
    searchEmptyText: {
      marginTop: Spacing.xs,
      lineHeight: 20,
      paddingHorizontal: Spacing.md,
    },
  });
