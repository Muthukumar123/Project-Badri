import { type Db, uid, nowIso, todayIST, addDays } from "./db.js";
import { DEFAULT_PERMISSIONS, POLICY_DEFAULTS, ROLES } from "./permissions.js";
import { hashPassword, normName } from "./security.js";

export function ensurePlans(db: Db) {
  const n = (db.prepare("SELECT COUNT(*) n FROM plan").get() as { n: number }).n;
  if (n) return;
  const ins = db.prepare(`INSERT INTO plan (id, code, name, name_ta, monthly_paise, yearly_paise, max_users, max_retailers, max_ocr_pages_month, max_whatsapp_month, features_json)
                          VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  // Placeholder prices: the owner of the platform sets the real ones in the platform console.
  ins.run(uid(), "STARTER", "Starter", "தொடக்கம்", 99900, 999000, 5, 300, 100, 500, JSON.stringify({ reports: "standard" }));
  ins.run(uid(), "GROWTH", "Growth", "வளர்ச்சி", 249900, 2499000, 15, 1000, 400, 2000, JSON.stringify({ reports: "all", scheduled_reports: true }));
  ins.run(uid(), "SCALE", "Scale", "பெரியது", 499900, 4999000, 50, 5000, 1500, 8000, JSON.stringify({ reports: "all", scheduled_reports: true, api: true }));
}

export interface NewTenant { name: string; ownerPhone: string; ownerName: string; password: string; ownerLoginId?: string; district?: string; planCode?: string; gstin?: string }

export function provisionTenant(db: Db, t: NewTenant): { tenantId: string; ownerId: string } {
  ensurePlans(db);
  const name = t.name.trim().replace(/\s+/g, " ");
  if (db.prepare("SELECT 1 FROM tenant WHERE lower(trim(name))=?").get(normName(name))) throw new Error("A business with this name already exists");
  const tenantId = uid(), ownerId = uid();
  const tx = db.transaction(() => {
    db.prepare("INSERT INTO tenant (id, name, owner_phone, district, gstin, onboarding_status) VALUES (?,?,?,?,?, 'Setup')").run(tenantId, name, t.ownerPhone, t.district ?? null, t.gstin ?? null);
    db.prepare("INSERT INTO app_user (id, tenant_id, login_id, login_phone, display_name, ui_mode, pin_hash) VALUES (?,?,?,?,?, 'Standard', ?)").run(ownerId, tenantId, (t.ownerLoginId ?? t.ownerPhone).toLowerCase(), t.ownerPhone, t.ownerName, hashPassword(t.password));
    db.prepare("INSERT INTO user_role (tenant_id, user_id, role) VALUES (?,?, 'Owner')").run(tenantId, ownerId);
    const rp = db.prepare("INSERT INTO role_permission (tenant_id, role, permission_code, allowed) VALUES (?,?,?,1)");
    for (const [code, roles] of Object.entries(DEFAULT_PERMISSIONS)) for (const r of roles) rp.run(tenantId, r, code);
    const pol = db.prepare("INSERT INTO tenant_policy (tenant_id, policy_key, policy_value) VALUES (?,?,?)");
    for (const [k, v] of Object.entries(POLICY_DEFAULTS)) pol.run(tenantId, k, v);
    const plan = db.prepare("SELECT id FROM plan WHERE code=?").get(t.planCode ?? "GROWTH") as { id: string };
    const today = todayIST();
    db.prepare("INSERT INTO subscription (id, tenant_id, plan_id, status, seats, period_start, trial_ends_at) VALUES (?,?,?, 'Trial', 1, ?, ?)")
      .run(uid(), tenantId, plan.id, today, addDays(today, 30));
  });
  tx();
  return { tenantId, ownerId };
}
export { ROLES, nowIso };
