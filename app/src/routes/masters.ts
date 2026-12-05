import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, bad, ctxOf, need, notFound, can, forbidden } from "../core.js";
import { todayIST, uid } from "../db.js";
import { beatScope, inClause, assertRetailerInScope } from "../scope.js";

const searchText = (r: { code?: string; name?: string; name_ta?: string | null; phone?: string | null; village?: string | null; landmark?: string | null; owner_name?: string | null }) =>
  [r.code, r.name, r.name_ta, r.phone, r.village, r.landmark, r.owner_name].filter(Boolean).join(" ").toLowerCase();

export function masterRoutes(app: FastifyInstance) {
  // ---- business profile (tenant address + bank for invoices) ----------------------------------
  app.get("/api/business", async (req) => {
    const c = ctxOf(req); need(c, "master.read");
    const t = c.db.prepare("SELECT name, legal_name, gstin, district, address, bank_name, bank_account, ifsc, state_code FROM tenant WHERE id=?").get(c.tenantId) as any;
    return t ?? {};
  });
  app.put("/api/business", async (req) => {
    const c = ctxOf(req); need(c, "settings.manage");
    const b = z.object({
      legal_name: z.string().max(200).optional(),
      address: z.string().max(300).optional(),
      district: z.string().max(100).optional(),
      gstin: z.string().length(15).optional(),
      bank_name: z.string().max(80).optional(),
      bank_account: z.string().max(30).optional(),
      ifsc: z.string().max(11).optional(),
      state_code: z.string().max(5).optional(),
    }).parse(req.body);
    const cols = Object.entries(b).filter(([, v]) => v !== undefined);
    if (cols.length) {
      const old = c.db.prepare("SELECT legal_name, address, district, gstin, bank_name, bank_account, ifsc, state_code FROM tenant WHERE id=?").get(c.tenantId) as any;
      c.db.prepare(`UPDATE tenant SET ${cols.map(([k]) => `${k}=?`).join(", ")} WHERE id=?`).run(...cols.map(([, v]) => v || null), c.tenantId);
      audit(c, "business.updated", "tenant", c.tenantId, old, b);
    }
    return { ok: true };
  });

  // ---- beats ----------------------------------------------------------------------------------
  app.get("/api/beats", async (req) => {
    const c = ctxOf(req); need(c, "master.read");
    const sc = beatScope(c, todayIST());
    return c.db.prepare(`SELECT id, code, name, name_ta, weekday, is_active FROM beat WHERE tenant_id=? ${sc ? `AND id IN (${inClause(sc)})` : ""} ORDER BY name`).all(c.tenantId, ...(sc ?? []));
  });
  app.post("/api/beats", async (req, reply) => {
    const c = ctxOf(req); need(c, "master.write");
    const b = z.object({ code: z.string().min(1).max(30), name: z.string().min(1).max(100), name_ta: z.string().max(100).optional(), weekday: z.number().int().min(0).max(6).optional() }).parse(req.body);
    const id = uid();
    c.db.prepare("INSERT INTO beat (id, tenant_id, code, name, name_ta, weekday) VALUES (?,?,?,?,?,?)").run(id, c.tenantId, b.code, b.name, b.name_ta ?? null, b.weekday ?? null);
    audit(c, "beat.created", "beat", id, null, b); reply.status(201); return { id };
  });
  app.post("/api/beats/:id/staff", async (req, reply) => {
    const c = ctxOf(req); need(c, "master.write");
    const { id } = req.params as { id: string };
    const b = z.object({ user_id: z.string(), duty: z.enum(["Salesman", "Delivery"]), valid_from: z.string().regex(/^\d{4}-\d\d-\d\d$/).optional() }).parse(req.body);
    const ok = c.db.prepare("SELECT 1 FROM beat WHERE id=? AND tenant_id=?").get(id, c.tenantId) && c.db.prepare("SELECT 1 FROM app_user WHERE id=? AND tenant_id=?").get(b.user_id, c.tenantId);
    if (!ok) throw notFound("Beat or user not found");
    const sid = uid();
    c.db.prepare("INSERT INTO beat_staff (id, tenant_id, beat_id, user_id, duty, valid_from) VALUES (?,?,?,?,?,?)").run(sid, c.tenantId, id, b.user_id, b.duty, b.valid_from ?? todayIST());
    audit(c, "beat.staff_assigned", "beat", id, null, b); reply.status(201); return { id: sid };
  });

  // ---- retailers --------------------------------------------------------------------------------
  const retailerBody = z.object({
    code: z.string().min(1).max(30), name: z.string().min(1).max(150), name_ta: z.string().max(150).optional(), owner_name: z.string().max(100).optional(),
    phone: z.string().regex(/^\d{10}$/).optional(), whatsapp_phone: z.string().regex(/^\d{10}$/).optional(), address: z.string().max(300).optional(), village: z.string().max(100).optional(),
    pincode: z.string().regex(/^\d{6}$/).optional(), gstin: z.string().length(15).optional(), beat_id: z.string().optional(), beat_seq: z.number().int().min(0).optional(),
    credit_limit_paise: z.number().int().min(0).optional(), credit_days: z.number().int().min(0).max(365).optional(), landmark: z.string().max(200).optional(), note: z.string().max(500).optional(),
  });

  app.get("/api/retailers", async (req) => {
    const c = ctxOf(req); need(c, "master.read");
    const q = z.object({ q: z.string().max(60).optional(), beat_id: z.string().optional(), status: z.enum(["Active", "Blocked", "Closed"]).optional(), limit: z.coerce.number().int().min(1).max(200).default(50), offset: z.coerce.number().int().min(0).default(0) }).parse(req.query);
    const sc = beatScope(c, todayIST());
    const where = ["r.tenant_id=?"]; const args: any[] = [c.tenantId];
    if (sc) { where.push(`r.beat_id IN (${inClause(sc)})`); args.push(...sc); }
    if (q.beat_id) { where.push("r.beat_id=?"); args.push(q.beat_id); }
    if (q.status) { where.push("r.status=?"); args.push(q.status); }
    for (const term of (q.q ?? "").toLowerCase().split(/\s+/).filter(Boolean)) { where.push("r.search_text LIKE ? ESCAPE '\\'"); args.push(`%${term.replace(/[\\%_]/g, (m) => "\\" + m)}%`); }
    const rows = c.db.prepare(`SELECT r.id, r.code, r.name, r.name_ta, r.phone, r.village, r.landmark, r.beat_id, r.beat_seq, r.status, r.photo_key, ${can(c, "retailer.credit_limit") ? "r.credit_limit_paise," : ""} r.credit_days
                               FROM retailer r WHERE ${where.join(" AND ")} ORDER BY r.beat_seq IS NULL, r.beat_seq, r.name LIMIT ? OFFSET ?`).all(...args, q.limit, q.offset);
    return rows;
  });

  app.get("/api/retailers/:id", async (req) => {
    const c = ctxOf(req); need(c, "master.read");
    const { id } = req.params as { id: string };
    assertRetailerInScope(c,id,todayIST());
    return c.db.prepare("SELECT id, code, name, name_ta, phone, village, landmark, beat_id, status FROM retailer WHERE tenant_id=? AND id=?").get(c.tenantId,id);
  });

  app.post("/api/retailers", async (req, reply) => {
    const c = ctxOf(req); need(c, "retailer.write");
    const b = retailerBody.parse(req.body);
    if (b.credit_limit_paise !== undefined) need(c, "retailer.credit_limit");
    if (b.beat_id && !c.db.prepare("SELECT 1 FROM beat WHERE id=? AND tenant_id=?").get(b.beat_id, c.tenantId)) throw bad("bad_beat", "Unknown beat");
    const scope = beatScope(c, todayIST());
    if (scope && (!b.beat_id || !scope.includes(b.beat_id))) throw forbidden("This shop is not on your route");
    const id = uid();
    c.db.prepare(`INSERT INTO retailer (id, tenant_id, code, name, name_ta, owner_name, phone, whatsapp_phone, address, village, pincode, gstin, beat_id, beat_seq, credit_limit_paise, credit_days, landmark, note, search_text)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, c.tenantId, b.code, b.name, b.name_ta ?? null, b.owner_name ?? null, b.phone ?? null, b.whatsapp_phone ?? null, b.address ?? null, b.village ?? null, b.pincode ?? null, b.gstin ?? null,
           b.beat_id ?? null, b.beat_seq ?? null, b.credit_limit_paise ?? 0, b.credit_days ?? 0, b.landmark ?? null, b.note ?? null, searchText(b));
    audit(c, "retailer.created", "retailer", id, null, b); reply.status(201); return { id };
  });

  app.patch("/api/retailers/:id", async (req) => {
    const c = ctxOf(req); need(c, "retailer.write");
    const { id } = req.params as { id: string };
    const b = retailerBody.partial().extend({ status: z.enum(["Active", "Blocked", "Closed"]).optional() }).parse(req.body);
    if (b.credit_limit_paise !== undefined) need(c, "retailer.credit_limit");
    assertRetailerInScope(c, id, todayIST());
    const old = c.db.prepare("SELECT * FROM retailer WHERE id=? AND tenant_id=?").get(id, c.tenantId) as any;
    if (!old) throw notFound("Shop not found");
    if (b.beat_id && !c.db.prepare("SELECT 1 FROM beat WHERE id=? AND tenant_id=?").get(b.beat_id,c.tenantId)) throw bad("bad_beat","Unknown beat");
    const scope = beatScope(c, todayIST());
    if (scope && b.beat_id !== undefined && !scope.includes(b.beat_id)) throw forbidden("This shop is not on your route");
    const merged = { ...old, ...b };
    const cols = Object.keys(b);
    if (cols.length) {
      c.db.prepare(`UPDATE retailer SET ${cols.map((k) => `${k}=?`).join(", ")}, search_text=? WHERE id=? AND tenant_id=?`).run(...cols.map((k) => (b as any)[k]), searchText(merged), id, c.tenantId);
      audit(c, "retailer.updated", "retailer", id, Object.fromEntries(cols.map((k) => [k, old[k]])), b);
    }
    return { ok: true };
  });

  // ---- products -------------------------------------------------------------------------------
  app.get("/api/products", async (req) => {
    const c = ctxOf(req); need(c, "master.read");
    const q = z.object({ q: z.string().max(60).optional(), limit: z.coerce.number().int().min(1).max(500).default(100) }).parse(req.query);
    const like = `%${(q.q ?? "").toLowerCase()}%`;
    return c.db.prepare(`SELECT id, sku_code, name, name_ta, brand, mrp_paise, gst_rate_bp, is_active FROM product WHERE tenant_id=? AND (lower(name) LIKE ? OR lower(COALESCE(name_ta,'')) LIKE ? OR lower(sku_code) LIKE ?) ORDER BY name LIMIT ?`).all(c.tenantId, like, like, like, q.limit);
  });
  app.post("/api/products", async (req, reply) => {
    const c = ctxOf(req); need(c, "master.write");
    const b = z.object({ sku_code: z.string().min(1).max(40), name: z.string().min(1).max(200), name_ta: z.string().max(200).optional(), brand: z.string().max(80).optional(), hsn: z.string().regex(/^\d{4,8}$/), mrp_paise: z.number().int().min(0), gst_rate_bp: z.number().int().min(0).max(2800) }).parse(req.body);
    const id = uid();
    c.db.prepare("INSERT INTO product (id, tenant_id, sku_code, name, name_ta, brand, hsn, mrp_paise, gst_rate_bp) VALUES (?,?,?,?,?,?,?,?,?)").run(id, c.tenantId, b.sku_code, b.name, b.name_ta ?? null, b.brand ?? null, b.hsn, b.mrp_paise, b.gst_rate_bp);
    audit(c, "product.created", "product", id, null, b); reply.status(201); return { id };
  });
}
