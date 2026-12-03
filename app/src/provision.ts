// Creates a new business and its owner. Usage: node dist/provision.js "Badri Traders" owner-user-id 9XXXXXXXXX "Owner Name" PASSWORD [District]
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { openDb } from "./db.js";
import { provisionTenant } from "./tenant.js";
import { weakPassword } from "./security.js";

const [name, userId, phone, owner, password, district] = process.argv.slice(2);
if (!name || !/^[a-z0-9][a-z0-9._-]{2,39}$/.test(userId ?? "") || !/^\d{10}$/.test(phone ?? "") || !owner || !password) { console.error('Usage: provision "Business name" user-id 10-digit-phone "Owner name" PASSWORD [District]'); process.exit(2); }
const w = weakPassword(password, userId, phone); if (w || password.length < 8) { console.error(w ?? "Owner password must be at least 8 characters"); process.exit(2); }
const dir = process.env.DATA_DIR ?? "./data"; mkdirSync(dir, { recursive: true });
const r = provisionTenant(openDb(join(dir, "tradeflow.db")), { name, ownerLoginId: userId, ownerPhone: phone, ownerName: owner, password, district });
console.log("Created business", r.tenantId);
