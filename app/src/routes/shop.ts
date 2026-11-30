import type { FastifyInstance } from "fastify";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { ApiError, audit, bad, conflict, ctxOf, need, nextNumber, notFound, type Ctx } from "../core.js";
import { addDays, fiscalYear, nowIso, todayIST, uid, type Db } from "../db.js";
import { ensureVisit } from "../ledger.js";
import { hashPassword, normName, randomPassword, readSession, signSession, verifyPassword } from "../security.js";
import { renderInvoice } from "../invoicePrint.js";
import { inr, notify, shopName } from "../notify.js";
import type { AppOpts } from "../app.js";

const LOCK_AFTER = 5, LOCK_MINUTES = 15;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const tenDigits = (p: string | null | undefined) => { const d = (p ?? "").replace(/\D/g, ""); return d.length >= 10 ? d.slice(-10) : null; };

/**
 * The shop's own sign-in. Not staff: it sees only its own bills, balance and payments, asks for goods, and says yes or no to
 * "did the goods reach you" and "did you pay". It signs in with its mobile number and a six-digit PIN that the office gives it.
 * Its session is a separate cookie (`ts`), so it can never be mistaken for a staff session.
 */
export function shopRoutes(app: FastifyInstance, o: AppOpts) {
  const db: Db = o.db;
  const tight = { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } };

  function owner(tenantId: string): string {
    const r = db.prepare("SELECT u.id FROM app_user u JOIN user_role r ON r.tenant_id=u.tenant_id AND r.user_id=u.id WHERE u.tenant_id=? AND r.role='Owner' AND u.status='Active' ORDER BY u.created_at LIMIT 1").get(tenantId) as { id: string } | undefined;
    if (!r) throw new ApiError(409, "no_owner", "This business has no active owner");
    return r.id;
  }
  /** A stand-in context for writing rows on the shop's behalf. The owner's ID is only the `created_by` the schema asks for; the audit trail says "Shop". */
  const asShop = (tenantId: string, ip: string): Ctx => ({ db, tenantId, userId: owner(tenantId), deviceId: "", roles: ["Shop"], perms: new Set(), ip, reqId: uid() });

  function shopOf(req: { headers: { authorization?: string }; cookies?: Record<string, string | undefined> }) {
    const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : undefined;
    const s = readSession(bearer ?? req.cookies?.ts, o.secret) as any;
    if (!s || typeof s.u !== "string" || !s.u.startsWith("shop:")) throw new ApiError(401, "unauthenticated", "Please sign in");
    const rid = s.u.slice(5) as string;
    const r = db.prepare(`SELECT r.id, r.name, r.name_ta, r.status, r.phone, a.status access FROM retailer r JOIN retailer_access a ON a.tenant_id=r.tenant_id AND a.retailer_id=r.id
                          JOIN tenant t ON t.id=r.tenant_id WHERE r.id=? AND r.tenant_id=? AND t.status='Active'`).get(rid, s.t) as any;
    if (!r || r.access !== "Active" || r.status === "Closed") throw new ApiError(401, "unauthenticated", "Please sign in");
    return { tenantId: s.t as string, retailerId: rid, shop: r };
  }

  app.get("/api/public/shop/bills/:id/print", async (req, reply) => {
    const s = shopOf(req as any); const { id } = req.params as { id: string };
    const html = renderInvoice(db, s.tenantId, id, s.retailerId); if (!html) throw notFound("Bill not found");
    reply.type("text/html; charset=utf-8").header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"); return html;
  });

  // ---- the shop's bell ---------------------------------------------------------------------------
  app.get("/api/public/shop/inbox", async (req) => {
    const s = shopOf(req as any);
    const items = db.prepare("SELECT id, template_code code, title_ta, title_en, body_ta, body_en, read_at, created_at FROM inbox_item WHERE tenant_id=? AND to_retailer_id=? ORDER BY created_at DESC, id DESC LIMIT 40").all(s.tenantId, s.retailerId);
    const unread = (db.prepare("SELECT COUNT(*) n FROM inbox_item WHERE tenant_id=? AND to_retailer_id=? AND read_at IS NULL").get(s.tenantId, s.retailerId) as any).n as number;
    return { unread, items };
  });
  app.post("/api/public/shop/inbox/read", async (req) => {
    const s = shopOf(req as any);
    return { marked: db.prepare("UPDATE inbox_item SET read_at=datetime('now') WHERE tenant_id=? AND to_retailer_id=? AND read_at IS NULL").run(s.tenantId, s.retailerId).changes };
  });

  // ---- the office gives a shop its PIN --------------------------------------------------------
  app.post("/api/retailers/:id/shop-access", async (req) => {
    const c = ctxOf(req); need(c, "retailer.write");
    const { id } = req.params as { id: string };
    const r = db.prepare("SELECT id, phone, whatsapp_phone, name FROM retailer WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!r) throw notFound("Shop not found");
    const phone = tenDigits(r.phone) ?? tenDigits(r.whatsapp_phone);
    if (!phone) throw bad("no_phone", "Save the shop's mobile number first. The shop signs in with it");
    const pin = randomPassword(true);
    const old = db.prepare("SELECT id FROM retailer_access WHERE tenant_id=? AND retailer_id=?").get(c.tenantId, id) as any;
    try {
      if (old) db.prepare("UPDATE retailer_access SET phone=?, token_hash=?, status='Active', failed_count=0, locked_until=NULL WHERE id=?").run(phone, hashPassword(pin), old.id);
      else db.prepare("INSERT INTO retailer_access (id, tenant_id, retailer_id, phone, token_hash) VALUES (?,?,?,?,?)").run(uid(), c.tenantId, id, phone, hashPassword(pin));
    } catch (e: any) { if (String(e.code).startsWith("SQLITE_CONSTRAINT")) throw conflict("phone_used", "Another shop already signs in with this mobile number"); throw e; }
    audit(c, old ? "shop_access.reset" : "shop_access.created", "retailer", id, null, { phone });
    return { phone, pin };   // shown once
  });

  app.get("/api/retailers/:id/shop-access", async (req) => {
    const c = ctxOf(req); need(c, "retailer.write");
    const { id } = req.params as { id: string };
    const a = db.prepare("SELECT phone, status, last_used_at FROM retailer_access WHERE tenant_id=? AND retailer_id=?").get(c.tenantId, id) as any;
    return a ? { enabled: a.status === "Active", phone: a.phone, last_used_at: a.last_used_at } : { enabled: false };
  });

  app.post("/api/retailers/:id/shop-access/revoke", async (req) => {
    const c = ctxOf(req); need(c, "retailer.write");
    const { id } = req.params as { id: string };
    db.prepare("UPDATE retailer_access SET status='Revoked' WHERE tenant_id=? AND retailer_id=?").run(c.tenantId, id);
    audit(c, "shop_access.revoked", "retailer", id, null, null);
    return { ok: true };
  });

  // What shops have said yes or no to, newest first. The owner and accounts watch the "no"s.
  app.get("/api/shop-confirmations", async (req) => {
    const c = ctxOf(req); need(c, "dues.read_all_amounts");
    const q = z.object({ only_no: z.coerce.boolean().default(false) }).parse(req.query);
    return db.prepare(`SELECT s.id, s.kind, s.agreed, s.note, s.created_at, r.name shop, i.bill_no, rc.receipt_no, COALESCE(rc.amount_paise, i.total_paise) amount_paise
                       FROM shop_confirmation s JOIN retailer r ON r.id=s.retailer_id LEFT JOIN sales_invoice i ON i.id=s.invoice_id LEFT JOIN receipt rc ON rc.id=s.receipt_id
                       WHERE s.tenant_id=? ${q.only_no ? "AND s.agreed=0" : ""} ORDER BY s.created_at DESC LIMIT 200`).all(c.tenantId);
  });

  // ---- the shop signs in -----------------------------------------------------------------------
  app.post("/api/public/shop/login", tight, async (req, reply) => {
    const b = z.object({ company: z.string().min(1).max(120), phone: z.string().regex(/^\d{10}$/), pin: z.string().min(4).max(64) }).parse(req.body);
    const generic = new ApiError(401, "bad_login", "Business name, mobile number or PIN is wrong");
    const a = db.prepare(`SELECT a.id, a.tenant_id, a.retailer_id, a.token_hash, a.status, a.failed_count f, a.locked_until l, r.status rs FROM retailer_access a JOIN tenant t ON t.id=a.tenant_id
                          JOIN retailer r ON r.id=a.retailer_id WHERE lower(trim(t.name))=? AND t.status='Active' AND a.phone=?`).get(normName(b.company), b.phone) as any;
    if (!a || a.status !== "Active" || a.rs === "Closed") { verifyPassword(b.pin, null); throw generic; }
    if (a.l && a.l > nowIso()) throw new ApiError(423, "locked", `Too many wrong tries. Try again after ${LOCK_MINUTES} minutes or ask the shop owner's supplier to give a new PIN.`);
    if (!verifyPassword(b.pin, a.token_hash)) {
      const f = a.f + 1;
      db.prepare("UPDATE retailer_access SET failed_count=?, locked_until=? WHERE id=?").run(f >= LOCK_AFTER ? 0 : f, f >= LOCK_AFTER ? new Date(Date.now() + LOCK_MINUTES * 60e3).toISOString() : null, a.id);
      throw generic;
    }
    db.prepare("UPDATE retailer_access SET failed_count=0, locked_until=NULL, last_used_at=? WHERE id=?").run(nowIso(), a.id);
    const token = signSession({ u: `shop:${a.retailer_id}`, t: a.tenant_id, d: "shop", exp: Date.now() + 7 * 86400e3 } as any, o.secret);
    reply.setCookie("ts", token, { httpOnly: true, sameSite: "lax", secure: !!o.production, path: "/", maxAge: 7 * 86400 });
    return { token, ...me(a.tenant_id, a.retailer_id) };
  });

  app.post("/api/public/shop/logout", async (_req, reply) => { reply.clearCookie("ts", { path: "/" }); return { ok: true }; });

  function me(tenantId: string, retailerId: string) {
    const r = db.prepare("SELECT name, name_ta FROM retailer WHERE id=?").get(retailerId) as any;
    const bal = db.prepare("SELECT balance_paise b FROM v_retailer_balance WHERE tenant_id=? AND retailer_id=?").get(tenantId, retailerId) as any;
    const biz = (db.prepare("SELECT name FROM tenant WHERE id=?").get(tenantId) as any).name;
    return { business: biz, shop: r.name, shop_ta: r.name_ta, balance_paise: bal?.b ?? 0 };
  }
  app.get("/api/public/shop/me", tight, async (req) => { const s = shopOf(req); return me(s.tenantId, s.retailerId); });

  // ---- what the shop owes, and what it has paid ------------------------------------------------
  app.get("/api/public/shop/statement", tight, async (req) => {
    const s = shopOf(req); const today = todayIST();
    const open = db.prepare(`SELECT invoice_id, bill_no, bill_date, due_date, total_paise, balance_paise, CAST(julianday(?) - julianday(due_date) AS INTEGER) AS days_overdue
                             FROM v_invoice_balance WHERE tenant_id=? AND retailer_id=? AND balance_paise>0 ORDER BY due_date, bill_date`).all(today, s.tenantId, s.retailerId);
    const bills = db.prepare(`SELECT i.id, i.bill_no, i.bill_date, i.status, i.total_paise, (SELECT agreed FROM shop_confirmation c WHERE c.tenant_id=i.tenant_id AND c.kind='Delivery' AND c.invoice_id=i.id) confirmed
                              FROM sales_invoice i WHERE i.tenant_id=? AND i.retailer_id=? AND i.status<>'Cancelled' AND i.bill_date>=? ORDER BY i.bill_date DESC, i.created_at DESC LIMIT 40`).all(s.tenantId, s.retailerId, addDays(today, -90));
    const receipts = db.prepare(`SELECT r.id, r.receipt_no, r.business_date, r.amount_paise, r.mode, r.status, (SELECT agreed FROM shop_confirmation c WHERE c.tenant_id=r.tenant_id AND c.receipt_id=r.id) confirmed
                                 FROM receipt r WHERE r.tenant_id=? AND r.retailer_id=? AND r.status NOT IN ('Cancelled','Reversed','Failed') AND r.business_date>=? ORDER BY r.captured_at DESC LIMIT 40`).all(s.tenantId, s.retailerId, addDays(today, -90));
    const credits = db.prepare("SELECT credit_note_no, amount_paise, reason, status, created_at FROM credit_note WHERE tenant_id=? AND retailer_id=? AND status IN ('Approved','Applied') ORDER BY created_at DESC LIMIT 20").all(s.tenantId, s.retailerId);
    const orders = db.prepare("SELECT order_no, order_date, status, delivery_date FROM sales_order WHERE tenant_id=? AND retailer_id=? AND status<>'Cancelled' ORDER BY created_at DESC LIMIT 15").all(s.tenantId, s.retailerId);
    return { ...me(s.tenantId, s.retailerId), open, bills, receipts, credits, orders };
  });

  // ---- yes or no: did the goods reach you; did you pay ---------------------------------------------
  const sayIn = z.object({ agreed: z.boolean(), note: z.string().trim().max(300).optional() });
  const record = (s: { tenantId: string; retailerId: string }, kind: "Delivery" | "Payment", ref: { invoice?: string; receipt?: string }, b: z.infer<typeof sayIn>, ip: string, what: string, refNo: string) => {
    if (!b.agreed && !b.note) throw bad("note_needed", "Please say what went wrong");
    const c = asShop(s.tenantId, ip);
    try {
      db.prepare("INSERT INTO shop_confirmation (id, tenant_id, retailer_id, kind, invoice_id, receipt_id, agreed, note) VALUES (?,?,?,?,?,?,?,?)").run(uid(), s.tenantId, s.retailerId, kind, ref.invoice ?? null, ref.receipt ?? null, b.agreed ? 1 : 0, b.note ?? null);
    } catch (e: any) { if (String(e.code).startsWith("SQLITE_CONSTRAINT")) throw conflict("already_said", "You have already answered this"); throw e; }
    audit(c, `shop.${kind.toLowerCase()}_${b.agreed ? "confirmed" : "disputed"}`, ref.invoice ? "sales_invoice" : "receipt", ref.invoice ?? ref.receipt ?? null, null, { by: "Shop", note: b.note ?? null });
    if (!b.agreed) notify(db, s.tenantId, "shop_problem", `${kind}:${ref.invoice ?? ref.receipt}`, { shop: shopName(db, s.tenantId, s.retailerId), what: `${what} ${refNo}`, note: b.note ?? "" }, { owners: true });
    return { ok: true };
  };

  app.post("/api/public/shop/bills/:id/confirm", tight, async (req) => {
    const s = shopOf(req); const { id } = req.params as { id: string };
    const i = db.prepare("SELECT id, bill_no, status FROM sales_invoice WHERE id=? AND tenant_id=? AND retailer_id=?").get(id, s.tenantId, s.retailerId) as any;
    if (!i) throw notFound("Bill not found");
    if (!["Delivered", "PartDelivered"].includes(i.status)) throw conflict("not_delivered", "This bill has not been delivered yet");
    return record(s, "Delivery", { invoice: i.id }, sayIn.parse(req.body), req.ip, "Delivery of bill", i.bill_no);
  });

  app.post("/api/public/shop/receipts/:id/confirm", tight, async (req) => {
    const s = shopOf(req); const { id } = req.params as { id: string };
    const r = db.prepare("SELECT id, receipt_no, amount_paise FROM receipt WHERE id=? AND tenant_id=? AND retailer_id=? AND status NOT IN ('Cancelled','Reversed','Failed')").get(id, s.tenantId, s.retailerId) as any;
    if (!r) throw notFound("Payment not found");
    return record(s, "Payment", { receipt: r.id }, sayIn.parse(req.body), req.ip, `Payment of ${inr(r.amount_paise)}, receipt`, r.receipt_no ?? "");
  });

  // ---- pay by UPI: makes the same pay link staff can make, and hands it to the shop -------------------
  app.post("/api/public/shop/pay", tight, async (req) => {
    const s = shopOf(req);
    const b = z.object({ amount_paise: z.number().int().min(100).max(10_00_00_000), invoice_id: z.string().optional() }).parse(req.body);
    const acc = db.prepare("SELECT id FROM bank_account WHERE tenant_id=? AND is_active=1 AND upi_id IS NOT NULL AND purpose IN ('Collections','Both') ORDER BY created_at LIMIT 1").get(s.tenantId) as any;
    if (!acc) throw bad("no_upi_id", "UPI payment is not switched on yet. Pay the salesman or the shop");
    const bal = (db.prepare("SELECT balance_paise b FROM v_retailer_balance WHERE tenant_id=? AND retailer_id=?").get(s.tenantId, s.retailerId) as any)?.b ?? 0;
    if (b.amount_paise > bal) throw bad("too_much", "That is more than you owe");
    if (b.invoice_id && !db.prepare("SELECT 1 FROM sales_invoice WHERE id=? AND tenant_id=? AND retailer_id=? AND status<>'Cancelled'").get(b.invoice_id, s.tenantId, s.retailerId)) throw bad("bad_invoice", "That bill is not yours");
    const token = randomBytes(24).toString("base64url"), id = uid();
    db.prepare("INSERT INTO payment_request (id, tenant_id, retailer_id, invoice_id, bank_account_id, amount_paise, token_hash, expires_at, created_by, note) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run(id, s.tenantId, s.retailerId, b.invoice_id ?? null, acc.id, b.amount_paise, sha(token), new Date(Date.now() + 48 * 3600e3).toISOString(), owner(s.tenantId), "Started by the shop from its own sign-in");
    return { url: `/pay/${token}` };
  });

  // ---- ask for goods ----------------------------------------------------------------------------------
  app.get("/api/public/shop/products", tight, async (req) => {
    const s = shopOf(req);
    const rows = db.prepare("SELECT id, name, name_ta, brand, mrp_paise FROM product WHERE tenant_id=? AND is_active=1 ORDER BY brand, name").all(s.tenantId) as any[];
    const last = db.prepare(`SELECT l.product_id, l.rate_paise FROM sales_invoice_line l JOIN sales_invoice i ON i.id=l.invoice_id WHERE l.tenant_id=? AND i.retailer_id=? AND i.status<>'Cancelled' ORDER BY i.bill_date, i.created_at`).all(s.tenantId, s.retailerId) as any[];
    const m = new Map<string, number>(); for (const l of last) m.set(l.product_id, l.rate_paise);
    return rows.map((p) => ({ ...p, last_rate_paise: m.get(p.id) ?? null }));
  });

  /** The shop's recent orders with their items, so it can see where each one is and ask for the same again. */
  app.get("/api/public/shop/orders", async (req) => {
    const s = shopOf(req as any);
    const os = db.prepare("SELECT id, order_no, order_date, delivery_date, status FROM sales_order WHERE tenant_id=? AND retailer_id=? AND status<>'Cancelled' ORDER BY created_at DESC LIMIT 10").all(s.tenantId, s.retailerId) as any[];
    return os.map((o) => ({ ...o, lines: db.prepare("SELECT l.product_id, p.name, p.name_ta, l.qty_pcs FROM sales_order_line l JOIN product p ON p.id=l.product_id WHERE l.order_id=? AND l.tenant_id=? ORDER BY l.line_no").all(o.id, s.tenantId) }));
  });

  app.post("/api/public/shop/orders", tight, async (req, reply) => {
    const s = shopOf(req);
    if (s.shop.status !== "Active") throw conflict("shop_blocked", "Please speak to the shop's supplier about your account");
    const b = z.object({ note: z.string().trim().max(300).optional(), lines: z.array(z.object({ product_id: z.string(), qty_pcs: z.number().int().min(1).max(100000) })).min(1).max(100) }).parse(req.body);
    const ids = new Set<string>(); for (const l of b.lines) { if (ids.has(l.product_id)) throw bad("dup_line", "An item is listed twice. Add the numbers together"); ids.add(l.product_id); }
    const c = asShop(s.tenantId, req.ip), today = todayIST();
    const r = db.prepare("SELECT id, beat_id FROM retailer WHERE id=?").get(s.retailerId) as any;
    const last = new Map<string, number>(
      (db.prepare(`SELECT l.product_id, l.rate_paise FROM sales_invoice_line l JOIN sales_invoice i ON i.id=l.invoice_id WHERE l.tenant_id=? AND i.retailer_id=? AND i.status<>'Cancelled' ORDER BY i.bill_date, i.created_at`).all(s.tenantId, s.retailerId) as any[]).map((x) => [x.product_id, x.rate_paise]));
    const prods = new Map<string, number>();
    for (const l of b.lines) { const p = db.prepare("SELECT mrp_paise FROM product WHERE id=? AND tenant_id=? AND is_active=1").get(l.product_id, s.tenantId) as any; if (!p) throw bad("bad_product", "An item is not available"); prods.set(l.product_id, p.mrp_paise); }
    const id = uid(); let no = "";
    db.transaction(() => {
      const visit = ensureVisit(c, r.id, today, r.beat_id);
      no = nextNumber(c, "ORDER", fiscalYear(today), "ORD");
      // Left as "New": the office checks the shop's asking and the rate before any stock is set aside. The rate is what the shop paid last time, or the printed price if it is a new item.
      db.prepare("INSERT INTO sales_order (id, tenant_id, order_no, retailer_id, visit_id, beat_id, order_date, delivery_date, channel, status, taken_by, note) VALUES (?,?,?,?,?,?,?,?, 'RetailerLink', 'New', ?, ?)")
        .run(id, s.tenantId, no, r.id, visit, r.beat_id, today, addDays(today, 1), c.userId, b.note ?? "Asked for by the shop");
      b.lines.forEach((l, i) => db.prepare("INSERT INTO sales_order_line (id, tenant_id, order_id, line_no, product_id, qty_pcs, rate_paise) VALUES (?,?,?,?,?,?,?)").run(uid(), s.tenantId, id, i + 1, l.product_id, l.qty_pcs, last.get(l.product_id) ?? prods.get(l.product_id)!));
      audit(c, "order.requested_by_shop", "sales_order", id, null, { no, lines: b.lines.length });
    })();
    notify(db, s.tenantId, "shop_order", id, { shop: shopName(db, s.tenantId, s.retailerId), lines: String(b.lines.length), order_no: no },
      { owners: true, userIds: (db.prepare("SELECT DISTINCT user_id FROM beat_staff WHERE tenant_id=? AND beat_id=? AND duty='Salesman' AND valid_from<=? AND (valid_to IS NULL OR valid_to>=?)").all(s.tenantId, r.beat_id, today, today) as { user_id: string }[]).map((x) => x.user_id) });   // the owners and the salesman of that shop's beat
    reply.status(201);
    return { order_no: no };
  });
}
