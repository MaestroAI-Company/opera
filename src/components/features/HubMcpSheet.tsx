import { useEffect, useRef, useState } from "react";
import {
  Image,
  Keyboard,
  Pressable,
  PressableStateCallbackType,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import addIcon from "../../../assets/icons/add2.svg";
import arrowIcon from "../../../assets/icons/arrow2.svg";
import validIcon from "../../../assets/icons/check2.svg";
import pencilIcon from "../../../assets/icons/edit2.svg";
import errorIcon from "../../../assets/icons/error2.svg";
import fileIcon from "../../../assets/icons/file.svg";
import downloadIcon from "../../../assets/icons/import2.svg";
import linkIcon from "../../../assets/icons/link2.svg";
import tool2Icon from "../../../assets/icons/tool2.svg";
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import {
  mcpAvatar,
  mcpSourceLabel,
  runHubMcp,
  useHubMcp,
} from "../../hooks/useHubMcp";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import { MIN_SEARCH_LENGTH } from "../../services/ai/providers/huggingFaceCatalog";
import { getHubLabel } from "../../services/ai/providers/sources";
import {
  hubErrorText,
  McpFolders,
  McpListing,
  McpSource,
} from "../../services/hub/SamplerHubService";
import { showInAppNotification } from "../../services/notifications/InAppNotifications";
import toolIcon from "../../../assets/icons/tool.svg";
import ActionButton from "../ui/ActionButton";
import AppIcon from "../ui/AppIcon";
import FloatingSearchBar, {
  FLOATING_SEARCH_SPACER_HEIGHT,
} from "../ui/FloatingSearchBar";
import Group from "../ui/Group";
import NotificationCard from "../ui/NotificationCard";
import NotificationModal from "../ui/NotificationModal";
import Selector from "../ui/Selector";
import { DescriptionSkeleton } from "../ui/Skeleton";
import TextInputField from "../ui/TextInputField";
import DrawerSheet, { SheetBody, SheetScrollView } from "./DrawerSheet";
import { McpFieldRows } from "./HubMcpSection";
import { ModelHeaderBackdrop, ModelHeaderLogo } from "./HubModelsSection";
import PageStack from "./PageStack";

const DESKTOP_CARD_WIDTH = 840;
const DESKTOP_FOLDER_CARD_WIDTH = 720;
//leave a peek of the next column on the right edge to hint horizontal scroll
const CAROUSEL_PEEK = 28;

type MainPage = "browse" | "search" | "manual";
type ServerPage = "server" | "configure" | "folders";
type SourceType = McpSource["type"];

const message = hubErrorText;

type FolderListProps = {
  folders: McpFolders | null;
  onOpen: (path: string) => void;
  onUse: (path: string) => void;
};

//folders of the sampler machine, home and below
export function McpFolderList({ folders, onOpen, onUse }: FolderListProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  if (!folders)
    return (
      <Text style={[styles.helpText, { textAlign: "center" }]}>
        {t("hubMcp.loading")}
      </Text>
    );
  return (
    <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
      <Text style={styles.settingLabel} numberOfLines={2}>
        {folders.path}
      </Text>
      <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
        {t("hubMcp.foldersHelp", { hub: getHubLabel() })}
      </Text>
      <Group style={[styles.highlightGroup, styles.groupSpacingTight]}>
        <ActionButton
          icon={validIcon}
          label={t("hubMcp.useFolder")}
          variant="highlight"
          onPress={() => onUse(folders.path)}
        />
      </Group>
      <Group>
        {!!folders.parent && (
          <ActionButton
            icon={arrowIcon}
            iconStyle={{ transform: [{ rotate: "180deg" }] }}
            label={t("hubMcp.parentFolder")}
            onPress={() => onOpen(folders.parent!)}
          />
        )}
        {folders.folders.map((name) => (
          <ActionButton
            key={name}
            icon={fileIcon}
            label={name}
            onPress={() =>
              onOpen(
                `${folders.path}${folders.path.includes("\\") ? "\\" : "/"}${name}`,
              )
            }
          />
        ))}
      </Group>
    </View>
  );
}

type HubMcpSheetProps = {
  visible: boolean;
  onClose: () => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//selection, registry search and manual installs
export default function HubMcpSheet({
  visible,
  onClose,
  isLargeScreen = false,
  isDesktop = false,
}: HubMcpSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useColors();
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { api, status, catalog } = useHubMcp(visible);
  const [page, setPage] = useState<MainPage>("browse");
  const [serverPage, setServerPage] = useState<ServerPage>("server");
  const [serverVisible, setServerVisible] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<McpListing[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [handoff, setHandoff] = useState(false);
  const [listing, setListing] = useState<McpListing | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [folderKey, setFolderKey] = useState<string | null>(null);
  const [folders, setFolders] = useState<McpFolders | null>(null);
  const [manualType, setManualType] = useState<SourceType>("npm");
  const [manualName, setManualName] = useState("");
  const [manualId, setManualId] = useState("");
  const [manualVersion, setManualVersion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmPartial, setConfirmPartial] = useState(false);
  const [bodyWidth, setBodyWidth] = useState(0);
  const serverScrollRef = useRef<ScrollView>(null);

  //each opening starts on the selection
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    setServerVisible(false);
    if (visible) {
      setPage("browse");
      setServerPage("server");
      setQuery("");
      setResults([]);
      setHandoff(false);
      setListing(null);
      setDrafts({});
      setError(null);
    }
  }

  //typing settles before a round trip
  useEffect(() => {
    const text = query.trim();
    if (!visible || !api || text.length < MIN_SEARCH_LENGTH) return;
    let dropped = false;
    const timer = setTimeout(async () => {
      setSearchFailed(false);
      setSearchLoading(true);
      try {
        const found = await api.search(text);
        if (!dropped) setResults(found);
      } catch (e) {
        console.warn("Could not search the mcp registries:", e);
        if (!dropped) setSearchFailed(true);
      } finally {
        if (!dropped) setSearchLoading(false);
      }
    }, 400);
    return () => {
      dropped = true;
      clearTimeout(timer);
    };
  }, [query, visible, api]);

  const showPage = (next: MainPage) => setPage(next);

  const parentOf = (p: MainPage): MainPage | null =>
    p === "search" || p === "manual" ? "browse" : null;

  const serverParentOf = (p: ServerPage): ServerPage | null => {
    switch (p) {
      case "configure":
        return "server";
      case "folders":
        return "configure";
      default:
        return null;
    }
  };

  //android back steps up the pages before the sheet closes
  const handleBack = () => {
    const parent = parentOf(page);
    if (parent === null) return false;
    Keyboard.dismiss();
    setHandoff(false);
    showPage(parent);
    return true;
  };

  const handleServerBack = () => {
    const parent = serverParentOf(serverPage);
    if (parent === null) return false;
    Keyboard.dismiss();
    setServerPage(parent);
    return true;
  };

  const openSearch = () => {
    setQuery("");
    setResults([]);
    setSearchLoading(false);
    setSearchFailed(false);
    setHandoff(true);
    showPage("search");
  };

  //bundles bring their form, read before anything installs
  const openServer = async (next: McpListing) => {
    if (!api) return;
    Keyboard.dismiss();
    if (serverVisible && serverPage === "server") {
      //similar server swaps in place
      serverScrollRef.current?.scrollTo({ y: 0, animated: false });
    } else {
      setServerPage("server");
      setServerVisible(true);
    }
    setError(null);
    setDrafts({});
    setListing(next);
    if (next.source.type !== "mcpb") return;
    setPreparing(true);
    try {
      const prepared = await api.prepare(next);
      setListing((prev) => (prev?.id === next.id ? prepared : prev));
    } catch (e) {
      setError(t("hubMcp.failed", { error: message(e) }));
    } finally {
      setPreparing(false);
    }
  };

  const openFolders = async (path?: string) => {
    if (!api) return;
    setFolders(null);
    try {
      setFolders(await api.folders(path));
    } catch (e) {
      setError(t("hubMcp.failed", { error: message(e) }));
    }
  };

  const install = async () => {
    if (!listing) return;
    setConfirmPartial(false);
    setBusy(true);
    setError(null);
    try {
      await runHubMcp((hub) => hub.install(listing, drafts));
      setServerVisible(false);
      onClose();
      showInAppNotification({
        icon: toolIcon,
        title: t("notifications.mcpAdded"),
        description: listing.title || listing.id,
      });
    } catch (e) {
      setError(t("hubMcp.failed", { error: message(e) }));
    } finally {
      setBusy(false);
    }
  };

  //partial isolation needs an explicit yes
  const askInstall = () => {
    if (status?.isolation === "partial") setConfirmPartial(true);
    else install();
  };

  const missing = (listing?.fields ?? []).some(
    (f) => f.required && !f.default && !drafts[f.key],
  );

  const submitManual = () => {
    const id = manualId.trim();
    const version = manualVersion.trim();
    const source: McpSource =
      manualType === "mcpb"
        ? { type: "mcpb", url: id, sha256: version.toLowerCase() }
        : { type: manualType, package: id, version };
    openServer({
      id: id.split(/[/@]/).filter(Boolean).pop() ?? id,
      title: manualName.trim() || id,
      description: "",
      version: manualType === "mcpb" ? "" : version,
      publisher: t("hubMcp.manualPublisher"),
      repository: null,
      license: null,
      source,
      fields: [],
      arguments: [],
      env: [],
      offline: false,
      registry: null,
    });
  };

  const isMobile = !isLargeScreen && !isDesktop;
  const columns = isMobile ? 1 : isDesktop ? 3 : 2;
  const gridInnerWidth = Math.max(
    0,
    bodyWidth - Spacing.lg2 * 2 - Spacing.md * 2,
  );
  const cardWidth =
    gridInnerWidth > 0
      ? Math.floor(
          (gridInnerWidth - Spacing.lg2 * columns - CAROUSEL_PEEK) / columns,
        )
      : 280;

  const renderCardBackdrop = (active: boolean, uri: string | null) =>
    active ? (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {uri ? (
          <>
            <Image
              source={{ uri }}
              blurRadius={100}
              style={styles.cardBgImage}
              resizeMode="cover"
            />
            <View style={styles.cardBgTint} />
          </>
        ) : (
          <View style={styles.cardBgPressed} />
        )}
      </View>
    ) : null;

  const renderCard = (item: McpListing) => {
    const uri = mcpAvatar(item);
    const meta = item.offline ? t("hubMcp.offline") : item.publisher;
    return (
      <Pressable
        key={item.id}
        onPress={() => openServer(item)}
        style={styles.card}
      >
        {({
          pressed,
          hovered,
        }: PressableStateCallbackType & { hovered?: boolean }) => {
          const active = pressed || hovered;
          return (
            <>
              {renderCardBackdrop(!!active, uri)}
              <View style={styles.cardLogoBox}>
                {uri ? (
                  <Image
                    source={{ uri }}
                    style={styles.cardLogo}
                    resizeMode="cover"
                  />
                ) : (
                  <AppIcon
                    source={tool2Icon}
                    size={32}
                    tintColor={Colors.textPrimary}
                  />
                )}
              </View>
              <View style={styles.cardInfo}>
                <Text style={styles.cardName} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={styles.cardMeta} numberOfLines={1}>
                  {meta}
                </Text>
              </View>
            </>
          );
        }}
      </Pressable>
    );
  };

  //pair servers into two-row columns for horizontal scrolling
  const renderCarousel = (items: McpListing[]) => {
    const columnsList: McpListing[][] = [];
    for (let i = 0; i < items.length; i += 2) {
      columnsList.push(items.slice(i, i + 2));
    }
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.carousel}
        snapToInterval={!isDesktop ? cardWidth + Spacing.lg2 : undefined}
        snapToAlignment="start"
        decelerationRate={!isDesktop ? "fast" : "normal"}
      >
        {columnsList.map((col, colIndex) => (
          <View
            key={col[0]?.id ?? colIndex}
            style={[styles.carouselColumn, { width: cardWidth }]}
          >
            {col.map(renderCard)}
          </View>
        ))}
      </ScrollView>
    );
  };

  const renderResult = (item: McpListing) => {
    const uri = mcpAvatar(item);
    return (
      <Pressable
        key={item.id}
        onPress={() => openServer(item)}
        style={styles.resultRow}
      >
        {({
          pressed,
          hovered,
        }: PressableStateCallbackType & { hovered?: boolean }) => {
          const active = pressed || hovered;
          return (
            <>
              {renderCardBackdrop(!!active, uri)}
              <View style={styles.resultLogoBox}>
                {uri ? (
                  <Image
                    source={{ uri }}
                    style={styles.resultLogo}
                    resizeMode="cover"
                  />
                ) : (
                  <AppIcon
                    source={tool2Icon}
                    size={24}
                    tintColor={Colors.textPrimary}
                  />
                )}
              </View>
              <View style={styles.resultInfo}>
                <Text style={styles.resultName} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.rowMeta} numberOfLines={1}>
                  {[mcpSourceLabel(item), item.license]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
              <AppIcon
                source={arrowIcon}
                style={styles.resultArrow}
                tintColor={Colors.textMuted}
              />
            </>
          );
        }}
      </Pressable>
    );
  };

  const renderSearchField = () => (
    <Group>
      <TextInputField
        variant="search"
        placeholder={t("hubMcp.searchPlaceholder")}
        value={query}
        onChangeText={setQuery}
        onFocus={() => setHandoff(false)}
        autoFocus={handoff}
      />
    </Group>
  );

  const renderServer = () => {
    if (!listing) return null;
    const folderFields = listing.fields.filter(
      (f) => f.kind === "folder" || f.kind === "file",
    ).length;
    const sourceText =
      listing.source.type === "mcpb"
        ? listing.source.url
        : `${listing.source.package}@${listing.source.version}`;
    const rows = [
      { label: t("hubMcp.source"), value: sourceText },
      {
        label: t("hubMcp.repository"),
        value: listing.repository ?? t("hubMcp.unknown"),
      },
      {
        label: t("hubMcp.license"),
        value: listing.license ?? t("hubMcp.unknown"),
      },
      { label: t("hubMcp.network"), value: t("hubMcp.networkOpen") },
      {
        label: t("hubMcp.folders"),
        value:
          folderFields > 0
            ? t("hubMcp.foldersAsked", { count: folderFields })
            : t("hubMcp.noFolders"),
      },
    ];
    const next =
      listing.fields.length > 0 ? () => setServerPage("configure") : askInstall;
    const avatarUri = mcpAvatar(listing);
    const others = catalog.filter((item) => item.id !== listing.id);
    return (
      <>
        {listing.registry === null &&
          !catalog.some((c) => c.id === listing.id) && (
            <NotificationCard
              image={errorIcon}
              tintColor={Colors.textPrimary}
              title={t("hubMcp.unverified")}
              description={t("hubMcp.unverifiedHelp")}
              style={styles.notice}
            />
          )}
        <View style={styles.contentCard}>
          <ModelHeaderBackdrop uri={avatarUri} />
          <View style={styles.detailHeader}>
            <ModelHeaderLogo uri={avatarUri} fallbackIcon={tool2Icon} />
            <View style={styles.detailInfo}>
              <Text style={styles.detailName}>{listing.title}</Text>
              <Text style={styles.detailMeta}>{listing.publisher}</Text>
              <Text style={styles.detailMeta}>{mcpSourceLabel(listing)}</Text>
              {listing.offline && (
                <Text style={styles.detailMeta}>{t("hubMcp.offline")}</Text>
              )}
            </View>
          </View>
          <Group
            style={[
              styles.highlightGroup,
              styles.detailAction,
              (preparing || busy || !!error) && styles.highlightGroupDisabled,
            ]}
          >
            <ActionButton
              icon={downloadIcon}
              label={preparing ? t("hubMcp.loading") : t("hubMcp.install")}
              variant="highlight"
              disabled={preparing || busy || !!error}
              onPress={next}
            />
          </Group>
          {!!error && (
            <Text
              style={[
                styles.helpText,
                { marginTop: Spacing.md, color: Colors.error },
              ]}
            >
              {error}
            </Text>
          )}
          {preparing && !listing.description ? (
            <>
              <Text style={[styles.settingLabel, styles.detailSection]}>
                {t("settings.llama.description")}
              </Text>
              <DescriptionSkeleton />
            </>
          ) : (
            !!listing.description && (
              <>
                <Text style={[styles.settingLabel, styles.detailSection]}>
                  {t("settings.llama.description")}
                </Text>
                <Text style={styles.helpText}>{listing.description}</Text>
              </>
            )
          )}
        </View>

        {/* what the server gets */}
        <View style={styles.contentCard}>
          <Group style={styles.infoGroup}>
            {rows.map((row) => (
              <ActionButton
                key={row.label}
                label={row.label}
                rightElement={
                  <Text
                    style={styles.infoValue}
                    numberOfLines={2}
                    ellipsizeMode="middle"
                  >
                    {row.value}
                  </Text>
                }
              />
            ))}
          </Group>
        </View>

        {others.length > 0 && (
          <View style={[styles.contentCard, styles.families]}>
            <View>
              <Text style={[styles.settingLabel, styles.familyTitle]}>
                {t("hubMcp.otherServers")}
              </Text>
              {renderCarousel(others)}
            </View>
          </View>
        )}
      </>
    );
  };

  const renderConfigure = () =>
    listing && (
      <View style={styles.contentCard}>
        <McpFieldRows
          fields={listing.fields}
          drafts={drafts}
          onChange={(key, value) =>
            setDrafts((prev) => ({ ...prev, [key]: value }))
          }
          onPickFolder={(key) => {
            setFolderKey(key);
            openFolders(drafts[key] || undefined);
            setServerPage("folders");
          }}
        />
        <Group
          style={[
            styles.highlightGroup,
            styles.detailAction,
            (missing || busy) && styles.highlightGroupDisabled,
          ]}
        >
          <ActionButton
            icon={downloadIcon}
            label={t("hubMcp.install")}
            variant="highlight"
            disabled={missing || busy}
            onPress={askInstall}
          />
        </Group>
        {!!error && (
          <Text
            style={[
              styles.helpText,
              styles.detailSection,
              { color: Colors.error },
            ]}
          >
            {error}
          </Text>
        )}
      </View>
    );

  const renderManual = () => {
    const isBundle = manualType === "mcpb";
    const ready = !!manualId.trim() && !!manualVersion.trim();
    return (
      <>
        <NotificationCard
          image={errorIcon}
          tintColor={Colors.textPrimary}
          title={t("hubMcp.unverified")}
          description={t("hubMcp.unverifiedHelp")}
          style={styles.notice}
        />
        <View style={styles.contentCard}>
          <View style={isDesktop && styles.formRow}>
            <View
              style={[styles.settingRowVertical, isDesktop && styles.formCol]}
            >
              <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
                {t("hubMcp.manualSource")}
              </Text>
              <Group>
                <Selector
                  options={[
                    { id: "npm", label: "npm" },
                    { id: "pypi", label: "PyPI" },
                    { id: "mcpb", label: "MCPB" },
                  ]}
                  selectedValue={manualType}
                  onSelect={(value) => setManualType(value as SourceType)}
                  title={t("hubMcp.manualSource")}
                  fullWidth
                />
              </Group>
            </View>
            <View
              style={[styles.settingRowVertical, isDesktop && styles.formCol]}
            >
              <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
                {t("hubMcp.manualName")}
              </Text>
              <Group>
                <TextInputField
                  icon={pencilIcon}
                  value={manualName}
                  onChangeText={setManualName}
                />
              </Group>
            </View>
          </View>
          <View style={isDesktop && styles.formRow}>
            <View
              style={[
                styles.settingRowVertical,
                isDesktop && styles.formCol,
                isDesktop && { marginBottom: Spacing.lg2 },
              ]}
            >
              <Text style={styles.settingLabel}>
                {isBundle ? t("hubMcp.manualUrl") : t("hubMcp.manualPackage")}
              </Text>
              <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
                {isBundle
                  ? t("hubMcp.manualUrlHelp")
                  : t("hubMcp.manualPackageHelp")}
              </Text>
              <Group>
                <TextInputField
                  icon={linkIcon}
                  clearable
                  value={manualId}
                  onChangeText={setManualId}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </Group>
            </View>
            <View
              style={[
                styles.settingRowVertical,
                { marginBottom: Spacing.lg2 },
                isDesktop && styles.formCol,
              ]}
            >
              <Text style={styles.settingLabel}>
                {isBundle
                  ? t("hubMcp.manualChecksum")
                  : t("hubMcp.manualVersion")}
              </Text>
              <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
                {isBundle
                  ? t("hubMcp.manualChecksumHelp")
                  : t("hubMcp.manualVersionHelp")}
              </Text>
              <Group>
                <TextInputField
                  icon={pencilIcon}
                  value={manualVersion}
                  onChangeText={setManualVersion}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </Group>
            </View>
          </View>
          <Group
            style={[
              styles.highlightGroup,
              !ready && styles.highlightGroupDisabled,
            ]}
          >
            <ActionButton
              icon={addIcon}
              label={t("hubMcp.manualContinue")}
              variant="highlight"
              disabled={!ready}
              onPress={submitManual}
            />
          </Group>
        </View>
      </>
    );
  };

  const browseList =
    catalog.length === 0 ? (
      <Text style={styles.helpText}>{t("hubMcp.loading")}</Text>
    ) : (
      <View>
        <Text style={[styles.settingLabel, styles.familyTitle]}>
          {t("hubMcp.selection")}
        </Text>
        {renderCarousel(catalog)}
      </View>
    );

  //nothing until a query goes out
  const searchList = searchLoading ? (
    <Text style={[styles.helpText, { textAlign: "center" }]}>
      {t("hubMcp.loading")}
    </Text>
  ) : searchFailed ? (
    <Text style={[styles.helpText, { textAlign: "center" }]}>
      {t("hubMcp.searchFailed", { hub: getHubLabel() })}
    </Text>
  ) : results.length > 0 ? (
    <>
      <View style={styles.searchResultsHeader}>
        <Text style={styles.searchResultsTitle}>
          {t("conversations.search.results")}
        </Text>
      </View>
      <View style={[styles.contentCard, styles.resultsCard]}>
        {results.map(renderResult)}
      </View>
    </>
  ) : (
    query.trim().length >= MIN_SEARCH_LENGTH && (
      <Text style={[styles.helpText, { textAlign: "center" }]}>
        {t("hubMcp.noResults")}
      </Text>
    )
  );

  //main pages push like settings pages
  const renderPage = (p: MainPage) => (
    <SheetScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {p === "browse" ? (
        <>
          <View style={styles.contentCard}>{browseList}</View>
          <View style={styles.contentCard}>
            <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
              <Group>
                <ActionButton
                  icon={addIcon}
                  label={t("hubMcp.manual")}
                  onPress={() => showPage("manual")}
                />
              </Group>
            </View>
          </View>
        </>
      ) : (
        <>
          {p === "search" && (
            <View style={styles.contentCard}>{renderSearchField()}</View>
          )}
          {p === "search" && searchList}
          {p === "manual" && renderManual()}
        </>
      )}
      {p === "browse" && <View style={styles.floatingSearchSpacer} />}
    </SheetScrollView>
  );

  //server pages push inside detail sheet
  const renderServerPage = (p: ServerPage, active: boolean) => (
    <SheetScrollView
      ref={active ? serverScrollRef : undefined}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {p === "server" && renderServer()}
      {p === "configure" && renderConfigure()}
      {p === "folders" && (
        <View style={styles.contentCard}>
          <McpFolderList
            folders={folders}
            onOpen={openFolders}
            onUse={(path) => {
              if (folderKey)
                setDrafts((prev) => ({ ...prev, [folderKey]: path }));
              setServerPage("configure");
            }}
          />
        </View>
      )}
    </SheetScrollView>
  );

  const titleOf = (p: MainPage) =>
    p === "search"
      ? t("settings.nav.search.title")
      : p === "manual"
        ? t("hubMcp.manual")
        : t("sampler.home.mcp");

  const serverTitleOf = (p: ServerPage) =>
    p === "configure"
      ? t("settings.server.settings")
      : p === "folders"
        ? t("hubMcp.chooseFolder")
        : (listing?.title ?? t("sampler.home.mcp"));

  return (
    <>
      <DrawerSheet
        visible={visible}
        onClose={onClose}
        onBack={page !== "browse" ? handleBack : undefined}
        backPulseKey={page}
        title={titleOf(page)}
        mode="overlay"
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
        handleContainerStyle={styles.sheetHandleContainer}
        avoidKeyboard
        sheetStyle={[
          styles.sheet,
          {
            //stacked pages cannot size the sheet
            height: windowHeight - insets.top - Spacing.xl2,
          },
        ]}
        //fills the settings window, stacked pages cannot size it
        desktopStyle={[styles.desktopCard, { height: "100%" }]}
      >
        <SheetBody
          style={styles.body}
          onLayout={(e) => {
            const width = e.nativeEvent.layout.width;
            setBodyWidth((prev) => (prev !== width ? width : prev));
          }}
        >
          <PageStack
            page={page}
            parentOf={parentOf}
            onBack={handleBack}
            titleOf={titleOf}
            renderPage={renderPage}
          />
          {page === "browse" && (
            <FloatingSearchBar
              label={t("hubMcp.searchPlaceholder")}
              onPress={openSearch}
              bottom={Spacing.xl2 + (isDesktop ? 0 : insets.bottom)}
            />
          )}
        </SheetBody>
      </DrawerSheet>

      <DrawerSheet
        visible={serverVisible && !!listing}
        onClose={() => setServerVisible(false)}
        onBack={serverPage !== "server" ? handleServerBack : undefined}
        backPulseKey={serverPage}
        title={serverTitleOf(serverPage)}
        mode="overlay"
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
        handleContainerStyle={styles.sheetHandleContainer}
        avoidKeyboard
        sheetStyle={[
          styles.sheet,
          {
            height: windowHeight - insets.top - Spacing.xl2,
          },
        ]}
        desktopStyle={[styles.desktopCard, { height: "100%" }]}
      >
        <SheetBody style={styles.body}>
          <PageStack
            page={serverPage}
            parentOf={serverParentOf}
            onBack={handleServerBack}
            titleOf={serverTitleOf}
            renderPage={renderServerPage}
          />
        </SheetBody>
      </DrawerSheet>

      <NotificationModal
        visible={confirmPartial}
        title={t("hubMcp.partialTitle")}
        message={t("hubMcp.partialMessage", { hub: getHubLabel() })}
        onClose={() => setConfirmPartial(false)}
        buttons={[
          {
            text: t("common.cancel"),
            style: "secondary",
            onPress: () => setConfirmPartial(false),
          },
          { text: t("hubMcp.install"), style: "primary", onPress: install },
        ]}
      />
    </>
  );
}

type HubFolderSheetProps = {
  start: string | undefined | null;
  visible: boolean;
  onPick: (path: string) => void;
  onClose: () => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//folder picker for a server already installed
export function HubFolderSheet({
  start,
  visible,
  onPick,
  onClose,
  isLargeScreen = false,
  isDesktop = false,
}: HubFolderSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { api } = useHubMcp(visible);
  const [folders, setFolders] = useState<McpFolders | null>(null);

  const open = (path?: string) => {
    if (!api) return;
    setFolders(null);
    api
      .folders(path)
      .then(setFolders)
      .catch(() => setFolders(null));
  };

  //each opening clears the last listing
  const [opened, setOpened] = useState(false);
  if (visible !== opened) {
    setOpened(visible);
    if (visible) setFolders(null);
  }
  //starts where the value points
  useEffect(() => {
    if (!visible || !api) return;
    let dropped = false;
    api
      .folders(start ?? undefined)
      .catch(() => api.folders())
      .then((found) => !dropped && setFolders(found));
    return () => {
      dropped = true;
    };
  }, [visible, api, start]);

  return (
    <DrawerSheet
      visible={visible}
      onClose={onClose}
      title={t("hubMcp.chooseFolder")}
      mode="overlay"
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      handleContainerStyle={styles.sheetHandleContainer}
      sheetStyle={[
        styles.sheet,
        {
          maxHeight: windowHeight - insets.top - Spacing.xl2,
        },
      ]}
      desktopStyle={styles.desktopFolderCard}
    >
      <SheetScrollView contentContainerStyle={styles.content}>
        <View style={styles.contentCard}>
          <McpFolderList folders={folders} onOpen={open} onUse={onPick} />
        </View>
      </SheetScrollView>
    </DrawerSheet>
  );
}

//same values as the add model sheet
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
    desktopFolderCard: {
      width: DESKTOP_FOLDER_CARD_WIDTH,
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
    body: {
      flex: 1,
    },
    content: {
      paddingHorizontal: Spacing.lg2,
      gap: Spacing.xxl2,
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
    floatingSearchSpacer: {
      height: FLOATING_SEARCH_SPACER_HEIGHT,
    },
    notice: {
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
    },
    contentCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
      padding: Spacing.md,
      overflow: "hidden",
    },
    settingRowVertical: {
      marginBottom: Spacing.xxl,
    },
    formRow: {
      flexDirection: "row",
      gap: Spacing.lg2,
    },
    formCol: {
      flex: 1,
      justifyContent: "space-between",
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
    highlightGroup: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    highlightGroupDisabled: {
      opacity: 0.5,
    },
    infoGroup: {
      borderWidth: 0,
    },
    infoValue: {
      flexShrink: 1,
      fontFamily: Fonts.body,
      fontSize: FontSizes.label,
      color: Colors.textMuted,
      textAlign: "right",
      maxWidth: "60%",
    },
    families: {
      gap: Spacing.xxl,
    },
    familyTitle: {
      marginBottom: Spacing.md,
    },
    carousel: {
      gap: Spacing.lg2,
    },
    carouselColumn: {
      gap: Spacing.lg2,
    },
    card: {
      width: "100%",
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: Colors.surface,
      borderRadius: Radius.huge,
      padding: Spacing.lg2,
      gap: Spacing.lg2,
      overflow: "hidden",
    },
    cardBgImage: {
      ...StyleSheet.absoluteFill,
      width: "100%",
      height: "100%",
    },
    cardBgTint: {
      ...StyleSheet.absoluteFill,
      backgroundColor: Colors.surfaceBlurTint,
    },
    cardBgPressed: {
      ...StyleSheet.absoluteFill,
      backgroundColor: Colors.surfacePressed,
    },
    cardLogoBox: {
      width: 64,
      height: 64,
      borderRadius: Radius.lg2,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    cardLogo: {
      width: "100%",
      height: "100%",
      borderRadius: Radius.lg2,
    },
    cardInfo: {
      flex: 1,
      justifyContent: "center",
      gap: Spacing.xs2,
    },
    cardName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.bodyMd,
      lineHeight: 18,
      color: Colors.textPrimary,
    },
    cardMeta: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.textMuted,
    },
    resultsCard: {
      gap: Spacing.md,
    },
    resultRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: Colors.surface,
      borderRadius: Radius.huge,
      padding: Spacing.lg2,
      gap: Spacing.lg2,
      overflow: "hidden",
    },
    resultLogoBox: {
      width: 48,
      height: 48,
      borderRadius: Radius.lg2,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    resultLogo: {
      width: "100%",
      height: "100%",
      borderRadius: Radius.lg2,
    },
    resultArrow: {
      width: 18,
      height: 18,
    },
    resultInfo: {
      flex: 1,
      gap: Spacing.xs2,
    },
    resultName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
    },
    rowMeta: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.micro,
      color: Colors.textMuted,
    },
    detailHeader: {
      flexDirection: "row",
      gap: Spacing.lg2,
    },
    detailInfo: {
      flex: 1,
    },
    detailName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.lg,
      color: Colors.textPrimary,
      marginBottom: Spacing.xs,
    },
    detailMeta: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.textSecondary,
      lineHeight: 20,
    },
    detailAction: {
      marginTop: Spacing.lg2,
    },
    detailSection: {
      marginTop: Spacing.xxl,
    },
  });
