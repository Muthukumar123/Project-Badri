import type { Db } from "./db.js";

/**
 * Reading a supplier invoice or purchase order from a photo or PDF with Azure AI Document Intelligence (prebuilt invoice model).
 * Switched on by DOCINT_ENDPOINT and DOCINT_KEY. The free tier (F0) reads 500 pages a month at no charge.
 * What it reads is only ever a DRAFT: a person checks it on the review screen before any stock or money is recorded.
 */
export type Analyzer = (file: Buffer, mime: string, model?: string) => Promise<any>;
let analyzer: Analyzer | undefined = fromEnv();
export const setAnalyzer = (a: Analyzer | undefined) => { analyzer = a; };
export const ocrOn = () => !!analyzer;
export const runAnalyzer = (file: Buffer, mime: string, model = "prebuilt-invoice") => { if (!analyzer) throw new Error("OCR is not switched on"); return analyzer(file, mime, model); };

function fromEnv(env: NodeJS.ProcessEnv = process.env): Analyzer | undefined {
  const endpoint = env.DOCINT_ENDPOINT?.replace(/\/+$/, ""), key = env.DOCINT_KEY;
  if (!endpoint || !key) return undefined;
  return async (file, _mime, model = "prebuilt-invoice") => {
    const body = JSON.stringify({ base64Source: file.toString("base64") });
    const headers = { "Ocp-Apim-Subscription-Key": key, "Content-Type": "application/json" };
    let start = await fetch(`${endpoint}/documentintelligence/documentModels/${model}:analyze?api-version=2024-11-30`, { method: "POST", headers, body, signal: AbortSignal.timeout(30000) });
    if (start.status === 404) start = await fetch(`${endpoint}/formrecognizer/documentModels/${model}:analyze?api-version=2023-07-31`, { method: "POST", headers, body, signal: AbortSignal.timeout(30000) });
    if (start.status !== 202) throw new Error(`The reading service answered ${start.status}: ${(await start.text()).slice(0, 200)}`);
    const where = start.headers.get("operation-location"); if (!where) throw new Error("The reading service gave no result address");
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const r = await fetch(where, { headers: { "Ocp-Apim-Subscription-Key": key }, signal: AbortSignal.timeout(20000) }); const j: any = await r.json();
      if (j.status === "succeeded") return j.analyzeResult;
      if (j.status === "failed") throw new Error(j.error?.message ?? "The reading service could not read this file");
    }
    throw new Error("The reading service took too long");
  };
}

const val = (f: any): any => f == null ? undefined : f.valueString ?? f.valueNumber ?? f.valueDate ?? f.content ?? f.valueCurrency?.amount ?? f.valueInteger;
const money = (f: any): number | undefined => { const n = f?.valueCurrency?.amount ?? f?.valueNumber ?? (f?.content ? Number(String(f.content).replace(/[^\d.\-]/g, "")) : undefined); return Number.isFinite(n) ? Math.round(n * 100) : undefined; };
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 1));
const tight = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** How alike two product names are, 0 to 1. Spacing and punctuation are ignored, so "12X240JAR" and "12x240 Jar" count as the same. */
function likeness(a: string, b: string): number {
  const ta = tight(a), tb = tight(b);
  if (ta && tb && (ta.includes(tb) || tb.includes(ta)) && Math.min(ta.length, tb.length) >= 10) return 1;
  const wa = words(a), wb = words(b); let hit = 0;
  for (const w of wb) if (wa.has(w) || [...wa].some((x) => x.length > 3 && (x.includes(w) || w.includes(x)))) hit++;
  return hit / Math.max(wb.size, 1);
}

export interface DraftLine { description: string; product_code?: string; qty?: number; unit_price_paise?: number; amount_paise?: number; product_id?: string; product_name?: string; match: "alias" | "code" | "name" | "none" }
export interface Draft { engine: string; supplier_id?: string; supplier_name?: string; supplier_gstin?: string; invoice_no?: string; date?: string; total_paise?: number; subtotal_paise?: number; tax_paise?: number; lines: DraftLine[] }

/** Turns what the reader found into a draft in our own words: which supplier, which of OUR products each line is, quantities and prices. */
export function toDraft(db: Db, tenantId: string, result: any): Draft {
  const doc = result?.documents?.[0]?.fields ?? {};
  const d: Draft = { engine: "azure-document-intelligence", lines: [] };
  d.supplier_name = val(doc.VendorName); d.supplier_gstin = (val(doc.VendorTaxId) ?? "").toString().replace(/[^A-Z0-9]/gi, "").toUpperCase() || undefined;
  d.invoice_no = val(doc.InvoiceId)?.toString(); d.date = val(doc.InvoiceDate) ?? undefined;
  d.total_paise = money(doc.InvoiceTotal); d.subtotal_paise = money(doc.SubTotal); d.tax_paise = money(doc.TotalTax);
  const sups = db.prepare("SELECT id, name, gstin FROM supplier WHERE tenant_id=? AND status='Active'").all(tenantId) as any[];
  const sup = sups.find((s) => d.supplier_gstin && s.gstin === d.supplier_gstin) ?? sups.find((s) => d.supplier_name && (s.name.toLowerCase().includes(d.supplier_name.toLowerCase().slice(0, 8)) || d.supplier_name.toLowerCase().includes(s.name.toLowerCase().slice(0, 8))));
  if (sup) { d.supplier_id = sup.id; d.supplier_name = sup.name; }
  const prods = (db.prepare("SELECT id, sku_code, name, hsn FROM product WHERE tenant_id=? AND is_active=1").all(tenantId) as any[]).map((p) => ({ ...p, w: words(p.name) }));
  const aliases = db.prepare("SELECT product_id, alias_text FROM product_alias WHERE tenant_id=?").all(tenantId) as any[];
  for (const it of doc.Items?.valueArray ?? []) {
    const o = it.valueObject ?? {}; const desc = (val(o.Description) ?? "").toString().replace(/\s+/g, " ").trim(); if (!desc && !o.Amount) continue;
    const code = val(o.ProductCode)?.toString();
    const line: DraftLine = { description: desc, product_code: code, qty: undefined, unit_price_paise: money(o.UnitPrice), amount_paise: money(o.Amount), match: "none" };
    // A quantity read off a bill is often the HSN code or a price by mistake. Keep it only when it looks like a quantity,
    // and work it out from the amount and the rate when those two agree.
    const read = typeof o.Quantity?.valueNumber === "number" ? o.Quantity.valueNumber : undefined;
    const fromMoney = line.amount_paise && line.unit_price_paise ? Math.round(line.amount_paise / line.unit_price_paise) : undefined;
    if (read != null && read > 0 && read <= 100000 && Number.isInteger(read) && String(read).length < 7) line.qty = read;
    if (line.qty == null && fromMoney && fromMoney > 0 && fromMoney <= 100000) line.qty = fromMoney;
    else if (line.qty != null && fromMoney && Math.abs(fromMoney - line.qty) > Math.max(2, line.qty * 0.2)) line.qty = fromMoney;
    const al = aliases.find((a) => a.alias_text.toLowerCase() === desc.toLowerCase());
    const byCode = code ? prods.find((p) => p.sku_code.toLowerCase() === code.toLowerCase()) : undefined;
    let hit = al ? prods.find((p) => p.id === al.product_id) : undefined, how: DraftLine["match"] = al ? "alias" : "none";
    if (!hit && byCode) { hit = byCode; how = "code"; }
    if (!hit) {   // the product whose name is most like the line, if it is like enough
      let best: any, score = 0;
      for (const p of prods) { const s = likeness(desc, p.name); if (s > score) { score = s; best = p; } }
      if (best && score >= 0.55) { hit = best; how = "name"; }
    }
    if (hit) { line.product_id = hit.id; line.product_name = hit.name; line.match = how; }
    d.lines.push(line);
  }
  return d;
}

export interface SheetRow { text: string; bill_no?: string; amount_paise?: number; retailer_id?: string; retailer_name?: string; match: "name" | "none" }
export interface SheetDraft { engine: "azure-document-intelligence"; kind: "CollectionSheet" | "DeliverySheet"; rows: SheetRow[]; total_paise: number; names_on_sheet: string[] }

const amount = (t: string): number | undefined => { const m = /(\d[\d,]{1,8})(?:\.(\d{1,2}))?$/.exec(t.replace(/\s/g, "")); if (!m) return undefined; const n = Number(m[1]!.replace(/,/g, "")); return Number.isFinite(n) && n > 0 && n < 10_000_000 ? n * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0) : undefined; };

/**
 * A salesman's own day sheet — the paper list of shop, bill number and amount — read into rows we can check.
 * Handwriting is never trusted: every row is matched to a shop only as a suggestion, and a person confirms each one before anything is recorded.
 */
export function toSheetDraft(db: Db, tenantId: string, result: any, kind: SheetDraft["kind"]): SheetDraft {
  const shops = (db.prepare("SELECT id, name FROM retailer WHERE tenant_id=? AND status<>'Closed'").all(tenantId) as any[]);
  const rows: SheetRow[] = [];
  const cells = (t: any, r: number) => (t.cells as any[]).filter((c) => c.rowIndex === r).sort((a, b) => a.columnIndex - b.columnIndex).map((c) => String(c.content ?? "").trim());
  for (const t of result?.tables ?? []) {
    for (let r = 0; r < t.rowCount; r++) {
      const line = cells(t, r); if (!line.length) continue;
      const text = line.join(" ").replace(/\s+/g, " ").trim(); if (text.length < 3) continue;
      const money = line.map(amount).filter((x): x is number => x != null);
      const bill = line.map((c) => /^\d{3,6}$/.exec(c.trim())?.[0]).find(Boolean);
      let best: any, score = 0;
      for (const sh of shops) { const s = likeness(text, sh.name); if (s > score) { score = s; best = sh; } }
      const row: SheetRow = { text, bill_no: bill, amount_paise: money.length ? money[money.length - 1] : undefined, match: "none" };
      if (best && score >= 0.5) { row.retailer_id = best.id; row.retailer_name = best.name; row.match = "name"; }
      if (row.amount_paise || row.retailer_id) rows.push(row);
    }
  }
  return { engine: "azure-document-intelligence", kind, rows, total_paise: rows.reduce((s, r) => s + (r.amount_paise ?? 0), 0), names_on_sheet: rows.map((r) => r.text) };
}
