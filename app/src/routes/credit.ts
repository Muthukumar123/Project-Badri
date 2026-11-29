import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, bad, conflict, ctxOf, forbidden, need, nextNumber, notFound } from "../core.js";
import { fiscalYear, nowIso, todayIST, uid } from "../db.js";
import { assertRetailerInScope } from "../scope.js";
import { inr, notify, shopName, userName } from "../notify.js";

const REASONS = ["Return", "PriceDifference", "Damage", "Scheme", "Other"] as const;

/** Goods sent back, a price difference or damage. Field staff ask; the owner or accounts approve; only then does the shop's balance fall. */
export function creditRoutes(app: FastifyInstance) {
  app.post("/api/credit-notes", async (req, reply) => {
    const c = ctxOf(req); need(c, "receipt.create");
    const b = z.object({ retailer_id: z.string(), invoice_id: z.string().optional(), amount_paise: z.number().int().min(1).max(10_00_00_000), reason: z.enum(REASONS), note: z.string().max(200).optional() }).parse(req.body);
    const r = assertRetailerInScope(c, b.retailer_id, todayIST());
    if (b.invoice_id) {
      const inv = c.db.prepare("SELECT i.retailer_id, i.status, v.balance_paise FROM sales_invoice i LEFT JOIN v_invoice_balance v ON v.tenant_id=i.tenant_id AND v.invoice_id=i.id WHERE i.id=? AND i.tenant_id=?").get(b.invoice_id, c.tenantId) as any;
      if (!inv || inv.retailer_id !== r.id || inv.status === "Cancelled") throw bad("bad_invoice", "That bill does not belong to this shop");
    }
    const id = uid();
    c.db.transaction(() => {
      const no = nextNumber(c, "CREDITNOTE", fiscalYear(todayIST()), "CN");
      c.db.prepare("INSERT INTO credit_note (id, tenant_id, credit_note_no, retailer_id, invoice_id, reason, amount_paise, status, created_by) VALUES (?,?,?,?,?,?,?, 'Draft', ?)").run(id, c.tenantId, no, r.id, b.invoice_id ?? null, b.reason, b.amount_paise, c.userId);
      audit(c, "credit_note.requested", "credit_note", id, null, { no, retailer_id: r.id, amount_paise: b.amount_paise, reason: b.reason }, b.note);
    })();
    notify(c.db, c.tenantId, "credit_note_waiting", id, { shop: shopName(c.db, c.tenantId, r.id), amount: inr(b.amount_paise), staff: userName(c.db, c.tenantId, c.userId), reason: b.reason }, { owners: true });
    reply.status(201); return { id };
  });

  app.get("/api/credit-notes", async (req) => {
    const c = ctxOf(req); need(c, "invoice.cancel");
    const q = z.object({ status: z.enum(["Draft", "Approved", "Applied", "Cancelled"]).optional() }).parse(req.query);
    return c.db.prepare(`SELECT n.id, n.credit_note_no, n.amount_paise, n.reason, n.status, n.created_at, r.name retailer_name, r.name_ta retailer_name_ta, u.display_name requested_by
                         FROM credit_note n JOIN retailer r ON r.tenant_id=n.tenant_id AND r.id=n.retailer_id JOIN app_user u ON u.tenant_id=n.tenant_id AND u.id=n.created_by
                         WHERE n.tenant_id=? ${q.status ? "AND n.status=?" : ""} ORDER BY n.created_at DESC LIMIT 100`).all(c.tenantId, ...(q.status ? [q.status] : []));
  });

  app.post("/api/credit-notes/:id/decide", async (req) => {
    const c = ctxOf(req); need(c, "invoice.cancel");
    const { id } = req.params as { id: string };
    const b = z.object({ decision: z.enum(["Approve", "Reject"]), note: z.string().max(200).optional() }).parse(req.body);
    const n = c.db.prepare("SELECT * FROM credit_note WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!n) throw notFound("Credit note not found");
    if (n.status !== "Draft") throw conflict("bad_state", `This credit note is already ${n.status}`);
    if (n.created_by === c.userId && !c.roles.includes("Owner")) throw forbidden("You cannot approve your own request");
    if (b.decision === "Reject" && !b.note) throw bad("reason_needed", "Say why it was rejected");
    c.db.transaction(() => {
      if (b.decision === "Reject") { c.db.prepare("UPDATE credit_note SET status='Cancelled' WHERE id=?").run(id); audit(c, "credit_note.rejected", "credit_note", id, null, { note: b.note }, b.note); return; }
      c.db.prepare("INSERT INTO ar_entry (id, tenant_id, retailer_id, invoice_id, entry_date, entry_type, amount_paise, source_type, source_id, posting_key, posted_by, posted_at) VALUES (?,?,?,?,?, 'CreditNote', ?, 'credit_note', ?, ?, ?, ?)")
        .run(uid(), c.tenantId, n.retailer_id, n.invoice_id, todayIST(), -n.amount_paise, id, `cn:${id}`, c.userId, nowIso());
      c.db.prepare("UPDATE credit_note SET status='Applied', approved_by=? WHERE id=?").run(c.userId, id);
      audit(c, "credit_note.approved", "credit_note", id, { status: "Draft" }, { status: "Applied", amount_paise: n.amount_paise });
    })();
    if (b.decision === "Approve") notify(c.db, c.tenantId, "credit_note_applied", id, { shop: shopName(c.db, c.tenantId, n.retailer_id), no: n.credit_note_no, amount: inr(n.amount_paise) }, { retailerId: n.retailer_id });
    return { status: b.decision === "Approve" ? "Applied" : "Cancelled" };
  });
}
