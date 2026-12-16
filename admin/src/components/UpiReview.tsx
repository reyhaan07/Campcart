import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../services/api";
import { useAction } from "../hooks/useApi";
import { signedUrl } from "../lib/supabase";
import { date, money } from "../lib/format";
import { Badge, Button, Empty, ErrorBox, ReasonDialog } from "./ui";

export interface UpiClaim {
  id: string; utr: string; amount_paise: number; proof_path: string | null; created_at: string;
  order_id: string; order_number: string; order_status: string; total_paise: number;
  buyer_name: string; buyer_email: string; contact_phone: string; store_name: string;
}

/** Payments buyers say they sent to CampCart's UPI. The admin matches the UTR and amount in their bank app. */
export function UpiReviewList({ items, upiId, onChanged }: { items: UpiClaim[]; upiId: string; onChanged: () => void }) {
  const act = useAction();
  const [rejecting, setRejecting] = useState<UpiClaim | null>(null);
  if (!items.length) return <Empty>No UPI payments waiting. Nice.</Empty>;
  const approve = async (c: UpiClaim) => {
    if (!window.confirm(`Approve ${money(c.amount_paise)} with UTR ${c.utr}?\n\nOnly approve after you see this credit in the bank app for ${upiId}.`)) return;
    if (await act.run(() => api.post(`/admin/payments/${c.id}/review`, { action: "approve" }))) onChanged();
  };
  return (
    <>
      {act.error && <div className="mb-3"><ErrorBox message={act.error} /></div>}
      <ul className="divide-y divide-slate-100">
        {items.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
            <div className="min-w-48 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-lg font-semibold">{money(c.amount_paise)}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-sm">UTR {c.utr}</span>
              </div>
              <div className="text-sm text-slate-600">
                <Link className="text-brand-700 hover:underline" to={`/orders/${c.order_id}`}>{c.order_number}</Link>
                {" · "}{c.buyer_name || c.buyer_email} ({c.contact_phone}) → {c.store_name}
              </div>
              <div className="text-xs text-slate-400">Submitted {date(c.created_at)} · Order <Badge status={c.order_status} /></div>
            </div>
            {c.proof_path && (
              <Button variant="secondary" onClick={async () => { try { window.open(await signedUrl("payment-proofs", c.proof_path!), "_blank", "noopener"); } catch (e) { act.setError((e as Error).message); } }}>
                Screenshot
              </Button>
            )}
            <Button busy={act.busy} onClick={() => void approve(c)}>Approve</Button>
            <Button variant="danger" onClick={() => setRejecting(c)}>Reject</Button>
          </li>
        ))}
      </ul>
      <ReasonDialog open={!!rejecting} title={`Reject payment ${rejecting?.utr ?? ""}?`} confirmLabel="Reject payment"
        description="The buyer is told the reason and can submit the correct reference number."
        onClose={() => setRejecting(null)}
        onConfirm={async (reason) => {
          try { await api.post(`/admin/payments/${rejecting!.id}/review`, { action: "reject", reason }); onChanged(); }
          catch (e) { return (e as Error).message; }
        }} />
    </>
  );
}
