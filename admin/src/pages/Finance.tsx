import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, type Paged } from "../services/api";
import { useAction, useApi } from "../hooks/useApi";
import { Badge, Button, Card, cx, ErrorBox, inputCls, Loadable, Modal, PageHeader, Pagination, Select, Stat, Table } from "../components/ui";
import { date, label, money } from "../lib/format";

interface Summary { [k: string]: number }
interface Payment {
  id: string; provider: string; provider_payment_id: string | null; amount_paise: number; status: string; failure_reason: string | null;
  verified_at: string | null; created_at: string; order_id: string; order_number: string; buyer_name: string; store_name: string;
}
interface Payout {
  id: string; amount_paise: number; status: string; reference: string | null; note: string | null; created_at: string;
  processed_at: string | null; seller_id: string; store_name: string; processed_by_name: string | null;
}

export default function Finance() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "payouts";
  const status = params.get("status") ?? "";
  const page = Number(params.get("page") ?? 1);
  const set = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); if (k !== "page") n.delete("page"); return n; });

  const summary = useApi(() => api.get<Summary>("/admin/finance/summary"), []);
  const payments = useApi(() => tab === "payments" ? api.get<Paged<Payment>>("/admin/finance/payments", { status, page }) : Promise.resolve(null), [tab, status, page]);
  const payouts = useApi(() => tab === "payouts" ? api.get<Paged<Payout>>("/admin/finance/payouts", { status, page }) : Promise.resolve(null), [tab, status, page]);
  const [acting, setActing] = useState<Payout | null>(null);

  return (
    <>
      <PageHeader title="Finance" subtitle="Payments are recorded only after the backend verifies them. Nothing here can be edited by sellers." />
      <Loadable state={summary}>
        {(s) => (
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Collected" value={money(s.collected_paise)} hint={`${s.successful} successful payments`} />
            <Stat label="Platform commission" value={money(s.platform_commission_paise)} />
            <Stat label="Seller earnings" value={money(s.seller_earnings_paise)} />
            <Stat label="Payouts paid" value={money(s.payouts_paid_paise)} />
            <Stat label="Payouts pending" value={money(s.payouts_pending_paise)} tone={s.payouts_pending_paise ? "warn" : "default"} />
            <Stat label="Failed payments" value={s.failed} tone={s.failed ? "bad" : "default"} />
            <Stat label="Pending payments" value={s.pending} />
            <Stat label="Refunded" value={money(s.refunded_paise)} />
          </div>
        )}
      </Loadable>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg bg-slate-100 p-1" role="tablist">
          {["payouts", "payments"].map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => { set("tab", t); set("status", ""); }}
              className={cx("rounded-md px-3 py-1.5 text-sm font-medium", tab === t ? "bg-white shadow-sm" : "text-slate-600")}>{label(t)}</button>
          ))}
        </div>
        <Select value={status} onChange={(v) => set("status", v)} placeholder="Any status"
          options={tab === "payouts" ? ["requested", "processing", "paid", "failed", "cancelled"] : ["pending", "paid", "failed", "refunded"]} />
      </div>

      {tab === "payouts" ? (
        <Loadable state={payouts}>
          {(d) => d && (
            <Card padded={false}>
              <Table rows={d.items} rowKey={(r) => r.id} empty="No payout requests."
                columns={[
                  { header: "Requested", cell: (r) => date(r.created_at) },
                  { header: "Seller", cell: (r) => <Link className="text-brand-700 hover:underline" to={`/sellers/${r.seller_id}`}>{r.store_name}</Link> },
                  { header: "Amount", cell: (r) => <span className="font-medium">{money(r.amount_paise)}</span>, className: "text-right" },
                  { header: "Status", cell: (r) => <Badge status={r.status} /> },
                  { header: "Reference", cell: (r) => r.reference ? <span className="font-mono text-xs">{r.reference}</span> : "—" },
                  { header: "Processed", cell: (r) => r.processed_at ? `${date(r.processed_at)} · ${r.processed_by_name}` : "—" },
                  { header: "", className: "text-right", cell: (r) => ["requested", "processing"].includes(r.status) && <Button variant="secondary" onClick={() => setActing(r)}>Update</Button> },
                ]} />
              <Pagination page={d.page} pages={d.pages} total={d.total} onPage={(p) => set("page", String(p))} />
            </Card>
          )}
        </Loadable>
      ) : (
        <Loadable state={payments}>
          {(d) => d && (
            <Card padded={false}>
              <Table rows={d.items} rowKey={(r) => r.id} empty="No payments recorded yet."
                columns={[
                  { header: "Date", cell: (r) => date(r.created_at) },
                  { header: "Order", cell: (r) => <Link className="text-brand-700 hover:underline" to={`/orders/${r.order_id}`}>{r.order_number}</Link> },
                  { header: "Buyer → Seller", cell: (r) => `${r.buyer_name} → ${r.store_name}` },
                  { header: "Method", cell: (r) => label(r.provider) },
                  { header: "Gateway ref", cell: (r) => r.provider_payment_id ? <span className="font-mono text-xs">{r.provider_payment_id}</span> : "—" },
                  { header: "Status", cell: (r) => <Badge status={r.status} /> },
                  { header: "Amount", cell: (r) => money(r.amount_paise), className: "text-right" },
                ]} />
              <Pagination page={d.page} pages={d.pages} total={d.total} onPage={(p) => set("page", String(p))} />
            </Card>
          )}
        </Loadable>
      )}
      <PayoutDialog payout={acting} onClose={() => setActing(null)} onDone={() => { setActing(null); void payouts.reload(); void summary.reload(); }} />
    </>
  );
}

function PayoutDialog({ payout, onClose, onDone }: { payout: Payout | null; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const [status, setStatus] = useState("paid");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const options = payout?.status === "requested" ? ["processing", "paid", "failed", "cancelled"] : ["paid", "failed"];
  const submit = async () => {
    const ok = await act.run(() => api.patch(`/admin/finance/payouts/${payout!.id}`, { status, reference: reference.trim() || null, note: note.trim() || null }));
    if (ok) { setReference(""); setNote(""); onDone(); }
  };
  return (
    <Modal open={!!payout} title={`Payout ${money(payout?.amount_paise)} to ${payout?.store_name ?? ""}`} onClose={onClose}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button busy={act.busy} onClick={submit}>Save</Button></>}>
      <p className="mb-3 text-sm text-slate-600">Send the money from the platform account first (UPI or bank), then record the transaction reference here.</p>
      <label className="block text-sm font-medium text-slate-700">New status
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls + " mt-1 w-full"}>
          {options.map((o) => <option key={o} value={o}>{label(o)}</option>)}
        </select>
      </label>
      <label className="mt-3 block text-sm font-medium text-slate-700">Bank / UPI reference {status === "paid" && <span className="text-red-600">*</span>}
        <input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={120} className={inputCls + " mt-1 w-full font-mono"} />
      </label>
      <label className="mt-3 block text-sm font-medium text-slate-700">Note
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={inputCls + " mt-1 w-full"} />
      </label>
      {act.error && <div className="mt-3"><ErrorBox message={act.error} /></div>}
    </Modal>
  );
}
