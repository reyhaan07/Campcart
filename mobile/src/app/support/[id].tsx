import { useState } from "react";
import { Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { api } from "@/services/api";
import { useAction, useApi } from "@/hooks/useApi";
import { Badge, Body, Button, Card, H1, H2, InlineError, Input, Load, Muted, Notice, Screen } from "@/components/ui";
import { C, S } from "@/components/theme";
import { label, when } from "@/lib/format";

interface Complaint {
  id: string; complaint_number: string; type: string; subject: string; description: string; status: string;
  resolution: string | null; created_at: string; order_number: string | null; evidence_count: number;
  messages: { note: string; created_at: string; mine: boolean; status_change: string | null }[];
}

export default function ComplaintScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useApi(() => api.get<Complaint>(`/complaints/${id}`), [id]);
  const act = useAction();
  const [msg, setMsg] = useState("");
  return (
    <Load state={state}>
      {(c) => {
        const closed = c.status === "resolved" || c.status === "rejected";
        return (
          <Screen refreshing={state.refreshing} onRefresh={state.refresh}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <H1>{c.complaint_number}</H1><Badge status={c.status} />
            </View>
            <Muted>{label(c.type)}{c.order_number ? ` · ${c.order_number}` : ""} · {when(c.created_at)}</Muted>
            <Card style={{ marginTop: S.md }}>
              <Text style={{ color: C.text, fontWeight: "700", marginBottom: 4 }}>{c.subject}</Text>
              <Body>{c.description}</Body>
              {c.evidence_count > 0 && <Muted style={{ marginTop: S.sm }}>{c.evidence_count} photo(s) attached</Muted>}
            </Card>
            {c.resolution && <Notice tone={c.status === "resolved" ? "good" : "warn"}>Outcome: {c.resolution}</Notice>}
            <H2>Messages</H2>
            {c.messages.length ? c.messages.map((m, i) => (
              <View key={i} style={{ alignSelf: m.mine ? "flex-end" : "flex-start", maxWidth: "85%", backgroundColor: m.mine ? C.brandSoft : C.card, borderRadius: 12, padding: S.md, marginBottom: S.sm, borderWidth: 1, borderColor: m.mine ? "rgba(255,194,26,0.35)" : C.border }}>
                <Body>{m.note}</Body>
                <Muted style={{ marginTop: 2 }}>{m.mine ? "You" : "CampCart"} · {when(m.created_at)}</Muted>
              </View>
            )) : <Muted>An admin will look at this soon. Replies appear here.</Muted>}
            {!closed && (
              <View style={{ marginTop: S.md }}>
                <Input label="Add a message" value={msg} onChangeText={setMsg} multiline maxLength={4000} />
                <InlineError message={act.error} />
                <Button title="Send" busy={act.busy} disabled={!msg.trim()} onPress={async () => {
                  const r = await act.run(() => api.post<Complaint>(`/complaints/${c.id}/messages`, { message: msg.trim() }));
                  if (r) { state.setData(r); setMsg(""); }
                }} />
              </View>
            )}
          </Screen>
        );
      }}
    </Load>
  );
}
