// Demo data for local runs only: synthetic shop names, never the real pilot's. Usage: DATA_DIR=./data npx tsx src/seed.ts
import { join } from "node:path";
import { openDb, todayIST, uid } from "./db.js";
import { provisionTenant } from "./tenant.js";
import { hashPassword } from "./security.js";

const db = openDb(process.env.DATA_DIR === ":memory:" ? ":memory:" : join(process.env.DATA_DIR ?? "./data", "tradeflow.db"));
if ((db.prepare("SELECT COUNT(*) n FROM tenant").get() as any).n) { console.log("Database already has a business; not seeding."); process.exit(0); }
const { tenantId, ownerId } = provisionTenant(db, { name: "Demo Traders", ownerPhone: "9000000001", ownerName: "Owner", ownerLoginId: "owner", password: "482915", district: "Dharmapuri" });
const mk = (loginId: string, phone: string, name: string, ta: string, role: string, mode: string, pw: string) => {
  const id = uid();
  db.prepare("INSERT INTO app_user (id, tenant_id, login_id, login_phone, display_name, display_name_ta, ui_mode, pin_hash) VALUES (?,?,?,?,?,?,?,?)").run(id, tenantId, loginId, phone, name, ta, mode, hashPassword(pw));
  db.prepare("INSERT INTO user_role (tenant_id, user_id, role) VALUES (?,?,?)").run(tenantId, id, role); return id;
};
const sales = mk("vijay", "9000000002", "Vijay", "விஜய்", "Salesman", "Standard", "593026");
const driver = mk("kumar", "9000000003", "Kumar", "குமார்", "Delivery", "Simple", "739102");
const beat = uid();
db.prepare("INSERT INTO beat (id, tenant_id, code, name, name_ta) VALUES (?,?,?,?,?)").run(beat, tenantId, "BOM", "Bommidi", "பொம்மிடி");
for (const u of [sales, driver]) db.prepare("INSERT INTO beat_staff (id, tenant_id, beat_id, user_id, duty, valid_from) VALUES (?,?,?,?,?, '2026-01-01')").run(uid(), tenantId, beat, u, u === sales ? "Salesman" : "Delivery");
const shops = [["Murugan Stores", "முருகன் ஸ்டோர்ஸ்", "Bommidi"], ["Lakshmi Provision", "லட்சுமி மளிகை", "Bommidi"], ["Selvam Tea Shop", "செல்வம் டீக்கடை", "Papparapatti"], ["Annamalai Stores", "அண்ணாமலை ஸ்டோர்ஸ்", "Bommidi"]];
shops.forEach(([n, ta, v], i) => db.prepare("INSERT INTO retailer (id, tenant_id, code, name, name_ta, village, beat_id, beat_seq, credit_days, phone, search_text) VALUES (?,?,?,?,?,?,?,?,14,?,?)")
  .run(uid(), tenantId, `S${i + 1}`, n, ta, v, beat, i + 1, `98400000${i}0`, `${n} ${ta} ${v}`.toLowerCase()));
db.prepare("INSERT INTO product (id, tenant_id, sku_code, name, name_ta, hsn, mrp_paise, gst_rate_bp) VALUES (?,?,?,?,?,?,?,?)").run(uid(), tenantId, "BIS1", "Biscuit pack", "பிஸ்கட்", "1905", 1000, 1200);
db.prepare("INSERT INTO product (id, tenant_id, sku_code, name, name_ta, hsn, mrp_paise, gst_rate_bp) VALUES (?,?,?,?,?,?,?,?)").run(uid(), tenantId, "OIL1", "Oil 1L", "எண்ணெய் 1L", "1512", 14000, 500);
console.log("Demo ready. Company \"Demo Traders\" · owner / 482915 · vijay (Salesman) / 593026 · kumar (Delivery) / 739102 (today:", todayIST() + ")");
void ownerId;
