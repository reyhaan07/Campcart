import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Lock, Paperclip } from "lucide-react";
import { api } from "../services/api";
import { signedUrl } from "../lib/supabase";
import { useAction, useApi } from "../hooks/useApi";
import { Badge, Button, Card, cx, ErrorBox, Field, inputCls, Loadable, Modal, PageHeader } from "../components/ui";
import { date, label } from "../lib/format";

interface Complaint {
  id: string; complaint_number: string; type: string; subject: string; description: string; status: string;
  resolution: string | null; resolved_at: string | null; created_at: string; order_id: string | null; product_id: string | null;
  against_user_id: string | null; raised_by_id: string; raised_by_name: string; raised_by_email: string; against_name: string | null;
  assigned_admin_name: string | null; assigned_admin_id: string | null; order_number: string | null; product_name: string | null;
  evidence: { id: string; storage_path: string; created_at: string }[];
  notes: { id: number; note: string; is_internal: boolean; status_change: string | null; created_at: string; author_name: string }[];
}

export default function ComplaintDetailPage() {
  const { id } = useParams();
  const state = useApi(() => api.get<Complaint>(`/admin/complaints/${id}`), [id]);
  const act = useAction();
  const [note, setNote] = useState("");
  const [internal, setInternal] = useState(true);
  const [closing, setClosing] = useState<"resolved" | "rejected" | null>(null);
  const [resolution, setResolution] = useState("");

  const patch = (body: object) => act.run(async () => state.setData(await api.patch<Complaint>(`/admin/complaints/${id}`, body)));
  const addNote = async () => {
    if (!note.trim()) return;
    if (await patch({ note: note.trim(), note_is_internal: internal })) setNote("");
  };
  const close = async () => {
    if (await patch({ status: closing, resolution: resolution.trim() })) { setClosing(null); setResolution(""); }
  };
  const openEvidence = (path: string) => act.run(async () => window.open(await signedUrl("complaint-evidence", path), "_blank", "noopener"));

  return (
    <Loadable state={state}>
      {(c) => {
        const closed = c.status === "resolved" || c.status === "rejected";
        return (
          <>
            <PageHeader title={<span className="flex items-center gap-3">{c.complaint_number} <Badge status={c.status} /></span>}
              subtitle={`${label(c.type)} · opened ${date(c.created_at)}`}
              actions={!closed && <>
                {!c.assigned_admin_id && <Button variant="secondary" busy={act.busy} onClick={() => patch({ assign_to_me: true })}>Assign to me</Button>}
                {c.status === "open" && <Button variant="secondary" busy={act.busy} onClick={() => patch({ status: "investigating" })}>Start investigating</Button>}
                <Button variant="secondary" onClick={() => setClosing("rejected")}>Reject</Button>
                <Button onClick={() => setClosing("resolved")}>Resolve</Button>
              </>} />
            {act.error && <div className="mb-4"><ErrorBox message={act.error} /></div>}
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="space-y-6 lg:col-span-2">
                <Card title={c.subject}>
                  <p className="whitespace-pre-wrap text-sm text-slate-700">{c.description}</p>
                  {c.resolution && <div className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900"><strong>Resolution:</strong> {c.resolution}</div>}
                </Card>
                <Card title="Conversation & notes">
                  <ol className="space-y-3">
                    {c.notes.map((n) => (
                      <li key={n.id} className={cx("rounded-lg p-3 text-sm", n.is_internal ? "border border-dashed border-amber-300 bg-amber-50/60" : "bg-slate-50")}>
                        <div className="mb-1 flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-medium text-slate-700">{n.author_name}</span> · {date(n.created_at)}
                          {n.is_internal && <span className="flex items-center gap-1 text-amber-700"><Lock className="size-3" /> Internal</span>}
                          {n.status_change && <Badge status={n.status_change} />}
                        </div>
                        <p className="whitespace-pre-wrap">{n.note}</p>
                      </li>
                    ))}
                    {!c.notes.length && <li className="text-sm text-slate-500">No messages yet.</li>}
                  </ol>
                  {!closed && (
                    <div className="mt-4 border-t border-slate-100 pt-4">
                      <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={4000} placeholder="Write a note…" className={inputCls + " w-full"} />
                      <div className="mt-2 flex items-center justify-between">
                        <label className="flex items-center gap-2 text-sm text-slate-600">
                          <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
                          Internal (admins only). Untick to send to {c.raised_by_name}.
                        </label>
                        <Button busy={act.busy} disabled={!note.trim()} onClick={addNote}>{internal ? "Add note" : "Send reply"}</Button>
                      </div>
                    </div>
                  )}
                </Card>
              </div>
              <div className="space-y-6">
                <Card title="Details">
                  <dl>
                    <Field label="Raised by"><Link className="text-brand-700 underline" to={`/users/${c.raised_by_id}`}>{c.raised_by_name}</Link><div className="text-xs text-slate-500">{c.raised_by_email}</div></Field>
                    {c.against_user_id && <Field label="Against"><Link className="text-brand-700 underline" to={`/users/${c.against_user_id}`}>{c.against_name}</Link></Field>}
                    {c.order_id && <Field label="Order"><Link className="text-brand-700 underline" to={`/orders/${c.order_id}`}>{c.order_number}</Link></Field>}
                    {c.product_id && <Field label="Product"><Link className="text-brand-700 underline" to={`/products/${c.product_id}`}>{c.product_name}</Link></Field>}
                    <Field label="Assigned to">{c.assigned_admin_name ?? "Unassigned"}</Field>
                    {c.resolved_at && <Field label="Closed">{date(c.resolved_at)}</Field>}
                  </dl>
                </Card>
                <Card title={`Evidence (${c.evidence.length})`}>
                  {c.evidence.length ? c.evidence.map((e, i) => (
                    <button key={e.id} onClick={() => openEvidence(e.storage_path)} className="mb-2 flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50">
                      <Paperclip className="size-4 text-slate-400" /> File {i + 1} <span className="ml-auto text-xs text-slate-500">{date(e.created_at, false)}</span>
                    </button>
                  )) : <p className="text-sm text-slate-500">No files attached.</p>}
                </Card>
              </div>
            </div>
            <Modal open={!!closing} title={closing === "resolved" ? "Resolve complaint" : "Reject complaint"} onClose={() => setClosing(null)}
              footer={<><Button variant="secondary" onClick={() => setClosing(null)}>Cancel</Button><Button busy={act.busy} disabled={resolution.trim().length < 3} onClick={close}>{closing === "resolved" ? "Resolve" : "Reject"}</Button></>}>
              <label className="block text-sm font-medium text-slate-700">Summary for {c.raised_by_name}
                <textarea value={resolution} onChange={(e) => setResolution(e.target.value)} rows={4} maxLength={2000} className={inputCls + " mt-1 w-full"} autoFocus />
              </label>
              {act.error && <p className="mt-2 text-sm text-red-600">{act.error}</p>}
            </Modal>
          </>
        );
      }}
    </Loadable>
  );
}
