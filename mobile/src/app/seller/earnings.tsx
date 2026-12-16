import { useState } from "react";
import { Linking, Text, View } from "react-native";
import { api } from "@/services/api";
import { useApi } from "@/hooks/useApi";
import { Button, Card, H2, InlineError, Load, Muted, Row, Screen } from "@/components/ui";
import { C, S } from "@/components/theme";
import { money, when } from "@/lib/format";
import type { Paged } from "@/types";

interface Balance {
  upi_earnings_paise: number; cash_commission_paise: number; paid_to_seller_paise: number; collected_from_seller_paise: number;
  balance_paise: number; owed_to_seller_paise: number; owed_by_seller_paise: number;
}
interface Earnings {
  summary: Record<string, number> & { balance: Balance };
  transactions: Paged<{ id: string; order_number: string; subtotal_paise: number; commission_rate_bps: number; commission_paise: number; seller_earning_paise: number; payment_method: string; completed_at: string }>;
  settlements: { id: string; direction: string; amount_paise: number; method: string; reference: string | null; note: string | null; created_at: string }[];
  upi: { enabled: boolean; upi_id: string; payee_name: string };
}

export default function EarningsScreen() {
  const state = useApi(() => api.get<Earnings>("/seller/earnings", { page_size: 50 }), []);
  const [err, setErr] = useState<string | null>(null);

  return (
    <Load state={state}>
      {(e) => {
        const s = e.summary;
        const b = s.balance;
        const payCommission = async () => {
          const uri = `upi://pay?pa=${encodeURIComponent(e.upi.upi_id)}&pn=${encodeURIComponent(e.upi.payee_name)}&am=${(b.owed_by_seller_paise / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent("CampCart commission")}`;
          try { await Linking.openURL(uri); } catch { setErr(`No UPI app found. Pay ${money(b.owed_by_seller_paise)} to ${e.upi.upi_id}.`); }
        };
        return (
          <Screen refreshing={state.refreshing} onRefresh={state.refresh}>
            <Card>
              {b.balance_paise > 0 ? (
                <><Muted>CampCart owes you</Muted><Text style={{ fontSize: 30, fontWeight: "800", color: C.good }}>{money(b.owed_to_seller_paise)}</Text>
                  <Muted>Your share of UPI orders. CampCart sends it to you and records the reference here.</Muted></>
              ) : b.balance_paise < 0 ? (
                <><Muted>You owe CampCart</Muted><Text style={{ fontSize: 30, fontWeight: "800", color: C.danger }}>{money(b.owed_by_seller_paise)}</Text>
                  <Muted>Commission on cash orders you collected. Pay CampCart; an admin records it.</Muted></>
              ) : (
                <><Muted>Balance with CampCart</Muted><Text style={{ color: C.text, fontSize: 30, fontWeight: "800" }}>Settled</Text></>
              )}
              {b.balance_paise < 0 && e.upi.enabled && (
                <View style={{ marginTop: S.md }}>
                  <Button title={`Pay ${money(b.owed_by_seller_paise)} by UPI`} icon="open-outline" onPress={payCommission} />
                  <Muted style={{ marginTop: 4 }}>To {e.upi.upi_id}. Send the UPI reference to the CampCart admin.</Muted>
                </View>
              )}
              <InlineError message={err} />
              <View style={{ height: 1, backgroundColor: C.border, marginVertical: S.md }} />
              <Row label="UPI orders (your share)" value={money(b.upi_earnings_paise)} />
              <Row label="Commission on cash orders" value={`− ${money(b.cash_commission_paise)}`} />
              <Row label="CampCart paid you" value={`− ${money(b.paid_to_seller_paise)}`} />
              <Row label="You paid CampCart" value={`+ ${money(b.collected_from_seller_paise)}`} />
              <View style={{ height: 1, backgroundColor: C.border, marginVertical: S.sm }} />
              <Row label="Total sales (completed)" value={money(s.gross_sales_paise)} />
              <Row label="CampCart commission (all)" value={money(s.commission_paise)} />
              <Row label="Pending (orders not completed)" value={money(s.pending_earnings_paise)} />
            </Card>

            <H2>Settlements</H2>
            {e.settlements.length ? e.settlements.map((t) => (
              <Card key={t.id}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={{ color: C.text, fontWeight: "700" }}>{t.direction === "to_seller" ? "CampCart paid you" : "You paid CampCart"}</Text>
                  <Text style={{ color: C.text, fontWeight: "700" }}>{money(t.amount_paise)}</Text>
                </View>
                <Muted>{when(t.created_at)} · {t.method.toUpperCase()}{t.reference ? ` · Ref ${t.reference}` : ""}</Muted>
                {t.note && <Muted>{t.note}</Muted>}
              </Card>
            )) : <Muted>No settlements yet.</Muted>}

            <H2>Completed orders</H2>
            {e.transactions.items.length ? e.transactions.items.map((t) => (
              <Card key={t.id}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ color: C.text, fontWeight: "600" }}>{t.order_number}</Text><Text style={{ fontWeight: "700", color: C.good }}>{money(t.seller_earning_paise)}</Text></View>
                <Muted>{money(t.subtotal_paise)} − {t.commission_rate_bps / 100}% fee ({money(t.commission_paise)}) · {t.payment_method === "admin_upi" ? "UPI to CampCart" : "Cash"} · {when(t.completed_at, false)}</Muted>
              </Card>
            )) : <Muted>No completed orders yet.</Muted>}
          </Screen>
        );
      }}
    </Load>
  );
}
