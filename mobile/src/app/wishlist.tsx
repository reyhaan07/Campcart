import { FlatList, Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/services/api";
import { useAction, useApi } from "@/hooks/useApi";
import { Badge, Button, Empty, InlineError, Load, Muted, Price, Backdrop } from "@/components/ui";
import { C, R, S } from "@/components/theme";

interface WishItem {
  product_id: string; name: string; price_paise: number; discount_price_paise: number | null; stock: number;
  store_name: string; available: boolean; in_stock: boolean; image_url: string | null;
}

export default function Wishlist() {
  const state = useApi(() => api.get<WishItem[]>("/wishlist"), []);
  const act = useAction();
  const remove = (id: string) => act.run(async () => { await api.del(`/wishlist/${id}`); state.setData((state.data ?? []).filter((i) => i.product_id !== id)); });
  const moveToCart = (id: string) => act.run(async () => { await api.put(`/cart/items/${id}`, { quantity: 1 }); await remove(id); });

  return (
    <Backdrop>
    <Load state={state}>
      {(items) => (
        <FlatList data={items} keyExtractor={(i) => i.product_id} contentContainerStyle={{ padding: S.lg, gap: S.md }}
          refreshing={state.refreshing} onRefresh={state.refresh}
          ListHeaderComponent={<InlineError message={act.error} />}
          ListEmptyComponent={<Empty icon="heart-outline" title="No saved items" text="Tap the heart on a product to save it for later." />}
          renderItem={({ item: i }) => (
            <View style={{ flexDirection: "row", gap: S.md, backgroundColor: C.card, borderRadius: R.lg, padding: S.md, borderWidth: 1, borderColor: C.border }}>
              <Pressable disabled={!i.available} onPress={() => router.push({ pathname: "/product/[id]", params: { id: i.product_id } })}
                style={{ width: 72, height: 72, borderRadius: R.md, overflow: "hidden", backgroundColor: C.surface, opacity: i.available ? 1 : 0.4 }}>
                {i.image_url && <Image source={{ uri: i.image_url }} style={{ flex: 1 }} />}
              </Pressable>
              <View style={{ flex: 1, gap: 4 }}>
                <Text numberOfLines={2} style={{ color: C.text, fontWeight: "600" }}>{i.name}</Text>
                <Muted>{i.store_name}</Muted>
                {i.available ? <Price price={i.price_paise} discount={i.discount_price_paise} size={14} /> : <Badge status="cancelled" text="No longer available" />}
                <View style={{ flexDirection: "row", gap: S.sm, marginTop: 4 }}>
                  {i.in_stock && <Button title="Move to cart" onPress={() => moveToCart(i.product_id)} style={{ paddingVertical: 6, minHeight: 36 }} />}
                  {i.available && !i.in_stock && <Badge status="pending" text="Sold out" />}
                </View>
              </View>
              <Pressable accessibilityLabel={`Remove ${i.name} from wishlist`} hitSlop={10} onPress={() => remove(i.product_id)}>
                <Ionicons name="close" size={20} color={C.muted} />
              </Pressable>
            </View>
          )} />
      )}
    </Load>
    </Backdrop>
  );
}
