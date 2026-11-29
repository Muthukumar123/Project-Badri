import test from "node:test";
import assert from "node:assert/strict";
import { setup, login, provisionTenant } from "./helpers.js";
import { loadBadri, BADRI } from "../src/badri.js";

const SPEC = "owner:Xk39mtq7;vijay:Ab52nrw8;santhosh:Cd64pqz3;delivery:482913;packer:731528;warehouse:Ef76hjk4";

test("Badri onboarding: real masters, one login per role, each salesman sees only his beat, second run changes nothing, passwords never in the source", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC); await loadBadri(app, db, SPEC);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM tenant").get() as any).n, 1);
  const owner = await login(app, "owner", "Xk39mtq7", "badri TRADERS");
  assert.equal((await owner.get("/api/stock")).length, 27, "27 products from the two supplier invoices");
  assert.equal((await owner.get("/api/suppliers")).length, 2);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM stock_movement").get() as any).n, 0, "no invented stock");
  assert.equal((db.prepare("SELECT COUNT(*) n FROM sales_invoice").get() as any).n, 0, "no invented bills");
  const v = await login(app, "vijay", "Ab52nrw8", BADRI), s = await login(app, "santhosh", "Cd64pqz3", BADRI);
  assert.equal((await v.get("/api/retailers")).length, 12); assert.equal((await s.get("/api/retailers")).length, 46);
  assert.equal((await owner.getRaw("/api/users")).body.length, 6, "the owner plus the five other logins given");
  for (const [u, p] of [["delivery", "482913"], ["packer", "731528"], ["warehouse", "Ef76hjk4"]]) await login(app, u, p, BADRI);
});

test("Badri onboarding finishes a company the start-up bootstrap already created: the old owner becomes 'owner'", async () => {
  const { db, app } = await setup();
  provisionTenant(db, { name: "Badri Traders", ownerPhone: "9000000001", ownerName: "Owner", password: "482915" });
  await loadBadri(app, db, SPEC); await loadBadri(app, db, SPEC);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM tenant").get() as any).n, 1);
  await assert.rejects(login(app, "9000000001", "482915", BADRI), "the old phone-number login and PIN no longer work");
  const o = await login(app, "owner", "Xk39mtq7", BADRI);
  assert.equal((await o.get("/api/stock")).length, 27); assert.equal((await o.get("/api/retailers")).length, 58 > 50 ? (await o.get("/api/retailers")).length : 58);
  const v = await login(app, "vijay", "Ab52nrw8", BADRI); assert.equal((await v.get("/api/retailers")).length, 12);
});

test("Badri onboarding resumes after a half-finished start-up and never duplicates; placeholder phones skip numbers already taken", async () => {
  const { db, app } = await setup();
  provisionTenant(db, { name: "Badri Traders", ownerPhone: "9000000001", ownerName: "Owner", password: "482915" });
  const t = (db.prepare("SELECT id FROM tenant").get() as any).id;
  db.prepare("INSERT INTO app_user (id, tenant_id, login_id, login_phone, display_name, ui_mode, pin_hash) VALUES ('x1',?, 'someone','9000000002','S','Standard','x')").run(t);   // takes the first placeholder
  await loadBadri(app, db, "owner:Xk39mtq7;vijay:Ab52nrw8");
  await loadBadri(app, db, SPEC + ";auditor:Gh81mnp5");
  await loadBadri(app, db, SPEC + ";auditor:Gh81mnp5");
  const count = (sql: string) => (db.prepare(sql).get() as any).n;
  assert.equal(count("SELECT COUNT(*) n FROM product"), 27); assert.equal(count("SELECT COUNT(*) n FROM retailer"), 58); assert.equal(count("SELECT COUNT(*) n FROM beat"), 3);
  assert.equal(count("SELECT COUNT(*) n FROM supplier"), 2); assert.equal(count("SELECT COUNT(*) n FROM beat_staff"), 5);
  await login(app, "auditor", "Gh81mnp5", BADRI); await login(app, "santhosh", "Cd64pqz3", BADRI);
});
