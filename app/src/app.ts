import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { z, ZodError } from "zod";
import type { Db } from "./db.js";
import { ApiError, ctxOf, can, type Ctx } from "./core.js";
import { readSession } from "./security.js";
import { authRoutes } from "./routes/auth.js";
import { masterRoutes } from "./routes/masters.js";
import { moneyRoutes } from "./routes/money.js";
import { handoverRoutes } from "./routes/handover.js";
import { dueRoutes } from "./routes/dues.js";
import { upiRoutes } from "./routes/upi.js";
import { creditRoutes } from "./routes/credit.js";
import { importRoutes } from "./routes/import.js";
import { messageRoutes } from "./routes/messages.js";
import { stockRoutes } from "./routes/stock.js";
import { orderRoutes } from "./routes/orders.js";
import { deliveryRoutes } from "./routes/delivery.js";
import { shopRoutes } from "./routes/shop.js";
import { documentRoutes } from "./routes/documents.js";
import { backupRoutes } from "./routes/backup.js";
import { inboxRoutes } from "./routes/inbox.js";
import { assistantRoutes } from "./routes/assistant.js";
import { reportRoutes } from "./routes/reports.js";

const isOpen = (url: string) => /^\/api\/(auth\/(login|forgot|reset)|public\/)/.test(url);

/** Devices with this label belong to a start-up loader, never to a person, so the "choose your own password first" rule does not apply to them. */
export const SETUP_DEVICE = "Setup load";

export interface AppOpts { db: Db; secret: string; production?: boolean; webRoot?: string; dataDir?: string; rateLimitMax?: number }

export async function buildApp(o: AppOpts): Promise<FastifyInstance> {
  const app = Fastify({ logger: o.production ? { level: "info", redact: ["req.headers.cookie", "req.headers.authorization"] } : false, trustProxy: true, bodyLimit: 1_000_000 });
  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", "data:", "blob:", "https://tile.openstreetmap.org"], styleSrc: ["'self'", "'unsafe-inline'"], scriptSrc: ["'self'"], connectSrc: ["'self'"], frameAncestors: ["'none'"] } } });
  await app.register(cookie);
  await app.register(rateLimit, { global: true, max: o.rateLimitMax ?? 300, timeWindow: "1 minute" });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ApiError) return reply.status(err.status).send({ error: err.code, message: err.message });
    if (err instanceof ZodError) return reply.status(400).send({ error: "invalid_input", message: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
    const e = err as { statusCode?: number; code?: string; message: string };
    if (e.statusCode && e.statusCode < 500) return reply.status(e.statusCode).send({ error: e.code ?? "bad_request", message: e.message });
    if (e.code?.startsWith("SQLITE_CONSTRAINT")) return reply.status(409).send({ error: "constraint", message: "This conflicts with existing data" });
    req.log.error(err);
    return reply.status(500).send({ error: "server_error", message: "Something went wrong. Please try again." });
  });

  // Session -> request context. Every request re-checks that the user is active and the device not revoked.
  app.addHook("onRequest", async (req: FastifyRequest) => {
    if (!req.url.startsWith("/api/") || isOpen(req.url)) return;
    const bearer = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : undefined;
    const s = readSession(bearer ?? req.cookies?.tf, o.secret);
    if (!s) return;
    const u = o.db.prepare("SELECT u.status us, t.status ts FROM app_user u JOIN tenant t ON t.id=u.tenant_id WHERE u.id=? AND u.tenant_id=?").get(s.u, s.t) as { us: string; ts: string } | undefined;
    if (!u || u.us !== "Active" || u.ts !== "Active") return;
    const dev = o.db.prepare("SELECT status, label FROM device WHERE id=? AND tenant_id=? AND user_id=?").get(s.d, s.t, s.u) as { status: string; label: string } | undefined;
    if (!dev || dev.status !== "Active") return;
    if (dev.label === SETUP_DEVICE) (req as any).setupRun = true;   // a start-up loader acting for this person, not the person signing in
    const roles = (o.db.prepare("SELECT role FROM user_role WHERE tenant_id=? AND user_id=?").all(s.t, s.u) as { role: string }[]).map((r) => r.role);
    const perms = new Set((o.db.prepare(`SELECT DISTINCT permission_code c FROM role_permission WHERE tenant_id=? AND allowed=1 AND role IN (${roles.map(() => "?").join(",") || "''"})`).all(s.t, ...roles) as { c: string }[]).map((r) => r.c));
    const ctx: Ctx = { db: o.db, tenantId: s.t, userId: s.u, deviceId: s.d, roles, perms, ip: req.ip, reqId: randomUUID() };
    req.ctx = ctx;
    o.db.prepare("UPDATE device SET last_seen_at=? WHERE id=?").run(new Date().toISOString(), s.d);
  });
  app.addHook("preHandler", async (req) => {
    if (req.url.startsWith("/api/") && !isOpen(req.url) && !req.url.startsWith("/api/health") && !req.ctx) throw new ApiError(401, "unauthenticated", "Please sign in");
    // A person who was given a temporary password must choose their own before doing anything else.
    if (req.ctx && !(req as any).setupRun && !/^\/api\/(me|auth\/change-password|auth\/logout)(\?|$)/.test(req.url) && (o.db.prepare("SELECT must_change_password m FROM app_user WHERE id=?").get(req.ctx.userId) as { m: number } | undefined)?.m) throw new ApiError(403, "must_change_password", "Please choose your own password first");
  });

  // Authenticated, bounded Azure Maps render proxy. The subscription key never reaches the browser.
  const mapAccess = (req: FastifyRequest) => {
    const c = ctxOf(req);
    if (!can(c, "report.view") && !can(c, "visit.read")) throw new ApiError(403, "forbidden", "Map access denied");
    const key = process.env.AZURE_MAPS_KEY?.trim();
    if (!key) throw new ApiError(503, "maps_unconfigured", "Azure Maps is not configured");
    return key;
  };
  const mapStyle = z.enum(["road", "satellite", "dark"]);
  const tilesets = { road: "microsoft.base.road", satellite: "microsoft.imagery", dark: "microsoft.base.darkgrey" } as const;
  const mapFetch = async (path: string, params: Record<string, string>, key: string) => {
    const query = new URLSearchParams({ "api-version": "2024-04-01", ...params, "subscription-key": key });
    try {
      const result = await fetch("https://atlas.microsoft.com/map/" + path + "?" + query, { signal: AbortSignal.timeout(8000), redirect: "error" });
      if (!result.ok) throw new Error("upstream");
      return result;
    } catch { throw new ApiError(502, "maps_unavailable", "Azure Maps is temporarily unavailable"); }
  };
  app.get("/api/maps/config", async (req) => {
    const c = ctxOf(req);
    if (!can(c, "report.view") && !can(c, "visit.read")) throw new ApiError(403, "forbidden", "Map access denied");
    return { azure: !!process.env.AZURE_MAPS_KEY?.trim() };
  });
  app.get("/api/maps/tile/:style/:zoom/:x/:y", { config: { rateLimit: { max: 240, timeWindow: "1 minute" } } }, async (req, reply) => {
    const key = mapAccess(req);
    const p = z.object({ style: mapStyle, zoom: z.coerce.number().int().min(0).max(19), x: z.coerce.number().int().min(0), y: z.coerce.number().int().min(0) }).parse(req.params);
    if (p.x >= 2 ** p.zoom || p.y >= 2 ** p.zoom) throw new ApiError(400, "invalid_tile", "Invalid tile coordinates");
    const result = await mapFetch("tile", { tilesetId: tilesets[p.style], zoom: String(p.zoom), x: String(p.x), y: String(p.y), tileSize: "256", view: "IN" }, key);
    const type = result.headers.get("content-type")?.split(";")[0];
    if (type !== "image/png" && type !== "image/jpeg") throw new ApiError(502, "maps_unavailable", "Unexpected map response");
    return reply.type(type).header("Cache-Control", "private, no-store").send(Buffer.from(await result.arrayBuffer()));
  });
  app.get("/api/maps/attribution", async (req) => {
    const key = mapAccess(req);
    const q = z.object({ style: mapStyle, zoom: z.coerce.number().int().min(0).max(19), bounds: z.string().regex(/^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){3}$/) }).parse(req.query);
    const b = q.bounds.split(",").map(Number);
    if (b[0]! < -180 || b[2]! > 180 || b[1]! < -90 || b[3]! > 90 || b[0]! >= b[2]! || b[1]! >= b[3]!) throw new ApiError(400, "invalid_bounds", "Invalid map bounds");
    const result = await mapFetch("attribution", { tilesetId: tilesets[q.style], zoom: String(q.zoom), bounds: q.bounds, view: "IN" }, key);
    const data = await result.json() as { attributions?: unknown };
    return { attributions: Array.isArray(data.attributions) ? data.attributions.filter((x): x is string => typeof x === "string") : [] };
  });
  app.get("/api/health", async () => ({ ok: true }));
  authRoutes(app, o);
  masterRoutes(app);
  moneyRoutes(app);
  handoverRoutes(app);
  dueRoutes(app);
  upiRoutes(app, o.db);
  creditRoutes(app);
  importRoutes(app);
  messageRoutes(app);
  stockRoutes(app);
  orderRoutes(app);
  deliveryRoutes(app);
  shopRoutes(app, o);
  reportRoutes(app);
  assistantRoutes(app);
  inboxRoutes(app);
  backupRoutes(app, o);
  documentRoutes(app, o);

  if (o.webRoot && existsSync(o.webRoot)) {
    await app.register(fastifyStatic, { root: o.webRoot, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api/")) return reply.status(404).send({ error: "not_found", message: "Not found" });
      return reply.sendFile("index.html");
    });
  }
  return app;
}
