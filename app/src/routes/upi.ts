import type { FastifyInstance } from "fastify";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { audit, bad, conflict, ctxOf, need, nextNumber, notFound, type Ctx } from "../core.js";
import { fiscalYear, nowIso, todayIST, uid, type Db } from "../db.js";
import { ensureVisit } from "../ledger.js";
import { assertRetailerInScope } from "../scope.js";
import { qrSvg, upiUri, VPA_RE } from "../upi.js";
import { inr, notify, shopName } from "../notify.js";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const utrIn = z.string().regex(/^[A-Za-z0-9]{6,30}$/, "UTR is 6 to 30 letters or digits");

/** The account shops pay into. One active collections UPI ID per business for now. */
function collectionAccount(c: Pick<Ctx, "db" | "tenantId">) {
  return c.db.prepare("SELECT id, upi_id, label FROM bank_account WHERE tenant_id=? AND is_active=1 AND upi_id IS NOT NULL AND purpose IN ('Collections','Both') ORDER BY created_at LIMIT 1").get(c.tenantId) as { id: string; upi_id: string; label: string } | undefined;
}
const businessName = (db: Ctx["db"], tenantId: string) => (db.prepare("SELECT name FROM tenant WHERE id=?").get(tenantId) as { name: string }).name;

export function upiRoutes(app: FastifyInstance, db: Db) {
  // ---- the trader's UPI ID --------------------------------------------------------------------
  app.get("/api/upi/account", async (req) => {
    const c = ctxOf(req); need(c, "receipt.create");
    const a = collectionAccount(c);
    return { upi_id: a?.upi_id ?? null, payee: businessName(c.db, c.tenantId) };
  });

  app.put("/api/upi/account", async (req) => {
    const c = ctxOf(req); need(c, "settings.manage");
    const b = z.object({ upi_id: z.string().trim().regex(VPA_RE, "That does not look like a UPI ID. Example: badri@okhdfcbank") }).parse(req.body);
    const old = collectionAccount(c);
    if (old) c.db.prepare("UPDATE bank_account SET upi_id=? WHERE id=?").run(b.upi_id, old.id);
    else c.db.prepare("INSERT INTO bank_account (id, tenant_id, label, bank_name, account_last4, upi_id, purpose) VALUES (?,?,?,?,?,?, 'Collections')").run(uid(), c.tenantId, "UPI", "UPI", "0000", b.upi_id);
    audit(c, "upi.account_set", "bank_account", old?.id ?? null, old ? { upi_id: old.upi_id } : null, { upi_id: b.upi_id });
    return { upi_id: b.upi_id };
  });

  // ---- a QR for the person standing in front of the shop -----------------------------------
  app.get("/api/upi/qr", async (req) => {
    const c = ctxOf(req); need(c, "receipt.create");
    const q = z.object({ retailer_id: z.string(), amount_paise: z.coerce.number().int().min(1).max(10_00_00_000) }).parse(req.query);
    const r = assertRetailerInScope(c, q.retailer_id, todayIST());
    const a = collectionAccount(c);
    if (!a) throw bad("no_upi_id", "The owner has not added a UPI ID yet");
    const uri = upiUri({ vpa: a.upi_id, payee: businessName(c.db, c.tenantId), amountPaise: q.amount_paise, ref: `TF${Date.now().toString(36)}`, note: r.name });
    return { upi_uri: uri, svg: await qrSvg(uri) };
  });

  // ---- a link to send to the shop (WhatsApp) -------------------------------------------------
  app.post("/api/retailers/:id/payment-requests", async (req, reply) => {
    const c = ctxOf(req); need(c, "receipt.create");
    const { id } = req.params as { id: string };
    const b = z.object({ amount_paise: z.number().int().min(1).max(10_00_00_000), invoice_id: z.string().optional(), hours: z.number().int().min(1).max(168).default(48) }).parse(req.body);
    const r = assertRetailerInScope(c, id, todayIST());
    const a = collectionAccount(c);
    if (!a) throw bad("no_upi_id", "The owner has not added a UPI ID yet");
    if (b.invoice_id && !c.db.prepare("SELECT 1 FROM sales_invoice WHERE id=? AND tenant_id=? AND retailer_id=? AND status<>'Cancelled'").get(b.invoice_id, c.tenantId, r.id)) throw bad("bad_invoice", "That bill does not belong to this shop");
    const token = randomBytes(24).toString("base64url");
    const rid = uid();
    c.db.prepare("INSERT INTO payment_request (id, tenant_id, retailer_id, invoice_id, bank_account_id, amount_paise, token_hash, expires_at, created_by) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(rid, c.tenantId, r.id, b.invoice_id ?? null, a.id, b.amount_paise, sha(token), new Date(Date.now() + b.hours * 3600e3).toISOString(), c.userId);
    audit(c, "payment_request.created", "payment_request", rid, null, { retailer_id: r.id, amount_paise: b.amount_paise });
    reply.status(201);
    return { id: rid, url: `${req.protocol}://${req.headers.host}/pay/${token}`, expires_in_hours: b.hours };
  });

  // ---- the shop's own page: no sign-in, the link is the key ---------------------------------
  const tight = { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } };

  app.get("/api/public/pay/:token", tight, async (req) => {
    const { token } = req.params as { token: string };
    const p = db.prepare(`SELECT p.id, p.tenant_id, p.amount_paise, p.status, p.expires_at, p.claimed_utr, p.note, r.name retailer_name, r.name_ta retailer_name_ta, b.upi_id
                          FROM payment_request p JOIN retailer r ON r.tenant_id=p.tenant_id AND r.id=p.retailer_id JOIN bank_account b ON b.tenant_id=p.tenant_id AND b.id=p.bank_account_id
                          WHERE p.token_hash=?`).get(sha(token)) as any;
    if (!p) throw notFound("This payment link is not valid");
    const expired = p.status === "Open" && p.expires_at < nowIso();
    const payee = businessName(db, p.tenant_id);
    const open = p.status === "Open" && !expired;
    const uri = open ? upiUri({ vpa: p.upi_id, payee, amountPaise: p.amount_paise, ref: `TF${p.id.replace(/-/g, "").slice(0, 12)}`, note: p.retailer_name }) : null;
    return { status: expired ? "Expired" : p.status, business: payee, shop: p.retailer_name_ta || p.retailer_name, amount_paise: p.amount_paise, upi_uri: uri, svg: uri ? await qrSvg(uri) : null };
  });

  app.post("/api/public/pay/:token/claim", tight, async (req) => {
    const { token } = req.params as { token: string };
    const b = z.object({ utr: utrIn }).parse(req.body);
    const p = db.prepare("SELECT * FROM payment_request WHERE token_hash=?").get(sha(token)) as any;
    if (!p) throw notFound("This payment link is not valid");
    if (p.status !== "Open") throw conflict("already_used", "This link was already used");
    if (p.expires_at < nowIso()) throw conflict("expired", "This link has expired. Ask for a new one");
    const c: Ctx = { db, tenantId: p.tenant_id, userId: p.created_by, deviceId: "", roles: ["Shop"], perms: new Set(), ip: req.ip, reqId: uid() };
    const d = todayIST();
    const r = db.prepare("SELECT id, beat_id FROM retailer WHERE id=? AND tenant_id=?").get(p.retailer_id, p.tenant_id) as any;
    try {
      const done = db.transaction(() => {
        const visitId = ensureVisit(c, r.id, d, r.beat_id);
        const rid = uid(), no = nextNumber(c, "RECEIPT", fiscalYear(d), "RCT");
        db.prepare(`INSERT INTO receipt (id, tenant_id, receipt_no, retailer_id, collected_by, beat_id, visit_id, business_date, captured_at, amount_paise, mode, source, client_op_id, note)
                    VALUES (?,?,?,?,?,?,?,?,?,?, 'Upi', 'Office', ?, 'Paid by the shop from its pay link')`).run(rid, p.tenant_id, no, r.id, p.created_by, r.beat_id, visitId, d, nowIso(), p.amount_paise, `pay:${p.id}`);
        if (p.invoice_id) db.prepare("INSERT INTO receipt_allocation (id, tenant_id, receipt_id, invoice_id, amount_paise) VALUES (?,?,?,?,?)").run(uid(), p.tenant_id, rid, p.invoice_id, p.amount_paise);
        db.prepare("INSERT INTO upi_detail (id, tenant_id, receipt_id, utr, paid_to_account_id) VALUES (?,?,?,?,?)").run(uid(), p.tenant_id, rid, b.utr, p.bank_account_id);
        db.prepare("UPDATE payment_request SET status='Claimed', claimed_utr=?, claimed_at=?, receipt_id=? WHERE id=?").run(b.utr, nowIso(), rid, p.id);
        audit(c, "payment_request.claimed", "payment_request", p.id, null, { receipt_no: no, amount_paise: p.amount_paise });
        return { ok: true, receipt_no: no, receipt_id: rid };
      })();
      notify(db, p.tenant_id, "upi_to_verify", done.receipt_id, { shop: shopName(db, p.tenant_id, r.id), amount: inr(p.amount_paise), utr: b.utr }, { owners: true });
      return { ok: true, receipt_no: done.receipt_no };
    } catch (e: any) {
      if (e.code === "SQLITE_CONSTRAINT_UNIQUE" && /utr/i.test(String(e.message))) throw conflict("duplicate_utr", "This UTR number is already recorded");
      throw e;
    }
  });
}
