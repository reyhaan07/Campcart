import { useNavigate } from "react-router-dom";
import { useListQuery } from "../hooks/useListQuery";
import { useApi } from "../hooks/useApi";
import { api } from "../services/api";
import { Badge, Card, ErrorBox, inputCls, PageHeader, Pagination, SearchInput, Select, Spinner, Table, Thumb } from "../components/ui";
import { date, money } from "../lib/format";

interface ProductRow {
  id: string; name: string; status: string; price_paise: number; discount_price_paise: number | null; stock: number;
  is_featured: boolean; submitted_at: string | null; updated_at: string; store_name: string; category_name: string;
  open_reports: number; image_url: string | null;
}

const STATUSES = ["submitted", "under_review", "approved", "rejected", "suspended", "inactive", "draft"];

export default function Products() {
  const nav = useNavigate();
  const list = useListQuery<ProductRow>("/admin/products", ["status", "q", "category_id", "reported"]);
  const cats = useApi(() => api.get<{ id: string; name: string }[]>("/admin/categories"), []);
  const reviewing = list.filters.status === "submitted" || list.filters.status === "under_review";

  return (
    <>
      <PageHeader title="Products" subtitle={reviewing ? "Oldest submissions first" : "Every listing on CampCart"} />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={list.filters.q} onChange={(v) => list.setFilter("q", v)} placeholder="Product or store" />
        <Select value={list.filters.status} onChange={(v) => list.setFilter("status", v)} options={STATUSES} placeholder="All statuses" />
        <select value={list.filters.category_id} onChange={(e) => list.setFilter("category_id", e.target.value)} className={inputCls}>
          <option value="">All categories</option>
          {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={list.filters.reported === "true"} onChange={(e) => list.setFilter("reported", e.target.checked ? "true" : "")} />
          Reported only
        </label>
      </div>
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      <Card padded={false}>
        {!list.data ? <Spinner /> : (
          <>
            <Table rows={list.data.items} rowKey={(r) => r.id} onRowClick={(r) => nav(`/products/${r.id}`)} empty="No products match these filters."
              columns={[
                { header: "", cell: (r) => <Thumb url={r.image_url} alt={r.name} />, className: "w-14" },
                { header: "Product", cell: (r) => <div><div className="font-medium text-slate-900">{r.name}{r.is_featured && <span className="ml-2 text-xs text-amber-600">★ Featured</span>}</div><div className="text-xs text-slate-500">{r.store_name} · {r.category_name}</div></div> },
                { header: "Status", cell: (r) => <Badge status={r.status} /> },
                { header: "Price", cell: (r) => r.discount_price_paise ? <><span className="text-slate-400 line-through">{money(r.price_paise)}</span> {money(r.discount_price_paise)}</> : money(r.price_paise), className: "text-right" },
                { header: "Stock", cell: (r) => r.stock, className: "text-right" },
                { header: "Reports", cell: (r) => r.open_reports ? <span className="font-medium text-red-600">{r.open_reports}</span> : "—", className: "text-right" },
                { header: reviewing ? "Submitted" : "Updated", cell: (r) => date(reviewing ? r.submitted_at : r.updated_at) },
              ]} />
            <Pagination page={list.data.page} pages={list.data.pages} total={list.data.total} onPage={list.setPage} />
          </>
        )}
      </Card>
    </>
  );
}
