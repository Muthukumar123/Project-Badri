import type { FastifyRequest } from "fastify";
import { createHash } from "node:crypto";
import { addDays, type Db, nowIso, uid } from "./db.js";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const bad = (code: string, msg: string) => new ApiError(400, code, msg);
export const forbidden = (msg = "You are not allowed to do this") => new ApiError(403, "forbidden", msg);
export const notFound = (what = "Not found") => new ApiError(404, "not_found", what);
export const conflict = (code: string, msg: string) => new ApiError(409, code, msg);

export interface Ctx {
  db: Db; tenantId: string; userId: string; deviceId: string; roles: string[]; perms: Set<string>; ip: string; reqId: string;
}
declare module "fastify" { interface FastifyRequest { ctx?: Ctx } }

export function ctxOf(req: FastifyRequest): Ctx {
  if (!req.ctx) throw new ApiError(401, "unauthenticated", "Please sign in");
  return req.ctx;
}
export const can = (c: Ctx, perm: string) => c.roles.includes("Owner") || c.perms.has(perm);
export function need(c: Ctx, perm: string) { if (!can(c, perm)) throw forbidden(); }

export function audit(c: Ctx, action: string, entityType: string, entityId: string | null, oldV: unknown, newV: unknown, reason?: string) {
  c.db.prepare(`INSERT INTO audit_event (id, tenant_id, actor_user_id, actor_role, action, entity_type, entity_id, old_json, new_json, reason, ip, device_id, correlation_id)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(uid(), c.tenantId, c.userId, c.roles[0] ?? null, action, entityType, entityId,
         oldV === undefined || oldV === null ? null : JSON.stringify(oldV),
         newV === undefined || newV === null ? null : JSON.stringify(newV),
         reason ?? null, c.ip, c.deviceId || null, c.reqId);
}

/** Gap-free number per tenant, series and financial year, e.g. INV/2026-27/000012 */
export function nextNumber(c: Ctx, series: string, fy: string, prefix: string): string {
  const row = c.db.prepare("SELECT id, next_no FROM number_series WHERE tenant_id=? AND series_code=? AND fiscal_year=?").get(c.tenantId, series, fy) as { id: string; next_no: number } | undefined;
  let n: number;
  if (!row) {
    c.db.prepare("INSERT INTO number_series (id, tenant_id, series_code, fiscal_year, prefix, next_no) VALUES (?,?,?,?,?,2)").run(uid(), c.tenantId, series, fy, prefix);
    n = 1;
  } else {
    n = row.next_no;
    c.db.prepare("UPDATE number_series SET next_no = next_no + 1 WHERE id=?").run(row.id);
  }
  return `${prefix}/${fy}/${String(n).padStart(6, "0")}`;
}

export function policy(c: Ctx, key: string, dflt: string): string {
  const r = c.db.prepare("SELECT policy_value v FROM tenant_policy WHERE tenant_id=? AND policy_key=?").get(c.tenantId, key) as { v: string } | undefined;
  return r?.v ?? dflt;
}

/** Runs the handler once per Idempotency-Key. A retry or double tap gets the same answer and does nothing twice. */
export function withIdempotency<T>(c: Ctx, key: string | undefined, payload: unknown, run: () => { status: number; body: T }): { status: number; body: T; replay: boolean } {
  if (!key) return { ...run(), replay: false };
  const hash = createHash("sha256").update(JSON.stringify(payload ?? null)).digest("hex");
  const hit = c.db.prepare("SELECT request_hash h, response_status s, response_body b FROM idempotency_record WHERE tenant_id=? AND idem_key=? AND expires_at > ?").get(c.tenantId, key, nowIso()) as { h: string; s: number; b: string | null } | undefined;
  if (hit) {
    if (hit.h !== hash) throw conflict("idempotency_mismatch", "This request key was already used with different data");
    return { status: hit.s, body: (hit.b ? JSON.parse(hit.b) : null) as T, replay: true };
  }
  const out = run();
  c.db.prepare("DELETE FROM idempotency_record WHERE tenant_id=? AND idem_key=?").run(c.tenantId, key);
  c.db.prepare("INSERT INTO idempotency_record (tenant_id, idem_key, request_hash, response_status, response_body, expires_at) VALUES (?,?,?,?,?,?)")
    .run(c.tenantId, key, hash, out.status, JSON.stringify(out.body), new Date(Date.now() + 48 * 3600e3).toISOString());
  return { ...out, replay: false };
}

export const money = (n: number) => Math.round(n);
export { addDays };
