import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, bad, can, conflict, ctxOf, forbidden, need, nextNumber, notFound } from "../core.js";
import { addDays, fiscalYear, nowIso, todayIST, uid } from "../db.js";
import { allocateOpenOrders } from "../orders.js";
import { defaultWarehouse, ensureBatch, onHand, postMovement } from "../stock.js";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const lineIn = z.object({
  product_id: z.string(),
  billed_pcs: z.number().int().min(1).max(1_000_000),     // what the supplier's bill says
  free_pcs: z.number().int().min(0).max(1_000_000).default(0),
  counted_pcs: z.number().int().min(0).max(2_000_000).optional(),   // good pieces the warehouse counted; default = billed + free
  damaged_pcs: z.number().int().min(0).max(1_000_000).default(0),
  rate_paise: z.number().int().min(0).max(100_000_00),    // supplier's price per piece
  discount_paise: z.number().int().min(0).default(0),
  batch_no: z.string().max(40).optional(),
  expiry_date: date.optional(),
  pack_pcs: z.number().int().min(1).max(10000).optional(), // pieces in one carton; remembered for next time
});

/** Suppliers, goods coming in, and what is on the shelf. */
export function stockRoutes(app: FastifyInstance) {
  app.get("/api/suppliers", async (req) => {
    const c = ctxOf(req); need(c, "master.read");
    return c.db.prepare("SELECT id, code, name, gstin, phone, payment_terms_days, status FROM supplier WHERE tenant_id=? ORDER BY name").all(c.tenantId);
  });
  app.post("/api/suppliers", async (req, reply) => {
    const c = ctxOf(req); need(c, "master.write");
    const b = z.object({ name: z.string().min(2).max(150), gstin: z.string().regex(/^[0-9A-Z]{15}$/, "GSTIN is 15 letters and digits").optional(), phone: z.string().regex(/^\d{10}$/).optional(), payment_terms_days: z.number().int().min(0).max(365).default(0) }).parse(req.body);
    const n = (c.db.prepare("SELECT COUNT(*) n FROM supplier WHERE tenant_id=?").get(c.tenantId) as any).n + 1;
    const id = uid();
    c.db.prepare("INSERT INTO supplier (id, tenant_id, code, name, gstin, phone, payment_terms_days) VALUES (?,?,?,?,?,?,?)").run(id, c.tenantId, `V${String(n).padStart(3, "0")}`, b.name, b.gstin ?? null, b.phone ?? null, b.payment_terms_days);
    audit(c, "supplier.created", "supplier", id, null, b); reply.status(201); return { id };
  });

  /**
   * Goods arrive with the supplier's bill. One action records the bill, the warehouse count and the stock rise together:
   * stock goes up by what was COUNTED, not by what the bill says, and a shortfall becomes a claim on the supplier.
   */
  app.post("/api/goods-receipts", async (req, reply) => {
    const c = ctxOf(req); need(c, "stock.receive");
    const b = z.object({ supplier_id: z.string(), invoice_no: z.string().min(1).max(40), invoice_date: date, vehicle_no: z.string().max(15).optional(), note: z.string().max(300).optional(), lines: z.array(lineIn).min(1).max(200) }).parse(req.body);
    const today = todayIST();
    if (b.invoice_date > today) throw bad("future_date", "The supplier's bill date cannot be in the future");
    const sup = c.db.prepare("SELECT id, name, payment_terms_days FROM supplier WHERE id=? AND tenant_id=? AND status='Active'").get(b.supplier_id, c.tenantId) as any;
    if (!sup) throw notFound("Supplier not found");
    if (c.db.prepare("SELECT 1 FROM purchase_invoice WHERE tenant_id=? AND supplier_id=? AND invoice_no=?").get(c.tenantId, sup.id, b.invoice_no)) throw conflict("duplicate_bill", "This supplier bill is already entered");
    const seen = new Set<string>();
    const calc = b.lines.map((l, i) => {
      const p = c.db.prepare("SELECT id, name, gst_rate_bp, is_active FROM product WHERE id=? AND tenant_id=?").get(l.product_id, c.tenantId) as any;
      if (!p || !p.is_active) throw bad("bad_product", `Line ${i + 1}: product not found or inactive`);
      const key = `${l.product_id}|${l.batch_no ?? ""}`; if (seen.has(key)) throw bad("dup_line", `Line ${i + 1}: this item and batch is already on the bill. Add the numbers together`); seen.add(key);
      const expected = l.billed_pcs + l.free_pcs, counted = l.counted_pcs ?? expected - l.damaged_pcs;
      if (counted + l.damaged_pcs > expected) throw bad("over_received", `Line ${i + 1}: counted ${counted + l.damaged_pcs} but the bill says ${expected}. Check the bill or the count`);
      const taxable = l.billed_pcs * l.rate_paise - l.discount_paise; if (taxable < 0) throw bad("bad_discount", `Line ${i + 1}: discount is more than the line`);
      const tax = Math.round((taxable * p.gst_rate_bp) / 10000);
      return { ...l, p, counted, short: expected - counted - l.damaged_pcs, taxable, tax };
    });
    const taxable = calc.reduce((s, l) => s + l.taxable, 0), tax = calc.reduce((s, l) => s + l.tax, 0);
    const gross = taxable + tax, round = Math.round(gross / 100) * 100 - gross, total = gross + round;
    const id = uid(), grnId = uid(), wh = defaultWarehouse(c);
    let claim = 0;
    const out = c.db.transaction(() => {
      const hasShort = calc.some((l) => l.short > 0 || l.damaged_pcs > 0);
      c.db.prepare(`INSERT INTO purchase_invoice (id, tenant_id, supplier_id, invoice_no, invoice_date, due_date, status, source, taxable_paise, tax_paise, round_off_paise, printed_total_paise, entered_by)
                    VALUES (?,?,?,?,?,?,?, 'Manual', ?,?,?,?,?)`).run(id, c.tenantId, sup.id, b.invoice_no, b.invoice_date, addDays(b.invoice_date, sup.payment_terms_days), hasShort ? "PartReceived" : "FullyReceived", taxable, tax, round, total, c.userId);
      const grn = nextNumber(c, "GRN", fiscalYear(today), "GRN");
      c.db.prepare("INSERT INTO goods_receipt (id, tenant_id, grn_no, invoice_id, warehouse_id, received_by, received_at, status, vehicle_no, note) VALUES (?,?,?,?,?,?,?, 'Posted', ?,?)").run(grnId, c.tenantId, grn, id, wh, c.userId, nowIso(), b.vehicle_no ?? null, b.note ?? null);
      calc.forEach((l, i) => {
        const lineId = uid(), batch = ensureBatch(c, l.product_id, l.batch_no, l.expiry_date);
        c.db.prepare(`INSERT INTO purchase_invoice_line (id, tenant_id, invoice_id, line_no, product_id, supplier_desc, qty_pcs, free_pcs, rate_paise, discount_paise, gst_rate_bp, taxable_paise, tax_paise, batch_text, expiry_text, match_status)
                      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'Matched')`).run(lineId, c.tenantId, id, i + 1, l.product_id, l.p.name, l.billed_pcs, l.free_pcs, l.rate_paise, l.discount_paise, l.p.gst_rate_bp, l.taxable, l.tax, l.batch_no ?? null, l.expiry_date ?? null);
        c.db.prepare("INSERT INTO goods_receipt_line (id, tenant_id, grn_id, invoice_line_id, product_id, batch_id, accepted_pcs, damaged_pcs, rejected_pcs, short_pcs, free_pcs) VALUES (?,?,?,?,?,?,?,?,0,?,?)").run(uid(), c.tenantId, grnId, lineId, l.product_id, batch, l.counted, l.damaged_pcs, l.short, l.free_pcs);
        if (l.counted > 0) postMovement(c, { warehouseId: wh, productId: l.product_id, batchId: batch, bucket: "Saleable", type: "GRN", qty: l.counted, sourceType: "grn", sourceId: grnId, key: `grn:${grnId}:${lineId}:ok` });
        if (l.damaged_pcs > 0) postMovement(c, { warehouseId: wh, productId: l.product_id, batchId: batch, bucket: "Damaged", type: "GRN", qty: l.damaged_pcs, sourceType: "grn", sourceId: grnId, key: `grn:${grnId}:${lineId}:dmg` });
        if (l.pack_pcs) {
          const has = c.db.prepare("SELECT id FROM product_pack WHERE tenant_id=? AND product_id=? AND pack_name='CASE'").get(c.tenantId, l.product_id) as any;
          if (has) c.db.prepare("UPDATE product_pack SET pcs_per_pack=? WHERE id=?").run(l.pack_pcs, has.id);
          else c.db.prepare("INSERT INTO product_pack (id, tenant_id, product_id, pack_name, pcs_per_pack) VALUES (?,?,?, 'CASE', ?)").run(uid(), c.tenantId, l.product_id, l.pack_pcs);
        }
        // value of what did not arrive in good condition, with its tax, claimed from the supplier
        const bad_ = l.short + l.damaged_pcs;
        if (bad_ > 0 && l.billed_pcs > 0) claim += Math.round((l.rate_paise * bad_ * (10000 + l.p.gst_rate_bp)) / 10000);
      });
      c.db.prepare("INSERT INTO ap_entry (id, tenant_id, supplier_id, invoice_id, entry_date, entry_type, amount_paise, source_type, source_id, posting_key, posted_by, posted_at) VALUES (?,?,?,?,?, 'Invoice', ?, 'purchase_invoice', ?, ?, ?, ?)").run(uid(), c.tenantId, sup.id, id, b.invoice_date, total, id, `pi:${id}`, c.userId, nowIso());
      if (claim > 0) c.db.prepare("INSERT INTO supplier_claim (id, tenant_id, supplier_id, grn_id, invoice_id, reason, amount_paise) VALUES (?,?,?,?,?,?,?)").run(uid(), c.tenantId, sup.id, grnId, id, "Short or damaged at receiving", claim);
      audit(c, "grn.posted", "goods_receipt", grnId, null, { grn, invoice_no: b.invoice_no, supplier_id: sup.id, total_paise: total, claim_paise: claim });
      return { id: grnId, grn_no: grn, invoice_id: id, total_paise: total, claim_paise: claim };
    })();
    const allocated = allocateOpenOrders(c);   // new stock first goes to orders that were waiting, oldest first
    reply.status(201); return { ...out, orders_filled: allocated };
  });

  app.get("/api/goods-receipts", async (req) => {
    const c = ctxOf(req); need(c, "stock.read");
    return c.db.prepare(`SELECT g.id, g.grn_no, g.received_at, s.name supplier_name, i.invoice_no, i.invoice_date, i.printed_total_paise total_paise, i.status,
                                (SELECT COALESCE(SUM(accepted_pcs),0) FROM goods_receipt_line WHERE grn_id=g.id) accepted_pcs,
                                (SELECT COALESCE(SUM(damaged_pcs + short_pcs),0) FROM goods_receipt_line WHERE grn_id=g.id) problem_pcs
                         FROM goods_receipt g JOIN purchase_invoice i ON i.id=g.invoice_id JOIN supplier s ON s.id=i.supplier_id WHERE g.tenant_id=? ORDER BY g.received_at DESC LIMIT 50`).all(c.tenantId);
  });

  /** What is on the shelf, what is set aside for orders, and what shops are still waiting for. */
  app.get("/api/stock", async (req) => {
    const c = ctxOf(req); if (!can(c, "stock.read") && !can(c, "order.create")) throw forbidden();   // whoever takes orders must see what is available
    const rows = c.db.prepare(`SELECT p.id, p.sku_code, p.name, p.name_ta, p.brand, p.mrp_paise,
        COALESCE((SELECT SUM(qty_delta_pcs) FROM stock_movement m WHERE m.tenant_id=p.tenant_id AND m.product_id=p.id AND m.bucket='Saleable'),0) on_hand_pcs,
        COALESCE((SELECT SUM(qty_delta_pcs) FROM stock_movement m WHERE m.tenant_id=p.tenant_id AND m.product_id=p.id AND m.bucket='Damaged'),0) damaged_pcs,
        COALESCE((SELECT SUM(r.qty_pcs) FROM stock_reservation r WHERE r.tenant_id=p.tenant_id AND r.product_id=p.id AND r.status='Active'),0) reserved_pcs,
        COALESCE((SELECT SUM(l.qty_pcs - l.picked_pcs) FROM sales_order_line l JOIN sales_order o ON o.id=l.order_id WHERE l.tenant_id=p.tenant_id AND l.product_id=p.id AND o.status IN ('Confirmed','Picking')),0) open_demand_pcs,
        (SELECT pcs_per_pack FROM product_pack k WHERE k.tenant_id=p.tenant_id AND k.product_id=p.id AND k.pack_name='CASE') pack_pcs,
        (SELECT MIN(s.expiry_date) FROM stock_batch s WHERE s.tenant_id=p.tenant_id AND s.product_id=p.id AND s.expiry_date IS NOT NULL AND (SELECT COALESCE(SUM(qty_delta_pcs),0) FROM stock_movement m WHERE m.batch_id=s.id AND m.bucket='Saleable') > 0) next_expiry
        FROM product p WHERE p.tenant_id=? AND p.is_active=1 ORDER BY p.name`).all(c.tenantId) as any[];
    return rows.map((r) => ({ ...r, available_pcs: r.on_hand_pcs - r.reserved_pcs, waiting_pcs: Math.max(0, r.open_demand_pcs - r.reserved_pcs) }));
  });

  /** A count on the shelf that does not match the book. Needs a reason. */
  app.post("/api/stock/adjust", async (req, reply) => {
    const c = ctxOf(req); need(c, "stock.adjust");
    const b = z.object({ product_id: z.string(), counted_pcs: z.number().int().min(0).max(5_000_000), reason: z.string().min(3).max(200) }).parse(req.body);
    if (!c.db.prepare("SELECT 1 FROM product WHERE id=? AND tenant_id=?").get(b.product_id, c.tenantId)) throw notFound("Product not found");
    const diff = b.counted_pcs - onHand(c, b.product_id);
    if (diff === 0) return { changed: 0 };
    const id = uid();
    c.db.transaction(() => {
      postMovement(c, { warehouseId: defaultWarehouse(c), productId: b.product_id, batchId: ensureBatch(c, b.product_id), bucket: "Saleable", type: "CountAdjust", qty: diff, sourceType: "count", sourceId: id, key: `count:${id}` });
      audit(c, "stock.count_adjust", "product", b.product_id, { on_hand_pcs: b.counted_pcs - diff }, { counted_pcs: b.counted_pcs }, b.reason);
    })();
    allocateOpenOrders(c);
    reply.status(201); return { changed: diff };
  });
}
