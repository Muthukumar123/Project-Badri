// Creates a new business and its owner. Usage: node dist/provision.js "Badri Traders" 9XXXXXXXXX "Owner Name" PIN [District]
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { openDb } from "./db.js";
import { provisionTenant } from "./tenant.js";
import { weakPin } from "./security.js";

const [name, phone, owner, pin, district] = process.argv.slice(2);
if (!name || !/^\d{10}$/.test(phone ?? "") || !owner || !pin) { console.error('Usage: provision "Business name" 10-digit-phone "Owner name" PIN [District]'); process.exit(2); }
const w = weakPin(pin, phone); if (w || pin.length < 6) { console.error(w ?? "Owner PIN must be at least 6 digits"); process.exit(2); }
const dir = process.env.DATA_DIR ?? "./data"; mkdirSync(dir, { recursive: true });
const r = provisionTenant(openDb(join(dir, "tradeflow.db")), { name, ownerPhone: phone, ownerName: owner, pin, district });
console.log("Created business", r.tenantId);
