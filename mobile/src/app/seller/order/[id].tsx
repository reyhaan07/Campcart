import { useState } from "react";
import { alert } from "@/lib/alert";
import { Linking, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api } from "@/services/api";
import { useAction, useApi } from "@/hooks/useApi";
import { Button, Card, Celebrate, Checkbox, H1, H2, InlineError, Input, Load, Muted, Notice, Row, Screen } from "@/components/ui";
import { OrderTimeline } from "@/components/OrderTimeline";
import { C, S } from "@/components/theme";
import { money, when } from "@/lib/format";
import type { OrderDetail } from "@/types";

export default function SellerOrder() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useApi(() => api.get<OrderDetail>(`/seller/orders/${id}`), [id]);
  const act = useAction();
  const [reason, setReason] = useState("");
  const [cancelMode, setCancelMode] = useState(false);
  const [paid, setPaid] = useState(false);

  const run = (path: string, body?: object) => act.run(async () => state.setData(await api.post<OrderDetail>(`/seller/orders/${id}/${path}`, body)));

  return (
    <Load state={state}>
      {(o) => {
        const can = (s: string) => o.allowed_actions?.includes(s);
        return (
          <Screen refreshing={state.refreshing} onRefresh={state.refresh}>
            <H1>{o.order_number}</H1>
            <Muted>Placed {when(o.created_at)}</Muted>
            <Card style={{ marginTop: S.md }}><OrderTimeline o={o} /></Card>

            <H2>Buyer</H2>
            <Card>
              <Row label="Name" value={o.contact_name} />
              <Row label="Phone" value={<Text style={{ color: C.brand, fontWeight: "600" }} onPress={() => Linking.openURL(`tel:${o.contact_phone}`)}>{o.contact_phone}</Text>} />
              {o.buyer_note && <Row label="Note" value={o.buyer_note} />}
              <Row label="Pickup at" value={o.pickup_location} />
            </Card>

            <H2>Items</H2>
            <Card>
              {o.items.map((i) => <Row key={i.product_id} label={`${i.product_name} × ${i.quantity}`} value={money(i.line_total_paise)} />)}
              <View style={{ height: 1, backgroundColor: C.border, marginVertical: S.sm }} />
              <Row label="Buyer pays" value={money(o.total_paise)} />
              <Row label={`CampCart fee (${(o.commission_rate_bps ?? 0) / 100}%)`} value={`− ${money(o.commission_paise)}`} />
              <Row label="You earn" value={money(o.seller_earning_paise)} />
            </Card>

            <InlineError message={act.error} />

            {o.status === "completed" && <Celebrate title="Order completed">You earned {money(o.seller_earning_paise)} on this order.</Celebrate>}

            {o.payment_method === "admin_upi" && o.status === "pending" && (
              <Notice tone="info">The buyer chose to pay CampCart by UPI. They’ll pay after you accept; CampCart confirms it and later pays you your share.</Notice>
            )}
            {o.payment_method === "admin_upi" && o.payment_status === "pending" && ["confirmed", "ready_for_collection"].includes(o.status) && (
              <Notice tone="info">Waiting for the buyer’s UPI payment to CampCart. Hand over only after CampCart confirms it.</Notice>
            )}
            {o.payment_method === "admin_upi" && o.payment_status === "paid" && o.status !== "completed" && <Notice tone="good">Paid to CampCart. Don’t collect money; just hand over the items.</Notice>}
            {o.payment_status === "refunded" && <Notice tone="info">CampCart refunded the buyer.</Notice>}
            {o.payment_method === "pay_on_collection" && o.status !== "completed" && o.status !== "cancelled" && (
              <Notice tone="info">Cash order: collect {money(o.total_paise)} at pickup. CampCart’s {money(o.commission_paise)} commission is added to what you owe CampCart.</Notice>
            )}

            {can("confirmed") && !cancelMode && (
              <View style={{ gap: S.sm, marginTop: S.md }}>
                <Button title="Accept order" busy={act.busy} onPress={() => run("accept")} />
                <Button variant="danger" title="Reject order" onPress={() => setCancelMode(true)} />
              </View>
            )}
            {can("ready_for_collection") && !cancelMode && (
              <View style={{ gap: S.sm, marginTop: S.md }}>
                <Button title="Mark ready for collection" busy={act.busy} onPress={() => run("ready")} />
                <Button variant="danger" title="Cancel order" onPress={() => setCancelMode(true)} />
              </View>
            )}
            {can("completed") && !cancelMode && (
              <Card style={{ marginTop: S.md }}>
                <Text style={{ color: C.text, fontWeight: "700", marginBottom: 4 }}>{o.payment_method === "admin_upi" ? "Hand over" : "Hand over & collect payment"}</Text>
                {o.payment_method === "admin_upi"
                  ? (o.payment_status === "paid" ? <Notice tone="good">Paid to CampCart. Just hand the items to {o.contact_name}.</Notice>
                    : <Notice tone="danger">Not paid yet. Wait for CampCart to confirm the buyer’s UPI payment.</Notice>)
                  : <Notice tone="info">Collect {money(o.total_paise)} from {o.contact_name} before confirming.</Notice>}
                <Checkbox checked={paid} onChange={setPaid}>{o.payment_method === "admin_upi" ? "I handed over the items." : `I handed over the item and received ${money(o.total_paise)} in cash (this reports it to CampCart).`}</Checkbox>
                <Button title="Complete order" busy={act.busy} disabled={!paid} onPress={() =>
                  alert("Complete this order?", "This records the payment and can't be undone.", [{ text: "Cancel" }, { text: "Complete", onPress: () => run("complete", { payment_received: true }) }])} />
                <Button variant="danger" title="Buyer didn't show up — cancel" onPress={() => setCancelMode(true)} style={{ marginTop: S.sm }} />
              </Card>
            )}
            {cancelMode && (
              <Card style={{ marginTop: S.md }}>
                <Input label="Reason (the buyer will see this)" value={reason} onChangeText={setReason} maxLength={500} />
                <View style={{ flexDirection: "row", gap: S.md }}>
                  <Button style={{ flex: 1 }} variant="secondary" title="Back" onPress={() => setCancelMode(false)} />
                  <Button style={{ flex: 1 }} variant="danger" title="Confirm" busy={act.busy} onPress={async () => {
                    if (reason.trim().length < 3) return act.setError("Give the buyer a short reason.");
                    await run(o.status === "pending" ? "reject" : "cancel", { reason: reason.trim() });
                    setCancelMode(false);
                  }} />
                </View>
              </Card>
            )}
            <Button variant="ghost" icon="flag-outline" title="Report a problem with this buyer" style={{ marginTop: S.lg }}
              onPress={() => router.push({ pathname: "/support/new", params: { type: "buyer_report", order_id: o.id, label: o.order_number } })} />
          </Screen>
        );
      }}
    </Load>
  );
}
