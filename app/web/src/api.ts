export class ApiErr extends Error { constructor(public status: number, public code: string, message: string) { super(message); } }

async function call<T>(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, { method, credentials: "same-origin", headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data: any = null; try { data = text ? JSON.parse(text) : null; } catch { /* not json */ }
  if (!res.ok) throw new ApiErr(res.status, data?.error ?? "error", data?.message ?? `Error ${res.status}`);
  return data as T;
}
export const api = {
  get: <T,>(u: string) => call<T>("GET", u),
  post: <T,>(u: string, b?: unknown, h?: Record<string, string>) => call<T>("POST", u, b ?? {}, h),
  patch: <T,>(u: string, b?: unknown) => call<T>("PATCH", u, b ?? {}),
  put: <T,>(u: string, b?: unknown) => call<T>("PUT", u, b ?? {}),
};

// Money is always whole paise inside the app. On screen it is rupees and paise: ₹1,23,456.50 (Indian digit grouping, always 2 decimals).
const inr = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const rupeesShort = (paise: number) => inr.format(Math.round(paise) / 100);
export const rupees = (paise: number) => (paise < 0 ? "-₹" + rupeesShort(-paise) : "₹" + rupeesShort(paise));
/** "1234.5" -> 123450 paise. Pure string maths, no floating point. Returns 0 for empty or invalid text. */
export const toPaise = (text: string) => {
  const m = /^(\d*)(?:\.(\d{0,2}))?$/.exec(text.trim()); if (!m) return 0;
  return Number(m[1] || "0") * 100 + Number((m[2] ?? "").padEnd(2, "0") || "0");
};
/** Amount typed so far (e.g. "1234.5") shown with Indian grouping but without forcing decimals while typing: 1,234.5 */
export const typed = (text: string) => { if (!text) return "₹"; const [i, d] = text.split("."); return "₹" + new Intl.NumberFormat("en-IN").format(Number(i || "0")) + (d !== undefined ? "." + d : ""); };
export const newOp = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now());

export interface Me { user: { id: string; display_name: string; display_name_ta: string | null; ui_mode: "Simple" | "Standard"; preferred_language: string; must_change_password?: number; tour_seen?: number }; business: { id: string; name: string }; roles: string[]; permissions: string[]; subscription?: { status: string; trial_ends_at: string | null } | null }
export interface Visit { visit_id: string; retailer_id: string; code: string; name: string; name_ta: string | null; village: string | null; landmark: string | null; phone: string | null; status: string; billed_paise: number; collected_paise: number; cleared_paise: number; shop_balance_paise?: number; order_count: number }

export const fmtDate = (d: string) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;
export const todayISO = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export const daysUntil = (iso: string) => Math.round((Date.parse(iso + "T00:00:00Z") - Date.parse(todayISO() + "T00:00:00Z")) / 86400000);
export const billLabel = (no: string) => "#" + Number(no.split("/").pop());
