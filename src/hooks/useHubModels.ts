import { useCallback, useSyncExternalStore } from "react";
import { DeviceEventEmitter } from "react-native";
import arrowIcon from "../../assets/icons/arrow2.svg";
import downloadedIcon from "../../assets/icons/downloaded.svg";
import { useHomeEditing } from "../components/features/homeEditing";
import { t } from "../i18n";
import { modelAvatarUrl } from "../services/ai/providers/huggingFaceCatalog";
import { getSamplerLabel } from "../services/ai/providers/sources";
import { AppEvents } from "../services/events";
import { CatalogModel, HubModels, LlamaStatus, SamplerHub } from "../services/hub/SamplerHubService";
import { showInAppNotification } from "../services/notifications/InAppNotifications";

//fast while something moves, idle otherwise
const BUSY_POLL_MS = 1500;
const IDLE_POLL_MS = 10000;

//gguf repos are mirrors, the avatar comes from the upstream org
const PUBLISHERS = [
  { match: /gemma/i, family: "Gemma", org: "google", publisher: "Google" },
  { match: /qwen/i, family: "Qwen", org: "Qwen", publisher: "Qwen" },
  { match: /deepseek/i, family: "DeepSeek", org: "deepseek-ai", publisher: "DeepSeek" },
  { match: /llama/i, family: "Llama", org: "meta-llama", publisher: "Meta" },
  { match: /ministral|mistral/i, family: "Mistral", org: "mistralai", publisher: "Mistral AI" },
  { match: /phi-?\d/i, family: "Phi", org: "microsoft", publisher: "Microsoft" },
  { match: /smol/i, family: "SmolLM", org: "HuggingFaceTB", publisher: "Hugging Face" },
  { match: /granite/i, family: "Granite", org: "ibm-granite", publisher: "IBM" },
  { match: /lfm\d/i, family: "LFM", org: "LiquidAI", publisher: "Liquid AI" },
];

export type HubModelsSnapshot = {
  api: HubModels | null;
  status: LlamaStatus | null;
  catalog: CatalogModel[];
  error: unknown;
};

const EMPTY: HubModelsSnapshot = { api: null, status: null, catalog: [], error: null };
let snapshot = EMPTY;
let loading = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
//in-flight downloads watched for completion
const trackedDownloads = new Set<string>();
let bgFailures = 0;

function busy(status: LlamaStatus | null): boolean {
  return !!status && (status.state === "installing" || status.downloads.some((d) => !d.error));
}

async function notifyDownloaded(files: string[], catalog: CatalogModel[]) {
  //only admins manage hub models
  const profile = await SamplerHub.getProfile().catch(() => null);
  if (profile?.role !== "admin") return;
  for (const file of files) {
    showInAppNotification({
      icon: downloadedIcon,
      title: t("notifications.modelDownloaded", {
        name: hubModelName(file, catalog),
      }),
      description: getSamplerLabel(),
      actionIcon: arrowIcon,
      onPress: () => DeviceEventEmitter.emit(AppEvents.openSampler, "models"),
    });
  }
}

function syncTrackedDownloads(status: LlamaStatus | null, catalog: CatalogModel[]) {
  if (!status) return;
  const active = new Set(status.downloads.filter((d) => !d.error).map((d) => d.file));
  const installed = new Set(status.installed.map((m) => m.file));
  const finished: string[] = [];
  for (const file of trackedDownloads) {
    if (!active.has(file)) {
      trackedDownloads.delete(file);
      if (installed.has(file)) finished.push(file);
    }
  }
  for (const file of active) {
    trackedDownloads.add(file);
  }
  if (finished.length > 0) {
    void notifyDownloaded(finished, catalog);
  }
}

function publish(patch: Partial<HubModelsSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  if (patch.status !== undefined) {
    syncTrackedDownloads(snapshot.status, snapshot.catalog);
  }
  listeners.forEach((listener) => listener());
  schedule();
}

function schedule() {
  clearTimeout(timer);
  if (!snapshot.api) return;
  //keep polling active downloads off-screen
  if (listeners.size === 0 && trackedDownloads.size === 0) return;
  timer = setTimeout(poll, busy(snapshot.status) ? BUSY_POLL_MS : IDLE_POLL_MS);
}

async function poll() {
  try {
    const status = await snapshot.api!.status();
    bgFailures = 0;
    publish({ status });
  } catch {
    if (listeners.size === 0 && ++bgFailures >= 5) {
      trackedDownloads.clear();
      bgFailures = 0;
      return;
    }
    schedule();
  }
}

async function load() {
  if (loading) return;
  loading = true;
  try {
    const api = await SamplerHub.models();
    const [status, catalog] = await Promise.all([api.status(), api.catalog()]);
    bgFailures = 0;
    publish({ api, status, catalog, error: null });
  } catch (error) {
    publish({ error });
  } finally {
    loading = false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  //wait for exit transition before reloading
  if (listeners.size === 1) {
    clearTimeout(timer);
    if (snapshot.api) timer = setTimeout(load, 300);
    else load();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && trackedDownloads.size === 0) clearTimeout(timer);
  };
}

const getSnapshot = () => snapshot;
const noop = () => () => {};

//one poller shared by the page, the sheet and the model page
export function useHubModels(active = true): HubModelsSnapshot {
  //the home sections are frozen while editing, no need to poll for them
  const paused = useHomeEditing();
  const subscribeActive = useCallback(
    (listener: () => void) => (active && !paused ? subscribe(listener) : noop()),
    [active, paused],
  );
  return useSyncExternalStore(subscribeActive, getSnapshot);
}

//hub refreshes when stale
export async function refreshHubCatalog() {
  if (!snapshot.api) return;
  publish({ catalog: await snapshot.api.catalog(true) });
}

//applies an action and shares the new status
export async function runHubModels(action: (api: HubModels) => Promise<LlamaStatus>) {
  if (!snapshot.api) throw new Error("No Sampler paired");
  publish({ status: await action(snapshot.api) });
}

export function isHubModelsBusy(status: LlamaStatus | null): boolean {
  return busy(status);
}

export const fileStem = (file: string) => file.replace(/\.gguf$/i, "");

export const repoLabel = (repo: string) => repo.split("/").pop()!.replace(/[-_.]gguf$/i, "");

export function hubModelName(file: string, catalog: CatalogModel[]): string {
  return catalog.find((m) => m.file === file)?.name ?? fileStem(file);
}

export function hubModelPublisher(name: string) {
  return PUBLISHERS.find((p) => p.match.test(name)) ?? null;
}

//upstream org first, repo owner otherwise
export function hubModelAvatar(name: string, repo?: string): string {
  const org = hubModelPublisher(name)?.org ?? repo?.split("/")[0] ?? "ggml-org";
  return modelAvatarUrl(null, `${org}/${name}`);
}
