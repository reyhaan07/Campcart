import { FlatList, Pressable, Text, View } from "react-native";
import { router, Stack } from "expo-router";
import { api } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { useAuth } from "@/contexts/AuthContext";
import { Empty, Load, Muted, Backdrop } from "@/components/ui";
import { C, R, S } from "@/components/theme";
import { when } from "@/lib/format";
import type { Notification, Paged } from "@/types";

/** Where tapping a notification takes you, based on what it's about. */
function target(n: Notification, isSeller: boolean) {
  const d = n.data ?? {};
  if (n.type === "phone_required") return "/profile-edit" as const;
  if (d.order_id) return isSeller && (n.type === "new_order" || n.type === "order_status" || n.type === "order_paid")
    ? { pathname: "/seller/order/[id]" as const, params: { id: d.order_id } }
    : { pathname: "/order/[id]" as const, params: { id: d.order_id } };
  if (d.product_id) return { pathname: "/seller/product-form" as const, params: { id: d.product_id } };
  if (d.complaint_id && n.type === "new_complaint") return { pathname: "/seller/complaints" as const };
  if (d.complaint_id) return { pathname: "/support/[id]" as const, params: { id: d.complaint_id } };
  if (d.payout_id || d.settlement_id) return { pathname: "/seller/earnings" as const };
  return null;
}

export default function Notifications() {
  const { me, refreshMe } = useAuth();
  const state = useApi(() => api.get<Paged<Notification>>("/notifications", { page_size: 50 }), []);
  const isSeller = !!me?.roles.includes("seller");

  const open = async (n: Notification) => {
    if (!n.read_at) { api.post(`/notifications/${n.id}/read`).then(refreshMe).catch(() => {}); }
    const t = target(n, isSeller);
    if (t) router.push(t as never);
  };

  return (
    <Backdrop>
      <Stack.Screen options={{ headerRight: () => (
        <Pressable onPress={async () => { await api.post("/notifications/read-all"); void refreshMe(); void state.reload(); }} hitSlop={10}>
          <Text style={{ color: C.brand, fontWeight: "600" }}>Mark all read</Text>
        </Pressable>) }} />
      <Load state={state}>
        {(d) => (
          <FlatList data={d.items} keyExtractor={(n) => n.id} contentContainerStyle={{ padding: S.lg, gap: S.sm }}
            refreshing={state.refreshing} onRefresh={state.refresh}
            ListEmptyComponent={<Empty icon="notifications-outline" title="No notifications" text="Order updates and messages will show up here." />}
            renderItem={({ item: n }) => (
              <Pressable onPress={() => open(n)} accessibilityRole="button"
                style={{ backgroundColor: n.read_at ? C.card : C.brandSoft, borderWidth: 1, borderColor: n.read_at ? C.border : "rgba(255,194,26,0.35)", borderRadius: R.md, padding: S.md, flexDirection: "row", gap: S.md }}>
                {!n.read_at && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.brand, marginTop: 6 }} />}
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: n.read_at ? "500" : "700", color: C.text }}>{n.title}</Text>
                  {n.body ? <Text style={{ color: C.text, marginTop: 2 }}>{n.body}</Text> : null}
                  <Muted style={{ marginTop: 4 }}>{when(n.created_at)}</Muted>
                </View>
              </Pressable>
            )} />
        )}
      </Load>
    </Backdrop>
  );
}
