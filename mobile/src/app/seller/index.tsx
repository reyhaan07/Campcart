import { Pressable, Text, View } from "react-native";
import { router, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { Badge, Button, Card, H2, Load, Muted, Notice, Screen } from "@/components/ui";
import { C, F, R, S } from "@/components/theme";
import { label, money, when } from "@/lib/format";
import { PayoutUpiCard } from "@/components/PayoutUpiCard";

interface Dash {
  products: { total: number; active: number; pending_approval: number; rejected: number; drafts: number; out_of_stock: number };
  orders: { total: number; pending: number; awaiting_acceptance: number; completed: number; cancelled: number };
  earnings: Record<string, number> & { balance?: { balance_paise: number } };
  recent_activity: { kind: "order" | "product"; ref: string; status: string; at: string; id: string }[];
}

/** Glass stat tile; a tone (gold / green / amber) tints the border and number to draw the eye. */
function Tile({ label: l, value, onPress, tone, small }: { label: string; value: string | number; onPress?: () => void; tone?: string; small?: boolean }) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? "button" : undefined}
      style={({ pressed }) => ({
        flexBasis: small ? "22%" : "47%", flexGrow: 1, backgroundColor: C.card, borderRadius: R.lg,
        paddingVertical: small ? S.sm + 2 : S.md, paddingHorizontal: small ? S.sm : S.md, borderWidth: 1, borderColor: tone ? `${tone}99` : C.border, opacity: pressed ? 0.85 : 1,
        boxShadow: tone ? `0 0 16px ${tone}33` : "0 0 14px rgba(124,92,255,0.10)",
      })}>
      <Muted style={small ? { fontSize: 11, lineHeight: 15 } : undefined}>{l}</Muted>
      <Text style={{ fontSize: small ? 22 : 26, fontFamily: F.semibold, color: tone ?? C.text, marginTop: 4 }}>{value}</Text>
    </Pressable>
  );
}

/** Running balance with CampCart: positive = CampCart owes the seller (UPI sales), negative = commission owed. */
function BalanceTile({ paise, onPress }: { paise: number; onPress: () => void }) {
  if (paise > 0) return <Tile label="CampCart owes you" value={money(paise)} tone={C.good} onPress={onPress} />;
  if (paise < 0) return <Tile label="Commission you owe" value={money(-paise)} tone={C.warn} onPress={onPress} />;
  return <Tile label="Balance with CampCart" value="Settled" onPress={onPress} />;
}

export default function SellerDashboard() {
  const state = useApi(() => api.get<Dash>("/seller/dashboard"), []);
  const go = (href: Href) => () => router.push(href);
  return (
    <Load state={state}>
      {(d) => (
        <Screen refreshing={state.refreshing} onRefresh={state.refresh}>
          {d.orders.awaiting_acceptance > 0 && (
            <Pressable onPress={go("/seller/orders?status=pending")}>
              <Notice>{d.orders.awaiting_acceptance} new order{d.orders.awaiting_acceptance > 1 ? "s" : ""} waiting for you to accept. Tap to review.</Notice>
            </Pressable>
          )}
          <View style={{ flexDirection: "row", gap: S.md }}>
            <Button style={{ flex: 1 }} icon="add" title="Add product" onPress={() => router.push("/seller/product-form")} />
            <Button style={{ flex: 1 }} variant="secondary" icon="receipt-outline" title="Orders" onPress={go("/seller/orders")} />
          </View>

          <H2 right={<Pressable onPress={go("/seller/earnings")} hitSlop={8}><Text style={{ color: C.brand, fontFamily: F.semibold }}>Details</Text></Pressable>}>Earnings</H2>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: S.md }}>
            <Tile label="Total sales" value={money(d.earnings.gross_sales_paise)} />
            <Tile label="Net earnings" value={money(d.earnings.net_earnings_paise)} tone={C.brand} />
            <Tile label="Pending (open orders)" value={money(d.earnings.pending_earnings_paise)} />
            <BalanceTile paise={d.earnings.balance?.balance_paise ?? 0} onPress={go("/seller/earnings")} />
          </View>

          <PayoutUpiCard />

          <H2 right={<Pressable onPress={go("/seller/orders")} hitSlop={8}><Text style={{ color: C.brand, fontFamily: F.semibold }}>Manage</Text></Pressable>}>Orders</H2>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: S.md }}>
            <Tile label="In progress" value={d.orders.pending} onPress={go("/seller/orders")} tone={d.orders.pending ? C.warn : undefined} />
            <Tile label="Completed" value={d.orders.completed} onPress={go("/seller/orders?status=completed")} tone={d.orders.completed ? C.good : undefined} />
            <Tile label="Cancelled" value={d.orders.cancelled} onPress={go("/seller/orders?status=cancelled")} />
            <Tile label="All orders" value={d.orders.total} onPress={go("/seller/orders")} />
          </View>

          <H2 right={<Pressable onPress={go("/seller/products")} hitSlop={8}><Text style={{ color: C.brand, fontFamily: F.semibold }}>Manage</Text></Pressable>}>Products</H2>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: S.md }}>
            <Tile label="Live" value={d.products.active} onPress={go("/seller/products?status=approved")} tone={d.products.active ? C.good : undefined} />
            <Tile label="Awaiting approval" value={d.products.pending_approval} onPress={go("/seller/products?status=submitted")} tone={d.products.pending_approval ? C.info : undefined} />
            <Tile label="Rejected" value={d.products.rejected} onPress={go("/seller/products?status=rejected")} tone={d.products.rejected ? C.danger : undefined} />
            <Tile label="Drafts" value={d.products.drafts} onPress={go("/seller/products?status=draft")} tone={d.products.drafts ? "#FDBA74" : undefined} />
          </View>
          {d.products.out_of_stock > 0 && <Muted style={{ marginTop: S.sm }}>{d.products.out_of_stock} live product(s) are out of stock.</Muted>}

          <H2>Recent activity</H2>
          <Card>
            {d.recent_activity.length ? d.recent_activity.map((a) => (
              <Pressable key={a.kind + a.id + a.at} onPress={() => router.push(a.kind === "order" ? { pathname: "/seller/order/[id]", params: { id: a.id } } : { pathname: "/seller/product-form", params: { id: a.id } })}
                style={{ flexDirection: "row", alignItems: "center", gap: S.md, paddingVertical: 8 }}>
                <Ionicons name={a.kind === "order" ? "receipt-outline" : "cube-outline"} size={20} color={C.muted} />
                <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: C.text, fontSize: 15 }}>{a.ref}</Text><Muted>{when(a.at)}</Muted></View>
                <Badge status={a.status} text={label(a.status)} />
              </Pressable>
            )) : <Muted>Nothing yet. Add your first product to get started.</Muted>}
          </Card>
          <Button variant="ghost" icon="chatbubble-ellipses-outline" title="Complaints about my store" onPress={go("/seller/complaints")} />
        </Screen>
      )}
    </Load>
  );
}
