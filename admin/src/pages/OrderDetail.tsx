import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../services/api";
import { useApi } from "../hooks/useApi";
import { Badge, Button, Card, Field, Loadable, PageHeader, ReasonDialog, Table, Thumb } from "../components/ui";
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
  payments: { provider: string; amount_paise: number; status: string; verified_at: string | null; created_at: string }[];
  complaints: { id: string; complaint_number: string; subject: string; status: string }[];
}

export default function OrderDetailPage() {
  const { id } = useParams();
  const state = useApi(() => api.get<OrderDetail>(`/admin/orders/${id}`), [id]);
  const [cancelling, setCancelling] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const [refundMsg, setRefundMsg] = useState<string | null>(null);

  const refund = async () => {
    if (!window.confirm("Refund the full online payment to the buyer through Razorpay?")) return;
    setRefunding(true); setRefundMsg(null);
    try {
      const r = await api.post<OrderDetail & { refund_result?: { status: string } | null }>(`/admin/orders/${id}/refund`);
      state.setData(r);
      setRefundMsg(r.refund_result?.status === "failed" ? "Razorpay did not accept the refund. Check the Razorpay dashboard, then try again." : "Refund started.");
    } catch (e) { setRefundMsg((e as Error).message); } finally { setRefunding(false); }
  };

  return (
    <Loadable state={state}>
      {(o) => (
        <>
          <PageHeader title={<span className="flex items-center gap-3">Order {o.order_number} <Badge status={o.status} /></span>}
            subtitle={`Placed ${date(o.created_at)}`}
            actions={<>
              {o.status === "cancelled" && o.payment_method === "online" && o.payment_status === "paid" &&
                <Button busy={refunding} onClick={refund}>Refund payment</Button>}
              {o.allowed_actions.includes("cancelled") && <Button variant="danger" onClick={() => setCancelling(true)}>Cancel order</Button>}
            </>} />
          {refundMsg && <p role="status" className="mb-4 rounded-lg bg-slate-100 px-4 py-2 text-sm text-slate-700">{refundMsg}</p>}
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
                <Field label="Payment"><Badge status={o.payment_status} /> <span className="text-xs text-slate-500">{label(o.payment_method)}</span></Field>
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
              {o.payments.length ? o.payments.map((p, i) => (
                <div key={i} className="mb-2 text-sm"><Badge status={p.status} /> {money(p.amount_paise)} · {label(p.provider)}
                  <div className="text-xs text-slate-500">Verified {date(p.verified_at)}</div></div>
              )) : <p className="text-sm text-slate-500">No payment recorded yet.</p>}
              <div className="mt-4 space-y-1">
                {o.complaints.map((c) => <Link key={c.id} to={`/complaints/${c.id}`} className="block text-sm text-brand-700 underline">{c.complaint_number}: {c.subject} ({label(c.status)})</Link>)}
              </div>
            </Card>
          </div>
          <ReasonDialog open={cancelling} title="Cancel this order?" confirmLabel="Cancel order"
            description="Reserved stock returns to the seller. Both buyer and seller are notified with your reason."
            onClose={() => setCancelling(false)}
            onConfirm={async (reason) => { try { state.setData(await api.post<OrderDetail>(`/admin/orders/${id}/cancel`, { reason })); } catch (e) { return (e as Error).message; } }} />
        </>
      )}
    </Loadable>
  );
}
