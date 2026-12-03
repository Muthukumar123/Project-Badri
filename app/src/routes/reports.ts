import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ApiError, can, ctxOf, forbidden, need, type Ctx } from "../core.js";
import { addDays, todayIST, type Db } from "../db.js";
import { beatScope, inClause } from "../scope.js";
import { inr, notify } from "../notify.js";


type Kind = "text" | "money" | "int" | "date";
interface Col { key: string; label: string; ta: string; kind: Kind }
interface Out { columns: Col[]; rows: Record<string, unknown>[] }
interface Filters { from: string; to: string; beat_id?: string; days: number; scope: string[] | null; own?: string }
interface Def { code: string; title: string; ta: string; group: "Sales" | "Money" | "Stock" | "Buying"; run: (db: Db, tenantId: string, f: Filters) => Out; ownOk?: boolean }

const C = (key: string, label: string, ta: string, kind: Kind = "text"): Col => ({ key, label, ta, kind });
const scopeSql = (f: Filters, col: string, args: unknown[]) => { if (!f.scope) return ""; args.push(...f.scope); return ` AND ${col} IN (${inClause(f.scope)})`; };

const DEFS: Def[] = [
  { code: "sales_by_shop", title: "Sales by shop", ta: "கடை வாரியாக விற்பனை", group: "Sales", ownOk: true,
    run(db, t, f) {
      const a: unknown[] = [t, f.from, f.to]; let w = scopeSql(f, "i.beat_id", a); if (f.beat_id) { w += " AND i.beat_id=?"; a.push(f.beat_id); } if (f.own) { w += " AND i.salesman_id=?"; a.push(f.own); }
      return { columns: [C("shop", "Shop", "கடை"), C("village", "Village", "ஊர்"), C("bills", "Bills", "பில்கள்", "int"), C("total_paise", "Sales", "விற்பனை", "money")],
        rows: db.prepare(`SELECT r.name shop, r.village, COUNT(*) bills, SUM(i.total_paise) total_paise FROM sales_invoice i JOIN retailer r ON r.id=i.retailer_id
                          WHERE i.tenant_id=? AND i.status<>'Cancelled' AND i.origin='Billing' AND i.bill_date BETWEEN ? AND ?${w} GROUP BY r.id ORDER BY total_paise DESC`).all(...a) as any[] };
    } },
  { code: "sales_by_beat", title: "Sales by beat", ta: "தெரு வாரியாக விற்பனை", group: "Sales",
    run(db, t, f) {
      const a: unknown[] = [t, f.from, f.to]; const w = scopeSql(f, "i.beat_id", a);
      return { columns: [C("beat", "Beat", "தெரு"), C("shops", "Shops billed", "கடைகள்", "int"), C("bills", "Bills", "பில்கள்", "int"), C("total_paise", "Sales", "விற்பனை", "money")],
        rows: db.prepare(`SELECT COALESCE(b.name,'(no beat)') beat, COUNT(DISTINCT i.retailer_id) shops, COUNT(*) bills, SUM(i.total_paise) total_paise FROM sales_invoice i LEFT JOIN beat b ON b.id=i.beat_id
                          WHERE i.tenant_id=? AND i.status<>'Cancelled' AND i.origin='Billing' AND i.bill_date BETWEEN ? AND ?${w} GROUP BY i.beat_id ORDER BY total_paise DESC`).all(...a) as any[] };
    } },
  { code: "sales_by_salesman", title: "Sales by salesman", ta: "விற்பனையாளர் வாரியாக", group: "Sales",
    run(db, t, f) {
      const a: unknown[] = [t, f.from, f.to]; const w = scopeSql(f, "i.beat_id", a);
      return { columns: [C("salesman", "Salesman", "விற்பனையாளர்"), C("bills", "Bills", "பில்கள்", "int"), C("total_paise", "Sales", "விற்பனை", "money")],
        rows: db.prepare(`SELECT COALESCE(u.display_name,'(office)') salesman, COUNT(*) bills, SUM(i.total_paise) total_paise FROM sales_invoice i LEFT JOIN app_user u ON u.id=i.salesman_id
                          WHERE i.tenant_id=? AND i.status<>'Cancelled' AND i.origin='Billing' AND i.bill_date BETWEEN ? AND ?${w} GROUP BY i.salesman_id ORDER BY total_paise DESC`).all(...a) as any[] };
    } },
  { code: "sales_by_product", title: "Sales by product", ta: "பொருள் வாரியாக விற்பனை", group: "Sales",
    run(db, t, f) {
      const a: unknown[] = [t, f.from, f.to]; const w = scopeSql(f, "i.beat_id", a);
      return { columns: [C("sku", "Code", "குறியீடு"), C("product", "Product", "பொருள்"), C("pcs", "Pieces", "எண்ணிக்கை", "int"), C("value_paise", "Value (before tax)", "மதிப்பு", "money")],
        rows: db.prepare(`SELECT p.sku_code sku, p.name product, SUM(l.qty_pcs) pcs, SUM(l.taxable_paise) value_paise FROM sales_invoice_line l JOIN sales_invoice i ON i.id=l.invoice_id JOIN product p ON p.id=l.product_id
                          WHERE i.tenant_id=? AND i.status<>'Cancelled' AND i.origin='Billing' AND i.bill_date BETWEEN ? AND ?${w} GROUP BY p.id ORDER BY value_paise DESC`).all(...a) as any[] };
    } },
  { code: "gst_summary", title: "GST on sales, by rate", ta: "ஜிஎஸ்டி சுருக்கம்", group: "Sales",
    run(db, t, f) {
      return { columns: [C("rate", "GST rate %", "வரி %"), C("taxable_paise", "Taxable value", "வரிக்குட்பட்ட மதிப்பு", "money"), C("tax_paise", "GST", "ஜிஎஸ்டி", "money")],
        rows: db.prepare(`SELECT ROUND(l.gst_rate_bp/100.0,2) rate, SUM(l.taxable_paise) taxable_paise, SUM(l.tax_paise) tax_paise FROM sales_invoice_line l JOIN sales_invoice i ON i.id=l.invoice_id
                          WHERE i.tenant_id=? AND i.status<>'Cancelled' AND i.bill_date BETWEEN ? AND ? GROUP BY l.gst_rate_bp ORDER BY l.gst_rate_bp`).all(t, f.from, f.to) as any[] };
    } },
  { code: "dues_aging", title: "Who owes, by age", ta: "பாக்கி வயது வாரியாக", group: "Money",
    run(db, t, f) {
      const a: unknown[] = [todayIST(), t]; let w = scopeSql(f, "r.beat_id", a); if (f.beat_id) { w += " AND r.beat_id=?"; a.push(f.beat_id); }
      return { columns: [C("shop", "Shop", "கடை"), C("village", "Village", "ஊர்"), C("current", "Not yet due", "இன்னும் காலம் உள்ளது", "money"), C("d1_30", "1-30 days late", "1-30 நாள்", "money"), C("d31_60", "31-60 days", "31-60 நாள்", "money"), C("d61", "Over 60 days", "60+ நாள்", "money"), C("total_paise", "Owes", "மொத்த பாக்கி", "money")],
        rows: db.prepare(`SELECT r.name shop, r.village,
                            SUM(CASE WHEN d<=0 THEN b ELSE 0 END) current, SUM(CASE WHEN d BETWEEN 1 AND 30 THEN b ELSE 0 END) d1_30, SUM(CASE WHEN d BETWEEN 31 AND 60 THEN b ELSE 0 END) d31_60, SUM(CASE WHEN d>60 THEN b ELSE 0 END) d61, SUM(b) total_paise
                          FROM (SELECT v.retailer_id, v.balance_paise b, CAST(julianday(?) - julianday(v.due_date) AS INTEGER) d, v.tenant_id FROM v_invoice_balance v WHERE v.tenant_id=? AND v.balance_paise>0) x
                          JOIN retailer r ON r.id=x.retailer_id WHERE 1=1${w} GROUP BY r.id ORDER BY total_paise DESC`).all(...[a[0], a[1], ...a.slice(2)]) as any[] };
    } },
  { code: "collections_by_mode", title: "Money collected, by mode", ta: "வசூல் முறை வாரியாக", group: "Money", ownOk: true,
    run(db, t, f) {
      const a: unknown[] = [t, f.from, f.to]; let w = scopeSql(f, "r.beat_id", a); if (f.own) { w += " AND r.collected_by=?"; a.push(f.own); }
      return { columns: [C("mode", "Mode", "முறை"), C("count", "Receipts", "ரசீதுகள்", "int"), C("total_paise", "Amount", "தொகை", "money")],
        rows: db.prepare(`SELECT r.mode, COUNT(*) count, SUM(r.amount_paise) total_paise FROM receipt r WHERE r.tenant_id=? AND r.status NOT IN ('Cancelled','Reversed','Failed') AND r.business_date BETWEEN ? AND ?${w} GROUP BY r.mode ORDER BY total_paise DESC`).all(...a) as any[] };
    } },
  { code: "collections_by_staff", title: "Money collected, by person", ta: "வசூல் நபர் வாரியாக", group: "Money",
    run(db, t, f) {
      const a: unknown[] = [t, f.from, f.to]; const w = scopeSql(f, "r.beat_id", a);
      return { columns: [C("person", "Person", "நபர்"), C("count", "Receipts", "ரசீதுகள்", "int"), C("cleared_paise", "In the books", "கணக்கில்", "money"), C("total_paise", "Taken", "வசூல்", "money")],
        rows: db.prepare(`SELECT u.display_name person, COUNT(*) count, SUM(CASE WHEN r.status='Cleared' THEN r.amount_paise ELSE 0 END) cleared_paise, SUM(r.amount_paise) total_paise FROM receipt r JOIN app_user u ON u.id=r.collected_by
                          WHERE r.tenant_id=? AND r.status NOT IN ('Cancelled','Reversed','Failed') AND r.business_date BETWEEN ? AND ?${w} GROUP BY r.collected_by ORDER BY total_paise DESC`).all(...a) as any[] };
    } },
  { code: "shop_disputes", title: "Shops that said no", ta: "கடைகள் மறுத்தவை", group: "Money",
    run(db, t, f) {
      return { columns: [C("date", "Date", "தேதி", "date"), C("shop", "Shop", "கடை"), C("what", "About", "எதைப் பற்றி"), C("amount_paise", "Amount", "தொகை", "money"), C("note", "What the shop said", "கடை கூறியது")],
        rows: db.prepare(`SELECT substr(s.created_at,1,10) date, r.name shop, CASE s.kind WHEN 'Delivery' THEN 'Delivery of bill ' || COALESCE(i.bill_no,'') ELSE 'Payment ' || COALESCE(rc.receipt_no,'') END what,
                            COALESCE(rc.amount_paise, i.total_paise) amount_paise, s.note FROM shop_confirmation s JOIN retailer r ON r.id=s.retailer_id LEFT JOIN sales_invoice i ON i.id=s.invoice_id LEFT JOIN receipt rc ON rc.id=s.receipt_id
                          WHERE s.tenant_id=? AND s.agreed=0 AND substr(s.created_at,1,10) BETWEEN ? AND ? ORDER BY s.created_at DESC`).all(t, f.from, f.to) as any[] };
    } },
  { code: "stock_on_hand", title: "Stock on hand", ta: "கையிருப்பு", group: "Stock",
    run(db, t) {
      return { columns: [C("sku", "Code", "குறியீடு"), C("product", "Product", "பொருள்"), C("on_hand", "Good pieces", "நல்ல எண்ணிக்கை", "int"), C("damaged", "Damaged", "சேதம்", "int")],
        rows: db.prepare(`SELECT p.sku_code sku, p.name product, COALESCE(SUM(CASE WHEN s.bucket='Saleable' THEN s.qty_pcs END),0) on_hand, COALESCE(SUM(CASE WHEN s.bucket='Damaged' THEN s.qty_pcs END),0) damaged
                          FROM product p LEFT JOIN v_stock_on_hand s ON s.product_id=p.id AND s.tenant_id=p.tenant_id WHERE p.tenant_id=? AND p.is_active=1 GROUP BY p.id ORDER BY p.sku_code`).all(t) as any[] };
    } },
  { code: "near_expiry", title: "Expiring soon", ta: "காலாவதியாகப் போகிறவை", group: "Stock",
    run(db, t, f) { return { columns: [C("product", "Product", "பொருள்"), C("batch_no", "Batch", "பேட்ச்"), C("expiry_date", "Expires", "காலாவதி", "date"), C("days_left", "Days left", "மீதி நாள்", "int"), C("pcs", "Pieces left", "மீதி எண்ணிக்கை", "int")], rows: expiring(db, t, f.days) }; } },
  { code: "purchases_by_supplier", title: "Bought, by supplier", ta: "கொள்முதல் சப்ளையர் வாரியாக", group: "Buying",
    run(db, t, f) {
      return { columns: [C("supplier", "Supplier", "சப்ளையர்"), C("bills", "Bills", "பில்கள்", "int"), C("total_paise", "Bought", "கொள்முதல்", "money")],
        rows: db.prepare(`SELECT s.name supplier, COUNT(*) bills, SUM(p.total_paise) total_paise FROM purchase_invoice p JOIN supplier s ON s.id=p.supplier_id
                          WHERE p.tenant_id=? AND p.status NOT IN ('Rejected') AND p.invoice_date BETWEEN ? AND ? GROUP BY s.id ORDER BY total_paise DESC`).all(t, f.from, f.to) as any[] };
    } },
];

/** Batches that still have stock and expire within `days` (or already have). */
export function expiring(db: Db, tenantId: string, days: number) {
  const today = todayIST();
  return db.prepare(`SELECT p.name product, b.batch_no, b.expiry_date, CAST(julianday(b.expiry_date) - julianday(?) AS INTEGER) days_left, SUM(s.qty_pcs) pcs
                     FROM v_stock_on_hand s JOIN stock_batch b ON b.id=s.batch_id JOIN product p ON p.id=s.product_id
                     WHERE s.tenant_id=? AND s.bucket='Saleable' AND b.expiry_date IS NOT NULL AND b.expiry_date<=? GROUP BY b.id HAVING pcs>0 ORDER BY b.expiry_date`).all(today, tenantId, addDays(today, days)) as any[];
}

/** Once a day, tell each owner what is about to expire. The same message is never queued twice for one day. */
export function expiryAlerts(db: Db, days = 60) {
  const today = todayIST();
  for (const t of db.prepare("SELECT id FROM tenant WHERE status='Active'").all() as { id: string }[]) {
    const rows = expiring(db, t.id, days); if (!rows.length) continue;
    const list = rows.slice(0, 5).map((r) => `${r.product} (${r.days_left < 0 ? "expired" : r.days_left + "d"})`).join(", ") + (rows.length > 5 ? ` +${rows.length - 5} more` : "");
    notify(db, t.id, "expiry_alert", `expiry:${today}`, { count: String(rows.length), days: String(days), list }, { owners: true }, "Email");
  }
}

export function reportRoutes(app: FastifyInstance) {
  /** The owner's first screen: today in numbers, what is waiting for a decision, and what needs a look. */
  app.get("/api/dashboard", async (req) => {
    const c = ctxOf(req); need(c, "report.view");
    const t = c.tenantId, today = todayIST(), n = (sql: string, ...a: unknown[]) => ((c.db.prepare(sql).get(t, ...a) as any)?.n ?? 0) as number;
    const sales = c.db.prepare("SELECT COALESCE(SUM(total_paise),0) paise, COUNT(*) bills FROM sales_invoice WHERE tenant_id=? AND bill_date=? AND status<>'Cancelled'").get(t, today) as any;
    const collected = c.db.prepare("SELECT COALESCE(SUM(amount_paise),0) paise, COALESCE(SUM(CASE WHEN mode='Cash' THEN amount_paise ELSE 0 END),0) cash FROM receipt WHERE tenant_id=? AND business_date=? AND status NOT IN ('Failed','Cancelled','Reversed')").get(t, today) as any;
    const dues = c.db.prepare("SELECT COALESCE(SUM(balance_paise),0) total, COALESCE(SUM(CASE WHEN due_date<? THEN balance_paise ELSE 0 END),0) overdue, COUNT(DISTINCT CASE WHEN due_date<? THEN retailer_id END) overdue_shops FROM v_invoice_balance WHERE tenant_id=? AND balance_paise>0").get(today, today, t) as any;
    const week = c.db.prepare("SELECT bill_date d, SUM(total_paise) paise FROM sales_invoice WHERE tenant_id=? AND bill_date>? AND status<>'Cancelled' GROUP BY bill_date ORDER BY bill_date").all(t, addDays(today, -7)) as any[];
    const weekSales = c.db.prepare("SELECT COALESCE(SUM(total_paise),0) paise, COUNT(*) bills FROM sales_invoice WHERE tenant_id=? AND bill_date>? AND status<>'Cancelled'").get(t, addDays(today, -7)) as any;
    const weekCollected = c.db.prepare("SELECT COALESCE(SUM(amount_paise),0) paise FROM receipt WHERE tenant_id=? AND business_date>? AND status NOT IN ('Failed','Cancelled','Reversed')").get(t, addDays(today, -7)) as any;
    return {
      today, sales_paise: sales.paise, bills: sales.bills, collected_paise: collected.paise, collected_cash_paise: collected.cash,
      dues_paise: dues.total, overdue_paise: dues.overdue, overdue_shops: dues.overdue_shops,
      week_sales_paise: weekSales.paise, week_bills: weekSales.bills, week_collected_paise: weekCollected.paise,
      waiting: {
        new_orders: n("SELECT COUNT(*) n FROM sales_order WHERE tenant_id=? AND status='New'"),
        handovers: n("SELECT COUNT(*) n FROM cash_handover WHERE tenant_id=? AND status='Submitted'"),
        credit_notes: n("SELECT COUNT(*) n FROM credit_note WHERE tenant_id=? AND status='Draft'"),
        upi_to_check: n("SELECT COUNT(*) n FROM receipt WHERE tenant_id=? AND mode='Upi' AND status='Captured'"),
        shop_complaints: n("SELECT COUNT(*) n FROM shop_confirmation WHERE tenant_id=? AND agreed=0 AND created_at>=?", addDays(today, -7)),
      },
      expiring_30: expiring(c.db, t, 30).length, week,
    };
  });

  /** Extended dashboard data: collection-mode split, ageing summary, 30-day trend. */
  app.get("/api/dashboard/charts", async (req) => {
    const c = ctxOf(req); need(c, "report.view");
    const t = c.tenantId, today = todayIST();

    // Collection mode donut
    const modes = c.db.prepare(`SELECT mode, COUNT(*) count, SUM(amount_paise) total_paise FROM receipt
      WHERE tenant_id=? AND status NOT IN ('Failed','Cancelled','Reversed') AND business_date BETWEEN ? AND ?
      GROUP BY mode ORDER BY total_paise DESC`).all(t, addDays(today, -29), today) as { mode: string; count: number; total_paise: number }[];

    // Ageing summary buckets
    const ageing = c.db.prepare(`SELECT
        SUM(CASE WHEN d<=0 THEN b ELSE 0 END) current_paise,
        SUM(CASE WHEN d BETWEEN 1 AND 30 THEN b ELSE 0 END) d1_30_paise,
        SUM(CASE WHEN d BETWEEN 31 AND 60 THEN b ELSE 0 END) d31_60_paise,
        SUM(CASE WHEN d>60 THEN b ELSE 0 END) d61_paise
      FROM (SELECT balance_paise b, CAST(julianday(?)-julianday(due_date) AS INTEGER) d
            FROM v_invoice_balance WHERE tenant_id=? AND balance_paise>0)`).get(today, t) as any ?? {};

    // 30-day sales trend
    const trend30 = c.db.prepare(`SELECT bill_date d, SUM(total_paise) paise FROM sales_invoice
      WHERE tenant_id=? AND bill_date>? AND status<>'Cancelled'
      GROUP BY bill_date ORDER BY bill_date`).all(t, addDays(today, -30)) as { d: string; paise: number }[];

    return {
      collection_modes: modes,
      ageing: {
        current: ageing.current_paise ?? 0,
        d1_30: ageing.d1_30_paise ?? 0,
        d31_60: ageing.d31_60_paise ?? 0,
        d61: ageing.d61_paise ?? 0,
      },
      trend30,
    };
  });

  /** Shop locations for the map view. */
  app.get("/api/shops/map", async (req) => {
    const c = ctxOf(req); need(c, "report.view");
    const q = req.query as { beat_id?: string };
    const args: unknown[] = [c.tenantId]; let w = "";
    const scope = beatScope(c, todayIST());
    if (scope) { w += ` AND r.beat_id IN (${inClause(scope)})`; args.push(...scope); }
    if (q.beat_id) { w += " AND r.beat_id=?"; args.push(q.beat_id); }
    return c.db.prepare(`SELECT r.id, r.name, r.name_ta, r.village, r.latitude lat, r.longitude lng,
      COALESCE((SELECT SUM(balance_paise) FROM v_invoice_balance WHERE retailer_id=r.id AND tenant_id=r.tenant_id AND balance_paise>0),0) balance_paise
      FROM retailer r WHERE r.tenant_id=? AND r.status='Active'${w} ORDER BY r.beat_seq, r.name`).all(...args);
  });

  /** Delivery route stops for a given date and optionally a salesman. */
  app.get("/api/delivery/route", async (req) => {
    const c = ctxOf(req); need(c, "visit.read");
    const q = req.query as { date?: string; salesman_id?: string };
    const today = todayIST();
    const date = q.date ?? today;
    const args: unknown[] = [c.tenantId, date]; let w = "";
    const scope = beatScope(c, date);
    if (scope) { w += ` AND r.beat_id IN (${inClause(scope)}) AND v.assigned_to=?`; args.push(...scope, c.userId); }
    if (q.salesman_id) { w += " AND v.assigned_to=?"; args.push(q.salesman_id); }
    return c.db.prepare(`SELECT v.id, r.name, r.name_ta, r.village, r.latitude lat, r.longitude lng,
      COALESCE(v.seq, 999) sequence, v.status
      FROM retailer_visit v JOIN retailer r ON r.id=v.retailer_id
      WHERE v.tenant_id=? AND v.visit_date=?${w} ORDER BY v.seq, r.name`).all(...args);
  });

  const visible = (c: Ctx) => DEFS.filter((d) => can(c, "report.view") || (d.ownOk && can(c, "report.own_only")));
  app.get("/api/reports", async (req) => { const c = ctxOf(req); return visible(c).map(({ code, title, ta, group }) => ({ code, title, ta, group })); });

  app.get("/api/reports/:code", async (req, reply) => {
    const c = ctxOf(req); const { code } = req.params as { code: string };
    const d = DEFS.find((x) => x.code === code); if (!d) throw new ApiError(404, "not_found", "No such report");
    const seeAll = can(c, "report.view");
    if (!seeAll && !(d.ownOk && can(c, "report.own_only"))) throw forbidden();
    const today = todayIST();
    const q = z.object({ from: z.string().regex(/^\d{4}-\d\d-\d\d$/).default(addDays(today, -29)), to: z.string().regex(/^\d{4}-\d\d-\d\d$/).default(today), beat_id: z.string().optional(), days: z.coerce.number().int().min(1).max(365).default(60), format: z.enum(["json", "csv"]).default("json") }).parse(req.query);
    const f: Filters = { from: q.from, to: q.to, beat_id: q.beat_id, days: q.days, scope: seeAll ? beatScope(c, today) : [], own: seeAll ? undefined : c.userId };
    if (!seeAll) f.scope = null;
    const out = d.run(c.db, c.tenantId, f);
    if (q.format === "csv") {
      need(c, "report.export");
      const esc = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const money = (col: Col, v: unknown) => col.kind === "money" ? (Number(v ?? 0) / 100).toFixed(2) : v;
      reply.header("content-type", "text/csv; charset=utf-8").header("content-disposition", `attachment; filename="${d.code}-${q.from}-${q.to}.csv"`);
      return "﻿" + [out.columns.map((x) => esc(x.label)).join(","), ...out.rows.map((r) => out.columns.map((x) => esc(money(x, r[x.key]))).join(","))].join("\n");
    }
    const totals: Record<string, number> = {}; for (const col of out.columns) if (col.kind === "money" || (col.kind === "int" && ["bills", "pcs", "count", "shops"].includes(col.key))) totals[col.key] = out.rows.reduce((s, r) => s + Number(r[col.key] ?? 0), 0);
    return { code: d.code, title: d.title, ta: d.ta, from: q.from, to: q.to, columns: out.columns, rows: out.rows, totals, inr_total: totals.total_paise != null ? inr(totals.total_paise) : null };
  });
}

