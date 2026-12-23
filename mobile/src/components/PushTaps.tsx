import { useEffect } from "react";
import { router } from "expo-router";
import * as Notifications from "expo-notifications";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/services/api";
import { notificationTarget } from "@/lib/notification-target";

/** Opens the right screen when a phone push notification is tapped, including one that launched the app. */
export function PushTaps() {
  const { session, me, refreshMe } = useAuth();
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!last || !session || !me || last.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    Notifications.clearLastNotificationResponse();
    const d = (last.notification.request.content.data ?? {}) as { notification_id?: string; type?: string; data?: Record<string, unknown> };
    if (d.notification_id) api.post(`/notifications/${d.notification_id}/read`).then(refreshMe).catch(() => {});
    const t = notificationTarget(d.type ?? "", d.data, me.roles.includes("seller"));
    router.push((t ?? "/notifications") as never);
  }, [last, session, me, refreshMe]);
  return null;
}
