import { useCallback, useMemo } from "react";
import { MODEL_CAPABILITY_KEYS } from "../../../constants/modelCapabilities";
import {
  fileStem,
  hubModelAvatar,
  hubModelPublisher,
  refreshHubCatalog,
  repoLabel,
  runHubModels,
  useHubModels,
} from "../../hooks/useHubModels";
import { useT } from "../../i18n";
import {
  fetchCatalogEntry,
  formatBytes,
  inferCatalogCapabilities,
} from "../../services/ai/providers/huggingFaceCatalog";
import { getHubLabel } from "../../services/ai/providers/sources";
import { CatalogModel } from "../../services/hub/SamplerHubService";
import ModelCatalogSheet, {
  type CatalogCapability,
  type CatalogCardModel,
  type CatalogConfirmConfig,
  type CatalogDetailResult,
  type CatalogFamily,
  type CatalogSearchModel,
  type PendingCatalogDownload,
  recommendedCatalogFile,
} from "./ModelCatalogSheet";

import brainIcon from "../../../assets/icons/brain2.svg";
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

const OTHER_FAMILY = "other";

type HubModelsSheetProps = {
  visible: boolean;
  onClose: () => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

function toCardModel(model: CatalogModel): CatalogCardModel {
  return {
    id: model.file,
    repo: model.repo,
    name: model.name,
    avatarUri: hubModelAvatar(model.name, model.repo),
    publisher: hubModelPublisher(model.name)?.publisher,
    file: model.file,
    size: model.size,
  };
}

//sampler hub adapter for the shared model catalog sheet
export default function HubModelsSheet({
  visible,
  onClose,
  isLargeScreen = false,
  isDesktop = false,
}: HubModelsSheetProps) {
  const t = useT();
  const { api, status, catalog } = useHubModels(visible);

  const installed = useMemo(
    () => new Set(status?.installed.map((m) => m.file)),
    [status?.installed],
  );
  const downloading = useMemo(
    () => new Set(status?.downloads.filter((d) => !d.error).map((d) => d.file)),
    [status?.downloads],
  );
  const downloadOf = useCallback(
    (file: string) =>
      status?.downloads.find((d) => d.file === file && !d.error),
    [status?.downloads],
  );

  const fileMeta = useCallback(
    (_repo: string, file: string, size: number) => {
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
    },
    [downloadOf, installed, t],
  );

  const cardMeta = useCallback(
    (model: CatalogCardModel) => {
      if (model.file && (installed.has(model.file) || downloadOf(model.file))) {
        return fileMeta(model.repo, model.file, model.size ?? 0);
      }
      return model.publisher ?? model.repo.split("/")[0];
    },
    [downloadOf, fileMeta, installed],
  );

  const families = useMemo<CatalogFamily[]>(() => {
    const grouped: { id: string; models: CatalogCardModel[] }[] = [];
    for (const model of catalog) {
      const id = hubModelPublisher(model.name)?.family ?? OTHER_FAMILY;
      const card = toCardModel(model);
      const family = grouped.find((f) => f.id === id);
      if (family) family.models.push(card);
      else grouped.push({ id, models: [card] });
    }
    return grouped.map((family) => ({
      id: family.id,
      title:
        family.id === OTHER_FAMILY
          ? t("settings.llama.familyOther")
          : family.id,
      models: family.models,
    }));
  }, [catalog, t]);

  const handleOpen = useCallback(() => {
    if (api) refreshHubCatalog().catch(() => {});
  }, [api]);

  const handleSearch = useCallback(
    async (query: string): Promise<CatalogSearchModel[]> => {
      if (!api) return [];
      const repos = await api.search(query);
      return repos.map((repo) => {
        const name = repoLabel(repo.repo);
        return {
          repo: repo.repo,
          name,
          avatarUri: hubModelAvatar(name, repo.repo),
          meta: `${repo.repo.split("/")[0]} · ${t("hubModels.downloads", {
            count: repo.downloads.toLocaleString(),
          })}`,
        };
      });
    },
    [api, t],
  );

  const handleLoadDetail = useCallback(
    async (repo: string, preferredFile?: string): Promise<CatalogDetailResult> => {
      if (!api) return { files: [] };
      const [files, entry] = await Promise.all([
        api.files(repo),
        fetchCatalogEntry(repo).catch(() => null),
      ]);
      const rawCaps =
        entry?.capabilities ?? inferCatalogCapabilities(repo, false);
      const capabilities: CatalogCapability[] = rawCaps
        .filter((c): c is HubCapabilityId =>
          CAPABILITY_IDS.includes(c as HubCapabilityId),
        )
        .map((c) => ({
          id: c,
          label: t(MODEL_CAPABILITY_KEYS[c]),
          icon: CAPABILITY_ICONS[c],
        }));
      const others = catalog.filter((m) => m.repo !== repo).map(toCardModel);
      return {
        files,
        file: preferredFile,
        recommendedFile: recommendedCatalogFile(files)?.file,
        capabilities,
        relatedSections:
          others.length > 0
            ? [{ title: t("settings.llama.otherModels"), models: others }]
            : undefined,
      };
    },
    [api, catalog, t],
  );

  const getConfirmModal = useCallback(
    (pending: PendingCatalogDownload): CatalogConfirmConfig => {
      //disk blocks, memory only warns
      const noRoom =
        status?.diskRoom != null && pending.size > status.diskRoom;
      const tooBig =
        !!status?.totalMemory && pending.size > status.totalMemory / 2;
      const message = noRoom
        ? t("hubModels.noSpace", {
            hub: getHubLabel(),
            size: formatBytes(pending.size),
            free: formatBytes(status?.diskRoom ?? 0),
          })
        : t("hubModels.downloadMessage", {
            hub: getHubLabel(),
            size: formatBytes(pending.size),
          }) +
          (tooBig
            ? ` ${t("hubModels.memoryWarning", { hub: getHubLabel() })}`
            : "") +
          //first model brings llama.cpp
          (status && !status.build && !status.bundled
            ? ` ${t("hubModels.downloadFirst")}`
            : "");
      return {
        title: t("hubModels.downloadTitle", { name: fileStem(pending.file) }),
        message,
        confirmLabel: t("hubModels.download"),
        confirmDisabled: noRoom,
      };
    },
    [status, t],
  );

  const handleDownload = useCallback(async (pending: PendingCatalogDownload) => {
    await runHubModels((models) => models.download(pending.repo, pending.file));
  }, []);

  const installedFiles = useCallback(() => installed, [installed]);
  const downloadingFiles = useCallback(() => downloading, [downloading]);

  return (
    <ModelCatalogSheet
      visible={visible}
      onClose={onClose}
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      browseTitle="Hugging Face"
      searchPlaceholder={t("hubModels.searchPlaceholder")}
      noResultsText={t("hubModels.noResults")}
      noFilesText={t("hubModels.noFiles")}
      families={families}
      familiesLoading={catalog.length === 0}
      familiesFailed={false}
      searchReady={!!api}
      search={handleSearch}
      loadDetail={handleLoadDetail}
      installedFiles={installedFiles}
      downloadingFiles={downloadingFiles}
      fileMeta={fileMeta}
      cardMeta={cardMeta}
      getConfirmModal={getConfirmModal}
      onDownload={handleDownload}
      onOpen={handleOpen}
    />
  );
}
