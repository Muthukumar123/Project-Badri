import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, bad, conflict, ctxOf, need, nextNumber, notFound } from "../core.js";
import { fiscalYear, nowIso, todayIST, uid } from "../db.js";
import { ensureVisit } from "../ledger.js";
import { beatScope, assertRetailerInScope, inClause } from "../scope.js";
import { defaultWarehouse, ensureBatch, postMovement } from "../stock.js";
import { inr, notify, shopName, userName } from "../notify.js";

/** Bills out for delivery, and what really reached the shop. Shorts and damage go back on the shelf and raise a credit request for the owner. */
export function deliveryRoutes(app: FastifyInstance) {
  app.get("/api/deliveries/pending", async (req) => {
    const c = ctxOf(req); need(c, "delivery.run");
    const where = ["i.tenant_id=?", "i.origin='Billing'", "i.status IN ('Issued','OutForDelivery')"]; const args: any[] = [c.tenantId];
    const sc = beatScope(c, todayIST()); if (sc) { where.push(`i.beat_id IN (${inClause(sc)})`); args.push(...sc); }
    const inv = c.db.prepare(`SELECT i.id, i.bill_no, i.bill_date, i.total_paise, i.retailer_id, r.name retailer_name, r.name_ta retailer_name_ta, r.village, r.phone
                              FROM sales_invoice i JOIN retailer r ON r.id=i.retailer_id WHERE ${where.join(" AND ")} ORDER BY r.village, r.name, i.bill_date LIMIT 200`).all(...args) as any[];
    const lines = c.db.prepare("SELECT l.id, l.line_no, l.qty_pcs, l.free_pcs, p.name product_name, p.name_ta product_name_ta FROM sales_invoice_line l JOIN product p ON p.id=l.product_id WHERE l.invoice_id=? ORDER BY l.line_no");
    return inv.map((i) => ({ ...i, lines: lines.all(i.id) }));
  });

  app.post("/api/invoices/:id/delivery", async (req) => {
    const c = ctxOf(req); need(c, "delivery.run"); const { id } = req.params as { id: string };
    const b = z.object({
      lines: z.array(z.object({ invoice_line_id: z.string(), short_pcs: z.number().int().min(0).default(0), damaged_pcs: z.number().int().min(0).default(0) })).max(100).default([]),
      receiver_name: z.string().max(100).optional(), note: z.string().max(300).optional(),
    }).parse(req.body ?? {});
    const inv = c.db.prepare("SELECT id, bill_no, retailer_id, beat_id, status, order_id, origin FROM sales_invoice WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!inv) throw notFound("Bill not found");
    if (!["Issued", "OutForDelivery"].includes(inv.status) || inv.origin !== "Billing") throw conflict("bad_state", `This bill is ${inv.status}`);
    const today = todayIST(); assertRetailerInScope(c, inv.retailer_id, today);
    const lines = c.db.prepare("SELECT id, product_id, batch_id, qty_pcs, taxable_paise, tax_paise FROM sales_invoice_line WHERE invoice_id=? AND tenant_id=? ORDER BY line_no").all(id, c.tenantId) as any[];
    const rep = new Map(b.lines.map((l) => [l.invoice_line_id, l]));
    for (const k of rep.keys()) if (!lines.some((l) => l.id === k)) throw bad("bad_line", "A line does not belong to this bill");
    let credit = 0, anyShort = false, anyProblem = false;
    const calc = lines.map((l) => {
      const r = rep.get(l.id), short = r?.short_pcs ?? 0, dmg = r?.damaged_pcs ?? 0;
      if (short + dmg > l.qty_pcs) throw bad("too_many", `Short and damaged are more than the ${l.qty_pcs} pieces billed`);
      const n = short + dmg;
      if (n > 0) { anyProblem = true; if (short > 0) anyShort = true; credit += Math.round((l.taxable_paise * n) / l.qty_pcs) + Math.round((l.tax_paise * n) / l.qty_pcs); }
      return { l, short, dmg, delivered: l.qty_pcs - n };
    });
    const out = c.db.transaction(() => {
      const visit = ensureVisit(c, inv.retailer_id, today, inv.beat_id);
      let run = c.db.prepare("SELECT id FROM delivery WHERE tenant_id=? AND delivery_date=? AND beat_id IS ? AND driver_id=?").get(c.tenantId, today, inv.beat_id, c.userId) as any;
      if (!run && inv.beat_id) { const rid = uid(); c.db.prepare("INSERT INTO delivery (id, tenant_id, delivery_date, beat_id, driver_id, status) VALUES (?,?,?,?,?, 'OutForDelivery')").run(rid, c.tenantId, today, inv.beat_id, c.userId); run = { id: rid }; }
      if (!run) throw bad("no_route", "This shop has no route, so the delivery cannot be recorded. Give the shop a route first");
      let stop = c.db.prepare("SELECT id FROM delivery_stop WHERE tenant_id=? AND delivery_id=? AND visit_id=?").get(c.tenantId, run.id, visit) as any;
      const status = anyProblem ? "PartDelivered" : "Delivered";
      if (!stop) {
        const seq = (c.db.prepare("SELECT COALESCE(MAX(seq),0)+1 n FROM delivery_stop WHERE delivery_id=?").get(run.id) as any).n;
        const sid = uid(); c.db.prepare("INSERT INTO delivery_stop (id, tenant_id, delivery_id, visit_id, retailer_id, seq, status, delivered_at, receiver_name, note) VALUES (?,?,?,?,?,?,?,?,?,?)").run(sid, c.tenantId, run.id, visit, inv.retailer_id, seq, status, nowIso(), b.receiver_name ?? null, b.note ?? null); stop = { id: sid };
      } else if (anyProblem) c.db.prepare("UPDATE delivery_stop SET status='PartDelivered' WHERE id=?").run(stop.id);
      const wh = defaultWarehouse(c);
      for (const x of calc) {
        c.db.prepare("INSERT INTO delivery_stop_line (id, tenant_id, stop_id, invoice_line_id, qty_delivered, qty_short, qty_damaged) VALUES (?,?,?,?,?,?,?)").run(uid(), c.tenantId, stop.id, x.l.id, x.delivered, x.short, x.dmg);
        const batch = x.l.batch_id ?? ensureBatch(c, x.l.product_id);
        if (x.short > 0) postMovement(c, { warehouseId: wh, productId: x.l.product_id, batchId: batch, bucket: "Saleable", type: "SalesReturn", qty: x.short, sourceType: "delivery", sourceId: id, key: `dlv:${id}:${x.l.id}:short` });   // never left the truck's bag: back on the shelf
        if (x.dmg > 0) postMovement(c, { warehouseId: wh, productId: x.l.product_id, batchId: batch, bucket: "Damaged", type: "SalesReturn", qty: x.dmg, sourceType: "delivery", sourceId: id, key: `dlv:${id}:${x.l.id}:dmg` });
      }
      c.db.prepare("UPDATE sales_invoice SET status=? WHERE id=?").run(status, id);
      if (inv.order_id) c.db.prepare("UPDATE sales_order SET status=? WHERE id=? AND status='Invoiced'").run(status, inv.order_id);
      let cnId: string | null = null;
      if (credit > 0) {
        cnId = uid(); const no = nextNumber(c, "CREDITNOTE", fiscalYear(today), "CN");
        c.db.prepare("INSERT INTO credit_note (id, tenant_id, credit_note_no, retailer_id, invoice_id, reason, amount_paise, status, created_by) VALUES (?,?,?,?,?,?,?, 'Draft', ?)").run(cnId, c.tenantId, no, inv.retailer_id, id, anyShort ? "Return" : "Damage", credit, c.userId);
      }
      audit(c, "invoice.delivered", "sales_invoice", id, null, { status, credit_paise: credit, lines_with_problem: calc.filter((x) => x.short + x.dmg > 0).length }, b.note);
      return { status, credit_paise: credit, credit_note_id: cnId };
    })();
    if (out.credit_note_id) notify(c.db, c.tenantId, "credit_note_waiting", out.credit_note_id, { shop: shopName(c.db, c.tenantId, inv.retailer_id), amount: inr(out.credit_paise), staff: userName(c.db, c.tenantId, c.userId), reason: "Short or damaged at delivery" }, { owners: true });
    return out;
  });
}
