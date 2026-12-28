import notifee, { AndroidImportance, EventType } from '@notifee/react-native';
import { DeviceEventEmitter, Platform } from 'react-native';
import { getColors } from "../../hooks/useTheme";
import { t } from '../../i18n';
import type { LiveActivity } from 'expo-widgets';
import { downloadActivity } from '../../widgets/LiveActivities';
import { activityStyle, type DownloadActivityProps } from '../../widgets/liveActivityProps';
import { AppEvents } from '../events';
import { showInAppNotification } from './InAppNotifications';
import downloadedIcon from '../../../assets/icons/downloaded.svg';
import arrowIcon from '../../../assets/icons/arrow2.svg';

const progressId = (convId: string) => `gen-${convId}`;
const doneId = (convId: string) => `gen-done-${convId}`;

//keep notification titles readable
const asTitle = (prompt: string) => {
  const clean = prompt.trim().replace(/\s+/g, ' ');
  return clean.length > 80 ? clean.slice(0, 80) + '…' : clean || 'Maestro';
};

//taps park until a screen acts
let pendingPressConvId: string | null = null;
let initialChecked = false;
const pendingListeners = new Set<() => void>();

function deliverPress(notification: any) {
  const convId = notification?.data?.convId;
  if (!convId) return;
  pendingPressConvId = String(convId);
  pendingListeners.forEach(l => l());
}

export function subscribeToNotificationPress(listener: () => void): () => void {
  pendingListeners.add(listener);
  return () => { pendingListeners.delete(listener); };
}

export async function takePendingNotificationConvId(): Promise<string | null> {
  if (pendingPressConvId) {
    const convId = pendingPressConvId;
    pendingPressConvId = null;
    return convId;
  }
  //cold-start tap readable once
  if (initialChecked) return null;
  initialChecked = true;
  try {
    const initial = await notifee.getInitialNotification();
    const convId = initial?.notification?.data?.convId;
    return convId ? String(convId) : null;
  } catch {
    return null;
  }
}

class NotificationServiceImpl {
  private channels = new Map<string, string>();
  //ids holding the foreground service
  private fgOwners = new Set<string>();
  //ids shown without the service
  private fgDenied = new Set<string>();
  //last progress update timestamp per download
  private lastDownloadNotifAt = new Map<string, number>();
  //active generation notification ids
  private genActive = new Set<string>();
  //cancel counter to invalidate stale calls
  private genCancelSeq = new Map<string, number>();

  private async ensureChannel(id: string, name: string, importance: AndroidImportance) {
    if (Platform.OS !== 'android') return null;
    if (!this.channels.has(id)) {
      await notifee.requestPermission();
      this.channels.set(id, await notifee.createChannel({ id, name, importance }));
    }
    return this.channels.get(id) ?? null;
  }

  //stop service when no owner left
  private async releaseForegroundService(id: string) {
    this.fgOwners.delete(id);
    this.lastDownloadNotifAt.delete(id);
    if (this.fgOwners.size === 0) await notifee.stopForegroundService();
  }

  private downloadDetails(etaSeconds?: number, speedStr?: string, sizeStr?: string) {
    let details = [];
    if (sizeStr) details.push(sizeStr);
    if (speedStr) details.push(speedStr);
    if (etaSeconds !== undefined && etaSeconds >= 0) {
      if (etaSeconds < 60) {
        details.push(`${Math.round(etaSeconds)}s left`);
      } else {
        const m = Math.floor(etaSeconds / 60);
        const s = Math.round(etaSeconds % 60);
        details.push(`${m}m ${s}s left`);
      }
    }
    return details;
  }

  //one activity per download
  private downloadActivities = new Map<string, LiveActivity<DownloadActivityProps>>();

  private updateDownloadActivity(id: string, modelName: string, progress: number, details: string[]) {
    try {
      const props: DownloadActivityProps = {
        ...activityStyle(getColors().primary),
        title: `Downloading ${modelName}`,
        progress,
        detail: details.join(' • '),
      };
      const running = this.downloadActivities.get(id);
      if (running) running.update(props).catch(() => {});
      else if (downloadActivity) this.downloadActivities.set(id, downloadActivity.start(props));
    } catch {
      //activities disabled in settings
    }
  }

  private async endDownloadActivity(id: string) {
    const running = this.downloadActivities.get(id);
    this.downloadActivities.delete(id);
    await running?.end('immediate').catch(() => {});
  }

  async displayDownloadProgress(id: string, modelName: string, progress: number, etaSeconds?: number, speedStr?: string, sizeStr?: string) {
    const details = this.downloadDetails(etaSeconds, speedStr, sizeStr);
    if (Platform.OS === 'ios') return this.updateDownloadActivity(id, modelName, progress, details);
    //only holds the android service
    if (Platform.OS !== 'android') return;

    const alreadyRunning = this.fgOwners.has(id);
    const now = Date.now();
    //throttle progress updates to avoid fgs spam
    if ((alreadyRunning || this.fgDenied.has(id) || this.lastDownloadNotifAt.has(id)) && now - (this.lastDownloadNotifAt.get(id) ?? 0) < 1000) {
      return;
    }
    this.lastDownloadNotifAt.set(id, now);

    const channelId = await this.ensureChannel('downloads', 'Model Downloads', AndroidImportance.LOW);
    const detailText = details.length > 0 ? `\n${details.join(' • ')}` : '';
    const notification = {
      id,
      title: `Downloading ${modelName}`,
      body: `${Math.round(progress * 100)}% downloaded${detailText}`,
      android: {
        channelId: channelId || 'default',
        onlyAlertOnce: true,
        ongoing: true,
        asForegroundService: !alreadyRunning,
        smallIcon: 'ic_launcher',
        color: getColors().primary,
        progress: {
          max: 100,
          current: Math.round(progress * 100),
        },
      },
    };

    if (!alreadyRunning && !this.fgDenied.has(id)) {
      this.fgOwners.add(id);
      try {
        //keep app alive in background
        await notifee.displayNotification(notification);
        return;
      } catch {
        //android refuses it once backgrounded
        this.fgOwners.delete(id);
        this.fgDenied.add(id);
      }
    }
    await notifee.displayNotification({
      ...notification,
      android: { ...notification.android, asForegroundService: false },
    });
  }

  async displayDownloadFinished(id: string, modelName: string, source: 'local' | 'ollama' = 'local') {
    this.lastDownloadNotifAt.delete(id);
    this.fgDenied.delete(id);
    showInAppNotification({
      icon: downloadedIcon,
      title: t('notifications.modelDownloaded', { name: modelName }),
      description: source === 'ollama' ? 'Ollama' : t('settings.service.llama'),
      actionIcon: arrowIcon,
      onPress: () =>
        DeviceEventEmitter.emit(
          AppEvents.openSettings,
          source === 'ollama' ? 'service' : 'service:llama',
        ),
    });
    if (Platform.OS === 'ios') return this.endDownloadActivity(id);
    if (Platform.OS !== 'android') return;
    const channelId = await this.ensureChannel('downloads', 'Model Downloads', AndroidImportance.LOW);
    await this.releaseForegroundService(id);
    await notifee.displayNotification({
      id,
      title: `Model ready`,
      body: `${modelName} has been successfully downloaded.`,
      android: {
        channelId: channelId || 'default',
      },
    });
  }

  //silent ongoing while overlay closed
  async displayGenerationProgress(convId: string, prompt: string, step: string) {
    const id = progressId(convId);
    this.genActive.add(id);
    const seq = this.genCancelSeq.get(id) ?? 0;
    const channelId = await this.ensureChannel('generation', 'Background generation', AndroidImportance.LOW);
    if ((this.genCancelSeq.get(id) ?? 0) !== seq) return;
    const notification = {
      id,
      title: asTitle(prompt),
      body: step,
      data: { convId },
      android: {
        channelId: channelId || 'default',
        onlyAlertOnce: true,
        ongoing: true,
        smallIcon: 'ic_launcher',
        color: getColors().primary,
        //reply length is unknown while it streams
        progress: { indeterminate: true },
        pressAction: { id: 'default', launchActivity: 'default' },
      },
    };
    if (!this.fgDenied.has(id)) {
      this.fgOwners.add(id);
      try {
        //keep the stream alive in background
        await notifee.displayNotification({ ...notification, android: { ...notification.android, asForegroundService: true } });
        if ((this.genCancelSeq.get(id) ?? 0) !== seq && !this.genActive.has(id)) {
          await this.releaseForegroundService(id);
          await notifee.cancelNotification(id);
        }
        return;
      } catch {
        //android refuses it once backgrounded
        this.fgOwners.delete(id);
        this.fgDenied.add(id);
      }
    }
    if ((this.genCancelSeq.get(id) ?? 0) !== seq) return;
    await notifee.displayNotification(notification);
    if ((this.genCancelSeq.get(id) ?? 0) !== seq && !this.genActive.has(id)) {
      await notifee.cancelNotification(id);
    }
  }

  async displayGenerationFinished(convId: string, prompt: string, failed = false) {
    const channelId = await this.ensureChannel('generation-done', 'Generation finished', AndroidImportance.DEFAULT);
    await notifee.displayNotification({
      id: doneId(convId),
      title: asTitle(prompt),
      body: failed ? 'Generation failed' : 'Maestro finished answering. Tap to read it.',
      data: { convId },
      android: {
        channelId: channelId || 'default',
        smallIcon: 'ic_launcher',
        color: getColors().primary,
        autoCancel: true,
        pressAction: { id: 'default', launchActivity: 'default' },
      },
    });
  }

  async cancelGenerationProgress(convId: string) {
    const id = progressId(convId);
    this.genActive.delete(id);
    this.genCancelSeq.set(id, (this.genCancelSeq.get(id) ?? 0) + 1);
    this.fgDenied.delete(id);
    await this.releaseForegroundService(id);
    await notifee.cancelNotification(id);
  }

  async cancelNotification(id: string) {
    this.lastDownloadNotifAt.delete(id);
    this.fgDenied.delete(id);
    await this.endDownloadActivity(id);
    await this.releaseForegroundService(id);
    await notifee.cancelNotification(id);
  }
}

//keep js thread alive in foreground
notifee.registerForegroundService(() => {
  return new Promise(() => {
    //wait until aborted
  });
});

notifee.onForegroundEvent(({ type, detail }) => {
  if (type === EventType.PRESS) deliverPress(detail.notification);
});

//handle background events
notifee.onBackgroundEvent(async ({ type, detail }) => {
  if (type === EventType.PRESS) deliverPress(detail.notification);
});

export const NotificationService = new NotificationServiceImpl();
