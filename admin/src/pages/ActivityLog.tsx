import { useListQuery } from "../hooks/useListQuery";
import { Card, ErrorBox, PageHeader, Pagination, Select, Spinner, Table } from "../components/ui";
import { date, label } from "../lib/format";

interface LogRow {
  id: number; action: string; entity_type: string; entity_id: string | null; details: Record<string, unknown>;
  ip_address: string | null; created_at: string; admin_name: string; admin_email: string;
}

const ENTITIES = ["admin", "user", "seller", "product", "order", "category", "payout", "complaint", "report", "settings"];

export default function ActivityLog() {
  const list = useListQuery<LogRow>("/admin/activity-logs", ["entity_type"]);
  return (
    <>
      <PageHeader title="Activity log" subtitle="Every sensitive admin action, with who did it and when. Entries cannot be edited or deleted from the portal." />
      <div className="mb-4">
        <Select value={list.filters.entity_type} onChange={(v) => list.setFilter("entity_type", v)} options={ENTITIES} placeholder="All areas" />
      </div>
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      <Card padded={false}>
        {!list.data ? <Spinner /> : (
          <>
            <Table rows={list.data.items} rowKey={(r) => r.id} empty="No activity yet."
              columns={[
                { header: "When", cell: (r) => date(r.created_at) },
                { header: "Admin", cell: (r) => <div><div>{r.admin_name}</div><div className="text-xs text-slate-500">{r.admin_email}</div></div> },
                { header: "Action", cell: (r) => <span className="font-medium">{label(r.action)}</span> },
                { header: "Record", cell: (r) => <span className="text-xs"><span className="text-slate-500">{r.entity_type}</span> <span className="font-mono">{r.entity_id?.slice(0, 8)}</span></span> },
                { header: "Details", className: "max-w-md whitespace-normal", cell: (r) => (
                  <span className="text-xs text-slate-600">
                    {Object.entries(r.details).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${label(k)}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(" · ") || "—"}
                  </span>) },
                { header: "IP", cell: (r) => <span className="font-mono text-xs text-slate-500">{r.ip_address ?? "—"}</span> },
              ]} />
            <Pagination page={list.data.page} pages={list.data.pages} total={list.data.total} onPage={list.setPage} />
          </>
        )}
      </Card>
    </>
  );
}
