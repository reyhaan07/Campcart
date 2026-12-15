import { useState } from "react";
import { FlatList, ScrollView, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { api } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { Chip, Empty, ErrorView, Loading } from "@/components/ui";
import { OrderRow } from "@/components/OrderRow";
import { C, S } from "@/components/theme";
import type { OrderSummary, Paged } from "@/types";

const FILTERS = [["", "All"], ["pending", "New"], ["confirmed", "To prepare"], ["ready_for_collection", "Ready"], ["completed", "Completed"], ["cancelled", "Cancelled"]] as const;

export default function SellerOrders() {
  const params = useLocalSearchParams<{ status?: string }>();
  const [status, setStatus] = useState(params.status ?? "");
  const state = useApi(() => api.get<Paged<OrderSummary>>("/seller/orders", { status: status || undefined, page_size: 50 }), [status]);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: S.sm, padding: S.lg, paddingBottom: S.sm }}>
        {FILTERS.map(([k, l]) => <Chip key={k} label={l} active={status === k} onPress={() => setStatus(k)} />)}
      </ScrollView>
      {state.error && !state.data ? <ErrorView message={state.error} onRetry={state.reload} /> : !state.data ? <Loading /> : (
        <FlatList data={state.data.items} keyExtractor={(o) => o.id} contentContainerStyle={{ padding: S.lg, gap: S.md }}
          refreshing={state.refreshing} onRefresh={state.refresh}
          renderItem={({ item }) => <OrderRow o={item} showEarning onPress={() => router.push({ pathname: "/seller/order/[id]", params: { id: item.id } })} />}
          ListEmptyComponent={<Empty icon="receipt-outline" title="No orders here" />} />
      )}
    </View>
  );
}
