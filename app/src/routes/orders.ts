import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, bad, can, conflict, ctxOf, forbidden, need, nextNumber, notFound, policy, withIdempotency, type Ctx } from "../core.js";
import { addDays, fiscalYear, todayIST, uid } from "../db.js";
import { allocateOpenOrders } from "../orders.js";
import { ensureVisit } from "../ledger.js";
import { beatScope, assertRetailerInScope, inClause } from "../scope.js";
import { issueInvoice } from "./money.js";
import { inr, notify, shopBalance, shopName } from "../notify.js";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function needAny(c: Ctx, perms: string[]) { if (!perms.some((p) => can(c, p))) throw forbidden(); }

/** One order with each line's asked, set-aside, packed and still-waiting pieces. */
function orderView(c: Ctx, id: string) {
  const o = c.db.prepare(`SELECT o.id, o.order_no, o.status, o.order_date, o.delivery_date, o.channel, o.note, o.retailer_id, r.name retailer_name, r.name_ta retailer_name_ta, r.village, o.beat_id, b.name beat_name, u.display_name taken_by_name
                          FROM sales_order o JOIN retailer r ON r.id=o.retailer_id LEFT JOIN beat b ON b.id=o.beat_id LEFT JOIN app_user u ON u.id=o.taken_by WHERE o.id=? AND o.tenant_id=?`).get(id, c.tenantId) as any;
  if (!o) throw notFound("Order not found");
  const lines = c.db.prepare(`SELECT l.id, l.line_no, l.product_id, p.name product_name, p.name_ta product_name_ta, l.qty_pcs, l.picked_pcs, l.rate_paise, l.short_reason,
                                     COALESCE((SELECT SUM(qty_pcs) FROM stock_reservation s WHERE s.order_line_id=l.id AND s.status='Active'),0) reserved_pcs
                              FROM sales_order_line l JOIN product p ON p.id=l.product_id WHERE l.order_id=? AND l.tenant_id=? ORDER BY l.line_no`).all(id, c.tenantId) as any[];
  return { ...o, lines: lines.map((l) => ({ ...l, waiting_pcs: l.qty_pcs - l.picked_pcs - l.reserved_pcs })) };
}

/** Shops ask for goods; the godown sets stock aside oldest-order-first; the packer packs what is set aside and that makes the bill. */
export function orderRoutes(app: FastifyInstance) {
  // What this shop paid last time for each item, to fill the rate when ordering again.
  app.get("/api/retailers/:id/last-rates", async (req) => {
    const c = ctxOf(req); needAny(c, ["order.create", "invoice.create"]); const { id } = req.params as { id: string };
    assertRetailerInScope(c, id, todayIST());
    const rows = c.db.prepare(`SELECT l.product_id, l.rate_paise FROM sales_invoice_line l JOIN sales_invoice i ON i.id=l.invoice_id
                               WHERE l.tenant_id=? AND i.retailer_id=? AND i.status<>'Cancelled' ORDER BY i.bill_date, i.created_at`).all(c.tenantId, id) as { product_id: string; rate_paise: number }[];
    const m: Record<string, number> = {}; for (const r of rows) m[r.product_id] = r.rate_paise;   // later bills overwrite earlier ones
    return m;
  });

  app.post("/api/orders", async (req, reply) => {
    const c = ctxOf(req); need(c, "order.create");
    const b = z.object({
      retailer_id: z.string(), delivery_date: date.optional(), channel: z.enum(["Salesman", "Phone", "WhatsApp", "Office"]).optional(), note: z.string().max(300).optional(),
      lines: z.array(z.object({ product_id: z.string(), qty_pcs: z.number().int().min(1).max(100000), rate_paise: z.number().int().min(0).max(10_000_000) })).min(1).max(100),
    }).parse(req.body);
    const today = todayIST();
    const out = withIdempotency(c, req.headers["idempotency-key"] as string | undefined, b, () => {
      const r = assertRetailerInScope(c, b.retailer_id, today);
      if (r.status !== "Active") throw conflict("shop_blocked", `This shop is ${r.status}`);
      const ids = new Set<string>();
      for (const [i, l] of b.lines.entries()) {
        if (ids.has(l.product_id)) throw bad("dup_line", `Line ${i + 1}: this item is already on the order. Add the numbers together`); ids.add(l.product_id);
        const p = c.db.prepare("SELECT is_active FROM product WHERE id=? AND tenant_id=?").get(l.product_id, c.tenantId) as any;
        if (!p || !p.is_active) throw bad("bad_product", `Line ${i + 1}: product not found or inactive`);
      }
      const id = uid(), auto = policy(c, "order_auto_confirm", "1") === "1" || can(c, "order.confirm");
      c.db.transaction(() => {
        const visit = ensureVisit(c, r.id, today, r.beat_id);
        const no = nextNumber(c, "ORDER", fiscalYear(today), "ORD");
        c.db.prepare("INSERT INTO sales_order (id, tenant_id, order_no, retailer_id, visit_id, beat_id, order_date, delivery_date, channel, status, taken_by, note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
          .run(id, c.tenantId, no, r.id, visit, r.beat_id, today, b.delivery_date ?? addDays(today, 1), b.channel ?? (c.roles.includes("Salesman") ? "Salesman" : "Office"), auto ? "Confirmed" : "New", c.userId, b.note ?? null);
        b.lines.forEach((l, i) => c.db.prepare("INSERT INTO sales_order_line (id, tenant_id, order_id, line_no, product_id, qty_pcs, rate_paise) VALUES (?,?,?,?,?,?,?)").run(uid(), c.tenantId, id, i + 1, l.product_id, l.qty_pcs, l.rate_paise));
        audit(c, "order.created", "sales_order", id, null, { no, retailer_id: r.id, lines: b.lines.length });
        allocateOpenOrders(c);
      })();
      return { status: 201, body: orderView(c, id) };
    });
    reply.status(out.status); return out.body;
  });

  app.get("/api/orders", async (req) => {
    const c = ctxOf(req); needAny(c, ["order.create", "order.pick", "order.confirm", "order.confirm_own", "stock.read"]);
    const q = z.object({ status: z.enum(["open", "all"]).default("open"), retailer_id: z.string().optional(), limit: z.coerce.number().int().min(1).max(200).default(60) }).parse(req.query);
    const where = ["o.tenant_id=?"]; const args: any[] = [c.tenantId];
    if (q.status === "open") where.push("o.status IN ('New','Confirmed','Picking','Packed')");
    if (q.retailer_id) { where.push("o.retailer_id=?"); args.push(q.retailer_id); }
    if (!can(c, "order.pick") && !can(c, "stock.read")) { const sc = beatScope(c, todayIST()); if (sc) { where.push(`o.beat_id IN (${inClause(sc)})`); args.push(...sc); } }
    const ids = c.db.prepare(`SELECT o.id FROM sales_order o WHERE ${where.join(" AND ")} ORDER BY o.order_date, o.created_at LIMIT ?`).all(...args, q.limit) as { id: string }[];
    return ids.map((x) => orderView(c, x.id));
  });

  app.post("/api/orders/:id/confirm", async (req) => {
    const c = ctxOf(req); const { id } = req.params as { id: string };
    const o = c.db.prepare("SELECT status, beat_id FROM sales_order WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!o) throw notFound("Order not found");
    if (!can(c, "order.confirm")) {   // a salesman may confirm only orders of shops on his own beats
      need(c, "order.confirm_own"); const sc = beatScope(c, todayIST());
      if (!sc || !o.beat_id || !sc.includes(o.beat_id)) throw forbidden("This shop is not on your route");
    }
    if (o.status !== "New") throw conflict("bad_state", `Order is ${o.status}`);
    c.db.transaction(() => { c.db.prepare("UPDATE sales_order SET status='Confirmed' WHERE id=?").run(id); audit(c, "order.confirmed", "sales_order", id, { status: "New" }, { status: "Confirmed" }); allocateOpenOrders(c); })();
    const oo = c.db.prepare("SELECT order_no, retailer_id FROM sales_order WHERE id=?").get(id) as any;
    notify(c.db, c.tenantId, "order_confirmed", id, { order_no: oo.order_no }, { retailerId: oo.retailer_id }, undefined);
    return orderView(c, id);
  });

  /** Cancels what has not been packed. Anything already billed stays billed. */
  app.post("/api/orders/:id/cancel", async (req) => {
    const c = ctxOf(req); need(c, "order.confirm"); const { id } = req.params as { id: string };
    const b = z.object({ reason: z.string().min(3).max(200) }).parse(req.body);
    const o = c.db.prepare("SELECT status FROM sales_order WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!o) throw notFound("Order not found");
    if (["Cancelled", "Delivered", "PartDelivered", "Invoiced"].includes(o.status)) throw conflict("bad_state", `Order is ${o.status}`);
    const packed = (c.db.prepare("SELECT COALESCE(SUM(picked_pcs),0) n FROM sales_order_line WHERE order_id=?").get(id) as any).n;
    if (packed > 0) throw conflict("part_packed", "Part of this order is already billed. Use 'Close the rest' instead");
    c.db.transaction(() => {
      c.db.prepare("UPDATE stock_reservation SET status='Released' WHERE tenant_id=? AND status='Active' AND order_line_id IN (SELECT id FROM sales_order_line WHERE order_id=?)").run(c.tenantId, id);
      c.db.prepare("UPDATE sales_order SET status='Cancelled' WHERE id=?").run(id);
      audit(c, "order.cancelled", "sales_order", id, { status: o.status }, { status: "Cancelled" }, b.reason);
      allocateOpenOrders(c);   // what was held for this order goes to the next one waiting
    })();
    return { ok: true };
  });

  /** The shop will not get the unfilled part. Lines are cut down to what is packed or set aside; empty lines are dropped. */
  app.post("/api/orders/:id/close-rest", async (req) => {
    const c = ctxOf(req); need(c, "order.confirm"); const { id } = req.params as { id: string };
    const b = z.object({ reason: z.string().min(3).max(100) }).parse(req.body);
    const o = orderView(c, id);
    if (!["Confirmed", "Picking"].includes(o.status)) throw conflict("bad_state", `Order is ${o.status}`);
    c.db.transaction(() => {
      for (const l of o.lines) {
        if (l.waiting_pcs <= 0) continue;
        const keep = l.picked_pcs + l.reserved_pcs;
        if (keep === 0) c.db.prepare("DELETE FROM sales_order_line WHERE id=?").run(l.id);
        else c.db.prepare("UPDATE sales_order_line SET qty_pcs=?, short_reason=? WHERE id=?").run(keep, b.reason, l.id);
      }
      const left = c.db.prepare("SELECT COUNT(*) n FROM sales_order_line WHERE order_id=?").get(id) as any;
      const packedAll = c.db.prepare("SELECT COUNT(*) n FROM sales_order_line WHERE order_id=? AND picked_pcs<qty_pcs").get(id) as any;
      c.db.prepare("UPDATE sales_order SET status=? WHERE id=?").run(left.n === 0 ? "Cancelled" : packedAll.n === 0 ? "Invoiced" : "Confirmed", id);
      audit(c, "order.rest_closed", "sales_order", id, null, { lines_cut: o.lines.filter((l: any) => l.waiting_pcs > 0).length }, b.reason);
    })();
    return orderView(c, id);
  });

  /** For the packer: what to put in each shop's bag, grouped by route. Only stock already set aside is listed. */
  app.get("/api/pack-list", async (req) => {
    const c = ctxOf(req); need(c, "order.pick");
    const ids = c.db.prepare(`SELECT DISTINCT o.id FROM sales_order o JOIN sales_order_line l ON l.order_id=o.id JOIN stock_reservation s ON s.order_line_id=l.id AND s.status='Active'
                              WHERE o.tenant_id=? AND o.status IN ('Confirmed','Picking') ORDER BY o.order_date, o.created_at`).all(c.tenantId) as { id: string }[];
    return ids.map((x) => orderView(c, x.id));
  });

  /** Packing makes the bill. Stock leaves, the shop owes, and what could not be packed stays on the order for the next delivery. */
  app.post("/api/orders/:id/pack", async (req, reply) => {
    const c = ctxOf(req); need(c, "order.pick"); const { id } = req.params as { id: string };
    const b = z.object({ lines: z.array(z.object({ line_id: z.string(), qty_pcs: z.number().int().min(1) })).optional(), credit_override_reason: z.string().min(3).max(200).optional() }).parse(req.body ?? {});
    if (b.credit_override_reason) need(c, "retailer.credit_limit");   // packing a shop that is over its limit needs the owner's word
    const o = orderView(c, id);
    if (!["Confirmed", "Picking"].includes(o.status)) throw conflict("bad_state", `Order is ${o.status}`);
    const want = new Map<string, number>(b.lines ? b.lines.map((l) => [l.line_id, l.qty_pcs]) : o.lines.filter((l: any) => l.reserved_pcs > 0).map((l: any) => [l.id, l.reserved_pcs]));
    const pack = o.lines.filter((l: any) => want.has(l.id)).map((l: any) => ({ l, q: want.get(l.id)! }));
    if (!pack.length) throw bad("nothing_to_pack", "Nothing is set aside for this order yet");
    for (const { l, q } of pack) if (q > l.reserved_pcs) throw bad("over_pack", `${l.product_name}: only ${l.reserved_pcs} pieces are set aside`);
    const taker = (c.db.prepare("SELECT taken_by FROM sales_order WHERE id=?").get(id) as any).taken_by as string;
    const salesman = (c.db.prepare("SELECT 1 FROM user_role WHERE tenant_id=? AND user_id=? AND role='Salesman'").get(c.tenantId, taker)) ? taker : null;
    const res = c.db.transaction(() => {
      const inv = issueInvoice(c, { retailer_id: o.retailer_id, order_id: id, credit_override_reason: b.credit_override_reason, lines: pack.map(({ l, q }: any) => ({ product_id: l.product_id, qty_pcs: q, free_pcs: 0, rate_paise: l.rate_paise, discount_paise: 0 })) }, { skipScope: true, salesmanId: salesman });
      for (const { l, q } of pack) {
        c.db.prepare("UPDATE sales_order_line SET picked_pcs = picked_pcs + ? WHERE id=?").run(q, l.id);
        const rv = c.db.prepare("SELECT id, qty_pcs FROM stock_reservation WHERE order_line_id=? AND status='Active'").get(l.id) as any;
        if (rv.qty_pcs === q) c.db.prepare("UPDATE stock_reservation SET status='Consumed' WHERE id=?").run(rv.id); else c.db.prepare("UPDATE stock_reservation SET qty_pcs = qty_pcs - ? WHERE id=?").run(q, rv.id);
      }
      const open = c.db.prepare("SELECT COUNT(*) n FROM sales_order_line WHERE order_id=? AND picked_pcs<qty_pcs").get(id) as any;
      c.db.prepare("UPDATE sales_order SET status=? WHERE id=?").run(open.n === 0 ? "Invoiced" : "Picking", id);
      audit(c, "order.packed", "sales_order", id, null, { invoice_id: inv.id, bill_no: inv.bill_no, lines: pack.length });
      allocateOpenOrders(c);
      return inv;
    })();
    notify(c.db, c.tenantId, "bill_created", res.id, { shop: shopName(c.db, c.tenantId, o.retailer_id), bill_no: res.bill_no, date: todayIST(), total: inr(res.total_paise), balance: shopBalance(c.db, c.tenantId, o.retailer_id) }, { retailerId: o.retailer_id });
    reply.status(201); return { invoice_id: res.id, bill_no: res.bill_no, total_paise: res.total_paise, order: orderView(c, id) };
  });
}
