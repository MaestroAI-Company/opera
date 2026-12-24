import notifee, { AndroidImportance, EventType } from '@notifee/react-native';
import { Platform } from 'react-native';
import { getColors } from "../../hooks/useTheme";
import type { LiveActivity } from 'expo-widgets';
import { downloadActivity } from '../../widgets/LiveActivities';
import { activityStyle, type DownloadActivityProps } from '../../widgets/liveActivityProps';

const progressId = (convId: string) => `gen-${convId}`;
const doneId = (convId: string) => `gen-done-${convId}`;
//one id for the foreground service notification
const FG_NOTIFICATION_ID = 'opera-fg';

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

type NotificationPayload = Parameters<typeof notifee.displayNotification>[0];

class NotificationServiceImpl {
  private channels = new Map<string, string>();
  //ids holding a progress notification, oldest first
  private owners = new Set<string>();
  //owner shown in the foreground notification
  private fgOwner: string | null = null;
  //notifee service runs with the fixed id
  private serviceActive = false;
  //ids shown without the service
  private fgDenied = new Set<string>();
  //latest payload of each owner for the handover
  private payloads = new Map<string, NotificationPayload>();
  //last progress draw per notification
  private lastDrawn = new Map<string, number>();
  //foreground changes run one at a time
  private fgQueue: Promise<void> = Promise.resolve();

  private async ensureChannel(id: string, name: string, importance: AndroidImportance) {
    if (Platform.OS !== 'android') return null;
    if (!this.channels.has(id)) {
      await notifee.requestPermission();
      this.channels.set(id, await notifee.createChannel({ id, name, importance }));
    }
    return this.channels.get(id) ?? null;
  }

  //run foreground changes in order
  private queueForeground(task: () => Promise<void>): Promise<void> {
    const next = this.fgQueue.catch(() => {}).then(task);
    this.fgQueue = next.then(() => {}, () => {});
    return next;
  }

  //keep the content under the service id
  private servicePayload(payload: NotificationPayload): NotificationPayload {
    return { ...payload, id: FG_NOTIFICATION_ID };
  }

  //android may refuse the service once backgrounded
  private async startService(id: string, payload: NotificationPayload): Promise<boolean> {
    try {
      await notifee.displayNotification({
        ...this.servicePayload(payload),
        android: { ...payload.android, asForegroundService: true },
      });
      this.serviceActive = true;
      return true;
    } catch (error) {
      console.warn('[notifications] foreground service refused:', error);
      this.fgDenied.add(id);
      return false;
    }
  }

  //start the service, never a second foreground id
  private acquire(id: string, payload: NotificationPayload): Promise<void> {
    return this.queueForeground(async () => {
      if (!this.owners.has(id)) return;
      if (this.fgDenied.has(id)) {
        await notifee.displayNotification(payload).catch(() => {});
        return;
      }
      //another task holds the service, show plain
      if (this.fgOwner !== null && this.fgOwner !== id) {
        await notifee.displayNotification(payload).catch(() => {});
        return;
      }
      //updates keep the service notification
      if (this.fgOwner === id) {
        await notifee.displayNotification(this.servicePayload(payload)).catch(() => {});
        return;
      }
      if (await this.startService(id, payload)) this.fgOwner = id;
      else await notifee.displayNotification(payload).catch(() => {});
    });
  }

  //swap or stop the foreground notification
  private releaseForegroundService(id: string): Promise<void> {
    this.owners.delete(id);
    this.payloads.delete(id);
    this.lastDrawn.delete(id);
    return this.queueForeground(async () => {
      if (this.fgOwner !== id) return;
      this.fgOwner = null;
      //next owner takes over the service notification
      for (const next of this.owners) {
        if (this.fgDenied.has(next)) continue;
        const payload = this.payloads.get(next);
        if (!payload) continue;
        await notifee.displayNotification(this.servicePayload(payload)).catch(() => {});
        //one entry per task, drop the plain copy
        await notifee.cancelNotification(next).catch(() => {});
        this.fgOwner = next;
        return;
      }
      if (this.serviceActive) {
        await notifee.stopForegroundService().catch(() => {});
        this.serviceActive = false;
      }
      await notifee.cancelNotification(FG_NOTIFICATION_ID).catch(() => {});
    });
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
    this.owners.add(id);
    const channelId = await this.ensureChannel('downloads', 'Model Downloads', AndroidImportance.LOW);
    //cancelled while the channel opened
    if (!this.owners.has(id)) return;

    const detailText = details.length > 0 ? `\n${details.join(' • ')}` : '';
    const payload: NotificationPayload = {
      id,
      title: `Downloading ${modelName}`,
      body: `${Math.round(progress * 100)}% downloaded${detailText}`,
      android: {
        channelId: channelId || 'default',
        onlyAlertOnce: true,
        smallIcon: 'ic_launcher',
        color: getColors().primary,
        progress: {
          max: 100,
          current: Math.round(progress * 100),
        },
      },
    };
    this.payloads.set(id, payload);
    const now = Date.now();
    const last = this.lastDrawn.get(id) ?? 0;
    //first draw claims the service, updates wait a second
    if (this.fgOwner !== null && now - last < 1000) return;
    this.lastDrawn.set(id, now);
    await this.acquire(id, payload);
  }

  async displayDownloadFinished(id: string, modelName: string) {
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
    }).catch(() => {});
  }

  //silent ongoing while overlay closed
  async displayGenerationProgress(convId: string, prompt: string, step: string) {
    const id = progressId(convId);
    this.owners.add(id);
    const channelId = await this.ensureChannel('generation', 'Background generation', AndroidImportance.LOW);
    //cancelled while the channel opened
    if (!this.owners.has(id)) return;
    const payload: NotificationPayload = {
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
    this.payloads.set(id, payload);
    await this.acquire(id, payload);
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
    this.fgDenied.delete(id);
    await this.releaseForegroundService(id);
    await notifee.cancelNotification(id).catch(() => {});
  }

  async cancelNotification(id: string) {
    await this.endDownloadActivity(id);
    await this.releaseForegroundService(id);
    await notifee.cancelNotification(id).catch(() => {});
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
