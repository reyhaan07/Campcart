import { FlatList, Pressable, Text, View, useWindowDimensions } from "react-native";
import { Link, router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { useAuth } from "@/contexts/AuthContext";
import { ProductCard } from "@/components/ProductCard";
import { Chip, Empty, H2, Load, Muted, Screen } from "@/components/ui";
import { C, R, S } from "@/components/theme";
import type { Category, ProductCard as P } from "@/types";

interface Home { featured: P[]; recent: P[]; popular: P[]; offers: P[]; recommended: P[]; categories: Category[] }

function Shelf({ title, items, width, seeAll }: { title: string; items: P[]; width: number; seeAll?: string }) {
  if (!items.length) return null;
  return (
    <>
      <H2 right={seeAll ? <Link href={seeAll as never} style={{ color: C.brand, fontWeight: "600" }}>See all</Link> : undefined}>{title}</H2>
      <FlatList horizontal data={items} keyExtractor={(p) => p.id} showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: S.md, paddingRight: S.lg }} renderItem={({ item }) => <ProductCard p={item} width={width} />} />
    </>
  );
}

export default function HomeScreen() {
  const { me } = useAuth();
  const state = useApi(() => api.get<Home>("/catalog/home"), []);
  const { width } = useWindowDimensions();
  const cardW = Math.min(170, (width - S.lg * 2 - S.md) / 2.2);

  return (
    <Screen refreshing={state.refreshing} onRefresh={state.refresh}>
      <Text style={{ fontSize: 22, fontWeight: "700", color: C.text }}>Hi{me?.full_name ? `, ${me.full_name.split(" ")[0]}` : ""} 👋</Text>
      <Muted>What do you need on campus today?</Muted>
      <View style={{ flexDirection: "row", gap: S.sm, marginTop: S.md }}>
        <Pressable accessibilityRole="search" onPress={() => router.push("/browse")}
          style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: S.sm, backgroundColor: "#fff", borderRadius: R.md, borderWidth: 1, borderColor: C.border, padding: S.md }}>
          <Ionicons name="search" size={18} color={C.muted} /><Text style={{ color: C.muted }}>Search books, calculators, notes…</Text>
        </Pressable>
        <Pressable accessibilityLabel="Wishlist" onPress={() => router.push("/wishlist")} style={{ backgroundColor: "#fff", borderRadius: R.md, borderWidth: 1, borderColor: C.border, padding: S.md }}>
          <Ionicons name="heart-outline" size={20} color={C.text} />
        </Pressable>
      </View>
      <Load state={state}>
        {(d) => (
          <>
            {d.categories.length > 0 && (
              <FlatList horizontal data={d.categories} keyExtractor={(c) => c.id} showsHorizontalScrollIndicator={false}
                style={{ marginTop: S.lg }} contentContainerStyle={{ gap: S.sm }}
                renderItem={({ item }) => <Chip label={item.name} onPress={() => router.push({ pathname: "/browse", params: { category_id: item.id } })} />} />
            )}
            <Shelf title="Featured" items={d.featured} width={cardW} />
            <Shelf title="Special offers" items={d.offers} width={cardW} seeAll="/browse?on_offer=1" />
            <Shelf title="Recommended for you" items={d.recommended} width={cardW} />
            <Shelf title="Popular on campus" items={d.popular} width={cardW} seeAll="/browse?sort=popular" />
            <Shelf title="Just added" items={d.recent} width={cardW} seeAll="/browse?sort=newest" />
            {!d.recent.length && <Empty icon="storefront-outline" title="No products yet" text="Sellers are setting up. Check back soon, or start selling yourself from your Account tab." />}
          </>
        )}
      </Load>
    </Screen>
  );
}
