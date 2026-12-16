import { useState } from "react";
import { Text, View } from "react-native";
import { api } from "@/services/api";
import { useAction, useApi } from "@/hooks/useApi";
import { Badge, Body, Button, Card, Empty, InlineError, Input, Load, Muted, Screen } from "@/components/ui";
import { C, S } from "@/components/theme";
import { label, when } from "@/lib/format";

interface Complaint {
  id: string; complaint_number: string; type: string; subject: string; description: string; status: string; created_at: string; order_number: string | null;
  messages: { note: string; created_at: string; mine: boolean }[];
}

export default function SellerComplaints() {
  const state = useApi(() => api.get<Complaint[]>("/seller/complaints"), []);
  const act = useAction();
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [text, setText] = useState("");
  return (
    <Load state={state}>
      {(items) => (
        <Screen refreshing={state.refreshing} onRefresh={state.refresh}>
          {!items.length && <Empty icon="happy-outline" title="No complaints" text="Complaints about your orders or products will appear here." />}
          {items.map((c) => {
            const open = c.status === "open" || c.status === "investigating";
            return (
              <Card key={c.id}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ color: C.text, fontWeight: "700" }}>{c.complaint_number}</Text><Badge status={c.status} /></View>
                <Muted>{label(c.type)}{c.order_number ? ` · ${c.order_number}` : ""} · {when(c.created_at, false)}</Muted>
                <Text style={{ color: C.text, fontWeight: "600", marginTop: S.sm }}>{c.subject}</Text>
                <Body>{c.description}</Body>
                {c.messages.map((m, i) => (
                  <View key={i} style={{ backgroundColor: m.mine ? C.brandSoft : C.surface, borderRadius: 10, padding: S.sm, marginTop: S.sm }}>
                    <Body>{m.note}</Body><Muted>{when(m.created_at)}</Muted>
                  </View>
                ))}
                {open && (replyTo === c.id ? (
                  <View style={{ marginTop: S.md }}>
                    <Input label="Your reply (the buyer and admins will see it)" value={text} onChangeText={setText} multiline maxLength={4000} />
                    <InlineError message={act.error} />
                    <Button title="Send reply" busy={act.busy} disabled={!text.trim()} onPress={async () => {
                      const ok = await act.run(() => api.post(`/seller/complaints/${c.id}/reply`, { message: text.trim() }));
                      if (ok) { setText(""); setReplyTo(null); void state.reload(); }
                    }} />
                  </View>
                ) : <Button variant="secondary" title="Reply" style={{ marginTop: S.md }} onPress={() => setReplyTo(c.id)} />)}
              </Card>
            );
          })}
        </Screen>
      )}
    </Load>
  );
}
