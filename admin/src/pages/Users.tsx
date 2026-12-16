import { useNavigate } from "react-router-dom";
import { useListQuery } from "../hooks/useListQuery";
import { Badge, Card, ErrorBox, PageHeader, Pagination, SearchInput, Select, Spinner, Table } from "../components/ui";
import { date } from "../lib/format";

interface UserRow {
  id: string; full_name: string; email: string; phone: string | null; status: string; created_at: string;
  roles: string[]; order_count: number; reports_against: number;
}

export default function Users() {
  const nav = useNavigate();
  const list = useListQuery<UserRow>("/admin/users", ["q", "role", "status"]);
  return (
    <>
      <PageHeader title="Users" subtitle="Buyers, sellers and administrators" />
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
                { header: "Phone", cell: (r) => r.phone ?? "—" },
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
