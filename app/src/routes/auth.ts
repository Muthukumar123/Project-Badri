import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ApiError, audit, bad, ctxOf, need, notFound, type Ctx } from "../core.js";
import { uid, nowIso } from "../db.js";
import { hashPin, randomPin, signSession, verifyPin, weakPin } from "../security.js";
import { ROLES } from "../permissions.js";
import type { AppOpts } from "../app.js";

const phone = z.string().regex(/^\d{10}$/, "Phone must be 10 digits");
const LOCK_AFTER = 5, LOCK_MINUTES = 15;

export function authRoutes(app: FastifyInstance, o: AppOpts) {
  const db = o.db;

  app.post("/api/auth/login", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req, reply) => {
    const b = z.object({ phone, pin: z.string().min(4).max(8), tenant_id: z.string().optional(), device_label: z.string().max(60).optional(), platform: z.enum(["Android", "iOS", "Web"]).optional() }).parse(req.body);
    const users = db.prepare(`SELECT u.id, u.tenant_id, u.display_name, u.pin_hash, u.failed_pin_count f, u.locked_until l, u.status, u.ui_mode, t.name tname, t.status tstatus
                              FROM app_user u JOIN tenant t ON t.id=u.tenant_id WHERE u.login_phone=?`).all(b.phone) as any[];
    const generic = new ApiError(401, "bad_login", "Phone or PIN is wrong");
    let cand = users.filter((u) => u.status === "Active" && u.tstatus === "Active");
    if (b.tenant_id) cand = cand.filter((u) => u.tenant_id === b.tenant_id);
    if (!cand.length) { verifyPin(b.pin, null); throw generic; }
    // The same phone may work for two businesses; the PIN decides which one, and if both match the person must choose.
    const now = nowIso();
    const matches: any[] = [];
    let anyLocked = false;
    for (const u of cand) {
      if (u.l && u.l > now) { anyLocked = true; continue; }
      if (verifyPin(b.pin, u.pin_hash)) matches.push(u);
    }
    if (!matches.length) {
      for (const u of cand) {
        if (u.l && u.l > now) continue;
        const f = u.f + 1;
        db.prepare("UPDATE app_user SET failed_pin_count=?, locked_until=? WHERE id=?").run(f >= LOCK_AFTER ? 0 : f, f >= LOCK_AFTER ? new Date(Date.now() + LOCK_MINUTES * 60e3).toISOString() : null, u.id);
      }
      if (anyLocked) throw new ApiError(423, "locked", `Too many wrong tries. Try again after ${LOCK_MINUTES} minutes or ask the owner to reset your PIN.`);
      throw generic;
    }
    if (matches.length > 1) return reply.send({ choose_business: matches.map((m) => ({ id: m.tenant_id, name: m.tname })) });
    const u = matches[0];
    const deviceId = uid();
    db.transaction(() => {
      db.prepare("UPDATE app_user SET failed_pin_count=0, locked_until=NULL, last_login_at=? WHERE id=?").run(now, u.id);
      db.prepare("INSERT INTO device (id, tenant_id, user_id, label, platform, last_seen_at) VALUES (?,?,?,?,?,?)").run(deviceId, u.tenant_id, u.id, b.device_label ?? "Browser", b.platform ?? "Web", now);
    })();
    const days = u.ui_mode === "Simple" ? 30 : 1; // delivery and packer staff should not have to type a PIN every morning
    const token = signSession({ u: u.id, t: u.tenant_id, d: deviceId, exp: Date.now() + days * 86400e3 }, o.secret);
    reply.setCookie("tf", token, { httpOnly: true, sameSite: "lax", secure: !!o.production, path: "/", maxAge: days * 86400 });
    return { token, ...profile(db, u.tenant_id, u.id) };
  });

  app.post("/api/auth/logout", async (req, reply) => {
    const c = ctxOf(req);
    db.prepare("UPDATE device SET status='Revoked' WHERE id=?").run(c.deviceId);
    reply.clearCookie("tf", { path: "/" });
    return { ok: true };
  });

  app.get("/api/me", async (req) => { const c = ctxOf(req); return profile(db, c.tenantId, c.userId); });

  app.post("/api/auth/change-pin", async (req) => {
    const c = ctxOf(req);
    const b = z.object({ old_pin: z.string(), new_pin: z.string() }).parse(req.body);
    const u = db.prepare("SELECT login_phone p, pin_hash h FROM app_user WHERE id=?").get(c.userId) as any;
    if (!verifyPin(b.old_pin, u.h)) throw new ApiError(401, "bad_pin", "Old PIN is wrong");
    const w = weakPin(b.new_pin, u.p); if (w) throw bad("weak_pin", w);
    db.prepare("UPDATE app_user SET pin_hash=? WHERE id=?").run(hashPin(b.new_pin), c.userId);
    audit(c, "user.pin_changed", "app_user", c.userId, null, null);
    return { ok: true };
  });

  // ---- staff management (owner) ------------------------------------------------------------------
  app.get("/api/users", async (req) => {
    const c = ctxOf(req); need(c, "user.manage");
    const rows = db.prepare("SELECT id, login_phone, display_name, display_name_ta, ui_mode, preferred_language, status, last_login_at FROM app_user WHERE tenant_id=? ORDER BY display_name").all(c.tenantId) as any[];
    const roles = db.prepare("SELECT user_id, role FROM user_role WHERE tenant_id=?").all(c.tenantId) as any[];
    return rows.map((r) => ({ ...r, roles: roles.filter((x) => x.user_id === r.id).map((x) => x.role) }));
  });

  app.post("/api/users", async (req, reply) => {
    const c = ctxOf(req); need(c, "user.manage");
    const b = z.object({ phone, display_name: z.string().min(1).max(100), display_name_ta: z.string().max(100).optional(), roles: z.array(z.enum(ROLES)).min(1), ui_mode: z.enum(["Simple", "Standard"]).optional() }).parse(req.body);
    if (b.roles.includes("Owner") && !c.roles.includes("Owner")) throw new ApiError(403, "forbidden", "Only an owner can add an owner");
    const mode = b.ui_mode ?? (b.roles.every((r) => ["Delivery", "Packer"].includes(r)) ? "Simple" : "Standard");
    const pin = randomPin(mode === "Simple" ? 4 : 6);
    const id = uid();
    try {
      db.transaction(() => {
        db.prepare("INSERT INTO app_user (id, tenant_id, login_phone, display_name, display_name_ta, ui_mode, pin_hash) VALUES (?,?,?,?,?,?,?)").run(id, c.tenantId, b.phone, b.display_name, b.display_name_ta ?? null, mode, hashPin(pin));
        for (const r of b.roles) db.prepare("INSERT INTO user_role (tenant_id, user_id, role) VALUES (?,?,?)").run(c.tenantId, id, r);
        audit(c, "user.created", "app_user", id, null, { phone: b.phone, roles: b.roles, ui_mode: mode });
      })();
    } catch (e: any) { if (String(e.code).startsWith("SQLITE_CONSTRAINT")) throw new ApiError(409, "phone_exists", "This phone number is already a user"); throw e; }
    reply.status(201);
    return { id, temporary_pin: pin }; // shown once; the person changes it on first sign-in
  });

  app.post("/api/users/:id/reset-pin", async (req) => {
    const c = ctxOf(req); need(c, "user.manage");
    const { id } = req.params as { id: string };
    const u = db.prepare("SELECT ui_mode m FROM app_user WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!u) throw notFound("User not found");
    const pin = randomPin(u.m === "Simple" ? 4 : 6);
    db.prepare("UPDATE app_user SET pin_hash=?, failed_pin_count=0, locked_until=NULL WHERE id=?").run(hashPin(pin), id);
    audit(c, "user.pin_reset", "app_user", id, null, null);
    return { temporary_pin: pin };
  });

  app.patch("/api/users/:id", async (req) => {
    const c = ctxOf(req); need(c, "user.manage");
    const { id } = req.params as { id: string };
    const b = z.object({ status: z.enum(["Active", "Disabled"]).optional(), ui_mode: z.enum(["Simple", "Standard"]).optional(), roles: z.array(z.enum(ROLES)).min(1).optional() }).parse(req.body);
    const u = db.prepare("SELECT status, ui_mode FROM app_user WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!u) throw notFound("User not found");
    if (b.status === "Disabled" || b.roles) {
      // Never leave a business with no active owner.
      const owners = db.prepare("SELECT COUNT(*) n FROM user_role r JOIN app_user a ON a.id=r.user_id WHERE r.tenant_id=? AND r.role='Owner' AND a.status='Active' AND a.id<>?").get(c.tenantId, id) as any;
      const isOwner = db.prepare("SELECT 1 FROM user_role WHERE tenant_id=? AND user_id=? AND role='Owner'").get(c.tenantId, id);
      const losing = b.status === "Disabled" || (b.roles && !b.roles.includes("Owner"));
      if (isOwner && losing && owners.n === 0) throw new ApiError(409, "last_owner", "A business must keep at least one active owner");
    }
    db.transaction(() => {
      if (b.status) db.prepare("UPDATE app_user SET status=? WHERE id=?").run(b.status, id);
      if (b.ui_mode) db.prepare("UPDATE app_user SET ui_mode=? WHERE id=?").run(b.ui_mode, id);
      if (b.roles) { db.prepare("DELETE FROM user_role WHERE tenant_id=? AND user_id=?").run(c.tenantId, id); for (const r of b.roles) db.prepare("INSERT INTO user_role (tenant_id, user_id, role) VALUES (?,?,?)").run(c.tenantId, id, r); }
      if (b.status === "Disabled") db.prepare("UPDATE device SET status='Revoked' WHERE user_id=?").run(id);
      audit(c, "user.updated", "app_user", id, u, b);
    })();
    return { ok: true };
  });

  app.get("/api/devices", async (req) => { const c = ctxOf(req); need(c, "user.manage");
    return db.prepare("SELECT d.id, d.label, d.platform, d.last_seen_at, d.status, u.display_name FROM device d JOIN app_user u ON u.id=d.user_id WHERE d.tenant_id=? ORDER BY d.last_seen_at DESC LIMIT 200").all(c.tenantId); });
  app.post("/api/devices/:id/revoke", async (req) => { const c = ctxOf(req); need(c, "user.manage");
    const { id } = req.params as { id: string };
    const r = db.prepare("UPDATE device SET status='Revoked' WHERE id=? AND tenant_id=?").run(id, c.tenantId);
    if (!r.changes) throw notFound("Device not found"); audit(c, "device.revoked", "device", id, null, null); return { ok: true }; });
}

function profile(db: AppOpts["db"], tenantId: string, userId: string) {
  const u = db.prepare("SELECT id, display_name, display_name_ta, ui_mode, preferred_language, login_phone FROM app_user WHERE id=?").get(userId) as any;
  const t = db.prepare("SELECT id, name, district FROM tenant WHERE id=?").get(tenantId) as any;
  const roles = (db.prepare("SELECT role FROM user_role WHERE tenant_id=? AND user_id=?").all(tenantId, userId) as any[]).map((r) => r.role);
  const perms = (db.prepare(`SELECT DISTINCT permission_code c FROM role_permission WHERE tenant_id=? AND allowed=1 AND role IN (${roles.map(() => "?").join(",")})`).all(tenantId, ...roles) as any[]).map((r) => r.c);
  const allPerms = roles.includes("Owner") ? (db.prepare("SELECT DISTINCT permission_code c FROM role_permission WHERE tenant_id=?").all(tenantId) as any[]).map((r) => r.c) : perms;
  const sub = db.prepare("SELECT status, trial_ends_at FROM subscription WHERE tenant_id=? AND status IN ('Trial','Active','PastDue') LIMIT 1").get(tenantId) as any;
  return { user: u, business: t, roles, permissions: allPerms, subscription: sub ?? null };
}
export type { Ctx };
