import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Spacing } from "../../../constants/theme";
import { useResponsive } from "../../hooks/useResponsive";
import {
  type InAppNotificationItem,
  subscribeInAppNotifications,
} from "../../services/notifications/InAppNotifications";
import InAppNotification from "../ui/InAppNotification";

//top on mobile, bottom-right on desktop
export default function InAppNotificationHost() {
  const { isDesktop } = useResponsive();
  const insets = useSafeAreaInsets();
  const [queue, setQueue] = useState<InAppNotificationItem[]>([]);

  useEffect(() => {
    return subscribeInAppNotifications((item) => {
      setQueue((prev) => [...prev, item]);
    });
  }, []);

  const handleDismiss = useCallback((id: number) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  }, []);

  if (queue.length === 0) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.container,
        isDesktop
          ? styles.desktopContainer
          : [styles.mobileContainer, { top: insets.top + Spacing.md }],
      ]}
    >
      <View
        pointerEvents="box-none"
        style={[styles.stack, isDesktop ? styles.desktopSlot : styles.mobileSlot]}
      >
        {queue.map((item) => (
          <InAppNotification
            key={item.id}
            notification={item}
            fromBottom={isDesktop}
            onDismiss={handleDismiss}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    zIndex: 9999,
    elevation: 9999,
  },
  mobileContainer: {
    left: Spacing.lg2,
    right: Spacing.lg2,
    alignItems: "center",
  },
  desktopContainer: {
    right: Spacing.xl2,
    bottom: Spacing.xl2,
    alignItems: "flex-end",
  },
  stack: {
    gap: Spacing.md,
  },
  mobileSlot: {
    width: "100%",
    maxWidth: 440,
  },
  desktopSlot: {
    width: 380,
    maxWidth: "100%",
  },
});
