import type { FastifyInstance } from "fastify";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { audit, bad, can, conflict, ctxOf, forbidden, need, nextNumber, notFound, type Ctx } from "../core.js";
import { addDays, fiscalYear, nowIso, todayIST, uid } from "../db.js";
import { defaultWarehouse, postMovement, ensureBatch } from "../stock.js";
import { ensureVisit } from "../ledger.js";
import { ocrOn, runAnalyzer, toDraft, toSheetDraft } from "../ocr.js";
import type { AppOpts } from "../app.js";

/** At least one of these permissions is needed. */
const needAny = (c: Ctx, perms: string[]) => { if (!perms.some((p) => can(c, p))) throw forbidden(); };

const MAX_BYTES = 4 * 1024 * 1024;   // the free reading tier takes files up to 4 MB
const TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

/**
 * Supplier invoices and purchase orders as files (PDF or photo), what was read from them, purchase orders, the list of supplier bills
 * with what is still owed, and payments to suppliers. The reading is a draft; a person checks it before anything is recorded.
 */
export function documentRoutes(app: FastifyInstance, o: AppOpts) {
  const root = o.dataDir && o.dataDir !== ":memory:" ? join(o.dataDir, "docs") : null;
  const fileOf = (tenantId: string, id: string, ext: string) => join(root!, tenantId, `${id}.${ext}`);

  app.get("/api/documents/status", async (req) => { const c = ctxOf(req); need(c, "purchase.read"); return { storage: !!root, ocr: ocrOn() }; });

  app.post("/api/documents", { bodyLimit: 8 * 1024 * 1024 }, async (req, reply) => {
    const c = ctxOf(req);
    if (!root) throw bad("no_storage", "Files cannot be kept on this server");
    const b = z.object({ kind: z.enum(["SupplierInvoice", "PurchaseOrder", "CollectionSheet", "DeliverySheet"]), filename: z.string().max(150), mime: z.string(), data: z.string().min(10) }).parse(req.body);
    // the office uploads the supplier's papers; the salesman and the owner upload the day's own sheets
    if (b.kind === "CollectionSheet" || b.kind === "DeliverySheet") needAny(c, ["receipt.create", "day.close"]); else need(c, "stock.receive");
    const ext = TYPES[b.mime]; if (!ext) throw bad("bad_type", "Send a PDF, JPG or PNG file");
    const buf = Buffer.from(b.data, "base64"); if (!buf.length) throw bad("empty", "The file is empty");
    // the first bytes must match what the file says it is, so a renamed file cannot slip through
    const looks = buf.subarray(0, 4);
    const isPdf = looks.toString("latin1").startsWith("%PDF"), isJpg = looks[0] === 0xff && looks[1] === 0xd8, isPng = looks[0] === 0x89 && looks[1] === 0x50 && looks[2] === 0x4e && looks[3] === 0x47;
    if (!((b.mime === "application/pdf" && isPdf) || (b.mime === "image/jpeg" && isJpg) || (b.mime === "image/png" && isPng)))
      throw bad("bad_file", "That file is not a PDF, JPG or PNG. Take the photo again or choose another file");
    if (isPdf && buf.includes(Buffer.from("/Encrypt"))) throw bad("locked_pdf", "This PDF is password protected. Save it without the password and upload again");
    if (buf.length > MAX_BYTES) throw bad("too_big", "The file is bigger than 4 MB. Take a smaller photo or a lower quality scan");
    const sha = createHash("sha256").update(buf).digest("hex");
    const dup = c.db.prepare("SELECT id FROM document WHERE tenant_id=? AND sha256=?").get(c.tenantId, sha) as any;
    if (dup) throw conflict("duplicate_file", "This file was already uploaded");
    const id = uid(); mkdirSync(join(root, c.tenantId), { recursive: true }); writeFileSync(fileOf(c.tenantId, id, ext), buf);
    c.db.prepare("INSERT INTO document (id, tenant_id, doc_type, status, blob_key, sha256, mime_type, source_channel, uploaded_by) VALUES (?,?,?,?,?,?,?, 'App', ?)")
      .run(id, c.tenantId, b.kind === "SupplierInvoice" ? "SupplierInvoice" : "Other", "Uploaded", `${c.tenantId}/${id}.${ext}|${b.kind}|${b.filename}`, sha, b.mime, c.userId);
    audit(c, "document.uploaded", "document", id, null, { kind: b.kind, filename: b.filename, bytes: buf.length });
    let read: "done" | "off" | "failed" = "off", error: string | undefined;
    if (ocrOn()) {
      c.db.prepare("UPDATE document SET status='Extracting' WHERE id=?").run(id);
      try {
        const sheetKind = b.kind === "CollectionSheet" || b.kind === "DeliverySheet" ? b.kind : null;
        const draft = sheetKind
          ? toSheetDraft(c.db, c.tenantId, await runAnalyzer(buf, b.mime, "prebuilt-layout"), sheetKind)
          : toDraft(c.db, c.tenantId, await runAnalyzer(buf, b.mime));
        c.db.prepare("INSERT INTO document_extraction (id, tenant_id, document_id, engine, extracted_json, confidence) VALUES (?,?,?,?,?,NULL)").run(uid(), c.tenantId, id, draft.engine, JSON.stringify(draft));
        c.db.prepare("UPDATE document SET status='NeedsReview' WHERE id=?").run(id); read = "done";
      } catch (e) { error = (e as Error).message.slice(0, 250); c.db.prepare("UPDATE document SET status='NeedsReview' WHERE id=?").run(id); read = "failed"; }
    } else c.db.prepare("UPDATE document SET status='NeedsReview' WHERE id=?").run(id);
    reply.status(201); return { id, read, error };
  });

  const meta = (r: any) => { const [, kind, name] = String(r.blob_key).split("|"); return { id: r.id, kind: kind ?? "SupplierInvoice", filename: name ?? "", status: r.status, mime: r.mime_type, uploaded_at: r.created_at, uploaded_by: r.uploaded_by_name }; };
  app.get("/api/documents", async (req) => {
    const c = ctxOf(req); needAny(c, ["purchase.read", "receipt.create"]);
    if (!can(c, "purchase.read")) return (c.db.prepare("SELECT d.*, u.display_name uploaded_by_name FROM document d JOIN app_user u ON u.id=d.uploaded_by WHERE d.tenant_id=? AND d.uploaded_by=? ORDER BY d.created_at DESC LIMIT 30").all(c.tenantId, c.userId) as any[]).map(meta);
    return (c.db.prepare("SELECT d.*, u.display_name uploaded_by_name FROM document d JOIN app_user u ON u.id=d.uploaded_by WHERE d.tenant_id=? AND d.doc_type IN ('SupplierInvoice','Other') ORDER BY d.created_at DESC LIMIT 60").all(c.tenantId) as any[]).map(meta);
  });
  app.get("/api/documents/:id", async (req) => {
    const c = ctxOf(req); needAny(c, ["purchase.read", "receipt.create"]); const { id } = req.params as { id: string };
    const r = c.db.prepare("SELECT d.*, u.display_name uploaded_by_name FROM document d JOIN app_user u ON u.id=d.uploaded_by WHERE d.id=? AND d.tenant_id=?").get(id, c.tenantId) as any; if (!r) throw notFound("File not found");
    if (!can(c, "purchase.read") && r.uploaded_by !== c.userId) throw forbidden("That file belongs to someone else");
    const ex = c.db.prepare("SELECT extracted_json FROM document_extraction WHERE document_id=? AND tenant_id=? ORDER BY created_at DESC LIMIT 1").get(id, c.tenantId) as any;
    return { ...meta(r), draft: ex ? JSON.parse(ex.extracted_json) : null };
  });
  app.get("/api/documents/:id/file", async (req, reply) => {
    const c = ctxOf(req); needAny(c, ["purchase.read", "receipt.create"]); const { id } = req.params as { id: string };
    const r = c.db.prepare("SELECT blob_key, mime_type, uploaded_by FROM document WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any; if (!r || !root) throw notFound("File not found");
    if (!can(c, "purchase.read") && r.uploaded_by !== c.userId) throw forbidden("That file belongs to someone else");
    const path = join(root, String(r.blob_key).split("|")[0]!); if (!existsSync(path)) throw notFound("File not found");
    reply.type(r.mime_type).header("Content-Disposition", "inline"); return readFileSync(path);
  });
  /** The reading is run again on an already uploaded file (for instance after the reading service was switched on). */
  app.post("/api/documents/:id/read", async (req) => {
    const c = ctxOf(req); need(c, "stock.receive"); const { id } = req.params as { id: string };
    const r = c.db.prepare("SELECT blob_key, mime_type FROM document WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any; if (!r || !root) throw notFound("File not found");
    if (!ocrOn()) throw bad("ocr_off", "Automatic reading is not switched on");
    const draft = toDraft(c.db, c.tenantId, await runAnalyzer(readFileSync(join(root, String(r.blob_key).split("|")[0]!)), r.mime_type));
    c.db.prepare("INSERT INTO document_extraction (id, tenant_id, document_id, engine, extracted_json, confidence) VALUES (?,?,?,?,?,NULL)").run(uid(), c.tenantId, id, draft.engine, JSON.stringify(draft));
    return { draft };
  });

  /**
   * The owner (or accounts) turns a salesman's paper day sheet into real collections: one receipt per row, dated as the
   * sheet is, credited to the salesman who collected. Rows are only what a person confirmed on screen, never what the
   * reading guessed. The same sheet can never be applied twice: each row carries the file's own id.
   */
  app.post("/api/day-sheets/apply", async (req, reply) => {
    const c = ctxOf(req); needAny(c, ["day.close", "receipt.create"]);
    const b = z.object({ document_id: z.string(), salesman_id: z.string(), business_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), mode: z.enum(["Cash", "Upi", "Cheque"]).default("Cash"),
      rows: z.array(z.object({ retailer_id: z.string(), amount_paise: z.number().int().min(1), bill_no: z.string().max(30).optional(), row: z.number().int().min(0).max(999).optional() })).min(1).max(100) }).parse(req.body);
    if (b.business_date > todayIST()) throw bad("future_date", "A day sheet cannot be for a day that has not happened");
    if (!can(c, "day.close")) {   // field staff may enter only their own sheet, and only for today or yesterday
      if (b.salesman_id !== c.userId) throw forbidden("You can only enter your own day sheet. Ask the owner for anyone else's");
      if (b.business_date < addDays(todayIST(), -1)) throw bad("old_date", "Only the owner or accounts can enter a sheet older than yesterday");
    }
    const doc = c.db.prepare("SELECT id, status FROM document WHERE id=? AND tenant_id=?").get(b.document_id, c.tenantId) as any; if (!doc) throw notFound("File not found");
    if (doc.status === "Verified") throw conflict("already_applied", "This sheet has already been entered");
    const sm = c.db.prepare("SELECT u.id FROM app_user u JOIN user_role r ON r.tenant_id=u.tenant_id AND r.user_id=u.id WHERE u.id=? AND u.tenant_id=? AND u.status='Active' AND r.role IN ('Salesman','Delivery')").get(b.salesman_id, c.tenantId) as any;
    if (!sm) throw bad("not_field_staff", "Choose the salesman or driver who collected the money");
    let made = 0, total = 0;
    c.db.transaction(() => {
      for (const [i, r] of b.rows.entries()) {
        const shop = c.db.prepare("SELECT id, beat_id FROM retailer WHERE id=? AND tenant_id=?").get(r.retailer_id, c.tenantId) as any;
        if (!shop) throw notFound("Shop not found");
        // the row's own place on the sheet is part of the key, so the same shop paying twice in one day is two collections, not one
        const opId = `sheet:${b.document_id}:${i}:${r.retailer_id}:${r.bill_no ?? r.amount_paise}`;
        if (c.db.prepare("SELECT 1 FROM receipt WHERE tenant_id=? AND client_op_id=?").get(c.tenantId, opId)) continue;
        const visit = ensureVisit({ ...c, userId: sm.id }, shop.id, b.business_date, shop.beat_id);
        const no = nextNumber(c, "RECEIPT", fiscalYear(b.business_date), "RCT");
        c.db.prepare(`INSERT INTO receipt (id, tenant_id, receipt_no, retailer_id, collected_by, beat_id, visit_id, business_date, captured_at, amount_paise, mode, source, client_op_id, note)
                      VALUES (?,?,?,?,?,?,?,?,?,?,?, 'Field', ?, ?)`).run(uid(), c.tenantId, no, shop.id, sm.id, shop.beat_id, visit, b.business_date, nowIso(), r.amount_paise, b.mode, opId, `From the day sheet${r.bill_no ? ` · bill ${r.bill_no}` : ""}`);
        made++; total += r.amount_paise;
      }
      c.db.prepare("UPDATE document SET status='Verified', verified_by=?, verified_at=? WHERE id=?").run(c.userId, nowIso(), b.document_id);
      audit(c, "daysheet.applied", "document", b.document_id, null, { salesman_id: b.salesman_id, date: b.business_date, rows: made, total_paise: total });
    })();
    reply.status(201); return { collections: made, total_paise: total };
  });

  /** The salesmen and drivers whose day sheets can be entered. Enough to fill a list, nothing more. */
  app.get("/api/field-staff", async (req) => {
    const c = ctxOf(req); need(c, "day.close");
    return c.db.prepare(`SELECT DISTINCT u.id, u.display_name, u.display_name_ta FROM app_user u JOIN user_role r ON r.tenant_id=u.tenant_id AND r.user_id=u.id
                         WHERE u.tenant_id=? AND u.status='Active' AND r.role IN ('Salesman','Delivery') ORDER BY u.display_name`).all(c.tenantId);
  });

  // ---- purchase orders ------------------------------------------------------------------------------
  app.post("/api/purchase-orders", async (req, reply) => {
    const c = ctxOf(req); need(c, "stock.receive");
    const b = z.object({ supplier_id: z.string(), expected_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), document_id: z.string().optional(),
      lines: z.array(z.object({ product_id: z.string(), qty_pcs: z.number().int().min(1).max(1_000_000), rate_paise: z.number().int().min(0).default(0) })).min(1).max(200) }).parse(req.body);
    if (!c.db.prepare("SELECT 1 FROM supplier WHERE id=? AND tenant_id=?").get(b.supplier_id, c.tenantId)) throw notFound("Supplier not found");
    const id = uid(), seen = new Set<string>();
    for (const l of b.lines) { if (seen.has(l.product_id)) throw bad("dup_line", "An item is on the order twice. Add the numbers together"); seen.add(l.product_id); if (!c.db.prepare("SELECT 1 FROM product WHERE id=? AND tenant_id=?").get(l.product_id, c.tenantId)) throw notFound("Product not found"); }
    let no = "";
    c.db.transaction(() => {
      no = nextNumber(c, "PO", fiscalYear(todayIST()), "PO");
      c.db.prepare("INSERT INTO purchase_order (id, tenant_id, po_no, supplier_id, order_date, expected_date, status, created_by) VALUES (?,?,?,?,?,?, 'Draft', ?)").run(id, c.tenantId, no, b.supplier_id, todayIST(), b.expected_date ?? null, c.userId);
      b.lines.forEach((l, i) => c.db.prepare("INSERT INTO purchase_order_line (id, tenant_id, po_id, line_no, product_id, qty_pcs, rate_paise) VALUES (?,?,?,?,?,?,?)").run(uid(), c.tenantId, id, i + 1, l.product_id, l.qty_pcs, l.rate_paise));
      if (b.document_id) c.db.prepare("UPDATE document SET status='Verified', verified_by=?, verified_at=? WHERE id=? AND tenant_id=?").run(c.userId, nowIso(), b.document_id, c.tenantId);
      audit(c, "po.created", "purchase_order", id, null, { po_no: no, supplier_id: b.supplier_id, lines: b.lines.length, document_id: b.document_id ?? null });
    })();
    reply.status(201); return { id, po_no: no };
  });
  app.get("/api/purchase-orders", async (req) => {
    const c = ctxOf(req); need(c, "purchase.read");
    const os = c.db.prepare("SELECT o.id, o.po_no, o.order_date, o.expected_date, o.status, s.name supplier FROM purchase_order o JOIN supplier s ON s.id=o.supplier_id WHERE o.tenant_id=? ORDER BY o.created_at DESC LIMIT 40").all(c.tenantId) as any[];
    return os.map((x) => ({ ...x, lines: c.db.prepare("SELECT p.name, l.qty_pcs, l.rate_paise FROM purchase_order_line l JOIN product p ON p.id=l.product_id WHERE l.po_id=? ORDER BY l.line_no").all(x.id) }));
  });
  /** Through the day more items are remembered: they are added to the same draft order. The same item twice is added up, never doubled. */
  app.post("/api/purchase-orders/:id/lines", async (req) => {
    const c = ctxOf(req); need(c, "stock.receive"); const { id } = req.params as { id: string };
    const b = z.object({ lines: z.array(z.object({ product_id: z.string(), qty_pcs: z.number().int().min(1).max(1_000_000), rate_paise: z.number().int().min(0).default(0) })).min(1).max(100) }).parse(req.body);
    const o = c.db.prepare("SELECT status FROM purchase_order WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any; if (!o) throw notFound("Purchase order not found");
    if (o.status !== "Draft") throw conflict("bad_state", `This order is ${o.status}. Items can only be added while it is a draft`);
    c.db.transaction(() => {
      for (const l of b.lines) {
        if (!c.db.prepare("SELECT 1 FROM product WHERE id=? AND tenant_id=?").get(l.product_id, c.tenantId)) throw notFound("Product not found");
        const have = c.db.prepare("SELECT id, qty_pcs FROM purchase_order_line WHERE po_id=? AND product_id=?").get(id, l.product_id) as any;
        if (have) c.db.prepare("UPDATE purchase_order_line SET qty_pcs=?, rate_paise=CASE WHEN ?>0 THEN ? ELSE rate_paise END WHERE id=?").run(have.qty_pcs + l.qty_pcs, l.rate_paise, l.rate_paise, have.id);
        else { const next = (c.db.prepare("SELECT COALESCE(MAX(line_no),0)+1 n FROM purchase_order_line WHERE po_id=?").get(id) as any).n; c.db.prepare("INSERT INTO purchase_order_line (id, tenant_id, po_id, line_no, product_id, qty_pcs, rate_paise) VALUES (?,?,?,?,?,?,?)").run(uid(), c.tenantId, id, next, l.product_id, l.qty_pcs, l.rate_paise); }
      }
      audit(c, "po.lines_added", "purchase_order", id, null, { lines: b.lines.length });
    })();
    return { ok: true };
  });

  app.post("/api/purchase-orders/:id/status", async (req) => {
    const c = ctxOf(req); need(c, "stock.receive"); const { id } = req.params as { id: string };
    const b = z.object({ status: z.enum(["Approved", "Sent", "Closed", "Cancelled"]) }).parse(req.body);
    const o = c.db.prepare("SELECT status FROM purchase_order WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any; if (!o) throw notFound("Purchase order not found");
    const next: Record<string, string[]> = { Draft: ["Approved", "Cancelled"], Approved: ["Sent", "Cancelled"], Sent: ["Closed", "Cancelled"], PartReceived: ["Closed"] };
    if (!next[o.status]?.includes(b.status)) throw conflict("bad_state", `A ${o.status} order cannot become ${b.status}`);
    if (b.status === "Approved") need(c, "supplier_payment.create");   // approving spends money: the owner or accounts
    c.db.prepare("UPDATE purchase_order SET status=?, approved_by=CASE WHEN ?='Approved' THEN ? ELSE approved_by END WHERE id=?").run(b.status, b.status, c.userId, id);
    audit(c, "po.status", "purchase_order", id, { status: o.status }, { status: b.status }); return { status: b.status };
  });

  // ---- supplier bills, what is owed, payments -----------------------------------------------------
  app.get("/api/purchase-invoices", async (req) => {
    const c = ctxOf(req); need(c, "purchase.read");
    return c.db.prepare(`SELECT i.id, i.invoice_no, i.invoice_date, i.due_date, i.source, i.document_id, s.name supplier, i.taxable_paise+i.tax_paise+i.round_off_paise total_paise,
        COALESCE((SELECT SUM(a.amount_paise) FROM ap_entry a WHERE a.tenant_id=i.tenant_id AND a.invoice_id=i.id),0) owed_paise
        FROM purchase_invoice i JOIN supplier s ON s.id=i.supplier_id WHERE i.tenant_id=? ORDER BY i.invoice_date DESC, i.created_at DESC LIMIT 60`).all(c.tenantId);
  });
  app.post("/api/supplier-payments", async (req, reply) => {
    const c = ctxOf(req); need(c, "supplier_payment.create");
    const b = z.object({ invoice_id: z.string(), amount_paise: z.number().int().min(1), mode: z.enum(["Bank", "Upi", "Cheque", "Cash"]), utr: z.string().max(30).optional() }).parse(req.body);
    const inv = c.db.prepare("SELECT id, supplier_id FROM purchase_invoice WHERE id=? AND tenant_id=?").get(b.invoice_id, c.tenantId) as any; if (!inv) throw notFound("Supplier bill not found");
    const owed = (c.db.prepare("SELECT COALESCE(SUM(amount_paise),0) n FROM ap_entry WHERE tenant_id=? AND invoice_id=?").get(c.tenantId, inv.id) as any).n as number;
    if (b.amount_paise > owed) throw bad("too_much", "That is more than is owed on this bill");
    const id = uid(); let no = "";
    c.db.transaction(() => {
      no = nextNumber(c, "SUPPAY", fiscalYear(todayIST()), "SP");
      c.db.prepare("INSERT INTO supplier_payment (id, tenant_id, pay_no, supplier_id, amount_paise, mode, utr, status, prepared_by, approved_by, paid_at) VALUES (?,?,?,?,?,?,?, 'Paid', ?,?,?)").run(id, c.tenantId, no, inv.supplier_id, b.amount_paise, b.mode, b.utr ?? null, c.userId, c.userId, nowIso());
      c.db.prepare("INSERT INTO supplier_payment_allocation (id, tenant_id, payment_id, invoice_id, amount_paise) VALUES (?,?,?,?,?)").run(uid(), c.tenantId, id, inv.id, b.amount_paise);
      c.db.prepare("INSERT INTO ap_entry (id, tenant_id, supplier_id, invoice_id, entry_date, entry_type, amount_paise, source_type, source_id, posting_key, posted_by, posted_at) VALUES (?,?,?,?,?, 'Payment', ?, 'supplier_payment', ?, ?, ?, ?)").run(uid(), c.tenantId, inv.supplier_id, inv.id, todayIST(), -b.amount_paise, id, `suppay:${id}`, c.userId, nowIso());
      audit(c, "supplier.paid", "supplier_payment", id, null, { pay_no: no, amount_paise: b.amount_paise, mode: b.mode });
    })();
    reply.status(201); return { id, pay_no: no };
  });

  // ---- supplier payments list and ledger -----------------------------------------------------------
  app.get("/api/supplier-payments", async (req) => {
    const c = ctxOf(req); need(c, "purchase.read");
    return c.db.prepare(`SELECT sp.id, sp.pay_no, sp.amount_paise, sp.mode, sp.utr, sp.status, sp.paid_at, s.name supplier_name,
        (SELECT GROUP_CONCAT(pi.invoice_no, ', ') FROM supplier_payment_allocation a JOIN purchase_invoice pi ON pi.id=a.invoice_id WHERE a.payment_id=sp.id) bill_nos
        FROM supplier_payment sp JOIN supplier s ON s.id=sp.supplier_id WHERE sp.tenant_id=? ORDER BY sp.paid_at DESC LIMIT 60`).all(c.tenantId);
  });

  /** Supplier ledger: every debit (invoice) and credit (payment) for one supplier. */
  app.get("/api/suppliers/:id/ledger", async (req) => {
    const c = ctxOf(req); need(c, "purchase.read");
    const { id } = req.params as { id: string };
    const sup = c.db.prepare("SELECT id, name, gstin, phone, payment_terms_days FROM supplier WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!sup) throw notFound("Supplier not found");
    const entries = c.db.prepare(`SELECT a.entry_date, a.entry_type, a.amount_paise, a.source_type, pi.invoice_no,
        CASE WHEN a.source_type='supplier_payment' THEN sp.pay_no ELSE NULL END pay_no
        FROM ap_entry a LEFT JOIN purchase_invoice pi ON pi.id=a.invoice_id LEFT JOIN supplier_payment sp ON sp.id=a.source_id AND a.source_type='supplier_payment'
        WHERE a.tenant_id=? AND a.supplier_id=? ORDER BY a.posted_at DESC, a.created_at DESC LIMIT 100`).all(c.tenantId, id) as any[];
    const balance = (c.db.prepare("SELECT COALESCE(SUM(amount_paise),0) n FROM ap_entry WHERE tenant_id=? AND supplier_id=?").get(c.tenantId, id) as any).n as number;
    return { supplier: sup, balance_paise: balance, entries };
  });

  // ---- 3-way matching: PO ↔ supplier invoice ↔ goods receipt -------------------------------------
  app.get("/api/purchase-invoices/:id/match", async (req) => {
    const c = ctxOf(req); need(c, "purchase.read");
    const { id } = req.params as { id: string };
    const inv = c.db.prepare("SELECT i.id, i.invoice_no, i.po_id, s.name supplier FROM purchase_invoice i JOIN supplier s ON s.id=i.supplier_id WHERE i.id=? AND i.tenant_id=?").get(id, c.tenantId) as any;
    if (!inv) throw notFound("Supplier bill not found");
    const invLines = c.db.prepare(`SELECT l.product_id, p.name product_name, l.qty_pcs billed_pcs, l.free_pcs, l.rate_paise, l.match_status
        FROM purchase_invoice_line l JOIN product p ON p.id=l.product_id WHERE l.invoice_id=? AND l.tenant_id=? ORDER BY l.line_no`).all(id, c.tenantId) as any[];
    // goods receipt lines
    const grn = c.db.prepare("SELECT id, grn_no FROM goods_receipt WHERE invoice_id=? AND tenant_id=?").get(id, c.tenantId) as any;
    const grnLines = grn ? c.db.prepare(`SELECT g.product_id, p.name product_name, g.accepted_pcs, g.damaged_pcs, g.short_pcs, g.free_pcs
        FROM goods_receipt_line g JOIN product p ON p.id=g.product_id WHERE g.grn_id=? AND g.tenant_id=? ORDER BY g.product_id`).all(grn.id, c.tenantId) as any[] : [];
    // PO lines if linked
    const poLines = inv.po_id ? c.db.prepare(`SELECT l.product_id, p.name product_name, l.qty_pcs ordered_pcs, l.rate_paise
        FROM purchase_order_line l JOIN product p ON p.id=l.product_id WHERE l.po_id=? AND l.tenant_id=? ORDER BY l.line_no`).all(inv.po_id, c.tenantId) as any[] : [];
    // build match rows
    const products = new Map<string, any>();
    for (const l of invLines) products.set(l.product_id, { product_id: l.product_id, product_name: l.product_name, billed_pcs: l.billed_pcs, billed_free: l.free_pcs, billed_rate: l.rate_paise, match_status: l.match_status, ordered_pcs: 0, ordered_rate: 0, received_pcs: 0, damaged_pcs: 0, short_pcs: 0 });
    for (const l of poLines) { const r = products.get(l.product_id); if (r) { r.ordered_pcs = l.ordered_pcs; r.ordered_rate = l.rate_paise; } else products.set(l.product_id, { product_id: l.product_id, product_name: l.product_name, billed_pcs: 0, billed_free: 0, billed_rate: 0, match_status: "Missing", ordered_pcs: l.ordered_pcs, ordered_rate: l.rate_paise, received_pcs: 0, damaged_pcs: 0, short_pcs: 0 }); }
    for (const l of grnLines) { const r = products.get(l.product_id); if (r) { r.received_pcs = l.accepted_pcs; r.damaged_pcs = l.damaged_pcs; r.short_pcs = l.short_pcs; } }
    // compute match
    const rows = [...products.values()].map((r) => {
      const qty_match = r.ordered_pcs === 0 || r.billed_pcs === r.ordered_pcs;
      const rate_match = r.ordered_rate === 0 || r.billed_rate === r.ordered_rate;
      const receipt_match = r.received_pcs >= r.billed_pcs + r.billed_free;
      return { ...r, qty_match, rate_match, receipt_match, fully_matched: qty_match && rate_match && receipt_match };
    });
    const all_matched = rows.every((r) => r.fully_matched);
    return { invoice: inv, grn_no: grn?.grn_no ?? null, has_po: !!inv.po_id, rows, all_matched };
  });

  // ---- purchase returns ----------------------------------------------------------------------------
  app.post("/api/purchase-returns", async (req, reply) => {
    const c = ctxOf(req); need(c, "stock.receive");
    const b = z.object({ supplier_id: z.string(), invoice_id: z.string().optional(), reason: z.string().min(3).max(300),
      lines: z.array(z.object({ product_id: z.string(), qty_pcs: z.number().int().min(1).max(1_000_000), rate_paise: z.number().int().min(0), batch_id: z.string().optional(), reason: z.string().max(200).optional() })).min(1).max(100) }).parse(req.body);
    if (!c.db.prepare("SELECT 1 FROM supplier WHERE id=? AND tenant_id=? AND status='Active'").get(b.supplier_id, c.tenantId)) throw notFound("Supplier not found");
    if (b.invoice_id && !c.db.prepare("SELECT 1 FROM purchase_invoice WHERE id=? AND tenant_id=?").get(b.invoice_id, c.tenantId)) throw notFound("Supplier bill not found");
    const id = uid(); let no = ""; let total = 0;
    // Validate products and compute total before inserting anything
    const validated = b.lines.map((l, i) => {
      const p = c.db.prepare("SELECT id, gst_rate_bp, is_active FROM product WHERE id=? AND tenant_id=?").get(l.product_id, c.tenantId) as any;
      if (!p || !p.is_active) throw bad("bad_product", `Line ${i + 1}: product not found or inactive`);
      const lineTotal = l.rate_paise * l.qty_pcs + Math.round((l.rate_paise * l.qty_pcs * p.gst_rate_bp) / 10000);
      total += lineTotal;
      return { ...l, lineTotal };
    });
    c.db.transaction(() => {
      no = nextNumber(c, "PRETURN", fiscalYear(todayIST()), "PR");
      // Parent row first (lines FK to it)
      c.db.prepare("INSERT INTO purchase_return (id, tenant_id, return_no, supplier_id, invoice_id, return_date, reason, total_paise, status, created_by) VALUES (?,?,?,?,?,?,?,?, 'Draft', ?)").run(id, c.tenantId, no, b.supplier_id, b.invoice_id ?? null, todayIST(), b.reason, total, c.userId);
      for (const [i, l] of validated.entries()) {
        c.db.prepare("INSERT INTO purchase_return_line (id, tenant_id, return_id, line_no, product_id, batch_id, qty_pcs, rate_paise, reason) VALUES (?,?,?,?,?,?,?,?,?)").run(uid(), c.tenantId, id, i + 1, l.product_id, l.batch_id ?? null, l.qty_pcs, l.rate_paise, l.reason ?? null);
        // remove stock
        const wh = defaultWarehouse(c);
        const batch = l.batch_id ?? ensureBatch(c, l.product_id);
        postMovement(c, { warehouseId: wh, productId: l.product_id, batchId: batch, bucket: "Saleable", type: "SupplierReturn", qty: -l.qty_pcs, sourceType: "purchase_return", sourceId: id, key: `preturn:${id}:${i}` });
      }
      // create debit AP entry (reduces what we owe)
      c.db.prepare("INSERT INTO ap_entry (id, tenant_id, supplier_id, invoice_id, entry_date, entry_type, amount_paise, source_type, source_id, posting_key, posted_by, posted_at) VALUES (?,?,?,?,?, 'DebitNote', ?, 'purchase_return', ?, ?, ?, ?)").run(uid(), c.tenantId, b.supplier_id, b.invoice_id ?? null, todayIST(), -total, id, `preturn:${id}`, c.userId, nowIso());
      audit(c, "purchase_return.created", "purchase_return", id, null, { return_no: no, supplier_id: b.supplier_id, lines: b.lines.length, total_paise: total });
    })();
    reply.status(201); return { id, return_no: no, total_paise: total };
  });

  app.get("/api/purchase-returns", async (req) => {
    const c = ctxOf(req); need(c, "purchase.read");
    return c.db.prepare(`SELECT pr.id, pr.return_no, pr.return_date, pr.reason, pr.total_paise, pr.status, s.name supplier_name
        FROM purchase_return pr JOIN supplier s ON s.id=pr.supplier_id WHERE pr.tenant_id=? ORDER BY pr.created_at DESC LIMIT 40`).all(c.tenantId);
  });

  app.post("/api/purchase-returns/:id/status", async (req) => {
    const c = ctxOf(req); need(c, "stock.receive");
    const { id } = req.params as { id: string };
    const b = z.object({ status: z.enum(["Sent", "Acknowledged", "Cancelled"]) }).parse(req.body);
    const pr = c.db.prepare("SELECT status FROM purchase_return WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!pr) throw notFound("Purchase return not found");
    const allowed: Record<string, string[]> = { Draft: ["Sent", "Cancelled"], Sent: ["Acknowledged", "Cancelled"] };
    if (!allowed[pr.status]?.includes(b.status)) throw conflict("bad_state", `A ${pr.status} return cannot become ${b.status}`);
    c.db.prepare("UPDATE purchase_return SET status=? WHERE id=?").run(b.status, id);
    audit(c, "purchase_return.status", "purchase_return", id, { status: pr.status }, { status: b.status });
    return { status: b.status };
  });
}
