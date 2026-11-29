import { can, forbidden, notFound, type Ctx } from "./core.js";

/** Beats this user may work on `date`. null means every beat. Salesmen and delivery staff see only their own beats. */
export function beatScope(c: Ctx, date: string): string[] | null {
  if (can(c, "scope.all_beats")) return null;
  const rows = c.db.prepare("SELECT DISTINCT beat_id FROM beat_staff WHERE tenant_id=? AND user_id=? AND valid_from<=? AND (valid_to IS NULL OR valid_to>=?)").all(c.tenantId, c.userId, date, date) as { beat_id: string }[];
  return rows.map((r) => r.beat_id);
}

export function assertRetailerInScope(c: Ctx, retailerId: string, date: string): { id: string; beat_id: string | null; name: string; status: string } {
  const r = c.db.prepare("SELECT id, beat_id, name, status FROM retailer WHERE id=? AND tenant_id=?").get(retailerId, c.tenantId) as any;
  if (!r) throw notFound("Shop not found");
  const sc = beatScope(c, date);
  if (sc && !(r.beat_id && sc.includes(r.beat_id))) throw forbidden("This shop is not on your route");
  return r;
}

export function inClause(ids: string[]): string { return ids.length ? ids.map(() => "?").join(",") : "NULL"; }
