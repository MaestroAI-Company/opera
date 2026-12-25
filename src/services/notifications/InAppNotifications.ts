import type { IconSource } from "../../components/ui/AppIcon";

export type InAppNotificationOptions = {
  icon: IconSource;
  title: string;
  description?: string;
  actionIcon?: IconSource;
  onPress?: () => void;
  //runs when dismissed without tapping
  onDismiss?: () => void;
  durationMs?: number;
};

export type InAppNotificationItem = InAppNotificationOptions & {
  id: number;
};

type Listener = (item: InAppNotificationItem) => void;

let nextId = 1;
const listeners = new Set<Listener>();

export function showInAppNotification(options: InAppNotificationOptions): void {
  const item: InAppNotificationItem = { ...options, id: nextId++ };
  listeners.forEach((listener) => listener(item));
}

export function subscribeInAppNotifications(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
