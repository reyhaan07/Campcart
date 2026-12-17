import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { api } from "../services/api";
import { useAction, useApi } from "../hooks/useApi";
import { Button, Card, ErrorBox, inputCls, Loadable, PageHeader, Table } from "../components/ui";
import { date } from "../lib/format";

interface Notice { id: string; title: string; body: string | null; created_at: string; posted_by: string }
interface Event { id: string; title: string; starts_on: string; location: string | null }

const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** Notices and upcoming events shown on everyone's campus home screen in the app. */
export default function Campus() {
  const state = useApi(() => api.get<{ notices: Notice[]; events: Event[]; today: string }>("/admin/campus"), []);
  const act = useAction();
  const [notice, setNotice] = useState({ title: "", body: "" });
  const [event, setEvent] = useState({ title: "", starts_on: "", location: "" });

  const postNotice = async (e: FormEvent) => {
    e.preventDefault();
    if (notice.title.trim().length < 2) return act.setError("Give the notice a title.");
    const ok = await act.run(() => api.post("/admin/campus/notices", { title: notice.title.trim(), body: notice.body.trim() || null }));
    if (ok) { setNotice({ title: "", body: "" }); void state.reload(); }
  };
  const addEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (event.title.trim().length < 2) return act.setError("Give the event a name.");
    if (!event.starts_on) return act.setError("Pick the event date.");
    const ok = await act.run(() => api.post("/admin/campus/events", { title: event.title.trim(), starts_on: event.starts_on, location: event.location.trim() || null }));
    if (ok) { setEvent({ title: "", starts_on: "", location: "" }); void state.reload(); }
  };
  const remove = (what: "notices" | "events", id: string, title: string) => {
    if (!window.confirm(`Delete “${title}”? Everyone stops seeing it straight away.`)) return;
    void act.run(async () => { await api.del(`/admin/campus/${what}/${id}`); await state.reload(); });
  };

  return (
    <>
      <PageHeader title="Notices & events" subtitle="Shown to every student on the campus home screen of the app." />
      {act.error && <div className="mb-4"><ErrorBox message={act.error} /></div>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Post a notice">
          <form onSubmit={postNotice} className="space-y-3">
            <label className="block text-sm font-medium text-slate-700">Title
              <input value={notice.title} onChange={(e) => setNotice({ ...notice, title: e.target.value })} maxLength={120} className={inputCls + " mt-1 w-full"} placeholder="e.g. Library closed on Friday" />
            </label>
            <label className="block text-sm font-medium text-slate-700">Details (optional)
              <textarea value={notice.body} onChange={(e) => setNotice({ ...notice, body: e.target.value })} maxLength={2000} rows={3} className={inputCls + " mt-1 w-full"} />
            </label>
            <Button type="submit" busy={act.busy}>Post notice</Button>
          </form>
        </Card>
        <Card title="Add an event">
          <form onSubmit={addEvent} className="space-y-3">
            <label className="block text-sm font-medium text-slate-700">Event
              <input value={event.title} onChange={(e) => setEvent({ ...event, title: e.target.value })} maxLength={120} className={inputCls + " mt-1 w-full"} placeholder="e.g. Internal Exam" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-medium text-slate-700">Date
                <input type="date" value={event.starts_on} onChange={(e) => setEvent({ ...event, starts_on: e.target.value })} className={inputCls + " mt-1 w-full"} />
              </label>
              <label className="block text-sm font-medium text-slate-700">Place (optional)
                <input value={event.location} onChange={(e) => setEvent({ ...event, location: e.target.value })} maxLength={120} className={inputCls + " mt-1 w-full"} />
              </label>
            </div>
            <Button type="submit" busy={act.busy}>Add event</Button>
          </form>
        </Card>
      </div>

      <Loadable state={state}>
        {(d) => (
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card title="Notices" padded={false}>
              <Table rows={d.notices} rowKey={(r) => r.id} empty="No notices yet."
                columns={[
                  { header: "Notice", cell: (n) => <div><div className="font-medium text-slate-900">{n.title}</div>{n.body && <div className="line-clamp-2 text-xs text-slate-500">{n.body}</div>}</div> },
                  { header: "Posted", cell: (n) => <div className="text-xs">{date(n.created_at)}<div className="text-slate-500">{n.posted_by}</div></div> },
                  { header: "", className: "text-right", cell: (n) => <Button variant="ghost" aria-label={`Delete notice ${n.title}`} onClick={() => remove("notices", n.id, n.title)}><Trash2 className="size-4" /></Button> },
                ]} />
            </Card>
            <Card title="Events" padded={false}>
              <Table rows={d.events} rowKey={(r) => r.id} empty="No events yet."
                columns={[
                  { header: "Event", cell: (e) => <div><div className="font-medium text-slate-900">{e.title}</div>{e.location && <div className="text-xs text-slate-500">{e.location}</div>}</div> },
                  { header: "Date", cell: (e) => <span className={e.starts_on < d.today ? "text-slate-400" : ""}>{day(e.starts_on)}{e.starts_on < d.today ? " · past" : ""}</span> },
                  { header: "", className: "text-right", cell: (e) => <Button variant="ghost" aria-label={`Delete event ${e.title}`} onClick={() => remove("events", e.id, e.title)}><Trash2 className="size-4" /></Button> },
                ]} />
            </Card>
          </div>
        )}
      </Loadable>
    </>
  );
}
