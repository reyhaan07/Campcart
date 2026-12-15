/** Amounts are integer paise. Intl currency support varies on Android's Hermes, so format by hand. */
export function money(paise: number | null | undefined): string {
  if (paise == null) return "—";
  const rupees = Math.floor(Math.abs(paise) / 100);
  const p = Math.abs(paise) % 100;
  const s = String(rupees);
  // Indian grouping: 12,34,567
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${paise < 0 ? "-" : ""}₹${rest ? rest + "," : ""}${last3}${p ? "." + String(p).padStart(2, "0") : ""}`;
}

/** "149.50" → 14950. Returns null for anything that isn't a valid amount. */
export function toPaise(input: string): number | null {
  const t = input.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [r, f = ""] = t.split(".");
  return Number(r) * 100 + Number((f + "00").slice(0, 2));
}

export const fromPaise = (p: number | null | undefined) => (p == null ? "" : (p / 100).toFixed(p % 100 ? 2 : 0));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function when(iso: string | null | undefined, time = true): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  if (!time) return base;
  const h = d.getHours(), m = String(d.getMinutes()).padStart(2, "0");
  return `${base}, ${h % 12 || 12}:${m} ${h < 12 ? "am" : "pm"}`;
}

export const label = (s: string | null | undefined) => (s ? s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : "—");

export const ORDER_STEPS = ["pending", "confirmed", "ready_for_collection", "completed"] as const;
export const ORDER_LABEL: Record<string, string> = {
  pending: "Waiting for seller", confirmed: "Confirmed", ready_for_collection: "Ready for collection",
  completed: "Completed", cancelled: "Cancelled",
};

export const newIdempotencyKey = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
