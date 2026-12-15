import { useState } from "react";
import { Download } from "lucide-react";
import { api } from "../services/api";
import { useAction, useApi } from "../hooks/useApi";
import { Button, Card, ErrorBox, inputCls, Loadable, PageHeader, Table } from "../components/ui";
import { downloadBlob, label, money } from "../lib/format";

const REPORTS: { id: string; name: string; periodic: boolean }[] = [
  { id: "sales", name: "Sales", periodic: true },
  { id: "commission", name: "Commission", periodic: true },
  { id: "user-growth", name: "User growth", periodic: true },
  { id: "seller-performance", name: "Seller performance", periodic: false },
  { id: "product-performance", name: "Product performance", periodic: false },
  { id: "orders", name: "Orders", periodic: false },
  { id: "payments", name: "Payments", periodic: false },
  { id: "refunds", name: "Refunds", periodic: false },
];

const iso = (d: Date) => d.toISOString().slice(0, 10);

export default function Reports() {
  const [kind, setKind] = useState("sales");
  const [period, setPeriod] = useState("day");
  const [from, setFrom] = useState(iso(new Date(Date.now() - 30 * 864e5)));
  const [to, setTo] = useState(iso(new Date()));
  const meta = REPORTS.find((r) => r.id === kind)!;
  const query = { date_from: from, date_to: to, period };
  const state = useApi(() => api.get<{ rows: Record<string, unknown>[] }>(`/admin/reports/${kind}`, query), [kind, from, to, period]);
  const dl = useAction();

  const exportCsv = () => dl.run(async () => downloadBlob(await api.blob(`/admin/reports/${kind}`, { ...query, format: "csv" }), `campcart-${kind}-${from}-to-${to}.csv`));

  const cell = (k: string, v: unknown) => {
    if (v == null) return "—";
    if (k.endsWith("_paise")) return money(Number(v));
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).toLocaleString("en-IN");
    return String(v);
  };

  return (
    <>
      <PageHeader title="Reports" subtitle="Exports are logged in the activity log."
        actions={<Button variant="secondary" busy={dl.busy} onClick={exportCsv}><Download className="size-4" /> Export CSV</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputCls} aria-label="Report">
          {REPORTS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        {meta.periodic && (
          <select value={period} onChange={(e) => setPeriod(e.target.value)} className={inputCls} aria-label="Group by">
            <option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option>
          </select>
        )}
        <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={inputCls} aria-label="From" />
        <span className="text-sm text-slate-400">to</span>
        <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={inputCls} aria-label="To" />
      </div>
      {dl.error && <div className="mb-4"><ErrorBox message={dl.error} /></div>}
      <Loadable state={state}>
        {(d) => {
          const cols = d.rows.length ? Object.keys(d.rows[0]) : [];
          return (
            <Card padded={false}>
              <Table rows={d.rows} rowKey={(r) => JSON.stringify(r)} empty="No data for this period."
                columns={cols.map((k) => ({ header: label(k.replace(/_paise$/, "")), cell: (r: Record<string, unknown>) => cell(k, r[k]),
                  className: k.endsWith("_paise") || typeof d.rows[0][k] === "number" ? "text-right" : undefined }))} />
            </Card>
          );
        }}
      </Loadable>
    </>
  );
}
