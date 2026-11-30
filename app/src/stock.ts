import { conflict, policy, type Ctx } from "./core.js";
import { nowIso, todayIST, uid } from "./db.js";

/**
 * The stock journal. Stock on hand is never stored: it is the sum of movements, so every rise and fall has a row, a reason and a person.
 * Pieces are whole numbers. A movement is never edited; a mistake is cancelled by an opposite movement that points back at it.
 */
export type Bucket = "Saleable" | "Damaged" | "Quarantine";
export type MoveType = "GRN" | "Sale" | "SalesReturn" | "Damage" | "CountAdjust" | "Adjustment" | "Transfer" | "SupplierReturn";

export function defaultWarehouse(c: Ctx): string {
  const w = c.db.prepare("SELECT id FROM warehouse WHERE tenant_id=? ORDER BY is_default DESC, created_at LIMIT 1").get(c.tenantId) as { id: string } | undefined;
  if (w) return w.id;
  const id = uid();
  c.db.prepare("INSERT INTO warehouse (id, tenant_id, name, is_default) VALUES (?,?, 'Main godown', 1)").run(id, c.tenantId);
  return id;
}

/** A product with no batch printed on the carton still gets one batch, "NA", so every movement has a place to sit. */
export function ensureBatch(c: Ctx, productId: string, batchNo?: string | null, expiry?: string | null): string {
  const no = (batchNo ?? "").trim() || "NA";
  const row = c.db.prepare("SELECT id, expiry_date FROM stock_batch WHERE tenant_id=? AND product_id=? AND batch_no=?").get(c.tenantId, productId, no) as { id: string; expiry_date: string | null } | undefined;
  if (row) { if (expiry && !row.expiry_date) c.db.prepare("UPDATE stock_batch SET expiry_date=? WHERE id=?").run(expiry, row.id); return row.id; }
  const id = uid();
  c.db.prepare("INSERT INTO stock_batch (id, tenant_id, product_id, batch_no, expiry_date) VALUES (?,?,?,?,?)").run(id, c.tenantId, productId, no, expiry ?? null);
  return id;
}

export function onHand(c: Ctx, productId: string, bucket: Bucket = "Saleable"): number {
  return (c.db.prepare("SELECT COALESCE(SUM(qty_delta_pcs),0) n FROM stock_movement WHERE tenant_id=? AND product_id=? AND bucket=?").get(c.tenantId, productId, bucket) as { n: number }).n;
}
export function reservedPcs(c: Ctx, productId: string): number {
  return (c.db.prepare("SELECT COALESCE(SUM(qty_pcs),0) n FROM stock_reservation WHERE tenant_id=? AND product_id=? AND status='Active'").get(c.tenantId, productId) as { n: number }).n;
}

export function postMovement(c: Ctx, m: { warehouseId: string; productId: string; batchId: string; bucket: Bucket; type: MoveType; qty: number; sourceType: string; sourceId: string; key: string; reversalOf?: string | null }): string {
  if (!Number.isInteger(m.qty) || m.qty === 0) throw new Error("stock movement must be a non-zero whole number of pieces");
  const id = uid();
  c.db.prepare(`INSERT INTO stock_movement (id, tenant_id, warehouse_id, product_id, batch_id, bucket, movement_type, qty_delta_pcs, source_type, source_id, posting_key, reversal_of_id, event_at, posted_by)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, c.tenantId, m.warehouseId, m.productId, m.batchId, m.bucket, m.type, m.qty, m.sourceType, m.sourceId, m.key, m.reversalOf ?? null, nowIso(), c.userId);
  return id;
}

/**
 * Takes `qty` pieces out for a sale, earliest expiry first, so old stock leaves before new. Returns what was taken from which batch.
 * Stock that is already past its expiry date is never picked: it has to be written off instead.
 * If the book stock is not enough the sale is refused, so the books can never say less than nothing. A trader who would rather
 * let a loaded truck bill anyway, and fix the count later, turns `stock_block_negative` off.
 */
export function takeForSale(c: Ctx, productId: string, qty: number, sourceType: string, sourceId: string, keyBase: string): { batchId: string; qty: number }[] {
  const wh = defaultWarehouse(c);
  const today = todayIST();
  const rows = c.db.prepare(`SELECT m.batch_id b, SUM(m.qty_delta_pcs) n FROM stock_movement m JOIN stock_batch s ON s.id=m.batch_id
                             WHERE m.tenant_id=? AND m.product_id=? AND m.bucket='Saleable' AND (s.expiry_date IS NULL OR s.expiry_date >= ?)
                             GROUP BY m.batch_id HAVING SUM(m.qty_delta_pcs) > 0
                             ORDER BY (s.expiry_date IS NULL), s.expiry_date, s.created_at`).all(c.tenantId, productId, today) as { b: string; n: number }[];
  let left = qty; const out: { batchId: string; qty: number }[] = [];
  for (const r of rows) { if (left <= 0) break; const t = Math.min(left, r.n); out.push({ batchId: r.b, qty: t }); left -= t; }
  if (left > 0) {
    if (policy(c, "stock_block_negative", "1") === "1") {
      const expired = (c.db.prepare(`SELECT COALESCE(SUM(m.qty_delta_pcs),0) n FROM stock_movement m JOIN stock_batch s ON s.id=m.batch_id
                                     WHERE m.tenant_id=? AND m.product_id=? AND m.bucket='Saleable' AND s.expiry_date < ?`).get(c.tenantId, productId, today) as any).n as number;
      throw conflict("no_stock", expired > 0
        ? `Not enough stock for this item. ${expired} pieces are past their expiry date and cannot be sold`
        : "Not enough stock for this item. Take the goods in first, or correct the count");
    }
    out.push({ batchId: ensureBatch(c, productId), qty: left });
  }
  for (const t of out) postMovement(c, { warehouseId: wh, productId, batchId: t.batchId, bucket: "Saleable", type: "Sale", qty: -t.qty, sourceType, sourceId, key: `${keyBase}:${t.batchId}` });
  return out;
}

/** Cancels every Sale movement of one source by posting the opposite, once. */
export function reverseSale(c: Ctx, sourceType: string, sourceId: string, type: MoveType = "SalesReturn") {
  const rows = c.db.prepare(`SELECT m.* FROM stock_movement m WHERE m.tenant_id=? AND m.source_type=? AND m.source_id=? AND m.movement_type='Sale'
                             AND NOT EXISTS (SELECT 1 FROM stock_movement x WHERE x.tenant_id=m.tenant_id AND x.reversal_of_id=m.id)`).all(c.tenantId, sourceType, sourceId) as any[];
  for (const m of rows) postMovement(c, { warehouseId: m.warehouse_id, productId: m.product_id, batchId: m.batch_id, bucket: m.bucket, type, qty: -m.qty_delta_pcs, sourceType, sourceId, key: `rev:${m.id}`, reversalOf: m.id });
}
