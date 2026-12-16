import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/services/api";
import { useAction, useApi } from "@/hooks/useApi";
import { Badge, Button, Card, Celebrate, H1, H2, InlineError, Input, Load, Muted, Notice, Row, Screen } from "@/components/ui";
import { OrderTimeline } from "@/components/OrderTimeline";
import { C, R, S } from "@/components/theme";
import { money, when } from "@/lib/format";
import { UpiPayCard } from "@/components/UpiPayCard";
import type { OrderDetail } from "@/types";

function Stars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <View style={{ flexDirection: "row", gap: 6 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => onChange(n)} accessibilityLabel={`${n} star${n > 1 ? "s" : ""}`} hitSlop={6}>
          <Ionicons name={n <= value ? "star" : "star-outline"} size={28} color="#F59E0B" />
        </Pressable>
      ))}
    </View>
  );
}

export default function OrderScreen() {
  const { id, placed } = useLocalSearchParams<{ id: string; placed?: string }>();
  const state = useApi(() => api.get<OrderDetail>(`/orders/${id}`), [id]);
  const act = useAction();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");

  return (
    <Load state={state}>
      {(o) => (
        <Screen refreshing={state.refreshing} onRefresh={state.refresh}>
          {placed && o.status === "pending" && (
            <Celebrate title="Order placed!">{Number(placed) > 1 ? `Your cart was split into ${placed} orders, one per seller. ` : ""}The seller will confirm it soon.</Celebrate>
          )}
          <H1>{o.order_number}</H1>
          <Muted>Placed {when(o.created_at)} · {o.store_name}</Muted>

          <Card style={{ marginTop: S.md }}><OrderTimeline o={o} /></Card>

          {o.payment_method === "admin_upi" && o.status === "pending" && (
            <Notice tone="info">You’ll pay CampCart by UPI once the seller accepts. We’ll notify you.</Notice>
          )}
          {o.upi_payment && <UpiPayCard order={o} onSubmitted={(r) => state.setData(r)} />}
          {o.payment_method === "admin_upi" && o.payment_status === "paid" && o.status !== "completed" && (
            <Celebrate anim="payment-done" title="Payment confirmed">CampCart received your UPI payment. Just collect your items.</Celebrate>
          )}
          {o.refunds?.filter((r) => r.status === "pending").map((r, i) => <Notice key={i} tone="info">CampCart will send {money(r.amount_paise)} back to you by UPI.</Notice>)}
          {o.refunds?.filter((r) => r.status === "processed").map((r, i) => <Notice key={i} tone="good">Refunded {money(r.amount_paise)}{r.reference ? ` · UPI ref ${r.reference}` : ""}.</Notice>)}

          {o.status === "ready_for_collection" && (
            <Notice tone="info">{o.payment_method !== "admin_upi"
              ? `Ready! Collect from ${o.pickup_location} and pay ${money(o.total_paise)} in cash to the seller.`
              : o.payment_status === "paid" ? `Ready! Collect from ${o.pickup_location}. You've already paid CampCart.`
              : `Ready at ${o.pickup_location}. Pay CampCart by UPI first (above).`}</Notice>
          )}

          <H2>Items</H2>
          <Card>
            {o.items.map((i) => (
              <Pressable key={i.product_id} onPress={() => router.push({ pathname: "/product/[id]", params: { id: i.product_id } })}
                style={{ flexDirection: "row", gap: S.md, alignItems: "center", paddingVertical: 6 }}>
                <View style={{ width: 48, height: 48, borderRadius: R.sm, overflow: "hidden", backgroundColor: C.surface }}>
                  {i.image_url && <Image source={{ uri: i.image_url }} style={{ flex: 1 }} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={2} style={{ color: C.text, fontWeight: "500" }}>{i.product_name}</Text>
                  <Muted>{money(i.unit_price_paise)} × {i.quantity}</Muted>
                </View>
                <Text style={{ color: C.text, fontWeight: "600" }}>{money(i.line_total_paise)}</Text>
              </Pressable>
            ))}
            <View style={{ height: 1, backgroundColor: C.border, marginVertical: S.sm }} />
            <Row label="Total" value={money(o.total_paise)} />
            <Row label="Payment" value={<View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}><Muted>{o.payment_method === "admin_upi" ? "UPI to CampCart" : "Cash at pickup"}</Muted><Badge status={o.payment_status} /></View>} />
          </Card>

          <H2>Pickup</H2>
          <Card>
            <Row label="Location" value={o.pickup_location} />
            <Row label="Contact" value={`${o.contact_name} · ${o.contact_phone}`} />
            {o.buyer_note && <Row label="Your note" value={o.buyer_note} />}
          </Card>

          {o.status === "completed" && (
            <>
              <Celebrate title="Order completed">Thanks for buying on CampCart. Rate your items below.</Celebrate>
              <H2>Rate your items</H2>
              {o.items.map((i) => o.reviewed_product_ids?.includes(i.product_id)
                ? <Muted key={i.product_id}>✓ You reviewed {i.product_name}</Muted>
                : reviewing === i.product_id ? (
                  <Card key={i.product_id}>
                    <Text style={{ color: C.text, fontWeight: "600", marginBottom: S.sm }}>{i.product_name}</Text>
                    <Stars value={rating} onChange={setRating} />
                    <Input label="Comment (optional)" value={comment} onChangeText={setComment} multiline maxLength={1000} style={{ marginTop: S.sm }} />
                    <Button title="Submit review" busy={act.busy} onPress={async () => {
                      const ok = await act.run(() => api.post(`/orders/${o.id}/reviews`, { product_id: i.product_id, rating, comment: comment.trim() || null }));
                      if (ok) { setReviewing(null); setComment(""); setRating(5); void state.reload(); }
                    }} />
                  </Card>
                ) : <Button key={i.product_id} variant="secondary" icon="star-outline" title={`Review ${i.product_name}`} onPress={() => setReviewing(i.product_id)} style={{ marginBottom: S.sm }} />)}
            </>
          )}

          <InlineError message={act.error} />

          {o.can_cancel && (cancelling ? (
            <Card style={{ marginTop: S.lg }}>
              <Input label="Why are you cancelling?" value={reason} onChangeText={setReason} maxLength={500} />
              <View style={{ flexDirection: "row", gap: S.md }}>
                <Button style={{ flex: 1 }} variant="secondary" title="Keep order" onPress={() => setCancelling(false)} />
                <Button style={{ flex: 1 }} variant="danger" title="Cancel order" busy={act.busy} onPress={async () => {
                  if (reason.trim().length < 3) return act.setError("Tell the seller briefly why you're cancelling.");
                  const r = await act.run(() => api.post<OrderDetail>(`/orders/${o.id}/cancel`, { reason: reason.trim() }));
                  if (r) { setCancelling(false); void state.reload(); }
                }} />
              </View>
            </Card>
          ) : <Button style={{ marginTop: S.lg }} variant="danger" title="Cancel order" onPress={() => setCancelling(true)} />)}
          {!o.can_cancel && o.status !== "cancelled" && o.status !== "completed" && <Muted style={{ marginTop: S.md }}>The seller has confirmed this order, so it can’t be cancelled from the app. Report a problem if something is wrong.</Muted>}

          <Button style={{ marginTop: S.md }} variant="ghost" icon="help-circle-outline" title="Report a problem with this order"
            onPress={() => router.push({ pathname: "/support/new", params: { type: "order_issue", order_id: o.id, label: o.order_number } })} />
        </Screen>
      )}
    </Load>
  );
}
