import { useState } from "react";
import { FlatList, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { api } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { Chip, Empty, ErrorView, Loading } from "@/components/ui";
import { OrderRow } from "@/components/OrderRow";
import { C, S } from "@/components/theme";
import type { OrderSummary, Paged } from "@/types";

const FILTERS = [["", "All"], ["pending", "Waiting"], ["confirmed", "Confirmed"], ["ready_for_collection", "Ready"], ["completed", "Completed"], ["cancelled", "Cancelled"]] as const;

export default function Orders() {
  const [status, setStatus] = useState("");
  const state = useApi(() => api.get<Paged<OrderSummary>>("/orders", { status: status || undefined, page_size: 50 }), [status]);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: S.sm, padding: S.lg, paddingBottom: S.sm }}>
        {FILTERS.map(([k, l]) => <Chip key={k} label={l} active={status === k} onPress={() => setStatus(k)} />)}
      </ScrollView>
      {state.error && !state.data ? <ErrorView message={state.error} onRetry={state.reload} /> : !state.data ? <Loading /> : (
        <FlatList data={state.data.items} keyExtractor={(o) => o.id} contentContainerStyle={{ padding: S.lg, gap: S.md }}
          refreshing={state.refreshing} onRefresh={state.refresh}
          renderItem={({ item }) => <OrderRow o={item} onPress={() => router.push({ pathname: "/order/[id]", params: { id: item.id } })} />}
          ListEmptyComponent={<Empty icon="receipt-outline" title="No orders yet" text="Orders you place will appear here so you can track them." />} />
      )}
    </View>
  );
}
