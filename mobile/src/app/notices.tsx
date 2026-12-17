import { FlatList, RefreshControl, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { F } from "@/components/theme";
import { H } from "@/components/hub/theme";
import { AnimatedIcon } from "@/components/AnimatedIcon";
import { when } from "@/lib/format";
import type { Paged } from "@/types";

interface Notice { id: string; title: string; body: string | null; created_at: string; posted_by: string }

/** Campus notices posted by admins (Admin portal → Notices & events). */
export default function Notices() {
  const state = useApi(() => api.get<Paged<Notice>>("/campus/notices", { page_size: 50 }), []);
  return (
    <FlatList style={{ flex: 1, backgroundColor: H.bg }} contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
      data={state.data?.items ?? []} keyExtractor={(n) => n.id}
      refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={state.refresh} tintColor={H.blue} />}
      ListEmptyComponent={
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80 }}>
          {state.loading ? <AnimatedIcon name="loading" size={48} color={H.blue} label="Loading" /> : (
            <>
              <Ionicons name="megaphone-outline" size={48} color={H.faint} />
              <Text style={{ fontFamily: F.semibold, fontSize: 17, color: H.text, marginTop: 12 }}>{state.error ? "Couldn’t load notices" : "No notices yet"}</Text>
              <Text style={{ fontFamily: F.regular, fontSize: 14, color: H.muted, marginTop: 4, textAlign: "center" }}>
                {state.error ?? "College announcements will appear here."}
              </Text>
            </>
          )}
        </View>
      }
      renderItem={({ item: n }) => (
        <View style={{ backgroundColor: H.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: H.border, boxShadow: H.shadow, flexDirection: "row", gap: 12 }}>
          <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: "#FDECEC", alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="megaphone" size={20} color={H.red} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.semibold, fontSize: 15, color: H.text }}>{n.title}</Text>
            {n.body ? <Text selectable style={{ fontFamily: F.regular, fontSize: 14, color: H.muted, marginTop: 4, lineHeight: 20 }}>{n.body}</Text> : null}
            <Text style={{ fontFamily: F.regular, fontSize: 12, color: H.faint, marginTop: 6 }}>{when(n.created_at)} · {n.posted_by}</Text>
          </View>
        </View>
      )} />
  );
}
