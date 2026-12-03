import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ApiError, audit, bad, ctxOf, need, notFound, type Ctx } from "../core.js";
import { uid, nowIso, todayIST } from "../db.js";
import { createHash, randomInt } from "node:crypto";
import { hashPassword, normName, randomPassword, signSession, verifyPassword, weakPassword } from "../security.js";
import { notify } from "../notify.js";
import { ROLES } from "../permissions.js";
import type { AppOpts } from "../app.js";

const phone = z.string().regex(/^\d{10}$/, "Phone must be 10 digits");
const loginId = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,39}$/, "User ID: 3 to 40 letters, digits, dot, dash or underscore");
const LOCK_AFTER = 5, LOCK_MINUTES = 15;

export function authRoutes(app: FastifyInstance, o: AppOpts) {
  const db = o.db;

  app.post("/api/auth/login", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req, reply) => {
    const b = z.object({ company: z.string().min(1).max(120), user_id: z.string().min(1).max(60), password: z.string().min(1).max(64), device_label: z.string().max(60).optional(), platform: z.enum(["Android", "iOS", "Web"]).optional() }).parse(req.body);
    const u = db.prepare(`SELECT u.id, u.tenant_id, u.pin_hash, u.failed_pin_count f, u.locked_until l, u.status, u.ui_mode
                          FROM app_user u JOIN tenant t ON t.id=u.tenant_id
                          WHERE lower(trim(t.name))=? AND t.status='Active' AND u.login_id=?`).get(normName(b.company), b.user_id.trim().toLowerCase()) as any;
    const generic = new ApiError(401, "bad_login", "Company, user ID or password is wrong");
    if (!u || u.status !== "Active") { verifyPassword(b.password, null); throw generic; }
    const now = nowIso();
    if (u.l && u.l > now) throw new ApiError(423, "locked", `Too many wrong tries. Try again after ${LOCK_MINUTES} minutes or ask the owner to reset your password.`);
    if (!verifyPassword(b.password, u.pin_hash)) {
      const f = u.f + 1;
      db.prepare("UPDATE app_user SET failed_pin_count=?, locked_until=? WHERE id=?").run(f >= LOCK_AFTER ? 0 : f, f >= LOCK_AFTER ? new Date(Date.now() + LOCK_MINUTES * 60e3).toISOString() : null, u.id);
      throw generic;
    }
    const deviceId = uid();
    db.transaction(() => {
      db.prepare("UPDATE app_user SET failed_pin_count=0, locked_until=NULL, last_login_at=? WHERE id=?").run(now, u.id);
      db.prepare("INSERT INTO device (id, tenant_id, user_id, label, platform, last_seen_at) VALUES (?,?,?,?,?,?)").run(deviceId, u.tenant_id, u.id, b.device_label ?? "Browser", b.platform ?? "Web", now);
    })();
    const days = u.ui_mode === "Simple" ? 30 : 1; // delivery and packer staff should not have to type a password every morning
    const token = signSession({ u: u.id, t: u.tenant_id, d: deviceId, exp: Date.now() + days * 86400e3 }, o.secret);
    reply.setCookie("tf", token, { httpOnly: true, sameSite: "lax", secure: !!o.production, path: "/", maxAge: days * 86400 });
    return { token, ...profile(db, u.tenant_id, u.id) };
  });

  // ---- forgot password: a 6-digit code goes to the email saved for that person. The answer never says whether the person exists. ----
  const codeHash = (userId: string, code: string) => createHash("sha256").update(`${userId}:${code}`).digest("hex");
  const tight = { config: { rateLimit: { max: 5, timeWindow: "10 minutes" } } };
  app.post("/api/auth/forgot", tight, async (req) => {
    const b = z.object({ company: z.string().min(1).max(120), user_id: z.string().min(1).max(60) }).parse(req.body);
    const u = db.prepare(`SELECT u.id, u.tenant_id FROM app_user u JOIN tenant t ON t.id=u.tenant_id WHERE lower(trim(t.name))=? AND t.status='Active' AND u.login_id=? AND u.status='Active'`).get(normName(b.company), b.user_id.trim().toLowerCase()) as any;
    const mail = u && (db.prepare("SELECT email FROM contact_pref WHERE tenant_id=? AND user_id=? AND email IS NOT NULL AND email_on=1").get(u.tenant_id, u.id) as any)?.email;
    if (u && mail) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      db.prepare("INSERT INTO password_reset (id, tenant_id, user_id, code_hash, expires_at) VALUES (?,?,?,?,?)").run(uid(), u.tenant_id, u.id, codeHash(u.id, code), new Date(Date.now() + 15 * 60e3).toISOString());
      notify(db, u.tenant_id, "reset_code", uid(), { code }, { userIds: [u.id] }, "Email");
    }
    return { ok: true, message: "If this user has an email saved, a code has been sent to it. If not, ask the owner to reset your password." };
  });

  app.post("/api/auth/reset", tight, async (req) => {
    const b = z.object({ company: z.string().min(1).max(120), user_id: z.string().min(1).max(60), code: z.string().regex(/^\d{6}$/), new_password: z.string().max(64) }).parse(req.body);
    const wrong = new ApiError(400, "bad_code", "That code is wrong or has expired. Ask for a new one");
    const u = db.prepare(`SELECT u.id, u.tenant_id, u.login_id i, u.login_phone p FROM app_user u JOIN tenant t ON t.id=u.tenant_id WHERE lower(trim(t.name))=? AND t.status='Active' AND u.login_id=? AND u.status='Active'`).get(normName(b.company), b.user_id.trim().toLowerCase()) as any;
    if (!u) throw wrong;
    const r = db.prepare("SELECT id, code_hash, tries FROM password_reset WHERE user_id=? AND used_at IS NULL AND expires_at>? ORDER BY created_at DESC LIMIT 1").get(u.id, nowIso()) as any;
    if (!r || r.tries >= 5) throw wrong;
    if (r.code_hash !== codeHash(u.id, b.code)) { db.prepare("UPDATE password_reset SET tries=tries+1 WHERE id=?").run(r.id); throw wrong; }
    const w = weakPassword(b.new_password, u.i, u.p); if (w) throw bad("weak_password", w);
    db.transaction(() => {
      db.prepare("UPDATE password_reset SET used_at=? WHERE id=?").run(nowIso(), r.id);
      db.prepare("UPDATE app_user SET pin_hash=?, failed_pin_count=0, locked_until=NULL, must_change_password=0 WHERE id=?").run(hashPassword(b.new_password), u.id);
      db.prepare("UPDATE device SET status='Revoked' WHERE user_id=?").run(u.id);
    })();
    return { ok: true };
  });

  app.post("/api/auth/logout", async (req, reply) => {
    const c = ctxOf(req);
    db.prepare("UPDATE device SET status='Revoked' WHERE id=?").run(c.deviceId);
    reply.clearCookie("tf", { path: "/" });
    return { ok: true };
  });

  app.get("/api/me", async (req) => { const c = ctxOf(req); return profile(db, c.tenantId, c.userId); });

  /** Each person can turn the big, plain screens on or off for themselves, and pick the language the app opens in. */
  app.put("/api/me/display", async (req) => {
    const c = ctxOf(req);
    const b = z.object({ ui_mode: z.enum(["Simple", "Standard"]).optional(), preferred_language: z.enum(["ta", "en"]).optional() }).parse(req.body);
    db.prepare("UPDATE app_user SET ui_mode=COALESCE(?, ui_mode), preferred_language=COALESCE(?, preferred_language) WHERE id=? AND tenant_id=?").run(b.ui_mode ?? null, b.preferred_language ?? null, c.userId, c.tenantId);
    return profile(db, c.tenantId, c.userId);
  });

  app.post("/api/auth/change-password", async (req) => {
    const c = ctxOf(req);
    const b = z.object({ old_password: z.string().max(64), new_password: z.string().max(64) }).parse(req.body);
    const u = db.prepare("SELECT login_id i, login_phone p, pin_hash h FROM app_user WHERE id=?").get(c.userId) as any;
    if (!verifyPassword(b.old_password, u.h)) throw new ApiError(401, "bad_password", "Old password is wrong");
    const w = weakPassword(b.new_password, u.i, u.p); if (w) throw bad("weak_password", w);
    db.prepare("UPDATE app_user SET pin_hash=?, must_change_password=0 WHERE id=?").run(hashPassword(b.new_password), c.userId);
    audit(c, "user.password_changed", "app_user", c.userId, null, null);
    return { ok: true };
  });

  // ---- staff management (owner) ------------------------------------------------------------------
  app.post("/api/me/tour", async (req) => { const c=ctxOf(req); db.prepare("UPDATE app_user SET tour_seen=1 WHERE tenant_id=? AND id=?").run(c.tenantId,c.userId); return {ok:true}; });
  app.get("/api/users", async (req) => {
    const c = ctxOf(req); need(c, "user.manage");
    const rows = db.prepare("SELECT id, login_id, login_phone, display_name, display_name_ta, ui_mode, preferred_language, status, last_login_at, home_address, alternate_phone, joined_on FROM app_user WHERE tenant_id=? ORDER BY display_name").all(c.tenantId) as any[];
    const roles = db.prepare("SELECT user_id, role FROM user_role WHERE tenant_id=?").all(c.tenantId) as any[];
    const mails = db.prepare("SELECT user_id, email FROM contact_pref WHERE tenant_id=? AND user_id IS NOT NULL").all(c.tenantId) as any[];
    const routes=db.prepare("SELECT user_id,beat_id FROM beat_staff WHERE tenant_id=? AND valid_from<=? AND (valid_to IS NULL OR valid_to>=?)").all(c.tenantId,todayIST(),todayIST()) as {user_id:string;beat_id:string}[];
    return rows.map((r) => ({ ...r, beat_ids:[...new Set(routes.filter(x=>x.user_id===r.id).map(x=>x.beat_id))], email: mails.find((m) => m.user_id === r.id)?.email ?? null, roles: roles.filter((x) => x.user_id === r.id).map((x) => x.role) }));
  });

  app.post("/api/users", async (req, reply) => {
    const c = ctxOf(req); need(c, "user.manage");
    const b = z.object({ user_id: loginId.optional(), phone, display_name: z.string().min(1).max(100), display_name_ta: z.string().max(100).optional(), home_address:z.string().trim().max(500).optional(), alternate_phone:phone.optional(), joined_on:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), beat_ids:z.array(z.string()).max(100).optional(), roles: z.array(z.enum(ROLES)).min(1), ui_mode: z.enum(["Simple", "Standard"]).optional(), email: z.string().trim().toLowerCase().email().max(200).optional() }).parse(req.body);
    if (b.roles.includes("Owner") && !c.roles.includes("Owner")) throw new ApiError(403, "forbidden", "Only an owner can add an owner");
    const beats=[...new Set(b.beat_ids??[])];
    if(beats.length&&!b.roles.includes("Delivery")) throw bad("bad_role","Routes can be assigned to delivery staff");
    for(const beat of beats) if(!db.prepare("SELECT 1 FROM beat WHERE tenant_id=? AND id=? AND is_active=1").get(c.tenantId,beat)) throw bad("bad_beat","Unknown delivery route");
    const mode = b.ui_mode ?? (b.roles.every((r) => ["Delivery", "Packer", "Salesman"].includes(r)) ? "Simple" : "Standard");   // field staff get the big, plain screens
    const pw = randomPassword(mode === "Simple");
    const id = uid();
    const lid = b.user_id ?? b.phone;
    try {
      db.transaction(() => {
        db.prepare("INSERT INTO app_user (id, tenant_id, login_id, login_phone, display_name, display_name_ta, ui_mode, pin_hash, must_change_password) VALUES (?,?,?,?,?,?,?,?,1)").run(id, c.tenantId, lid, b.phone, b.display_name, b.display_name_ta ?? null, mode, hashPassword(pw));
        db.prepare("UPDATE app_user SET home_address=?,alternate_phone=?,joined_on=? WHERE tenant_id=? AND id=?").run(b.home_address||null,b.alternate_phone??null,b.joined_on??null,c.tenantId,id);
        for(const beat of beats) db.prepare("INSERT INTO beat_staff (id,tenant_id,beat_id,user_id,duty,valid_from) VALUES (?,?,?,?,?,?)").run(uid(),c.tenantId,beat,id,"Delivery",todayIST());
        for (const r of b.roles) db.prepare("INSERT INTO user_role (tenant_id, user_id, role) VALUES (?,?,?)").run(c.tenantId, id, r);
        if (b.email) db.prepare("INSERT INTO contact_pref (id, tenant_id, user_id, email, language, email_on, whatsapp_on) VALUES (?,?,?,?,'both',1,0)").run(uid(), c.tenantId, id, b.email);
        audit(c, "user.created", "app_user", id, null, { user_id: lid, phone: b.phone, roles: b.roles, ui_mode: mode });
      })();
    } catch (e: any) { if (String(e.code).startsWith("SQLITE_CONSTRAINT")) throw new ApiError(409, "user_exists", "This user ID or phone number is already a user"); throw e; }
    reply.status(201);
    return { id, user_id: lid, temporary_password: pw }; // shown once; the person changes it after signing in
  });

  app.put("/api/users/:id/profile", async (req) => {
    const c=ctxOf(req); need(c,"user.manage");
    const {id}=req.params as {id:string};
    const b=z.object({display_name:z.string().trim().min(1).max(100),display_name_ta:z.string().trim().max(100).optional(),phone,home_address:z.string().trim().max(500),alternate_phone:z.union([phone,z.literal("")]),joined_on:z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/),z.literal("")])}).parse(req.body);
    if(!db.prepare("SELECT 1 FROM app_user WHERE tenant_id=? AND id=?").get(c.tenantId,id)) throw notFound("User not found");
    db.transaction(()=>{
      db.prepare("UPDATE app_user SET display_name=?,display_name_ta=?,login_phone=?,home_address=?,alternate_phone=?,joined_on=? WHERE tenant_id=? AND id=?").run(b.display_name,b.display_name_ta||null,b.phone,b.home_address||null,b.alternate_phone||null,b.joined_on||null,c.tenantId,id);
      audit(c,"user.profile_updated","app_user",id,null,{fields:Object.keys(b)});
    })();
    return {ok:true};
  });

  app.post("/api/users/:id/reset-password", async (req) => {
    const c = ctxOf(req); need(c, "user.manage");
    const { id } = req.params as { id: string };
    const u = db.prepare("SELECT ui_mode m FROM app_user WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!u) throw notFound("User not found");
    const pw = randomPassword(u.m === "Simple");
    db.prepare("UPDATE app_user SET pin_hash=?, failed_pin_count=0, locked_until=NULL, must_change_password=1 WHERE id=?").run(hashPassword(pw), id);
    audit(c, "user.password_reset", "app_user", id, null, null);
    return { temporary_password: pw };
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
  const u = db.prepare("SELECT id, login_id, display_name, display_name_ta, ui_mode, preferred_language, login_phone, must_change_password, tour_seen FROM app_user WHERE id=?").get(userId) as any;
  const t = db.prepare("SELECT id, name, district FROM tenant WHERE id=?").get(tenantId) as any;
  const roles = (db.prepare("SELECT role FROM user_role WHERE tenant_id=? AND user_id=?").all(tenantId, userId) as any[]).map((r) => r.role);
  const perms = (db.prepare(`SELECT DISTINCT permission_code c FROM role_permission WHERE tenant_id=? AND allowed=1 AND role IN (${roles.map(() => "?").join(",")})`).all(tenantId, ...roles) as any[]).map((r) => r.c);
  const allPerms = roles.includes("Owner") ? (db.prepare("SELECT DISTINCT permission_code c FROM role_permission WHERE tenant_id=?").all(tenantId) as any[]).map((r) => r.c) : perms;
  const sub = db.prepare("SELECT status, trial_ends_at FROM subscription WHERE tenant_id=? AND status IN ('Trial','Active','PastDue') LIMIT 1").get(tenantId) as any;
  return { user: u, business: t, roles, permissions: allPerms, subscription: sub ?? null };
}
export type { Ctx };
