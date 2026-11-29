import { ApiError, audit, conflict, notFound, type Ctx } from "./core.js";
import { nowIso, uid } from "./db.js";

export function ensureVisit(c: Ctx, retailerId: string, date: string, beatId: string | null): string {
  const v = c.db.prepare("SELECT id FROM retailer_visit WHERE tenant_id=? AND retailer_id=? AND visit_date=?").get(c.tenantId, retailerId, date) as { id: string } | undefined;
  if (v) return v.id;
  const id = uid();
  c.db.prepare("INSERT INTO retailer_visit (id, tenant_id, retailer_id, visit_date, beat_id, assigned_to, status) VALUES (?,?,?,?,?,?, 'InProgress')").run(id, c.tenantId, retailerId, date, beatId, c.userId);
  return id;
}

export interface PostResult { entries: number; unallocated_paise: number }

/** Posts a cleared receipt to the shop's account. Allocated parts go to their bill, the rest sits on the shop. */
export function postReceipt(c: Ctx, receiptId: string, date: string): PostResult {
  const r = c.db.prepare("SELECT id, retailer_id, amount_paise FROM receipt WHERE id=? AND tenant_id=?").get(receiptId, c.tenantId) as any;
  const allocs = c.db.prepare("SELECT id, invoice_id, legacy_bill_no, amount_paise FROM receipt_allocation WHERE receipt_id=? AND tenant_id=? AND status='Proposed'").all(receiptId, c.tenantId) as any[];
  const ins = c.db.prepare(`INSERT INTO ar_entry (id, tenant_id, retailer_id, invoice_id, entry_date, entry_type, amount_paise, source_type, source_id, posting_key, posted_by, posted_at)
                            VALUES (?,?,?,?,?, 'Receipt', ?, 'receipt', ?, ?, ?, ?)`);
  let used = 0, n = 0;
  for (const a of allocs) {
    let amt = a.amount_paise;
    if (a.invoice_id) {
      const bal = (c.db.prepare("SELECT balance_paise b FROM v_invoice_balance WHERE tenant_id=? AND invoice_id=?").get(c.tenantId, a.invoice_id) as any)?.b ?? 0;
      amt = Math.min(amt, Math.max(bal, 0)); // never push a bill below zero; the rest becomes an advance on the shop
    }
    if (amt > 0) { ins.run(uid(), c.tenantId, r.retailer_id, a.invoice_id, date, -amt, receiptId, `receipt:${receiptId}:${a.id}`, c.userId, nowIso()); used += amt; n++; }
    c.db.prepare("UPDATE receipt_allocation SET status='Posted' WHERE id=?").run(a.id);
  }
  const rest = r.amount_paise - used;
  if (rest > 0) { ins.run(uid(), c.tenantId, r.retailer_id, null, date, -rest, receiptId, `receipt:${receiptId}:rest`, c.userId, nowIso()); n++; }
  return { entries: n, unallocated_paise: rest };
}

/** Marks a receipt cleared and posts it. Caller wraps this in a transaction. */
export function clearReceipt(c: Ctx, receiptId: string, date: string) {
  const r = c.db.prepare("SELECT status FROM receipt WHERE id=? AND tenant_id=?").get(receiptId, c.tenantId) as { status: string } | undefined;
  if (!r) throw notFound("Receipt not found");
  if (!["Captured", "InHandover"].includes(r.status)) throw conflict("bad_state", `Receipt is ${r.status}, it cannot be cleared`);
  c.db.prepare("UPDATE receipt SET status='Cleared', cleared_at=?, cleared_by=? WHERE id=?").run(nowIso(), c.userId, receiptId);
  return postReceipt(c, receiptId, date);
}

/** Reverses everything a receipt posted. History stays; new rows cancel the old ones. */
export function reverseReceipt(c: Ctx, receiptId: string, date: string, reason: string) {
  const rows = c.db.prepare(`SELECT e.* FROM ar_entry e WHERE e.tenant_id=? AND e.source_type='receipt' AND e.source_id=? AND e.entry_type='Receipt'
                             AND NOT EXISTS (SELECT 1 FROM ar_entry x WHERE x.tenant_id=e.tenant_id AND x.reversal_of_id=e.id)`).all(c.tenantId, receiptId) as any[];
  for (const e of rows) {
    c.db.prepare(`INSERT INTO ar_entry (id, tenant_id, retailer_id, invoice_id, entry_date, entry_type, amount_paise, source_type, source_id, posting_key, reversal_of_id, posted_by, posted_at, note)
                  VALUES (?,?,?,?,?, 'Reversal', ?, 'receipt', ?, ?, ?, ?, ?, ?)`).run(uid(), c.tenantId, e.retailer_id, e.invoice_id, date, -e.amount_paise, receiptId, `rev:${e.id}`, e.id, c.userId, nowIso(), reason);
  }
  c.db.prepare("UPDATE receipt_allocation SET status='Reversed' WHERE receipt_id=? AND tenant_id=?").run(receiptId, c.tenantId);
  return rows.length;
}
export { ApiError, audit };
