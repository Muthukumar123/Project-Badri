import { buildApp } from "./app.js";
import { loadBadri } from "./badri.js";
import { loadBadriStock } from "./badriStock.js";
import { loadBadriDays } from "./badriDay.js";
import { loadBadriWeek } from "./badriDemo.js";
import { openDb } from "./db.js";
import { startOutboxTimer } from "./notify.js";
import { backupIfDue } from "./backup.js";
import { expiryAlerts } from "./routes/reports.js";
import { provisionTenant } from "./tenant.js";
import { weakPassword } from "./security.js";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const production = process.env.NODE_ENV === "production";
const secret = process.env.SESSION_SECRET ?? (production ? "" : randomBytes(32).toString("hex"));
if (!secret || secret.length < 32) { console.error("SESSION_SECRET (32+ characters) is required in production"); process.exit(1); }
const dataDir = process.env.DATA_DIR ?? "./data";
if (dataDir !== ":memory:") mkdirSync(dataDir, { recursive: true });
const db = openDb(dataDir === ":memory:" ? ":memory:" : join(dataDir, "tradeflow.db"));
// One-time bootstrap: creates the first business when the database is empty and BOOTSTRAP_* settings are present.
// Remove the BOOTSTRAP_* settings once the owner has signed in and changed the password.
const { BOOTSTRAP_BUSINESS: bb, BOOTSTRAP_PHONE: bp, BOOTSTRAP_OWNER: bo, BOOTSTRAP_PIN: bpin0, BOOTSTRAP_PASSWORD: bpw, BOOTSTRAP_USER_ID: buid, BOOTSTRAP_DISTRICT: bd } = process.env;
const bpin = bpw ?? bpin0;
if (bb && bp && bo && bpin) {
  const w = /^\d{10}$/.test(bp) ? weakPassword(bpin, buid ?? bp, bp) : "bad phone";
  if (w) console.error("Bootstrap skipped:", w);
  else {
    // IMMEDIATE takes the write lock first, so two instances starting together cannot both create the business.
    const created = db.transaction(() => {
      if (db.prepare("SELECT 1 FROM tenant").get()) return false;
      provisionTenant(db, { name: bb, ownerPhone: bp, ownerName: bo, ownerLoginId: buid, password: bpin, district: bd });
      return true;
    }).immediate();
    if (created) console.log("Bootstrap: first business created");
  }
}
startOutboxTimer(db);
setInterval(() => { try { expiryAlerts(db); } catch (e) { console.error("Expiry alert failed:", (e as Error).message); } }, 6 * 3600e3).unref();
const nightly = () => backupIfDue(db, dataDir).then((f) => { if (f) console.log("Backup written:", f); }).catch((e) => console.error("Backup failed:", (e as Error).message));
setTimeout(nightly, 30_000).unref(); setInterval(nightly, 3 * 3600e3).unref();   // a copy at least once a day, newest 7 kept
const here = dirname(fileURLToPath(import.meta.url));
const app = await buildApp({ db, secret, production, dataDir, webRoot: process.env.WEB_ROOT ?? join(here, "../public") });
await app.listen({ port: Number(process.env.PORT ?? 8080), host: "0.0.0.0" });
await loadBadri(app, db, process.env.BADRI_USERS).catch((e) => console.error("Badri onboarding failed:", e.message));
await loadBadriStock(app, db, secret).catch((e) => console.error("Opening stock load failed:", e.message));
try { loadBadriDays(db); } catch (e) { console.error("Day sheet load failed:", (e as Error).message); }
await loadBadriWeek(app, db, secret).catch((e) => console.error("Week load failed:", e.message));
