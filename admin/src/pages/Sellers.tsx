import { useNavigate } from "react-router-dom";
import { useListQuery } from "../hooks/useListQuery";
import { Badge, Card, ErrorBox, PageHeader, Pagination, SearchInput, Select, Spinner, Table } from "../components/ui";
import { date } from "../lib/format";

interface SellerRow {
  id: string; store_name: string; status: string; college_id_number: string; department: string | null; created_at: string;
  full_name: string; email: string; live_products: number; completed_orders: number;
}

export default function Sellers() {
  const nav = useNavigate();
  const list = useListQuery<SellerRow>("/admin/sellers", ["status", "q"]);
  return (
    <>
      <PageHeader title="Sellers" subtitle="Applications are listed first. Verify the college ID before approving." />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={list.filters.q} onChange={(v) => list.setFilter("q", v)} placeholder="Store, name, email, college ID" />
        <Select value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={["pending", "approved", "rejected", "suspended"]} placeholder="All statuses" />
      </div>
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      <Card padded={false}>
        {!list.data ? <Spinner /> : (
          <>
            <Table rows={list.data.items} rowKey={(r) => r.id} onRowClick={(r) => nav(`/sellers/${r.id}`)} empty="No sellers match these filters."
              columns={[
                { header: "Store", cell: (r) => <div><div className="font-medium text-slate-900">{r.store_name}</div><div className="text-xs text-slate-500">{r.full_name ? `${r.full_name} · ${r.email}` : r.email}</div></div> },
                { header: "College ID", cell: (r) => <span className="font-mono text-xs">{r.college_id_number}</span> },
                { header: "Department", cell: (r) => r.department ?? "—" },
                { header: "Status", cell: (r) => <Badge status={r.status} /> },
                { header: "Live products", cell: (r) => r.live_products, className: "text-right" },
                { header: "Completed orders", cell: (r) => r.completed_orders, className: "text-right" },
                { header: "Applied", cell: (r) => date(r.created_at, false) },
              ]} />
            <Pagination page={list.data.page} pages={list.data.pages} total={list.data.total} onPage={list.setPage} />
          </>
        )}
      </Card>
    </>
  );
}
