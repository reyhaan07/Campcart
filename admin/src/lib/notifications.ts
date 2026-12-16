import { api, type Paged } from "../services/api";

export interface AppNotification {
  id: string; type: string; title: string; body: string; data: Record<string, string>; read_at: string | null; created_at: string;
}

/** Where a notification should take the admin, based on the record it is about. */
export function notificationLink(n: Pick<AppNotification, "data" | "type">): string | null {
  const d = n.data ?? {};
  if (d.order_id) return `/orders/${d.order_id}`;
  if (d.complaint_id) return `/complaints/${d.complaint_id}`;
  if (d.product_id) return `/products/${d.product_id}`;
  if (d.seller_id) return `/sellers/${d.seller_id}`;
  if (d.payout_id || d.settlement_id) return "/finance?tab=balances";
  return null;
}

export const fetchNotifications = (opts: { unread_only?: boolean; page?: number; page_size?: number } = {}) =>
  api.get<Paged<AppNotification>>("/notifications", opts);
export const markRead = (id: string) => api.post(`/notifications/${id}/read`);
export const markAllRead = () => api.post("/notifications/read-all");

export function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
