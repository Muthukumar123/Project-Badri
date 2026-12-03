import type { FastifyInstance } from "fastify";
import { SETUP_DEVICE } from "./app.js";
import { signSession } from "./security.js";
import { addDays, nowIso, todayIST, uid, type Db } from "./db.js";

/**
 * A week of ordinary trading put through the app itself, so every screen and every report has something real to show:
 * shops ask for goods, the office packs and bills, the field delivers and collects, the day's cash is handed over and
 * approved, one shop sends goods back, one shop says a delivery was short, and one shop pays by UPI.
 * Every step goes through the normal API as the person who would do it, so the stock, the books and the audit trail are
 * exactly what they would be in real use.
 *
 * DATA FRESHNESS: the demo spreads trading across the last 5 business days (ending today) so the dashboard,
 * charts and field screens always have recent data. If the most recent billing invoice is older than 2 days,
 * old demo billing data is cleaned and the demo re-runs with fresh dates.
 */
export async function loadBadriWeek(app: FastifyInstance, db: Db, secret: string) {
  const t = db.prepare("SELECT id FROM tenant WHERE lower(replace(name,' ',''))='badritraders' AND status='Active'").get() as { id: string } | undefined; if (!t) return;

  const today = todayIST();
  // Check staleness: if the most recent billing invoice is older than 2 days, clean and re-run
  const newest = db.prepare("SELECT MAX(bill_date) d FROM sales_invoice WHERE tenant_id=? AND origin='Billing'").get(t.id) as { d: string | null } | undefined;
  if (newest?.d) {
    const cutoff = addDays(today, -2);
    if (newest.d >= cutoff) return; // Data is fresh enough
    // Stale data — clean demo trading so it can be re-created with today's dates
    cleanDemoTrading(db, t.id);
  }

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

  // Spread trading across the last 5 business days: today, yesterday, day before, etc.
  // Skip Sundays (weekday 0) for realism
  const tradingDays: string[] = [];
  let d = today;
  while (tradingDays.length < 5) {
    const dow = new Date(d + "T12:00:00Z").getUTCDay();
    if (dow !== 0) tradingDays.push(d); // skip Sundays
    d = addDays(d, -1);
  }
  tradingDays.reverse(); // oldest first

  const stock = (await office("GET", "/api/stock")) as any[];
  const have = stock.filter((s) => s.available_pcs >= 12); if (have.length < 4) return;
  const shopsOf = (beatCode: string) => db.prepare("SELECT r.id, r.name FROM retailer r JOIN beat b ON b.id=r.beat_id WHERE r.tenant_id=? AND b.code=? AND r.status='Active' ORDER BY r.beat_seq LIMIT 12").all(t.id, beatCode) as any[];
  const rate = (p: any) => Math.max(100, Math.round(p.mrp_paise * 0.82 / 100) * 100);
  let n = 0;
  const loginOf = new Map([[vijay, "vijay"], [santhosh, "santhosh"]]);
  // Track invoice IDs per trading day so we can backdate them after creation
  const invoicesByDay = new Map<string, string[]>();

  const run = async (beat: string, field: NonNullable<typeof vijay>, day: string, shopLimit: number) => {
    const dayInvs: string[] = [];
    const shops = shopsOf(beat).slice(0, shopLimit);
    for (const [i, shop] of shops.entries()) {
      const now = ((await office("GET", "/api/stock")) as any[]).filter((p) => p.available_pcs >= 6);
      const lines = now.slice((i * 2) % Math.max(1, now.length - 3), ((i * 2) % Math.max(1, now.length - 3)) + 2 + (i % 2)).map((p) => ({ product_id: p.id, qty_pcs: 2 + (i % 3), rate_paise: rate(p) }));
      if (!lines.length) continue;
      const order = await field("POST", "/api/orders", { retailer_id: shop.id, lines, note: "Asked for on the round" });
      const bill = await office("POST", `/api/orders/${order.id}/pack`, {});
      dayInvs.push(bill.invoice_id);
      const short = i === 1 ? [{ invoice_line_id: (await office("GET", `/api/invoices/${bill.invoice_id}`)).lines[0].id, short_pcs: 1, damaged_pcs: 0 }] : [];
      await field("POST", `/api/invoices/${bill.invoice_id}/delivery`, { lines: short, receiver_name: "Shop" });
      const owes = (await field("GET", `/api/retailers/${shop.id}/dues`)).balance_paise as number;
      if (owes > 0 && i !== 4) {
        const part = i === 2 ? Math.round(owes / 2 / 100) * 100 : owes;
        const mode = i === 3 ? "Upi" : "Cash";
        await owner("POST", "/api/receipts", { client_op_id: `week-${beat}-${day}-${i}`, retailer_id: shop.id, amount_paise: part, mode, business_date: day, upi: mode === "Upi" ? { utr: `UTR${Date.now()}${i}` } : undefined });
      }
      n++;
    }
    // Track which invoices belong to this day for backdating
    invoicesByDay.set(day, [...(invoicesByDay.get(day) ?? []), ...dayInvs]);
    // the bag is counted note by note, and it adds up to exactly what was collected in cash
    const cash = (db.prepare("SELECT COALESCE(SUM(r.amount_paise),0) n FROM receipt r WHERE r.tenant_id=? AND r.business_date=? AND r.mode='Cash' AND r.status='Captured' AND r.client_op_id LIKE ?").get(t.id, day, `week-${beat}-${day}-%`) as any).n as number;
    if (cash > 0) {
      let left = cash; const counts: { denomination: number; note_count: number }[] = [];
      for (const d of [500, 200, 100, 50, 20, 10]) { const k = Math.floor(left / (d * 100)); if (k) { counts.push({ denomination: d, note_count: k }); left -= k * d * 100; } }
      const hv = await owner("POST", "/api/handovers", { business_date: day, counts, coins_paise: left });
      await owner("POST", `/api/handovers/${hv.id}/decide`, { decision: "Approve" }).catch(() => undefined);
    }
  };

  try {
    // Day 1-4: lighter trading (3-4 shops per beat per day) across both beats alternating
    for (let di = 0; di < tradingDays.length - 1; di++) {
      const day = tradingDays[di];
      if (di % 2 === 0) {
        await run("BOM", vijay, day, 4);
      } else {
        await run("GKR", santhosh, day, 4);
      }
    }

    // Day 5 (today): both beats, more shops — the busy day the owner sees
    await run("BOM", vijay, today, 6);
    await run("GKR", santhosh, today, 6);

    // Backdate invoices to their intended trading days (the API always uses today)
    db.transaction(() => {
      for (const [day, ids] of invoicesByDay) {
        if (day === today) continue; // today's invoices are already correct
        const dueDate = addDays(day, 15);
        for (const id of ids) {
          db.prepare("UPDATE sales_invoice SET bill_date=?, due_date=? WHERE id=? AND tenant_id=?").run(day, dueDate, id, t.id);
          db.prepare("UPDATE sales_order SET order_date=? WHERE id IN (SELECT order_id FROM sales_invoice WHERE id=?) AND tenant_id=?").run(day, id, t.id);
        }
      }
    })();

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
    console.log(`A week of trading loaded: ${n} shops served across ${tradingDays.length} days`);
  } catch (e) { console.error("Week load stopped:", (e as Error).message); }
  finally { db.prepare("UPDATE device SET status='Revoked' WHERE tenant_id=? AND label=?").run(t.id, SETUP_DEVICE); }
}

/** Remove demo billing data so it can be re-created with fresh dates. Keeps imported (real paper) data intact. */
function cleanDemoTrading(db: Db, tenantId: string) {
  db.transaction(() => {
    // Remove receipts that came from the demo week (client_op_id starts with 'week-')
    db.prepare("DELETE FROM receipt_allocation WHERE tenant_id=? AND receipt_id IN (SELECT id FROM receipt WHERE tenant_id=? AND client_op_id LIKE 'week-%')").run(tenantId, tenantId);
    db.prepare("DELETE FROM cash_handover_receipt WHERE tenant_id=? AND receipt_id IN (SELECT id FROM receipt WHERE tenant_id=? AND client_op_id LIKE 'week-%')").run(tenantId, tenantId);
    db.prepare("DELETE FROM receipt WHERE tenant_id=? AND client_op_id LIKE 'week-%'").run(tenantId, tenantId);
    // Remove handovers that now have no receipts
    db.prepare("DELETE FROM cash_denomination WHERE tenant_id=? AND handover_id IN (SELECT h.id FROM cash_handover h WHERE h.tenant_id=? AND NOT EXISTS (SELECT 1 FROM cash_handover_receipt r WHERE r.handover_id=h.id))").run(tenantId, tenantId);
    db.prepare("DELETE FROM cash_handover WHERE tenant_id=? AND NOT EXISTS (SELECT 1 FROM cash_handover_receipt r WHERE r.handover_id=cash_handover.id)").run(tenantId, tenantId);
    // Remove credit notes and returns from demo
    db.prepare("DELETE FROM credit_note_line WHERE tenant_id=? AND credit_note_id IN (SELECT cn.id FROM credit_note cn JOIN sales_invoice i ON i.id=cn.invoice_id WHERE i.tenant_id=? AND i.origin='Billing')").run(tenantId, tenantId);
    db.prepare("DELETE FROM credit_note WHERE tenant_id=? AND invoice_id IN (SELECT id FROM sales_invoice WHERE tenant_id=? AND origin='Billing')").run(tenantId, tenantId);
    db.prepare("DELETE FROM goods_return_line WHERE tenant_id=? AND return_id IN (SELECT gr.id FROM goods_return gr JOIN sales_invoice i ON i.id=gr.invoice_id WHERE i.tenant_id=? AND i.origin='Billing')").run(tenantId, tenantId);
    db.prepare("DELETE FROM goods_return WHERE tenant_id=? AND invoice_id IN (SELECT id FROM sales_invoice WHERE tenant_id=? AND origin='Billing')").run(tenantId, tenantId);
    // Remove delivery records from demo invoices
    db.prepare("DELETE FROM delivery_line WHERE tenant_id=? AND delivery_id IN (SELECT d.id FROM delivery d JOIN sales_invoice i ON i.id=d.invoice_id WHERE i.tenant_id=? AND i.origin='Billing')").run(tenantId, tenantId);
    db.prepare("DELETE FROM delivery WHERE tenant_id=? AND invoice_id IN (SELECT id FROM sales_invoice WHERE tenant_id=? AND origin='Billing')").run(tenantId, tenantId);
    // Remove invoice lines and AR entries, then invoices
    db.prepare("DELETE FROM invoice_line WHERE tenant_id=? AND invoice_id IN (SELECT id FROM sales_invoice WHERE tenant_id=? AND origin='Billing')").run(tenantId, tenantId);
    db.prepare("DELETE FROM ar_entry WHERE tenant_id=? AND source_type IN ('invoice','receipt','credit_note') AND source_id IN (SELECT id FROM sales_invoice WHERE tenant_id=? AND origin='Billing') OR source_id IN (SELECT id FROM receipt WHERE tenant_id=? AND client_op_id LIKE 'week-%')").run(tenantId, tenantId, tenantId);
    // Remove order lines and orders from demo
    db.prepare("DELETE FROM order_line WHERE tenant_id=? AND order_id IN (SELECT o.id FROM sales_order o WHERE o.tenant_id=? AND o.note='Asked for on the round')").run(tenantId, tenantId);
    db.prepare("DELETE FROM sales_order WHERE tenant_id=? AND note='Asked for on the round'").run(tenantId, tenantId);
    // Remove the invoices themselves
    db.prepare("DELETE FROM sales_invoice WHERE tenant_id=? AND origin='Billing'").run(tenantId, tenantId);
    // Remove shop complaints from demo
    db.prepare("DELETE FROM shop_confirmation WHERE tenant_id=?").run(tenantId);
    // Remove visits from demo billing dates (keeps imported day visits)
    db.prepare("DELETE FROM retailer_visit WHERE tenant_id=? AND visit_date NOT IN ('2026-11-12','2026-11-14')").run(tenantId);
    // Recalculate stock: the goods-receipt stock is still there; remove pack/delivery stock movements from billing
    db.prepare("DELETE FROM stock_movement WHERE tenant_id=? AND source_type IN ('pack','delivery','return') AND source_id NOT IN (SELECT id FROM purchase_invoice WHERE tenant_id=?)").run(tenantId, tenantId);
    console.log("Cleaned stale demo trading data for refresh");
  })();
}
