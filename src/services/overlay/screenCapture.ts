import { NativeModules, PixelRatio, Platform } from 'react-native';

export type CaptureSize = { width: number; height: number };
//normalized capture rectangle
export type CaptureRegion = { x: number; y: number; w: number; h: number };
export type AppContext = { appPackage: string | null; screenText: string | null };
export type AppIcon = { icon: string; label: string };
export type ScreenCode = CaptureRegion & { value: string };
export type ScreenCorners = { topLeft: number; topRight: number; bottomRight: number; bottomLeft: number };
//letterboxed rgb bytes or tensor file
export type DetectionInput = {
  uri?: string;
  data?: string;
  offsetX: number;
  offsetY: number;
  contentWidth: number;
  contentHeight: number;
};

type NativeCapture = {
  getScreenshotInfo(): Promise<CaptureSize>;
  isScreenAccessAllowed?(): Promise<boolean>;
  cropRegion(x: number, y: number, w: number, h: number): Promise<string>;
  getDetectionInput?(size: number): Promise<DetectionInput>;
  showTextLayer?(): Promise<void>;
  scanCodes?(): Promise<ScreenCode[]>;
  getAppContext?(): Promise<AppContext>;
  getAppIcon?(pkg: string): Promise<AppIcon>;
  getScreenCorners?(): ScreenCorners | null;
  closeOverlay(): void;
  setOnboarded?(done: boolean): void;
  openApp?(): void;
  clearTextLayer?(): void;
  isDeviceLocked?(): Promise<boolean>;
  requestUnlock?(): Promise<boolean>;
};

const Native: NativeCapture | undefined =
  Platform.OS === 'android' ? NativeModules.ScreenCaptureModule : undefined;

const POLL_INTERVAL_MS = 250;
export const CAPTURE_TIMEOUT_MS = 8000;

//capture lands after overlay opens
function isPending(e: any): boolean {
  return e?.code === 'NO_SCREENSHOT' || /no screenshot available/i.test(e?.message ?? '');
}

async function attempt<T>(what: string, run: (native: NativeCapture) => Promise<T>): Promise<T | null> {
  if (!Native) return null;
  try {
    return await run(Native);
  } catch (e) {
    //missing capture is expected
    if (!isPending(e)) console.warn(`[ScreenCapture] ${what} failed:`, e);
    return null;
  }
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export const ScreenCapture = {
  supported: (): boolean => Native != null,

  getSize: (): Promise<CaptureSize | null> => attempt('getSize', n => n.getScreenshotInfo()),

  //android settings may forbid the screenshot
  async screenAccessAllowed(): Promise<boolean> {
    if (typeof Native?.isScreenAccessAllowed !== 'function') return false;
    return (await attempt('screenAccessAllowed', n => n.isScreenAccessAllowed!())) === true;
  },

  //poll until capture lands
  async waitForSize(isCancelled: () => boolean, timeoutMs = CAPTURE_TIMEOUT_MS): Promise<CaptureSize | null> {
    const deadline = Date.now() + timeoutMs;
    while (!isCancelled()) {
      const size = await ScreenCapture.getSize();
      if (size) return size;
      if (Date.now() >= deadline) return null;
      await sleep(POLL_INTERVAL_MS);
    }
    return null;
  },

  //region as jpeg data uri
  crop: (region: CaptureRegion): Promise<string | null> =>
    attempt('crop', n => n.cropRegion(region.x, region.y, region.w, region.h)),

  //native square model input
  async getDetectionInput(size: number): Promise<DetectionInput | null> {
    if (typeof Native?.getDetectionInput !== 'function') return null;
    return attempt('getDetectionInput', n => n.getDetectionInput!(size));
  },

  //native selectable blocks over the capture
  async showTextLayer(): Promise<void> {
    if (typeof Native?.showTextLayer !== 'function') return;
    await attempt('showTextLayer', n => n.showTextLayer!());
  },

  async scanCodes(): Promise<ScreenCode[] | null> {
    if (typeof Native?.scanCodes !== 'function') return null;
    return attempt('scanCodes', n => n.scanCodes!());
  },

  //foreground package and accessibility text
  async getAppContext(): Promise<AppContext | null> {
    if (typeof Native?.getAppContext !== 'function') return null;
    //lock screen text stays private
    if (await ScreenCapture.isLocked()) return null;
    return attempt('getAppContext', n => n.getAppContext!());
  },

  async getAppIcon(pkg: string): Promise<AppIcon | null> {
    if (typeof Native?.getAppIcon !== 'function') return null;
    try {
      return await Native.getAppIcon(pkg);
    } catch {
      //package likely gone
      return null;
    }
  },

  //display corner radii in dp
  screenCorners(): ScreenCorners | null {
    try {
      const px = Native?.getScreenCorners?.();
      if (!px) return null;
      const ratio = PixelRatio.get();
      return {
        topLeft: px.topLeft / ratio,
        topRight: px.topRight / ratio,
        bottomRight: px.bottomRight / ratio,
        bottomLeft: px.bottomLeft / ratio,
      };
    } catch {
      return null;
    }
  },

  clearText(): void {
    try {
      Native?.clearTextLayer?.();
    } catch (e) {
      console.warn('[ScreenCapture] clearText failed:', e);
    }
  },

  //close overlay keep app alive
  close(): void {
    try {
      Native?.closeOverlay();
    } catch (e) {
      console.warn('[ScreenCapture] close failed:', e);
    }
  },

  //open main app and close overlay
  openApp(): void {
    Native?.openApp?.();
  },

  //native gate before the overlay
  setOnboarded(done: boolean): void {
    Native?.setOnboarded?.(done);
  },

  async isLocked(): Promise<boolean> {
    return (await attempt('isLocked', native => native.isDeviceLocked?.() ?? Promise.resolve(false))) ?? false;
  },

  //false when the user cancels the pin
  async requestUnlock(): Promise<boolean> {
    if (typeof Native?.requestUnlock !== 'function') return true;
    return (await attempt('requestUnlock', native => native.requestUnlock!())) ?? false;
  },
};
