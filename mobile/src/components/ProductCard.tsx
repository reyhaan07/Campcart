import { Pressable, Text, View } from "react-native";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { C, R, S } from "./theme";
import { Price } from "./ui";
import type { ProductCard as P } from "@/types";

export function ProductCard({ p, width }: { p: P; width?: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${p.name}, ${p.store_name}`}
      onPress={() => router.push({ pathname: "/product/[id]", params: { id: p.id } })}
      style={({ pressed }) => [{ width, backgroundColor: C.card, borderRadius: R.lg, overflow: "hidden", borderWidth: 1, borderColor: C.border, opacity: pressed ? 0.9 : 1 }]}>
      <View style={{ aspectRatio: 1, backgroundColor: C.surface }}>
        {p.image_url && <Image source={{ uri: p.image_url }} style={{ flex: 1 }} contentFit="cover" transition={150} />}
        {!p.in_stock && (
          <View style={{ position: "absolute", left: 8, top: 8, backgroundColor: "rgba(15,23,42,0.75)", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
            <Text style={{ color: "#fff", fontSize: 11, fontWeight: "600" }}>Sold out</Text>
          </View>
        )}
        {p.discount_price_paise ? (
          <View style={{ position: "absolute", right: 8, top: 8, backgroundColor: C.brand, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
            <Text style={{ color: C.onBrand, fontSize: 11, fontWeight: "700" }}>-{Math.round(100 - (p.discount_price_paise / p.price_paise) * 100)}%</Text>
          </View>
        ) : null}
      </View>
      <View style={{ padding: S.sm + 2, gap: 4 }}>
        <Text numberOfLines={2} style={{ fontSize: 14, fontWeight: "500", color: C.text, minHeight: 36 }}>{p.name}</Text>
        <Price price={p.price_paise} discount={p.discount_price_paise} size={15} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {p.rating_avg != null && <><Ionicons name="star" size={12} color="#F59E0B" /><Text style={{ fontSize: 12, color: C.muted }}>{p.rating_avg.toFixed(1)}</Text></>}
          <Text numberOfLines={1} style={{ fontSize: 12, color: C.muted, flex: 1 }}>{p.rating_avg != null ? "· " : ""}{p.store_name}</Text>
        </View>
      </View>
    </Pressable>
  );
}
