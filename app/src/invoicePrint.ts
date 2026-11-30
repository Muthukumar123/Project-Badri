import type { Db } from "./db.js";
import { inr } from "./notify.js";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
const dmy = (d: string) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;
const pct = (bp: number) => `${(bp / 100).toFixed(bp % 100 ? 1 : 0)}%`;

/**
 * A bill as a clean page the browser can print or save as PDF. Tamil and English side by side.
 * GST is split half CGST and half SGST (the shop and the trader are in the same state).
 * Returns null when the bill is not found for this business (and, for a shop, not that shop's).
 */
export function renderInvoice(db: Db, tenantId: string, invoiceId: string, onlyRetailerId?: string): string | null {
  const inv = db.prepare(`SELECT i.*, r.name rname, r.name_ta rname_ta, r.address raddr, r.village rvillage, r.gstin rgstin, r.phone rphone, r.village rstate FROM sales_invoice i JOIN retailer r ON r.id=i.retailer_id WHERE i.id=? AND i.tenant_id=?`).get(invoiceId, tenantId) as any;
  if (!inv || (onlyRetailerId && inv.retailer_id !== onlyRetailerId)) return null;
  const t = db.prepare("SELECT name, legal_name, gstin, district, address, bank_name, bank_account, ifsc, state_code FROM tenant WHERE id=?").get(tenantId) as any;
  const lines = db.prepare(`SELECT l.*, p.name pname, p.name_ta pname_ta, p.hsn FROM sales_invoice_line l JOIN product p ON p.id=l.product_id WHERE l.invoice_id=? AND l.tenant_id=? ORDER BY l.line_no`).all(invoiceId, tenantId) as any[];
  const byRate = new Map<number, { taxable: number; tax: number }>();
  for (const l of lines) { const x = byRate.get(l.gst_rate_bp) ?? { taxable: 0, tax: 0 }; x.taxable += l.taxable_paise; x.tax += l.tax_paise; byRate.set(l.gst_rate_bp, x); }
  const rows = lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.pname)}${l.pname_ta ? `<br><small>${esc(l.pname_ta)}</small>` : ""}<br><small>HSN ${esc(l.hsn)}</small></td><td class=n>${l.qty_pcs}${l.free_pcs ? ` + ${l.free_pcs}` : ""}</td><td class=n>${inr(l.rate_paise)}</td><td class=n>${l.discount_paise ? inr(l.discount_paise) : "–"}</td><td class=n>${inr(l.taxable_paise)}</td><td class=n>${pct(l.gst_rate_bp)}</td><td class=n>${inr(l.taxable_paise + l.tax_paise)}</td></tr>`).join("");
  const taxRows = [...byRate.entries()].sort((a, b) => a[0] - b[0]).map(([bp, x]) => `<tr><td>${pct(bp)}</td><td class=n>${inr(x.taxable)}</td><td class=n>${inr(Math.floor(x.tax / 2))}</td><td class=n>${inr(x.tax - Math.floor(x.tax / 2))}</td></tr>`).join("");
  const cancelled = inv.status === "Cancelled";
  return `<!doctype html><html lang="ta"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(inv.bill_no)}</title>
<style>
 body{font:14px/1.45 system-ui,"Noto Sans Tamil",sans-serif;color:#222;margin:0;background:#f4efe3}
 .page{max-width:820px;margin:16px auto;background:#fff;padding:24px;border:1px solid #e5d9b8}
 h1{margin:0;font-size:22px} .row{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}
 table{width:100%;border-collapse:collapse;margin-top:12px} th,td{border:1px solid #ccc;padding:6px;text-align:left;vertical-align:top} th{background:#fff3d0} .n{text-align:right;white-space:nowrap}
 small{color:#666} .tot td{font-weight:700} .bar{margin:12px auto;max-width:820px;text-align:right} .bar button{font-size:16px;padding:10px 18px;border:0;border-radius:10px;background:#D98A00;color:#fff;font-weight:700}
 .stamp{color:#b00020;font-size:28px;font-weight:800;border:3px solid #b00020;display:inline-block;padding:2px 12px;transform:rotate(-6deg)}
 @media print{body{background:#fff}.page{border:0;margin:0;padding:0;max-width:none}.bar{display:none}}
</style></head><body>
<div class="bar"><button onclick="window.print()">🖨 Print / PDF · அச்சிடு</button></div>
<div class="page">
 <div class="row"><div><h1>${esc(t.legal_name || t.name)}</h1>${t.address ? `<div>${esc(t.address)}</div>` : ""}<div>${esc(t.district ?? "")}</div>${t.gstin ? `<div>GSTIN: ${esc(t.gstin)}</div>` : ""}</div>
  <div style="text-align:right"><h1>TAX INVOICE · வரி பில்</h1><div>No / எண்: <b>${esc(inv.bill_no)}</b></div><div>Date / தேதி: ${dmy(inv.bill_date)}</div><div>Due / கெடு: ${dmy(inv.due_date)}</div>${cancelled ? '<div class="stamp">CANCELLED</div>' : ""}</div></div>
 <div style="margin-top:12px"><b>Bill to / பெறுபவர்</b><br>${esc(inv.rname)}${inv.rname_ta ? ` · ${esc(inv.rname_ta)}` : ""}<br>${esc([inv.raddr, inv.rvillage].filter(Boolean).join(", "))}${inv.rgstin ? `<br>GSTIN: ${esc(inv.rgstin)}` : ""}${inv.rphone ? `<br>📞 ${esc(inv.rphone)}` : ""}</div>
 <table><thead><tr><th>#</th><th>Item / பொருள்</th><th class=n>Qty</th><th class=n>Rate ₹</th><th class=n>Disc ₹</th><th class=n>Taxable ₹</th><th class=n>GST</th><th class=n>Amount ₹</th></tr></thead><tbody>${rows}</tbody></table>
 <div class="row"><table style="width:55%"><thead><tr><th>GST</th><th class=n>Taxable</th><th class=n>CGST</th><th class=n>SGST</th></tr></thead><tbody>${taxRows}</tbody></table>
  <table style="width:40%"><tbody><tr><td>Taxable / வரிக்கு முன்</td><td class=n>${inr(inv.taxable_paise)}</td></tr><tr><td>GST / வரி</td><td class=n>${inr(inv.tax_paise)}</td></tr><tr><td>Round off</td><td class=n>${inr(inv.round_off_paise)}</td></tr><tr class="tot"><td>Total / மொத்தம்</td><td class=n>${inr(inv.total_paise)}</td></tr></tbody></table></div>
 ${t.bank_name ? `<p><small><b>Bank</b>: ${esc(t.bank_name)}${t.bank_account ? ` · A/C ${esc(t.bank_account)}` : ""}${t.ifsc ? ` · IFSC ${esc(t.ifsc)}` : ""}</small></p>` : ""}
 <p><small>Place of supply / வழங்கல் இடம்: ${esc(inv.rstate ?? t.district ?? "")} (State code ${esc(t.state_code ?? "33")})</small></p>
 <p><small>Goods once delivered are accepted as received unless reported on the same day. This is a computer-generated bill. · இது கணினி மூலம் உருவாக்கப்பட்ட பில்.</small></p>
</div></body></html>`;
}
