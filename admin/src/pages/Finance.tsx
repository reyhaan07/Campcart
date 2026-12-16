import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, type Paged } from "../services/api";
import { useApi } from "../hooks/useApi";
import { Badge, Button, Card, cx, Loadable, PageHeader, Pagination, Select, Stat, Table } from "../components/ui";
import { BalanceText, SettlementDialog, type Balance } from "../components/Settlement";
import { UpiReviewList, type UpiClaim } from "../components/UpiReview";
import { date, label, money } from "../lib/format";

interface Summary { [k: string]: number }
interface Payment {
  id: string; provider: string; provider_payment_id: string | null; amount_paise: number; status: string; failure_reason: string | null;
  verified_at: string | null; created_at: string; order_id: string; order_number: string; buyer_name: string; store_name: string;
}
interface BalanceRow extends Balance { seller_id: string; store_name: string; full_name: string; email: string; status: string; payout_upi_id: string | null }

const TABS = [["upi", "UPI to check"], ["balances", "Seller balances"], ["payments", "All payments"]] as const;

export default function Finance() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "upi";
  const status = params.get("status") ?? "";
  const page = Number(params.get("page") ?? 1);
  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); if (k !== "page") n.delete("page"); return n; });

  const summary = useApi(() => api.get<Summary>("/admin/finance/summary"), []);
  const upi = useApi(() => tab === "upi" ? api.get<{ items: UpiClaim[]; upi: { enabled: boolean; upi_id: string } }>("/admin/payments/upi-pending") : Promise.resolve(null), [tab]);
  const balances = useApi(() => tab === "balances" ? api.get<{ items: BalanceRow[]; totals: Record<string, number> }>("/admin/finance/balances") : Promise.resolve(null), [tab]);
  const payments = useApi(() => tab === "payments" ? api.get<Paged<Payment>>("/admin/finance/payments", { status, page }) : Promise.resolve(null), [tab, status, page]);
  const [settling, setSettling] = useState<BalanceRow | null>(null);

  return (
    <>
      <PageHeader title="Finance" subtitle="UPI payments to CampCart are confirmed by an admin. Cash goes to the seller, who owes CampCart the commission." />
      <Loadable state={summary}>
        {(s) => (
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Platform commission" value={money(s.platform_commission_paise)} hint="Completed orders" />
            <Stat label="Collected" value={money(s.collected_paise)} hint={`${s.successful} confirmed payments`} />
            <Stat label="Payments to check" value={s.pending} tone={s.pending ? "warn" : "default"} />
            <Stat label="Refunded" value={money(s.refunded_paise)} />
          </div>
        )}
      </Loadable>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg bg-slate-100 p-1" role="tablist">
          {TABS.map(([t, name]) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => { set("tab", t); set("status", ""); }}
              className={cx("rounded-md px-3 py-1.5 text-sm font-medium", tab === t ? "bg-white shadow-sm" : "text-slate-600")}>{name}</button>
          ))}
        </div>
        {tab === "payments" && <Select value={status} onChange={(v) => set("status", v)} placeholder="Any status" options={["pending", "paid", "failed", "refunded"]} />}
      </div>

      {tab === "upi" && (
        <Loadable state={upi}>
          {(d) => d && (
            <Card padded={false} title={d.upi.enabled ? `Paid to ${d.upi.upi_id}` : undefined}>
              {!d.upi.enabled && <p className="px-5 py-3 text-sm text-amber-700">UPI payments are off. Add CampCart's UPI ID in <Link className="underline" to="/settings">Settings</Link> to offer them to buyers.</p>}
              <UpiReviewList items={d.items} upiId={d.upi.upi_id} onChanged={() => { void upi.reload(); void summary.reload(); }} />
            </Card>
          )}
        </Loadable>
      )}

      {tab === "balances" && (
        <Loadable state={balances}>
          {(d) => d && (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="CampCart owes sellers" value={money(d.totals.owed_to_sellers_paise)} tone={d.totals.owed_to_sellers_paise ? "warn" : "default"} hint="UPI sales, minus commission" />
                <Stat label="Sellers owe CampCart" value={money(d.totals.owed_by_sellers_paise)} tone={d.totals.owed_by_sellers_paise ? "warn" : "default"} hint="Commission on cash sales" />
              </div>
              <Card padded={false}>
                <Table rows={d.items} rowKey={(r) => r.seller_id} empty="No sellers yet."
                  columns={[
                    { header: "Seller", cell: (r) => <Link className="text-brand-700 hover:underline" to={`/sellers/${r.seller_id}`}>{r.store_name}</Link> },
                    { header: "UPI earnings", cell: (r) => money(r.upi_earnings_paise), className: "text-right" },
                    { header: "Cash commission", cell: (r) => money(r.cash_commission_paise), className: "text-right" },
                    { header: "Paid / collected", cell: (r) => `${money(r.paid_to_seller_paise)} / ${money(r.collected_from_seller_paise)}`, className: "text-right" },
                    { header: "Balance", cell: (r) => <BalanceText b={r} /> },
                    { header: "Payout UPI", cell: (r) => r.payout_upi_id ? <span className="font-mono text-xs">{r.payout_upi_id}</span> : <span className="text-xs text-slate-400">Not added</span> },
                    { header: "", className: "text-right", cell: (r) => <Button variant={r.balance_paise > 0 ? "primary" : "secondary"} onClick={() => setSettling(r)}>{r.balance_paise > 0 ? "Pay seller" : "Record settlement"}</Button> },
                  ]} />
              </Card>
            </>
          )}
        </Loadable>
      )}

      {tab === "payments" && (
        <Loadable state={payments}>
          {(d) => d && (
            <Card padded={false}>
              <Table rows={d.items} rowKey={(r) => r.id} empty="No payments recorded yet."
                columns={[
                  { header: "Date", cell: (r) => date(r.created_at) },
                  { header: "Order", cell: (r) => <Link className="text-brand-700 hover:underline" to={`/orders/${r.order_id}`}>{r.order_number}</Link> },
                  { header: "Buyer → Seller", cell: (r) => `${r.buyer_name} → ${r.store_name}` },
                  { header: "Method", cell: (r) => r.provider === "admin_upi" ? "UPI to CampCart" : r.provider === "cash_on_collection" ? "Cash to seller" : label(r.provider) },
                  { header: "Reference", cell: (r) => r.provider_payment_id ? <span className="font-mono text-xs">{r.provider_payment_id}</span> : "—" },
                  { header: "Status", cell: (r) => <Badge status={r.status} /> },
                  { header: "Amount", cell: (r) => money(r.amount_paise), className: "text-right" },
                ]} />
              <Pagination page={d.page} pages={d.pages} total={d.total} onPage={(p) => set("page", String(p))} />
            </Card>
          )}
        </Loadable>
      )}
      <SettlementDialog seller={settling ? { seller_id: settling.seller_id, store_name: settling.store_name, balance: settling, payout_upi_id: settling.payout_upi_id } : null}
        onClose={() => setSettling(null)} onDone={() => { setSettling(null); void balances.reload(); }} />
    </>
  );
}
