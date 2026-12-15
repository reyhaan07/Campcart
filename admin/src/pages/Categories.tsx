import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { api } from "../services/api";
import { useAction, useApi } from "../hooks/useApi";
import { Badge, Button, Card, ErrorBox, inputCls, Loadable, Modal, PageHeader, Table } from "../components/ui";

interface Category {
  id: string; name: string; slug: string; description: string | null; is_active: boolean; sort_order: number;
  product_count: number; live_products: number;
}

const blank = { name: "", description: "", sort_order: 0 };

export default function Categories() {
  const state = useApi(() => api.get<Category[]>("/admin/categories"), []);
  const act = useAction();
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const [form, setForm] = useState(blank);

  const open = (c: Category | "new") => {
    setEditing(c);
    act.setError(null);
    setForm(c === "new" ? blank : { name: c.name, description: c.description ?? "", sort_order: c.sort_order });
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const body = { name: form.name.trim(), description: form.description.trim() || null, sort_order: Number(form.sort_order) || 0 };
    const ok = await act.run(() => editing === "new" ? api.post("/admin/categories", body) : api.patch(`/admin/categories/${(editing as Category).id}`, body));
    if (ok) { setEditing(null); void state.reload(); }
  };

  const toggle = (c: Category) => act.run(async () => {
    await api.patch(`/admin/categories/${c.id}`, { is_active: !c.is_active });
    await state.reload();
  });

  return (
    <>
      <PageHeader title="Categories" subtitle="Inactive categories and their products are hidden from buyers."
        actions={<Button onClick={() => open("new")}><Plus className="size-4" /> New category</Button>} />
      {act.error && !editing && <div className="mb-4"><ErrorBox message={act.error} /></div>}
      <Loadable state={state}>
        {(cats) => (
          <Card padded={false}>
            <Table rows={cats} rowKey={(r) => r.id} empty="No categories yet. Sellers need at least one to list products."
              columns={[
                { header: "Name", cell: (c) => <div><div className="font-medium text-slate-900">{c.name}</div><div className="text-xs text-slate-500">/{c.slug}</div></div> },
                { header: "Status", cell: (c) => <Badge status={c.is_active ? "active" : "inactive"}>{c.is_active ? "Active" : "Inactive"}</Badge> },
                { header: "Products", cell: (c) => <Link className="text-brand-700 underline" to={`/products?category_id=${c.id}`}>{c.product_count} ({c.live_products} live)</Link> },
                { header: "Order", cell: (c) => c.sort_order, className: "text-right" },
                { header: "", className: "text-right", cell: (c) => (
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" onClick={() => open(c)}>Edit</Button>
                    <Button variant="secondary" busy={act.busy} onClick={() => toggle(c)}>{c.is_active ? "Deactivate" : "Activate"}</Button>
                  </div>) },
              ]} />
          </Card>
        )}
      </Loadable>
      <Modal open={editing !== null} title={editing === "new" ? "New category" : "Edit category"} onClose={() => setEditing(null)}
        footer={<><Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button><Button form="cat-form" type="submit" busy={act.busy}>Save</Button></>}>
        <form id="cat-form" onSubmit={save} className="space-y-3">
          <label className="block text-sm font-medium text-slate-700">Name
            <input required minLength={2} maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls + " mt-1 w-full"} />
          </label>
          <label className="block text-sm font-medium text-slate-700">Description
            <textarea maxLength={300} rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls + " mt-1 w-full"} />
          </label>
          <label className="block text-sm font-medium text-slate-700">Display order
            <input type="number" min={0} max={1000} value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} className={inputCls + " mt-1 w-32"} />
          </label>
          {act.error && <p className="text-sm text-red-600">{act.error}</p>}
        </form>
      </Modal>
    </>
  );
}
