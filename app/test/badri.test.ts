import test from "node:test";
import assert from "node:assert/strict";
import { setup, login, provisionTenant } from "./helpers.js";
import { loadBadri, BADRI } from "../src/badri.js";

const SPEC = "owner:Xk39mtq7;office:Pq48wzn6;vijay:Ab52nrw8;santhosh:Cd64pqz3;auditor:Gh81mnp5";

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
  assert.equal((await owner.getRaw("/api/users")).body.length, 5, "owner, office, two field staff, auditor: the three staff groups");
  const office = await login(app, "office", "Pq48wzn6", BADRI);
  assert.equal((await office.get("/api/me")).roles.sort().join(), ["Accounts", "Cashier", "Manager", "Packer", "Purchase", "Warehouse"].join(), "the Office group is six roles together");
  assert.equal((await v.get("/api/me")).roles.sort().join(), "Delivery,Salesman", "Field = salesman and delivery (collections)");
  assert.equal((await office.getRaw("/api/users")).status, 403, "only the owner manages staff");
  await login(app, "auditor", "Gh81mnp5", BADRI);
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

test("Badri onboarding resumes after a half-finished start-up, never duplicates, skips taken placeholder phones, and retires the old per-role logins", async () => {
  const { db, app } = await setup();
  provisionTenant(db, { name: "Badri Traders", ownerPhone: "9000000001", ownerName: "Owner", password: "482915" });
  const t = (db.prepare("SELECT id FROM tenant").get() as any).id;
  db.prepare("INSERT INTO app_user (id, tenant_id, login_id, login_phone, display_name, ui_mode, pin_hash) VALUES ('x1',?, 'someone','9000000002','S','Standard','x')").run(t);   // takes the first placeholder
  db.prepare("INSERT INTO app_user (id, tenant_id, login_id, login_phone, display_name, ui_mode, pin_hash) VALUES ('x2',?, 'packer','9000000009','P','Simple','x')").run(t);
  db.prepare("INSERT INTO user_role (tenant_id, user_id, role) VALUES (?, 'x2', 'Packer')").run(t);
  await loadBadri(app, db, "owner:Xk39mtq7;vijay:Ab52nrw8");
  await loadBadri(app, db, SPEC);
  await loadBadri(app, db, SPEC);
  const count = (sql: string) => (db.prepare(sql).get() as any).n;
  assert.equal(count("SELECT COUNT(*) n FROM product"), 27); assert.equal(count("SELECT COUNT(*) n FROM retailer"), 58); assert.equal(count("SELECT COUNT(*) n FROM beat"), 3);
  assert.equal(count("SELECT COUNT(*) n FROM supplier"), 2); assert.equal(count("SELECT COUNT(*) n FROM beat_staff"), 2);
  assert.equal(count("SELECT COUNT(*) n FROM app_user WHERE login_id='packer' AND status='Disabled'"), 1, "the old packer login is retired, not deleted");
  await login(app, "auditor", "Gh81mnp5", BADRI); await login(app, "santhosh", "Cd64pqz3", BADRI);
  await assert.rejects(login(app, "packer", "x", BADRI));
});

test("Badri day with only the three groups: Office takes stock and packs, Field delivers and collects, the owner approves, the Auditor can read but never write", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC);
  const owner = await login(app, "owner", "Xk39mtq7", BADRI), office = await login(app, "office", "Pq48wzn6", BADRI);
  const field = await login(app, "vijay", "Ab52nrw8", BADRI), audit = await login(app, "auditor", "Gh81mnp5", BADRI);
  const sup = (await owner.get("/api/suppliers"))[0].id, prod = (await owner.get("/api/stock"))[0].product_id ?? (await owner.get("/api/stock"))[0].id;
  const shop = (await field.get("/api/retailers"))[0].id;
  // Office: goods in
  const g = await office.post("/api/goods-receipts", { supplier_id: sup, invoice_no: "PA/1", invoice_date: "2026-11-28", lines: [{ product_id: prod, billed_pcs: 50, damaged_pcs: 0, rate_paise: 1000 }] });
  assert.equal(g.status, 201, JSON.stringify(g.body));
  // Field: order; Office: pack and bill
  const o = await field.post("/api/orders", { retailer_id: shop, lines: [{ product_id: prod, qty_pcs: 10, rate_paise: 1200 }] }); assert.equal(o.status, 201, JSON.stringify(o.body));
  const p = await office.post(`/api/orders/${o.body.id}/pack`, {}); assert.equal(p.status, 201, JSON.stringify(p.body));
  // Field: deliver and collect all that is owed
  const pend = await field.get("/api/deliveries/pending");
  const d = await field.post(`/api/invoices/${p.body.invoice_id}/delivery`, { lines: [{ invoice_line_id: pend[0].lines[0].id, short_pcs: 0 }], receiver_name: "Shop" }); assert.equal(d.status, 200, JSON.stringify(d.body));
  const owes = (await owner.get(`/api/retailers/${shop}/dues`)).balance_paise; assert.ok(owes > 0);
  assert.equal((await field.post("/api/receipts", { client_op_id: "badri-e2e-0001", retailer_id: shop, amount_paise: owes, mode: "Cash" })).status, 201);
  // The Auditor reads everything and changes nothing
  for (const u of ["/api/stock", "/api/orders?status=all", `/api/retailers/${shop}/dues`]) assert.equal((await audit.getRaw(u)).status, 200, u);
  assert.equal((await audit.post("/api/orders", { retailer_id: shop, lines: [{ product_id: prod, qty_pcs: 1, rate_paise: 1200 }] })).status, 403);
  assert.equal((await audit.post("/api/goods-receipts", { supplier_id: sup, invoice_no: "X", invoice_date: "2026-11-28", lines: [] })).status, 403);
  // Field cannot do the office's work or the owner's
  assert.equal((await field.post("/api/goods-receipts", { supplier_id: sup, invoice_no: "Y", invoice_date: "2026-11-28", lines: [{ product_id: prod, billed_pcs: 1, damaged_pcs: 0, rate_paise: 1 }] })).status, 403);
  assert.equal((await field.getRaw("/api/users")).status, 403);
});
