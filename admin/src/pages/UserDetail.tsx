import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../services/api";
import { useAction, useApi } from "../hooks/useApi";
import { Badge, Button, Card, ErrorBox, Field, Loadable, PageHeader, ReasonDialog, Table } from "../components/ui";
import { DeleteAccountDialog } from "../components/DeleteAccount";
import { date, label, money } from "../lib/format";

interface UserDetail {
  id: string; full_name: string; email: string; phone: string | null; status: string; suspended_reason: string | null;
  created_at: string; accepted_terms_at: string | null; avatar_url: string | null; roles: string[]; deleted_at: string | null;
  seller: { store_name: string; status: string } | null;
  orders: { id: string; order_number: string; status: string; payment_status: string; total_paise: number; created_at: string; store_name: string }[];
  transactions: { id: string; provider: string; amount_paise: number; status: string; created_at: string; order_number: string }[];
  complaints_raised: { id: string; complaint_number: string; subject: string; status: string; created_at: string }[];
  complaints_against: { id: string; complaint_number: string; subject: string; status: string; type: string; created_at: string }[];
  account_history: { action: string; details: Record<string, unknown>; created_at: string; admin_name: string }[];
}

export default function UserDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const state = useApi(() => api.get<UserDetail>(`/admin/users/${id}`), [id]);
  const act = useAction();
  const [suspending, setSuspending] = useState(false);
  const [deleting, setDeleting] = useState(false);

  return (
    <Loadable state={state}>
      {(u) => (
        <>
          <PageHeader
            title={<span className="flex items-center gap-3">{u.full_name || u.email} <Badge status={u.status} /></span>}
            subtitle={<>Joined {date(u.created_at, false)} · {u.roles.map(label).join(", ")}</>}
            actions={u.roles.includes("admin") || u.status === "deleted" ? null : <>
              {u.status === "active"
                ? <Button variant="danger" onClick={() => setSuspending(true)}>Suspend account</Button>
                : <Button busy={act.busy} onClick={() => act.run(async () => state.setData(await api.post<UserDetail>(`/admin/users/${u.id}/reactivate`)))}>Reactivate account</Button>}
              <Button variant="secondary" onClick={() => setDeleting(true)}>Delete account</Button>
            </>}
          />
          {act.error && <div className="mb-4"><ErrorBox message={act.error} /></div>}
          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Profile">
              <dl>
                <Field label="Email">{u.email}</Field>
                <Field label="Phone">{u.phone}</Field>
                <Field label="Accepted terms">{date(u.accepted_terms_at)}</Field>
                {u.seller && <Field label="Seller store"><Link className="text-brand-700 underline" to={`/sellers/${u.id}`}>{u.seller.store_name}</Link> <Badge status={u.seller.status} /></Field>}
                {u.suspended_reason && <Field label={u.status === "deleted" ? "Deleted" : "Suspension reason"}>{u.status === "deleted" ? `${date(u.deleted_at)} · at the user’s request` : u.suspended_reason}</Field>}
              </dl>
            </Card>
            <Card title="Orders" padded={false} className="lg:col-span-2">
              <Table rows={u.orders} rowKey={(r) => r.id} onRowClick={(r) => nav(`/orders/${r.id}`)} empty="No orders."
                columns={[
                  { header: "Order", cell: (r) => r.order_number },
                  { header: "Seller", cell: (r) => r.store_name },
                  { header: "Status", cell: (r) => <Badge status={r.status} /> },
                  { header: "Payment", cell: (r) => <Badge status={r.payment_status} /> },
                  { header: "Total", cell: (r) => money(r.total_paise), className: "text-right" },
                  { header: "Placed", cell: (r) => date(r.created_at) },
                ]} />
            </Card>
            <Card title="Transactions" padded={false} className="lg:col-span-3">
              <Table rows={u.transactions} rowKey={(r) => r.id} empty="No transactions."
                columns={[
                  { header: "Date", cell: (r) => date(r.created_at) },
                  { header: "Order", cell: (r) => r.order_number },
                  { header: "Method", cell: (r) => label(r.provider) },
                  { header: "Status", cell: (r) => <Badge status={r.status} /> },
                  { header: "Amount", cell: (r) => money(r.amount_paise), className: "text-right" },
                ]} />
            </Card>
            <Card title={`Reported by others (${u.complaints_against.length})`} padded={false} className="lg:col-span-2">
              <Table rows={u.complaints_against} rowKey={(r) => r.id} onRowClick={(r) => nav(`/complaints/${r.id}`)} empty="No reports against this user."
                columns={[
                  { header: "Ref", cell: (r) => r.complaint_number },
                  { header: "Type", cell: (r) => label(r.type) },
                  { header: "Subject", cell: (r) => r.subject, className: "max-w-xs truncate" },
                  { header: "Status", cell: (r) => <Badge status={r.status} /> },
                ]} />
            </Card>
            <Card title="Account history" className="lg:col-span-1">
              {u.account_history.length ? (
                <ol className="space-y-3 text-sm">
                  {u.account_history.map((h, i) => (
                    <li key={i}><div className="font-medium">{label(h.action)}</div>
                      <div className="text-xs text-slate-500">{h.admin_name} · {date(h.created_at)}</div>
                      {typeof h.details?.reason === "string" && <div className="text-xs text-slate-600">“{h.details.reason}”</div>}
                    </li>
                  ))}
                </ol>
              ) : <p className="text-sm text-slate-500">No administrative actions.</p>}
            </Card>
          </div>
          <DeleteAccountDialog open={deleting} userId={u.id} name={u.full_name || u.email} onClose={() => setDeleting(false)}
            onDeleted={() => state.reload()} />
          <ReasonDialog open={suspending} title="Suspend this account?" confirmLabel="Suspend"
            description="The user is signed out of all CampCart features immediately. If they sell, their listings are hidden."
            onClose={() => setSuspending(false)}
            onConfirm={async (reason) => {
              try { state.setData(await api.post<UserDetail>(`/admin/users/${u.id}/suspend`, { reason })); }
              catch (e) { return e instanceof Error ? e.message : "Failed"; }
            }} />
        </>
      )}
    </Loadable>
  );
}
