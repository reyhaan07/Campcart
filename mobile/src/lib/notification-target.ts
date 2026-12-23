/** Where tapping a notification takes you, based on what it's about. Used by the bell list and by
 *  phone push notifications (whose data carries the same type and data as the in-app notification). */
export function notificationTarget(type: string, data: Record<string, unknown> | null | undefined, isSeller: boolean) {
  const d = (data ?? {}) as Record<string, string | undefined>;
  if (type === "phone_required") return "/profile-edit" as const;
  if (d.order_id) return isSeller && (type === "new_order" || type === "order_status" || type === "order_paid")
    ? { pathname: "/seller/order/[id]" as const, params: { id: d.order_id } }
    : { pathname: "/order/[id]" as const, params: { id: d.order_id } };
  if (d.product_id) return { pathname: "/seller/product-form" as const, params: { id: d.product_id } };
  if (d.complaint_id && type === "new_complaint") return { pathname: "/seller/complaints" as const };
  if (d.complaint_id) return { pathname: "/support/[id]" as const, params: { id: d.complaint_id } };
  if (d.payout_id || d.settlement_id) return { pathname: "/seller/earnings" as const };
  return null;
}
