import { useEffect, useState } from "react";
import { alert } from "@/lib/alert";
import { FlatList, Pressable, Text, View, useWindowDimensions } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/services/api";
import { useAction, useApi } from "@/hooks/useApi";
import { useAuth } from "@/contexts/AuthContext";
import { Badge, Body, Button, Card, H2, InlineError, Load, Muted, Price, Row, Screen, Stepper } from "@/components/ui";
import { C, S } from "@/components/theme";
import { when } from "@/lib/format";
import type { ProductDetail } from "@/types";

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me, refreshMe } = useAuth();
  const state = useApi(() => api.get<ProductDetail>(`/catalog/products/${id}`), [id]);
  const act = useAction();
  const [qty, setQty] = useState(1);
  const [imgIdx, setImgIdx] = useState(0);
  const [wished, setWished] = useState(false);
  const { width } = useWindowDimensions();
  useEffect(() => {
    api.get<{ product_id: string }[]>("/wishlist").then((w) => setWished(w.some((x) => x.product_id === id))).catch(() => {});
  }, [id]);

  return (
    <Load state={state}>
      {(p) => {
        const own = p.seller_id === me?.id;
        const canBuy = p.in_stock && !own;
        const addToCart = async (thenCheckout: boolean) => {
          const ok = await act.run(() => api.put(`/cart/items/${p.id}`, { quantity: qty }));
          if (ok === undefined) return;
          void refreshMe();
          if (thenCheckout) router.push({ pathname: "/checkout", params: { buy_now: p.id, qty: String(qty) } });
          else alert("Added to cart", `${p.name} × ${qty}`, [{ text: "Keep shopping" }, { text: "View cart", onPress: () => router.push("/cart") }]);
        };
        const toggleWish = () => act.run(async () => {
          if (wished) await api.del(`/wishlist/${p.id}`); else await api.post("/wishlist", { product_id: p.id });
          setWished(!wished);
        });
        return (
          <>
            <Stack.Screen options={{ title: "", headerRight: () => !own ? (
              <Pressable onPress={toggleWish} accessibilityLabel={wished ? "Remove from wishlist" : "Add to wishlist"} hitSlop={10}>
                <Ionicons name={wished ? "heart" : "heart-outline"} size={24} color={wished ? C.danger : C.text} />
              </Pressable>) : null }} />
            <Screen padded={false} footer={canBuy ? (
              <View style={{ flexDirection: "row", gap: S.md, alignItems: "center" }}>
                <Stepper value={qty} onChange={setQty} max={Math.min(p.stock, 99)} />
                <Button style={{ flex: 1 }} variant="secondary" title="Add to cart" busy={act.busy} onPress={() => addToCart(false)} />
                <Button style={{ flex: 1 }} title="Buy now" disabled={act.busy} onPress={() => addToCart(true)} />
              </View>) : undefined}>
              <FlatList horizontal pagingEnabled data={p.images.length ? p.images : [{ url: null, path: "none" }]} keyExtractor={(i) => i.path}
                showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setImgIdx(Math.round(e.nativeEvent.contentOffset.x / width))}
                renderItem={({ item }) => (
                  <View style={{ width, aspectRatio: 1, backgroundColor: C.surface }}>
                    {item.url && <Image source={{ uri: item.url }} style={{ flex: 1 }} contentFit="cover" accessibilityLabel={p.name} />}
                  </View>)} />
              {p.images.length > 1 && (
                <View style={{ flexDirection: "row", justifyContent: "center", gap: 6, marginTop: S.sm }}>
                  {p.images.map((_, i) => <View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: i === imgIdx ? C.brand : C.faint }} />)}
                </View>
              )}
              <View style={{ padding: S.lg }}>
                <Muted>{p.category_name}</Muted>
                <Text style={{ fontSize: 21, fontWeight: "700", color: C.text, marginVertical: 4 }}>{p.name}</Text>
                <Price price={p.price_paise} discount={p.discount_price_paise} size={22} />
                <View style={{ flexDirection: "row", alignItems: "center", gap: S.sm, marginTop: S.sm }}>
                  {p.in_stock ? <Badge status="approved" text={p.stock <= 3 ? `Only ${p.stock} left` : "In stock"} /> : <Badge status="cancelled" text="Sold out" />}
                  {p.rating_avg != null && <><Ionicons name="star" size={14} color="#F59E0B" /><Muted>{p.rating_avg.toFixed(1)} ({p.rating_count})</Muted></>}
                </View>
                <InlineError message={act.error} />
                {own && <Muted style={{ marginTop: S.md }}>This is your listing.</Muted>}

                <H2>Description</H2>
                <Body>{p.description || "No description."}</Body>
                {p.attributes.length > 0 && <Card style={{ marginTop: S.md }}>{p.attributes.map((a) => <Row key={a.name} label={a.name} value={a.value} />)}</Card>}

                <H2>Seller</H2>
                <Pressable onPress={() => router.push({ pathname: "/store/[id]", params: { id: p.seller.id } })}>
                  <Card style={{ flexDirection: "row", alignItems: "center", gap: S.md }}>
                    <Ionicons name="storefront-outline" size={26} color={C.brand} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: C.text, fontWeight: "700" }}>{p.seller.store_name}</Text>
                      <Muted>Pickup: {p.seller.pickup_location}</Muted>
                      <Muted>{p.seller.completed_orders} completed orders</Muted>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={C.faint} />
                  </Card>
                </Pressable>

                <H2>Reviews</H2>
                {p.reviews.length ? p.reviews.map((r) => (
                  <Card key={r.id}>
                    <View style={{ flexDirection: "row", gap: 2, marginBottom: 4 }}>
                      {[1, 2, 3, 4, 5].map((n) => <Ionicons key={n} name={n <= r.rating ? "star" : "star-outline"} size={14} color="#F59E0B" />)}
                    </View>
                    {r.comment && <Body>{r.comment}</Body>}
                    <Muted>{r.buyer_name} · {when(r.created_at, false)}</Muted>
                  </Card>
                )) : <Muted>No reviews yet. Only buyers who collected the item can review it.</Muted>}

                {!own && <Button style={{ marginTop: S.xl }} variant="ghost" icon="flag-outline" title="Report this product"
                  onPress={() => router.push({ pathname: "/support/new", params: { type: "product_report", product_id: p.id, label: p.name } })} />}
              </View>
            </Screen>
          </>
        );
      }}
    </Load>
  );
}
