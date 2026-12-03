import type { Db } from "./db.js";
import { inr } from "./notify.js";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
const dmy = (d: string) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;

/**
 * A collection receipt as a clean page the browser can print or save as PDF. Tamil and English side by side.
 * Returns null when the receipt is not found for this business (and, for a shop, not that shop's).
 */
export function renderReceipt(db: Db, tenantId: string, receiptId: string, onlyRetailerId?: string): string | null {
  const r = db.prepare(`SELECT p.*, rt.name rname, rt.name_ta rname_ta, rt.village rvillage, rt.phone rphone
                         FROM receipt p JOIN retailer rt ON rt.id=p.retailer_id WHERE p.id=? AND p.tenant_id=?`).get(receiptId, tenantId) as any;
  if (!r || (onlyRetailerId && r.retailer_id !== onlyRetailerId)) return null;
  const t = db.prepare("SELECT name, legal_name, gstin, district, address, bank_name, bank_account, ifsc FROM tenant WHERE id=?").get(tenantId) as any;
  const collector = db.prepare("SELECT display_name FROM app_user WHERE id=? AND tenant_id=?").get(r.collected_by, tenantId) as any;
  // allocations — which sales bills this receipt settles
  const allocs = db.prepare(`SELECT ra.amount_paise, si.bill_no FROM receipt_allocation ra JOIN sales_invoice si ON si.id=ra.invoice_id WHERE ra.receipt_id=? AND ra.tenant_id=? ORDER BY si.bill_no`).all(receiptId, tenantId) as any[];
  // cheque or upi details
  const cheque = db.prepare("SELECT cheque_no, cheque_bank, cheque_date, status FROM cheque_detail WHERE receipt_id=? AND tenant_id=?").get(receiptId, tenantId) as any;
  const upi = db.prepare("SELECT utr, payer_vpa, verification FROM upi_detail WHERE receipt_id=? AND tenant_id=?").get(receiptId, tenantId) as any;

  const allocRows = allocs.map((a) => `<tr><td>${esc(a.bill_no)}</td><td class=n>${inr(a.amount_paise)}</td></tr>`).join("");
  const cancelled = r.status === "Cancelled" || r.status === "Reversed" || r.status === "Failed";
  const statusLabel = cancelled ? r.status.toUpperCase() : r.status === "Cleared" ? "CLEARED / சரிபார்க்கப்பட்டது" : "CAPTURED / பதிவானது";

  return `<!doctype html><html lang="ta"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(r.receipt_no)}</title>
<style>
 body{font:14px/1.45 system-ui,"Noto Sans Tamil",sans-serif;color:#222;margin:0;background:#f4efe3}
 .page{max-width:600px;margin:16px auto;background:#fff;padding:24px;border:1px solid #e5d9b8}
 h1{margin:0;font-size:22px} .row{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}
 table{width:100%;border-collapse:collapse;margin-top:12px} th,td{border:1px solid #ccc;padding:6px;text-align:left} th{background:#fff3d0} .n{text-align:right;white-space:nowrap}
 .bar{margin:12px auto;max-width:600px;text-align:right} .bar button{font-size:16px;padding:10px 18px;border:0;border-radius:10px;background:#D98A00;color:#fff;font-weight:700}
 .stamp{color:#b00020;font-size:28px;font-weight:800;border:3px solid #b00020;display:inline-block;padding:2px 12px;transform:rotate(-6deg)}
 .big{font-size:32px;font-weight:800;color:#1B5E20;margin:12px 0}
 .detail{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin-top:8px}
 .detail dt{color:#666} .detail dd{margin:0;font-weight:600}
 @media print{body{background:#fff}.page{border:0;margin:0;padding:0;max-width:none}.bar{display:none}}
</style></head><body>
<div class="bar"><button onclick="window.print()">🖨 Print / PDF · அச்சிடு</button></div>
<div class="page">
 <div class="row"><div><h1>${esc(t.legal_name || t.name)}</h1>${t.address ? `<div>${esc(t.address)}</div>` : ""}<div>${esc(t.district ?? "")}</div></div>
  <div style="text-align:right"><h1>RECEIPT · ரசீது</h1><div>No / எண்: <b>${esc(r.receipt_no)}</b></div><div>Date / தேதி: ${dmy(r.business_date)}</div></div></div>
 <div style="margin-top:12px"><b>Received from / பெற்றது</b><br>${esc(r.rname)}${r.rname_ta ? ` · ${esc(r.rname_ta)}` : ""}<br>${esc(r.rvillage ?? "")}${r.rphone ? ` · 📞 ${esc(r.rphone)}` : ""}</div>
 <div class="big">${inr(r.amount_paise)}</div>
 <dl class="detail">
  <dt>Mode / முறை</dt><dd>${esc(r.mode)}</dd>
  <dt>Status / நிலை</dt><dd>${cancelled ? `<span class="stamp">${statusLabel}</span>` : statusLabel}</dd>
  <dt>Collected by / வசூலித்தவர்</dt><dd>${esc(collector?.display_name ?? "—")}</dd>
  ${cheque ? `<dt>Cheque / காசோலை</dt><dd>${esc(cheque.cheque_no)} · ${esc(cheque.cheque_bank)} · ${dmy(cheque.cheque_date)} · ${esc(cheque.status)}</dd>` : ""}
  ${upi?.utr ? `<dt>UTR</dt><dd>${esc(upi.utr)}</dd>` : ""}
 </dl>
 ${allocs.length ? `<table><thead><tr><th>Bill / பில்</th><th class=n>Amount / தொகை ₹</th></tr></thead><tbody>${allocRows}</tbody></table>` : ""}
 ${r.note ? `<p><small>Note: ${esc(r.note)}</small></p>` : ""}
 <p><small>This is a computer-generated receipt. · இது கணினி மூலம் உருவாக்கப்பட்ட ரசீது.</small></p>
</div></body></html>`;
}
