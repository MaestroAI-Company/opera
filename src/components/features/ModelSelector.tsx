import { vibrate } from "@/services/haptics";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  DeviceEventEmitter,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  ViewStyle,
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
import addIcon from "../../../assets/icons/add2.svg";
import botIcon from "../../../assets/icons/bot.svg";
import brainIcon from "../../../assets/icons/brain2.svg";
import videoIcon from "../../../assets/icons/camera2.svg";
import cloudIcon from "../../../assets/icons/cloud2.svg";
import downloadIcon from "../../../assets/icons/import2.svg";
import laptopIcon from "../../../assets/icons/laptop2.svg";
import micIcon from "../../../assets/icons/microphone2.svg";
import ollamaIcon from "../../../assets/icons/ollama.svg";
import phoneIcon from "../../../assets/icons/phone2.svg";
import quickIcon from "../../../assets/icons/quick2.svg";
import sampler2Icon from "../../../assets/icons/sampler2.svg";
import toolIcon from "../../../assets/icons/tool2.svg";
import visionIcon from "../../../assets/icons/visibility2.svg";
import lowIcon from "../../../assets/icons/weak2.svg";
import { type ModelCapabilityId } from "../../../constants/modelCapabilities";
import {
  Fonts,
  FontSizes,
  Radius,
  Spacing,
  ThemeColors,
} from "../../../constants/theme";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import { AIModule } from "../../services/ai/AIModule";
import { estimateContextTokens } from "../../services/ai/generation/chatGeneration";
import { modelContextCap } from "../../services/ai/providers/huggingFaceCatalog";
import {
  getInstalledLlamaModels,
  getLlamaModelLabel,
  isLlamaModel,
  subscribeLlamaDownload,
} from "../../services/ai/providers/LlamaProvider";
import {
  getLocalModelLabel,
  isLocalModel,
} from "../../services/ai/providers/LocalProvider";
import {
  getCachedModels,
  getLastModel,
  hydrateModelCache,
  setCachedModels,
  setLastModel,
} from "../../services/ai/providers/modelCache";
import {
  buildSources,
  getDisabledModels,
  getOllamaTuning,
  getOnDeviceDisabledModels,
  getSamplerLabel,
  HUB_PROVIDER_ID,
  hubModelKeyOf,
  ModelSource,
  OPENAI_PROVIDER_ID,
  splitHubModelKey,
} from "../../services/ai/providers/sources";
import { MessageMetrics } from "../../services/db/DatabaseService";
import { AppEvents } from "../../services/events";
import { Settings } from "../../services/settings/SettingsService";
import AppIcon, { type IconSource } from "../ui/AppIcon";
import { buzzPress } from "../ui/buzzPress";
import Group from "../ui/Group";
import { LIFT_IN, LIFT_OUT, LiftPortal, useHoldLift } from "../ui/holdLift";
import IconButton from "../ui/IconButton";
import NotificationModal from "../ui/NotificationModal";
import { pressStyle } from "../ui/pressStyle";
import ProgressBar from "../ui/ProgressBar";
import Skeleton from "../ui/Skeleton";
import SliderToggle, { SliderToggleOption } from "../ui/SliderToggle";
import DrawerSheet, { SheetScrollView } from "./DrawerSheet";

export const REFLECTION_ICONS = {
  none: quickIcon,
  low: lowIcon,
  high: brainIcon,
};
//built-in and llama models in one tab
const DEVICE_TAB = "device";
const DEVICE_SERVICES = ["local", "llama"];
const deviceIcon =
  Platform.OS === "android" || Platform.OS === "ios" ? phoneIcon : laptopIcon;

const sourceIcon = (service: string): IconSource => {
  if (service === "ollama") return ollamaIcon;
  if (service === OPENAI_PROVIDER_ID) return cloudIcon;
  if (service === HUB_PROVIDER_ID) return sampler2Icon;
  return deviceIcon;
};
//first entry sits far right
//sheet draws its own icons
const CAPABILITY_ICONS = [
  { id: "vision", icon: visionIcon },
  { id: "video", icon: videoIcon },
  { id: "audio", icon: micIcon },
  { id: "thinking", icon: brainIcon },
  { id: "tools", icon: toolIcon },
] as const satisfies readonly {
  id: ModelCapabilityId;
  icon: IconSource;
}[];

const LONG_PRESS_DELAY = 180;
const BREAK_RATIO = 0.85;
const ROW_GAP = 4;
const MAX_MODELS_HEIGHT = 240;
const DESKTOP_MODELS_HEIGHT = 400;
const MODELS_PADDING = 6;
const DEFAULT_SKELETON_COUNT = 3;
const DEFAULT_SKELETON_HEIGHT = 39;
//stepped window, buffered both sides
const WINDOW_STEP = 10;
const WINDOW_BUFFER = 20;

//panel hangs this far below trigger
const ANCHOR_GAP = 8;
const ANCHOR_MARGIN = 8;
const ANCHORED_CARD_WIDTH = 320;
const CENTERED_CARD_WIDTH = 840;

//context size configured for the active source
const contextWindowFor = (
  service: string,
  ollamaUrl: string,
  model: string,
) => {
  if (service === "llama") {
    //model cache caps the setting
    return Math.min(
      Settings.getCached().llamaContextLength,
      modelContextCap(model) || Infinity,
    );
  }
  if (service === "ollama") return getOllamaTuning(ollamaUrl).contextLength;
  return 0;
};

type RowLayout = { y: number; height: number } | null;

//clamps centered offset to scroll bounds
const centeredOffset = (
  start: number,
  size: number,
  viewport: number,
  content: number,
) => Math.max(0, Math.min(start + size / 2 - viewport / 2, content - viewport));

//rubber-band curve for vertical pull
const rubberBand = (d: number, dim: number) => {
  "worklet";
  if (dim <= 0) return 0;
  const sign = d < 0 ? -1 : 1;
  return sign * dim * (1 - 1 / (1 + Math.abs(d) / dim));
};

export type ModelSelectorTriggerProps = {
  selectedModel: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  //desktop drops panel under button
  viewRef?: React.Ref<View>;
  //actionbutton look without sticker shadow
  flat?: boolean;
};

//path prefixes stay in the model detail
const shortModelName = (key: string) => {
  const { model } = splitHubModelKey(key);
  return model.slice(model.lastIndexOf("/") + 1);
};

export const displayName = (model: string) =>
  isLocalModel(model)
    ? getLocalModelLabel(model, true)
    : isLlamaModel(model)
      ? getLlamaModelLabel(model)
      : shortModelName(model);

//keeps the model pill narrow
const MODEL_MAX_CHARS = 16;
export const truncateModel = (name: string) =>
  name.length > MODEL_MAX_CHARS
    ? `${name.slice(0, MODEL_MAX_CHARS - 1)}…`
    : name;

//button trigger in topbar
export function ModelSelectorTrigger({
  selectedModel,
  onPress,
  style,
  viewRef,
  flat = false,
}: ModelSelectorTriggerProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();

  return (
    <View style={[styles.container, style]} ref={viewRef} collapsable={false}>
      <View style={styles.shadowLayer}>
        {!flat && <View style={styles.shadowBlock} />}
        <Pressable
          onPress={buzzPress(onPress)}
          style={pressStyle(
            [styles.trigger, flat && styles.triggerFlat],
            "surface",
          )}
        >
          {!flat && <AppIcon source={botIcon} style={styles.icon} />}
          <Text style={styles.label} numberOfLines={1} ellipsizeMode="tail">
            {selectedModel
              ? displayName(selectedModel)
              : t("modelSelector.placeholder")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function Capabilities({
  caps,
  onPrimary = false,
}: {
  caps: string;
  onPrimary?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const shown = CAPABILITY_ICONS.filter((c) => caps.split(",").includes(c.id));
  if (shown.length === 0) return null;
  return (
    <View style={styles.capabilitiesRow}>
      {shown.map((c) => (
        <AppIcon
          key={c.id}
          source={c.icon}
          style={[
            styles.capabilityIcon,
            onPrimary && styles.capabilityIconOnPrimary,
          ]}
        />
      ))}
    </View>
  );
}

type ModelRowProps = {
  model: string;
  label: string;
  caps: string;
  highlighted: boolean;
  //0 until measured
  height: number;
  onSelect: (model: string) => void;
  onRowLayout: (e: LayoutChangeEvent) => void;
};

//memoized, drawer state skips these rows
const ModelRow = memo(function ModelRow({
  model,
  label,
  caps,
  highlighted,
  height,
  onSelect,
  onRowLayout,
}: ModelRowProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onLayout={onRowLayout}
      onPress={() => {
        vibrate(10);
        onSelect(model);
      }}
      style={pressStyle(
        [
          styles.option,
          highlighted && styles.optionSelected,
          height > 0 && { height },
        ],
        highlighted ? { backgroundColor: Colors.primaryBright } : "subtle",
      )}
    >
      <Text
        style={[styles.optionText, highlighted && styles.optionTextSelected]}
        numberOfLines={1}
      >
        {label}
      </Text>
      <Capabilities caps={caps} onPrimary={highlighted} />
    </Pressable>
  );
});

export type ModelSelectorDrawerProps = {
  visible: boolean;
  onClose: () => void;
  //owned by the caller so its own gesture handler (e.g. a swipe-up on the home screen)
  //can drag it live, same as conversationsProgress/settingsProgress
  progress: Animated.Value;
  selectedModel: string;
  selectedReflection: string;
  showReflection: boolean;
  onModelChange: (model: string) => void;
  onReflectionChange: (reflection: string) => void;
  aiService: string;
  ollamaUrl: string;
  onServiceChange: (service: string, ollamaUrl: string) => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
  //trigger to hang panel under
  triggerRef?: React.RefObject<View | null>;
  //current conversation, fills the token window
  messages?: { content: string; images?: string[]; metrics?: MessageMetrics }[];
  onOpenProviderSettings?: (source: ModelSource) => void;
  onAddProvider?: () => void;
  hideScrim?: boolean;
};

//fluid drawer, built the same way as ConversationsDrawer/SettingsDrawer: mounted at the screen
//root, driven by PanResponder + spring, no Modal involved
export function ModelSelectorDrawer({
  visible,
  onClose,
  progress,
  selectedModel,
  selectedReflection,
  showReflection,
  onModelChange,
  onReflectionChange,
  aiService,
  ollamaUrl,
  onServiceChange,
  isLargeScreen = false,
  isDesktop = false,
  triggerRef,
  messages = [],
  onOpenProviderSettings,
  onAddProvider,
  hideScrim,
}: ModelSelectorDrawerProps) {
  const Colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { width: windowWidth } = useWindowDimensions();

  //reflection labels follow the locale
  const reflections: SliderToggleOption[] = useMemo(
    () =>
      (["none", "low", "high"] as const).map((id) => ({
        id,
        label: t(`reflection.${id}`),
        icon: REFLECTION_ICONS[id],
      })),
    [t],
  );

  //tablet hangs the card under its trigger, desktop centers it
  const anchored = isLargeScreen && !isDesktop;

  //remeasured on every open
  const [anchor, setAnchor] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  useEffect(() => {
    if (!anchored || !triggerRef?.current) return;
    triggerRef.current.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
    });
  }, [visible, anchored, triggerRef]);

  const [models, setModels] = useState<string[]>([]);
  //source the shown rows belong to
  const [modelsKey, setModelsKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  //whole percents keep the repaints down
  const [downloadPercent, setDownloadPercent] = useState(0);
  const [downloadModalVisible, setDownloadModalVisible] = useState(false);
  const [isAvailable, setIsAvailable] = useState(true);
  const [localAvailable, setLocalAvailable] = useState(false);
  //settings own the source list, this forces a rebuild when they change
  const [sourcesRevision, setSourcesRevision] = useState(0);
  const [modelsRevision, setModelsRevision] = useState(0);
  const [browsedKey, setBrowsedKey] = useState<string | null>(null);

  useEffect(() => {
    AIModule.isModeAvailable("local")
      .then(setLocalAvailable)
      .catch(() => setLocalAvailable(false));
    const sub = DeviceEventEmitter.addListener(AppEvents.settingsChanged, () =>
      setSourcesRevision((r) => r + 1),
    );
    //downloaded models must appear here too
    const unsubscribe = subscribeLlamaDownload((_, snapshot) => {
      if (!snapshot) {
        setSourcesRevision((r) => r + 1);
        setModelsRevision((r) => r + 1);
      }
    });
    return () => {
      sub.remove();
      unsubscribe();
    };
  }, []);

  //settings may have changed while the panel was closed
  useEffect(() => {
    if (visible) setSourcesRevision((r) => r + 1);
  }, [visible]);

  //group hub servers in single tab
  const { sources, hubUrls } = useMemo(() => {
    let all = buildSources(localAvailable);
    //built-in models share the on-device tab
    const llama = all.find((s) => s.service === "llama");
    if (llama && all.some((s) => s.service === "local")) {
      all = all
        .filter((s) => s.service !== "local")
        .map((s) =>
          s === llama
            ? { ...llama, key: DEVICE_TAB, service: DEVICE_TAB }
            : s,
        );
    }
    const hub = all.filter((s) => s.service === HUB_PROVIDER_ID);
    if (hub.length === 0) return { sources: all, hubUrls: [] };
    const merged: ModelSource = {
      key: HUB_PROVIDER_ID,
      service: HUB_PROVIDER_ID,
      label: getSamplerLabel(),
      url: "",
    };
    return {
      sources: [...all.filter((s) => s.service !== HUB_PROVIDER_ID), merged],
      hubUrls: hub.map((s) => s.url),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- revision tracks the settings behind buildSources
  }, [localAvailable, sourcesRevision]);
  const isHub = (source?: ModelSource) => source?.service === HUB_PROVIDER_ID;
  const isDevice = (source?: ModelSource) => source?.service === DEVICE_TAB;
  //real service behind a row of the merged tab
  const serviceOf = (source: ModelSource, model: string) =>
    isDevice(source)
      ? isLocalModel(model)
        ? "local"
        : "llama"
      : source.service;
  //fetch callback stays stable
  const hubUrlsRef = useRef(hubUrls);
  useEffect(() => {
    hubUrlsRef.current = hubUrls;
  });

  //the source the app currently generates with, falls back to the first tab
  const matchesActive = (source?: ModelSource) =>
    !!source &&
    (isDevice(source)
      ? DEVICE_SERVICES.includes(aiService)
      : source.service === aiService) &&
    (!source.url || source.url === ollamaUrl);
  const activeSource = useMemo(
    () => sources.find(matchesActive) ?? sources[0],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- matchesActive only reads the deps below
    [sources, aiService, ollamaUrl],
  );
  const browsedSource =
    sources.find((s) => s.key === browsedKey) ?? activeSource;
  const isBrowsingActive = matchesActive(browsedSource);
  //match composite hub row key
  const selectedRow =
    isHub(browsedSource) && selectedModel
      ? hubModelKeyOf(ollamaUrl, selectedModel)
      : selectedModel;
  //switch server when picking hub row
  const pickRow = (source: ModelSource, row: string) => {
    if (isDevice(source) && row) {
      const service = serviceOf(source, row);
      if (aiService !== service) onServiceChange(service, "");
      onModelChange(row);
      return;
    }
    if (!isHub(source) || !row) {
      if (!matchesActive(source)) onServiceChange(source.service, source.url);
      onModelChange(row);
      return;
    }
    const { url, model } = splitHubModelKey(row);
    if (aiService !== source.service || url !== ollamaUrl)
      onServiceChange(source.service, url);
    onModelChange(model);
  };

  useEffect(() => {
    //active source changed under us, stop browsing an old tab
    // eslint-disable-next-line react-hooks/set-state-in-effect -- follow the active source again
    setBrowsedKey(null);
  }, [aiService, ollamaUrl]);

  //source of visible rows
  const shownKey = useRef<string | null>(null);
  //source of pending fetch
  const pendingKey = useRef<string | null>(null);

  //refresh keeps seen rows, switch restarts
  const applyModels = (next: string[], sourceKey: string) => {
    const sameSource = shownKey.current === sourceKey;
    shownKey.current = sourceKey;
    setModelsKey(sourceKey);
    setModels((prev) => {
      const kept = sameSource ? prev.filter((m) => next.includes(m)) : [];
      const merged = [...kept, ...next.filter((m) => !kept.includes(m))];
      //nothing moved, keep the same list so the rows are not touched
      const same =
        merged.length === prev.length && merged.every((m, i) => m === prev[i]);
      return same ? prev : merged;
    });
  };

  const fetchModels = useCallback(async (source?: ModelSource) => {
    if (!source) {
      pendingKey.current = null;
      applyModels([], "");
      setIsAvailable(false);
      setHasFetched(true);
      return;
    }
    const key = source.key;
    pendingKey.current = key;
    setLoading(true);
    //stale result must not blank the list
    setHasFetched(false);
    //cache paints while the server answers
    await hydrateModelCache();
    if (pendingKey.current !== key) return;
    applyModels(getCachedModels(key), key);
    try {
      if (isDevice(source)) {
        //one failing backend keeps the other rows
        const lists = await Promise.all(
          DEVICE_SERVICES.map(async (service) => {
            try {
              if (!(await AIModule.isSourceAvailable(service, ""))) return null;
              return await AIModule.getModelsFor(service, "");
            } catch {
              return null;
            }
          }),
        );
        if (pendingKey.current !== key) return;
        setIsAvailable(lists.some((list) => list !== null));
        const fetched = lists.flatMap((list) => list ?? []);
        applyModels(fetched, key);
        setCachedModels(key, fetched);
        return;
      }
      const urls = isHub(source) ? hubUrlsRef.current : [source.url];
      const lists = await Promise.all(
        urls.map(async (url) => {
          if (!isHub(source)) {
            if (!(await AIModule.isSourceAvailable(source.service, url)))
              return null;
            return AIModule.getModelsFor(source.service, url);
          }
          //isolate individual hub server failures
          try {
            if (!(await AIModule.isSourceAvailable(source.service, url)))
              return null;
            const list = await AIModule.getModelsFor(source.service, url);
            return list.map((m) => hubModelKeyOf(url, m));
          } catch {
            return null;
          }
        }),
      );
      if (pendingKey.current !== key) return;
      const available = lists.some((list) => list !== null);
      setIsAvailable(available);
      const fetched = lists.flatMap((list) => list ?? []);
      if (pendingKey.current !== key) return;
      applyModels(fetched, key);
      //offline rows must not be cached
      setCachedModels(key, fetched);
    } catch (error) {
      console.warn(`[ModelSelector] refresh failed for ${key}:`, error);
      if (pendingKey.current !== key) return;
      applyModels([], key);
    } finally {
      if (pendingKey.current === key) {
        setLoading(false);
        setHasFetched(true);
      }
    }
  }, []);

  const sourceRefreshKey = useMemo(() => {
    if (!browsedSource) return "";
    if (isDevice(browsedSource) || browsedSource.service === "llama") {
      const installed = getInstalledLlamaModels()
        .map((m) => m.id)
        .join("\0");
      return `${modelsRevision}|${getOnDeviceDisabledModels().join("\0")}|${installed}`;
    }
    if (isHub(browsedSource)) {
      return hubUrls
        .map((url) => `${url}:${getDisabledModels(browsedSource.service, url).join(",")}`)
        .join("|");
    }
    return getDisabledModels(browsedSource.service, browsedSource.url).join("\0");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sourcesRevision tracks settings and llama list updates
  }, [browsedSource?.key, hubUrls, sourcesRevision, modelsRevision]);

  //picking a model must not refetch
  const needsModel = !selectedModel;
  useEffect(() => {
    //refetch on open and source change
    //picks a model without opening
    if (visible || needsModel) fetchModels(browsedSource);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the source key and model-list state should trigger a refetch
  }, [visible, needsModel, fetchModels, browsedSource?.key, sourceRefreshKey]);

  useEffect(() => {
    //cache may be from offline server
    if (!hasFetched || loading) return;
    //only the active source may correct the selected model
    if (!isBrowsingActive || !browsedSource) return;
    //rows stay with the browsed source
    if (shownKey.current !== browsedSource.key) return;
    if (models.length > 0) {
      if (!selectedRow || !models.includes(selectedRow)) {
        const last = getLastModel(browsedSource.key);
        pickRow(browsedSource, models.includes(last) ? last : models[0]);
      } else {
        setLastModel(browsedSource.key, selectedRow);
      }
    } else if (selectedModel) {
      onModelChange("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the source key stands for browsedSource
  }, [
    models,
    selectedModel,
    selectedRow,
    loading,
    hasFetched,
    isBrowsingActive,
    onModelChange,
    browsedSource?.key,
  ]);

  useEffect(() => {
    if (selectedModel) {
      AIModule.preloadModel(selectedModel).catch(console.error);
    }
  }, [selectedModel, aiService]);

  const handlePullModel = () => {
    const source = browsedSource;
    if (!source) return;
    setDownloadModalVisible(false);
    setIsDownloading(true);
    setDownloadPercent(0);
    AIModule.downloadFor(source.service, source.url, "gemma4", (progress) =>
      setDownloadPercent(Math.round(progress * 100)),
    )
      .then(() => fetchModels(source))
      .catch(console.error)
      .finally(() => setIsDownloading(false));
  };

  //selected row waits to be centered
  const pendingModelScroll = useRef(false);

  const handleSelectModel = (model: string) => {
    const source = browsedSource;
    if (!source) return onModelChange(model);
    setLastModel(source.key, model);
    pickRow(source, model);
  };

  //ref keeps callback stable for memo
  const selectModelRef = useRef(handleSelectModel);
  useEffect(() => {
    selectModelRef.current = handleSelectModel;
  });
  const handleRowSelect = useCallback((model: string) => {
    //tapped row is already in view
    pendingModelScroll.current = false;
    selectModelRef.current(model);
  }, []);

  const openSourceSettings = (source: ModelSource) => {
    if (!onOpenProviderSettings) return;
    //settings open the same page for both
    onOpenProviderSettings(
      isDevice(source) ? { ...source, service: "llama" } : source,
    );
  };

  //tab switch restores its last model
  const handleSelectSource = (source: ModelSource) => {
    //open provider settings on reselect
    if (browsedSource && source.key === browsedSource.key) {
      openSourceSettings(source);
      return;
    }
    setBrowsedKey(source.key);
    if (matchesActive(source)) return;
    const last = getLastModel(source.key);
    if (isDevice(source)) {
      //built-in first, the fetch picks a row
      if (last) pickRow(source, last);
      else onServiceChange("local", "");
      return;
    }
    if (isHub(source)) {
      //default to first hub server
      if (last) pickRow(source, last);
      else onServiceChange(source.service, hubUrls[0]);
      return;
    }
    onServiceChange(source.service, source.url);
    if (last) onModelChange(last);
  };

  //friendly label for local variants
  const fullName = (model: string) =>
    isHub(browsedSource)
      ? splitHubModelKey(model).model
      : isLocalModel(model)
        ? getLocalModelLabel(model, true)
        : isLlamaModel(model)
          ? getLlamaModelLabel(model)
          : model;
  //path prefixes stay in the model detail
  const displayName = (model: string) => {
    const name = fullName(model);
    return name.slice(name.lastIndexOf("/") + 1);
  };

  const displayModels = useMemo(() => {
    //sort by the shown name, not the path
    return [...models].sort((a, b) =>
      shortModelName(a).localeCompare(shortModelName(b)),
    );
  }, [models]);

  //keyed by source and model
  const [capabilities, setCapabilities] = useState<Record<string, string[]>>(
    {},
  );
  const capsKey = (model: string) => `${browsedSource?.key}:${model}`;
  useEffect(() => {
    //confirmed rows, offline would hang
    if (!visible || !hasFetched || !isAvailable || !browsedSource) return;
    if (shownKey.current !== browsedSource.key) return;
    const source = browsedSource;
    Promise.all(
      models.map((model) => {
        const row = isHub(source)
          ? splitHubModelKey(model)
          : { url: source.url, model };
        return AIModule.getModelCapabilitiesFor(
          serviceOf(source, model),
          row.url,
          row.model,
        )
          .then((caps) => [`${source.key}:${model}`, caps] as const)
          .catch(() => [`${source.key}:${model}`, [] as string[]] as const);
      }),
    ).then((entries) =>
      setCapabilities((prev) => ({ ...prev, ...Object.fromEntries(entries) })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the source key stands for browsedSource
  }, [visible, hasFetched, isAvailable, models, browsedSource?.key]);

  //joined, memo compares by value
  const capsOf = (model: string) =>
    (capabilities[capsKey(model)] ?? []).join(",");

  //visible refreshes instruction and tools
  const usedTokens = useMemo(
    () =>
      estimateContextTokens(
        selectedModel,
        Settings.getCached().instruction,
        messages,
      ),
    //hidden drawer skips streaming updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visible ? messages : null, selectedModel, visible],
  );
  //built-in models report their own window
  const [localContextTokens, setLocalContextTokens] = useState(0);
  useEffect(() => {
    if (!visible || aiService !== "local") return;
    AIModule.getLocalModelSheet()
      .then((sheet) =>
        setLocalContextTokens(
          sheet?.models.find((m) => m.id === selectedModel)?.contextTokens ?? 0,
        ),
      )
      .catch(() => setLocalContextTokens(0));
  }, [visible, aiService, selectedModel]);
  const contextWindow =
    aiService === "local"
      ? localContextTokens
      : contextWindowFor(aiService, ollamaUrl, selectedModel);
  const showTokenWindow = messages.length > 0 && contextWindow > 0;

  const selectedIndex = isBrowsingActive
    ? displayModels.findIndex((m) => m === selectedRow)
    : -1;

  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const {
    anchorRef: optionsAnchorRef,
    lifted: pillLifted,
    lift: liftPill,
    drop: dropPill,
    portal: pillPortal,
  } = useHoldLift();

  const pillY = useSharedValue(0);
  const pillHeight = useSharedValue(0);
  const pillScale = useSharedValue(1);
  const pillLit = useSharedValue(0);
  const dragStartY = useSharedValue(0);
  const dragIndex = useSharedValue(0);
  const labelPulse = useSharedValue(0);

  const activeIndex = previewIndex ?? (selectedIndex >= 0 ? selectedIndex : 0);
  const hasPill = isBrowsingActive && selectedIndex >= 0;

  //one height, scroll math stays exact
  const [rowHeight, setRowHeight] = useState(0);
  const rowStride = rowHeight + ROW_GAP;
  const handleRowLayout = useCallback((e: LayoutChangeEvent) => {
    const measured = e.nativeEvent.layout.height;
    //fallback glyphs grow rows, min wins
    setRowHeight((h) => (h === 0 ? measured : Math.min(h, measured)));
  }, []);

  //viewport height drives mounted rows
  const [listViewport, setListViewport] = useState(0);
  //keyed by source, resets on switch
  const [windowState, setWindowState] = useState({ key: "", start: 0 });
  const visibleRows = rowHeight ? Math.ceil(listViewport / rowStride) : 0;
  //stepped so scrolling rerenders rarely
  const stepStart = (row: number) =>
    Math.max(0, Math.floor(row / WINDOW_STEP) * WINDOW_STEP);
  //new list opens at its selection
  const windowStart =
    windowState.key === modelsKey
      ? windowState.start
      : stepStart(selectedIndex - Math.floor(visibleRows / 2));
  //shorter list after a source switch
  const clampedStart = Math.min(
    windowStart,
    Math.max(0, displayModels.length - visibleRows),
  );
  const firstRow = rowHeight ? Math.max(0, clampedStart - WINDOW_BUFFER) : 0;
  const lastRow = rowHeight
    ? clampedStart + visibleRows + WINDOW_STEP + WINDOW_BUFFER
    : WINDOW_BUFFER;

  const moveWindowTo = (offsetY: number) => {
    if (!rowHeight) return;
    const start = stepStart(Math.floor((offsetY - MODELS_PADDING) / rowStride));
    setWindowState((prev) =>
      prev.key === modelsKey && prev.start === start
        ? prev
        : { key: modelsKey, start },
    );
  };

  const handleModelsScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    moveWindowTo(e.nativeEvent.contentOffset.y);

  //dense snapshot the drag worklet can read
  const rowLayouts = useMemo<RowLayout[]>(
    () =>
      displayModels.map((_, i) =>
        rowHeight ? { y: i * rowStride, height: rowHeight } : null,
      ),
    [displayModels, rowHeight, rowStride],
  );
  //row highlights itself until measured
  const pillShown = hasPill && !!rowLayouts[activeIndex];

  //centers a row, 0 if none
  const offsetFor = (index: number) => {
    const layout = rowLayouts[index];
    if (!layout || !listViewport) return 0;
    const content = displayModels.length * rowStride + MODELS_PADDING * 2;
    return centeredOffset(
      layout.y + MODELS_PADDING,
      layout.height,
      listViewport,
      content,
    );
  };
  //once per source, later moves scrollTo
  const initialOffset = useMemo(
    () => offsetFor(selectedIndex),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a tap must not move a mounted list
    [modelsKey, rowHeight, listViewport],
  );

  //pill parked on this list
  const parkedKey = useRef<string | null>(null);

  //pulse the pill label on each drag swap
  useEffect(() => {
    if (previewIndex === null) return;
    labelPulse.set(
      withSequence(
        withTiming(1, { duration: 120, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 160, easing: Easing.in(Easing.quad) }),
      ),
    );
  }, [previewIndex, labelPulse]);

  //parks pill on selected before paint
  useLayoutEffect(() => {
    if (previewIndex !== null) return;
    const layout = rowLayouts[selectedIndex];
    if (!layout) return;
    //new list, no sliding in
    if (parkedKey.current !== modelsKey) {
      parkedKey.current = modelsKey;
      pillY.value = layout.y;
      pillHeight.value = layout.height;
      return;
    }
    pillY.value = withTiming(layout.y, { duration: 180 });
    pillHeight.value = withTiming(layout.height, { duration: 180 });
  }, [
    previewIndex,
    rowLayouts,
    visible,
    selectedIndex,
    modelsKey,
    pillY,
    pillHeight,
  ]);

  //tab geometry in refs, no rerender
  const tabsScrollRef = useRef<ScrollView>(null);
  const modelsScrollRef = useRef<ScrollView>(null);
  const tabLayoutsRef = useRef<Record<string, { x: number; width: number }>>(
    {},
  );
  const tabsBox = useRef({ viewport: 0, content: 0 });
  //no glide before layout settles
  const tabsAnimated = useRef(false);

  const scrollTabIntoView = () => {
    const layout = browsedSource && tabLayoutsRef.current[browsedSource.key];
    const { viewport, content } = tabsBox.current;
    if (!visible || !layout || !viewport || !content) return;
    tabsScrollRef.current?.scrollTo({
      x: centeredOffset(layout.x, layout.width, viewport, content),
      animated: tabsAnimated.current,
    });
    tabsAnimated.current = true;
  };

  const scrollModelIntoView = () => {
    if (loading || !pendingModelScroll.current) return;
    //rows may be previous source
    if (shownKey.current !== browsedSource?.key) return;
    if (!rowHeight || !listViewport) return;
    const layout = rowLayouts[selectedIndex];
    const y = offsetFor(selectedIndex);
    modelsScrollRef.current?.scrollTo({ y, animated: false });
    //programmatic scroll may not fire onScroll
    moveWindowTo(y);
    //selection may arrive after fetch
    if (layout) pendingModelScroll.current = false;
  };

  //recenter on open or source switch
  useLayoutEffect(() => {
    if (!visible) {
      tabsAnimated.current = false;
      return;
    }
    pendingModelScroll.current = true;
    scrollTabIntoView();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- window follows the native scroll
    scrollModelIntoView();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the source key stands for browsedSource
  }, [visible, browsedSource?.key]);

  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- window follows the native scroll
    scrollModelIntoView();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- retries once rows or selection settle
  }, [loading, rowLayouts, selectedIndex, listViewport]);

  const previewCrossed = (index: number) => {
    setPreviewIndex(index);
    vibrate(10);
  };

  const commitDrag = (index: number) => {
    setPreviewIndex(null);
    const model = displayModels[index];
    if (model) handleSelectModel(model);
  };

  const startPillLift = useCallback(() => {
    liftPill(() => {
      pillScale.value = withTiming(1.12, LIFT_IN);
      pillLit.value = withTiming(1, { duration: 120 });
    });
  }, [liftPill, pillScale, pillLit]);

  //long press arms the drag, so the list still scrolls under a plain swipe
  const pillPan = Gesture.Pan()
    .activateAfterLongPress(LONG_PRESS_DELAY)
    .onStart(() => {
      dragStartY.value = pillY.value;
      dragIndex.value = selectedIndex;
      runOnJS(startPillLift)();
    })
    .onUpdate((e) => {
      let anchor = dragIndex.value;
      const current = rowLayouts[anchor];
      if (!current) return;
      const rawY = dragStartY.value + e.translationY;

      let d = rawY - current.y;
      let slot = current.height + ROW_GAP;
      while (Math.abs(d) >= slot * BREAK_RATIO) {
        const next = anchor + (d > 0 ? 1 : -1);
        const nextLayout = rowLayouts[next];
        if (!nextLayout) break;
        anchor = next;
        d = rawY - nextLayout.y;
        slot = nextLayout.height + ROW_GAP;
      }

      if (anchor !== dragIndex.value) {
        dragIndex.value = anchor;
        runOnJS(previewCrossed)(anchor);
      }

      const layout = rowLayouts[anchor]!;
      pillY.value = layout.y + rubberBand(d, slot);
      pillHeight.value = withTiming(layout.height, { duration: 100 });
    })
    .onEnd(() => {
      const layout = rowLayouts[dragIndex.value];
      if (layout) {
        pillY.value = withTiming(layout.y, { duration: 150 });
        pillHeight.value = withTiming(layout.height, { duration: 150 });
      }
      runOnJS(commitDrag)(dragIndex.value);
    })
    .onFinalize((_e, success) => {
      pillScale.value = withTiming(1, LIFT_OUT);
      pillLit.value = withTiming(0, { duration: 150 });
      runOnJS(dropPill)();
      //cancelled mid-drag, snap back to the selected row
      if (!success) {
        const layout = rowLayouts[selectedIndex];
        if (layout) {
          pillY.value = withTiming(layout.y, { duration: 150 });
          pillHeight.value = withTiming(layout.height, { duration: 150 });
        }
        runOnJS(setPreviewIndex)(null);
      }
    });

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

  const tabs = sources.map((source) => {
    const active = source.key === browsedSource?.key;
    return (
      <Pressable
        key={source.key}
        onLayout={(e) => {
          const { x, width } = e.nativeEvent.layout;
          tabLayoutsRef.current[source.key] = { x, width };
          scrollTabIntoView();
        }}
        onPress={buzzPress(() => handleSelectSource(source))}
        onLongPress={() => openSourceSettings(source)}
        style={pressStyle(styles.tab, "subtle")}
      >
        <AppIcon
          source={sourceIcon(source.service)}
          size={18}
          tintColor={active ? Colors.primary : Colors.textPrimary}
        />
        <Text
          style={[styles.tabText, active && styles.tabTextActive]}
          numberOfLines={1}
        >
          {source.label}
        </Text>
      </Pressable>
    );
  });

  const handleAddProvider = () => {
    if (!onAddProvider) return;
    onAddProvider();
  };

  const addProviderButton = onAddProvider ? (
    isDesktop ? (
      <Pressable
        onPress={buzzPress(handleAddProvider)}
        style={pressStyle([styles.tab, styles.addProviderDesktop], "surface")}
      >
        <AppIcon source={addIcon} size={18} tintColor={Colors.textPrimary} />
        <Text style={styles.tabText} numberOfLines={1}>
          {t("settings.service.helpAddTitle")}
        </Text>
      </Pressable>
    ) : (
      <IconButton
        icon={addIcon}
        label={t("settings.service.helpAddTitle")}
        size={18}
        containerSize={28}
        tintColor={Colors.textPrimary}
        pressedColor={Colors.surfacePressed}
        style={styles.addProviderMobile}
        onPress={handleAddProvider}
      />
    )
  ) : null;

  const pillLabel = pillShown && (
    <Reanimated.View style={[styles.pillContent, labelPulseStyle]}>
      <Text
        style={[styles.optionText, styles.optionTextSelected]}
        numberOfLines={1}
      >
        {displayName(displayModels[activeIndex])}
      </Text>
      <Capabilities caps={capsOf(displayModels[activeIndex])} onPrimary />
    </Reanimated.View>
  );

  const getSkeletonCount = () => {
    const key = browsedSource?.key ?? "";
    //use live count before cache hydrates
    const cached =
      modelsKey === key ? models.length : getCachedModels(key).length;
    const maxVisible = Math.ceil(
      (isDesktop ? DESKTOP_MODELS_HEIGHT : MAX_MODELS_HEIGHT) /
        ((rowHeight || DEFAULT_SKELETON_HEIGHT) + ROW_GAP),
    );
    return cached > 0 ? Math.min(cached, maxVisible) : DEFAULT_SKELETON_COUNT;
  };

  const modelsContent = (
    <>
      <View style={styles.contentCard}>
        <View style={styles.modelsBox}>
          <ScrollView
            bounces={false}
            ref={modelsScrollRef}
            onLayout={(e) => setListViewport(e.nativeEvent.layout.height)}
            onScroll={handleModelsScroll}
            scrollEventThrottle={16}
            //fresh view, old content clamps offset
            key={modelsKey}
            contentOffset={{ x: 0, y: initialOffset }}
            //fixed on desktop so switching servers never resizes the window
            style={
              isDesktop
                ? { height: DESKTOP_MODELS_HEIGHT }
                : { maxHeight: MAX_MODELS_HEIGHT }
            }
            contentContainerStyle={styles.modelsScrollContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled={true}
          >
            {sources.length === 0 ? (
              <Text style={styles.emptyText}>
                {t("modelSelector.noProvider")}
              </Text>
            ) : loading ? (
              <View style={styles.skeletonList}>
                {Array.from({ length: getSkeletonCount() }, (_, i) => (
                  <Skeleton
                    key={i}
                    height={rowHeight || DEFAULT_SKELETON_HEIGHT}
                    borderRadius={Radius.md}
                  />
                ))}
              </View>
            ) : models.length === 0 ? (
              <View>
                <Text style={styles.emptyText}>
                  {!isAvailable
                    ? t("modelSelector.unreachable")
                    : isDevice(browsedSource) ||
                        browsedSource?.service === "llama"
                      ? t("modelSelector.noOnDeviceModels")
                      : t("modelSelector.noModels")}
                </Text>
                {isAvailable &&
                  (isDevice(browsedSource) ||
                    browsedSource?.service === "llama") && (
                    <Pressable
                      onPress={buzzPress(() => {
                        DeviceEventEmitter.emit(
                          AppEvents.openSettings,
                          "service:llama:browse",
                        );
                      })}
                      style={pressStyle(styles.emptyAction, "surface")}
                    >
                      <AppIcon
                        source={downloadIcon}
                        size={16}
                        tintColor={Colors.textPrimary}
                      />
                      <Text style={styles.emptyActionText}>
                        {t("common.download")}
                      </Text>
                    </Pressable>
                  )}
                {isAvailable && browsedSource?.service === "ollama" && (
                  <Pressable
                    disabled={isDownloading}
                    onPress={buzzPress(() => setDownloadModalVisible(true))}
                    style={pressStyle(styles.downloadOption, "surface")}
                  >
                    <AppIcon
                      source={downloadIcon}
                      style={styles.downloadIcon}
                    />
                    <Text style={styles.downloadText}>
                      {isDownloading
                        ? `${t("modelSelector.downloading")} ${downloadPercent}%`
                        : "gemma4"}
                    </Text>
                  </Pressable>
                )}
              </View>
            ) : (
              <View
                ref={optionsAnchorRef}
                collapsable={false}
                style={[
                  styles.optionsList,
                  //last row gap is not space
                  rowHeight > 0 && {
                    height: displayModels.length * rowStride - ROW_GAP,
                  },
                ]}
              >
                <View style={{ height: firstRow * rowStride }} />
                {displayModels.slice(firstRow, lastRow).map((model) => (
                  <ModelRow
                    key={model}
                    model={model}
                    label={displayName(model)}
                    caps={capsOf(model)}
                    highlighted={
                      !pillShown && isBrowsingActive && model === selectedRow
                    }
                    height={rowHeight}
                    onSelect={handleRowSelect}
                    onRowLayout={handleRowLayout}
                  />
                ))}
                {pillShown && (
                  <>
                    <GestureDetector gesture={pillPan}>
                      <Reanimated.View
                        style={[
                          styles.pill,
                          pillAnimatedStyle,
                          pillLifted && styles.pillHidden,
                        ]}
                      >
                        {pillLabel}
                      </Reanimated.View>
                    </GestureDetector>
                    <LiftPortal lift={pillPortal}>
                      <ModelOverlayPill
                        pillY={pillY}
                        pillHeight={pillHeight}
                        pillScale={pillScale}
                        pillLit={pillLit}
                        labelPulse={labelPulse}
                        primary={Colors.primary}
                        primaryBright={Colors.primaryBright}
                        pillStyle={styles.pill}
                        contentStyle={styles.pillContent}
                      >
                        <Text
                          style={[styles.optionText, styles.optionTextSelected]}
                          numberOfLines={1}
                        >
                          {displayName(displayModels[activeIndex])}
                        </Text>
                        <Capabilities
                          caps={capsOf(displayModels[activeIndex])}
                          onPrimary
                        />
                      </ModelOverlayPill>
                    </LiftPortal>
                  </>
                )}
              </View>
            )}
          </ScrollView>
        </View>

        {showReflection && (
          <View style={styles.reflectionRow}>
            <Group>
              <SliderToggle
                selectedValue={selectedReflection}
                onSelect={onReflectionChange}
                options={reflections}
              />
            </Group>
          </View>
        )}
      </View>

      {showTokenWindow && (
        <View style={[styles.contentCard, styles.downloadProgressRow]}>
          <Text style={styles.tokenMaxLabel}>
            {t("modelSelector.tokenWindow")} : {usedTokens} / {contextWindow}
          </Text>
          <ProgressBar progress={usedTokens / contextWindow} animated={false} />
        </View>
      )}
    </>
  );

  //desktop lists the servers on the left, models on the right
  const innerContent = isDesktop ? (
    <View style={styles.desktopBody}>
      <View style={styles.tabsColumn}>
        {tabs}
        {addProviderButton}
      </View>
      <View style={styles.desktopModels}>{modelsContent}</View>
    </View>
  ) : (
    <SheetScrollView
      contentContainerStyle={styles.sheetInner}
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
    >
      <ScrollView
        ref={tabsScrollRef}
        onLayout={(e) => {
          tabsBox.current.viewport = e.nativeEvent.layout.width;
          scrollTabIntoView();
        }}
        onContentSizeChange={(w) => {
          tabsBox.current.content = w;
          scrollTabIntoView();
        }}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={styles.tabsScroll}
        contentContainerStyle={styles.tabsRow}
      >
        {tabs}
        {addProviderButton}
      </ScrollView>
      {modelsContent}
    </SheetScrollView>
  );

  //card hangs under its trigger
  const anchoredStyle = anchor
    ? {
        position: "absolute" as const,
        top: anchor.y + anchor.height + ANCHOR_GAP,
        left: Math.max(
          ANCHOR_MARGIN,
          Math.min(
            anchor.x + anchor.width / 2 - ANCHORED_CARD_WIDTH / 2,
            windowWidth - ANCHORED_CARD_WIDTH - ANCHOR_MARGIN,
          ),
        ),
      }
    : null;

  return (
    <>
      <DrawerSheet
        visible={visible}
        onClose={onClose}
        title={t("modelSelector.title")}
        mode="overlay"
        progress={progress}
        isLargeScreen={isLargeScreen}
        isDesktop={isDesktop}
        anchored={anchored}
        hideScrim={hideScrim}
        sheetStyle={[styles.mobileSheet]}
        desktopStyle={
          isDesktop ? styles.centeredCard : [styles.anchoredCard, anchoredStyle]
        }
        handleContainerStyle={styles.handleContainer}
        handleStyle={styles.dragHandle}
      >
        {innerContent}
      </DrawerSheet>

      <NotificationModal
        visible={downloadModalVisible}
        title={t("modelSelector.download.title")}
        icon={downloadIcon}
        message={t("modelSelector.download.message")}
        onClose={() => setDownloadModalVisible(false)}
        buttons={[
          {
            text: t("common.cancel"),
            onPress: () => setDownloadModalVisible(false),
            style: "secondary",
          },
          {
            text: t("modelSelector.download.confirm"),
            onPress: handlePullModel,
            style: "primary",
          },
        ]}
      />
    </>
  );
}

//fresh animated styles per lift avoid native view descriptor reuse
function ModelOverlayPill({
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

const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flexDirection: "row",
      alignItems: "center",
    },
    shadowLayer: {
      position: "relative",
      zIndex: 6,
    },
    shadowBlock: {
      position: "absolute",
      top: 4,
      left: -4,
      right: 4,
      height: 44,
      backgroundColor: Colors.shadowInk,
      borderRadius: Radius.window,
    },
    trigger: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 12,
      height: 44,
      backgroundColor: Colors.surface,
      gap: 8,
      borderRadius: Radius.window,
      maxWidth: 180,
      overflow: "hidden",
      position: "relative",
      zIndex: 1,
    },
    triggerFlat: {
      height: 36,
      borderRadius: Radius.md,
      maxWidth: 130,
    },
    icon: {
      width: 18,
      height: 18,
      tintColor: Colors.textPrimary,
    },
    label: {
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
      fontFamily: Fonts.mono,
      flexShrink: 1,
    },
    //no close header, pads itself
    anchoredCard: {
      width: ANCHORED_CARD_WIDTH,
      paddingVertical: 16,
      paddingHorizontal: Spacing.lg2,
    },
    centeredCard: {
      width: CENTERED_CARD_WIDTH,
      paddingTop: Spacing.lg2,
    },
    desktopBody: {
      flexDirection: "row",
      gap: Spacing.lg2,
      paddingHorizontal: Spacing.lg2,
    },
    tabsColumn: {
      width: 220,
      gap: Spacing.xs,
    },
    desktopModels: {
      flex: 1,
      gap: Spacing.lg2,
    },
    mobileSheet: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: Colors.groupedBackground,
      borderTopLeftRadius: Radius.huge2,
      borderTopRightRadius: Radius.huge2,
      borderBottomLeftRadius: Radius.xxl,
      borderBottomRightRadius: Radius.xxl,
      paddingHorizontal: Spacing.lg2,
      paddingTop: Spacing.lg2,
    },
    handleContainer: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: Spacing.lg2,
      alignItems: "center",
      justifyContent: "center",
    },
    dragHandle: {
      width: 36,
      height: 2,
      borderRadius: Radius.pill,
      backgroundColor: Colors.sheetHandle,
    },
    sheetInner: {
      gap: Spacing.lg2,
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
    addProviderMobile: {
      backgroundColor: Colors.surface,
    },
    addProviderDesktop: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.md,
      backgroundColor: Colors.surface,
    },
    contentCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
      padding: Spacing.md,
    },
    modelsBox: {
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
      overflow: "hidden",
    },
    modelsScrollContent: {
      paddingHorizontal: 6,
      paddingVertical: MODELS_PADDING,
    },
    skeletonList: {
      gap: ROW_GAP,
    },
    emptyText: {
      color: Colors.error,
      textAlign: "center",
      paddingHorizontal: 12,
      paddingVertical: 8,
      fontSize: FontSizes.caption,
      fontFamily: Fonts.body,
    },
    optionsList: {
      position: "relative",
    },
    pill: {
      position: "absolute",
      left: 0,
      right: 0,
      top: 0,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 12,
      borderRadius: Radius.md,
      borderWidth: 2,
      borderColor: Colors.borderOnPrimary,
    },
    pillHidden: {
      opacity: 0,
    },
    pillContent: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
    },
    option: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: Radius.md,
      marginBottom: 4,
      borderWidth: 2,
      borderColor: "transparent",
    },
    optionSelected: {
      backgroundColor: Colors.primary,
      borderWidth: 2,
      borderColor: Colors.borderOnPrimary,
    },
    optionText: {
      fontSize: FontSizes.body,
      color: Colors.textPrimary,
      fontFamily: Fonts.mono,
      flexShrink: 1,
    },
    optionTextSelected: {
      color: Colors.textOnPrimary,
    },
    capabilitiesRow: {
      flexDirection: "row-reverse",
      alignItems: "center",
      gap: Spacing.md,
      marginLeft: "auto",
      paddingLeft: Spacing.md,
    },
    capabilityIcon: {
      width: 16,
      height: 16,
      tintColor: Colors.textPrimary,
      opacity: 0.5,
    },
    capabilityIconOnPrimary: {
      tintColor: Colors.textOnPrimary,
    },
    reflectionRow: {
      marginTop: Spacing.md,
    },
    downloadProgressRow: {
      gap: Spacing.sm,
    },
    tokenMaxLabel: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.label,
      color: Colors.textSecondary,
      paddingHorizontal: Spacing.xs,
    },
    emptyAction: {
      alignSelf: "center",
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.md,
      backgroundColor: Colors.surfaceSubtle,
      borderRadius: Radius.pill,
      paddingHorizontal: Spacing.xl2,
      paddingVertical: Spacing.md,
      marginTop: Spacing.xs,
      marginBottom: Spacing.sm,
    },
    emptyActionText: {
      fontSize: FontSizes.bodyMd,
      color: Colors.textPrimary,
      fontFamily: Fonts.mono,
    },
    downloadOption: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: Colors.surfaceSubtle,
      padding: 10,
      borderRadius: Radius.xl,
      borderWidth: 1,
      borderColor: Colors.codeBlockText,
      borderStyle: "dashed",
      gap: 8,
      marginVertical: 4,
    },
    downloadIcon: {
      width: 16,
      height: 16,
      tintColor: Colors.textPrimary,
    },
    downloadText: {
      fontSize: FontSizes.caption,
      color: Colors.primary,
      fontFamily: Fonts.mono,
    },
  });
