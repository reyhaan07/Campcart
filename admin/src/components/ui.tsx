import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import { label } from "../lib/format";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

// ---------------------------------------------------------------- buttons
type Variant = "primary" | "secondary" | "danger" | "ghost";
const variants: Record<Variant, string> = {
  primary: "bg-brand-700 text-white hover:bg-brand-800 disabled:bg-brand-700/50",
  secondary: "bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:text-slate-400",
  danger: "bg-red-600 text-white hover:bg-red-700 disabled:bg-red-600/50",
  ghost: "text-slate-600 hover:bg-slate-100",
};

export function Button({ variant = "primary", busy, children, className, disabled, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      className={cx("inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition disabled:cursor-not-allowed", variants[variant], className)}
    >
      {busy && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- layout bits
export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className, padded = true }:
  { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={cx("rounded-xl border border-slate-200 bg-white shadow-sm", className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          {actions}
        </header>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function Stat({ label: l, value, hint, tone = "default" }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "warn" | "bad" | "good" }) {
  const toneCls = { default: "text-slate-900", warn: "text-amber-600", bad: "text-red-600", good: "text-emerald-600" }[tone];
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{l}</div>
      <div className={cx("mt-1 text-2xl font-semibold", toneCls)}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

export function Field({ label: l, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-1.5">
      <dt className="text-xs font-medium text-slate-500">{l}</dt>
      <dd className="text-sm text-slate-900 break-words">{children ?? "—"}</dd>
    </div>
  );
}

// ---------------------------------------------------------------- status
const STATUS_TONES: Record<string, string> = {
  approved: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  active: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  resolved: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  pending: "bg-amber-50 text-amber-700 ring-amber-600/20",
  submitted: "bg-amber-50 text-amber-700 ring-amber-600/20",
  requested: "bg-amber-50 text-amber-700 ring-amber-600/20",
  open: "bg-amber-50 text-amber-700 ring-amber-600/20",
  under_review: "bg-sky-50 text-sky-700 ring-sky-600/20",
  investigating: "bg-sky-50 text-sky-700 ring-sky-600/20",
  confirmed: "bg-sky-50 text-sky-700 ring-sky-600/20",
  processing: "bg-sky-50 text-sky-700 ring-sky-600/20",
  ready_for_collection: "bg-indigo-50 text-indigo-700 ring-indigo-600/20",
  rejected: "bg-red-50 text-red-700 ring-red-600/20",
  suspended: "bg-red-50 text-red-700 ring-red-600/20",
  cancelled: "bg-red-50 text-red-700 ring-red-600/20",
  failed: "bg-red-50 text-red-700 ring-red-600/20",
  refunded: "bg-violet-50 text-violet-700 ring-violet-600/20",
  deleted: "bg-slate-100 text-slate-600 ring-slate-500/20",
};

export function Badge({ status, children }: { status?: string | null; children?: ReactNode }) {
  const tone = (status && STATUS_TONES[status]) || "bg-slate-100 text-slate-600 ring-slate-500/20";
  return (
    <span className={cx("inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset", tone)}>
      {children ?? label(status)}
    </span>
  );
}

// ---------------------------------------------------------------- feedback
export function Spinner({ text = "Loading…" }: { text?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
      <Loader2 className="size-4 animate-spin" /> {text}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <span>{message}</span>
      {onRetry && <Button variant="secondary" onClick={onRetry}>Retry</Button>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-12 text-center text-sm text-slate-500">{children}</div>;
}

/** Standard wrapper for "loading / error / content" states. */
export function Loadable<T>({ state, children }: { state: { data: T | null; error: string | null; loading: boolean; reload: () => void }; children: (d: T) => ReactNode }) {
  if (state.error && !state.data) return <ErrorBox message={state.error} onRetry={state.reload} />;
  if (!state.data) return <Spinner />;
  return <>{children(state.data)}</>;
}

// ---------------------------------------------------------------- tables
export interface Column<T> {
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
}

export function Table<T>({ rows, columns, onRowClick, empty = "Nothing to show yet.", rowKey }:
  { rows: T[]; columns: Column<T>[]; onRowClick?: (r: T) => void; empty?: string; rowKey: (r: T) => string | number }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-100 text-sm">
        <thead className="bg-slate-50/80">
          <tr>
            {columns.map((c) => (
              <th key={c.header} scope="col" className={cx("whitespace-nowrap px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-500", c.className)}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr
              key={rowKey(r)}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              onKeyDown={onRowClick ? (e) => e.key === "Enter" && onRowClick(r) : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              className={cx(onRowClick && "cursor-pointer hover:bg-slate-50")}
            >
              {columns.map((c) => (
                <td key={c.header} className={cx("whitespace-nowrap px-4 py-2.5 text-slate-700", c.className)}>{c.cell(r)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (p: number) => void }) {
  if (pages <= 1) return <div className="px-4 py-3 text-xs text-slate-500">{total} result{total === 1 ? "" : "s"}</div>;
  return (
    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
      <span>{total} results · page {page} of {pages}</span>
      <div className="flex gap-1">
        <Button variant="secondary" className="px-2 py-1" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="size-4" /></Button>
        <Button variant="secondary" className="px-2 py-1" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="size-4" /></Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- filters
export function SearchInput({ value, onChange, placeholder = "Search…" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  useEffect(() => {
    const t = setTimeout(() => v !== value && onChange(v), 350);
    return () => clearTimeout(t);
  }, [v, value, onChange]);
  return <input type="search" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} className={inputCls + " w-64"} />;
}

export const inputCls = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600";

export function Select({ value, onChange, options, placeholder }: { value: string; onChange: (v: string) => void; options: string[]; placeholder: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
      <option value="">{placeholder}</option>
      {options.map((o) => <option key={o} value={o}>{label(o)}</option>)}
    </select>
  );
}

// ---------------------------------------------------------------- dialogs
export function Modal({ open, title, onClose, children, footer }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-lg rounded-xl bg-white shadow-xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h3 className="font-semibold text-slate-900">{title}</h3>
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100" aria-label="Close"><X className="size-4" /></button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/** Asks for a reason (and optionally a second text) before a destructive or moderated action. */
export function ReasonDialog({ open, title, description, confirmLabel, danger = true, extraLabel, onClose, onConfirm }: {
  open: boolean; title: string; description?: string; confirmLabel: string; danger?: boolean; extraLabel?: string;
  onClose: () => void; onConfirm: (reason: string, extra: string) => Promise<string | undefined | void>;
}) {
  const [reason, setReason] = useState("");
  const [extra, setExtra] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setReason(""); setExtra(""); setErr(null); } }, [open]);
  const submit = async () => {
    if (reason.trim().length < 3) return setErr("Enter a reason (at least 3 characters).");
    setBusy(true);
    const e = await onConfirm(reason.trim(), extra.trim());
    setBusy(false);
    if (e) setErr(e); else onClose();
  };
  return (
    <Modal open={open} title={title} onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button variant={danger ? "danger" : "primary"} busy={busy} onClick={submit}>{confirmLabel}</Button>
    </>}>
      {description && <p className="mb-3 text-sm text-slate-600">{description}</p>}
      <label className="block text-sm font-medium text-slate-700">Reason <span className="text-slate-400">(shown to the user)</span>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={1000} className={inputCls + " mt-1 w-full"} autoFocus />
      </label>
      {extraLabel && (
        <label className="mt-3 block text-sm font-medium text-slate-700">{extraLabel}
          <textarea value={extra} onChange={(e) => setExtra(e.target.value)} rows={3} maxLength={2000} className={inputCls + " mt-1 w-full"} />
        </label>
      )}
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
    </Modal>
  );
}

export function Thumb({ url, alt }: { url: string | null; alt: string }) {
  return url
    ? <img src={url} alt={alt} loading="lazy" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} className="size-10 rounded-md bg-slate-100 object-cover ring-1 ring-slate-200" />
    : <div className="size-10 rounded-md bg-slate-100 ring-1 ring-slate-200" aria-hidden />;
}
