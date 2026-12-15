import { useState } from "react";
import { FlatList, Pressable, ScrollView, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { api } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { Badge, Button, Chip, Empty, ErrorView, Loading, Muted } from "@/components/ui";
import { C, R, S } from "@/components/theme";
import { money } from "@/lib/format";
import type { Paged } from "@/types";

interface Row { id: string; name: string; price_paise: number; discount_price_paise: number | null; stock: number; status: string; rejection_reason: string | null; category_name: string; image_url: string | null; sold_count: number }

const FILTERS = [["", "All"], ["approved", "Live"], ["submitted", "Submitted"], ["under_review", "In review"], ["rejected", "Rejected"], ["draft", "Drafts"], ["inactive", "Inactive"], ["suspended", "Suspended"]] as const;
const STATUS_TEXT: Record<string, string> = { approved: "Live", submitted: "Awaiting review", under_review: "In review", draft: "Draft", rejected: "Rejected", inactive: "Hidden", suspended: "Suspended" };

export default function SellerProducts() {
  const params = useLocalSearchParams<{ status?: string }>();
  const [status, setStatus] = useState(params.status ?? "");
  const state = useApi(() => api.get<Paged<Row>>("/seller/products", { status: status || undefined, page_size: 50 }), [status]);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: S.sm, padding: S.lg, paddingBottom: S.sm }}>
        {FILTERS.map(([k, l]) => <Chip key={k} label={l} active={status === k} onPress={() => setStatus(k)} />)}
      </ScrollView>
      {state.error && !state.data ? <ErrorView message={state.error} onRetry={state.reload} /> : !state.data ? <Loading /> : (
        <FlatList data={state.data.items} keyExtractor={(p) => p.id} contentContainerStyle={{ padding: S.lg, gap: S.md, paddingBottom: 100 }}
          refreshing={state.refreshing} onRefresh={state.refresh}
          ListEmptyComponent={<Empty icon="cube-outline" title="No products here" action={<Button icon="add" title="Add product" onPress={() => router.push("/seller/product-form")} />} />}
          renderItem={({ item: p }) => (
            <Pressable onPress={() => router.push({ pathname: "/seller/product-form", params: { id: p.id } })}
              style={{ flexDirection: "row", gap: S.md, backgroundColor: "#fff", borderRadius: R.lg, padding: S.md, borderWidth: 0.5, borderColor: C.border }}>
              <View style={{ width: 64, height: 64, borderRadius: R.md, overflow: "hidden", backgroundColor: "#F1F5F9" }}>
                {p.image_url && <Image source={{ uri: p.image_url }} style={{ flex: 1 }} />}
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <Text numberOfLines={1} style={{ fontWeight: "600" }}>{p.name}</Text>
                <Muted>{money(p.discount_price_paise ?? p.price_paise)} · Stock {p.stock} · Sold {p.sold_count}</Muted>
                <Badge status={p.status} text={STATUS_TEXT[p.status]} />
                {p.status === "rejected" && p.rejection_reason && <Text numberOfLines={2} style={{ color: C.danger, fontSize: 12 }}>{p.rejection_reason}</Text>}
              </View>
            </Pressable>
          )} />
      )}
      <View style={{ position: "absolute", right: S.lg, bottom: 28 }}>
        <Button icon="add" title="Add product" onPress={() => router.push("/seller/product-form")} />
      </View>
    </View>
  );
}
