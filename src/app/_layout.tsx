import { Buffer } from "buffer";
import * as Device from "expo-device";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as ScreenOrientation from "expo-screen-orientation";
import { ShareIntentProvider } from "expo-share-intent";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-get-random-values";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { Radius, Spacing } from "../../constants/theme";
import SiteHead from "../components/SiteHead";
import CodeDownloadHost from "../components/features/CodeDownloadHost";
import DesktopOverlay from "../components/features/DesktopOverlay";
import DesktopStage from "../components/features/DesktopStage";
import InAppNotificationHost from "../components/features/InAppNotificationHost";
import OverlayNoticeHost from "../components/features/OverlayNoticeHost";
import CrashScreen from "../components/features/CrashScreen";
import SettingsWindow from "../components/features/SettingsWindow";
import TauriTitleBar from "../components/features/TauriTitleBar";
import VoicePackHost from "../components/features/VoicePackHost";
import { IconLabelProvider } from "../components/ui/IconLabel";
import { LiftOverlayHost } from "../components/ui/holdLift";
import { initTheme, useColors, useIsDark } from "../hooks/useTheme";
import { initI18n } from "../i18n";
import { initAppIcon } from "../services/appIcon";
import { installCrashHandler } from "../services/logging/CrashReporter";
import { installLogger } from "../services/logging/Logger";
import { setupQuickActions } from "../services/quickActions/QuickActionsService";
import { loadRuntimeConfig } from "../services/runtimeConfig";
import { applyWebBetaRedirect } from "../services/updates/webBeta";
import { initWidgets } from "../services/widgets/WidgetService";
import "../services/widgets/registerWidgets";

import * as WebBrowser from "expo-web-browser";

//crypto libs expect buffer global
if (!(globalThis as any).Buffer) {
  (globalThis as any).Buffer = Buffer;
}

WebBrowser.maybeCompleteAuthSession();
SplashScreen.preventAutoHideAsync();

//expo static analysis runs without window
if (typeof window !== "undefined") {
  applyWebBetaRedirect();

  //resolve palette before first paint
  initTheme();

  //resolve locale before first paint
  initI18n();

  //launcher icon follows the maestro color
  initAppIcon();

  //widgets follow butterfly and accent
  initWidgets();

  //crash reported on next launch
  installCrashHandler();

  //self-hosted web config loads in background
  loadRuntimeConfig();
}

//bug reports carry console output
installLogger();

const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

function WebFontLoader({ onLoaded }: { onLoaded: () => void }) {
  const [loaded, error] = useFonts({
    Petrona: require("../../assets/fonts/Petrona-Medium.ttf"),
    Figtree: require("../../assets/fonts/Figtree-Regular.ttf"),
    FragmentMono: require("../../assets/fonts/FragmentMono-Regular.ttf"),
  });
  useEffect(() => {
    if (loaded || error) onLoaded();
  }, [loaded, error, onLoaded]);
  return null;
}
const userAgent =
  typeof navigator !== "undefined" ? (navigator.userAgent ?? "") : "";
const isLinux =
  isTauri && userAgent.includes("Linux") && !userAgent.includes("Android");
const searchParams =
  isTauri && typeof window.location?.search === "string"
    ? new URLSearchParams(window.location.search)
    : null;
//the settings os window loads the app with this flag
const isSettingsWindow = searchParams?.get("window") === "settings";
//overlay window loads with this flag
const isOverlayWindow = searchParams?.get("window") === "overlay";
//fullscreen layer under the overlay bar
const isStageWindow = searchParams?.get("window") === "stage";

const screenLayout = ({ children }: { children: ReactNode }) => (
  <>
    <SiteHead />
    {children}
  </>
);

//render errors become a crash report
export { CrashScreen as ErrorBoundary };

export default function RootLayout() {
  const isDark = useIsDark();
  const colors = useColors();
  //android links fonts natively via app.json
  const [fontsLoaded, setFontsLoaded] = useState(Platform.OS === "android");

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  useEffect(() => {
    //rounds the window before TauriTitleBar mounts
    if (!isLinux) return;
    const style = document.createElement("style");
    style.textContent = `#root{border-radius:${Radius.window}px;overflow:hidden}`;
    document.head.appendChild(style);
    return () => style.remove();
  }, []);

  useEffect(() => {
    //themed thin scrollbar over os default
    if (Platform.OS !== "web") return;
    const style = document.createElement("style");
    style.textContent = `
html,body{overscroll-behavior:none}
#root{overflow:hidden;-webkit-user-select:none;user-select:none}
input,textarea{-webkit-user-select:text;user-select:text}
[data-chatbar-input]::-webkit-scrollbar,[data-drawer-sheet] ::-webkit-scrollbar{display:none}
::-webkit-scrollbar{width:${Spacing.md}px;height:${Spacing.md}px;background:transparent}
::-webkit-scrollbar-button{display:none}
::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent}
::-webkit-scrollbar-thumb{background-color:${colors.surfacePressed};border:${Spacing.xs2}px solid transparent;border-radius:${Radius.pill}px;background-clip:padding-box}
::-webkit-scrollbar-thumb:hover,::-webkit-scrollbar-thumb:active{background-color:${colors.textMuted}}
@supports not selector(::-webkit-scrollbar){*{scrollbar-width:thin;scrollbar-color:${colors.surfacePressed} transparent}}`;
    document.head.appendChild(style);
    return () => style.remove();
  }, [colors]);

  useEffect(() => {
    async function lockMobileOrientation() {
      //lock orientation on phone only
      if (Platform.OS !== "web") {
        const deviceType = await Device.getDeviceTypeAsync();
        if (deviceType === Device.DeviceType.PHONE) {
          await ScreenOrientation.lockAsync(
            ScreenOrientation.OrientationLock.PORTRAIT_UP,
          );
        }
      }
    }
    lockMobileOrientation();
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") {
      const handleContextMenu = (e: Event) => e.preventDefault();
      document.addEventListener("contextmenu", handleContextMenu);
      return () =>
        document.removeEventListener("contextmenu", handleContextMenu);
    }
  }, []);

  useEffect(() => {
    setupQuickActions();
  }, []);

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <WebFontLoader onLoaded={() => setFontsLoaded(true)} />
      </View>
    );
  }

  if (isStageWindow) return <DesktopStage />;

  if (isOverlayWindow) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <LiftOverlayHost>
          <IconLabelProvider>
            <DesktopOverlay />
          </IconLabelProvider>
        </LiftOverlayHost>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <ShareIntentProvider
          options={{
            disabled: Platform.OS === "web",
            resetOnBackground: false,
          }}
        >
          <LiftOverlayHost>
            <IconLabelProvider>
              <TauriTitleBar />
              {isSettingsWindow ? (
                <SettingsWindow />
              ) : (
                <>
                  <Stack
                    screenOptions={{ headerShown: false }}
                    screenLayout={screenLayout}
                  />
                  <VoicePackHost />
                  <CodeDownloadHost />
                  {isTauri && <OverlayNoticeHost />}
                </>
              )}
              <InAppNotificationHost />
              <StatusBar style={isDark ? "light" : "dark"} />
            </IconLabelProvider>
          </LiftOverlayHost>
        </ShareIntentProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
