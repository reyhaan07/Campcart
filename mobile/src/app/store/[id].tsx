import { View, useWindowDimensions } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { api } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { ProductCard } from "@/components/ProductCard";
import { Body, Card, Empty, H1, H2, Load, Muted, Screen } from "@/components/ui";
import { S } from "@/components/theme";
import { when } from "@/lib/format";
import type { ProductCard as P } from "@/types";

interface Store { id: string; store_name: string; description: string | null; pickup_location: string; created_at: string; products: P[] }

export default function StoreScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useApi(() => api.get<Store>(`/catalog/sellers/${id}`), [id]);
  const { width } = useWindowDimensions();
  const w = (width - S.lg * 2 - S.md) / 2;
  return (
    <Load state={state}>
      {(s) => (
        <Screen>
          <Stack.Screen options={{ title: s.store_name }} />
          <H1>{s.store_name}</H1>
          <Card>
            {s.description && <Body>{s.description}</Body>}
            <Muted>Pickup: {s.pickup_location}</Muted>
            <Muted>Selling since {when(s.created_at, false)}</Muted>
          </Card>
          <H2>Products ({s.products.length})</H2>
          {s.products.length ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: S.md }}>
              {s.products.map((p) => <ProductCard key={p.id} p={p} width={w} />)}
            </View>
          ) : <Empty title="No products listed right now" />}
        </Screen>
      )}
    </Load>
  );
}
