import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useApi } from "../hooks/useApi";
import { Button, Card, cx, Empty, Loadable, PageHeader, Pagination } from "../components/ui";
import { date } from "../lib/format";
import { fetchNotifications, markAllRead, markRead, notificationLink, type AppNotification } from "../lib/notifications";

export default function Notifications() {
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const state = useApi(() => fetchNotifications({ page, page_size: 30, unread_only: unreadOnly }), [page, unreadOnly]);
  const navigate = useNavigate();

  const open = async (n: AppNotification) => {
    if (!n.read_at) await markRead(n.id).catch(() => {});
    const to = notificationLink(n);
    if (to) navigate(to); else void state.reload();
  };

  return (
    <>
      <PageHeader title="Notifications" subtitle="Everything happening on CampCart: orders, payments to check, cash reports, approvals and disputes."
        actions={<>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1); }} /> Unread only
          </label>
          <Button variant="secondary" onClick={async () => { await markAllRead(); void state.reload(); }}>Mark all read</Button>
        </>} />
      <Loadable state={state}>
        {(d) => d.items.length === 0 ? <Empty>No notifications.</Empty> : (
          <Card padded={false}>
            <ul className="divide-y divide-slate-100">
              {d.items.map((n) => (
                <li key={n.id}>
                  <button onClick={() => void open(n)} className={cx("flex w-full items-start gap-3 px-5 py-3 text-left hover:bg-slate-50", !n.read_at && "bg-brand-50/60")}>
                    <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-slate-200" : "bg-brand-600")} aria-label={n.read_at ? "Read" : "Unread"} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-slate-900">{n.title}</span>
                      {n.body && <span className="block text-sm text-slate-600">{n.body}</span>}
                    </span>
                    <span className="shrink-0 text-xs text-slate-400">{date(n.created_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <Pagination page={d.page} pages={d.pages} total={d.total} onPage={setPage} />
          </Card>
        )}
      </Loadable>
    </>
  );
}
