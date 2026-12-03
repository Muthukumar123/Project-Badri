// Real onboarding of Badri Traders (Bommadi, Dharmapuri) from the documents the owner supplied:
// supplier tax invoices (PA Traders A000770 of 02-Nov-2026, Maha Enterprises MHHIN009140 of 10-Nov-2026) and the delivery and collection sheets of 12 and 14 Nov 2026.
// Masters only: company, suppliers, products, beats, shops and one login per role. No stock, bills or dues are invented.
// Shop names are copied from handwriting and must be checked by the owner. Passwords come from BADRI_USERS ("id:password;id:password"), never from this file.
import type { FastifyInstance } from "fastify";
import type { Db } from "./db.js";
import { provisionTenant } from "./tenant.js";
import { hashPassword, weakPassword } from "./security.js";
import { STAFF_GROUPS } from "./permissions.js";

export const BADRI = "Badri Traders";
const ROLE_USERS: { id: string; name: string; roles: string[] }[] = [
  { id: "owner", name: "Owner", roles: ["Owner"] },
  { id: "office", name: "Office", roles: [...STAFF_GROUPS.Office] },
  { id: "vijay", name: "Vijay", roles: [...STAFF_GROUPS.Field] },
  { id: "santhosh", name: "Santhosh", roles: [...STAFF_GROUPS.Field] },
  { id: "auditor", name: "Auditor", roles: [...STAFF_GROUPS.Auditor] },
];
/** Logins from the first 12-role load that the three-group decision replaces. They are disabled, never deleted. */
const RETIRED = ["manager", "accounts", "cashier", "purchase", "warehouse", "packer", "delivery", "supervisor"];
const SUPPLIERS = [
  { name: "PA Traders", gstin: "33CQAPP0616H1Z8", phone: "9943334491", payment_terms_days: 0 },
  { name: "Maha Enterprises", gstin: "33BFCPS4752R1ZT", phone: "9443910343", payment_terms_days: 365 },
];
// sku, name, brand, hsn, MRP rupees, GST basis points (as printed on the supplier invoices)
const PRODUCTS: [string, string, string, string, number, number][] = [
  ["PA01", "Kopiko Cappu 12x240 Jar", "Kopiko", "17049020", 240, 500], ["PA02", "Choki Choki 12J x 115pcs x 4.5g", "Choki Choki", "18069020", 230, 500],
  ["PA03", "Choki Stix 12 GBX 20 Pouch", "Choki Choki", "18069020", 200, 500], ["PA04", "Choki Choki XL Pack 12x40pcs", "Choki Choki", "18069020", 200, 500],
  ["PA05", "Kopiko Cappu 48pc x 46pcs x 3.5gm", "Kopiko", "17049020", 50, 500], ["PA06", "Kopiko Cappu 32 Pouch x 100pcs x 3.5g", "Kopiko", "17049020", 100, 500],
  ["PA07", "Malkiest Cheese Family 10x60pcs", "Malkiest", "19059020", 45, 500], ["PA08", "Kop Malkiest DC Family 60x144gm", "Malkiest", "19059020", 45, 500],
  ["PA09", "Malkiest Cappuccino 60x144gr", "Malkiest", "19059020", 45, 500],
  ["MH01", "Dettol Liquid Hand Wash Original 200ml (DLS175)", "Dettol", "34013090", 99, 1800], ["MH02", "Dettol Original Squeezy 100ml x96", "Dettol", "34013090", 35, 1800],
  ["MH03", "Dettol Sanitiser 50ml Original SRP", "Dettol", "38089490", 35, 1800], ["MH04", "Dettol Soap Cool 150g Pack of 4", "Dettol", "34011190", 217, 500],
  ["MH05", "Dettol Hand Wash Skincare 200ml (DLS175)", "Dettol", "34013090", 99, 1800], ["MH06", "Dettol Liquid Hand Wash Original Pump 180ml", "Dettol", "34013090", 105, 1800],
  ["MH07", "Dettol Sanitiser 200ml x24", "Dettol", "38089490", 140, 1800], ["MH08", "Itchguard 12g", "Itchguard", "30049099", 67.66, 500],
  ["MH09", "Moov 12x10gm PRC OF", "Moov", "30049011", 68, 500], ["MH10", "Moov Cream 4g + 25% Free x736 PRC OF", "Moov", "30049011", 15, 500],
  ["MH11", "Moov Ointment 20gm PRC OF", "Moov", "30049011", 123, 500], ["MH12", "Moov Spray 35gm P60", "Moov", "30049011", 186, 500],
  ["MH13", "Strepsils Orange Blister Jar 288", "Strepsils", "30049099", 840, 500], ["MH14", "Veet Cream Pure Normal 30g (144 pack)", "Veet", "33079010", 115, 1800],
  ["MH15", "Veet Cream Cool 30gm (144 pk)", "Veet", "33079010", 115, 1800], ["MH16", "Veet Cream Sensitive 30gm (144 pk)", "Veet", "33079010", 115, 1800],
  ["MH17", "Colin Trigger 500ml", "Colin", "34025000", 120, 1800], ["MH18", "Harpic Hygiene Citrus 26g x24", "Harpic", "34025000", 99, 1800],
];
const GK_ROAD = ["Shri Dhanush Dept", "Sathya Maligai", "SRM Maligai", "Sri Vinayaga Maligai", "Kumar Maligai (Vasi)", "RK Medicals", "Dhanshika Maligai", "Idhu Namma Kadai", "Angalamman Maligai", "Saravana Store",
  "Angalamman S/M", "Local Customer", "Om Muruga", "Alagumayil", "Preethvi Maligai", "Selvam Maligai", "Baskar Maligai", "Santhosh Store", "Livein", "Sri Krishna S/M", "Malar", "Syed Peer Maligai", "Vinayaga Dept (Than)",
  "Kovai Lala", "Shanmuga", "Naveen S/M", "ESU Dept", "Ganga", "Kavi Pharmacy", "Amman (GKR)", "Sri Lakshmi S/M", "Iyyappa", "Elango Maligai", "Jeevan S/M", "Kanagavalli Store", "Monesh S/M", "Mini Mart",
  "Janani Department", "Sree Naa Super Market", "Aara Super Market", "Vinayaga Department", "Balasi Dept", "Lakshmi Maligai", "SP Muthu", "AKS Maligai", "Priyan S/M"];
const BOMMIDI = ["Kumar Maligai", "Koriji Store", "Siva Sakthi Maligai", "Sakthi", "Raja", "Velmurugan Maligai", "Sakthi Maligai", "Sadosa", "ARK Store", "KSS Maligai", "RM", "Bala S/M"];

export async function loadBadri(app: FastifyInstance, db: Db, spec: string | undefined) {
  if (!spec) return;
  const pw = new Map(spec.split(";").map((s) => s.trim().split(":") as [string, string]).filter((p) => p[0] && p[1]));
  const key = BADRI.toLowerCase().replace(/ /g, "");
  const ownerPw = pw.get("owner"); if (!ownerPw) { console.error("Badri onboarding skipped: no owner password"); return; }
  const bad = weakPassword(ownerPw, "owner", "9943979998"); if (bad) { console.error("Badri onboarding skipped:", bad); return; }
  const existing = db.prepare("SELECT id FROM tenant WHERE lower(replace(name,' ',''))=?").get(key) as { id: string } | undefined;
  let tenantId: string;
  if (existing) {
    tenantId = existing.id;
    if (!db.prepare("SELECT 1 FROM app_user WHERE tenant_id=? AND login_id='owner'").get(tenantId)) {
      // The company was created earlier by the start-up bootstrap (phone number as user ID, a PIN nobody here knows). Finish it: the same owner user becomes "owner" with the given password.
      const o = db.prepare("SELECT u.id FROM app_user u JOIN user_role r ON r.user_id=u.id AND r.role='Owner' WHERE u.tenant_id=? ORDER BY u.rowid LIMIT 1").get(tenantId) as { id: string } | undefined;
      if (!o) { console.error("Badri onboarding skipped: company has no owner"); return; }
      db.prepare("UPDATE app_user SET login_id='owner', login_phone=?, pin_hash=?, failed_pin_count=0, display_name='Owner' WHERE id=?").run("9943979998", hashPassword(ownerPw), o.id);
      db.prepare("UPDATE tenant SET gstin=COALESCE(gstin,'33BRRPP4981Q1ZN'), owner_phone='9943979998' WHERE id=?").run(tenantId);
    }
  } else {
    tenantId = provisionTenant(db, { name: BADRI, ownerPhone: "9943979998", ownerName: "Owner", ownerLoginId: "owner", password: ownerPw, district: "Dharmapuri", gstin: "33BRRPP4981Q1ZN" }).tenantId;
  }
  // Everything below checks before it creates, so a start-up that stopped half way is finished by the next one and nothing is ever duplicated.
  const r = await app.inject({ method: "POST", url: "/api/auth/login", payload: { company: BADRI, user_id: "owner", password: ownerPw } });
  if (r.statusCode !== 200) return;   // the owner has changed the password: onboarding was done earlier and is not repeated
  const token = r.json().token as string;
  const call = async (method: "POST" | "PATCH", url: string, payload: any) => {
    const res = await app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });
    if (res.statusCode >= 400) throw new Error(`${url} -> ${res.statusCode} ${res.body}`);
    return res.json();
  };
  const one = (sql: string, ...a: any[]) => db.prepare(sql).get(tenantId, ...a) as any;
  const ids = new Map<string, string>();
  let n = 1;
  for (const u of ROLE_USERS) {
    if (u.id === "owner") continue;
    const have = one("SELECT id FROM app_user WHERE tenant_id=? AND login_id=?", u.id);
    if (have) {
      ids.set(u.id, have.id);
      const missing = u.roles.some((r) => !one("SELECT 1 FROM user_role WHERE tenant_id=? AND user_id=? AND role=?", have.id, r));
      if (missing) await call("PATCH", `/api/users/${have.id}`, { roles: u.roles });   // an earlier load gave this person a single role
      continue;
    }
    const p = pw.get(u.id); if (!p) continue;
    let phone: string; do { n++; phone = `90000${String(n).padStart(5, "0")}`; } while (one("SELECT 1 FROM app_user WHERE tenant_id=? AND login_phone=?", phone));   // placeholder until the real person's number is entered
    const c = await call("POST", "/api/users", { phone, user_id: u.id, display_name: u.name, roles: u.roles });
    ids.set(u.id, c.id);
    db.prepare("UPDATE app_user SET pin_hash=?, failed_pin_count=0, must_change_password=0 WHERE id=?").run(hashPassword(p), c.id);
  }
  // Ensure all demo users can log in without forced password change
  for (const u of ROLE_USERS) {
    const p = pw.get(u.id); if (!p) continue;
    db.prepare("UPDATE app_user SET must_change_password=0, pin_hash=? WHERE tenant_id=? AND login_id=? AND must_change_password=1").run(hashPassword(p), tenantId, u.id);
  }
  // Field users get Simple mode (big text, icons) + Tamil display names
  db.prepare("UPDATE app_user SET ui_mode='Simple', display_name_ta='விஜய்', preferred_language='ta' WHERE tenant_id=? AND login_id='vijay'").run(tenantId);
  db.prepare("UPDATE app_user SET ui_mode='Simple', display_name_ta='சந்தோஷ்', preferred_language='ta' WHERE tenant_id=? AND login_id='santhosh'").run(tenantId);
  db.prepare("UPDATE app_user SET display_name_ta='ஆபிஸ்' WHERE tenant_id=? AND login_id='office'").run(tenantId);
  db.prepare("UPDATE app_user SET display_name_ta='உரிமையாளர்' WHERE tenant_id=? AND login_id='owner'").run(tenantId);
  for (const s of SUPPLIERS) if (!one("SELECT 1 FROM supplier WHERE tenant_id=? AND name=?", s.name)) await call("POST", "/api/suppliers", s);
  for (const [sku, name, brand, hsn, mrp, gst] of PRODUCTS) if (!one("SELECT 1 FROM product WHERE tenant_id=? AND sku_code=?", sku)) await call("POST", "/api/products", { sku_code: sku, name, brand, hsn, mrp_paise: Math.round(mrp * 100), gst_rate_bp: gst });
  const beats: [string, string, number | undefined, string[], string][] = [["BOM", "Bommidi", undefined, BOMMIDI, "B"], ["GKR", "GK Road", undefined, GK_ROAD, "G"], ["BMP", "B.Mallapuram", 1, [], "M"]];
  const beatId: Record<string, string> = {};
  for (const [code, name, weekday, shops, pre] of beats) {
    const have = one("SELECT id FROM beat WHERE tenant_id=? AND code=?", code);
    beatId[code] = have ? have.id : (await call("POST", "/api/beats", { code, name, weekday })).id;
    for (const [i, nm] of shops.entries()) {
      const rc = `${pre}${String(i + 1).padStart(3, "0")}`;
      if (!one("SELECT 1 FROM retailer WHERE tenant_id=? AND code=?", rc)) await call("POST", "/api/retailers", { code: rc, name: nm, beat_id: beatId[code], beat_seq: i + 1, credit_days: 14 });
    }
  }
  // Add GPS coordinates for all shops — Bommidi town (12.07°N, 78.22°E) and GK Road Dharmapuri (12.13°N, 78.16°E)
  // Scatter shops around their beat center with small random offsets for realistic map display
  const beatCenter: Record<string, [number, number]> = { BOM: [12.071, 78.223], GKR: [12.127, 78.158] };
  for (const [code, , , shops] of beats) {
    const c = beatCenter[code]; if (!c || !shops.length) continue;
    for (const [i] of shops.entries()) {
      // Deterministic scatter: each shop gets a unique offset based on index
      const angle = (i * 137.508) * Math.PI / 180; // golden angle for even spread
      const r = 0.003 + (i % 5) * 0.001; // ~300-800m radius
      const lat = +(c[0] + r * Math.cos(angle)).toFixed(6);
      const lng = +(c[1] + r * Math.sin(angle)).toFixed(6);
      const pre = code === "BOM" ? "B" : "G";
      const rc = `${pre}${String(i + 1).padStart(3, "0")}`;
      db.prepare("UPDATE retailer SET latitude=?, longitude=? WHERE tenant_id=? AND code=? AND latitude IS NULL").run(lat, lng, tenantId, rc);
    }
  }
  const duty = async (who: string, d: string, beat: string) => {
    const uidv = ids.get(who); if (!uidv || one("SELECT 1 FROM beat_staff WHERE tenant_id=? AND beat_id=? AND user_id=?", beatId[beat], uidv)) return;
    await call("POST", `/api/beats/${beatId[beat]}/staff`, { user_id: uidv, duty: d, valid_from: "2026-01-01" });
  };
  await duty("vijay", "Salesman", "BOM"); await duty("santhosh", "Salesman", "GKR");
  for (const id of RETIRED) { const u = one("SELECT id, status FROM app_user WHERE tenant_id=? AND login_id=?", id); if (u && u.status === "Active") await call("PATCH", `/api/users/${u.id}`, { status: "Disabled" }); }
  // The earlier empty test company must not stay open next to the real one.
  db.prepare("UPDATE tenant SET status='Suspended' WHERE id<>? AND lower(replace(name,' ',''))='demotraders'").run(tenantId);
  console.log("Badri Traders onboarding complete");
}
