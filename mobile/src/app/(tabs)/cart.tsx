import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/services/api";
import { useAction, useApi } from "@/hooks/useApi";
import { useAuth } from "@/contexts/AuthContext";
import { Backdrop, Button, Card, Empty, InlineError, Load, Muted, Notice, Price, Row, Screen, Stepper } from "@/components/ui";
import { C, R, S } from "@/components/theme";
import { money } from "@/lib/format";
import type { Cart } from "@/types";

const ISSUE: Record<string, string> = {
  unavailable: "No longer available — remove it to continue",
  out_of_stock: "Sold out — remove it to continue",
  insufficient_stock: "Not enough stock — lower the quantity",
};

export default function CartScreen() {
  const { refreshMe } = useAuth();
  const state = useApi(() => api.get<Cart>("/cart"), []);
  const act = useAction();

  const update = (fn: () => Promise<Cart>) => act.run(async () => { state.setData(await fn()); void refreshMe(); });

  return (
    <Load state={state}>
      {(cart) => !cart.items.length ? (
        <Backdrop>
          <Empty icon="cart-outline" title="Your cart is empty" text="Find something you need on campus."
            action={<Button title="Start browsing" onPress={() => router.push("/browse")} />} />
        </Backdrop>
      ) : (
        <Screen refreshing={state.refreshing} onRefresh={state.refresh} footer={
          <View style={{ gap: S.sm }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 16, color: C.muted }}>Total</Text>
              <Text style={{ color: C.text, fontSize: 18, fontWeight: "800" }}>{money(cart.total_paise)}</Text>
            </View>
            <Button title="Checkout" disabled={!cart.can_checkout || act.busy} onPress={() => router.push("/checkout")} />
          </View>
        }>
          <InlineError message={act.error} />
          {!cart.can_checkout && <Notice>Some items need your attention before you can check out.</Notice>}
          {cart.items.map((i) => (
            <Card key={i.product_id} style={{ flexDirection: "row", gap: S.md }}>
              <Pressable onPress={() => router.push({ pathname: "/product/[id]", params: { id: i.product_id } })}>
                <View style={{ width: 76, height: 76, borderRadius: R.md, overflow: "hidden", backgroundColor: C.surface }}>
                  {i.image_url && <Image source={{ uri: i.image_url }} style={{ flex: 1 }} contentFit="cover" />}
                </View>
              </Pressable>
              <View style={{ flex: 1, gap: 4 }}>
                <Text numberOfLines={2} style={{ fontWeight: "600", color: C.text }}>{i.name}</Text>
                <Muted>{i.store_name}</Muted>
                <Price price={i.price_paise} discount={i.discount_price_paise} size={14} />
                {i.issue && <Text style={{ color: C.danger, fontSize: 12 }}>{ISSUE[i.issue]}</Text>}
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
                  {i.available && i.stock > 0
                    ? <Stepper value={i.quantity} max={Math.min(i.stock, 99)}
                        onChange={(n) => update(() => api.put<Cart>(`/cart/items/${i.product_id}`, { quantity: n }))} />
                    : <View />}
                  <Pressable accessibilityLabel={`Remove ${i.name}`} hitSlop={10} onPress={() => update(() => api.del<Cart>(`/cart/items/${i.product_id}`))}>
                    <Ionicons name="trash-outline" size={20} color={C.muted} />
                  </Pressable>
                </View>
              </View>
            </Card>
          ))}
          <Card>
            <Row label="Subtotal" value={money(cart.subtotal_paise)} />
            {cart.charges.map((c) => <Row key={c.label} label={c.label} value={money(c.amount_paise)} />)}
            <Row label="Delivery" value="Campus pickup · free" />
          </Card>
        </Screen>
      )}
    </Load>
  );
}
