import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { type Ctx, ApiError, audit, bad, can, conflict, ctxOf, need, nextNumber, notFound, policy, withIdempotency, forbidden } from "../core.js";
import { addDays, fiscalYear, nowIso, todayIST, uid } from "../db.js";
import { assertRetailerInScope, beatScope, inClause } from "../scope.js";
import { clearReceipt, ensureVisit, reverseReceipt } from "../ledger.js";
import { takeForSale, reverseSale } from "../stock.js";
import { renderInvoice } from "../invoicePrint.js";
import { renderReceipt } from "../receiptPrint.js";
import { inr, notify, shopBalance, shopName, userName } from "../notify.js";

const date = z.string().regex(/^\d{4}-\d\d-\d\d$/);

export interface InvoiceInput { retailer_id: string; bill_date?: string; lines: { product_id: string; qty_pcs: number; free_pcs: number; rate_paise: number; discount_paise: number }[]; order_id?: string; credit_override_reason?: string }
/**
 * Makes one bill: its lines, the amount the shop now owes, and the stock that leaves the godown (earliest expiry first).
 * Used by the billing screen and by packing an order. `skipScope` is for the packer, who is not on a beat.
 */
export function issueInvoice(c: Ctx, b: InvoiceInput, opts: { skipScope?: boolean; salesmanId?: string | null } = {}) {
  return c.db.transaction(() => issueInvoiceInner(c, b, opts))();   // the bill, the debt and the stock go together or not at all
}
function issueInvoiceInner(c: Ctx, b: InvoiceInput, opts: { skipScope?: boolean; salesmanId?: string | null }) {
    const billDate = b.bill_date ?? todayIST();
    if (billDate > addDays(todayIST(), 0) && !can(c, "scope.all_beats")) throw bad("future_date", "Bill date cannot be in the future");
    const r = (opts.skipScope ? c.db.prepare("SELECT id, beat_id, name, status FROM retailer WHERE id=? AND tenant_id=?").get(b.retailer_id, c.tenantId) : assertRetailerInScope(c, b.retailer_id, billDate)) as any;
    if (!r) throw notFound("Shop not found");
    if (r.status !== "Active") throw conflict("shop_blocked", `This shop is ${r.status}`);
    const full = c.db.prepare("SELECT credit_days, credit_limit_paise FROM retailer WHERE id=?").get(r.id) as any;
    let taxable = 0, tax = 0;
    const calc = b.lines.map((l, i) => {
      const p = c.db.prepare("SELECT gst_rate_bp, is_active FROM product WHERE id=? AND tenant_id=?").get(l.product_id, c.tenantId) as any;
      if (!p || !p.is_active) throw bad("bad_product", `Line ${i + 1}: product not found or inactive`);
      const t = l.qty_pcs * l.rate_paise - l.discount_paise;
      if (t < 0) throw bad("bad_discount", `Line ${i + 1}: discount is more than the line amount`);
      const x = Math.round((t * p.gst_rate_bp) / 10000);
      taxable += t; tax += x;
      return { ...l, gst_rate_bp: p.gst_rate_bp, taxable: t, tax: x };
    });
    const gross = taxable + tax;
    const round = Math.round(gross / 100) * 100 - gross;
    const fy = fiscalYear(billDate);
    const billNo = nextNumber(c, "INVOICE", fy, "INV");
    const id = uid();
    const visitId = ensureVisit(c, r.id, billDate, r.beat_id);
    c.db.prepare(`INSERT INTO sales_invoice (id, tenant_id, fiscal_year, bill_no, retailer_id, bill_date, due_date, beat_id, salesman_id, order_id, visit_id, taxable_paise, tax_paise, round_off_paise, created_by)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, c.tenantId, fy, billNo, r.id, billDate, addDays(billDate, full.credit_days), r.beat_id, opts.salesmanId !== undefined ? opts.salesmanId : c.roles.includes("Salesman") ? c.userId : null, b.order_id ?? null, visitId, taxable, tax, round, c.userId);
    calc.forEach((l, i) => {
      const lineId = uid();
      c.db.prepare(`INSERT INTO sales_invoice_line (id, tenant_id, invoice_id, line_no, product_id, qty_pcs, free_pcs, rate_paise, discount_paise, gst_rate_bp, taxable_paise, tax_paise)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(lineId, c.tenantId, id, i + 1, l.product_id, l.qty_pcs, l.free_pcs, l.rate_paise, l.discount_paise, l.gst_rate_bp, l.taxable, l.tax);
      // free pieces leave the godown too
      const taken = takeForSale(c, l.product_id, l.qty_pcs + l.free_pcs, "invoice", id, `sale:${id}:${lineId}`);
      if (taken.length === 1) c.db.prepare("UPDATE sales_invoice_line SET batch_id=? WHERE id=?").run(taken[0]!.batchId, lineId);
    });
    const total = gross + round;
    c.db.prepare(`INSERT INTO ar_entry (id, tenant_id, retailer_id, invoice_id, entry_date, entry_type, amount_paise, source_type, source_id, posting_key, posted_by, posted_at)
                  VALUES (?,?,?,?,?, 'Invoice', ?, 'invoice', ?, ?, ?, ?)`).run(uid(), c.tenantId, r.id, id, billDate, total, id, `invoice:${id}`, c.userId, nowIso());
    const bal = (c.db.prepare("SELECT balance_paise b FROM v_retailer_balance WHERE tenant_id=? AND retailer_id=?").get(c.tenantId, r.id) as any).b as number;
    audit(c, "invoice.created", "sales_invoice", id, null, { bill_no: billNo, total_paise: total, retailer_id: r.id });
    const warn = full.credit_limit_paise > 0 && bal > full.credit_limit_paise ? { credit_limit_paise: full.credit_limit_paise, balance_after_paise: bal } : undefined;
    if (warn && policy(c, "credit_limit_blocks", "1") === "1" && !b.credit_override_reason) {
      // the bill is rolled back by the caller's transaction: nothing is billed and no stock leaves until someone with the right says so
      throw new ApiError(409, "credit_limit", `${r.name} would owe ${inr(bal)}, over the limit of ${inr(full.credit_limit_paise)}. The owner or accounts can allow it with a reason`);
    }
    if (warn && b.credit_override_reason) audit(c, "invoice.credit_override", "sales_invoice", id, null, { balance_after_paise: bal, limit_paise: full.credit_limit_paise }, b.credit_override_reason);
    if (warn) notify(c.db, c.tenantId, "credit_limit", id, { shop: shopName(c.db, c.tenantId, r.id), balance: inr(bal), limit: inr(full.credit_limit_paise), bill_no: billNo }, { owners: true });

    return { id, bill_no: billNo, total_paise: total, taxable_paise: taxable, tax_paise: tax, round_off_paise: round, visit_id: visitId, balance_after_paise: bal, credit_warning: warn };
}

export function moneyRoutes(app: FastifyInstance) {
  // ---- shops of the day (one row per retailer) ---------------------------------------------------------
  app.get("/api/visits", async (req) => {
    const c = ctxOf(req); need(c, "visit.read");
    const q = z.object({ date: date.optional(), beat_id: z.string().optional(), status: z.string().optional() }).parse(req.query);
    const d = q.date ?? todayIST();
    const sc = beatScope(c, d);
    const where = ["v.tenant_id=?", "v.visit_date=?"]; const args: any[] = [c.tenantId, d];
    if (sc) { where.push(`r.beat_id IN (${inClause(sc)})`); args.push(...sc); }
    if (q.beat_id) { where.push("r.beat_id=?"); args.push(q.beat_id); }
    if (q.status) { where.push("v.status=?"); args.push(q.status); }
    const money = can(c, "dues.read");
    return c.db.prepare(`SELECT v.visit_id, v.retailer_id, r.code, r.name, r.name_ta, r.village, r.landmark, r.photo_key, r.phone, r.beat_id, rv.seq, v.status, v.order_count,
                                v.ordered_paise, v.billed_paise, v.collected_paise, v.cleared_paise ${money ? ", v.shop_balance_paise" : ""}
                         FROM v_visit_summary v JOIN retailer r ON r.id=v.retailer_id AND r.tenant_id=v.tenant_id JOIN retailer_visit rv ON rv.id=v.visit_id
                         WHERE ${where.join(" AND ")} ORDER BY rv.seq IS NULL, rv.seq, r.name`).all(...args);
  });

  app.post("/api/visits", async (req, reply) => {
    const c = ctxOf(req); need(c, "visit.read");
    const b = z.object({ retailer_id: z.string(), date: date.optional() }).parse(req.body);
    const d = b.date ?? todayIST();
    const r = assertRetailerInScope(c, b.retailer_id, d);
    const id = ensureVisit(c, r.id, d, r.beat_id);
    reply.status(201); return { id };
  });

  app.post("/api/visits/:id/status", async (req) => {
    const c = ctxOf(req); need(c, "visit.read");
    const { id } = req.params as { id: string };
    const b = z.object({ status: z.enum(["InProgress", "Done", "ShopClosed", "Skipped"]), note: z.string().max(300).optional() }).parse(req.body);
    const v = c.db.prepare("SELECT v.id, v.visit_date d, r.beat_id, v.retailer_id FROM retailer_visit v JOIN retailer r ON r.id=v.retailer_id WHERE v.id=? AND v.tenant_id=?").get(id, c.tenantId) as any;
    if (!v) throw notFound("Visit not found");
    assertRetailerInScope(c, v.retailer_id, v.d);
    c.db.prepare("UPDATE retailer_visit SET status=?, note=COALESCE(?, note) WHERE id=?").run(b.status, b.note ?? null, id);
    audit(c, "visit.status", "retailer_visit", id, null, b); return { ok: true };
  });

  // ---- bills ------------------------------------------------------------------------------------
  const lineIn = z.object({ product_id: z.string(), qty_pcs: z.number().int().min(1).max(100000), free_pcs: z.number().int().min(0).default(0), rate_paise: z.number().int().min(0), discount_paise: z.number().int().min(0).default(0) });
  app.post("/api/invoices", async (req, reply) => {
    const c = ctxOf(req); need(c, "invoice.create");
    const b = z.object({ retailer_id: z.string(), bill_date: date.optional(), lines: z.array(lineIn).min(1).max(100), order_id: z.string().optional(), credit_override_reason: z.string().min(3).max(200).optional() }).parse(req.body);
    if (b.credit_override_reason) need(c, "retailer.credit_limit");   // only the owner may let a shop go over its limit
    const out = withIdempotency(c, req.headers["idempotency-key"] as string | undefined, b, () => ({ status: 201, body: issueInvoice(c, b) }));
    if (!out.replay && out.status === 201) { const x = out.body as any; notify(c.db, c.tenantId, "bill_created", x.id, { shop: shopName(c.db, c.tenantId, b.retailer_id), bill_no: x.bill_no, date: b.bill_date ?? todayIST(), total: inr(x.total_paise), balance: inr(x.balance_after_paise) }, { retailerId: b.retailer_id }); }
    reply.status(out.status); return out.body;
  });

  app.get("/api/invoices/:id", async (req) => {
    const c = ctxOf(req); need(c, "invoice.read");
    const { id } = req.params as { id: string };
    const inv = c.db.prepare("SELECT i.*, r.name retailer_name, r.name_ta retailer_name_ta FROM sales_invoice i JOIN retailer r ON r.id=i.retailer_id WHERE i.id=? AND i.tenant_id=?").get(id, c.tenantId) as any;
    if (!inv) throw notFound("Bill not found");
    assertRetailerInScope(c, inv.retailer_id, inv.bill_date);
    const lines = c.db.prepare("SELECT l.*, p.name product_name, p.name_ta product_name_ta FROM sales_invoice_line l JOIN product p ON p.id=l.product_id WHERE l.invoice_id=? AND l.tenant_id=? ORDER BY line_no").all(id, c.tenantId);
    const bal = c.db.prepare("SELECT balance_paise b FROM v_invoice_balance WHERE tenant_id=? AND invoice_id=?").get(c.tenantId, id) as any;
    return { ...inv, lines, balance_paise: bal?.b ?? inv.total_paise };
  });

  /** The bill as a page to print or save as PDF. */
  app.get("/api/invoices/:id/print", async (req, reply) => {
    const c = ctxOf(req); need(c, "invoice.read");
    const { id } = req.params as { id: string };
    const row = c.db.prepare("SELECT retailer_id, bill_date FROM sales_invoice WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!row) throw notFound("Bill not found");
    assertRetailerInScope(c, row.retailer_id, row.bill_date);
    reply.type("text/html; charset=utf-8").header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'"); return renderInvoice(c.db, c.tenantId, id);
  });

  app.post("/api/invoices/:id/cancel", async (req) => {
    const c = ctxOf(req); need(c, "invoice.cancel");
    const { id } = req.params as { id: string };
    const b = z.object({ reason: z.string().min(3).max(300) }).parse(req.body);
    const inv = c.db.prepare("SELECT id, status, retailer_id, total_paise FROM sales_invoice WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!inv) throw notFound("Bill not found");
    if (inv.status === "Cancelled") throw conflict("bad_state", "Already cancelled");
    const paid = c.db.prepare("SELECT COUNT(*) n FROM ar_entry WHERE tenant_id=? AND invoice_id=? AND entry_type<>'Invoice'").get(c.tenantId, id) as any;
    if (paid.n) throw conflict("has_payments", "This bill has payments. Reverse them first.");
    c.db.transaction(() => {
      const e = c.db.prepare("SELECT id, amount_paise FROM ar_entry WHERE tenant_id=? AND invoice_id=? AND entry_type='Invoice'").get(c.tenantId, id) as any;
      c.db.prepare(`INSERT INTO ar_entry (id, tenant_id, retailer_id, invoice_id, entry_date, entry_type, amount_paise, source_type, source_id, posting_key, reversal_of_id, posted_by, posted_at, note)
                    VALUES (?,?,?,?,?, 'Reversal', ?, 'invoice', ?, ?, ?, ?, ?, ?)`).run(uid(), c.tenantId, inv.retailer_id, id, todayIST(), -e.amount_paise, id, `rev:${e.id}`, e.id, c.userId, nowIso(), b.reason);
      c.db.prepare("UPDATE sales_invoice SET status='Cancelled' WHERE id=?").run(id);
      reverseSale(c, "invoice", id);
      audit(c, "invoice.cancelled", "sales_invoice", id, { status: inv.status }, { status: "Cancelled" }, b.reason);
    })();
    return { ok: true };
  });

  // ---- collections --------------------------------------------------------------------------------
  const receiptIn = z.object({
    client_op_id: z.string().min(8).max(60), retailer_id: z.string(), amount_paise: z.number().int().min(1).max(10_00_00_000),
    mode: z.enum(["Cash", "Upi", "Bank", "Cheque"]), // no default: a missing mode is an error, never silently cash
    business_date: date.optional(), allocations: z.array(z.object({ invoice_id: z.string(), amount_paise: z.number().int().min(1) })).max(50).optional(),
    upi: z.object({ utr: z.string().min(6).max(30).optional(), payer_vpa: z.string().max(80).optional() }).optional(),
    cheque: z.object({ cheque_no: z.string().regex(/^\d{6}$/, "Cheque number is 6 digits"), cheque_bank: z.string().min(2).max(80), cheque_date: date }).optional(),
    note: z.string().max(300).optional(), latitude: z.number().optional(), longitude: z.number().optional(), proof_doc_id: z.string().optional(),
  });

  app.post("/api/receipts", async (req, reply) => {
    const c = ctxOf(req); need(c, "receipt.create");
    const b = receiptIn.parse(req.body);
    const today = todayIST();
    const d = b.business_date ?? today;
    if (d > today) throw bad("future_date", "Date cannot be in the future");
    if (d < addDays(today, -1) && !can(c, "day.close")) throw bad("old_date", "Only the owner or accounts can enter a collection older than yesterday");
    const r = assertRetailerInScope(c, b.retailer_id, d);
    if (b.mode === "Cheque" && !b.cheque) throw bad("cheque_missing", "Cheque number, bank and date are required");
    if ((b.mode === "Upi" || b.mode === "Bank") && !b.upi?.utr && !b.proof_doc_id) throw bad("proof_missing", "Enter the UTR number or attach the payment screenshot");
    const sumAlloc = (b.allocations ?? []).reduce((s, a) => s + a.amount_paise, 0);
    if (sumAlloc > b.amount_paise) throw bad("alloc_over", "Bills selected add up to more than the money received");

    const existing = c.db.prepare("SELECT id, retailer_id, amount_paise, mode, receipt_no, status FROM receipt WHERE tenant_id=? AND client_op_id=?").get(c.tenantId, b.client_op_id) as any;
    if (existing) {
      if (existing.retailer_id !== b.retailer_id || existing.amount_paise !== b.amount_paise || existing.mode !== b.mode) throw conflict("op_reused", "This request id was used for a different collection");
      return { id: existing.id, receipt_no: existing.receipt_no, status: existing.status, replay: true };
    }
    for (const a of b.allocations ?? []) {
      const inv = c.db.prepare("SELECT retailer_id, status FROM sales_invoice WHERE id=? AND tenant_id=?").get(a.invoice_id, c.tenantId) as any;
      if (!inv || inv.retailer_id !== r.id || inv.status === "Cancelled") throw bad("bad_invoice", "A selected bill does not belong to this shop");
    }
    const id = uid();
    const result = c.db.transaction(() => {
      const visitId = ensureVisit(c, r.id, d, r.beat_id);
      const no = nextNumber(c, "RECEIPT", fiscalYear(d), "RCT");
      c.db.prepare(`INSERT INTO receipt (id, tenant_id, receipt_no, retailer_id, collected_by, beat_id, visit_id, business_date, captured_at, amount_paise, mode, source, client_op_id, device_id, proof_doc_id, latitude, longitude, note)
                    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id, c.tenantId, no, r.id, c.userId, r.beat_id, visitId, d, nowIso(), b.amount_paise, b.mode, c.roles.some((x) => ["Salesman", "Delivery"].includes(x)) ? "Field" : "Office", b.client_op_id, c.deviceId || null, b.proof_doc_id ?? null, b.latitude ?? null, b.longitude ?? null, b.note ?? null);
      for (const a of b.allocations ?? []) c.db.prepare("INSERT INTO receipt_allocation (id, tenant_id, receipt_id, invoice_id, amount_paise) VALUES (?,?,?,?,?)").run(uid(), c.tenantId, id, a.invoice_id, a.amount_paise);
      if (b.mode === "Upi" || b.mode === "Bank") c.db.prepare("INSERT INTO upi_detail (id, tenant_id, receipt_id, utr, payer_vpa) VALUES (?,?,?,?,?)").run(uid(), c.tenantId, id, b.upi?.utr ?? null, b.upi?.payer_vpa ?? null);
      if (b.mode === "Cheque" && b.cheque) c.db.prepare("INSERT INTO cheque_detail (id, tenant_id, receipt_id, cheque_no, cheque_bank, cheque_date) VALUES (?,?,?,?,?,?)").run(uid(), c.tenantId, id, b.cheque.cheque_no, b.cheque.cheque_bank, b.cheque.cheque_date);
      audit(c, "receipt.captured", "receipt", id, null, { receipt_no: no, retailer_id: r.id, amount_paise: b.amount_paise, mode: b.mode });
      return { id, receipt_no: no, status: "Captured", visit_id: visitId, replay: false };
    });
    try {
      const out = result(); reply.status(201);
      // The shop hears about cash and cheques at once. UPI and bank money is announced when the owner confirms it.
      if (!out.replay && (b.mode === "Cash" || b.mode === "Cheque")) notify(c.db, c.tenantId, "payment_received", out.id, { shop: shopName(c.db, c.tenantId, r.id), amount: inr(b.amount_paise), staff: userName(c.db, c.tenantId, c.userId), receipt_no: out.receipt_no }, { retailerId: r.id });
      return out;
    }
    catch (e: any) { if (e.code === "SQLITE_CONSTRAINT_UNIQUE" && /utr/i.test(String(e.message))) throw conflict("duplicate_utr", "This UTR number is already recorded"); throw e; }
  });

  app.get("/api/receipts", async (req) => {
    const c = ctxOf(req); need(c, "receipt.create");
    const q = z.object({ date: date.optional(), from: date.optional(), to: date.optional(), status: z.string().optional(), mode: z.string().optional(), retailer_id: z.string().optional(), beat_id: z.string().optional(), collected_by: z.string().optional(), limit: z.coerce.number().int().min(1).max(500).default(200) }).parse(req.query);
    const where = ["p.tenant_id=?"]; const args: any[] = [c.tenantId];
    if (!can(c, "receipt.read_all")) { where.push("p.collected_by=?"); args.push(c.userId); }
    else if (q.collected_by) { where.push("p.collected_by=?"); args.push(q.collected_by); }
    const f = q.date ?? q.from, t = q.date ?? q.to;
    if (f) { where.push("p.business_date>=?"); args.push(f); } if (t) { where.push("p.business_date<=?"); args.push(t); }
    for (const k of ["status", "mode", "retailer_id", "beat_id"] as const) if (q[k]) { where.push(`p.${k}=?`); args.push(q[k]); }
    return c.db.prepare(`SELECT p.id, p.receipt_no, p.business_date, p.amount_paise, p.mode, p.status, p.retailer_id, r.name retailer_name, r.name_ta retailer_name_ta, p.collected_by, u.display_name collected_by_name, p.visit_id, p.captured_at
                         FROM receipt p JOIN retailer r ON r.id=p.retailer_id JOIN app_user u ON u.id=p.collected_by WHERE ${where.join(" AND ")} ORDER BY p.captured_at DESC LIMIT ?`).all(...args, q.limit);
  });

  /** Printable receipt PDF — same pattern as the invoice print. */
  app.get("/api/receipts/:id/print", async (req, reply) => {
    const c = ctxOf(req); if (!can(c, "receipt.create") && !can(c, "receipt.read_all") && !can(c, "shop_portal")) throw forbidden();
    const { id } = req.params as { id: string };
    const html = renderReceipt(c.db, c.tenantId, id);
    if (!html) throw notFound("Receipt not found");
    reply.type("text/html"); return html;
  });

  app.post("/api/receipts/:id/verify", async (req) => {
    const c = ctxOf(req); need(c, "receipt.verify");
    const { id } = req.params as { id: string };
    const b = z.object({ result: z.enum(["Verified", "Failed"]), utr: z.string().min(6).max(30).optional(), reason: z.string().max(300).optional() }).parse(req.body);
    const r = c.db.prepare("SELECT status, mode, collected_by, business_date FROM receipt WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!r) throw notFound("Receipt not found");
    if (!["Upi", "Bank"].includes(r.mode)) throw conflict("not_upi", "Only UPI or bank receipts are verified here");
    if (r.status !== "Captured") throw conflict("bad_state", `Receipt is ${r.status}`);
    if (r.collected_by === c.userId && !c.roles.includes("Owner")) throw forbidden("You cannot verify your own collection");
    if (b.result === "Failed" && !b.reason) throw bad("reason_needed", "Say why it failed");
    const out = c.db.transaction(() => {
      c.db.prepare("UPDATE upi_detail SET verification=?, verified_by=?, verified_at=?, utr=COALESCE(?, utr) WHERE receipt_id=? AND tenant_id=?").run(b.result, c.userId, nowIso(), b.utr ?? null, id, c.tenantId);
      if (b.result === "Failed") { c.db.prepare("UPDATE receipt SET status='Failed', note=COALESCE(?, note) WHERE id=?").run(b.reason ?? null, id); audit(c, "receipt.verify_failed", "receipt", id, null, b, b.reason); return { status: "Failed" }; }
      clearReceipt(c, id, todayIST());
      audit(c, "receipt.verified", "receipt", id, { status: "Captured" }, { status: "Cleared" });
      return { status: "Cleared" };
    })();
    if (out.status === "Cleared") {
      const p = c.db.prepare("SELECT retailer_id, amount_paise, receipt_no FROM receipt WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
      notify(c.db, c.tenantId, "payment_confirmed", id, { shop: shopName(c.db, c.tenantId, p.retailer_id), amount: inr(p.amount_paise), receipt_no: p.receipt_no, balance: shopBalance(c.db, c.tenantId, p.retailer_id) }, { retailerId: p.retailer_id });
    }
    return out;
  });

  app.post("/api/receipts/:id/cheque", async (req) => {
    const c = ctxOf(req); need(c, "receipt.verify");
    const { id } = req.params as { id: string };
    const b = z.object({ action: z.enum(["Deposit", "Clear", "Bounce"]), bounce_reason: z.string().max(200).optional(), bounce_charge_paise: z.number().int().min(0).optional() }).parse(req.body);
    const ch = c.db.prepare("SELECT status FROM cheque_detail WHERE receipt_id=? AND tenant_id=?").get(id, c.tenantId) as any;
    const rc = c.db.prepare("SELECT status, retailer_id FROM receipt WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!ch || !rc) throw notFound("Cheque not found");
    c.db.transaction(() => {
      const now = nowIso(), day = todayIST();
      if (b.action === "Deposit") {
        if (ch.status !== "Received") throw conflict("bad_state", `Cheque is ${ch.status}`);
        c.db.prepare("UPDATE cheque_detail SET status='Deposited', deposited_at=? WHERE receipt_id=?").run(now, id);
      } else if (b.action === "Clear") {
        if (ch.status !== "Deposited") throw conflict("bad_state", "Deposit the cheque first");
        c.db.prepare("UPDATE cheque_detail SET status='Cleared', cleared_at=? WHERE receipt_id=?").run(now, id);
        clearReceipt(c, id, day);
      } else {
        if (!b.bounce_reason) throw bad("reason_needed", "Say why the cheque bounced");
        if (!["Deposited", "Cleared"].includes(ch.status)) throw conflict("bad_state", "Only a deposited cheque can bounce");
        if (ch.status === "Cleared") reverseReceipt(c, id, day, "Cheque bounced");
        c.db.prepare("UPDATE cheque_detail SET status='Bounced', bounce_reason=?, bounce_charge_paise=? WHERE receipt_id=?").run(b.bounce_reason, b.bounce_charge_paise ?? 0, id);
        c.db.prepare("UPDATE receipt SET status=?, cancel_reason=? WHERE id=?").run(ch.status === "Cleared" ? "Reversed" : "Failed", b.bounce_reason, id);
        if (b.bounce_charge_paise) c.db.prepare(`INSERT INTO ar_entry (id, tenant_id, retailer_id, entry_date, entry_type, amount_paise, source_type, source_id, posting_key, posted_by, posted_at, note)
                                                 VALUES (?,?,?,?, 'ChequeBounce', ?, 'receipt', ?, ?, ?, ?, ?)`).run(uid(), c.tenantId, rc.retailer_id, day, b.bounce_charge_paise, id, `bounce:${id}`, c.userId, now, b.bounce_reason);
      }
      audit(c, `cheque.${b.action.toLowerCase()}`, "receipt", id, { cheque: ch.status }, b);
    })();
    return { ok: true };
  });

  app.post("/api/receipts/:id/cancel", async (req) => {
    const c = ctxOf(req); need(c, "receipt.cancel");
    const { id } = req.params as { id: string };
    const b = z.object({ reason: z.string().min(3).max(300) }).parse(req.body);
    const r = c.db.prepare("SELECT status FROM receipt WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!r) throw notFound("Receipt not found");
    c.db.transaction(() => {
      if (r.status === "Captured") {
        c.db.prepare("UPDATE receipt SET status='Cancelled', cancelled_by=?, cancel_reason=? WHERE id=?").run(c.userId, b.reason, id);
        c.db.prepare("UPDATE receipt_allocation SET status='Reversed' WHERE receipt_id=?").run(id);
      } else if (r.status === "Cleared" || r.status === "InHandover") {
        if (!c.roles.includes("Owner")) throw forbidden("Only the owner can reverse a receipt that is already in a handover or cleared");
        if (r.status === "Cleared") reverseReceipt(c, id, todayIST(), b.reason);
        c.db.prepare("UPDATE cash_handover_receipt SET is_active=0 WHERE receipt_id=? AND tenant_id=?").run(id, c.tenantId);
        c.db.prepare("UPDATE receipt SET status=?, cancelled_by=?, cancel_reason=? WHERE id=?").run(r.status === "Cleared" ? "Reversed" : "Cancelled", c.userId, b.reason, id);
      } else throw conflict("bad_state", `Receipt is ${r.status}`);
      audit(c, "receipt.cancelled", "receipt", id, { status: r.status }, null, b.reason);
    })();
    return { ok: true };
  });

  // ---- HC: earlier collections from the old books --------------------------------------------------
  app.post("/api/earlier-collections", async (req, reply) => {
    const c = ctxOf(req); need(c, "earlier.create");
    const b = z.object({ retailer_id: z.string(), invoice_id: z.string().optional(), legacy_bill_no: z.string().max(30).optional(), amount_paise: z.number().int().min(1) }).parse(req.body);
    if (!b.invoice_id && !b.legacy_bill_no) throw bad("bill_needed", "Give the bill number");
    if (!c.db.prepare("SELECT 1 FROM retailer WHERE id=? AND tenant_id=?").get(b.retailer_id, c.tenantId)) throw notFound("Shop not found");
    const id = uid();
    c.db.prepare("INSERT INTO earlier_collection (id, tenant_id, retailer_id, invoice_id, legacy_bill_no, amount_paise, created_by) VALUES (?,?,?,?,?,?,?)").run(id, c.tenantId, b.retailer_id, b.invoice_id ?? null, b.legacy_bill_no ?? null, b.amount_paise, c.userId);
    audit(c, "earlier.created", "earlier_collection", id, null, b); reply.status(201); return { id };
  });
  app.post("/api/earlier-collections/:id/decide", async (req) => {
    const c = ctxOf(req); need(c, "earlier.decide");
    const { id } = req.params as { id: string };
    const b = z.object({ decision: z.enum(["Accepted", "Rejected"]), reason: z.string().min(3).max(300) }).parse(req.body);
    const e = c.db.prepare("SELECT * FROM earlier_collection WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!e) throw notFound("Not found");
    if (e.status !== "Unproven") throw conflict("bad_state", `Already ${e.status}`);
    c.db.transaction(() => {
      c.db.prepare("UPDATE earlier_collection SET status=?, decided_by=?, decided_at=?, decision_reason=? WHERE id=?").run(b.decision, c.userId, nowIso(), b.reason, id);
      if (b.decision === "Accepted") c.db.prepare(`INSERT INTO ar_entry (id, tenant_id, retailer_id, invoice_id, entry_date, entry_type, amount_paise, source_type, source_id, posting_key, posted_by, posted_at, note)
                                                   VALUES (?,?,?,?,?, 'EarlierCollection', ?, 'earlier_collection', ?, ?, ?, ?, ?)`).run(uid(), c.tenantId, e.retailer_id, e.invoice_id, todayIST(), -e.amount_paise, id, `earlier:${id}`, c.userId, nowIso(), b.reason);
      audit(c, "earlier.decided", "earlier_collection", id, { status: "Unproven" }, b, b.reason);
    })();
    return { ok: true };
  });
}
export { ApiError, policy };
