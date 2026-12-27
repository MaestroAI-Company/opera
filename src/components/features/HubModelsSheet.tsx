import { useCallback, useEffect, useMemo, useState } from "react";
import {
  fileStem,
  hubModelAvatar,
  repoLabel,
  runHubModels,
  useHubModels,
} from "../../hooks/useHubModels";
import { useT } from "../../i18n";
import {
  type CatalogBrowse,
  EMPTY_BROWSE,
  familyPublisher,
  fetchCatalogBrowse,
  fetchCatalogEntry,
  formatBytes,
  getCachedHubBrowse,
  getCatalogEntry,
  inferCatalogCapabilities,
  inferModelFamily,
  plausibleOnDevice,
} from "../../services/ai/providers/huggingFaceCatalog";
import { getHubLabel } from "../../services/ai/providers/sources";
import type { ModelDownload } from "../../services/hub/SamplerHubService";
import ModelCatalogSheet, {
  type CatalogCardModel,
  type CatalogConfirmConfig,
  type CatalogDetailResult,
  type CatalogSearchModel,
  type PendingCatalogDownload,
  recommendedCatalogFile,
} from "./ModelCatalogSheet";

type HubModelsSheetProps = {
  visible: boolean;
  onClose: () => void;
  isLargeScreen?: boolean;
  isDesktop?: boolean;
};

//sampler hub adapter for the shared model catalog sheet
export default function HubModelsSheet({
  visible,
  onClose,
  isLargeScreen = false,
  isDesktop = false,
}: HubModelsSheetProps) {
  const t = useT();
  const { api, status } = useHubModels(visible);
  const hubMemory = status?.totalMemory ?? null;

  const [fetched, setFetched] = useState<{
    memory: number | null;
    browse: CatalogBrowse;
  } | null>(null);
  const [browserFailed, setBrowserFailed] = useState(false);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setBrowserFailed(false);
  }

  const cached = visible ? getCachedHubBrowse(hubMemory) : null;
  const browse =
    (fetched?.memory === hubMemory ? fetched.browse : null) ??
    cached ??
    EMPTY_BROWSE;
  const browserLoading =
    visible && browse.families.length === 0 && !browserFailed;

  //cache paints then refreshes behind
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    fetchCatalogBrowse(hubMemory)
      .then((next) => {
        if (cancelled) return;
        setFetched({ memory: hubMemory, browse: next });
        setBrowserFailed(false);
      })
      .catch((e) => {
        if (cancelled) return;
        console.warn("Could not list the hugging face models:", e);
        setBrowserFailed(!getCachedHubBrowse(hubMemory));
      });
    return () => {
      cancelled = true;
    };
  }, [visible, hubMemory]);

  const installed = useMemo(
    () => new Set(status?.installed.map((m) => m.file)),
    [status?.installed],
  );
  const installedRepos = useMemo(
    () =>
      new Set(
        status?.installed
          .map((m) => m.repo)
          .filter((r): r is string => Boolean(r)),
      ),
    [status?.installed],
  );
  const downloading = useMemo(
    () => new Set(status?.downloads.filter((d) => !d.error).map((d) => d.file)),
    [status?.downloads],
  );
  const downloadingByRepo = useMemo(() => {
    const map = new Map<string, ModelDownload>();
    for (const d of status?.downloads ?? []) {
      if (!d.error && !map.has(d.repo)) map.set(d.repo, d);
    }
    return map;
  }, [status?.downloads]);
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
      if (installedRepos.has(model.repo)) return t("settings.llama.installed");
      const running = downloadingByRepo.get(model.repo);
      if (running) {
        return t("settings.llama.downloadingPercent", {
          percent: running.total
            ? Math.floor((running.received / running.total) * 100)
            : 0,
        });
      }
      return model.publisher ?? "";
    },
    [downloadingByRepo, installedRepos, t],
  );

  const modelFitsDevice = useCallback(
    (repo: string) => plausibleOnDevice(repo, hubMemory),
    [hubMemory],
  );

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
          meta: installedRepos.has(repo.repo)
            ? t("settings.llama.installed")
            : `${repo.repo.split("/")[0]} · ${t("hubModels.downloads", {
                count: repo.downloads.toLocaleString(),
              })}`,
        };
      });
    },
    [api, installedRepos, t],
  );

  const handleLoadDetail = useCallback(
    async (
      repo: string,
      preferredFile?: string,
    ): Promise<CatalogDetailResult> => {
      if (!api) return { files: [] };
      const [files, entry] = await Promise.all([
        api.files(repo),
        fetchCatalogEntry(repo).catch(() => null),
      ]);
      const known = entry ?? getCatalogEntry(repo);
      return {
        files,
        file: preferredFile,
        recommendedFile: recommendedCatalogFile(files)?.file,
        publisher:
          familyPublisher(known?.family ?? inferModelFamily(repo)) || undefined,
        downloads: known?.downloads,
        capabilities:
          known?.capabilities ?? inferCatalogCapabilities(repo, false),
      };
    },
    [api],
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

  const handleDownload = useCallback(
    async (pending: PendingCatalogDownload) => {
      await runHubModels((models) =>
        models.download(pending.repo, pending.file),
      );
    },
    [],
  );

  const installedFiles = useCallback(() => installed, [installed]);
  const downloadingFiles = useCallback(() => downloading, [downloading]);

  return (
    <ModelCatalogSheet
      visible={visible}
      onClose={onClose}
      isLargeScreen={isLargeScreen}
      isDesktop={isDesktop}
      browseTitle="Hugging Face"
      searchPlaceholder={t("settings.llama.addModelPlaceholder")}
      noResultsText={t("hubModels.noResults")}
      noFilesText={t("hubModels.noFiles")}
      browse={browse}
      modelFitsDevice={modelFitsDevice}
      familiesLoading={browserLoading}
      familiesFailed={browserFailed}
      showSkeleton
      searchReady={!!api}
      search={handleSearch}
      loadDetail={handleLoadDetail}
      installedFiles={installedFiles}
      downloadingFiles={downloadingFiles}
      fileMeta={fileMeta}
      cardMeta={cardMeta}
      getConfirmModal={getConfirmModal}
      onDownload={handleDownload}
    />
  );
}
