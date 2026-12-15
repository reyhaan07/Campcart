import { useNavigate } from "react-router-dom";
import { useListQuery } from "../hooks/useListQuery";
import { Badge, Card, ErrorBox, inputCls, PageHeader, Pagination, SearchInput, Select, Spinner, Table } from "../components/ui";
import { date, label, money } from "../lib/format";

interface OrderRow {
  id: string; order_number: string; status: string; payment_method: string; payment_status: string; total_paise: number;
  commission_paise: number; created_at: string; buyer_name: string; store_name: string;
}

export default function Orders() {
  const nav = useNavigate();
  const list = useListQuery<OrderRow>("/admin/orders", ["status", "payment_status", "q", "date_from", "date_to"]);
  return (
    <>
      <PageHeader title="Orders" />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput value={list.filters.q} onChange={(v) => list.setFilter("q", v)} placeholder="Order no., buyer or store" />
        <Select value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={["pending", "confirmed", "ready_for_collection", "completed", "cancelled"]} placeholder="Any status" />
        <Select value={list.filters.payment_status} onChange={(v) => list.setFilter("payment_status", v)} options={["pending", "paid", "failed", "refunded"]} placeholder="Any payment" />
        <input type="date" aria-label="From date" value={list.filters.date_from} onChange={(e) => list.setFilter("date_from", e.target.value)} className={inputCls} />
        <span className="text-sm text-slate-400">to</span>
        <input type="date" aria-label="To date" value={list.filters.date_to} onChange={(e) => list.setFilter("date_to", e.target.value)} className={inputCls} />
      </div>
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      <Card padded={false}>
        {!list.data ? <Spinner /> : (
          <>
            <Table rows={list.data.items} rowKey={(r) => r.id} onRowClick={(r) => nav(`/orders/${r.id}`)} empty="No orders match these filters."
              columns={[
                { header: "Order", cell: (r) => <span className="font-medium text-slate-900">{r.order_number}</span> },
                { header: "Buyer", cell: (r) => r.buyer_name },
                { header: "Seller", cell: (r) => r.store_name },
                { header: "Status", cell: (r) => <Badge status={r.status} /> },
                { header: "Payment", cell: (r) => <span className="flex items-center gap-1.5"><Badge status={r.payment_status} /><span className="text-xs text-slate-500">{label(r.payment_method)}</span></span> },
                { header: "Total", cell: (r) => money(r.total_paise), className: "text-right" },
                { header: "Commission", cell: (r) => money(r.commission_paise), className: "text-right" },
                { header: "Placed", cell: (r) => date(r.created_at) },
              ]} />
            <Pagination page={list.data.page} pages={list.data.pages} total={list.data.total} onPage={list.setPage} />
          </>
        )}
      </Card>
    </>
  );
}
