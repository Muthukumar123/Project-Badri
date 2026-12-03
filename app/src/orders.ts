import { type Ctx } from "./core.js";
import { onHand, reservedPcs } from "./stock.js";
import { uid } from "./db.js";

/**
 * Sets stock aside for open orders, oldest order first. Runs after every goods receipt, new order, cancel and pack.
 * Whatever cannot be covered stays "pending" on the order: asked minus packed minus set aside. Nothing is lost and nobody has to retype it.
 */
export function allocateOpenOrders(c: Ctx): number {
  const lines = c.db.prepare(`SELECT l.id, l.product_id, l.qty_pcs, l.picked_pcs FROM sales_order_line l JOIN sales_order o ON o.id=l.order_id AND o.tenant_id=l.tenant_id
                              WHERE l.tenant_id=? AND o.status IN ('Confirmed','Picking') ORDER BY o.order_date, o.created_at, l.line_no`).all(c.tenantId) as { id: string; product_id: string; qty_pcs: number; picked_pcs: number }[];
  const avail = new Map<string, number>(); let touched = 0;
  for (const l of lines) {
    if (!avail.has(l.product_id)) avail.set(l.product_id, onHand(c, l.product_id) - reservedPcs(c, l.product_id));
    const have = (c.db.prepare("SELECT id, qty_pcs FROM stock_reservation WHERE tenant_id=? AND order_line_id=? AND status='Active'").get(c.tenantId, l.id) as { id: string; qty_pcs: number } | undefined);
    const need = l.qty_pcs - l.picked_pcs - (have?.qty_pcs ?? 0);
    const take = Math.min(need, Math.max(0, avail.get(l.product_id)!));
    if (take <= 0) continue;
    if (have) c.db.prepare("UPDATE stock_reservation SET qty_pcs = qty_pcs + ? WHERE id=?").run(take, have.id);
    else c.db.prepare("INSERT INTO stock_reservation (id, tenant_id, order_line_id, product_id, qty_pcs, status) VALUES (?,?,?,?,?, 'Active')").run(uid(), c.tenantId, l.id, l.product_id, take);
    avail.set(l.product_id, avail.get(l.product_id)! - take); touched++;
  }
  return touched;
}
