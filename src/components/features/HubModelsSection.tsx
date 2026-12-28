import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState } from "react";
import { Image, ImageSourcePropType, Platform, StyleSheet, Text, View } from "react-native";
import {
    Fonts,
    FontSizes,
    Radius,
    Spacing,
    ThemeColors,
} from "../../../constants/theme";
import {
    hubModelAvatar,
    hubModelName,
    hubModelPublisher,
    runHubModels,
    useHubModels,
} from "../../hooks/useHubModels";
import { useColors, useThemedStyles } from "../../hooks/useTheme";
import { useT } from "../../i18n";
import { AIModule } from "../../services/ai/AIModule";
import {
    fetchModelDescription,
    formatBytes,
} from "../../services/ai/providers/huggingFaceCatalog";
import {
    getHubLabel,
    getHubServers,
    HUB_PROVIDER_ID,
} from "../../services/ai/providers/sources";
import { LLAMA_SERVER_URL } from "../../services/hub/modelOptions";
import ActionButton from "../ui/ActionButton";
import AppIcon, { IconSource } from "../ui/AppIcon";
import CardGrid, { type GridCard } from "../ui/CardGrid";
import Group from "../ui/Group";
import NotificationModal from "../ui/NotificationModal";
import ProgressBar from "../ui/ProgressBar";
import { DescriptionSkeleton } from "../ui/Skeleton";

import cancelIcon from "../../../assets/icons/cancel2.svg";
import cloudIcon from "../../../assets/icons/cloud2.svg";
import binIcon from "../../../assets/icons/delete2.svg";
import ollamaIcon from "../../../assets/icons/ollama.svg";

export type HubModelSelection =
  | { kind: "llama"; file: string; name: string }
  | {
      kind: "provider";
      provider: string;
      providerKind: "ollama" | "openai" | "mcp";
      model: string;
    };

type HubModelsSectionProps = {
  onOpenModel: (model: HubModelSelection) => void;
};

type RelayedModelEntry = {
  url: string;
  provider: string;
  providerKind: "ollama" | "openai" | "mcp";
  model: string;
};

//llama.cpp models the hub runs, admins only
export default function HubModelsSection({
  onOpenModel,
}: HubModelsSectionProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { status, catalog } = useHubModels();
  //models of the servers the hub relays
  const [relayed, setRelayed] = useState<RelayedModelEntry[]>([]);
  useEffect(() => {
    let dropped = false;
    Promise.all(
      getHubServers()
        .filter((s) => s.url !== LLAMA_SERVER_URL)
        .map((s) =>
          AIModule.getModelsFor(HUB_PROVIDER_ID, s.url, true)
            .catch(() => [] as string[])
            .then((models) =>
              models.map((model) => ({
                url: s.url,
                provider: s.provider,
                providerKind: s.kind,
                model,
              })),
            ),
        ),
    ).then((lists) => !dropped && setRelayed(lists.flat()));
    return () => {
      dropped = true;
    };
  }, []);

  const nameOf = (file: string) => hubModelName(file, catalog);
  const cards: GridCard[] = [
    ...(status?.downloads ?? []).map((d) => ({
      key: `download-${d.file}`,
      title: nameOf(d.file),
      avatarUri: hubModelAvatar(nameOf(d.file), d.repo),
      error: !!d.error,
      progress: d.error ? undefined : d.total ? d.received / d.total : 0,
      status: d.error
        ? t("hubModels.downloadFailed")
        : t("hubModels.downloading", {
            percent: d.total ? Math.floor((d.received / d.total) * 100) : 0,
          }),
      onPress: () =>
        onOpenModel({ kind: "llama", file: d.file, name: nameOf(d.file) }),
    })),
    ...(status?.installed ?? []).map((m) => ({
      key: m.file,
      title: nameOf(m.file),
      avatarUri: hubModelAvatar(nameOf(m.file), m.repo ?? undefined),
      status: formatBytes(m.size),
      onPress: () =>
        onOpenModel({ kind: "llama", file: m.file, name: nameOf(m.file) }),
    })),
    ...relayed.map((entry) => ({
      key: `${entry.url}|${entry.model}`,
      //path prefixes stay in the detail sheet
      title: entry.model.slice(entry.model.lastIndexOf("/") + 1),
      avatarUri: hubModelPublisher(entry.model)
        ? hubModelAvatar(entry.model)
        : undefined,
      icon: entry.providerKind === "openai" ? cloudIcon : ollamaIcon,
      status: entry.provider,
      badge: entry.providerKind === "openai" ? cloudIcon : undefined,
      onPress: () =>
        onOpenModel({
          kind: "provider",
          provider: entry.provider,
          providerKind: entry.providerKind,
          model: entry.model,
        }),
    })),
  ];

  return (
    <>
      {/* models on the hub */}
      {cards.length > 0 && (
        <View style={styles.contentCard}>
          <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
            {t(
              cards.length === 1
                ? "hubModels.downloaded.one"
                : "hubModels.downloaded.other",
            )}
          </Text>
          <CardGrid cards={cards} />
        </View>
      )}
    </>
  );
}

//a running download opens its progress, an installed model its page
export function HubModelPage({
  selection,
  onDeleted,
}: {
  selection: HubModelSelection;
  onDeleted: () => void;
}) {
  const { status } = useHubModels();
  if (selection.kind === "provider") {
    return (
      <HubProviderModelPage
        provider={selection.provider}
        providerKind={selection.providerKind}
        model={selection.model}
      />
    );
  }
  const running = status?.downloads.find(
    (d) => d.file === selection.file && !d.error,
  );
  if (running)
    return (
      <HubDownloadPage
        file={selection.file}
        received={running.received}
        total={running.total}
        onClosed={onDeleted}
      />
    );
  return <HubInstalledPage file={selection.file} onDeleted={onDeleted} />;
}

//blurred model artwork fading from 35% surface tint to solid surface over the top band
export function ModelHeaderBackdrop({
  uri,
  source,
}: {
  uri?: string | null;
  source?: ImageSourcePropType | null;
}) {
  const Colors = useColors();
  const imageSource = source ?? (uri ? { uri } : null);
  if (!imageSource) return null;
  return (
    <View pointerEvents="none" style={headerStyles.backdropWrap}>
      <Image
        source={imageSource}
        blurRadius={100}
        style={headerStyles.backdropFill}
        resizeMode="cover"
      />
      <LinearGradient
        colors={[Colors.surfaceBlurTint, Colors.surface]}
        style={headerStyles.backdropFill}
      />
    </View>
  );
}

type AvatarKind = "white" | "other";
const avatarKindCache = new Map<string, AvatarKind>();
const avatarKindPending = new Map<string, Promise<AvatarKind>>();

//detect light or transparent avatar edges
function detectAvatarKind(uri: string): Promise<AvatarKind> {
  const cached = avatarKindCache.get(uri);
  if (cached) return Promise.resolve(cached);
  const existing = avatarKindPending.get(uri);
  if (existing) return existing;
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return Promise.resolve("other");
  }
  const task = new Promise<AvatarKind>((resolve) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 16;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve("other");
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        let white = 0;
        let total = 0;
        for (let x = 0; x < size; x++) {
          for (let y = 0; y < size; y++) {
            if (x !== 0 && x !== size - 1 && y !== 0 && y !== size - 1) continue;
            const i = (y * size + x) * 4;
            const a = data[i + 3];
            total++;
            if (
              a < 128 ||
              (data[i] >= 235 && data[i + 1] >= 235 && data[i + 2] >= 235)
            ) {
              white++;
            }
          }
        }
        //skip rounded corners on colored logos
        const kind: AvatarKind = total > 0 && white / total >= 0.92 ? "white" : "other";
        avatarKindCache.set(uri, kind);
        resolve(kind);
      } catch {
        avatarKindCache.set(uri, "other");
        resolve("other");
      } finally {
        avatarKindPending.delete(uri);
      }
    };
    img.onerror = () => {
      avatarKindPending.delete(uri);
      resolve("other");
    };
    img.src = uri;
  });
  avatarKindPending.set(uri, task);
  return task;
}

export function useIsWhiteAvatar(uri?: string | null): boolean {
  const [detected, setDetected] = useState<{ uri: string; white: boolean } | null>(null);
  const cached = uri ? avatarKindCache.get(uri) : undefined;

  useEffect(() => {
    if (!uri || avatarKindCache.has(uri)) return;
    let active = true;
    detectAvatarKind(uri).then((kind) => {
      if (active) setDetected({ uri, white: kind === "white" });
    });
    return () => {
      active = false;
    };
  }, [uri]);

  if (!uri) return false;
  if (cached) return cached === "white";
  return detected?.uri === uri ? detected.white : false;
}

//borderless rounded model logo without forced tile background
export function ModelHeaderLogo({
  uri,
  source,
  fallbackIcon,
}: {
  uri?: string | null;
  source?: ImageSourcePropType | null;
  fallbackIcon?: IconSource;
}) {
  const Colors = useColors();
  const isWhite = useIsWhiteAvatar(source ? null : uri);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const failed = !!uri && failedUri === uri;

  const imageSource = source ?? (uri && !failed ? { uri } : null);
  const showBorder = isWhite || (!imageSource && !!uri);
  return (
    <View style={[headerStyles.logoBox, { backgroundColor: Colors.logoTile }]}>
      {imageSource ? (
        <Image
          source={imageSource}
          style={headerStyles.logoImage}
          resizeMode="cover"
          onError={() => uri && setFailedUri(uri)}
        />
      ) : fallbackIcon ? (
        <AppIcon
          source={fallbackIcon}
          size={48}
          tintColor={Colors.textPrimary}
        />
      ) : null}
      {showBorder && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderWidth: 2,
              borderColor: Colors.border,
              borderRadius: Radius.xxl,
            },
          ]}
        />
      )}
    </View>
  );
}

const headerStyles = StyleSheet.create({
  backdropWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 180,
  },
  backdropFill: {
    ...StyleSheet.absoluteFill,
    width: "100%",
    height: "100%",
  },
  logoBox: {
    width: 120,
    height: 120,
    borderRadius: Radius.xxl,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  logoImage: {
    width: "100%",
    height: "100%",
    borderRadius: Radius.xxl,
  },
});

//key-value metadata section matching local model sheet
function ModelInfoCard({
  rows,
}: {
  rows: { label: string; value?: string | null }[];
}) {
  const styles = useThemedStyles(makeStyles);
  const shown = rows.filter(
    (row): row is { label: string; value: string } => !!row.value,
  );
  if (shown.length === 0) return null;
  return (
    <View style={styles.sheetCard}>
      <Group style={styles.infoGroup}>
        {shown.map((row) => (
          <ActionButton
            key={row.label}
            label={row.label}
            rightElement={
              <Text
                style={styles.infoValue}
                numberOfLines={1}
                ellipsizeMode="middle"
              >
                {row.value}
              </Text>
            }
          />
        ))}
      </Group>
    </View>
  );
}

//detail sheet for a relayed model
function HubProviderModelPage({
  provider,
  providerKind,
  model,
}: {
  provider: string;
  providerKind: "ollama" | "openai" | "mcp";
  model: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const publisher = hubModelPublisher(model);
  const uri = publisher ? hubModelAvatar(model) : null;

  return (
    <>
      <View style={styles.sheetCard}>
        <ModelHeaderBackdrop uri={uri} />
        <View style={styles.detailHeader}>
          <ModelHeaderLogo
            uri={uri}
            fallbackIcon={providerKind === "openai" ? cloudIcon : ollamaIcon}
          />
          <View style={styles.detailInfo}>
            <Text style={styles.detailName}>{model}</Text>
            {!!publisher && (
              <Text style={styles.detailMeta}>{publisher.publisher}</Text>
            )}
          </View>
        </View>
      </View>

      <ModelInfoCard
        rows={[
          { label: t("settings.local.sheet.family"), value: publisher?.family },
          { label: t("settings.local.sheet.runtime"), value: provider },
        ]}
      />
    </>
  );
}

//same layout as the on-device download sheet
function HubDownloadPage({
  file,
  received,
  total,
  onClosed,
}: {
  file: string;
  received: number;
  total: number;
  onClosed: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { status, catalog } = useHubModels();
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  //speed from the gap between two polls, smoothed
  const last = useRef({ received, time: Date.now() });
  const [speed, setSpeed] = useState(0);
  useEffect(() => {
    const now = Date.now();
    const seconds = (now - last.current.time) / 1000;
    if (seconds > 0.5 && received >= last.current.received) {
      const instant = (received - last.current.received) / seconds;
      setSpeed((previous) =>
        previous ? previous * 0.6 + instant * 0.4 : instant,
      );
      last.current = { received, time: now };
    }
  }, [received]);

  const cancel = async () => {
    setError(null);
    try {
      await runHubModels((models) => models.cancel(file));
      onClosed();
    } catch (e) {
      setError(
        t("hubModels.failed", {
          error: e instanceof Error ? e.message : String(e),
        }),
      );
    }
  };

  const starting = t("download.starting");
  const eta = speed > 0 && total ? Math.round((total - received) / speed) : 0;
  const name = hubModelName(file, catalog);
  const publisher = hubModelPublisher(name);
  const repo = catalog.find((m) => m.file === file)?.repo;
  const avatarUri = hubModelAvatar(name, repo);
  const runtime = status?.backend
    ? `llama.cpp · ${status.backend}`
    : "llama.cpp";
  return (
    <>
      {/* model header section */}
      <View style={styles.sheetCard}>
        <ModelHeaderBackdrop uri={avatarUri} />
        <View style={styles.detailHeader}>
          <ModelHeaderLogo uri={avatarUri} />
          <View style={styles.detailInfo}>
            <Text style={styles.detailName}>{name}</Text>
            {!!publisher && (
              <Text style={styles.detailMeta}>{publisher.publisher}</Text>
            )}
          </View>
        </View>
      </View>

      <ModelInfoCard
        rows={[
          { label: t("settings.local.sheet.family"), value: publisher?.family },
          { label: t("settings.local.sheet.runtime"), value: runtime },
          {
            label: t("imagePreview.size"),
            value: total ? formatBytes(total) : undefined,
          },
          { label: t("attachment.file"), value: file },
        ]}
      />

      <View style={styles.sheetCard}>
        <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
          {t("settings.llama.downloadingModel", { name })}
        </Text>
        {!!error && (
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {error}
          </Text>
        )}
        <Group style={styles.infoGroup}>
          <ProgressBar progress={total ? received / total : 0} />
          <ActionButton
            label={t("settings.llama.downloaded")}
            rightElement={
              <Text style={styles.rowMeta}>
                {total
                  ? `${formatBytes(received)} / ${formatBytes(total)}`
                  : starting}
              </Text>
            }
          />
          <ActionButton
            label={t("settings.llama.speed")}
            rightElement={
              <Text style={styles.rowMeta}>
                {speed ? `${formatBytes(speed)}/s` : starting}
              </Text>
            }
          />
          <ActionButton
            label={t("settings.llama.timeLeft")}
            rightElement={
              <Text style={styles.rowMeta}>{eta ? `${eta}s` : starting}</Text>
            }
          />
        </Group>
      </View>

      {/* actions section */}
      <View style={styles.sheetCard}>
        <Group style={styles.highlightGroup}>
          <ActionButton
            icon={cancelIcon}
            label={t("settings.llama.cancelDownload")}
            variant="highlight"
            onPress={() => setConfirmCancel(true)}
          />
        </Group>
      </View>

      <NotificationModal
        visible={confirmCancel}
        title={t("hubModels.cancelTitle", { name })}
        message={t("hubModels.cancelMessage")}
        onClose={() => setConfirmCancel(false)}
        buttons={[
          {
            text: t("hubModels.cancel"),
            style: "danger",
            onPress: () => {
              setConfirmCancel(false);
              void cancel();
            },
          },
          {
            text: t("common.cancel"),
            style: "secondary",
            onPress: () => setConfirmCancel(false),
          },
        ]}
      />
    </>
  );
}

//one installed model, opened from the grid
function HubInstalledPage({
  file,
  onDeleted,
}: {
  file: string;
  onDeleted: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const { status, catalog } = useHubModels();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const name = hubModelName(file, catalog);
  const model = status?.installed.find((m) => m.file === file);
  const repo = model?.repo ?? catalog.find((m) => m.file === file)?.repo;
  const [description, setDescription] = useState<{
    repo: string;
    text: string | null;
  } | null>(null);

  useEffect(() => {
    if (!repo) return;
    let dropped = false;
    fetchModelDescription(repo).then(
      (text) => !dropped && setDescription({ repo, text }),
    );
    return () => {
      dropped = true;
    };
  }, [repo]);

  const remove = async () => {
    setConfirmDelete(false);
    setBusy(true);
    setError(null);
    try {
      await runHubModels((models) => models.remove(file));
      onDeleted();
    } catch (e) {
      setError(
        t("hubModels.failed", {
          error: e instanceof Error ? e.message : String(e),
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const avatarUri = hubModelAvatar(name, repo);
  const publisher = hubModelPublisher(name);
  const runtime = status?.backend
    ? `llama.cpp · ${status.backend}`
    : "llama.cpp";
  return (
    <>
      <View style={styles.sheetCard}>
        <ModelHeaderBackdrop uri={avatarUri} />
        <View style={styles.detailHeader}>
          <ModelHeaderLogo uri={avatarUri} />
          <View style={styles.detailInfo}>
            <Text style={styles.detailName}>{name}</Text>
            {!!publisher && (
              <Text style={styles.detailMeta}>{publisher.publisher}</Text>
            )}
          </View>
        </View>

        {!!repo && (
          <>
            <Text style={[styles.settingLabel, styles.detailSection]}>
              {t("settings.llama.description")}
            </Text>
            {description?.repo !== repo ? (
              <DescriptionSkeleton />
            ) : (
              <Text style={styles.helpText}>
                {description.text ?? t("settings.llama.noDescription")}
              </Text>
            )}
          </>
        )}
      </View>

      <ModelInfoCard
        rows={[
          { label: t("settings.local.sheet.family"), value: publisher?.family },
          { label: t("settings.local.sheet.runtime"), value: runtime },
          {
            label: t("imagePreview.size"),
            value: model ? formatBytes(model.size) : undefined,
          },
          { label: t("attachment.file"), value: file },
        ]}
      />

      {/* actions section */}
      <View style={styles.sheetCard}>
        <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
          {!!error && (
            <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
              {error}
            </Text>
          )}
          <Group
            style={[
              styles.highlightGroup,
              busy && styles.highlightGroupDisabled,
            ]}
          >
            <ActionButton
              icon={binIcon}
              label={t("settings.llama.deleteModel")}
              variant="highlight"
              disabled={busy}
              onPress={() => setConfirmDelete(true)}
            />
          </Group>
        </View>
      </View>

      <NotificationModal
        visible={confirmDelete}
        title={t("hubModels.deleteTitle", { name })}
        message={t("hubModels.deleteMessage", { hub: getHubLabel() })}
        onClose={() => setConfirmDelete(false)}
        buttons={[
          {
            text: t("common.cancel"),
            style: "secondary",
            onPress: () => setConfirmDelete(false),
          },
          { text: t("hubModels.delete"), style: "danger", onPress: remove },
        ]}
      />
    </>
  );
}

//same values as settings drawer pages
const makeStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    contentCard: {
      backgroundColor: Colors.surface,
      borderRadius: Radius.xxl + Spacing.md,
      borderWidth: 0,
      padding: Spacing.md,
      marginBottom: Spacing.xxl2,
    },
    sheetCard: {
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
    infoGroup: {
      borderWidth: 0,
    },
    infoValue: {
      flexShrink: 1,
      maxWidth: "60%",
      textAlign: "right",
      color: Colors.textMuted,
      fontFamily: Fonts.body,
      fontSize: FontSizes.label,
    },
    highlightGroupDisabled: {
      opacity: 0.5,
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
    rowMeta: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.micro,
      color: Colors.textMuted,
    },
    detailSection: {
      marginTop: Spacing.xxl,
    },
  });
