import type { FastifyInstance } from "fastify";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { audit, bad, conflict, ctxOf, need, nextNumber, notFound } from "../core.js";
import { fiscalYear, nowIso, todayIST, uid } from "../db.js";
import { ocrOn, runAnalyzer, toDraft } from "../ocr.js";
import type { AppOpts } from "../app.js";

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
    const c = ctxOf(req); need(c, "stock.receive");
    if (!root) throw bad("no_storage", "Files cannot be kept on this server");
    const b = z.object({ kind: z.enum(["SupplierInvoice", "PurchaseOrder"]), filename: z.string().max(150), mime: z.string(), data: z.string().min(10) }).parse(req.body);
    const ext = TYPES[b.mime]; if (!ext) throw bad("bad_type", "Send a PDF, JPG or PNG file");
    const buf = Buffer.from(b.data, "base64"); if (!buf.length) throw bad("empty", "The file is empty");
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
        const draft = toDraft(c.db, c.tenantId, await runAnalyzer(buf, b.mime));
        c.db.prepare("INSERT INTO document_extraction (id, tenant_id, document_id, engine, extracted_json, confidence) VALUES (?,?,?,?,?,NULL)").run(uid(), c.tenantId, id, draft.engine, JSON.stringify(draft));
        c.db.prepare("UPDATE document SET status='NeedsReview' WHERE id=?").run(id); read = "done";
      } catch (e) { error = (e as Error).message.slice(0, 250); c.db.prepare("UPDATE document SET status='NeedsReview' WHERE id=?").run(id); read = "failed"; }
    } else c.db.prepare("UPDATE document SET status='NeedsReview' WHERE id=?").run(id);
    reply.status(201); return { id, read, error };
  });

  const meta = (r: any) => { const [, kind, name] = String(r.blob_key).split("|"); return { id: r.id, kind: kind ?? "SupplierInvoice", filename: name ?? "", status: r.status, mime: r.mime_type, uploaded_at: r.created_at, uploaded_by: r.uploaded_by_name }; };
  app.get("/api/documents", async (req) => {
    const c = ctxOf(req); need(c, "purchase.read");
    return (c.db.prepare("SELECT d.*, u.display_name uploaded_by_name FROM document d JOIN app_user u ON u.id=d.uploaded_by WHERE d.tenant_id=? AND d.doc_type IN ('SupplierInvoice','Other') ORDER BY d.created_at DESC LIMIT 60").all(c.tenantId) as any[]).map(meta);
  });
  app.get("/api/documents/:id", async (req) => {
    const c = ctxOf(req); need(c, "purchase.read"); const { id } = req.params as { id: string };
    const r = c.db.prepare("SELECT d.*, u.display_name uploaded_by_name FROM document d JOIN app_user u ON u.id=d.uploaded_by WHERE d.id=? AND d.tenant_id=?").get(id, c.tenantId) as any; if (!r) throw notFound("File not found");
    const ex = c.db.prepare("SELECT extracted_json FROM document_extraction WHERE document_id=? AND tenant_id=? ORDER BY created_at DESC LIMIT 1").get(id, c.tenantId) as any;
    return { ...meta(r), draft: ex ? JSON.parse(ex.extracted_json) : null };
  });
  app.get("/api/documents/:id/file", async (req, reply) => {
    const c = ctxOf(req); need(c, "purchase.read"); const { id } = req.params as { id: string };
    const r = c.db.prepare("SELECT blob_key, mime_type FROM document WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any; if (!r || !root) throw notFound("File not found");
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
}
