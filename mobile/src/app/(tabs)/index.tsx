import { FlatList, Pressable, Text, View, useWindowDimensions } from "react-native";
import { Link, router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { useAuth } from "@/contexts/AuthContext";
import { ProductCard } from "@/components/ProductCard";
import { Chip, Empty, H2, Load, Muted, Screen } from "@/components/ui";
import { C, F, R, S } from "@/components/theme";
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
      <Text style={{ fontSize: 24, fontFamily: F.semibold, color: C.text }}>Hi{me?.full_name ? `, ${me.full_name.split(" ")[0]}` : ""} 👋</Text>
      <Muted>What do you need on campus today?</Muted>
      <View style={{ flexDirection: "row", gap: S.sm, marginTop: S.md }}>
        <Pressable accessibilityRole="search" onPress={() => router.push("/browse")}
          style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: S.sm, backgroundColor: "rgba(236,234,255,0.92)", borderRadius: R.lg, borderWidth: 1, borderColor: "rgba(255,255,255,0.6)", padding: S.md, boxShadow: "0 0 18px rgba(124,92,255,0.25)" }}>
          <Ionicons name="search" size={18} color="#B8860B" /><Text style={{ color: "#5B5785", fontFamily: F.regular }}>Search books, calculators, notes…</Text>
        </Pressable>
        <Pressable accessibilityLabel="Wishlist" onPress={() => router.push("/wishlist")} style={{ backgroundColor: "rgba(236,234,255,0.92)", borderRadius: R.lg, borderWidth: 1, borderColor: C.brand, padding: S.md, boxShadow: "0 0 14px rgba(255,194,26,0.35)" }}>
          <Ionicons name="heart-outline" size={20} color="#6D4AFF" />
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
