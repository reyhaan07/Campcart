import { useState } from "react";
import { Text, View } from "react-native";
import { api } from "@/services/api";
import { useAction, useApi } from "@/hooks/useApi";
import { Badge, Button, Card, H2, InlineError, Input, Load, Muted, Notice, Row, Screen } from "@/components/ui";
import { C, S } from "@/components/theme";
import { money, toPaise, when } from "@/lib/format";
import type { Paged } from "@/types";

interface Earnings {
  summary: Record<string, number>;
  transactions: Paged<{ id: string; order_number: string; subtotal_paise: number; commission_rate_bps: number; commission_paise: number; seller_earning_paise: number; completed_at: string }>;
  payouts: { id: string; amount_paise: number; status: string; reference: string | null; note: string | null; processed_at: string | null; created_at: string }[];
}

export default function EarningsScreen() {
  const state = useApi(() => api.get<Earnings>("/seller/earnings", { page_size: 50 }), []);
  const act = useAction();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [done, setDone] = useState(false);

  return (
    <Load state={state}>
      {(e) => {
        const s = e.summary;
        const request = async () => {
          const p = toPaise(amount);
          if (!p) return act.setError("Enter an amount, e.g. 500.");
          if (p > s.available_for_payout_paise) return act.setError(`You can withdraw up to ${money(s.available_for_payout_paise)}.`);
          const ok = await act.run(() => api.post("/seller/payouts", { amount_paise: p, note: note.trim() || null }));
          if (ok) { setAmount(""); setNote(""); setDone(true); void state.reload(); }
        };
        return (
          <Screen refreshing={state.refreshing} onRefresh={state.refresh}>
            <Card>
              <Muted>Available to withdraw</Muted>
              <Text style={{ fontSize: 30, fontWeight: "800", color: C.good }}>{money(s.available_for_payout_paise)}</Text>
              <View style={{ height: 1, backgroundColor: C.border, marginVertical: S.md }} />
              <Row label="Total sales (completed)" value={money(s.gross_sales_paise)} />
              <Row label="Gross transaction value" value={money(s.gross_transaction_value_paise)} />
              <Row label="CampCart commission" value={`− ${money(s.commission_paise)}`} />
              <Row label="Refund deductions" value={`− ${money(s.refund_deductions_paise)}`} />
              <Row label="Net earnings" value={money(s.net_earnings_paise)} />
              <Row label="Paid out" value={money(s.completed_payouts_paise)} />
              <Row label="Payouts in progress" value={money(s.pending_payouts_paise)} />
              <Row label="Pending (orders not completed)" value={money(s.pending_earnings_paise)} />
              <Muted style={{ marginTop: S.sm }}>All figures are calculated by CampCart from your completed orders.</Muted>
            </Card>

            <H2>Request a payout</H2>
            {done && <Notice tone="good">Payout requested. An admin will transfer it and add the bank/UPI reference.</Notice>}
            {s.available_for_payout_paise > 0 ? (
              <Card>
                <Input label="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
                <Input label="UPI ID or note for admin (optional)" value={note} onChangeText={setNote} maxLength={300} />
                <InlineError message={act.error} />
                <Button title="Request payout" busy={act.busy} onPress={request} />
              </Card>
            ) : <Muted>Complete orders to build up a balance you can withdraw.</Muted>}

            <H2>Payouts</H2>
            {e.payouts.length ? e.payouts.map((p) => (
              <Card key={p.id}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ fontWeight: "700" }}>{money(p.amount_paise)}</Text><Badge status={p.status} /></View>
                <Muted>Requested {when(p.created_at)}{p.processed_at ? ` · processed ${when(p.processed_at)}` : ""}</Muted>
                {p.reference && <Muted>Ref: {p.reference}</Muted>}
              </Card>
            )) : <Muted>No payouts yet.</Muted>}

            <H2>Completed orders</H2>
            {e.transactions.items.length ? e.transactions.items.map((t) => (
              <Card key={t.id}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ fontWeight: "600" }}>{t.order_number}</Text><Text style={{ fontWeight: "700", color: C.good }}>{money(t.seller_earning_paise)}</Text></View>
                <Muted>{money(t.subtotal_paise)} − {t.commission_rate_bps / 100}% fee ({money(t.commission_paise)}) · {when(t.completed_at, false)}</Muted>
              </Card>
            )) : <Muted>No completed orders yet.</Muted>}
          </Screen>
        );
      }}
    </Load>
  );
}
