import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  ImageStyle,
  Keyboard,
  Platform,
  Pressable,
  PressableStateCallbackType,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MODEL_CAPABILITY_KEYS } from "../../../constants/modelCapabilities";
import {
  CapabilityGradients,
  Fonts,
  FontSizes,
  LightColors,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import {
  type CatalogBrowse,
  familyPublisher,
  fetchModelDescription,
  getCatalogEntry,
  inferModelFamily,
  inferModelLabel,
  MIN_SEARCH_LENGTH,
  modelAvatarUrl,
  OTHER_FAMILY_ID,
  sameFamilyModels,
  similarModels,
} from "../../services/ai/providers/huggingFaceCatalog";
import ActionButton from "../ui/ActionButton";
import AppIcon from "../ui/AppIcon";
import { buzzPress } from "../ui/buzzPress";
import FloatingSearchBar, {
  FLOATING_SEARCH_SPACER_HEIGHT,
} from "../ui/FloatingSearchBar";
import Group from "../ui/Group";
import NotificationModal from "../ui/NotificationModal";
import { pressStyle } from "../ui/pressStyle";
import Skeleton, { DescriptionSkeleton } from "../ui/Skeleton";
import TextInputField from "../ui/TextInputField";
import DrawerSheet, { SheetBody, SheetScrollView } from "./DrawerSheet";
import {
  ModelHeaderBackdrop,
  ModelHeaderLogo,
  useIsWhiteAvatar,
} from "./HubModelsSection";
import PageStack from "./PageStack";
import VersionSelector, { type VersionFile } from "./VersionSelector";

import arrowIcon from "../../../assets/icons/arrow2.svg";
import bot2Icon from "../../../assets/icons/bot2.svg";
import brainIcon from "../../../assets/icons/brain2.svg";
import heartIcon from "../../../assets/icons/heart2.svg";
import homeIcon from "../../../assets/icons/home2.svg";
import downloadIcon from "../../../assets/icons/import2.svg";
import laptopIcon from "../../../assets/icons/laptop2.svg";
import micIcon from "../../../assets/icons/microphone2.svg";
import phoneIcon from "../../../assets/icons/phone2.svg";
import quickIcon from "../../../assets/icons/quick2.svg";
import tool2Icon from "../../../assets/icons/tool2.svg";
import visionIcon from "../../../assets/icons/visibility2.svg";

type CatalogCapabilityId = "tools" | "vision" | "audio" | "thinking";
const CAPABILITY_IDS: readonly CatalogCapabilityId[] = [
  "tools",
  "vision",
  "audio",
  "thinking",
];
const CAPABILITY_ICONS: Record<CatalogCapabilityId, typeof tool2Icon> = {
  tools: tool2Icon,
  vision: visionIcon,
  audio: micIcon,
  thinking: brainIcon,
};

const deviceIcon =
  Platform.OS === "android" || Platform.OS === "ios" ? phoneIcon : laptopIcon;

const DESKTOP_SIDEBAR_WIDTH = 220;
const DESKTOP_CARD_WIDTH = 1280;
const DESKTOP_DETAIL_WIDTH = 980;
const DESKTOP_VERSIONS_WIDTH = 560;
//leave peek of next column to hint horizontal scroll
const CAROUSEL_PEEK = 28;

export type CatalogCardModel = {
  id: string;
  repo: string;
  name: string;
  avatarUri: string;
  publisher?: string;
  file?: string;
  size?: number;
};

type CatalogFamily = {
  id: string;
  title: string;
  models: CatalogCardModel[];
};

export type CatalogSearchModel = {
  repo: string;
  name: string;
  avatarUri: string;
  meta: string;
  preferredFile?: string;
};

type CatalogCapability = {
  id: string;
  label: string;
  icon: any;
};

type CatalogRelatedSection = {
  title: string;
  models: CatalogCardModel[];
};

export type CatalogDetailResult = {
  files: VersionFile[];
  file?: string;
  recommendedFile?: string;
  publisher?: string;
  downloads?: number;
  capabilities?: string[];
  unavailableText?: string;
};

export type PendingCatalogDownload = {
  repo: string;
  name: string;
  file: string;
  size: number;
};

export type CatalogConfirmConfig = {
  title: string;
  message: string;
  confirmLabel: string;
  confirmDisabled?: boolean;
};

type CatalogCategory = {
  id: string;
  label: string;
  icon: any;
  colors: readonly [string, string];
  models: CatalogCardModel[];
};

export type ModelCatalogSheetProps = {
  visible: boolean;
  onClose: () => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
  initialSearchQuery?: string;
  browseTitle: string;
  searchPlaceholder: string;
  noResultsText: string;
  noFilesText: string;
  browse: CatalogBrowse;
  modelFitsDevice?: (repo: string) => boolean;
  familiesLoading: boolean;
  familiesFailed: boolean;
  showSkeleton?: boolean;
  searchReady?: boolean;
  search: (query: string, signal: AbortSignal) => Promise<CatalogSearchModel[]>;
  loadDetail: (repo: string, preferredFile?: string) => Promise<CatalogDetailResult>;
  installedFiles: (repo: string) => Set<string>;
  downloadingFiles: (repo: string) => Set<string>;
  fileMeta: (repo: string, file: string, size: number) => string;
  cardMeta: (model: CatalogCardModel) => string;
  getConfirmModal: (pending: PendingCatalogDownload) => CatalogConfirmConfig;
  onDownload: (pending: PendingCatalogDownload) => Promise<void>;
  onOpen?: () => void;
};

type TopTab = "browse" | "trending" | "liked";
type Page = TopTab | "search" | "category";

type DetailState = {
  repo: string;
  name: string;
  avatarUri: string;
  publisher?: string;
  downloads?: number;
  file?: string;
  recommendedFile?: string;
  files: VersionFile[] | null;
  capabilities?: CatalogCapability[];
  relatedSections?: CatalogRelatedSection[];
  unavailableText?: string;
  description?: string | null;
};

function toCardModel(repoId: string): CatalogCardModel {
  const entry = getCatalogEntry(repoId);
  return {
    id: repoId,
    repo: repoId,
    name: entry?.label ?? inferModelLabel(repoId),
    avatarUri: modelAvatarUrl(entry, repoId),
    publisher:
      familyPublisher(entry?.family ?? inferModelFamily(repoId)) || undefined,
  };
}

//compact download count for detail meta
function formatCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(count);
}

function CatalogLogo({
  uri,
  boxStyle,
  imageStyle,
  radius,
}: {
  uri: string;
  boxStyle: StyleProp<ViewStyle>;
  imageStyle: StyleProp<ImageStyle>;
  radius: number;
}) {
  const Colors = useColors();
  const isWhite = useIsWhiteAvatar(uri);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showFallback = !uri || failedUri === uri;

  return (
    <View style={boxStyle}>
      {showFallback ? (
        <AppIcon source={bot2Icon} size={28} tintColor={Colors.textMuted} />
      ) : (
        <Image
          source={{ uri }}
          style={imageStyle}
          resizeMode="cover"
          onError={() => setFailedUri(uri)}
        />
      )}
      {(isWhite || showFallback) && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderWidth: 2,
              borderColor: Colors.border,
              borderRadius: radius,
            },
          ]}
        />
      )}
    </View>
  );
}

//q4 keeps most quality at a quarter of the size
export function recommendedCatalogFile(files: VersionFile[]): VersionFile | undefined {
  return (
    files.find((f) => /q4_k_m/i.test(f.file)) ??
    files.find((f) => /q4/i.test(f.file)) ??
    files[0]
  );
}

//shared browse, search, detail and version sheet for local and sampler catalogs
export default function ModelCatalogSheet({
  visible,
  onClose,
  isLargeScreen = false,
  isDesktop = false,
  initialSearchQuery,
  browseTitle,
  searchPlaceholder,
  noResultsText,
  noFilesText,
  browse,
  modelFitsDevice,
  familiesLoading,
  familiesFailed,
  showSkeleton = false,
  searchReady = true,
  search,
  loadDetail,
  installedFiles,
  downloadingFiles,
  fileMeta,
  cardMeta,
  getConfirmModal,
  onDownload,
  onOpen,
}: ModelCatalogSheetProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [activeTab, setActiveTab] = useState<TopTab>("browse");
  const [page, setPage] = useState<Page>("browse");
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [fitsDeviceOnly, setFitsDeviceOnly] = useState(false);
  const [activeFilterCaps, setActiveFilterCaps] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CatalogSearchModel[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [handoff, setHandoff] = useState(false);
  const [detail, setDetail] = useState<DetailState | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [versionsVisible, setVersionsVisible] = useState(false);
  const [pending, setPending] = useState<PendingCatalogDownload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bodyWidth, setBodyWidth] = useState(0);
  const detailScrollRef = useRef<ScrollView>(null);

  //each opening resets to browse or requested search query
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    setVersionsVisible(false);
    setDetailVisible(false);
    setPending(null);
    if (visible) {
      const initial = initialSearchQuery?.trim() ?? "";
      setActiveTab("browse");
      setPage(initial ? "search" : "browse");
      setActiveCategoryId(null);
      setFitsDeviceOnly(false);
      setActiveFilterCaps([]);
      setQuery(initial);
      setResults([]);
      setSearchFailed(false);
      setSearchLoading(initial.length >= MIN_SEARCH_LENGTH);
      setHandoff(false);
      setDetail(null);
      setError(null);
    }
  }

  useEffect(() => {
    if (visible) onOpen?.();
  }, [visible, onOpen]);

  //typing settles before a round trip
  useEffect(() => {
    const text = query.trim();
    if (!visible || !searchReady || text.length < MIN_SEARCH_LENGTH) {
      if (text.length < MIN_SEARCH_LENGTH) {
        setResults([]);
        setSearchLoading(false);
        setSearchFailed(false);
      }
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchFailed(false);
      setSearchLoading(true);
      try {
        const found = await search(text, controller.signal);
        if (!controller.signal.aborted) setResults(found);
      } catch (e) {
        if (!controller.signal.aborted) {
          console.warn("Could not search models:", e);
          setSearchFailed(true);
        }
      } finally {
        if (!controller.signal.aborted) setSearchLoading(false);
      }
    }, 400);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, visible, searchReady, search]);

  const installedSet = useMemo(
    () => (detail ? installedFiles(detail.repo) : new Set<string>()),
    [detail, installedFiles],
  );
  const downloadingSet = useMemo(
    () => (detail ? downloadingFiles(detail.repo) : new Set<string>()),
    [detail, downloadingFiles],
  );
  const isFileBusy = useCallback(
    (file: string) => installedSet.has(file) || downloadingSet.has(file),
    [installedSet, downloadingSet],
  );
  const selectDetailFile = useCallback(
    (file: string) => setDetail((prev) => (prev ? { ...prev, file } : prev)),
    [],
  );

  const featuredModels = useMemo(
    () => browse.featured.map(toCardModel),
    [browse.featured],
  );
  const trendingModels = useMemo(
    () => browse.trending.map(toCardModel),
    [browse.trending],
  );
  const likedModels = useMemo(
    () => browse.liked.map(toCardModel),
    [browse.liked],
  );
  const popularModels = useMemo(
    () => browse.popular.map(toCardModel),
    [browse.popular],
  );
  const families = useMemo<CatalogFamily[]>(
    () =>
      browse.families.map((family) => ({
        id: family.id,
        title:
          family.id === OTHER_FAMILY_ID
            ? t("settings.llama.familyOther")
            : family.label,
        models: family.repoIds.map(toCardModel),
      })),
    [browse.families, t],
  );
  const categories = useMemo<CatalogCategory[]>(() => {
    const allRepoIds = browse.families.flatMap((family) => family.repoIds);
    if (allRepoIds.length === 0) return [];
    return CAPABILITY_IDS.map((capId) => ({
      id: capId,
      label: t(MODEL_CAPABILITY_KEYS[capId]),
      icon: CAPABILITY_ICONS[capId],
      colors: CapabilityGradients[capId],
      models: allRepoIds
        .filter((repoId) =>
          getCatalogEntry(repoId)?.capabilities?.includes(capId),
        )
        .map(toCardModel),
    })).filter((category) => category.models.length > 0);
  }, [browse.families, t]);

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === activeCategoryId) ?? null,
    [categories, activeCategoryId],
  );

  const parentOf = (p: Page): Page | null =>
    p === "search" || p === "category" ? activeTab : null;

  //android back steps up pages before closing
  const handleBack = () => {
    const parent = parentOf(page);
    if (parent === null) return false;
    Keyboard.dismiss();
    setHandoff(false);
    setPage(parent);
    return true;
  };

  const openSearch = () => {
    setQuery("");
    setResults([]);
    setSearchLoading(false);
    setSearchFailed(false);
    setHandoff(true);
    setPage("search");
  };

  const openModel = async (
    repo: string,
    name: string,
    avatarUri: string,
    publisher?: string,
    preferredFile?: string,
  ) => {
    Keyboard.dismiss();
    setVersionsVisible(false);
    if (detailVisible) {
      //related model swaps in place
      detailScrollRef.current?.scrollTo({ y: 0, animated: false });
    } else {
      setDetailVisible(true);
    }
    setError(null);
    setDetail({
      repo,
      name,
      avatarUri,
      publisher,
      file: preferredFile,
      files: null,
    });
    fetchModelDescription(repo).then((description) =>
      setDetail((prev) =>
        prev?.repo === repo ? { ...prev, description } : prev,
      ),
    );
    try {
      const loaded = await loadDetail(repo, preferredFile);
      setDetail((prev) => {
        if (prev?.repo !== repo) return prev;
        const recommended =
          loaded.recommendedFile ?? recommendedCatalogFile(loaded.files)?.file;
        const capabilities: CatalogCapability[] | undefined =
          loaded.capabilities
            ?.filter((c): c is CatalogCapabilityId =>
              CAPABILITY_IDS.includes(c as CatalogCapabilityId),
            )
            .map((c) => ({
              id: c,
              label: t(MODEL_CAPABILITY_KEYS[c]),
              icon: CAPABILITY_ICONS[c],
            }));
        const relatedSections: CatalogRelatedSection[] = [
          {
            title: t("settings.llama.otherModels"),
            models: similarModels(repo, 6, browse.families).map(toCardModel),
          },
          {
            title: t("settings.llama.sameFamily"),
            models: sameFamilyModels(repo, browse.families).map(toCardModel),
          },
        ].filter((section) => section.models.length > 0);
        return {
          ...prev,
          files: loaded.files,
          file: loaded.file ?? prev.file ?? recommended,
          recommendedFile: recommended,
          publisher: loaded.publisher ?? prev.publisher,
          downloads: loaded.downloads ?? prev.downloads,
          capabilities,
          relatedSections,
          unavailableText: loaded.unavailableText,
        };
      });
    } catch (e) {
      setDetail((prev) =>
        prev?.repo === repo ? { ...prev, files: [] } : prev,
      );
      setError(
        t("hubModels.failed", {
          error: e instanceof Error ? e.message : String(e),
        }),
      );
    }
  };

  const download = async () => {
    const target = pending;
    setPending(null);
    if (!target) return;
    try {
      await onDownload(target);
      setVersionsVisible(false);
      setDetailVisible(false);
      onClose();
    } catch (e) {
      setVersionsVisible(false);
      setError(
        t("hubModels.failed", {
          error: e instanceof Error ? e.message : String(e),
        }),
      );
    }
  };

  const isMobile = !isLargeScreen && !isDesktop;
  const sidePadding = isDesktop ? Spacing.lg2 : Spacing.md;
  const contentStyle = [styles.content, { paddingHorizontal: sidePadding }];
  const columns = isMobile ? 1 : isDesktop ? 3 : 2;
  const gridInnerWidth = Math.max(
    0,
    bodyWidth - sidePadding * 2 - Spacing.md * 2,
  );
  const cardWidth =
    gridInnerWidth > 0
      ? Math.floor(
          (gridInnerWidth - Spacing.lg2 * columns - CAROUSEL_PEEK) / columns,
        )
      : 280;

  const renderHoverBg = (uri: string) => (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image
        source={{ uri }}
        blurRadius={100}
        style={styles.cardBgImage}
        resizeMode="cover"
      />
      <View style={styles.cardBgTint} />
    </View>
  );

  const renderCard = (model: CatalogCardModel) => {
    const uri = model.avatarUri;
    const meta = cardMeta(model);
    return (
      <Pressable
        key={model.id}
        onPress={() =>
          openModel(model.repo, model.name, uri, model.publisher, model.file)
        }
        style={styles.card}
      >
        {({
          pressed,
          hovered,
        }: PressableStateCallbackType & { hovered?: boolean }) => (
          <>
            {(pressed || hovered) && renderHoverBg(uri)}
            <CatalogLogo
              uri={uri}
              boxStyle={styles.cardLogoBox}
              imageStyle={styles.cardLogo}
              radius={Radius.lg2}
            />
            <View style={styles.cardInfo}>
              <Text style={styles.cardName} numberOfLines={2}>
                {model.name}
              </Text>
              <Text style={styles.cardMeta} numberOfLines={1}>
                {meta}
              </Text>
            </View>
          </>
        )}
      </Pressable>
    );
  };

  //pair models into two-row columns for horizontal scrolling
  const renderCarousel = (models: CatalogCardModel[]) => {
    const columnsList: CatalogCardModel[][] = [];
    for (let i = 0; i < models.length; i += 2) {
      columnsList.push(models.slice(i, i + 2));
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

  const renderResult = (item: CatalogSearchModel) => {
    const uri = item.avatarUri;
    return (
      <Pressable
        key={item.repo}
        onPress={() =>
          openModel(
            item.repo,
            item.name,
            uri,
            undefined,
            item.preferredFile,
          )
        }
        style={styles.resultRow}
      >
        {({
          pressed,
          hovered,
        }: PressableStateCallbackType & { hovered?: boolean }) => (
          <>
            {(pressed || hovered) && renderHoverBg(uri)}
            <CatalogLogo
              uri={uri}
              boxStyle={styles.resultLogoBox}
              imageStyle={styles.resultLogo}
              radius={Radius.lg2}
            />
            <View style={styles.resultInfo}>
              <Text style={styles.resultName} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={styles.rowMeta} numberOfLines={1}>
                {item.meta}
              </Text>
            </View>
            <AppIcon
              source={arrowIcon}
              style={styles.resultArrow}
              tintColor={Colors.textMuted}
            />
          </>
        )}
      </Pressable>
    );
  };

  const renderCompactCard = (model: CatalogCardModel) => {
    const uri = model.avatarUri;
    const meta = cardMeta(model);
    return (
      <Pressable
        key={model.id}
        onPress={() =>
          openModel(model.repo, model.name, uri, model.publisher, model.file)
        }
        style={styles.compactCard}
      >
        {({
          pressed,
          hovered,
        }: PressableStateCallbackType & { hovered?: boolean }) => (
          <>
            {(pressed || hovered) && renderHoverBg(uri)}
            <CatalogLogo
              uri={uri}
              boxStyle={styles.compactLogoBox}
              imageStyle={styles.compactLogo}
              radius={Radius.huge}
            />
            <Text style={styles.compactName} numberOfLines={2}>
              {model.name}
            </Text>
            <Text style={styles.compactMeta} numberOfLines={1}>
              {meta}
            </Text>
          </>
        )}
      </Pressable>
    );
  };

  const renderCompactRow = (models: CatalogCardModel[]) => (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.carousel}
    >
      {models.map(renderCompactCard)}
    </ScrollView>
  );

  const renderCategoriesRow = (items: CatalogCategory[]) => (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.carousel}
      snapToInterval={!isDesktop ? cardWidth + Spacing.lg2 : undefined}
      snapToAlignment="start"
      decelerationRate={!isDesktop ? "fast" : "normal"}
    >
      {items.map((category) => (
        <Pressable
          key={category.id}
          onPress={() => {
            setActiveCategoryId(category.id);
            setPage("category");
          }}
        >
          <LinearGradient
            colors={category.colors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.categoryCard, { width: cardWidth }]}
          >
            <Text style={styles.categoryLabel} numberOfLines={1}>
              {category.label}
            </Text>
            <AppIcon
              source={category.icon}
              style={styles.categoryIcon}
              tintColor={LightColors.textPrimary}
            />
          </LinearGradient>
        </Pressable>
      ))}
    </ScrollView>
  );

  const primaryFamilies = families.slice(0, 2);
  const middleFamilies = families.slice(2, 4);
  const remainingFamilies = families.slice(4);

  const renderFamily = (family: CatalogFamily) => (
    <View key={family.id}>
      <Text style={[styles.settingLabel, styles.familyTitle]}>
        {family.title}
      </Text>
      {family.id === OTHER_FAMILY_ID
        ? renderCompactRow(family.models)
        : renderCarousel(family.models)}
    </View>
  );

  const browseList =
    familiesLoading && families.length === 0 ? (
      showSkeleton ? (
        <View style={styles.families}>
          {[0, 1].map((familyIndex) => (
            <View key={familyIndex}>
              <Skeleton
                width={120}
                height={18}
                borderRadius={Radius.sm}
                style={styles.familyTitle}
              />
              <View style={styles.carouselSkeleton}>
                {[0, 1].map((colIndex) => (
                  <View
                    key={colIndex}
                    style={[styles.carouselColumn, { width: cardWidth }]}
                  >
                    <Skeleton height={88} borderRadius={Radius.huge} />
                    <Skeleton height={88} borderRadius={Radius.huge} />
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.helpText}>{t("settings.llama.loading")}</Text>
      )
    ) : familiesFailed && families.length === 0 ? (
      <Text style={styles.helpText}>{t("settings.llama.loadFailed")}</Text>
    ) : families.length === 0 ? (
      <Text style={styles.helpText}>{t("settings.llama.loading")}</Text>
    ) : (
      <View style={styles.families}>
        {primaryFamilies.map(renderFamily)}
        {!!popularModels?.length && (
          <View>
            <Text style={[styles.settingLabel, styles.familyTitle]}>
              {t("settings.llama.mostPopular")}
            </Text>
            {renderCompactRow(popularModels)}
          </View>
        )}
        {middleFamilies.map(renderFamily)}
        {!!categories?.length && (
          <View>
            <Text style={[styles.settingLabel, styles.familyTitle]}>
              {t("settings.llama.categories")}
            </Text>
            {renderCategoriesRow(categories)}
          </View>
        )}
        {remainingFamilies.map(renderFamily)}
      </View>
    );

  const capRepos = useMemo(
    () =>
      new Map(
        (categories ?? []).map((c) => [
          c.id,
          new Set(c.models.map((m) => m.repo)),
        ]),
      ),
    [categories],
  );

  const matchesFilters = useCallback(
    (repo: string) => {
      if (fitsDeviceOnly && modelFitsDevice && !modelFitsDevice(repo)) {
        return false;
      }
      for (const capId of activeFilterCaps) {
        if (!capRepos.get(capId)?.has(repo)) return false;
      }
      return true;
    },
    [fitsDeviceOnly, modelFitsDevice, activeFilterCaps, capRepos],
  );

  const toggleCap = (capId: string) =>
    setActiveFilterCaps((prev) =>
      prev.includes(capId)
        ? prev.filter((id) => id !== capId)
        : [...prev, capId],
    );

  const renderFilterPill = (
    key: string,
    icon: any,
    label: string,
    active: boolean,
    onPress: () => void,
  ) => (
    <Pressable
      key={key}
      onPress={buzzPress(onPress)}
      style={pressStyle(
        [styles.filterPill, active && styles.filterPillActive],
        active ? "primary" : "surface",
      )}
    >
      <AppIcon
        source={icon}
        size={14}
        tintColor={active ? Colors.textOnPrimary : Colors.textPrimary}
      />
      <Text
        style={[
          styles.filterPillText,
          active && styles.filterPillTextActive,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );

  const renderFilterRow = () =>
    modelFitsDevice || categories.length > 0 ? (
      <View style={styles.filterRow}>
        {modelFitsDevice &&
          renderFilterPill(
            "fits-device",
            deviceIcon,
            t("settings.llama.fitsDevice"),
            fitsDeviceOnly,
            () => setFitsDeviceOnly((v) => !v),
          )}
        {categories.length > 0 && (
          <View style={styles.filterRow}>
            {categories.map((category) =>
              renderFilterPill(
                category.id,
                category.icon,
                category.label,
                activeFilterCaps.includes(category.id),
                () => toggleCap(category.id),
              ),
            )}
          </View>
        )}
      </View>
    ) : null;

  const filteredResults = results.filter((item) => matchesFilters(item.repo));

  //nothing until a query goes out
  const searchList = searchLoading ? (
    <Text style={[styles.helpText, { textAlign: "center" }]}>
      {t("settings.llama.loading")}
    </Text>
  ) : searchFailed ? (
    <Text style={[styles.helpText, { textAlign: "center" }]}>
      {t("settings.llama.loadFailed")}
    </Text>
  ) : results.length > 0 ? (
    <>
      <View style={styles.searchResultsHeader}>
        <Text style={styles.searchResultsTitle}>
          {t("conversations.search.results")}
        </Text>
      </View>
      <View style={[styles.contentCard, styles.resultsCard]}>
        {renderFilterRow()}
        {filteredResults.length > 0 ? (
          filteredResults.map(renderResult)
        ) : (
          <Text style={styles.helpText}>{noResultsText}</Text>
        )}
      </View>
    </>
  ) : (
    query.trim().length >= MIN_SEARCH_LENGTH && (
      <Text style={[styles.helpText, { textAlign: "center" }]}>
        {noResultsText}
      </Text>
    )
  );

  const detailFiles = detail?.files ?? null;
  const recommended = detailFiles
    ? detailFiles.find((f) => f.file === detail?.recommendedFile) ??
      recommendedCatalogFile(detailFiles)
    : undefined;
  //fall back when pick is missing
  const chosen =
    detailFiles?.find((f) => f.file === detail?.file) ?? recommended;
  const chosenBusy = !chosen || isFileBusy(chosen.file);

  const renderDetail = () => {
    if (!detail) return null;
    const {
      repo,
      name,
      avatarUri,
      publisher,
      downloads,
      files,
      capabilities,
      relatedSections,
      unavailableText,
      description,
    } = detail;
    const allBusy = !files?.length || files.every((f) => isFileBusy(f.file));
    const allInstalled =
      !!files?.length && files.every((f) => installedSet.has(f.file));

    return (
      <>
        <View style={styles.contentCard}>
          <ModelHeaderBackdrop uri={avatarUri} />
          <View style={styles.detailHeader}>
            <ModelHeaderLogo uri={avatarUri} />
            <View style={styles.detailInfo}>
              <Text style={styles.detailName}>{name}</Text>
              {!!publisher && (
                <Text style={styles.detailMeta}>{publisher}</Text>
              )}
              {!files ? (
                <Skeleton
                  width={72}
                  height={14}
                  borderRadius={Radius.sm}
                  style={{ marginTop: Spacing.xs2 }}
                />
              ) : (
                <Text style={styles.detailMeta}>
                  {chosen
                    ? fileMeta(repo, chosen.file, chosen.size)
                    : unavailableText ?? noFilesText}
                </Text>
              )}
              {downloads !== undefined && (
                <Text style={styles.detailMeta}>
                  {t("hubModels.downloads", {
                    count: formatCount(downloads),
                  })}
                </Text>
              )}
            </View>
          </View>

          <Group
            style={[
              styles.highlightGroup,
              styles.detailDownload,
              allBusy && styles.highlightGroupDisabled,
            ]}
          >
            <ActionButton
              icon={downloadIcon}
              label={
                allInstalled
                  ? t("settings.llama.installed")
                  : t("settings.llama.downloadAction")
              }
              variant="highlight"
              disabled={allBusy}
              onPress={() => {
                setError(null);
                if (files?.length === 1 && chosen) {
                  setPending({
                    repo,
                    name,
                    file: chosen.file,
                    size: chosen.size,
                  });
                  return;
                }
                if (files && chosen && isFileBusy(chosen.file)) {
                  const next = recommendedCatalogFile(
                    files.filter((f) => !isFileBusy(f.file)),
                  );
                  if (next) selectDetailFile(next.file);
                }
                setVersionsVisible(true);
              }}
            />
          </Group>
          {!!error && (
            <Text style={[styles.helpText, { marginTop: Spacing.md }]}>
              {error}
            </Text>
          )}

          {!!capabilities?.length && (
            <>
              <Text style={[styles.settingLabel, styles.detailSection]}>
                {t("settings.ollama.capabilities")}
              </Text>
              <View style={styles.capabilitiesRow}>
                {capabilities.map((capability) => (
                  <View key={capability.id} style={styles.capabilityRow}>
                    <AppIcon
                      source={capability.icon}
                      style={styles.capabilityIcon}
                      tintColor={Colors.textSecondary}
                    />
                    <Text style={styles.detailMeta}>{capability.label}</Text>
                  </View>
                ))}
              </View>
            </>
          )}

          {description !== "" && (
            <>
              <Text style={[styles.settingLabel, styles.detailSection]}>
                {t("settings.llama.description")}
              </Text>
              {description === undefined ? (
                <DescriptionSkeleton />
              ) : (
                <Text style={styles.helpText}>
                  {description ?? t("settings.llama.noDescription")}
                </Text>
              )}
            </>
          )}
        </View>

        {relatedSections && relatedSections.length > 0 && (
          <View style={[styles.contentCard, styles.families]}>
            {relatedSections.map((section) => (
              <View key={section.title}>
                <Text style={[styles.settingLabel, styles.familyTitle]}>
                  {section.title}
                </Text>
                {renderCarousel(section.models)}
              </View>
            ))}
          </View>
        )}
      </>
    );
  };

  const renderSearchField = () => (
    <Group>
      <TextInputField
        variant="search"
        placeholder={searchPlaceholder}
        value={query}
        onChangeText={setQuery}
        onFocus={() => setHandoff(false)}
        autoFocus={handoff}
      />
    </Group>
  );

  const renderFeaturedSection = () => {
    if (!featuredModels?.length) return null;
    const single = featuredModels.length === 1;
    const sectionWidth = Math.max(0, bodyWidth - sidePadding * 2);
    const bannerWidth =
      sectionWidth > 0
        ? single
          ? sectionWidth
          : sectionWidth - CAROUSEL_PEEK
        : 320;
    const renderBanner = (model: CatalogCardModel) => {
      const uri = model.avatarUri;
      return (
        <Pressable
          key={`featured-${model.id}`}
          onPress={() =>
            openModel(model.repo, model.name, uri, model.publisher, model.file)
          }
          style={[
            styles.featuredCard,
            single ? styles.featuredCardFull : { width: bannerWidth },
          ]}
        >
          {renderHoverBg(uri)}
          <View style={styles.featuredRow}>
            <View style={styles.featuredLogoWrap}>
              {/* crisp offset shadow matching topbar */}
              <View style={styles.featuredLogoShadow} />
              <CatalogLogo
                uri={uri}
                boxStyle={styles.featuredLogoBox}
                imageStyle={styles.featuredLogo}
                radius={Radius.huge}
              />
            </View>
            <View style={styles.featuredInfo}>
              <Text style={styles.featuredEyebrow} numberOfLines={1}>
                {t("settings.llama.featuredNew")}
              </Text>
              <Text style={styles.featuredName} numberOfLines={2}>
                {model.name}
              </Text>
            </View>
          </View>
          <View style={styles.featuredPill}>
            <Text style={styles.featuredPillText}>
              {t("settings.llama.featuredMore")}
            </Text>
            <AppIcon
              source={arrowIcon}
              style={styles.featuredPillArrow}
              tintColor={Colors.textPrimary}
            />
          </View>
        </Pressable>
      );
    };
    if (single) return renderBanner(featuredModels[0]);
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.carousel}
        snapToInterval={bannerWidth + Spacing.lg2}
        snapToAlignment="start"
        decelerationRate="fast"
      >
        {featuredModels.map(renderBanner)}
      </ScrollView>
    );
  };

  const isTopLevelTab = (p: Page) =>
    p === "browse" || p === "trending" || p === "liked";

  const renderTabList = (p: "trending" | "liked") => {
    const sourceList =
      p === "liked"
        ? likedModels
        : trendingModels.length
          ? trendingModels
          : featuredModels;
    const visibleList = sourceList.filter((m) => matchesFilters(m.repo));
    return (
      <View style={[styles.contentCard, styles.categoryList]}>
        {renderFilterRow()}
        {visibleList.length ? (
          visibleList.map(renderCard)
        ) : (
          <Text style={styles.helpText}>{noResultsText}</Text>
        )}
      </View>
    );
  };

  const sidebarTabs: { id: TopTab; icon: typeof homeIcon; label: string }[] = [
    { id: "browse", icon: homeIcon, label: t("settings.llama.all") },
    { id: "trending", icon: quickIcon, label: t("settings.llama.trending") },
    { id: "liked", icon: heartIcon, label: t("settings.llama.mostLiked") },
  ];

  const renderTabs = () =>
    sidebarTabs.map((tab) => {
      const active = page === tab.id;
      return (
        <Pressable
          key={tab.id}
          onPress={buzzPress(() => {
            Keyboard.dismiss();
            setHandoff(false);
            setActiveCategoryId(null);
            setActiveTab(tab.id);
            setPage(tab.id);
          })}
          style={pressStyle(styles.tab, "subtle")}
        >
          <AppIcon
            source={tab.icon}
            size={18}
            tintColor={active ? Colors.primary : Colors.textPrimary}
          />
          <Text
            style={[styles.tabText, active && styles.tabTextActive]}
            numberOfLines={1}
          >
            {tab.label}
          </Text>
        </Pressable>
      );
    });

  //catalog and search push like settings pages
  const renderPage = (p: Page) => (
    <View style={styles.body}>
      <SheetScrollView
        contentContainerStyle={contentStyle}
        keyboardShouldPersistTaps="handled"
      >
        {!isDesktop && isTopLevelTab(p) && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.tabsScroll}
            contentContainerStyle={styles.tabsRow}
          >
            {renderTabs()}
          </ScrollView>
        )}
        {p === "browse" ? (
          <>
            {renderFeaturedSection()}
            <View style={styles.contentCard}>{browseList}</View>
          </>
        ) : p === "trending" || p === "liked" ? (
          renderTabList(p)
        ) : p === "category" ? (
          <View style={[styles.contentCard, styles.categoryList]}>
            {activeCategory?.models.length ? (
              activeCategory.models.map(renderCard)
            ) : (
              <Text style={styles.helpText}>{noResultsText}</Text>
            )}
          </View>
        ) : (
          <>
            <View style={styles.contentCard}>{renderSearchField()}</View>
            {searchList}
          </>
        )}
        {isTopLevelTab(p) && <View style={styles.floatingSearchSpacer} />}
      </SheetScrollView>
      {isTopLevelTab(p) && (
        <FloatingSearchBar
          label={searchPlaceholder}
          onPress={openSearch}
          bottom={Spacing.xl2 + (isDesktop ? 0 : insets.bottom)}
        />
      )}
    </View>
  );

  const titleOf = (p: Page) =>
    p === "search"
      ? t("settings.nav.search.title")
      : p === "category"
        ? (activeCategory?.label ?? browseTitle)
        : browseTitle;

  const confirmModal = pending ? getConfirmModal(pending) : null;

  const sheetBody = (
    <SheetBody
      style={styles.body}
      onLayout={(e) => {
        const width = e.nativeEvent.layout.width;
        setBodyWidth((prev) => (prev !== width ? width : prev));
      }}
    >
      <PageStack
        key={activeTab}
        page={page}
        parentOf={parentOf}
        onBack={handleBack}
        titleOf={titleOf}
        renderPage={renderPage}
      />
    </SheetBody>
  );

  return (
    <>
      <DrawerSheet
        visible={visible}
        onClose={onClose}
        onBack={parentOf(page) !== null ? handleBack : undefined}
        backPulseKey={page}
        disableButtonScroll={isDesktop}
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
        {isDesktop ? (
          <View style={styles.desktopBody}>
            <View style={styles.sidebar}>{renderTabs()}</View>
            {sheetBody}
          </View>
        ) : (
          sheetBody
        )}
      </DrawerSheet>

      <DrawerSheet
        visible={detailVisible && !!detail}
        onClose={() => {
          setVersionsVisible(false);
          setDetailVisible(false);
        }}
        title={detail?.repo ?? browseTitle}
        mode="overlay"
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
        handleContainerStyle={styles.sheetHandleContainer}
        sheetStyle={[
          styles.sheet,
          {
            height: windowHeight - insets.top - Spacing.xl2,
          },
        ]}
        desktopStyle={[styles.detailDesktopCard, { height: "100%" }]}
      >
        <SheetScrollView
          ref={detailScrollRef}
          contentContainerStyle={contentStyle}
          keyboardShouldPersistTaps="handled"
        >
          {renderDetail()}
        </SheetScrollView>
      </DrawerSheet>

      <DrawerSheet
        visible={versionsVisible && !!detail && !!detailFiles?.length}
        onClose={() => setVersionsVisible(false)}
        title={t("hubModels.versions")}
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
        desktopStyle={styles.versionsDesktopCard}
      >
        <SheetScrollView contentContainerStyle={contentStyle}>
          {!!detail && !!detailFiles?.length && (
            <>
              <View style={styles.contentCard}>
                <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
                  <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
                    {t("hubModels.versionsHelp")}
                  </Text>
                  <Group style={styles.versionsGroup}>
                    <VersionSelector
                      key={detail.repo}
                      files={detailFiles}
                      selectedFile={chosen?.file}
                      recommendedFileName={recommended?.file}
                      installed={installedSet}
                      downloading={downloadingSet}
                      fileMeta={(file, size) =>
                        fileMeta(detail.repo, file, size)
                      }
                      onSelect={selectDetailFile}
                    />
                  </Group>
                </View>
              </View>

              <View style={styles.contentCard}>
                <Group
                  style={[
                    styles.highlightGroup,
                    chosenBusy && styles.highlightGroupDisabled,
                  ]}
                >
                  <ActionButton
                    icon={downloadIcon}
                    label={
                      chosen && installedSet.has(chosen.file)
                        ? t("settings.llama.installed")
                        : t("settings.llama.downloadAction")
                    }
                    variant="highlight"
                    disabled={chosenBusy}
                    onPress={() =>
                      chosen &&
                      setPending({
                        repo: detail.repo,
                        name: detail.name,
                        file: chosen.file,
                        size: chosen.size,
                      })
                    }
                  />
                </Group>
              </View>
            </>
          )}
        </SheetScrollView>
      </DrawerSheet>

      <NotificationModal
        visible={!!pending && !!confirmModal}
        title={confirmModal?.title ?? ""}
        message={confirmModal?.message ?? ""}
        onClose={() => setPending(null)}
        buttons={[
          {
            text: t("common.cancel"),
            style: "secondary",
            onPress: () => setPending(null),
          },
          {
            text: confirmModal?.confirmLabel ?? t("hubModels.download"),
            style: "primary",
            disabled: confirmModal?.confirmDisabled,
            onPress: download,
          },
        ]}
      />
    </>
  );
}

//same values as the on-device add model sheet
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
    detailDesktopCard: {
      width: DESKTOP_DETAIL_WIDTH,
    },
    versionsDesktopCard: {
      width: DESKTOP_VERSIONS_WIDTH,
    },
    desktopBody: {
      flex: 1,
      flexDirection: "row",
    },
    sidebar: {
      width: DESKTOP_SIDEBAR_WIDTH,
      //clear floating close button
      paddingTop: 40 + Spacing.md,
      paddingLeft: Spacing.lg2,
      gap: Spacing.xs,
    },
    tabsScroll: {
      flexGrow: 0,
    },
    tabsRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.xxl,
      paddingHorizontal: Spacing.xs,
    },
    tab: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.md,
      paddingHorizontal: Spacing.lg,
      paddingVertical: Spacing.xs,
      borderRadius: Radius.md,
      flexShrink: 0,
    },
    tabText: {
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
      fontFamily: Fonts.mono,
      flexShrink: 1,
    },
    tabTextActive: {
      color: Colors.primary,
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
    floatingSearchSpacer: {
      height: FLOATING_SEARCH_SPACER_HEIGHT,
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
    highlightGroup: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    highlightGroupDisabled: {
      opacity: 0.5,
    },
    versionsGroup: {
      padding: Spacing.sm,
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
    carouselSkeleton: {
      flexDirection: "row",
      gap: Spacing.lg2,
      overflow: "hidden",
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
    featuredCard: {
      minHeight: 152,
      justifyContent: "center",
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      padding: Spacing.xxl,
      overflow: "hidden",
    },
    featuredCardFull: {
      width: "100%",
    },
    featuredRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.xxl,
    },
    featuredLogoWrap: {
      position: "relative",
      width: 96,
      height: 96,
    },
    featuredLogoShadow: {
      position: "absolute",
      top: 4,
      left: -4,
      right: 4,
      bottom: -4,
      backgroundColor: Colors.shadowInk,
      borderRadius: Radius.huge,
    },
    featuredLogoBox: {
      width: 96,
      height: 96,
      borderRadius: Radius.huge,
      backgroundColor: Colors.logoTile,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    featuredLogo: {
      width: "100%",
      height: "100%",
    },
    featuredInfo: {
      flex: 1,
      justifyContent: "center",
      gap: Spacing.xs2,
      paddingBottom: Spacing.xl2,
    },
    featuredEyebrow: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.bodyMd,
      color: Colors.textPrimary,
    },
    featuredName: {
      fontFamily: Fonts.display,
      fontSize: FontSizes.displaySm,
      lineHeight: 26,
      color: Colors.textPrimary,
    },
    featuredPill: {
      position: "absolute",
      right: Spacing.lg2,
      bottom: Spacing.lg2,
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.xs,
      backgroundColor: Colors.surface,
      borderRadius: Radius.pill,
      paddingHorizontal: Spacing.xl,
      paddingVertical: Spacing.sm,
    },
    featuredPillText: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.textPrimary,
    },
    featuredPillArrow: {
      width: 14,
      height: 14,
    },
    cardBgImage: {
      ...StyleSheet.absoluteFill,
    },
    cardBgTint: {
      ...StyleSheet.absoluteFill,
      backgroundColor: Colors.surfaceBlurTint,
    },
    cardLogoBox: {
      width: 64,
      height: 64,
      borderRadius: Radius.lg2,
      backgroundColor: Colors.logoTile,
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
    compactCard: {
      width: 140,
      alignItems: "center",
      backgroundColor: Colors.surface,
      borderRadius: Radius.huge,
      padding: Spacing.lg2,
      gap: Spacing.sm,
      overflow: "hidden",
    },
    compactLogoBox: {
      width: 84,
      height: 84,
      borderRadius: Radius.huge,
      backgroundColor: Colors.logoTile,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    compactLogo: {
      width: "100%",
      height: "100%",
      borderRadius: Radius.huge,
    },
    compactName: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.bodyMd,
      lineHeight: 18,
      color: Colors.textPrimary,
      textAlign: "center",
    },
    compactMeta: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.textMuted,
      textAlign: "center",
    },
    categoryCard: {
      height: 88,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderRadius: Radius.huge,
      paddingHorizontal: Spacing.xl2,
      paddingVertical: Spacing.lg2,
      overflow: "hidden",
    },
    categoryLabel: {
      flex: 1,
      alignSelf: "flex-end",
      fontFamily: Fonts.body,
      fontSize: FontSizes.displaySm,
      color: LightColors.textPrimary,
      opacity: 0.85,
    },
    categoryIcon: {
      width: 48,
      height: 48,
      opacity: 0.35,
    },
    categoryList: {
      gap: Spacing.md,
    },
    filterRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: Spacing.sm,
    },
    filterPill: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.xs,
      backgroundColor: Colors.surface,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.pill,
      paddingHorizontal: Spacing.xl2,
      paddingVertical: Spacing.sm,
    },
    filterPillActive: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    filterPillText: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.label,
      color: Colors.textPrimary,
    },
    filterPillTextActive: {
      color: Colors.textOnPrimary,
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
      backgroundColor: Colors.logoTile,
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
    capabilitiesRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: Spacing.lg2,
      marginTop: Spacing.xs,
      paddingHorizontal: Spacing.md,
    },
    capabilityRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.xs2,
    },
    capabilityIcon: {
      width: 14,
      height: 14,
    },
    detailDownload: {
      marginTop: Spacing.lg2,
    },
    detailSection: {
      marginTop: Spacing.xxl,
    },
  });
