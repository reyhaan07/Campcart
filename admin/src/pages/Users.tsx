import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PhoneOff } from "lucide-react";
import { api } from "../services/api";
import { useAction, useApi } from "../hooks/useApi";
import { useListQuery } from "../hooks/useListQuery";
import { Badge, Button, Card, ErrorBox, PageHeader, Pagination, SearchInput, Select, Spinner, Table } from "../components/ui";
import { date } from "../lib/format";

interface UserRow {
  id: string; full_name: string; email: string; phone: string | null; status: string; created_at: string;
  roles: string[]; order_count: number; reports_against: number;
}

interface MissingPhone { count: number; items: { id: string; full_name: string | null; email: string; reminded: boolean }[] }

/** A buyer's mobile number is compulsory. Lists accounts without one and lets the admin remind them. */
function MissingPhoneBanner({ showing, onShow }: { showing: boolean; onShow: (on: boolean) => void }) {
  const state = useApi(() => api.get<MissingPhone>("/admin/users/missing-phone"), []);
  const act = useAction();
  const [sent, setSent] = useState<number | null>(null);
  const d = state.data;
  if (!d || d.count === 0) return null;
  const unreminded = d.items.filter((u) => !u.reminded).length;
  const mail = `mailto:?bcc=${encodeURIComponent(d.items.map((u) => u.email).join(","))}`
    + `&subject=${encodeURIComponent("Add your mobile number on CampCart")}`
    + `&body=${encodeURIComponent("Hi,\n\nPlease open CampCart and add your mobile number in your profile. Sellers need it to arrange pickup, and you can't place orders without it.\n\nhttps://campcart-app.vercel.app\n\nThanks,\nCampCart")}`;
  const remind = async () => {
    const r = await act.run(() => api.post<{ sent: number }>("/admin/users/remind-missing-phone"));
    if (r) { setSent(r.sent); void state.reload(); }
  };
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
      <PhoneOff className="size-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <b>{d.count} {d.count === 1 ? "user hasn't" : "users haven't"} added a mobile number.</b>{" "}
        It's compulsory: they're asked for it the next time they open the app and can't order without it.
        {sent !== null && <span className="ml-1 font-medium">{sent ? `In-app reminder sent to ${sent}.` : "Everyone already has an unread reminder."}</span>}
        {act.error && <span className="ml-1 text-red-700">{act.error}</span>}
      </div>
      <Button variant="secondary" onClick={() => onShow(!showing)}>{showing ? "Show all users" : "Show them"}</Button>
      <Button variant="secondary" onClick={() => { window.location.href = mail; }}>Email them</Button>
      <Button busy={act.busy} disabled={unreminded === 0} title={unreminded === 0 ? "Each of them already has an unread reminder" : undefined} onClick={remind}>
        {unreminded === 0 ? "Reminder sent" : "Send in-app reminder"}
      </Button>
    </div>
  );
}

export default function Users() {
  const nav = useNavigate();
  const list = useListQuery<UserRow>("/admin/users", ["q", "role", "status", "missing_phone"]);
  return (
    <>
      <PageHeader title="Users" subtitle="Buyers, sellers and administrators" />
      <MissingPhoneBanner showing={list.filters.missing_phone === "true"} onShow={(on) => list.setFilter("missing_phone", on ? "true" : "")} />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={list.filters.q} onChange={(v) => list.setFilter("q", v)} placeholder="Name, email or phone" />
        <Select value={list.filters.role} onChange={(v) => list.setFilter("role", v)} options={["buyer", "seller", "admin"]} placeholder="All roles" />
        <Select value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={["active", "suspended"]} placeholder="Any status" />
      </div>
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      <Card padded={false}>
        {!list.data ? <Spinner /> : (
          <>
            <Table rows={list.data.items} rowKey={(r) => r.id} onRowClick={(r) => nav(`/users/${r.id}`)} empty="No users match these filters."
              columns={[
                { header: "Name", cell: (r) => r.full_name
                    ? <div><div className="font-medium text-slate-900">{r.full_name}</div><div className="text-xs text-slate-500">{r.email}</div></div>
                    : <div><div className="font-medium text-slate-900">{r.email}</div><div className="text-xs italic text-slate-400">No name yet</div></div> },
                { header: "Phone", cell: (r) => r.phone ?? <span className="font-medium text-amber-700">Missing</span> },
                { header: "Roles", cell: (r) => <div className="flex gap-1">{r.roles.map((x) => <Badge key={x}>{x}</Badge>)}</div> },
                { header: "Status", cell: (r) => <Badge status={r.status} /> },
                { header: "Orders", cell: (r) => r.order_count, className: "text-right" },
                { header: "Reports", cell: (r) => r.reports_against ? <span className="font-medium text-red-600">{r.reports_against}</span> : 0, className: "text-right" },
                { header: "Joined", cell: (r) => date(r.created_at, false) },
              ]} />
            <Pagination page={list.data.page} pages={list.data.pages} total={list.data.total} onPage={list.setPage} />
          </>
        )}
      </Card>
    </>
  );
}
