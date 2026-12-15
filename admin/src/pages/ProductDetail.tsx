import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../services/api";
import { useAction, useApi } from "../hooks/useApi";
import { Badge, Button, Card, ErrorBox, Field, Loadable, PageHeader, ReasonDialog, Table } from "../components/ui";
import { date, label, money } from "../lib/format";

interface ProductDetail {
  id: string; name: string; description: string; status: string; price_paise: number; discount_price_paise: number | null;
  stock: number; is_featured: boolean; rejection_reason: string | null; required_corrections: string | null;
  submitted_at: string | null; reviewed_at: string | null; sold_count: number; created_at: string; category_name: string;
  seller_id: string; store_name: string; seller_status: string; seller_name: string; seller_email: string;
  images: { url: string | null; path: string }[];
  attributes: { name: string; value: string }[];
  history: { from_status: string | null; to_status: string; reason: string | null; created_at: string; actor_name: string | null }[];
  reports: { id: string; complaint_number: string; subject: string; status: string; created_at: string }[];
}

export default function ProductDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const state = useApi(() => api.get<ProductDetail>(`/admin/products/${id}`), [id]);
  const act = useAction();
  const [dialog, setDialog] = useState<"reject" | "suspend" | null>(null);
  const post = (action: string, body?: object) => act.run(async () => state.setData(await api.post<ProductDetail>(`/admin/products/${id}/${action}`, body)));
  const withReason = (action: string) => async (reason: string, extra: string) => {
    try { state.setData(await api.post<ProductDetail>(`/admin/products/${id}/${action}`, action === "reject" ? { reason, required_corrections: extra || null } : { reason })); }
    catch (e) { return (e as Error).message; }
  };

  return (
    <Loadable state={state}>
      {(p) => (
        <>
          <PageHeader
            title={<span className="flex items-center gap-3">{p.name} <Badge status={p.status} /></span>}
            subtitle={<>by <Link to={`/sellers/${p.seller_id}`} className="text-brand-700 underline">{p.store_name}</Link> · {p.category_name}</>}
            actions={<>
              {p.status === "submitted" && <Button variant="secondary" busy={act.busy} onClick={() => post("start-review")}>Start review</Button>}
              {(p.status === "submitted" || p.status === "under_review") && <>
                <Button variant="danger" onClick={() => setDialog("reject")}>Reject</Button>
                <Button busy={act.busy} onClick={() => post("approve")}>Approve & publish</Button>
              </>}
              {p.status === "approved" && <Button variant="secondary" busy={act.busy} onClick={() => post("feature", { is_featured: !p.is_featured })}>{p.is_featured ? "Remove from featured" : "Feature on home"}</Button>}
              {(p.status === "approved" || p.status === "inactive") && <Button variant="danger" onClick={() => setDialog("suspend")}>Suspend listing</Button>}
              {p.status === "suspended" && <Button busy={act.busy} onClick={() => post("unsuspend")}>Restore listing</Button>}
            </>}
          />
          {act.error && <div className="mb-4"><ErrorBox message={act.error} /></div>}
          {p.seller_status !== "approved" && <div className="mb-4"><ErrorBox message={`The seller is ${p.seller_status}, so this product is hidden from buyers regardless of its status.`} /></div>}

          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Photos" className="lg:col-span-2">
              {p.images.length ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {p.images.map((img) => img.url
                    ? <a key={img.path} href={img.url} target="_blank" rel="noreferrer noopener"><img src={img.url} alt={p.name} onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} className="aspect-square w-full rounded-lg bg-slate-100 object-cover ring-1 ring-slate-200" /></a>
                    : <div key={img.path} className="aspect-square rounded-lg bg-slate-100" />)}
                </div>
              ) : <p className="text-sm text-slate-500">No photos.</p>}
              <h3 className="mt-5 text-sm font-semibold text-slate-900">Description</h3>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{p.description || "—"}</p>
            </Card>
            <Card title="Details">
              <dl>
                <Field label="Price">{money(p.price_paise)}</Field>
                <Field label="Discount price">{p.discount_price_paise ? money(p.discount_price_paise) : null}</Field>
                <Field label="Stock">{p.stock}</Field>
                <Field label="Units sold">{p.sold_count}</Field>
                {p.attributes.map((a) => <Field key={a.name} label={a.name}>{a.value}</Field>)}
                <Field label="Seller">{p.seller_name} · {p.seller_email}</Field>
                <Field label="Submitted">{date(p.submitted_at)}</Field>
                <Field label="Last reviewed">{date(p.reviewed_at)}</Field>
                {p.rejection_reason && <Field label="Reason given">{p.rejection_reason}</Field>}
                {p.required_corrections && <Field label="Required corrections">{p.required_corrections}</Field>}
              </dl>
            </Card>
            <Card title="Approval history" className="lg:col-span-2">
              {!p.history.length && <p className="text-sm text-slate-500">No status changes recorded yet.</p>}
              <ol className="space-y-3 text-sm">
                {p.history.map((h, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-slate-300" />
                    <div>
                      <div>{h.from_status ? <>{label(h.from_status)} → </> : null}<span className="font-medium">{label(h.to_status)}</span></div>
                      <div className="text-xs text-slate-500">{h.actor_name ?? "System"} · {date(h.created_at)}</div>
                      {h.reason && <div className="text-xs text-slate-600">“{h.reason}”</div>}
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
            <Card title={`Reports (${p.reports.length})`} padded={false}>
              <Table rows={p.reports} rowKey={(r) => r.id} onRowClick={(r) => nav(`/complaints/${r.id}`)} empty="No reports."
                columns={[
                  { header: "Ref", cell: (r) => r.complaint_number },
                  { header: "Subject", cell: (r) => r.subject, className: "max-w-[10rem] truncate" },
                  { header: "Status", cell: (r) => <Badge status={r.status} /> },
                ]} />
            </Card>
          </div>

          <ReasonDialog open={dialog === "reject"} title="Reject this product?" confirmLabel="Reject"
            description="The seller sees the reason and corrections, can fix the listing and submit it again."
            extraLabel="Required corrections (optional)" onClose={() => setDialog(null)} onConfirm={withReason("reject")} />
          <ReasonDialog open={dialog === "suspend"} title="Suspend this listing?" confirmLabel="Suspend"
            description="The product disappears from the app immediately. The seller cannot edit or reactivate it."
            onClose={() => setDialog(null)} onConfirm={withReason("suspend")} />
        </>
      )}
    </Loadable>
  );
}
