import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../services/api";
import { useAction, useApi } from "../hooks/useApi";
import { Badge, Button, Card, ErrorBox, Field, inputCls, Loadable, PageHeader, ReasonDialog, Table, Thumb } from "../components/ui";
import { date, label, money } from "../lib/format";

interface OrderDetail {
  id: string; order_number: string; status: string; payment_method: string; payment_status: string;
  subtotal_paise: number; total_paise: number; commission_paise: number; seller_earning_paise: number; commission_rate_bps: number;
  contact_name: string; contact_phone: string; buyer_note: string | null; pickup_location: string; cancel_reason: string | null;
  created_at: string; allowed_actions: string[];
  buyer: { id: string; full_name: string; email: string; phone: string | null };
  seller: { id: string; store_name: string; full_name: string; email: string; phone: string | null };
  items: { product_id: string; product_name: string; unit_price_paise: number; quantity: number; line_total_paise: number; image_url: string | null }[];
  history: { from_status: string | null; to_status: string; note: string | null; created_at: string }[];
  payments: { id: string; provider: string; reference: string | null; amount_paise: number; status: string; failure_reason: string | null; verified_at: string | null; created_at: string }[];
  refunds: { amount_paise: number; status: string; reason: string; reference: string | null; created_at: string }[];
  complaints: { id: string; complaint_number: string; subject: string; status: string }[];
}

export default function OrderDetailPage() {
  const { id } = useParams();
  const state = useApi(() => api.get<OrderDetail>(`/admin/orders/${id}`), [id]);
  const [cancelling, setCancelling] = useState(false);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [refundRef, setRefundRef] = useState("");
  const act = useAction();

  const review = async (paymentId: string, action: "approve" | "reject", reason?: string) => {
    await api.post(`/admin/payments/${paymentId}/review`, { action, reason });
    void state.reload();
  };
  const markRefunded = async () => {
    if (refundRef.trim().length < 4) return act.setError("Enter the UPI reference of the refund you sent.");
    const r = await act.run(() => api.post<OrderDetail>(`/admin/orders/${id}/refund`, { reference: refundRef.trim() }));
    if (r) { state.setData(r); setRefundRef(""); }
  };

  return (
    <Loadable state={state}>
      {(o) => (
        <>
          <PageHeader title={<span className="flex items-center gap-3">Order {o.order_number} <Badge status={o.status} /></span>}
            subtitle={`Placed ${date(o.created_at)}`}
            actions={o.allowed_actions.includes("cancelled") && <Button variant="danger" onClick={() => setCancelling(true)}>Cancel order</Button>} />
          {o.refunds.filter((r) => r.status === "pending").map((r, i) => (
            <div key={i} role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4">
              <div className="font-semibold text-red-800">Refund {money(r.amount_paise)} to the buyer</div>
              <p className="text-sm text-red-700">{r.reason}. Send it by UPI to {o.buyer.full_name} ({o.contact_phone}), then record the UPI reference.</p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input value={refundRef} onChange={(e) => setRefundRef(e.target.value)} placeholder="Refund UPI reference" maxLength={100} className={inputCls + " w-56 font-mono"} />
                <Button busy={act.busy} onClick={markRefunded}>Mark refund sent</Button>
              </div>
              {act.error && <div className="mt-2"><ErrorBox message={act.error} /></div>}
            </div>
          ))}
          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Items" padded={false} className="lg:col-span-2">
              <Table rows={o.items} rowKey={(r) => r.product_id}
                columns={[
                  { header: "", cell: (r) => <Thumb url={r.image_url} alt={r.product_name} />, className: "w-14" },
                  { header: "Product", cell: (r) => <Link className="text-brand-700 hover:underline" to={`/products/${r.product_id}`}>{r.product_name}</Link> },
                  { header: "Unit price", cell: (r) => money(r.unit_price_paise), className: "text-right" },
                  { header: "Qty", cell: (r) => r.quantity, className: "text-right" },
                  { header: "Total", cell: (r) => money(r.line_total_paise), className: "text-right" },
                ]} />
              <dl className="grid grid-cols-2 gap-x-6 border-t border-slate-100 px-5 py-3 sm:grid-cols-4">
                <Field label="Order total">{money(o.total_paise)}</Field>
                <Field label={`Commission (${o.commission_rate_bps / 100}%)`}>{money(o.commission_paise)}</Field>
                <Field label="Seller earns">{money(o.seller_earning_paise)}</Field>
                <Field label="Payment"><Badge status={o.payment_status} /> <span className="text-xs text-slate-500">{o.payment_method === "admin_upi" ? "UPI to CampCart" : "Cash to seller"}</span></Field>
              </dl>
            </Card>
            <Card title="People">
              <dl>
                <Field label="Buyer"><Link className="text-brand-700 underline" to={`/users/${o.buyer.id}`}>{o.buyer.full_name}</Link><div className="text-xs text-slate-500">{o.buyer.email}</div></Field>
                <Field label="Contact for pickup">{o.contact_name} · {o.contact_phone}</Field>
                <Field label="Seller"><Link className="text-brand-700 underline" to={`/sellers/${o.seller.id}`}>{o.seller.store_name}</Link><div className="text-xs text-slate-500">{o.seller.full_name} · {o.seller.phone ?? o.seller.email}</div></Field>
                <Field label="Pickup location">{o.pickup_location}</Field>
                {o.buyer_note && <Field label="Buyer note">{o.buyer_note}</Field>}
                {o.cancel_reason && <Field label="Cancellation reason">{o.cancel_reason}</Field>}
              </dl>
            </Card>
            <Card title="Status history" className="lg:col-span-2">
              <ol className="space-y-3 text-sm">
                {o.history.map((h, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand-600" />
                    <div><span className="font-medium">{label(h.to_status)}</span> <span className="text-xs text-slate-500">{date(h.created_at)}</span>
                      {h.note && <div className="text-xs text-slate-600">{h.note}</div>}</div>
                  </li>
                ))}
              </ol>
            </Card>
            <Card title="Payments & disputes">
              {o.payments.length ? o.payments.map((p) => (
                <div key={p.id} className="mb-3 text-sm">
                  <div><Badge status={p.status} /> {money(p.amount_paise)} · {p.provider === "admin_upi" ? "UPI to CampCart" : p.provider === "cash_on_collection" ? "Cash to seller" : label(p.provider)}</div>
                  {p.reference && <div className="font-mono text-xs text-slate-600">UTR {p.reference}</div>}
                  {p.failure_reason && <div className="text-xs text-red-600">{p.failure_reason}</div>}
                  <div className="text-xs text-slate-500">{p.verified_at ? `Confirmed ${date(p.verified_at)}` : `Submitted ${date(p.created_at)}`}</div>
                  {p.provider === "admin_upi" && p.status === "pending" && (
                    <div className="mt-2 flex gap-2">
                      <Button onClick={() => { if (window.confirm(`Approve ${money(p.amount_paise)} with UTR ${p.reference}? Only if you see it in the bank app.`)) void review(p.id, "approve"); }}>Approve</Button>
                      <Button variant="danger" onClick={() => setRejecting(p.id)}>Reject</Button>
                    </div>
                  )}
                </div>
              )) : <p className="text-sm text-slate-500">{o.payment_method === "admin_upi" ? (o.status === "pending" ? "Buyer pays CampCart's UPI after the seller accepts." : "Waiting for the buyer's UPI payment.") : "Cash to the seller at pickup."}</p>}
              {o.refunds.filter((r) => r.status === "processed").map((r, i) => (
                <div key={i} className="mb-2 text-sm"><Badge status="refunded" /> {money(r.amount_paise)} refunded · <span className="font-mono text-xs">{r.reference}</span></div>
              ))}
              <div className="mt-4 space-y-1">
                {o.complaints.map((c) => <Link key={c.id} to={`/complaints/${c.id}`} className="block text-sm text-brand-700 underline">{c.complaint_number}: {c.subject} ({label(c.status)})</Link>)}
              </div>
            </Card>
          </div>
          <ReasonDialog open={!!rejecting} title="Reject this UPI payment?" confirmLabel="Reject payment"
            description="The buyer is told the reason and can submit the correct reference number."
            onClose={() => setRejecting(null)}
            onConfirm={async (reason) => { try { await review(rejecting!, "reject", reason); } catch (e) { return (e as Error).message; } }} />
          <ReasonDialog open={cancelling} title="Cancel this order?" confirmLabel="Cancel order"
            description="Reserved stock returns to the seller. Both buyer and seller are notified with your reason."
            onClose={() => setCancelling(false)}
            onConfirm={async (reason) => { try { state.setData(await api.post<OrderDetail>(`/admin/orders/${id}/cancel`, { reason })); } catch (e) { return (e as Error).message; } }} />
        </>
      )}
    </Loadable>
  );
}
