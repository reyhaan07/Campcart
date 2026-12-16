import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/services/api";
import { useAction, useApi } from "@/hooks/useApi";
import { Badge, Button, Card, H1, H2, InlineError, Input, Load, Muted, Notice, Row, Screen } from "@/components/ui";
import { OrderTimeline } from "@/components/OrderTimeline";
import { C, R, S } from "@/components/theme";
import { label, money, when } from "@/lib/format";
import { payForOrder, type PayResult } from "@/lib/payments";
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
  const { id, placed, pay, payment } = useLocalSearchParams<{ id: string; placed?: string; pay?: string; payment?: string }>();
  const state = useApi(() => api.get<OrderDetail>(`/orders/${id}`), [id]);
  const act = useAction();
  const [payResult, setPayResult] = useState<PayResult | null>(payment ? { status: payment as PayResult["status"] } : null);
  const autoPaid = useRef(false);

  const startPayment = async () => {
    setPayResult(null);
    const r = await act.run(() => payForOrder(id));
    if (r) setPayResult(r);
    void state.reload();
  };
  const order = state.data;
  const payable = !!order && order.payment_method === "online" && order.payment_status === "pending" && order.status === "pending";
  // Coming straight from checkout with "Pay online": open the payment page once.
  useEffect(() => {
    if (pay === "1" && payable && !autoPaid.current) { autoPaid.current = true; void startPayment(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pay, payable]);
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
            <Notice tone="good">Order placed! {Number(placed) > 1 ? `Your cart was split into ${placed} orders, one per seller. ` : ""}The seller will confirm it soon.</Notice>
          )}
          <H1>{o.order_number}</H1>
          <Muted>Placed {when(o.created_at)} · {o.store_name}</Muted>

          <Card style={{ marginTop: S.md }}><OrderTimeline o={o} /></Card>

          {payResult?.status === "paid" && o.payment_status === "paid" && <Notice tone="good">Payment successful. The seller will confirm your order soon.</Notice>}
          {payResult?.status === "paid" && o.payment_status === "pending" && <Notice tone="info">Payment received by Razorpay. Confirming it… pull down to refresh.</Notice>}
          {payResult?.status === "failed" && <Notice tone="danger">Payment failed{payResult.reason ? `: ${payResult.reason}` : ""}. No money was taken; you can try again.</Notice>}
          {payable && (
            <Card style={{ marginTop: S.md }}>
              <Text style={{ fontWeight: "700" }}>Payment pending</Text>
              <Muted>Pay within 30 minutes of placing the order, or it is cancelled and the items are released.</Muted>
              <Button title={`Pay ${money(o.total_paise)} now`} icon="card-outline" busy={act.busy} onPress={startPayment} style={{ marginTop: S.sm }} />
            </Card>
          )}
          {o.payment_status === "refunded" && (
            <Notice tone="info">{money(o.total_paise)} is being refunded to your original payment method. It usually arrives in 5–7 working days.</Notice>
          )}

          {o.status === "ready_for_collection" && (
            <Notice tone="info">{o.payment_method === "online"
              ? `Ready! Collect from ${o.pickup_location}. You've already paid online.`
              : `Ready! Collect from ${o.pickup_location} and pay ${money(o.total_paise)} to the seller.`}</Notice>
          )}

          <H2>Items</H2>
          <Card>
            {o.items.map((i) => (
              <Pressable key={i.product_id} onPress={() => router.push({ pathname: "/product/[id]", params: { id: i.product_id } })}
                style={{ flexDirection: "row", gap: S.md, alignItems: "center", paddingVertical: 6 }}>
                <View style={{ width: 48, height: 48, borderRadius: R.sm, overflow: "hidden", backgroundColor: "#F1F5F9" }}>
                  {i.image_url && <Image source={{ uri: i.image_url }} style={{ flex: 1 }} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={2} style={{ fontWeight: "500" }}>{i.product_name}</Text>
                  <Muted>{money(i.unit_price_paise)} × {i.quantity}</Muted>
                </View>
                <Text style={{ fontWeight: "600" }}>{money(i.line_total_paise)}</Text>
              </Pressable>
            ))}
            <View style={{ height: 1, backgroundColor: C.border, marginVertical: S.sm }} />
            <Row label="Total" value={money(o.total_paise)} />
            <Row label="Payment" value={<View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}><Muted>{label(o.payment_method)}</Muted><Badge status={o.payment_status} /></View>} />
          </Card>

          <H2>Pickup</H2>
          <Card>
            <Row label="Location" value={o.pickup_location} />
            <Row label="Contact" value={`${o.contact_name} · ${o.contact_phone}`} />
            {o.buyer_note && <Row label="Your note" value={o.buyer_note} />}
          </Card>

          {o.status === "completed" && (
            <>
              <H2>Rate your items</H2>
              {o.items.map((i) => o.reviewed_product_ids?.includes(i.product_id)
                ? <Muted key={i.product_id}>✓ You reviewed {i.product_name}</Muted>
                : reviewing === i.product_id ? (
                  <Card key={i.product_id}>
                    <Text style={{ fontWeight: "600", marginBottom: S.sm }}>{i.product_name}</Text>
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
