import { useEffect, useRef, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import {
    Fonts,
    FontSizes,
    LightColors,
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
import { useThemedStyles } from "../../hooks/useTheme";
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
import AppIcon from "../ui/AppIcon";
import CardGrid, { type GridCard } from "../ui/CardGrid";
import Group from "../ui/Group";
import NotificationModal from "../ui/NotificationModal";
import ProgressBar from "../ui/ProgressBar";

import cancelIcon from "../../../assets/icons/cancel2.svg";
import cloudIcon from "../../../assets/icons/cloud2.svg";
import binIcon from "../../../assets/icons/delete2.svg";
import downloadIcon from "../../../assets/icons/import2.svg";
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
      status: formatBytes(m.size),
      onPress: () =>
        onOpenModel({ kind: "llama", file: m.file, name: nameOf(m.file) }),
    })),
    ...relayed.map((entry) => ({
      key: `${entry.url}|${entry.model}`,
      //path prefixes stay in the detail sheet
      title: entry.model.slice(entry.model.lastIndexOf("/") + 1),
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
            {t("hubModels.current")}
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
  const publisher = hubModelPublisher(model);

  return (
    <View style={styles.sheetCard}>
      <View style={styles.detailHeader}>
        <View style={styles.detailTile}>
          {publisher ? (
            <Image
              source={{ uri: hubModelAvatar(model) }}
              style={styles.tileImage}
            />
          ) : (
            <AppIcon
              source={providerKind === "openai" ? cloudIcon : ollamaIcon}
              style={styles.tileIcon}
              tintColor={LightColors.textPrimary}
            />
          )}
          <View pointerEvents="none" style={styles.tileBorder} />
        </View>
        <View style={styles.detailInfo}>
          <Text style={styles.detailName}>{model}</Text>
          <Text style={styles.detailMeta}>{provider}</Text>
          {!!publisher && (
            <Text style={styles.detailMeta}>{publisher.publisher}</Text>
          )}
        </View>
      </View>
    </View>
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
  const { catalog } = useHubModels();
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
  const repo = catalog.find((m) => m.file === file)?.repo;
  return (
    <>
      {/* model header section */}
      <View style={styles.sheetCard}>
        <View style={styles.detailHeader}>
          <View style={styles.detailTile}>
            <Image
              source={{ uri: hubModelAvatar(name, repo) }}
              style={styles.tileImage}
            />
            <View pointerEvents="none" style={styles.tileBorder} />
          </View>
          <View style={styles.detailInfo}>
            <Text style={styles.detailName}>{name}</Text>
            {!!hubModelPublisher(name) && (
              <Text style={styles.detailMeta}>
                {hubModelPublisher(name)!.publisher}
              </Text>
            )}
            {!!total && (
              <Text style={styles.detailMeta}>{formatBytes(total)}</Text>
            )}
            <Text style={styles.detailMeta}>{file}</Text>
          </View>
        </View>
      </View>

      <View style={styles.sheetCard}>
        <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
          {t("settings.litert.downloadingModel", { name })}
        </Text>
        {!!error && (
          <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
            {error}
          </Text>
        )}
        <Group style={styles.infoGroup}>
          <ProgressBar
            progress={total ? received / total : 0}
            icon={downloadIcon}
          />
          <ActionButton
            label={t("settings.litert.downloaded")}
            rightElement={
              <Text style={styles.rowMeta}>
                {total
                  ? `${formatBytes(received)} / ${formatBytes(total)}`
                  : starting}
              </Text>
            }
          />
          <ActionButton
            label={t("settings.litert.speed")}
            rightElement={
              <Text style={styles.rowMeta}>
                {speed ? `${formatBytes(speed)}/s` : starting}
              </Text>
            }
          />
          <ActionButton
            label={t("settings.litert.timeLeft")}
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
            label={t("settings.litert.cancelDownload")}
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

  return (
    <>
      <View style={styles.sheetCard}>
        <View style={styles.detailHeader}>
          <View style={styles.detailTile}>
            <Image
              source={{ uri: hubModelAvatar(name, repo) }}
              style={styles.tileImage}
            />
            <View pointerEvents="none" style={styles.tileBorder} />
          </View>
          <View style={styles.detailInfo}>
            <Text style={styles.detailName}>{name}</Text>
            {!!hubModelPublisher(name) && (
              <Text style={styles.detailMeta}>
                {hubModelPublisher(name)!.publisher}
              </Text>
            )}
            {!!model && (
              <Text style={styles.detailMeta}>{formatBytes(model.size)}</Text>
            )}
            <Text style={styles.detailMeta}>{file}</Text>
          </View>
        </View>

        {!!repo && (
          <>
            <Text style={[styles.settingLabel, styles.detailSection]}>
              {t("settings.litert.description")}
            </Text>
            <Text style={styles.helpText}>
              {description?.repo !== repo
                ? t("settings.litert.loading")
                : (description.text ?? t("settings.litert.noDescription"))}
            </Text>
          </>
        )}
      </View>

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
              label={t("settings.litert.deleteModel")}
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
    highlightGroupDisabled: {
      opacity: 0.5,
    },
    detailHeader: {
      flexDirection: "row",
      gap: Spacing.lg2,
    },
    detailTile: {
      width: 120,
      height: 120,
      backgroundColor: Colors.logoTile,
      borderRadius: Radius.xxl,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
    },
    tileBorder: {
      ...StyleSheet.absoluteFill,
      borderWidth: 2,
      borderColor: Colors.border,
      borderRadius: Radius.xxl,
    },
    tileImage: {
      width: "100%",
      height: "100%",
    },
    tileIcon: {
      width: 40,
      height: 40,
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
