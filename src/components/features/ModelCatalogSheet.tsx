import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import { fileStem } from "../../hooks/useHubModels";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import {
  fetchModelDescription,
  MIN_SEARCH_LENGTH,
} from "../../services/ai/providers/huggingFaceCatalog";
import ActionButton from "../ui/ActionButton";
import AppIcon from "../ui/AppIcon";
import FloatingSearchBar, {
  FLOATING_SEARCH_SPACER_HEIGHT,
} from "../ui/FloatingSearchBar";
import Group from "../ui/Group";
import NotificationModal from "../ui/NotificationModal";
import Skeleton, { DescriptionSkeleton } from "../ui/Skeleton";
import TextInputField from "../ui/TextInputField";
import DrawerSheet, { SheetBody, SheetScrollView } from "./DrawerSheet";
import { ModelHeaderBackdrop, ModelHeaderLogo } from "./HubModelsSection";
import PageStack from "./PageStack";
import VersionSelector, { type VersionFile } from "./VersionSelector";

import arrowIcon from "../../../assets/icons/arrow2.svg";
import downloadIcon from "../../../assets/icons/import2.svg";

const DESKTOP_CARD_WIDTH = 840;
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

export type CatalogFamily = {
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

export type CatalogCapability = {
  id: string;
  label: string;
  icon: any;
};

export type CatalogRelatedSection = {
  title: string;
  models: CatalogCardModel[];
};

export type CatalogDetailResult = {
  files: VersionFile[];
  file?: string;
  recommendedFile?: string;
  publisher?: string;
  capabilities?: CatalogCapability[];
  relatedSections?: CatalogRelatedSection[];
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
  families: CatalogFamily[];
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

type Page = "browse" | "search";

type DetailState = {
  repo: string;
  name: string;
  avatarUri: string;
  publisher?: string;
  file?: string;
  recommendedFile?: string;
  files: VersionFile[] | null;
  capabilities?: CatalogCapability[];
  relatedSections?: CatalogRelatedSection[];
  unavailableText?: string;
  description?: string | null;
};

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
  families,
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

  const [page, setPage] = useState<Page>("browse");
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
      setPage(initial ? "search" : "browse");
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

  const parentOf = (p: Page): Page | null => (p === "search" ? "browse" : null);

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
        return {
          ...prev,
          files: loaded.files,
          file: loaded.file ?? prev.file ?? recommended,
          recommendedFile: recommended,
          publisher: loaded.publisher ?? prev.publisher,
          capabilities: loaded.capabilities,
          relatedSections: loaded.relatedSections,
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
        }: PressableStateCallbackType & { hovered?: boolean }) => {
          const active = pressed || hovered;
          return (
            <>
              {active && (
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <Image
                    source={{ uri }}
                    blurRadius={100}
                    style={styles.cardBgImage}
                    resizeMode="cover"
                  />
                  <View style={styles.cardBgTint} />
                </View>
              )}
              <View style={styles.cardLogoBox}>
                <Image
                  source={{ uri }}
                  style={styles.cardLogo}
                  resizeMode="cover"
                />
              </View>
              <View style={styles.cardInfo}>
                <Text style={styles.cardName} numberOfLines={2}>
                  {model.name}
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
        }: PressableStateCallbackType & { hovered?: boolean }) => {
          const active = pressed || hovered;
          return (
            <>
              {active && (
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <Image
                    source={{ uri }}
                    blurRadius={100}
                    style={styles.cardBgImage}
                    resizeMode="cover"
                  />
                  <View style={styles.cardBgTint} />
                </View>
              )}
              <View style={styles.resultLogoBox}>
                <Image
                  source={{ uri }}
                  style={styles.resultLogo}
                  resizeMode="cover"
                />
              </View>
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
          );
        }}
      </Pressable>
    );
  };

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
        {families.map((family) => (
          <View key={family.id}>
            <Text style={[styles.settingLabel, styles.familyTitle]}>
              {family.title}
            </Text>
            {renderCarousel(family.models)}
          </View>
        ))}
      </View>
    );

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
        {results.map(renderResult)}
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
              {!!chosen && (
                <Text style={styles.detailMeta}>{fileStem(chosen.file)}</Text>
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

  //catalog and search push like settings pages
  const renderPage = (p: Page) => (
    <SheetScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {p === "browse" ? (
        <View style={styles.contentCard}>{browseList}</View>
      ) : (
        <>
          <View style={styles.contentCard}>{renderSearchField()}</View>
          {searchList}
        </>
      )}
      {p === "browse" && <View style={styles.floatingSearchSpacer} />}
    </SheetScrollView>
  );

  const titleOf = (p: Page) =>
    p === "search" ? t("settings.nav.search.title") : browseTitle;

  const confirmModal = pending ? getConfirmModal(pending) : null;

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
              label={searchPlaceholder}
              onPress={openSearch}
              bottom={Spacing.xl2 + (isDesktop ? 0 : insets.bottom)}
            />
          )}
        </SheetBody>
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
        desktopStyle={[styles.desktopCard, { height: "100%" }]}
      >
        <SheetScrollView
          ref={detailScrollRef}
          contentContainerStyle={styles.content}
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
        <SheetScrollView contentContainerStyle={styles.content}>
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
    versionsDesktopCard: {
      width: DESKTOP_VERSIONS_WIDTH,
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
    cardBgImage: {
      ...StyleSheet.absoluteFill,
      width: "100%",
      height: "100%",
    },
    cardBgTint: {
      ...StyleSheet.absoluteFill,
      backgroundColor: Colors.surfaceBlurTint,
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
