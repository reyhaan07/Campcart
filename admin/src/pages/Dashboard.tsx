import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { api } from "../services/api";
import { useApi } from "../hooks/useApi";
import { Badge, Card, Loadable, PageHeader, Stat, Table } from "../components/ui";
import { DailyBars, HorizontalBars, TrendArea } from "../charts/charts";
import { date, label, money, moneyShort, num } from "../lib/format";

interface Dashboard {
  metrics: Record<string, number>;
  daily: { day: string; revenue_paise: number; commission_paise: number; orders: number; registrations: number }[];
  products_by_category: { name: string; products: number }[];
  user_distribution: { name: string; value: number }[];
  recent_admin_activity: { action: string; entity_type: string; entity_id: string; created_at: string; admin_name: string }[];
  recent_orders: { id: string; order_number: string; status: string; total_paise: number; created_at: string; store_name: string }[];
  pending: { sellers: number; products: number; complaints: number };
}

export default function DashboardPage() {
  const state = useApi(() => api.get<Dashboard>("/admin/dashboard"), []);
  const nav = useNavigate();

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Live figures from the CampCart database" />
      <Loadable state={state}>
        {(d) => {
          const m = d.metrics;
          const revenue30 = d.daily.reduce((s, x) => s + x.revenue_paise, 0);
          return (
            <div className="space-y-6">
              {(d.pending.sellers > 0 || d.pending.products > 0 || d.pending.complaints > 0) && (
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <span className="flex items-center gap-2 font-medium"><AlertTriangle className="size-4" /> Needs your attention</span>
                  {d.pending.sellers > 0 && <Link className="underline" to="/sellers?status=pending">{d.pending.sellers} seller application{d.pending.sellers > 1 ? "s" : ""}</Link>}
                  {d.pending.products > 0 && <Link className="underline" to="/products?status=submitted">{d.pending.products} product{d.pending.products > 1 ? "s" : ""} awaiting approval</Link>}
                  {d.pending.complaints > 0 && <Link className="underline" to="/complaints?status=open">{d.pending.complaints} open dispute{d.pending.complaints > 1 ? "s" : ""}</Link>}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="Transaction value" value={moneyShort(m.total_transaction_value_paise)} hint="Completed orders, all time" />
                <Stat label="Platform commission" value={moneyShort(m.platform_commission_paise)} />
                <Link to="/finance?tab=upi"><Stat label="UPI payments to check" value={num(m.upi_payments_to_check)} tone={m.upi_payments_to_check ? "warn" : "default"} hint="Match the UTR in your bank app" /></Link>
                <Link to="/orders?payment_status=paid&status=cancelled"><Stat label="Refunds to send" value={num(m.refunds_to_send)} tone={m.refunds_to_send ? "bad" : "default"} /></Link>
                <Stat label="Open disputes" value={num(m.open_disputes)} tone={m.open_disputes ? "warn" : "default"} />
              </div>

              <div className="grid gap-6 lg:grid-cols-3">
                <Card title="Revenue, last 30 days" className="lg:col-span-2"
                  actions={<span className="text-sm font-semibold text-slate-900">{money(revenue30)}</span>}>
                  {revenue30 > 0
                    ? <TrendArea data={d.daily} dataKey="revenue_paise" format={(v) => moneyShort(v)} />
                    : <div className="flex h-[220px] items-center justify-center text-sm text-slate-500">No completed sales in the last 30 days.</div>}
                </Card>
                <Card title="Users">
                  <dl className="grid grid-cols-2 gap-4">
                    <Stat label="Total" value={num(m.total_users)} />
                    <Stat label="Suspended" value={num(m.suspended)} tone={m.suspended ? "bad" : "default"} />
                    {d.user_distribution.map((u) => <Stat key={u.name} label={u.name} value={num(u.value)} />)}
                    <Stat label="Verified sellers" value={num(m.verified_sellers)} tone="good" />
                    <Stat label="Awaiting verification" value={num(m.pending_seller_verification)} tone={m.pending_seller_verification ? "warn" : "default"} />
                  </dl>
                </Card>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <Card title="Orders per day"><DailyBars data={d.daily} dataKey="orders" name="Orders" /></Card>
                <Card title="New registrations per day"><DailyBars data={d.daily} dataKey="registrations" name="Registrations" /></Card>
              </div>

              <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8">
                <Stat label="Products" value={num(m.total_products)} />
                <Stat label="Live" value={num(m.approved_products)} />
                <Stat label="Pending review" value={num(m.pending_product_approvals)} tone={m.pending_product_approvals ? "warn" : "default"} />
                <Stat label="Rejected" value={num(m.rejected_products)} />
                <Stat label="Orders" value={num(m.total_orders)} />
                <Stat label="Active" value={num(m.active_orders)} />
                <Stat label="Completed" value={num(m.completed_orders)} />
                <Stat label="Cancelled" value={num(m.cancelled_orders)} />
              </div>

              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                <Stat label="Successful payments" value={num(m.successful_payments)} />
                <Stat label="Failed payments" value={num(m.failed_payments)} tone={m.failed_payments ? "bad" : "default"} />
                <Stat label="Refunds" value={num(m.refunds)} />
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <Card title="Live products by category">
                  {d.products_by_category.length
                    ? <HorizontalBars data={d.products_by_category} dataKey="products" nameKey="name" name="Live products" />
                    : <p className="text-sm text-slate-500">No categories yet. <Link className="text-brand-700 underline" to="/categories">Create one</Link>.</p>}
                </Card>
                <Card title="Recent orders" padded={false} actions={<Link to="/orders" className="flex items-center gap-1 text-xs text-brand-700">All orders <ArrowRight className="size-3" /></Link>}>
                  <Table rows={d.recent_orders} rowKey={(r) => r.id} onRowClick={(r) => nav(`/orders/${r.id}`)} empty="No orders yet."
                    columns={[
                      { header: "Order", cell: (r) => <span className="font-medium">{r.order_number}</span> },
                      { header: "Seller", cell: (r) => r.store_name },
                      { header: "Status", cell: (r) => <Badge status={r.status} /> },
                      { header: "Total", cell: (r) => money(r.total_paise), className: "text-right" },
                    ]} />
                </Card>
              </div>

              <Card title="Recent admin activity" padded={false} actions={<Link to="/activity" className="flex items-center gap-1 text-xs text-brand-700">Full log <ArrowRight className="size-3" /></Link>}>
                <Table rows={d.recent_admin_activity} rowKey={(r) => r.created_at + r.action} empty="No admin actions recorded yet."
                  columns={[
                    { header: "When", cell: (r) => date(r.created_at) },
                    { header: "Admin", cell: (r) => r.admin_name },
                    { header: "Action", cell: (r) => label(r.action) },
                    { header: "Target", cell: (r) => <span className="text-slate-500">{r.entity_type}</span> },
                  ]} />
              </Card>
            </div>
          );
        }}
      </Loadable>
    </>
  );
}
