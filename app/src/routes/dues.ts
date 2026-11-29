import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ctxOf, need, notFound, can } from "../core.js";
import { todayIST } from "../db.js";
import { assertRetailerInScope, beatScope, inClause } from "../scope.js";

const date = z.string().regex(/^\d{4}-\d\d-\d\d$/);

export function dueRoutes(app: FastifyInstance) {
  // One shop: what it owes, bill by bill, oldest first, and what is received but not yet cleared
  app.get("/api/retailers/:id/dues", async (req) => {
    const c = ctxOf(req); need(c, "dues.read");
    const { id } = req.params as { id: string };
    const today = todayIST();
    assertRetailerInScope(c, id, today);
    const bills = c.db.prepare(`SELECT invoice_id, bill_no, bill_date, due_date, total_paise, balance_paise, CAST(julianday(?) - julianday(due_date) AS INTEGER) AS days_overdue
                                FROM v_invoice_balance WHERE tenant_id=? AND retailer_id=? AND balance_paise>0 ORDER BY due_date, bill_date`).all(today, c.tenantId, id) as any[];
    const bal = c.db.prepare("SELECT balance_paise, pending_paise FROM v_retailer_balance WHERE tenant_id=? AND retailer_id=?").get(c.tenantId, id) as any;
    const unallocated = c.db.prepare("SELECT COALESCE(SUM(amount_paise),0) s FROM ar_entry WHERE tenant_id=? AND retailer_id=? AND invoice_id IS NULL").get(c.tenantId, id) as any;
    const buckets = { current: 0, d1_30: 0, d31_60: 0, d61_plus: 0 };
    for (const b of bills) { const d = b.days_overdue; if (d <= 0) buckets.current += b.balance_paise; else if (d <= 30) buckets.d1_30 += b.balance_paise; else if (d <= 60) buckets.d31_60 += b.balance_paise; else buckets.d61_plus += b.balance_paise; }
    return { retailer_id: id, balance_paise: bal.balance_paise, received_not_cleared_paise: bal.pending_paise, advance_or_unallocated_paise: Math.min(unallocated.s, 0), bills, buckets };
  });

  // Everyone who owes on a beat (or all beats for the office)
  app.get("/api/dues", async (req) => {
    const c = ctxOf(req); need(c, "dues.read");
    const q = z.object({ beat_id: z.string().optional(), min_paise: z.coerce.number().int().min(0).default(1), limit: z.coerce.number().int().min(1).max(500).default(200), as_of: date.optional() }).parse(req.query);
    const sc = beatScope(c, q.as_of ?? todayIST());
    const where = ["b.tenant_id=?", "b.balance_paise>=?"]; const args: any[] = [c.tenantId, q.min_paise];
    if (sc) { where.push(`b.beat_id IN (${inClause(sc)})`); args.push(...sc); }
    if (q.beat_id) { where.push("b.beat_id=?"); args.push(q.beat_id); }
    return c.db.prepare(`SELECT b.retailer_id, b.code, b.name, r.name_ta, r.village, r.beat_id, b.balance_paise, b.pending_paise,
                                (SELECT MIN(i.due_date) FROM v_invoice_balance i WHERE i.tenant_id=b.tenant_id AND i.retailer_id=b.retailer_id AND i.balance_paise>0) AS oldest_due
                         FROM v_retailer_balance b JOIN retailer r ON r.id=b.retailer_id WHERE ${where.join(" AND ")} ORDER BY b.balance_paise DESC LIMIT ?`).all(...args, q.limit);
  });

  // The owner's day: every shop grouped, with totals by money mode and status
  app.get("/api/day", async (req) => {
    const c = ctxOf(req); need(c, "receipt.read_all");
    const q = z.object({ date: date.optional() }).parse(req.query);
    const d = q.date ?? todayIST();
    const totals = c.db.prepare("SELECT mode, status, COUNT(*) n, SUM(amount_paise) paise FROM receipt WHERE tenant_id=? AND business_date=? GROUP BY mode, status").all(c.tenantId, d);
    const shops = c.db.prepare(`SELECT v.visit_id, v.retailer_id, r.name, r.name_ta, v.status, v.order_count, v.ordered_paise, v.billed_paise, v.collected_paise, v.cleared_paise, v.shop_balance_paise
                                FROM v_visit_summary v JOIN retailer r ON r.id=v.retailer_id WHERE v.tenant_id=? AND v.visit_date=? ORDER BY r.name`).all(c.tenantId, d);
    const handovers = c.db.prepare("SELECT status, COUNT(*) n, SUM(counted_paise) counted FROM cash_handover WHERE tenant_id=? AND business_date=? GROUP BY status").all(c.tenantId, d);
    return { date: d, totals, shops, handovers };
  });
}
export { can, notFound };
