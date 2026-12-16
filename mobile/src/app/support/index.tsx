import { FlatList, Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { api } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { Badge, Button, Empty, Load, Muted, Backdrop } from "@/components/ui";
import { C, R, S } from "@/components/theme";
import { label, when } from "@/lib/format";

interface Complaint { id: string; complaint_number: string; type: string; subject: string; status: string; created_at: string; order_number: string | null }

export default function Support() {
  const state = useApi(() => api.get<Complaint[]>("/complaints"), []);
  return (
    <Backdrop>
    <Load state={state}>
      {(items) => (
        <FlatList data={items} keyExtractor={(c) => c.id} contentContainerStyle={{ padding: S.lg, gap: S.md }}
          refreshing={state.refreshing} onRefresh={state.refresh}
          ListHeaderComponent={<Button icon="add" title="Report a problem" onPress={() => router.push({ pathname: "/support/new", params: { type: "other" } })} />}
          ListEmptyComponent={<Empty icon="chatbubbles-outline" title="No complaints" text="If something goes wrong with an order or a user, report it and an admin will help." />}
          renderItem={({ item: c }) => (
            <Pressable onPress={() => router.push({ pathname: "/support/[id]", params: { id: c.id } })}
              style={{ backgroundColor: C.card, borderRadius: R.lg, padding: S.lg, borderWidth: 1, borderColor: C.border, gap: 4 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ color: C.text, fontWeight: "700" }}>{c.complaint_number}</Text><Badge status={c.status} />
              </View>
              <Text numberOfLines={2} style={{ color: C.text }}>{c.subject}</Text>
              <Muted>{label(c.type)}{c.order_number ? ` · ${c.order_number}` : ""} · {when(c.created_at, false)}</Muted>
            </Pressable>
          )} />
      )}
    </Load>
    </Backdrop>
  );
}
