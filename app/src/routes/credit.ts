import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, bad, conflict, ctxOf, forbidden, need, nextNumber, notFound } from "../core.js";
import { fiscalYear, nowIso, todayIST, uid } from "../db.js";
import { assertRetailerInScope } from "../scope.js";
import { defaultWarehouse, ensureBatch, postMovement } from "../stock.js";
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

  /**
   * Goods a shop sends back after the bill was delivered. Field or office records the items and what state they are in; the owner approves
   * (through the credit-note screen). On approval fit goods go back to saleable stock, damaged or expired goods to the damaged bucket,
   * and the shop's balance falls by the value of the goods (price plus GST, as billed).
   */
  app.post("/api/returns", async (req, reply) => {
    const c = ctxOf(req); need(c, "receipt.create");
    const b = z.object({ invoice_id: z.string(), reason: z.string().min(3).max(300),
      lines: z.array(z.object({ invoice_line_id: z.string(), qty_pcs: z.number().int().min(1), disposition: z.enum(["Resaleable", "Damaged", "Expired"]) })).min(1).max(100) }).parse(req.body);
    const inv = c.db.prepare("SELECT id, retailer_id, bill_date, status FROM sales_invoice WHERE id=? AND tenant_id=?").get(b.invoice_id, c.tenantId) as any;
    if (!inv || inv.status === "Cancelled") throw notFound("Bill not found");
    if (!["Delivered", "PartDelivered"].includes(inv.status)) throw conflict("bad_state", "Goods can come back only after the bill is delivered");
    assertRetailerInScope(c, inv.retailer_id, todayIST());
    let value = 0; const seen = new Set<string>();
    const prepared = b.lines.map((l) => {
      if (seen.has(l.invoice_line_id)) throw bad("dup_line", "An item is on the list twice. Add the numbers together"); seen.add(l.invoice_line_id);
      const il = c.db.prepare("SELECT id, product_id, batch_id, qty_pcs, taxable_paise, tax_paise FROM sales_invoice_line WHERE id=? AND invoice_id=? AND tenant_id=?").get(l.invoice_line_id, inv.id, c.tenantId) as any;
      if (!il) throw bad("bad_line", "An item does not belong to this bill");
      const lost = (c.db.prepare("SELECT COALESCE(SUM(qty_short+qty_damaged),0) n FROM delivery_stop_line WHERE invoice_line_id=?").get(il.id) as any).n as number;
      const back = (c.db.prepare(`SELECT COALESCE(SUM(rl.qty_pcs),0) n FROM sales_return_line rl JOIN sales_return r ON r.id=rl.return_id WHERE r.tenant_id=? AND r.invoice_id=? AND rl.product_id=? AND r.status<>'Rejected'`).get(c.tenantId, inv.id, il.product_id) as any).n as number;
      const room = il.qty_pcs - lost - back;
      if (l.qty_pcs > room) throw bad("too_many", `Only ${Math.max(room, 0)} pieces of this item can still come back on this bill`);
      value += Math.round((il.taxable_paise * l.qty_pcs) / il.qty_pcs) + Math.round((il.tax_paise * l.qty_pcs) / il.qty_pcs);
      return { il, ...l };
    });
    if (value < 1) throw bad("no_value", "The goods have no value on this bill");
    const rid = uid(), cid = uid();
    c.db.transaction(() => {
      c.db.prepare("INSERT INTO sales_return (id, tenant_id, retailer_id, invoice_id, return_date, status, reason, created_by) VALUES (?,?,?,?,?, 'Requested', ?, ?)").run(rid, c.tenantId, inv.retailer_id, inv.id, todayIST(), b.reason, c.userId);
      for (const p of prepared) c.db.prepare("INSERT INTO sales_return_line (id, tenant_id, return_id, product_id, batch_id, qty_pcs, disposition) VALUES (?,?,?,?,?,?,?)").run(uid(), c.tenantId, rid, p.il.product_id, p.il.batch_id ?? null, p.qty_pcs, p.disposition);
      const no = nextNumber(c, "CREDITNOTE", fiscalYear(todayIST()), "CN");
      c.db.prepare("INSERT INTO credit_note (id, tenant_id, credit_note_no, retailer_id, invoice_id, return_id, reason, amount_paise, status, created_by) VALUES (?,?,?,?,?,?, 'Return', ?, 'Draft', ?)").run(cid, c.tenantId, no, inv.retailer_id, inv.id, rid, value, c.userId);
      audit(c, "return.requested", "sales_return", rid, null, { invoice_id: inv.id, value_paise: value, lines: prepared.length }, b.reason);
    })();
    notify(c.db, c.tenantId, "credit_note_waiting", cid, { shop: shopName(c.db, c.tenantId, inv.retailer_id), amount: inr(value), staff: userName(c.db, c.tenantId, c.userId), reason: b.reason }, { owners: true });
    reply.status(201); return { return_id: rid, credit_note_id: cid, value_paise: value };
  });

  /** The delivered bills of a shop, with how many pieces of each item can still come back. */
  app.get("/api/retailers/:id/returnable", async (req) => {
    const c = ctxOf(req); need(c, "receipt.create");
    const { id } = req.params as { id: string };
    assertRetailerInScope(c, id, todayIST());
    const invs = c.db.prepare("SELECT id, bill_no, bill_date FROM sales_invoice WHERE tenant_id=? AND retailer_id=? AND status IN ('Delivered','PartDelivered') ORDER BY bill_date DESC, created_at DESC LIMIT 10").all(c.tenantId, id) as any[];
    return invs.map((i) => ({ ...i, lines: (c.db.prepare(`SELECT l.id, p.name, p.name_ta, l.qty_pcs,
        l.qty_pcs - COALESCE((SELECT SUM(qty_short+qty_damaged) FROM delivery_stop_line d WHERE d.invoice_line_id=l.id),0)
                  - COALESCE((SELECT SUM(rl.qty_pcs) FROM sales_return_line rl JOIN sales_return r ON r.id=rl.return_id WHERE r.tenant_id=l.tenant_id AND r.invoice_id=l.invoice_id AND rl.product_id=l.product_id AND r.status<>'Rejected'),0) AS room
      FROM sales_invoice_line l JOIN product p ON p.id=l.product_id WHERE l.invoice_id=? AND l.tenant_id=? ORDER BY l.line_no`).all(i.id, c.tenantId) as any[]).filter((l) => l.room > 0) })).filter((i) => i.lines.length);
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
      if (b.decision === "Reject") { c.db.prepare("UPDATE credit_note SET status='Cancelled' WHERE id=?").run(id); if (n.return_id) c.db.prepare("UPDATE sales_return SET status='Rejected' WHERE id=?").run(n.return_id); audit(c, "credit_note.rejected", "credit_note", id, null, { note: b.note }, b.note); return; }
      c.db.prepare("INSERT INTO ar_entry (id, tenant_id, retailer_id, invoice_id, entry_date, entry_type, amount_paise, source_type, source_id, posting_key, posted_by, posted_at) VALUES (?,?,?,?,?, 'CreditNote', ?, 'credit_note', ?, ?, ?, ?)")
        .run(uid(), c.tenantId, n.retailer_id, n.invoice_id, todayIST(), -n.amount_paise, id, `cn:${id}`, c.userId, nowIso());
      if (n.return_id) {   // goods come back into the godown: fit ones to saleable stock, damaged and expired ones to the damaged bucket
        const wh = defaultWarehouse(c);
        for (const l of c.db.prepare("SELECT id, product_id, batch_id, qty_pcs, disposition FROM sales_return_line WHERE return_id=? AND tenant_id=?").all(n.return_id, c.tenantId) as any[])
          postMovement(c, { warehouseId: wh, productId: l.product_id, batchId: l.batch_id ?? ensureBatch(c, l.product_id), bucket: l.disposition === "Resaleable" ? "Saleable" : "Damaged", type: "SalesReturn", qty: l.qty_pcs, sourceType: "sales_return", sourceId: n.return_id, key: `ret:${n.return_id}:${l.id}` });
        c.db.prepare("UPDATE sales_return SET status='Received' WHERE id=?").run(n.return_id);
      }
      c.db.prepare("UPDATE credit_note SET status='Applied', approved_by=? WHERE id=?").run(c.userId, id);
      audit(c, "credit_note.approved", "credit_note", id, { status: "Draft" }, { status: "Applied", amount_paise: n.amount_paise });
    })();
    if (b.decision === "Approve") notify(c.db, c.tenantId, "credit_note_applied", id, { shop: shopName(c.db, c.tenantId, n.retailer_id), no: n.credit_note_no, amount: inr(n.amount_paise) }, { retailerId: n.retailer_id });
    return { status: b.decision === "Approve" ? "Applied" : "Cancelled" };
  });
}
