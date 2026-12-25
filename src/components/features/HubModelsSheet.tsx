import { vibrate } from "@/services/haptics";
import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import {
    Image,
    Keyboard,
    LayoutChangeEvent,
    Pressable,
    PressableStateCallbackType,
    ScrollView,
    StyleSheet,
    Text,
    useWindowDimensions,
    View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Reanimated, {
    Easing,
    interpolate,
    interpolateColor,
    runOnJS,
    type SharedValue,
    useAnimatedStyle,
    useSharedValue,
    withSequence,
    withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MODEL_CAPABILITY_KEYS } from "../../../constants/modelCapabilities";
import {
    Fonts,
    FontSizes,
    Radius,
    Spacing,
    ThemeColors,
} from "../../../constants/theme";
import {
    fileStem,
    hubModelAvatar,
    hubModelPublisher,
    refreshHubCatalog,
    repoLabel,
    runHubModels,
    useHubModels,
} from "../../hooks/useHubModels";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import {
    fetchCatalogEntry,
    fetchModelDescription,
    formatBytes,
    inferCatalogCapabilities,
    MIN_SEARCH_LENGTH,
} from "../../services/ai/providers/huggingFaceCatalog";
import { getHubLabel } from "../../services/ai/providers/sources";
import {
    CatalogModel,
    ModelFile,
    ModelRepo,
} from "../../services/hub/SamplerHubService";
import ActionButton from "../ui/ActionButton";
import AppIcon from "../ui/AppIcon";
import FloatingSearchBar, {
    FLOATING_SEARCH_SPACER_HEIGHT,
} from "../ui/FloatingSearchBar";
import Group from "../ui/Group";
import { LIFT_IN, LIFT_OUT, LiftPortal, useHoldLift } from "../ui/holdLift";
import { lockTextSelection } from "../ui/lockTextSelection";
import NotificationModal from "../ui/NotificationModal";
import { pressStyle } from "../ui/pressStyle";
import Skeleton, { DescriptionSkeleton } from "../ui/Skeleton";
import TextInputField from "../ui/TextInputField";
import DrawerSheet, { SheetBody, SheetScrollView } from "./DrawerSheet";
import { ModelHeaderBackdrop, ModelHeaderLogo } from "./HubModelsSection";
import PageStack from "./PageStack";

import arrowIcon from "../../../assets/icons/arrow2.svg";
import brainIcon from "../../../assets/icons/brain2.svg";
import downloadIcon from "../../../assets/icons/import2.svg";
import micIcon from "../../../assets/icons/microphone2.svg";
import tool2Icon from "../../../assets/icons/tool2.svg";
import visionIcon from "../../../assets/icons/visibility2.svg";

type HubCapabilityId = "tools" | "vision" | "audio" | "thinking";
const CAPABILITY_IDS: readonly HubCapabilityId[] = [
  "tools",
  "vision",
  "audio",
  "thinking",
];
const CAPABILITY_ICONS: Record<HubCapabilityId, typeof tool2Icon> = {
  tools: tool2Icon,
  vision: visionIcon,
  audio: micIcon,
  thinking: brainIcon,
};

const DESKTOP_CARD_WIDTH = 840;
const DESKTOP_VERSIONS_WIDTH = 560;
const OTHER_FAMILY = "other";
//leave a peek of the next column on the right edge to hint horizontal scroll
const CAROUSEL_PEEK = 28;

const LONG_PRESS_DELAY = 180;
const BREAK_RATIO = 0.85;
const ROW_GAP = Spacing.xs;

//resist pull past row bounds
const rubberBand = (d: number, dim: number) => {
  "worklet";
  if (dim <= 0) return 0;
  const sign = d < 0 ? -1 : 1;
  return sign * dim * (1 - 1 / (1 + Math.abs(d) / dim));
};

type Page = "browse" | "search";
type Detail = {
  repo: string;
  name: string;
  //catalog pick, the recommended quant otherwise
  file?: string;
  files: ModelFile[] | null;
  description?: string | null;
  capabilities?: string[];
};
type Pending = { repo: string; file: string; size: number };

//q4 keeps most quality at a quarter of the size
function recommendedFile(files: ModelFile[]): ModelFile | undefined {
  return (
    files.find((f) => /q4_k_m/i.test(f.file)) ??
    files.find((f) => /q4/i.test(f.file)) ??
    files[0]
  );
}

type VersionRowContentProps = {
  file: ModelFile;
  meta: string;
  isInstalled: boolean;
  isLocked: boolean;
  isRecommended: boolean;
  onPrimary: boolean;
};

//reused by rows and sliding pill
function VersionRowContent({
  file,
  meta,
  isInstalled,
  isLocked,
  isRecommended,
  onPrimary,
}: VersionRowContentProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  return (
    <>
      <Text
        style={[
          styles.versionOptionText,
          isLocked && styles.versionLockedText,
          onPrimary && styles.versionOptionTextSelected,
        ]}
        numberOfLines={1}
        ellipsizeMode="tail"
      >
        {fileStem(file.file)}
      </Text>
      <View style={styles.versionRight}>
        <Text
          style={[
            styles.versionSize,
            onPrimary && styles.versionOptionTextSelected,
          ]}
          numberOfLines={1}
        >
          {meta}
        </Text>
        {isRecommended && (
          <View
            style={[
              styles.versionBadge,
              onPrimary && styles.versionBadgeOnPrimary,
            ]}
          >
            <Text
              style={[
                styles.versionBadgeText,
                onPrimary && styles.versionOptionTextSelected,
              ]}
            >
              {t("hubModels.recommended")}
            </Text>
          </View>
        )}
        {isInstalled && (
          <View style={[styles.versionBadge, styles.installedBadge]}>
            <Text style={[styles.versionBadgeText, styles.installedBadgeText]}>
              {t("settings.llama.installed")}
            </Text>
          </View>
        )}
      </View>
    </>
  );
}

type VersionSelectorProps = {
  files: ModelFile[];
  selectedFile: string | undefined;
  recommendedFileName: string | undefined;
  installed: Set<string>;
  downloading: Set<string>;
  fileMeta: (file: string, size: number) => string;
  onSelect: (file: string) => void;
};

//sliding pill version picker
function VersionSelector({
  files,
  selectedFile,
  recommendedFileName,
  installed,
  downloading,
  fileMeta,
  onSelect,
}: VersionSelectorProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const { anchorRef, lifted, lift, drop, portal } = useHoldLift();

  const pillY = useSharedValue(0);
  const pillHeight = useSharedValue(0);
  const pillScale = useSharedValue(1);
  const pillLit = useSharedValue(0);
  const dragStartY = useSharedValue(0);
  const dragIndex = useSharedValue(0);
  const labelPulse = useSharedValue(0);

  const isLocked = useCallback(
    (file: string) => installed.has(file) || downloading.has(file),
    [installed, downloading],
  );
  const isRecommendedFile = (file: string) =>
    files.length > 1 && file === recommendedFileName;

  const filesKey = files.map((f) => f.file).join("|");
  const selectedIndex = files.findIndex(
    (f) => !isLocked(f.file) && f.file === selectedFile,
  );
  const activeIndex = previewIndex ?? selectedIndex;

  const [rowLayouts, setRowLayouts] = useState<
    Record<string, { y: number; height: number }>
  >({});
  const recordRowLayout = (file: string, e: LayoutChangeEvent) => {
    const { y, height } = e.nativeEvent.layout;
    setRowLayouts((prev) => {
      const cur = prev[file];
      if (cur && cur.y === y && cur.height === height) return prev;
      return { ...prev, [file]: { y, height } };
    });
  };

  const layouts = useMemo(
    () =>
      files.map((f) => {
        const rect = rowLayouts[f.file];
        return rect
          ? {
              y: rect.y,
              height: rect.height,
              selectable: !isLocked(f.file),
            }
          : null;
      }),
    [files, rowLayouts, isLocked],
  );

  const pillShown = activeIndex >= 0 && !!layouts[activeIndex];
  const parkedKey = useRef<string | null>(null);

  useEffect(() => () => lockTextSelection(false), []);

  //pulse label on row swap
  useEffect(() => {
    if (previewIndex === null) return;
    labelPulse.set(
      withSequence(
        withTiming(1, { duration: 120, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 160, easing: Easing.in(Easing.quad) }),
      ),
    );
  }, [previewIndex, labelPulse]);

  //park pill before first paint
  useLayoutEffect(() => {
    if (previewIndex !== null) return;
    const layout = layouts[selectedIndex];
    if (!layout) return;
    if (parkedKey.current !== filesKey) {
      parkedKey.current = filesKey;
      pillY.set(layout.y);
      pillHeight.set(layout.height);
      return;
    }
    pillY.set(withTiming(layout.y, { duration: 180 }));
    pillHeight.set(withTiming(layout.height, { duration: 180 }));
  }, [previewIndex, layouts, selectedIndex, filesKey, pillY, pillHeight]);

  const previewCrossed = useCallback((index: number) => {
    setPreviewIndex(index);
    vibrate(10);
  }, []);

  const commitDrag = useCallback(
    (index: number) => {
      setPreviewIndex(null);
      const file = files[index];
      if (file && !isLocked(file.file)) onSelect(file.file);
    },
    [files, isLocked, onSelect],
  );

  const startLift = useCallback(() => {
    lift(() => {
      pillScale.set(withTiming(1.12, LIFT_IN));
      pillLit.set(withTiming(1, { duration: 120 }));
    });
  }, [lift, pillScale, pillLit]);

  const pillPan = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(LONG_PRESS_DELAY)
        .onStart(() => {
          dragStartY.set(pillY.value);
          dragIndex.set(selectedIndex);
          runOnJS(startLift)();
          runOnJS(lockTextSelection)(true);
        })
        .onUpdate((e) => {
          let anchor = dragIndex.value;
          const startLayout = layouts[anchor];
          if (!startLayout) return;
          const rawY = dragStartY.value + e.translationY;

          let d = rawY - startLayout.y;
          let slot = startLayout.height + ROW_GAP;
          let moved = true;
          while (moved) {
            moved = false;
            const curLayout = layouts[anchor];
            if (!curLayout) break;
            const dir = d > 0 ? 1 : -1;
            let next = anchor + dir;
            while (
              next >= 0 &&
              next < layouts.length &&
              !layouts[next]?.selectable
            ) {
              next += dir;
            }
            const nextLayout = layouts[next];
            if (
              next >= 0 &&
              next < layouts.length &&
              next !== anchor &&
              nextLayout &&
              d * dir >= Math.abs(nextLayout.y - curLayout.y) * BREAK_RATIO
            ) {
              anchor = next;
              d = rawY - nextLayout.y;
              slot = nextLayout.height + ROW_GAP;
              moved = true;
            }
          }

          if (anchor !== dragIndex.value) {
            dragIndex.set(anchor);
            runOnJS(previewCrossed)(anchor);
          }

          const layout = layouts[anchor]!;
          pillY.set(layout.y + rubberBand(d, slot));
          pillHeight.set(withTiming(layout.height, { duration: 100 }));
        })
        .onEnd(() => {
          const layout = layouts[dragIndex.value];
          if (layout) {
            pillY.set(withTiming(layout.y, { duration: 150 }));
            pillHeight.set(withTiming(layout.height, { duration: 150 }));
          }
          runOnJS(commitDrag)(dragIndex.value);
        })
        .onFinalize((_e, success) => {
          pillScale.set(withTiming(1, LIFT_OUT));
          pillLit.set(withTiming(0, { duration: 150 }));
          runOnJS(drop)();
          runOnJS(lockTextSelection)(false);
          if (!success) {
            const layout = layouts[selectedIndex];
            if (layout) {
              pillY.set(withTiming(layout.y, { duration: 150 }));
              pillHeight.set(withTiming(layout.height, { duration: 150 }));
            }
            runOnJS(setPreviewIndex)(null);
          }
        }),
    [
      layouts,
      selectedIndex,
      dragStartY,
      dragIndex,
      pillY,
      pillHeight,
      pillScale,
      pillLit,
      startLift,
      drop,
      previewCrossed,
      commitDrag,
    ],
  );

  const pillAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: pillY.value }, { scale: pillScale.value }],
    height: pillHeight.value,
    backgroundColor: interpolateColor(
      pillLit.value,
      [0, 1],
      [Colors.primary, Colors.primaryBright],
    ),
  }));

  const labelPulseStyle = useAnimatedStyle(() => ({
    opacity: interpolate(labelPulse.value, [0, 1], [1, 0.6]),
    transform: [{ scale: interpolate(labelPulse.value, [0, 1], [1, 1.1]) }],
  }));

  const activeFile = pillShown ? files[activeIndex] : undefined;
  const pillInner = activeFile ? (
    <Reanimated.View style={[styles.pillContent, labelPulseStyle]}>
      <VersionRowContent
        file={activeFile}
        meta={fileMeta(activeFile.file, activeFile.size)}
        isInstalled={false}
        isLocked={false}
        isRecommended={isRecommendedFile(activeFile.file)}
        onPrimary
      />
    </Reanimated.View>
  ) : null;

  return (
    <View ref={anchorRef} collapsable={false} style={styles.versionsList}>
      {files.map((f, index) => {
        const isInstalled = installed.has(f.file);
        const locked = isLocked(f.file);
        const highlighted = !pillShown && !locked && f.file === selectedFile;
        const isLast = index === files.length - 1;
        const baseStyle = [
          styles.versionOption,
          highlighted && styles.versionOptionSelected,
          isLast && styles.versionOptionLast,
        ];
        return (
          <Pressable
            key={f.file}
            disabled={locked}
            onLayout={(e) => recordRowLayout(f.file, e)}
            onPress={() => {
              vibrate(10);
              onSelect(f.file);
            }}
            style={
              locked
                ? baseStyle
                : pressStyle(
                    baseStyle,
                    highlighted
                      ? { backgroundColor: Colors.primaryBright }
                      : "subtle",
                  )
            }
          >
            <VersionRowContent
              file={f}
              meta={
                isInstalled ? formatBytes(f.size) : fileMeta(f.file, f.size)
              }
              isInstalled={isInstalled}
              isLocked={locked}
              isRecommended={isRecommendedFile(f.file)}
              onPrimary={highlighted}
            />
          </Pressable>
        );
      })}

      {pillShown && activeFile && (
        <>
          <GestureDetector gesture={pillPan}>
            <Reanimated.View
              style={[
                styles.versionPill,
                pillAnimatedStyle,
                lifted && styles.pillHidden,
              ]}
            >
              {pillInner}
            </Reanimated.View>
          </GestureDetector>
          <LiftPortal lift={portal}>
            <VersionOverlayPill
              pillY={pillY}
              pillHeight={pillHeight}
              pillScale={pillScale}
              pillLit={pillLit}
              labelPulse={labelPulse}
              primary={Colors.primary}
              primaryBright={Colors.primaryBright}
              pillStyle={styles.versionPill}
              contentStyle={styles.pillContent}
            >
              <VersionRowContent
                file={activeFile}
                meta={fileMeta(activeFile.file, activeFile.size)}
                isInstalled={false}
                isLocked={false}
                isRecommended={isRecommendedFile(activeFile.file)}
                onPrimary
              />
            </VersionOverlayPill>
          </LiftPortal>
        </>
      )}
    </View>
  );
}

//fresh animated styles per lift avoid native view descriptor reuse
function VersionOverlayPill({
  pillY,
  pillHeight,
  pillScale,
  pillLit,
  labelPulse,
  primary,
  primaryBright,
  pillStyle,
  contentStyle,
  children,
}: {
  pillY: SharedValue<number>;
  pillHeight: SharedValue<number>;
  pillScale: SharedValue<number>;
  pillLit: SharedValue<number>;
  labelPulse: SharedValue<number>;
  primary: string;
  primaryBright: string;
  pillStyle: object;
  contentStyle: object;
  children: React.ReactNode;
}) {
  const pillAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: pillY.value }, { scale: pillScale.value }],
    height: pillHeight.value,
    backgroundColor: interpolateColor(
      pillLit.value,
      [0, 1],
      [primary, primaryBright],
    ),
  }));

  const labelPulseStyle = useAnimatedStyle(() => ({
    opacity: interpolate(labelPulse.value, [0, 1], [1, 0.6]),
    transform: [{ scale: interpolate(labelPulse.value, [0, 1], [1, 1.1]) }],
  }));

  return (
    <Reanimated.View style={[pillStyle, pillAnimatedStyle]}>
      <Reanimated.View style={[contentStyle, labelPulseStyle]}>
        {children}
      </Reanimated.View>
    </Reanimated.View>
  );
}

type HubModelsSheetProps = {
  visible: boolean;
  onClose: () => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//browse, search and download llama.cpp models like the on-device sheet
export default function HubModelsSheet({
  visible,
  onClose,
  isLargeScreen = false,
  isDesktop = false,
}: HubModelsSheetProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { api, status, catalog } = useHubModels(visible);
  const [page, setPage] = useState<Page>("browse");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ModelRepo[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [handoff, setHandoff] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);
  const [versionsVisible, setVersionsVisible] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bodyWidth, setBodyWidth] = useState(0);
  const detailScrollRef = useRef<ScrollView>(null);

  //each opening starts on the catalog
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    setVersionsVisible(false);
    setDetailVisible(false);
    setPending(null);
    if (visible) {
      setPage("browse");
      setQuery("");
      setResults([]);
      setHandoff(false);
      setDetail(null);
      setError(null);
    }
  }

  //hub refreshes the list on open
  useEffect(() => {
    if (visible && api) refreshHubCatalog().catch(() => {});
  }, [visible, api]);

  //typing settles before a round trip
  useEffect(() => {
    const text = query.trim();
    if (!visible || !api || text.length < MIN_SEARCH_LENGTH) return;
    let dropped = false;
    const timer = setTimeout(async () => {
      setSearchFailed(false);
      setSearchLoading(true);
      try {
        const repos = await api.search(text);
        if (!dropped) setResults(repos);
      } catch (e) {
        console.warn("Could not search the hub models:", e);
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

  const installed = useMemo(
    () => new Set(status?.installed.map((m) => m.file)),
    [status?.installed],
  );
  const downloading = useMemo(
    () => new Set(status?.downloads.filter((d) => !d.error).map((d) => d.file)),
    [status?.downloads],
  );
  const downloadOf = (file: string) =>
    status?.downloads.find((d) => d.file === file && !d.error);
  const isFileBusy = (file: string) =>
    installed.has(file) || downloading.has(file);
  const selectDetailFile = useCallback(
    (file: string) => setDetail((prev) => (prev ? { ...prev, file } : prev)),
    [],
  );

  const showPage = (next: Page) => setPage(next);

  const parentOf = (p: Page): Page | null => (p === "search" ? "browse" : null);

  //android back steps up the pages before the sheet closes
  const handleBack = () => {
    const parent = parentOf(page);
    if (parent === null) return false;
    Keyboard.dismiss();
    setHandoff(false);
    showPage(parent);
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

  const openModel = async (repo: string, name: string, file?: string) => {
    if (!api) return;
    Keyboard.dismiss();
    setVersionsVisible(false);
    if (detailVisible) {
      //similar model swaps in place
      detailScrollRef.current?.scrollTo({ y: 0, animated: false });
    } else {
      setDetailVisible(true);
    }
    setError(null);
    setDetail({ repo, name, file, files: null });
    fetchModelDescription(repo).then((description) =>
      setDetail((prev) =>
        prev?.repo === repo ? { ...prev, description } : prev,
      ),
    );
    fetchCatalogEntry(repo).then((entry) => {
      const capabilities =
        entry?.capabilities ?? inferCatalogCapabilities(repo, false);
      setDetail((prev) =>
        prev?.repo === repo ? { ...prev, capabilities } : prev,
      );
    });
    try {
      const files = await api.files(repo);
      setDetail((prev) =>
        prev?.repo === repo
          ? { ...prev, files, file: prev.file ?? recommendedFile(files)?.file }
          : prev,
      );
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
      await runHubModels((models) => models.download(target.repo, target.file));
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

  //disk blocks, memory only warns
  const noRoom =
    !!pending && status?.diskRoom != null && pending.size > status.diskRoom;
  const tooBig =
    !!pending && !!status?.totalMemory && pending.size > status.totalMemory / 2;

  const fileMeta = (file: string, size: number) => {
    const running = downloadOf(file);
    if (installed.has(file)) return t("settings.llama.installed");
    if (running) {
      return t("settings.llama.downloadingPercent", {
        percent: running.total
          ? Math.floor((running.received / running.total) * 100)
          : 0,
      });
    }
    return formatBytes(size);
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

  const renderCard = (model: CatalogModel) => {
    const uri = hubModelAvatar(model.name, model.repo);
    const meta =
      installed.has(model.file) || downloadOf(model.file)
        ? fileMeta(model.file, model.size)
        : (hubModelPublisher(model.name)?.publisher ??
          model.repo.split("/")[0]);
    return (
      <Pressable
        key={model.file}
        onPress={() => openModel(model.repo, model.name, model.file)}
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
  const renderCarousel = (models: CatalogModel[]) => {
    const columnsList: CatalogModel[][] = [];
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
            key={col[0]?.file ?? colIndex}
            style={[styles.carouselColumn, { width: cardWidth }]}
          >
            {col.map(renderCard)}
          </View>
        ))}
      </ScrollView>
    );
  };

  const renderResult = (repo: ModelRepo) => {
    const name = repoLabel(repo.repo);
    const uri = hubModelAvatar(name, repo.repo);
    return (
      <Pressable
        key={repo.repo}
        onPress={() => openModel(repo.repo, name)}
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
                  {name}
                </Text>
                <Text style={styles.rowMeta} numberOfLines={1}>
                  {repo.repo.split("/")[0]} ·{" "}
                  {t("hubModels.downloads", {
                    count: repo.downloads.toLocaleString(),
                  })}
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

  //catalog grouped by publisher family
  const families = catalog.reduce<{ id: string; models: CatalogModel[] }[]>(
    (list, model) => {
      const id = hubModelPublisher(model.name)?.family ?? OTHER_FAMILY;
      const family = list.find((f) => f.id === id);
      if (family) family.models.push(model);
      else list.push({ id, models: [model] });
      return list;
    },
    [],
  );

  const browseList =
    catalog.length === 0 ? (
      <Text style={styles.helpText}>{t("settings.llama.loading")}</Text>
    ) : (
      <View style={styles.families}>
        {families.map((family) => (
          <View key={family.id}>
            <Text style={[styles.settingLabel, styles.familyTitle]}>
              {family.id === OTHER_FAMILY
                ? t("settings.llama.familyOther")
                : family.id}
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
        {t("hubModels.noResults")}
      </Text>
    )
  );

  const detailFiles = detail?.files ?? null;
  const recommended = detailFiles ? recommendedFile(detailFiles) : undefined;
  //fall back when pick is missing
  const chosen =
    detailFiles?.find((f) => f.file === detail?.file) ?? recommended;
  const chosenBusy = !chosen || isFileBusy(chosen.file);

  const renderDetail = () => {
    if (!detail) return null;
    const { repo, name, files, description } = detail;
    const publisher = hubModelPublisher(name)?.publisher;
    const capabilities = (detail.capabilities ?? [])
      .filter((c): c is HubCapabilityId =>
        CAPABILITY_IDS.includes(c as HubCapabilityId),
      )
      .map((c) => ({
        id: c,
        label: t(MODEL_CAPABILITY_KEYS[c]),
        icon: CAPABILITY_ICONS[c],
      }));
    const allBusy = !files?.length || files.every((f) => isFileBusy(f.file));
    const allInstalled =
      !!files?.length && files.every((f) => installed.has(f.file));
    const others = catalog.filter((m) => m.repo !== repo);

    const avatarUri = hubModelAvatar(name, repo);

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
                    ? fileMeta(chosen.file, chosen.size)
                    : t("hubModels.noFiles")}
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
                  setPending({ repo, file: chosen.file, size: chosen.size });
                  return;
                }
                if (files && chosen && isFileBusy(chosen.file)) {
                  const next = recommendedFile(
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

          {capabilities.length > 0 && (
            <>
              <Text style={[styles.settingLabel, styles.detailSection]}>
                {t("settings.ollama.capabilities")}
              </Text>
              <View style={styles.capabilitiesRow}>
                {capabilities.map((capability) => (
                  <View key={capability.id} style={styles.capability}>
                    <AppIcon
                      source={capability.icon}
                      style={styles.capabilityIcon}
                      tintColor={Colors.textSecondary}
                    />
                    <Text style={styles.capabilityLabel}>
                      {capability.label}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          )}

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
        </View>

        {others.length > 0 && (
          <View style={[styles.contentCard, styles.families]}>
            <View>
              <Text style={[styles.settingLabel, styles.familyTitle]}>
                {t("settings.llama.otherModels")}
              </Text>
              {renderCarousel(others)}
            </View>
          </View>
        )}
      </>
    );
  };

  const renderSearchField = () => (
    <Group>
      <TextInputField
        variant="search"
        placeholder={t("hubModels.searchPlaceholder")}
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
    p === "search" ? t("settings.nav.search.title") : "Hugging Face";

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
              label={t("hubModels.searchPlaceholder")}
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
        title={detail?.repo ?? "Hugging Face"}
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
                      installed={installed}
                      downloading={downloading}
                      fileMeta={fileMeta}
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
                      chosen && installed.has(chosen.file)
                        ? t("settings.llama.installed")
                        : t("settings.llama.downloadAction")
                    }
                    variant="highlight"
                    disabled={chosenBusy}
                    onPress={() =>
                      chosen &&
                      setPending({
                        repo: detail.repo,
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
        visible={!!pending}
        title={t("hubModels.downloadTitle", {
          name: pending ? fileStem(pending.file) : "",
        })}
        message={
          noRoom
            ? t("hubModels.noSpace", {
                hub: getHubLabel(),
                size: formatBytes(pending?.size ?? 0),
                free: formatBytes(status?.diskRoom ?? 0),
              })
            : t("hubModels.downloadMessage", {
                hub: getHubLabel(),
                size: formatBytes(pending?.size ?? 0),
              }) +
              (tooBig
                ? ` ${t("hubModels.memoryWarning", { hub: getHubLabel() })}`
                : "") +
              //first model brings llama.cpp
              (status && !status.build && !status.bundled
                ? ` ${t("hubModels.downloadFirst")}`
                : "")
        }
        onClose={() => setPending(null)}
        buttons={[
          {
            text: t("common.cancel"),
            style: "secondary",
            onPress: () => setPending(null),
          },
          {
            text: t("hubModels.download"),
            style: "primary",
            disabled: noRoom,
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
    versionsList: {
      position: "relative",
    },
    versionOption: {
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: Spacing.lg2,
      paddingRight: Spacing.sm,
      paddingVertical: Spacing.md,
      borderRadius: Radius.md,
      marginBottom: ROW_GAP,
      borderWidth: 2,
      borderColor: "transparent",
      gap: Spacing.lg2,
    },
    versionOptionLast: {
      marginBottom: 0,
    },
    versionOptionSelected: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    versionOptionText: {
      flex: 1,
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
      fontFamily: Fonts.mono,
    },
    versionOptionTextSelected: {
      color: Colors.textOnPrimary,
    },
    versionLockedText: {
      color: Colors.textMuted,
    },
    pillHidden: {
      opacity: 0,
    },
    versionPill: {
      position: "absolute",
      left: 0,
      right: 0,
      top: 0,
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: Spacing.lg2,
      paddingRight: Spacing.sm,
      borderRadius: Radius.md,
      borderWidth: 2,
      borderColor: Colors.borderOnPrimary,
    },
    pillContent: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.lg2,
    },
    versionRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.md,
      flexShrink: 0,
    },
    versionSize: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.label,
      color: Colors.textMuted,
    },
    versionBadge: {
      paddingVertical: 3,
      paddingHorizontal: Spacing.md,
      borderRadius: Radius.md,
      borderWidth: 2,
      borderColor: Colors.border,
    },
    versionBadgeOnPrimary: {
      borderColor: Colors.borderOnPrimary,
    },
    installedBadge: {
      borderColor: Colors.borderOnPrimary,
      backgroundColor: Colors.primary,
    },
    versionBadgeText: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.labelSm,
      color: Colors.textSecondary,
    },
    installedBadgeText: {
      color: Colors.textOnPrimary,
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
    detailDownload: {
      marginTop: Spacing.lg2,
    },
    detailSection: {
      marginTop: Spacing.xxl,
    },
    capabilitiesRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: Spacing.lg2,
      marginTop: Spacing.xs,
      paddingHorizontal: Spacing.md,
    },
    capability: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.xs2,
    },
    capabilityIcon: {
      width: 14,
      height: 14,
    },
    capabilityLabel: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.textSecondary,
      lineHeight: 20,
    },
  });
