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
};

export const rupees = (paise: number) => "₹" + new Intl.NumberFormat("en-IN").format(Math.round(paise) / 100);
export const rupeesShort = (paise: number) => new Intl.NumberFormat("en-IN").format(Math.round(paise) / 100);
export const newOp = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now());

export interface Me { user: { id: string; display_name: string; display_name_ta: string | null; ui_mode: "Simple" | "Standard"; preferred_language: string }; business: { id: string; name: string }; roles: string[]; permissions: string[] }
export interface Visit { visit_id: string; retailer_id: string; code: string; name: string; name_ta: string | null; village: string | null; landmark: string | null; phone: string | null; status: string; billed_paise: number; collected_paise: number; cleared_paise: number; shop_balance_paise?: number; order_count: number }

export const fmtDate = (d: string) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;
export const billLabel = (no: string) => "#" + Number(no.split("/").pop());
