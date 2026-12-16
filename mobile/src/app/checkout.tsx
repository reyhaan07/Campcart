import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api } from "@/services/api";
import { useAction, useApi } from "@/hooks/useApi";
import { useAuth } from "@/contexts/AuthContext";
import { Button, Card, Checkbox, H2, InlineError, Input, Load, Muted, Notice, Row, Screen } from "@/components/ui";
import { C, S } from "@/components/theme";
import { money, newIdempotencyKey } from "@/lib/format";
import type { Cart, OrderDetail } from "@/types";

const PHONE = /^\+?[0-9]{10,15}$/;

export default function Checkout() {
  const { buy_now, qty } = useLocalSearchParams<{ buy_now?: string; qty?: string }>();
  const { me, refreshMe } = useAuth();
  const cart = useApi(() => api.get<Cart>("/cart"), [], { refetchOnFocus: false });
  const payOpts = useApi(() => api.get<{ cash: boolean; admin_upi: boolean }>("/catalog/payment-options"), [], { refetchOnFocus: false });
  const upiAvailable = !!payOpts.data?.admin_upi;
  const [method, setMethod] = useState<"pay_on_collection" | "admin_upi">("pay_on_collection");
  const upi = method === "admin_upi" && upiAvailable;
  const act = useAction();
  const [name, setName] = useState(me?.full_name ?? "");
  const [phone, setPhone] = useState(me?.phone ?? "");
  const [note, setNote] = useState("");
  const [agree, setAgree] = useState(false);
  // One key per checkout screen: a double tap or a retry after a network error can't create two orders.
  const [idemKey] = useState(newIdempotencyKey);

  return (
    <Load state={cart}>
      {(c) => {
        const lines = buy_now ? c.items.filter((i) => i.product_id === buy_now) : c.items;
        const total = lines.reduce((s, i) => s + i.unit_price_paise * (buy_now ? Number(qty ?? i.quantity) : i.quantity), 0);
        const sellers = [...new Set(lines.map((i) => i.store_name))];
        const blocked = lines.some((i) => i.issue);
        const place = async () => {
          if (name.trim().length < 2) return act.setError("Enter the name the seller should expect.");
          if (!PHONE.test(phone.replace(/\s/g, ""))) return act.setError("Enter a valid mobile number so the seller can reach you.");
          if (!agree) return act.setError(upi ? "Confirm you will pay CampCart by UPI and collect at the pickup point." : "Confirm you will collect and pay at pickup.");
          const res = await act.run(() => api.post<{ orders: OrderDetail[] }>("/orders/checkout", {
            idempotency_key: idemKey, contact_name: name.trim(), contact_phone: phone.replace(/\s/g, ""),
            buyer_note: note.trim() || null, payment_method: upi ? "admin_upi" : "pay_on_collection",
            items: buy_now ? [{ product_id: buy_now, quantity: Number(qty ?? 1) }] : undefined,
          }));
          if (!res) return;
          void refreshMe();
          const first = res.orders[0];
          router.dismissAll();
          router.replace("/orders");
          router.push({ pathname: "/order/[id]", params: { id: first.id, placed: res.orders.length > 1 ? String(res.orders.length) : "1" } });
        };
        const issues = act.error && act.error.includes("can't be ordered");
        return (
          <Screen footer={
            <View style={{ gap: S.sm }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ color: C.muted, fontSize: 16 }}>{upi ? "Pay CampCart by UPI" : "Pay cash at pickup"}</Text>
                <Text style={{ color: C.text, fontWeight: "800", fontSize: 18 }}>{money(total)}</Text>
              </View>
              <Button title="Place order" busy={act.busy} disabled={!lines.length || blocked} onPress={place} />
            </View>
          }>
            {!lines.length && <Notice>Nothing to check out. Your cart may have changed.</Notice>}
            {blocked && <Notice tone="danger">Some items are no longer available in that quantity. Go back to your cart to fix them.</Notice>}
            {sellers.length > 1 && <Notice tone="info">Your items come from {sellers.length} sellers, so this creates {sellers.length} separate orders, each collected from its seller.</Notice>}

            <H2>Order summary</H2>
            <Card>
              {lines.map((i) => {
                const q = buy_now ? Number(qty ?? i.quantity) : i.quantity;
                return <Row key={i.product_id} label={`${i.name} × ${q}`} value={money(i.unit_price_paise * q)} />;
              })}
              <View style={{ height: 1, backgroundColor: C.border, marginVertical: S.sm }} />
              <Row label="Delivery" value="Campus pickup · free" />
              <Row label="Total" value={money(total)} />
              <Muted style={{ marginTop: 4 }}>Prices are confirmed by CampCart when you place the order.</Muted>
            </Card>

            <H2>Pickup</H2>
            <Card>{[...new Map(lines.map((i) => [i.store_name, i.pickup_location])).entries()].map(([s, loc]) => <Row key={s} label={s} value={loc} />)}</Card>

            <H2>Contact details</H2>
            <Input label="Name" value={name} onChangeText={setName} autoComplete="name" />
            <Input label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" hint="Shared with the seller only for this order" />
            <Input label="Note for the seller (optional)" value={note} onChangeText={setNote} multiline maxLength={500} />

            <H2>Payment</H2>
            <PayOption selected={!upi} onPress={() => setMethod("pay_on_collection")} title="Cash at pickup"
              text="Pay the seller in cash when you collect the item." />
            {upiAvailable ? (
              <PayOption selected={upi} onPress={() => setMethod("admin_upi")} title="Pay CampCart by UPI"
                text="After the seller accepts, scan CampCart’s QR (or open your UPI app) and enter the 12-digit reference number. CampCart confirms it." />
            ) : <Muted style={{ marginBottom: S.sm }}>UPI payment is not available yet.</Muted>}
            {upi && sellers.length > 1 && <Notice tone="info">Each seller’s order is paid separately, once that seller accepts it.</Notice>}
            <Checkbox checked={agree} onChange={setAgree}>{upi ? "I’ll pay CampCart by UPI when the seller accepts, and collect from the pickup point." : "I’ll collect from the pickup point and pay the seller at handover."}</Checkbox>
            <InlineError message={act.error} />
            {issues && act.error && <Button variant="secondary" title="Review cart" onPress={() => router.back()} />}
          </Screen>
        );
      }}
    </Load>
  );
}

function PayOption({ selected, onPress, title, text }: { selected: boolean; onPress: () => void; title: string; text: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={title}
      style={{ borderWidth: selected ? 2 : 1, borderColor: selected ? C.brand : C.border, borderRadius: 12, padding: S.md, marginBottom: S.sm, backgroundColor: C.card }}>
      <Text style={{ color: C.text, fontWeight: "700" }}>{title}</Text>
      <Muted>{text}</Muted>
    </Pressable>
  );
}
