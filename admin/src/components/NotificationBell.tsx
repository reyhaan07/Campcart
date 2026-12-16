import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell } from "lucide-react";
import { ago, fetchNotifications, markAllRead, markRead, notificationLink, type AppNotification } from "../lib/notifications";
import { cx } from "./ui";

const POLL_MS = 30_000;

/** Bell with an unread count; opens the latest notifications. Polls so new events show up without a reload. */
export default function NotificationBell() {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const refresh = useCallback(async () => {
    try {
      const [latest, unreadPage] = await Promise.all([fetchNotifications({ page_size: 15 }), fetchNotifications({ unread_only: true, page_size: 1 })]);
      setItems(latest.items);
      setUnread(unreadPage.total);
    } catch { /* keep the last state; the next poll retries */ }
  }, []);

  useEffect(() => {
    void refresh();
    const t = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, POLL_MS);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => { clearInterval(t); window.removeEventListener("focus", onFocus); };
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const openItem = async (n: AppNotification) => {
    setOpen(false);
    if (!n.read_at) { await markRead(n.id).catch(() => {}); void refresh(); }
    const to = notificationLink(n);
    if (to) navigate(to);
  };

  return (
    <div className="relative" ref={box}>
      <button onClick={() => { setOpen((o) => !o); if (!open) void refresh(); }} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        aria-expanded={open} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100">
        <Bell className="size-5" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] font-semibold leading-5 text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div role="dialog" aria-label="Notifications" className="absolute right-0 z-50 mt-2 w-96 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <span className="font-semibold text-slate-900">Notifications</span>
            {unread > 0 && <button className="text-sm text-brand-700 hover:underline" onClick={async () => { await markAllRead().catch(() => {}); void refresh(); }}>Mark all read</button>}
          </div>
          <ul className="max-h-[60vh] overflow-y-auto">
            {items.length === 0 && <li className="px-4 py-8 text-center text-sm text-slate-500">Nothing yet. New activity shows up here.</li>}
            {items.map((n) => (
              <li key={n.id}>
                <button onClick={() => void openItem(n)} className={cx("flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50", !n.read_at && "bg-brand-50/60")}>
                  <span className={cx("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-brand-600")} aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-slate-900">{n.title}</span>
                    {n.body && <span className="block text-sm text-slate-600">{n.body}</span>}
                    <span className="block text-xs text-slate-400">{ago(n.created_at)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Link to="/notifications" onClick={() => setOpen(false)} className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm font-medium text-brand-700 hover:bg-slate-50">View all</Link>
        </div>
      )}
    </div>
  );
}
