import { useEffect, useState } from "react";
import { DeviceEventEmitter, View } from "react-native";
import { useColors } from "../../hooks/useTheme";
import { AIModule } from "../../services/ai/AIModule";
import { hydrateLlamaCatalog } from "../../services/ai/providers/huggingFaceCatalog";
import { hydrateLegacyLiteRTModels } from "../../services/ai/providers/LlamaProvider";
import { getOllamaTuning } from "../../services/ai/providers/sources";
import { CloudSync } from "../../services/CloudSyncService";
import { DB } from "../../services/db/DatabaseService";
import { AppEvents } from "../../services/events";
import { HubSync } from "../../services/hub/HubSync";
import { McpService } from "../../services/mcp/McpService";
import { PluginRegistry } from "../../services/plugins/PluginRegistry";
import { Settings } from "../../services/settings/SettingsService";
import {
  closeSettingsWindow,
  notifyDataChanged,
  onSettingsNavigate,
} from "../../services/settingsWindow";
import SettingsDrawer, { SettingsTarget } from "./SettingsDrawer";

//the main screen starts these, the settings window needs them to read and edit
async function startServices() {
  await DB.init();
  await Settings.init();
  const s = await Settings.load();
  await PluginRegistry.init();
  await McpService.init();
  //background sync stays with the main window
  await CloudSync.init({ passive: true });
  await HubSync.readCached();
  await Promise.all([hydrateLlamaCatalog(), hydrateLegacyLiteRTModels()]);
  const tuning = getOllamaTuning(s.ollamaUrl);
  AIModule.configure(s.ollamaUrl, tuning.contextLength, tuning.keepAlive);
  AIModule.setMode(s.aiService);
  McpService.connectAll().catch((e) => console.warn("Could not connect MCP servers:", e));
}

function readTarget() {
  const query = new URLSearchParams(window.location.search);
  return {
    page: (query.get("page") as SettingsTarget | null) ?? undefined,
    pair: query.get("pair"),
  };
}

export default function SettingsWindow() {
  const Colors = useColors();
  const [ready, setReady] = useState(false);
  const [target, setTarget] = useState(readTarget);

  useEffect(() => {
    startServices()
      .catch((e) => console.warn("Settings window services failed:", e))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    let stop: (() => void) | undefined;
    onSettingsNavigate((page, pair) => {
      const next = (page as SettingsTarget | null) ?? undefined;
      setTarget({ page: next, pair });
      if (next) DeviceEventEmitter.emit(AppEvents.openSettings, next);
      //created before onboarding wrote settings
      Promise.all([Settings.load(), HubSync.readCached()])
        .then(() => DeviceEventEmitter.emit(AppEvents.settingsSynced))
        .catch((e) => console.warn("Settings window refresh failed:", e));
    }).then((unlisten) => {
      stop = unlisten;
    });
    return () => stop?.();
  }, []);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(AppEvents.settingsSynced, () => {
      const s = Settings.getCached();
      const tuning = getOllamaTuning(s.ollamaUrl);
      AIModule.configure(s.ollamaUrl, tuning.contextLength, tuning.keepAlive);
      AIModule.setMode(s.aiService);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    //hub sync runs in the main window
    const onStorage = (e: StorageEvent) => {
      if (!e.key?.startsWith("opera_local_hub")) return;
      HubSync.readCached()
        .then(() => DeviceEventEmitter.emit(AppEvents.settingsSynced))
        .catch((err) => console.warn("Settings window hub refresh failed:", err));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: Colors.groupedBackground }}>
      {ready && (
        <SettingsDrawer
          windowed
          isDesktop
          isLargeScreen
          visible
          initialSubPage={target.page}
          hubPairLink={target.pair}
          onHubPairLinkHandled={() => setTarget((t) => ({ ...t, pair: null }))}
          onClose={closeSettingsWindow}
          onDataChanged={notifyDataChanged}
        />
      )}
    </View>
  );
}
