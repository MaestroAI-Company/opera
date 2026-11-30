import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { getBuildVersion } from '../updates/UpdateService';
import { getRelevantLogs } from './Logger';

const FILE_NAME = 'pending-crash.json';
const WEB_KEY = 'pending_crash';

//buffer dies with the crash
const CRASH_LOG_LINES = 40;

//old crashes no longer worth reporting
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface Crash {
  message: string;
  stack: string;
  at: string;
  logs: string[];
  version?: string;
  //opened once alone then from settings
  offered?: boolean;
}

function crashFile(): File {
  return new File(Paths.document, FILE_NAME);
}

function write(crash: Crash) {
  try {
    crashFile().write(JSON.stringify(crash));
  } catch {
    //app is going down anyway
  }
}

//dying process needs sync writes
export function saveCrash(error: Error) {
  if (Platform.OS === 'web') return;
  const crash: Crash = {
    message: error?.message || String(error),
    stack: error?.stack ?? '',
    at: new Date().toISOString(),
    logs: getRelevantLogs(CRASH_LOG_LINES),
    version: getBuildVersion(),
  };
  write(crash);
  cached = crash;
  //render crash offered after reload
  offered = undefined;
}

let cached: Crash | null | undefined;

function readCrash(): Crash | null {
  try {
    //drop crashes left by older web builds
    if (Platform.OS === 'web') {
      localStorage.removeItem(WEB_KEY);
      return null;
    }
    const file = crashFile();
    if (!file.exists) return null;
    const json = file.textSync();
    const crash = json ? (JSON.parse(json) as Crash) : null;
    if (!crash || Date.now() - Date.parse(crash.at) > MAX_AGE_MS) {
      file.delete();
      return null;
    }
    return crash;
  } catch {
    return null;
  }
}

//kept until sent or deleted
export function getPendingCrash(): Crash | null {
  if (cached === undefined) cached = readCrash();
  return cached;
}

let offered: Crash | null | undefined;

//auto opens the report only once
export function takePendingCrash(): Crash | null {
  //same answer for the whole launch
  if (offered !== undefined) return offered;
  const crash = getPendingCrash();
  offered = crash && !crash.offered ? crash : null;
  if (offered) write({ ...offered, offered: true });
  return offered;
}

export function clearPendingCrash() {
  cached = null;
  try {
    const file = crashFile();
    if (file.exists) file.delete();
  } catch {
    //nothing left to clear
  }
}

export function installCrashHandler() {
  if (Platform.OS === 'web') {
    //the page survives js errors, so nothing to replay on reload
    const log = (error: Error) => console.error('[uncaught]', error);
    window.addEventListener('error', (e) => log(e.error ?? new Error(e.message)));
    window.addEventListener('unhandledrejection', (e) => log(e.reason instanceof Error ? e.reason : new Error(String(e.reason))));
    return;
  }

  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    //non fatal errors already buffered
    if (isFatal) saveCrash(error);
    previous?.(error, isFatal);
  });
}
