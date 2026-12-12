import * as Clipboard from "expo-clipboard";
import { ReactNode, useEffect, useState } from "react";
import {
    Image,
    StyleSheet,
    Text,
    useWindowDimensions,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import copyIcon from "../../../assets/icons/copy2.svg";
import binIcon from "../../../assets/icons/delete2.svg";
import edit2Icon from "../../../assets/icons/edit2.svg";
import fileIcon from "../../../assets/icons/file.svg";
import downloadIcon from "../../../assets/icons/import2.svg";
import keyIcon from "../../../assets/icons/key2.svg";
import reconnectIcon from "../../../assets/icons/reload2.svg";
import tool2Icon from "../../../assets/icons/tool2.svg";
import visibilityIcon from "../../../assets/icons/visibility2.svg";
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
import { formatBytes } from "../../services/ai/providers/huggingFaceCatalog";
import { getHubLabel } from "../../services/ai/providers/sources";
import {
    HostedMcpServer,
    hubErrorText,
    McpField,
    McpServerSummary,
} from "../../services/hub/SamplerHubService";
import ActionButton from "../ui/ActionButton";
import AppIcon from "../ui/AppIcon";
import CardGrid from "../ui/CardGrid";
import Group from "../ui/Group";
import NotificationModal from "../ui/NotificationModal";
import TextInputField from "../ui/TextInputField";
import Toggle from "../ui/Toggle";
import DrawerSheet, { SheetScrollView } from "./DrawerSheet";

const DESKTOP_LOG_CARD_WIDTH = 720;

const message = hubErrorText;

//state words shared by the grid and the server page
export function useMcpStateLabel() {
  const t = useT();
  return (server: HostedMcpServer) => {
    if (server.state === "running") {
      if (server.update)
        return t("hubMcp.state.update", { version: server.update });
      const running = t("hubMcp.state.running", { count: server.tools.length });
      return server.usage
        ? `${running} · ${formatBytes(server.usage.memory)}`
        : running;
    }
    return t(`hubMcp.state.${server.state}`);
  };
}

//red when running, muted when off, error color on failure
export const mcpActive = (state: string) =>
  state === "failed" ? undefined : state === "running";

type FieldRowsProps = {
  fields: McpField[];
  drafts: Record<string, string>;
  secretsSet?: string[];
  onChange: (key: string, value: string) => void;
  onPickFolder: (key: string) => void;
};

//one row per setting, borderless controls in groups
export function McpFieldRows({
  fields,
  drafts,
  secretsSet = [],
  onChange,
  onPickFolder,
}: FieldRowsProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  return (
    <>
      {fields.map((field, index) => {
        const last = index === fields.length - 1;
        const value = drafts[field.key] ?? "";
        //the hub machine reads secrets to run the server
        const help = [
          field.description,
          field.required ? t("hubMcp.required") : "",
          field.secret ? t("hubMcp.secretOnHub", { hub: getHubLabel() }) : "",
        ]
          .filter(Boolean)
          .join(" ");
        if (field.kind === "boolean") {
          return (
            <View
              key={field.key}
              style={[styles.settingRowVertical, last && { marginBottom: 0 }]}
            >
              <View style={styles.toggleGroupRow}>
                <View style={styles.toggleGroupContent}>
                  <Text style={styles.settingLabel}>{field.label}</Text>
                  {!!help && <Text style={styles.helpText}>{help}</Text>}
                </View>
                <Toggle
                  checked={(value || field.default) === "true"}
                  onToggle={(on) => onChange(field.key, on ? "true" : "false")}
                />
              </View>
            </View>
          );
        }
        return (
          <View
            key={field.key}
            style={[styles.settingRowVertical, last && { marginBottom: 0 }]}
          >
            <Text style={styles.settingLabel}>{field.label}</Text>
            <Text style={[styles.helpText, { marginBottom: Spacing.md }]}>
              {field.secret && secretsSet.includes(field.key)
                ? `${t("hubMcp.secretSet")} ${t("hubMcp.secretOnHub", { hub: getHubLabel() })}`
                : help}
            </Text>
            <Group>
              {field.kind === "folder" || field.kind === "file" ? (
                <ActionButton
                  icon={fileIcon}
                  label={value || t("hubMcp.chooseFolder")}
                  onPress={() => onPickFolder(field.key)}
                />
              ) : (
                <TextInputField
                  icon={field.secret ? keyIcon : edit2Icon}
                  placeholder={field.default ?? ""}
                  value={value}
                  onChangeText={(text) => onChange(field.key, text)}
                  secureTextEntry={field.secret}
                  keyboardType={field.kind === "number" ? "numeric" : "default"}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              )}
            </Group>
          </View>
        );
      })}
    </>
  );
}

type HubMcpSectionProps = {
  onOpenServer: (id: string, title: string) => void;
};

//mcp servers the sampler runs, admins only
export default function HubMcpSection({ onOpenServer }: HubMcpSectionProps) {
  const styles = useThemedStyles(makeStyles);
  const stateLabel = useMcpStateLabel();
  const { status } = useHubMcp();
  const servers = status?.servers ?? [];

  return (
    <>
      {/* servers on the sampler */}
      {servers.length > 0 && (
        <View style={styles.contentCard}>
          <CardGrid
            cards={servers.map((server) => ({
              key: server.id,
              title: server.listing.title,
              status: stateLabel(server),
              error: server.state === "failed",
              active: mcpActive(server.state),
              onPress: () => onOpenServer(server.id, server.listing.title),
            }))}
          />
        </View>
      )}
    </>
  );
}

type McpDetailHeaderProps = {
  title: string;
  repository?: string | null;
  enabled: boolean;
  onToggle: (on: boolean) => void;
  meta: ReactNode;
  footer?: ReactNode;
};

//shared header card for personal and admin mcp server sheets
function McpDetailHeader({
  title,
  repository,
  enabled,
  onToggle,
  meta,
  footer,
}: McpDetailHeaderProps) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useColors();
  const avatar = mcpAvatar({ repository });
  return (
    <View style={styles.sheetCard}>
      <View style={styles.detailHeader}>
        <View style={styles.detailTile}>
          {avatar ? (
            <Image source={{ uri: avatar }} style={styles.tileImage} />
          ) : (
            <AppIcon
              source={tool2Icon}
              style={styles.tileIcon}
              tintColor={Colors.textPrimary}
            />
          )}
          <View pointerEvents="none" style={styles.tileBorder} />
        </View>
        <View style={styles.detailInfo}>
          <View style={styles.detailHeaderTop}>
            <Text style={styles.detailName}>{title}</Text>
            <Toggle checked={enabled} onToggle={onToggle} />
          </View>
          {meta}
        </View>
      </View>
      {footer}
    </View>
  );
}

type HubMcpServerPageProps = {
  id: string;
  onRemoved: () => void;
  onPickFolder: (
    current: string | undefined,
    done: (path: string) => void,
  ) => void;
  onShowLogs: () => void;
};

//one hosted server, settings and actions
export function HubMcpServerPage({
  id,
  onRemoved,
  onPickFolder,
  onShowLogs,
}: HubMcpServerPageProps) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useColors();
  const t = useT();
  const stateLabel = useMcpStateLabel();
  const { status } = useHubMcp();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const liveServer = status?.servers.find((s) => s.id === id) ?? null;
  const [shownServer, setShownServer] = useState<HostedMcpServer | null>(
    liveServer,
  );
  //values reset when another server opens, last server stays during close animation
  const [prevId, setPrevId] = useState(id);
  if (id !== prevId) {
    setPrevId(id);
    setDrafts({});
    setError(null);
    setShownServer(liveServer);
  } else if (liveServer && liveServer !== shownServer) {
    setShownServer(liveServer);
  }
  const server = shownServer;
  if (!server) return null;

  const listing = server.listing;
  const shown = { ...server.values, ...drafts };
  const changed = Object.keys(drafts).length > 0;
  const folders = listing.fields
    .filter((f) => f.kind === "folder" || f.kind === "file")
    .map((f) => server.values[f.key])
    .filter(Boolean);

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(t("hubMcp.failed", { error: message(e) }));
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    act(async () => {
      await runHubMcp((api) => api.configure(id, drafts));
      setDrafts({});
    });

  const accessRows = [
    ...(server.usage
      ? [
          {
            label: t("hubMcp.cpu"),
            value: t("hubMcp.cpuValue", {
              value: Math.round(server.usage.cpu),
            }),
          },
          {
            label: t("hubMcp.memory"),
            value: formatBytes(server.usage.memory),
          },
        ]
      : []),
    {
      label: t("hubMcp.isolation"),
      value: t(
        status?.isolation === "full"
          ? "hubMcp.isolationFull"
          : "hubMcp.isolationPartial",
      ),
    },
    { label: t("hubMcp.network"), value: t("hubMcp.networkOpen") },
    {
      label: t("hubMcp.folders"),
      value: folders.length > 0 ? folders.join(", ") : t("hubMcp.noFolders"),
    },
    {
      label: t("hubMcp.license"),
      value: listing.license ?? t("hubMcp.unknown"),
    },
  ];

  return (
    <>
      {/* detail header */}
      <McpDetailHeader
        title={listing.title}
        repository={listing.repository}
        enabled={server.enabled}
        onToggle={(on) => act(() => runHubMcp((api) => api.enable(id, on)))}
        meta={
          <>
            <Text style={styles.detailMeta}>{listing.publisher}</Text>
            <Text style={styles.detailMeta}>{mcpSourceLabel(listing)}</Text>
            <Text
              style={[
                styles.detailMeta,
                server.state === "failed" && { color: Colors.error },
              ]}
            >
              {stateLabel(server)}
            </Text>
          </>
        }
        footer={
          <>
            {(!!server.message || !!error) && (
              <Text
                style={[
                  styles.helpText,
                  styles.detailSection,
                  { color: Colors.error },
                ]}
              >
                {error ?? server.message}
              </Text>
            )}
            {!!listing.description && (
              <Text style={[styles.helpText, styles.detailSection]}>
                {listing.description}
              </Text>
            )}
          </>
        }
      />

      {/* settings, saved together */}
      {listing.fields.length > 0 && (
        <View style={styles.sheetCard}>
          <McpFieldRows
            fields={listing.fields}
            drafts={shown}
            secretsSet={server.secrets_set}
            onChange={(key, value) =>
              setDrafts((prev) => ({ ...prev, [key]: value }))
            }
            onPickFolder={(key) =>
              onPickFolder(shown[key], (path) =>
                setDrafts((prev) => ({ ...prev, [key]: path })),
              )
            }
          />
          <Group
            style={[
              styles.highlightGroup,
              styles.detailSection,
              (!changed || busy) && styles.highlightGroupDisabled,
            ]}
          >
            <ActionButton
              icon={edit2Icon}
              label={t("hubMcp.save")}
              variant="highlight"
              disabled={!changed || busy || server.state === "installing"}
              onPress={save}
            />
          </Group>
        </View>
      )}

      {/* tools maestro gets */}
      {server.tools.length > 0 && (
        <View style={styles.sheetCard}>
          <View style={[styles.settingRowVertical, { marginBottom: 0 }]}>
            <Text style={[styles.settingLabel, { marginBottom: Spacing.md }]}>
              {t("hubMcp.tools")}
            </Text>
            <View style={styles.toolList}>
              {server.tools.map((tool) => (
                <View key={tool} style={styles.toolRow}>
                  <AppIcon
                    source={tool2Icon}
                    style={styles.toolIcon}
                    tintColor={Colors.textSecondary}
                  />
                  <Text style={styles.toolLabel}>{tool}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      )}

      {/* what the sandbox lets through */}
      <View style={styles.sheetCard}>
        <Group style={styles.infoGroup}>
          {accessRows.map((row) => (
            <ActionButton
              key={row.label}
              label={row.label}
              rightElement={
                <Text style={styles.infoValue} numberOfLines={2}>
                  {row.value}
                </Text>
              }
            />
          ))}
        </Group>
      </View>

      {/* actions section */}
      <View style={styles.sheetCard}>
        <Group>
          {!!server.update && (
            <ActionButton
              icon={downloadIcon}
              label={t("hubMcp.updateTo", { version: server.update })}
              disabled={busy}
              onPress={() => act(() => runHubMcp((api) => api.update(id)))}
            />
          )}
          <ActionButton
            icon={reconnectIcon}
            label={t("hubMcp.restart")}
            disabled={busy || !server.enabled || server.state === "installing"}
            onPress={() => act(() => runHubMcp((api) => api.restart(id)))}
          />
          <ActionButton
            icon={visibilityIcon}
            label={t("hubMcp.showLog")}
            disabled={busy}
            onPress={onShowLogs}
          />
        </Group>
      </View>

      {/* remove section */}
      <View style={styles.sheetCard}>
        <Group
          style={[
            styles.highlightGroup,
            busy && styles.highlightGroupDisabled,
          ]}
        >
          <ActionButton
            icon={binIcon}
            label={t("hubMcp.remove")}
            variant="highlight"
            disabled={busy}
            onPress={() => setConfirmRemove(true)}
          />
        </Group>
      </View>

      <NotificationModal
        visible={confirmRemove}
        title={t("hubMcp.removeTitle", { name: listing.title })}
        message={t("hubMcp.removeMessage", { hub: getHubLabel() })}
        onClose={() => setConfirmRemove(false)}
        buttons={[
          {
            text: t("common.cancel"),
            style: "secondary",
            onPress: () => setConfirmRemove(false),
          },
          {
            text: t("hubMcp.remove"),
            style: "danger",
            onPress: () => {
              setConfirmRemove(false);
              act(async () => {
                await runHubMcp((api) => api.remove(id));
                onRemoved();
              });
            },
          },
        ]}
      />
    </>
  );
}

type HubMcpOverviewPageProps = {
  server: McpServerSummary;
  owner: string;
  onToggle: (on: boolean) => void;
  onRestart: () => void;
  onRemove: () => void;
};

//admin overview sheet for any profile's mcp server
export function HubMcpOverviewPage({
  server,
  owner,
  onToggle,
  onRestart,
  onRemove,
}: HubMcpOverviewPageProps) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useColors();
  const t = useT();
  const statusText =
    server.state === "running"
      ? t("hubMcp.state.running", { count: server.tools })
      : t(`hubMcp.state.${server.state}`);
  const rows = [
    { label: t("settings.hub.profile"), value: owner },
    ...(server.cpu != null
      ? [
          {
            label: t("hubMcp.cpu"),
            value: t("hubMcp.cpuValue", { value: Math.round(server.cpu) }),
          },
        ]
      : []),
    ...(server.memory != null
      ? [{ label: t("hubMcp.memory"), value: formatBytes(server.memory) }]
      : []),
  ];
  const restartDisabled = !server.enabled || server.state === "installing";

  return (
    <>
      <McpDetailHeader
        title={server.title}
        repository={server.repository}
        enabled={server.enabled}
        onToggle={onToggle}
        meta={
          <Text
            style={[
              styles.detailMeta,
              server.state === "failed" && { color: Colors.error },
            ]}
          >
            {statusText}
          </Text>
        }
      />

      <View style={styles.sheetCard}>
        <Group style={styles.infoGroup}>
          {rows.map((row) => (
            <ActionButton
              key={row.label}
              label={row.label}
              rightElement={
                <Text style={styles.infoValue} numberOfLines={2}>
                  {row.value}
                </Text>
              }
            />
          ))}
        </Group>
      </View>

      {/* actions section */}
      <View style={styles.sheetCard}>
        <Group style={restartDisabled && styles.highlightGroupDisabled}>
          <ActionButton
            icon={reconnectIcon}
            label={t("sampler.mcpRestart")}
            disabled={restartDisabled}
            onPress={onRestart}
          />
        </Group>
      </View>

      {/* remove section */}
      <View style={styles.sheetCard}>
        <Group style={styles.highlightGroup}>
          <ActionButton
            icon={binIcon}
            label={t("common.remove")}
            variant="highlight"
            onPress={onRemove}
          />
        </Group>
      </View>
    </>
  );
}

type HubMcpLogsSheetProps = {
  serverId: string | null;
  onClose: () => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//overlay sheet showing one server's recent log output
export function HubMcpLogsSheet({
  serverId,
  onClose,
  isLargeScreen = false,
  isDesktop = false,
}: HubMcpLogsSheetProps) {
  const styles = useThemedStyles(makeStyles);
  const Colors = useColors();
  const t = useT();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const visible = serverId !== null;
  const [logs, setLogs] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  //clear previous logs only when opening a new view
  const [openedId, setOpenedId] = useState<string | null>(null);
  if (serverId !== openedId) {
    setOpenedId(serverId);
    if (serverId !== null) {
      setLogs(null);
      setError(null);
    }
  }

  useEffect(() => {
    if (!visible || !serverId) return;
    let dropped = false;
    runHubMcp((api) => api.logs(serverId))
      .then((lines) => {
        if (!dropped) setLogs(lines);
      })
      .catch((e) => {
        if (!dropped) setError(t("hubMcp.failed", { error: message(e) }));
      });
    return () => {
      dropped = true;
    };
  }, [visible, serverId, t]);

  const hasLogs = logs !== null && !error;
  const canCopy = hasLogs && logs.length > 0;
  const text = hasLogs
    ? logs.length > 0
      ? logs.join("\n")
      : t("hubMcp.logEmpty")
    : "";

  return (
    <DrawerSheet
      visible={visible}
      onClose={onClose}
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
      desktopStyle={styles.desktopLogCard}
    >
      <SheetScrollView contentContainerStyle={styles.sheetContent}>
        <View style={styles.sheetCard}>
          <Text
            style={[
              styles.settingLabel,
              hasLogs && { marginBottom: Spacing.md },
            ]}
          >
            {t("hubMcp.log")}
          </Text>
          {(error || logs === null) && (
            <Text
              style={[
                styles.helpText,
                { marginBottom: Spacing.md },
                !!error && { color: Colors.error },
              ]}
            >
              {error ?? t("logs.loading")}
            </Text>
          )}
          {hasLogs && (
            <Group style={styles.groupSpacingTight}>
              <Text style={styles.previewText} selectable>
                {text}
              </Text>
            </Group>
          )}
          <Group style={!canCopy && styles.groupDisabled}>
            <ActionButton
              icon={copyIcon}
              label={t("common.copy")}
              disabled={!canCopy}
              onPress={() => Clipboard.setStringAsync(text)}
            />
          </Group>
        </View>
      </SheetScrollView>
    </DrawerSheet>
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
    toggleGroupRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    toggleGroupContent: {
      flex: 1,
      marginRight: Spacing.lg2,
    },
    highlightGroup: {
      backgroundColor: Colors.primary,
      borderColor: Colors.borderOnPrimary,
    },
    highlightGroupDisabled: {
      opacity: 0.5,
    },
    //static rows on the white card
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
    toolList: {
      paddingHorizontal: Spacing.md,
    },
    toolRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.md,
      paddingVertical: Spacing.xs,
    },
    toolIcon: {
      width: 14,
      height: 14,
    },
    toolLabel: {
      flex: 1,
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.textSecondary,
      lineHeight: 20,
    },
    detailInfo: {
      flex: 1,
    },
    detailHeaderTop: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: Spacing.md,
      marginBottom: Spacing.xs,
    },
    detailName: {
      flex: 1,
      fontFamily: Fonts.mono,
      fontSize: FontSizes.lg,
      color: Colors.textPrimary,
    },
    detailMeta: {
      fontFamily: Fonts.body,
      fontSize: FontSizes.caption,
      color: Colors.textSecondary,
      lineHeight: 20,
    },
    detailSection: {
      marginTop: Spacing.xxl,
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
    desktopLogCard: {
      width: DESKTOP_LOG_CARD_WIDTH,
    },
    sheetHandleContainer: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      alignItems: "center",
      paddingVertical: Spacing.md,
    },
    sheetContent: {
      paddingHorizontal: Spacing.lg2,
      gap: Spacing.xxl2,
    },
    groupSpacingTight: {
      marginBottom: Spacing.lg2,
    },
    groupDisabled: {
      opacity: 0.5,
    },
    previewText: {
      fontFamily: Fonts.mono,
      fontSize: FontSizes.code,
      lineHeight: 18,
      color: Colors.textSecondary,
      padding: Spacing.lg2,
    },
  });
