import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { FileText } from "lucide-react";
import { api } from "../services/api";
import { signedUrl } from "../lib/supabase";
import { useAction, useApi } from "../hooks/useApi";
import { Badge, Button, Card, ErrorBox, Field, Loadable, PageHeader, ReasonDialog, Stat, Table } from "../components/ui";
import { date, label, money } from "../lib/format";
import { BalanceText, SettlementDialog, type Balance } from "../components/Settlement";

interface SellerDetail {
  id: string; store_name: string; description: string | null; college_id_number: string; department: string | null;
  pickup_location: string; payout_upi_id: string | null; status: string; rejection_reason: string | null; reviewed_at: string | null; created_at: string;
  full_name: string; email: string; phone: string | null; account_status: string; reviewed_by_name: string | null;
  documents: { id: string; doc_type: string; storage_path: string; created_at: string }[];
  products: { id: string; name: string; status: string; price_paise: number; stock: number }[];
  orders: { id: string; order_number: string; status: string; total_paise: number; created_at: string }[];
  complaints: { id: string; complaint_number: string; subject: string; status: string }[];
  finance: Record<string, number>;
  payouts: { id: string; amount_paise: number; status: string; reference: string | null; created_at: string }[];
  balance: Balance;
  settlements: { id: string; direction: string; amount_paise: number; method: string; reference: string | null; created_at: string; recorded_by_name: string }[];
  history: { action: string; details: { reason?: string }; created_at: string; admin_name: string }[];
}

export default function SellerDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const state = useApi(() => api.get<SellerDetail>(`/admin/sellers/${id}`), [id]);
  const act = useAction();
  const [dialog, setDialog] = useState<"reject" | "suspend" | null>(null);
  const [settling, setSettling] = useState(false);

  const openDoc = (path: string) => act.run(async () => window.open(await signedUrl("seller-documents", path), "_blank", "noopener"));
  const post = (action: string, body?: object) => act.run(async () => state.setData(await api.post<SellerDetail>(`/admin/sellers/${id}/${action}`, body)));

  return (
    <Loadable state={state}>
      {(s) => (
        <>
          <PageHeader
            title={<span className="flex items-center gap-3">{s.store_name} <Badge status={s.status} /></span>}
            subtitle={<>{s.full_name} · applied {date(s.created_at, false)}{s.reviewed_at && <> · reviewed {date(s.reviewed_at)} by {s.reviewed_by_name}</>}</>}
            actions={<>
              {s.status === "pending" && <>
                <Button variant="danger" onClick={() => setDialog("reject")}>Reject</Button>
                <Button busy={act.busy} onClick={() => post("approve")}>Approve seller</Button>
              </>}
              {s.status === "approved" && <Button variant="danger" onClick={() => setDialog("suspend")}>Suspend seller</Button>}
              {s.status === "suspended" && <Button busy={act.busy} onClick={() => post("reactivate")}>Reactivate</Button>}
            </>}
          />
          {act.error && <div className="mb-4"><ErrorBox message={act.error} /></div>}

          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Application">
              <dl>
                <Field label="College ID number"><span className="font-mono">{s.college_id_number}</span></Field>
                <Field label="Department">{s.department}</Field>
                <Field label="Pickup location">{s.pickup_location}</Field>
                <Field label="Payout UPI ID">{s.payout_upi_id ? <span className="font-mono">{s.payout_upi_id}</span> : <span className="text-slate-400">Not added</span>}</Field>
                <Field label="Description">{s.description}</Field>
                <Field label="Email">{s.email}</Field>
                <Field label="Phone">{s.phone}</Field>
                <Field label="Account"><Badge status={s.account_status} /></Field>
                {s.rejection_reason && <Field label="Reason given">{s.rejection_reason}</Field>}
              </dl>
            </Card>
            <Card title="Verification documents">
              <p className="mb-3 text-xs text-slate-500">Private files. Each opens through a link that expires in 2 minutes.</p>
              {s.documents.length ? (
                <ul className="space-y-2">
                  {s.documents.map((d) => (
                    <li key={d.id}>
                      <button onClick={() => openDoc(d.storage_path)} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50">
                        <FileText className="size-4 text-slate-400" /> <span className="flex-1">{label(d.doc_type)}</span>
                        <span className="text-xs text-slate-500">{date(d.created_at, false)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-slate-500">No documents uploaded.</p>}
            </Card>
            <Card title="Money with CampCart" actions={<Button variant="secondary" onClick={() => setSettling(true)}>Record settlement</Button>}>
              <p className="mb-3 text-sm"><BalanceText b={s.balance} /></p>
              <div className="grid grid-cols-2 gap-3">
                <Stat label="UPI earnings" value={money(s.balance.upi_earnings_paise)} hint="CampCart collected, minus commission" />
                <Stat label="Cash commission" value={money(s.balance.cash_commission_paise)} hint="Owed on cash sales" />
                <Stat label="Paid to seller" value={money(s.balance.paid_to_seller_paise)} />
                <Stat label="Collected from seller" value={money(s.balance.collected_from_seller_paise)} />
              </div>
              <div className="mt-3 text-xs text-slate-500">Gross sales {money(s.finance.gross_sales_paise)} · total commission {money(s.finance.commission_paise)}</div>
              {s.settlements.length > 0 && (
                <ul className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-sm">
                  {s.settlements.map((t) => (
                    <li key={t.id} className="flex justify-between gap-2">
                      <span>{t.direction === "to_seller" ? "Paid to seller" : "Collected"} · {label(t.method)}{t.reference ? <span className="font-mono text-xs"> · {t.reference}</span> : null}
                        <span className="block text-xs text-slate-400">{date(t.created_at)} · {t.recorded_by_name}</span></span>
                      <span className="font-medium">{money(t.amount_paise)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title={`Products (${s.products.length})`} padded={false} className="lg:col-span-2">
              <Table rows={s.products} rowKey={(r) => r.id} onRowClick={(r) => nav(`/products/${r.id}`)} empty="No products."
                columns={[
                  { header: "Product", cell: (r) => r.name },
                  { header: "Status", cell: (r) => <Badge status={r.status} /> },
                  { header: "Price", cell: (r) => money(r.price_paise), className: "text-right" },
                  { header: "Stock", cell: (r) => r.stock, className: "text-right" },
                ]} />
            </Card>
            <Card title="Complaints" padded={false}>
              <Table rows={s.complaints} rowKey={(r) => r.id} onRowClick={(r) => nav(`/complaints/${r.id}`)} empty="No complaints."
                columns={[
                  { header: "Ref", cell: (r) => r.complaint_number },
                  { header: "Subject", cell: (r) => r.subject, className: "max-w-[12rem] truncate" },
                  { header: "Status", cell: (r) => <Badge status={r.status} /> },
                ]} />
            </Card>
            <Card title="Orders" padded={false} className="lg:col-span-2">
              <Table rows={s.orders} rowKey={(r) => r.id} onRowClick={(r) => nav(`/orders/${r.id}`)} empty="No orders."
                columns={[
                  { header: "Order", cell: (r) => r.order_number },
                  { header: "Status", cell: (r) => <Badge status={r.status} /> },
                  { header: "Total", cell: (r) => money(r.total_paise), className: "text-right" },
                  { header: "Placed", cell: (r) => date(r.created_at) },
                ]} />
            </Card>
            <Card title="Review history">
              {s.history.length ? (
                <ol className="space-y-3 text-sm">
                  {s.history.map((h, i) => (
                    <li key={i}><div className="font-medium">{label(h.action)}</div>
                      <div className="text-xs text-slate-500">{h.admin_name} · {date(h.created_at)}</div>
                      {h.details?.reason && <div className="text-xs text-slate-600">“{h.details.reason}”</div>}
                    </li>
                  ))}
                </ol>
              ) : <p className="text-sm text-slate-500">Not reviewed yet.</p>}
            </Card>
          </div>

          <SettlementDialog seller={settling ? { seller_id: s.id, store_name: s.store_name, balance: s.balance, payout_upi_id: s.payout_upi_id } : null}
            onClose={() => setSettling(false)} onDone={() => { setSettling(false); void state.reload(); }} />
          <ReasonDialog open={dialog === "reject"} title="Reject this application?" confirmLabel="Reject"
            description="The applicant sees your reason and can apply again."
            onClose={() => setDialog(null)}
            onConfirm={async (reason) => { try { state.setData(await api.post<SellerDetail>(`/admin/sellers/${id}/reject`, { reason })); } catch (e) { return (e as Error).message; } }} />
          <ReasonDialog open={dialog === "suspend"} title="Suspend this seller?" confirmLabel="Suspend"
            description="All of their listings disappear from the app immediately. Existing orders stay visible to you."
            onClose={() => setDialog(null)}
            onConfirm={async (reason) => { try { state.setData(await api.post<SellerDetail>(`/admin/sellers/${id}/suspend`, { reason })); } catch (e) { return (e as Error).message; } }} />
        </>
      )}
    </Loadable>
  );
}
