import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Animated,
  Keyboard,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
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
import { useResponsive } from "../../hooks/useResponsive";
import { useShadowShift } from "../../hooks/useShadowShift";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT, type TranslationFn } from "../../i18n";
import { CloudSync } from "../../services/CloudSyncService";
import { Conversation, DB } from "../../services/db/DatabaseService";
import ActionButton from "../ui/ActionButton";
import AppIcon from "../ui/AppIcon";
import Group from "../ui/Group";
import IconButton from "../ui/IconButton";
import NotificationModal from "../ui/NotificationModal";
import { pressStyle } from "../ui/pressStyle";
import TextInputField from "../ui/TextInputField";
import {
  conversationsProgress,
  dragDrawer,
  drawerWidthFor,
  gestureVelocity,
  releaseOpens,
  settleDrawer,
  useDockedWidth,
} from "./drawerAnimation";
import DrawerBackButton from "./DrawerBackButton";
import DrawerSheet, { SheetScrollView } from "./DrawerSheet";

import search2Icon from "../../../assets/icons/search2.svg";
import newIcon from "../../../assets/icons/add.svg";
import arrowIcon from "../../../assets/icons/arrow2.svg";
import deleteIcon from "../../../assets/icons/delete2.svg";
import shareIcon from "../../../assets/icons/share2.svg";
import pinIcon from "../../../assets/icons/pin2.svg";
import unpinIcon from "../../../assets/icons/unpin2.svg";
import sidebarIcon from "../../../assets/icons/sidebar2.svg";
import { buzzPress } from "../ui/buzzPress";

const DRAWER_SYNC_DELAY_MS = 1500;
const DESKTOP_SEARCH_WIDTH = 720;
const DESKTOP_SEARCH_HEIGHT = 560;
const SEARCH_PAGE_SIZE = 10;

type ConversationsDrawerProps = {
  visible: boolean;
  onClose: () => void;
  conversations: Conversation[];
  selectedConversationId: string | null;
  onSelectConversation: (conv: Conversation, highlightTerm?: string) => void;
  onNewConversation: () => void;
  onDeleteConversation?: (id: string) => void;
  onTogglePinConversation?: (id: string, pinned: boolean) => void;
  onShareConversation?: (conv: Conversation) => void;
  onOpenSearch?: () => void;
  onOpenSampler?: () => void;
  isDesktop?: boolean;
  transitionProgress?: Animated.Value;
  //desktop sidebar open state, 1 open
  collapseProgress?: Animated.Value;
  onCollapse?: () => void;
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
  onDeleteConversation,
  onTogglePinConversation,
  onShareConversation,
  onOpenSearch,
  onOpenSampler,
  isDesktop = false,
  transitionProgress,
  collapseProgress,
  onCollapse,
}: ConversationsDrawerProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const insets = useSafeAreaInsets();
  const shadowShift = useShadowShift();
  const { width } = useResponsive();
  const drawerWidth = drawerWidthFor(width);

  //one value drives slide and scrim
  const progress = conversationsProgress;
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [isScrolled, setIsScrolled] = useState(false);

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
      const title = getGroupTitle(c.updatedAt, t);
      if (!groupMap.has(title)) {
        groupMap.set(title, []);
        grouped.push({ title, data: groupMap.get(title)! });
      }
      groupMap.get(title)!.push(c);
    });

    return { pinnedConversations: pinned, groups: grouped };
  }, [conversations, t]);

  const renderConversationRow = (conv: Conversation) => {
    const isSelected = conv.id === selectedConversationId;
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
          onPress={() => {
            onSelectConversation(conv);
            if (!isDesktop) onClose();
          }}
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
          {isSelected ? (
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
                label={conv.pinned ? t("common.unpin") : t("common.pin")}
                onPress={() => onTogglePinConversation?.(conv.id, !conv.pinned)}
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

            <View style={isDesktop && styles.desktopHeader}>
              {isDesktop && onCollapse && (
                <View style={styles.desktopHeaderClose}>
                  <IconButton
                    icon={sidebarIcon}
                    label={t("home.sidebar.close")}
                    onPress={onCollapse}
                    containerSize={40}
                    tintColor={Colors.textPrimary}
                  />
                </View>
              )}
              <View style={isDesktop && styles.desktopHeaderAction}>
                <Group
                  style={[
                    styles.quickActionsSpacing,
                    isDesktop && styles.desktopHeaderGroup,
                  ]}
                >
                  <ActionButton
                    icon={newIcon}
                    iconBadge
                    label={t("conversations.new")}
                    style={isDesktop && styles.desktopButton}
                    onPress={() => {
                      onNewConversation();
                      if (!isDesktop) onClose();
                    }}
                  />
                </Group>
              </View>
            </View>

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
          paddingTop: isDesktop ? 0 : 60,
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
        <View
          style={[
            styles.floatingSearchWrapper,
            { bottom: Spacing.xl2 + insets.bottom },
          ]}
          pointerEvents="box-none"
        >
          <View style={styles.floatingSearchShadowLayer}>
            <Animated.View
              style={[
                styles.floatingSearchShadow,
                { transform: shadowShift.getTranslateTransform() },
              ]}
              pointerEvents="none"
            />
            <Pressable
              style={pressStyle(
                styles.floatingSearchBar,
                styles.floatingSearchBarPressed,
              )}
              onPress={buzzPress(onOpenSearch)}
            >
              <AppIcon
                source={search2Icon}
                style={styles.floatingSearchIcon}
                tintColor={Colors.textPrimary}
              />
              <Text style={styles.floatingSearchLabel} numberOfLines={1}>
                {t("conversations.search.action")}
              </Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );

  const notificationModal = (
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
      //own view, width runs on the js driver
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
          {notificationModal}
        </Animated.View>
      </Animated.View>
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

      {notificationModal}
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
                  onPress={buzzPress(() => setVisibleCount((c) => c + SEARCH_PAGE_SIZE))}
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
    //close button row level with the sampler one
    desktopHeader: {
      marginBottom: Spacing.xxl,
    },
    desktopHeaderClose: {
      height: 36,
      flexDirection: "row",
      justifyContent: "flex-end",
      alignItems: "center",
    },
    desktopHeaderAction: {
      alignSelf: "stretch",
    },
    desktopHeaderGroup: {
      marginBottom: 0,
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
    floatingSearchWrapper: {
      position: "absolute",
      left: 0,
      right: 0,
      alignItems: "center",
      zIndex: 100,
      elevation: 10,
    },
    floatingSearchShadowLayer: {
      position: "relative",
      width: "70%",
      maxWidth: 230,
    },
    floatingSearchShadow: {
      position: "absolute",
      top: 4,
      left: -4,
      right: 4,
      bottom: -4,
      backgroundColor: Colors.shadowInk,
      borderRadius: Radius.window,
    },
    floatingSearchBar: {
      height: 44,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: Spacing.xl,
      gap: Spacing.md,
      backgroundColor: Colors.surface,
      borderRadius: Radius.window,
      position: "relative",
      zIndex: 1,
    },
    floatingSearchBarPressed: {
      backgroundColor: Colors.surfacePressed,
    },
    floatingSearchIcon: {
      width: 18,
      height: 18,
    },
    floatingSearchLabel: {
      flex: 1,
      fontSize: FontSizes.bodyMd,
      fontFamily: Fonts.mono,
      color: Colors.textMuted,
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
      paddingTop: Spacing.xxl,
      overflow: "hidden",
    },
    sheetHandleContainer: {
      //floats so top edge matches sides
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      alignItems: "center",
      paddingVertical: Spacing.md,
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
