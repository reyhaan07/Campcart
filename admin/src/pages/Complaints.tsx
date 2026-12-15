import { useNavigate } from "react-router-dom";
import { useListQuery } from "../hooks/useListQuery";
import { Badge, Card, ErrorBox, PageHeader, Pagination, SearchInput, Select, Spinner, Table } from "../components/ui";
import { date, label } from "../lib/format";

interface ComplaintRow {
  id: string; complaint_number: string; type: string; subject: string; status: string; created_at: string;
  raised_by_name: string; assigned_admin_name: string | null;
}

export default function Complaints() {
  const nav = useNavigate();
  const list = useListQuery<ComplaintRow>("/admin/complaints", ["status", "type", "q", "assigned_to_me"]);
  return (
    <>
      <PageHeader title="Disputes & reports" subtitle="Complaints, product reports and order disputes. Open ones first." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput value={list.filters.q} onChange={(v) => list.setFilter("q", v)} placeholder="Ref, subject or person" />
        <Select value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={["open", "investigating", "resolved", "rejected"]} placeholder="Any status" />
        <Select value={list.filters.type} onChange={(v) => list.setFilter("type", v)} options={["order_issue", "product_report", "seller_report", "buyer_report", "payment_issue", "other"]} placeholder="Any type" />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={list.filters.assigned_to_me === "true"} onChange={(e) => list.setFilter("assigned_to_me", e.target.checked ? "true" : "")} /> Assigned to me
        </label>
      </div>
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      <Card padded={false}>
        {!list.data ? <Spinner /> : (
          <>
            <Table rows={list.data.items} rowKey={(r) => r.id} onRowClick={(r) => nav(`/complaints/${r.id}`)} empty="No complaints. 🎉"
              columns={[
                { header: "Ref", cell: (r) => <span className="font-medium text-slate-900">{r.complaint_number}</span> },
                { header: "Type", cell: (r) => label(r.type) },
                { header: "Subject", cell: (r) => r.subject, className: "max-w-sm truncate" },
                { header: "Raised by", cell: (r) => r.raised_by_name },
                { header: "Status", cell: (r) => <Badge status={r.status} /> },
                { header: "Assigned", cell: (r) => r.assigned_admin_name ?? <span className="text-slate-400">Unassigned</span> },
                { header: "Opened", cell: (r) => date(r.created_at) },
              ]} />
            <Pagination page={list.data.page} pages={list.data.pages} total={list.data.total} onPage={list.setPage} />
          </>
        )}
      </Card>
    </>
  );
}
