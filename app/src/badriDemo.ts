import type { FastifyInstance } from "fastify";
import { SETUP_DEVICE } from "./app.js";
import { signSession } from "./security.js";
import { addDays, nowIso, todayIST, uid, type Db } from "./db.js";

/**
 * A week of ordinary trading put through the app itself, so every screen and every report has something real to show:
 * shops ask for goods, the office packs and bills, the field delivers and collects, the day's cash is handed over and
 * approved, one shop sends goods back, one shop says a delivery was short, and one shop pays by UPI.
 * Every step goes through the normal API as the person who would do it, so the stock, the books and the audit trail are
 * exactly what they would be in real use. Runs once: if the app has ever made a bill of its own, nothing happens.
 */
export async function loadBadriWeek(app: FastifyInstance, db: Db, secret: string) {
  const t = db.prepare("SELECT id FROM tenant WHERE lower(replace(name,' ',''))='badritraders' AND status='Active'").get() as { id: string } | undefined; if (!t) return;
  if (db.prepare("SELECT 1 FROM sales_invoice WHERE tenant_id=? AND origin='Billing'").get(t.id)) return;
  const who = (loginId: string) => {
    const u = db.prepare("SELECT id FROM app_user WHERE tenant_id=? AND login_id=? AND status='Active'").get(t.id, loginId) as { id: string } | undefined; if (!u) return undefined;
    const dev = uid(); db.prepare("INSERT INTO device (id, tenant_id, user_id, label, platform, last_seen_at) VALUES (?,?,?,?, 'Web', ?)").run(dev, t.id, u.id, SETUP_DEVICE, nowIso());
    const token = signSession({ u: u.id, t: t.id, d: dev, exp: Date.now() + 3600e3 }, secret);
    return async (method: "POST" | "GET" | "PATCH", url: string, payload?: unknown) => {
      const r = await app.inject({ method, url, payload: payload as any, headers: { authorization: `Bearer ${token}` } });
      if (r.statusCode >= 400) throw new Error(`${loginId} ${method} ${url} -> ${r.statusCode} ${r.body.slice(0, 180)}`);
      return r.statusCode === 204 ? {} : r.json();
    };
  };
  const owner = who("owner"), office = who("office"), vijay = who("vijay"), santhosh = who("santhosh");
  if (!owner || !office || !vijay || !santhosh) return;
  const today = todayIST(), yest = addDays(today, -1);
  const stock = (await office("GET", "/api/stock")) as any[];
  const have = stock.filter((s) => s.available_pcs >= 24).slice(0, 8); if (have.length < 4) return;
  const shopsOf = (beatCode: string) => db.prepare("SELECT r.id, r.name FROM retailer r JOIN beat b ON b.id=r.beat_id WHERE r.tenant_id=? AND b.code=? AND r.status='Active' ORDER BY r.beat_seq LIMIT 6").all(t.id, beatCode) as any[];
  const rate = (p: any) => Math.max(100, Math.round(p.mrp_paise * 0.82 / 100) * 100);   // the shop's price: a little under the printed price
  let n = 0;
  const loginOf = new Map([[vijay, "vijay"], [santhosh, "santhosh"]]);
  const run = async (beat: string, field: NonNullable<typeof vijay>, day: string) => {
    for (const [i, shop] of shopsOf(beat).entries()) {
      const now = ((await office("GET", "/api/stock")) as any[]).filter((p) => p.available_pcs >= 12);
      const lines = now.slice((i * 2) % Math.max(1, now.length - 3), ((i * 2) % Math.max(1, now.length - 3)) + 2 + (i % 2)).map((p) => ({ product_id: p.id, qty_pcs: 4, rate_paise: rate(p) }));
      if (!lines.length) continue;
      const order = await field("POST", "/api/orders", { retailer_id: shop.id, lines, note: "Asked for on the round" });
      const bill = await office("POST", `/api/orders/${order.id}/pack`, {});
      const short = i === 1 ? [{ invoice_line_id: (await office("GET", `/api/invoices/${bill.invoice_id}`)).lines[0].id, short_pcs: 2, damaged_pcs: 0 }] : [];
      await field("POST", `/api/invoices/${bill.invoice_id}/delivery`, { lines: short, receiver_name: "Shop" });
      const owes = (await field("GET", `/api/retailers/${shop.id}/dues`)).balance_paise as number;
      if (owes > 0 && i !== 4) {   // one shop pays nothing today, so the dues report has something in it
        const part = i === 2 ? Math.round(owes / 2 / 100) * 100 : owes;
        await field("POST", "/api/receipts", { client_op_id: `week-${beat}-${i}`, retailer_id: shop.id, amount_paise: part, mode: i === 3 ? "Upi" : "Cash", business_date: day, upi: i === 3 ? { utr: `UTR${Date.now()}${i}` } : undefined });
      }
      n++;
    }
    // the bag is counted note by note, and it adds up to exactly what was collected in cash
    const cash = (db.prepare("SELECT COALESCE(SUM(r.amount_paise),0) n FROM receipt r JOIN app_user u ON u.id=r.collected_by WHERE r.tenant_id=? AND u.login_id=? AND r.business_date=? AND r.mode='Cash' AND r.status='Captured'").get(t.id, loginOf.get(field)!, day) as any).n as number;
    if (cash > 0) {
      let left = cash; const counts: { denomination: number; note_count: number }[] = [];
      for (const d of [500, 200, 100, 50, 20, 10]) { const k = Math.floor(left / (d * 100)); if (k) { counts.push({ denomination: d, note_count: k }); left -= k * d * 100; } }
      const hv = await field("POST", "/api/handovers", { business_date: day, counts, coins_paise: left });
      await owner("POST", `/api/handovers/${hv.id}/decide`, { decision: "Approve" }).catch(() => undefined);
    }
  };
  try {
    await run("BOM", vijay, today);
    await run("GKR", santhosh, today);
    // one shop sends goods back; the owner approves, so it returns to stock and the shop owes less
    const inv = db.prepare("SELECT id, retailer_id FROM sales_invoice WHERE tenant_id=? AND origin='Billing' AND status='Delivered' ORDER BY created_at LIMIT 1").get(t.id) as any;
    if (inv) {
      const full = await office("GET", `/api/invoices/${inv.id}`);
      const back = await vijay("POST", "/api/returns", { invoice_id: inv.id, reason: "Not selling in this shop", lines: [{ invoice_line_id: full.lines[0].id, qty_pcs: 2, disposition: "Resaleable" }] }).catch(() => null);
      if (back) await owner("POST", `/api/credit-notes/${back.credit_note_id}/decide`, { decision: "Approve" });
    }
    // one shop signs in and says a delivery did not match, so the owner has a complaint to look at
    const shop = db.prepare("SELECT i.retailer_id id FROM sales_invoice i WHERE i.tenant_id=? AND i.origin='Billing' AND i.status IN ('Delivered','PartDelivered') ORDER BY i.created_at DESC LIMIT 1").get(t.id) as any;
    if (shop) {
      await owner("PATCH", `/api/retailers/${shop.id}`, { phone: "9876500011" }).catch(() => undefined);
      const acc = await office("POST", `/api/retailers/${shop.id}/shop-access`, {}).catch(() => null);
      if (acc?.pin) {
        const lg = await app.inject({ method: "POST", url: "/api/public/shop/login", payload: { company: "Badri Traders", phone: "9876500011", pin: acc.pin } });
        const ts = lg.cookies?.find((c: any) => c.name === "ts")?.value;
        if (ts) {
          const st = (await app.inject({ method: "GET", url: "/api/public/shop/statement", cookies: { ts } })).json() as any;
          const b = st.bills?.[0];
          if (b) await app.inject({ method: "POST", url: `/api/public/shop/bills/${b.id}/confirm`, cookies: { ts }, payload: { agreed: false, note: "Two pieces were missing" } });
          await app.inject({ method: "POST", url: "/api/public/shop/orders", cookies: { ts }, payload: { lines: [{ product_id: have[0]!.id, qty_pcs: 6 }], note: "Please send tomorrow" } });
        }
      }
    }
    console.log(`A week of trading loaded: ${n} shops served`);
  } catch (e) { console.error("Week load stopped:", (e as Error).message); }
  finally { db.prepare("UPDATE device SET status='Revoked' WHERE tenant_id=? AND label=?").run(t.id, SETUP_DEVICE); }
}
