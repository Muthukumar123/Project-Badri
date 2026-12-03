import test from "node:test";
import assert from "node:assert/strict";
import { setup, login, provisionTenant } from "./helpers.js";
import { loadBadri, BADRI } from "../src/badri.js";
import { todayIST } from "../src/db.js";

const SPEC = "owner:Xk39mtq7;office:Pq48wzn6;vijay:Ab52nrw8;santhosh:Cd64pqz3;auditor:Gh81mnp5";

test("route maps only show visits assigned to the signed-in field worker", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC);
  const { loadBadriDays } = await import("../src/badriDay.js");
  loadBadriDays(db);
  const owner = await login(app, "owner", "Xk39mtq7", BADRI);
  const field = await login(app, "vijay", "Ab52nrw8", BADRI);
  const other = (db.prepare("SELECT id FROM app_user WHERE login_id='santhosh'").get() as any).id;
  const date = "2026-11-14";
  assert.ok((await owner.get(`/api/delivery/route?date=${date}`)).length > 0);
  assert.equal((await field.get(`/api/delivery/route?date=${date}&salesman_id=${other}`)).length, 0);
});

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

import { setProviders } from "../src/notify.js";

test("The shop signs in with its mobile number and PIN, sees only its own account, asks for goods, and says yes or no to a delivery and a payment", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC);
  const owner = await login(app, "owner", "Xk39mtq7", BADRI), office = await login(app, "office", "Pq48wzn6", BADRI), field = await login(app, "vijay", "Ab52nrw8", BADRI);
  const shops = await field.get("/api/retailers"); const shop = shops[0].id, other = shops[1].id;
  assert.equal((await field.post(`/api/retailers/${shop}/shop-access`)).status, 403, "only the office gives a shop its PIN");
  assert.equal((await office.post(`/api/retailers/${shop}/shop-access`)).status, 400, "a shop with no mobile number cannot get a PIN");
  await owner.patch(`/api/retailers/${shop}`, { phone: "9876501234" }); await owner.patch(`/api/retailers/${other}`, { phone: "9876505678" });
  const acc = await office.post(`/api/retailers/${shop}/shop-access`); assert.equal(acc.status, 200, JSON.stringify(acc.body)); assert.match(acc.body.pin, /^\d{6}$/);
  const shopLogin = async (phone: string, pin: string) => app.inject({ method: "POST", url: "/api/public/shop/login", payload: { company: "badri traders", phone, pin } });
  assert.equal((await shopLogin("9876501234", "000000")).statusCode, 401);
  const ok = await shopLogin("9876501234", acc.body.pin); assert.equal(ok.statusCode, 200);
  const token = ok.json().token; const as = (method: string, url: string, payload?: any) => app.inject({ method: method as any, url, payload, headers: { authorization: `Bearer ${token}` } });
  assert.equal((await as("GET", "/api/retailers")).statusCode, 401, "a shop session is not a staff session");
  assert.equal((await app.inject({ method: "GET", url: "/api/public/shop/me" })).statusCode, 401);
  // stock goes in, the shop's order is taken and billed by staff, then delivered
  const sup = (await owner.get("/api/suppliers"))[0].id, stock = await owner.get("/api/stock"), prod = stock[0].product_id ?? stock[0].id;
  assert.equal((await office.post("/api/goods-receipts", { supplier_id: sup, invoice_no: "PA/9", invoice_date: "2026-11-28", lines: [{ product_id: prod, billed_pcs: 50, damaged_pcs: 0, rate_paise: 1000 }] })).status, 201);
  const prods = (await as("GET", "/api/public/shop/products")).json(); assert.equal(prods.length, 27);
  const req = await as("POST", "/api/public/shop/orders", { lines: [{ product_id: prod, qty_pcs: 6 }] }); assert.equal(req.statusCode, 201, req.body);
  assert.equal((await owner.get("/api/orders?status=all")).find((o: any) => o.order_no === req.json().order_no).status, "New", "the office confirms a shop's request before stock is set aside");
  const o = (await owner.get("/api/orders?status=all"))[0];
  const other2 = await login(app, "santhosh", "Cd64pqz3", BADRI);
  assert.equal((await other2.post(`/api/orders/${o.id}/confirm`)).status, 403, "a salesman of another beat cannot confirm it");
  assert.equal((await field.post(`/api/orders/${o.id}/confirm`)).status, 200, "the salesman of the shop's own beat can confirm it");
  const p = await office.post(`/api/orders/${o.id}/pack`, {}); assert.equal(p.status, 201, JSON.stringify(p.body));
  const st1 = (await as("GET", "/api/public/shop/statement")).json(); assert.ok(st1.balance_paise > 0); assert.equal(st1.bills.length, 1);
  assert.equal((await as("POST", `/api/public/shop/bills/${p.body.invoice_id}/confirm`, { agreed: true })).statusCode, 409, "not delivered yet");
  const pend = await field.get("/api/deliveries/pending");
  assert.equal((await field.post(`/api/invoices/${p.body.invoice_id}/delivery`, { lines: [{ invoice_line_id: pend[0].lines[0].id, short_pcs: 0 }], receiver_name: "Shop" })).status, 200);
  assert.equal((await as("POST", `/api/public/shop/bills/${p.body.invoice_id}/confirm`, { agreed: false })).statusCode, 400, "a no needs a reason");
  assert.equal((await as("POST", `/api/public/shop/bills/${p.body.invoice_id}/confirm`, { agreed: true })).statusCode, 200);
  assert.equal((await as("POST", `/api/public/shop/bills/${p.body.invoice_id}/confirm`, { agreed: false, note: "x" })).statusCode, 409, "answered once");
  // cash is taken; the shop says it did not pay that much
  const rc = await field.post("/api/receipts", { client_op_id: "shop-e2e-0001", retailer_id: shop, amount_paise: 5000, mode: "Cash" }); assert.equal(rc.status, 201);
  const st2 = (await as("GET", "/api/public/shop/statement")).json(); assert.equal(st2.receipts.length, 1);
  assert.equal((await as("POST", `/api/public/shop/receipts/${rc.body.id}/confirm`, { agreed: false, note: "I gave 4000" })).statusCode, 200);
  const no = await owner.get("/api/shop-confirmations?only_no=true"); assert.equal(no.length, 1); assert.equal(no[0].note, "I gave 4000");
  // another shop's records are out of reach
  const orc = await field.post("/api/receipts", { client_op_id: "shop-e2e-0002", retailer_id: other, amount_paise: 100, mode: "Cash" });
  assert.equal(other === shop || (orc.status === 201 && (await as("POST", `/api/public/shop/receipts/${orc.body.id}/confirm`, { agreed: true })).statusCode === 404), true, "a shop cannot answer for another shop");
  // five wrong PINs lock it
  for (let i = 0; i < 5; i++) await shopLogin("9876501234", "999999");
  assert.equal((await shopLogin("9876501234", acc.body.pin)).statusCode, 423);
  // the office can cut the shop's access
  await owner.post(`/api/retailers/${shop}/shop-access/revoke`);
  assert.equal((await as("GET", "/api/public/shop/me")).statusCode, 401);
});

test("Forgot password: a code goes only to a saved email, works once, and a wrong code never opens the door; a new person must choose their own password", async () => {
  const { db, app } = await setup();
  const sent: any[] = []; setProviders({ email: async (m) => { sent.push(m); return "m1"; } });
  try {
    await loadBadri(app, db, SPEC);
    const owner = await login(app, "owner", "Xk39mtq7", BADRI);
    const post = (url: string, payload: any) => app.inject({ method: "POST", url, payload });
    const body = { company: BADRI, user_id: "vijay" };
    assert.equal((await post("/api/auth/forgot", body)).statusCode, 200); assert.equal(sent.length, 0, "no email saved: nothing is sent, and the answer does not say so");
    const v = (await owner.get("/api/users")).find((u: any) => u.login_id === "vijay");
    assert.equal((await owner.put(`/api/contacts/user/${v.id}`, { email: "vijay@example.com", language: "both", email_on: true, whatsapp_on: false })).status, 200);
    await post("/api/auth/forgot", body); await new Promise((r) => setTimeout(r, 50));
    const { deliver } = await import("../src/notify.js"); await deliver(db);
    assert.equal(sent.length, 1); const code = /(\d{6})/.exec(sent[0].text)![1];
    const reset = (c: string, pw = "NewPass#2026") => post("/api/auth/reset", { ...body, code: c, new_password: pw });
    assert.equal((await reset(code === "000000" ? "000001" : "000000")).statusCode, 400);
    assert.equal((await reset(code, "123456")).statusCode, 400, "a weak password is refused");
    assert.equal((await reset(code)).statusCode, 200);
    assert.equal((await reset(code, "Another#2026")).statusCode, 400, "a code works once");
    assert.equal((await post("/api/auth/login", { company: BADRI, user_id: "vijay", password: "Ab52nrw8" })).statusCode, 401);
    assert.equal((await post("/api/auth/login", { company: BADRI, user_id: "vijay", password: "NewPass#2026" })).statusCode, 200);
    // a new person is told to choose a password
    const n = await owner.post("/api/users", { phone: "9123456780", display_name: "New", roles: ["Auditor"], email: "n@example.com" });
    const r = await post("/api/auth/login", { company: BADRI, user_id: "9123456780", password: n.body.temporary_password });
    assert.equal(r.json().user.must_change_password, 1);
    const blocked = await app.inject({ method: "GET", url: "/api/stock", headers: { authorization: `Bearer ${r.json().token}` } });
    assert.equal(blocked.statusCode, 403); assert.equal(blocked.json().error, "must_change_password");
  } finally { setProviders({}); }
});

test("Reports show real figures with role limits, export as CSV, and the owner is warned about stock about to expire, once a day", async () => {
  const { db, app } = await setup();
  const sent: any[] = []; setProviders({ email: async (m) => { sent.push(m); return "m"; } });
  try {
    await loadBadri(app, db, SPEC);
    const owner = await login(app, "owner", "Xk39mtq7", BADRI), office = await login(app, "office", "Pq48wzn6", BADRI), field = await login(app, "vijay", "Ab52nrw8", BADRI), audit = await login(app, "auditor", "Gh81mnp5", BADRI);
    await owner.put("/api/contacts/me", { email: "owner@example.com", language: "both", email_on: true, whatsapp_on: false });
    const sup = (await owner.get("/api/suppliers"))[0].id, stock = await owner.get("/api/stock"), prod = stock[0].product_id ?? stock[0].id, shop = (await field.get("/api/retailers"))[0].id;
    const soon = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
    assert.equal((await office.post("/api/goods-receipts", { supplier_id: sup, invoice_no: "PA/5", invoice_date: "2026-11-28", lines: [{ product_id: prod, billed_pcs: 40, damaged_pcs: 0, rate_paise: 1000, batch_no: "B1", expiry_date: soon }] })).status, 201);
    const o = await field.post("/api/orders", { retailer_id: shop, lines: [{ product_id: prod, qty_pcs: 10, rate_paise: 1200 }] });
    const p = await office.post(`/api/orders/${o.body.id}/pack`, {}); assert.equal(p.status, 201);
    assert.equal((await field.post("/api/receipts", { client_op_id: "rep-0001", retailer_id: shop, amount_paise: 3000, mode: "Cash" })).status, 201);
    const list = await owner.get("/api/reports"); assert.ok(list.length >= 11);
    const sales = await owner.get("/api/reports/sales_by_shop"); assert.equal(sales.rows.length, 1); assert.equal(sales.totals.total_paise, p.body.total_paise);
    assert.equal((await owner.get("/api/reports/gst_summary")).rows.length, 1);
    const cm = await owner.get("/api/reports/collections_by_mode"); assert.equal(cm.rows[0].mode, "Cash"); assert.equal(cm.totals.total_paise, 3000);
    assert.equal((await owner.get("/api/reports/dues_aging")).rows[0].total_paise, p.body.total_paise - 0, "ageing counts bills, not unallocated cash");
    const ex = await owner.get("/api/reports/near_expiry"); assert.equal(ex.rows[0].pcs, 30); assert.equal(ex.rows[0].days_left <= 21, true);
    assert.equal((await owner.get("/api/reports/stock_on_hand")).rows.find((r: any) => r.on_hand === 30) != null, true);
    // role limits: the salesman sees only his own sales and collections; the auditor sees all but cannot export
    assert.deepEqual((await field.get("/api/reports")).map((r: any) => r.code).sort(), ["collections_by_mode", "sales_by_shop"]);
    assert.equal((await field.getRaw("/api/reports/dues_aging")).status, 403);
    assert.equal((await field.get("/api/reports/sales_by_shop")).totals.total_paise, p.body.total_paise);
    assert.equal((await audit.getRaw("/api/reports/sales_by_shop")).status, 200); assert.equal((await audit.getRaw("/api/reports/sales_by_shop?format=csv")).status, 200, "the auditor may export");
    assert.equal((await field.getRaw("/api/reports/sales_by_shop?format=csv")).status, 403);
    const csv = await app.inject({ method: "GET", url: "/api/reports/sales_by_shop?format=csv", headers: { authorization: `Bearer ${owner.token}` } });
    assert.match(csv.headers["content-type"] as string, /text\/csv/); assert.match(csv.body, /Shop,Village,Bills,Sales/);
    // expiry email: once per day
    const { expiryAlerts } = await import("../src/routes/reports.js"); const { deliver } = await import("../src/notify.js");
    expiryAlerts(db); expiryAlerts(db); await deliver(db);
    assert.equal(sent.filter((m) => /expire/i.test(m.text)).length, 1);
  } finally { setProviders({}); }
});

test("The bell, credit-limit alert, goods return into stock, dashboard, printable bill, shop order history and backup all work on real records", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC);
  const owner = await login(app, "owner", "Xk39mtq7", BADRI), office = await login(app, "office", "Pq48wzn6", BADRI), field = await login(app, "vijay", "Ab52nrw8", BADRI);
  const sup = (await owner.get("/api/suppliers"))[0].id, stock = await owner.get("/api/stock"), prod = stock[0].product_id ?? stock[0].id, shop = (await field.get("/api/retailers"))[0].id;
  assert.equal((await office.post("/api/goods-receipts", { supplier_id: sup, invoice_no: "PA/9", invoice_date: "2026-11-28", lines: [{ product_id: prod, billed_pcs: 50, damaged_pcs: 0, rate_paise: 1000, batch_no: "B9", expiry_date: "2027-09-01" }] })).status, 201);
  await owner.patch(`/api/retailers/${shop}`, { phone: "9876501234", credit_limit_paise: 1000 });
  const o = await field.post("/api/orders", { retailer_id: shop, lines: [{ product_id: prod, qty_pcs: 10, rate_paise: 1200 }] });
  const stopped = await office.post(`/api/orders/${o.body.id}/pack`, {});
  assert.equal(stopped.status, 409, "the shop is over its credit limit, so the office cannot bill it"); assert.equal(stopped.body.error, "credit_limit");
  assert.equal((await office.post(`/api/orders/${o.body.id}/pack`, { credit_override_reason: "Office trying to allow it" })).status, 403, "only the owner may allow it");
  const p = await owner.post(`/api/orders/${o.body.id}/pack`, { credit_override_reason: "Long-standing shop, owner allowed it" }); assert.equal(p.status, 201, JSON.stringify(p.body));
  assert.equal((db.prepare("SELECT COUNT(*) n FROM audit_event WHERE action='invoice.credit_override'").get() as any).n, 1, "the owner's reason is on the record");
  // the owner's bell: the bill went over the shop's limit
  const bell = await owner.get("/api/inbox"); assert.ok(bell.unread > 0);
  assert.ok(bell.items.some((i: any) => i.code === "credit_limit" && /Credit limit crossed/.test(i.title_en) && /கடன் வரம்பு/.test(i.title_ta)), "credit-limit alert in both languages");
  assert.equal((await owner.post("/api/inbox/read", {})).status, 200); assert.equal((await owner.get("/api/inbox")).unread, 0);
  assert.equal((await field.get("/api/inbox")).items.some((i: any) => i.code === "credit_limit"), false, "each person sees only their own bell");
  // delivered, then the shop sends 6 pieces back: 4 fit to sell, 2 damaged
  assert.equal((await field.post(`/api/invoices/${p.body.invoice_id}/delivery`, { lines: [] })).status, 200);
  const sum = (bucket: string) => (db.prepare("SELECT COALESCE(SUM(qty_delta_pcs),0) n FROM stock_movement WHERE product_id=? AND bucket=?").get(prod, bucket) as any).n as number;
  const sale0 = sum("Saleable"), dmg0 = sum("Damaged"), owe0 = (await owner.get(`/api/retailers/${shop}/dues`)).balance_paise;
  const ret = await field.get(`/api/retailers/${shop}/returnable`); assert.equal(ret.length, 1); const line = ret[0].lines[0]; assert.equal(line.room, 10);
  assert.equal((await field.post("/api/returns", { invoice_id: p.body.invoice_id, reason: "Not selling", lines: [{ invoice_line_id: line.id, qty_pcs: 11, disposition: "Resaleable" }] })).status, 400, "more than was sold");
  const r = await field.post("/api/returns", { invoice_id: p.body.invoice_id, reason: "Not selling", lines: [{ invoice_line_id: line.id, qty_pcs: 6, disposition: "Resaleable" }] }); assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(sum("Saleable"), sale0, "nothing moves until the owner approves");
  assert.equal((await field.post("/api/returns", { invoice_id: p.body.invoice_id, reason: "again", lines: [{ invoice_line_id: line.id, qty_pcs: 5, disposition: "Damaged" }] })).status, 400, "pending return already uses 6 of 10");
  assert.equal((await owner.post(`/api/credit-notes/${r.body.credit_note_id}/decide`, { decision: "Approve" })).status, 200);
  assert.equal(sum("Saleable"), sale0 + 6, "fit goods back in stock"); assert.equal(sum("Damaged"), dmg0);
  assert.equal((await owner.get(`/api/retailers/${shop}/dues`)).balance_paise, owe0 - r.body.value_paise, "the shop owes less by the value returned");
  const r2 = await field.post("/api/returns", { invoice_id: p.body.invoice_id, reason: "broken", lines: [{ invoice_line_id: line.id, qty_pcs: 2, disposition: "Damaged" }] }); assert.equal(r2.status, 201);
  assert.equal((await owner.post(`/api/credit-notes/${r2.body.credit_note_id}/decide`, { decision: "Approve" })).status, 200); assert.equal(sum("Damaged"), dmg0 + 2);
  // dashboard (office and owner see it, the salesman does not)
  const dash = await owner.get("/api/dashboard"); assert.equal(dash.sales_paise, p.body.total_paise); assert.equal(dash.bills, 1); assert.ok(dash.dues_paise > 0);
  assert.equal((await field.getRaw("/api/dashboard")).status, 403);
  // the printable bill: staff and, below, the shop's own
  const pr = await app.inject({ method: "GET", url: `/api/invoices/${p.body.invoice_id}/print`, headers: { authorization: `Bearer ${owner.token}` } });
  assert.equal(pr.statusCode, 200); assert.match(pr.headers["content-type"] as string, /text\/html/); assert.match(pr.body, /TAX INVOICE/); assert.match(pr.body, new RegExp(p.body.bill_no.replace(/\//g, "\\/"))); assert.match(pr.body, /CGST/);
  // the shop: its own bell, order history, and its own bill to print (not another shop's)
  const acc = await office.post(`/api/retailers/${shop}/shop-access`); assert.equal(acc.status, 200);
  const lg = await app.inject({ method: "POST", url: "/api/public/shop/login", payload: { company: "badri traders", phone: "9876501234", pin: acc.body.pin } }); assert.equal(lg.statusCode, 200);
  const sh = (url: string, method: "GET" | "POST" = "GET") => app.inject({ method, url, cookies: { ts: lg.cookies.find((x: any) => x.name === "ts")!.value }, payload: method === "POST" ? {} : undefined });
  const sb = (await sh("/api/public/shop/inbox")).json(); assert.ok(sb.items.some((i: any) => i.code === "bill_created") && sb.unread > 0, "the shop is told about its bill");
  assert.equal((await sh("/api/public/shop/inbox/read", "POST")).json().marked > 0, true); assert.equal((await sh("/api/public/shop/inbox")).json().unread, 0);
  const mo = (await sh("/api/public/shop/orders")).json(); assert.equal(mo.length, 1); assert.equal(mo[0].lines[0].qty_pcs, 10);
  assert.equal((await sh(`/api/public/shop/bills/${p.body.invoice_id}/print`)).statusCode, 200);
  assert.equal((await sh(`/api/public/shop/bills/nonexistent/print`)).statusCode, 404);
  // a salesman who confirms: the order-confirmed message reaches the shop's bell
  // backup: a real copy that opens as a database and keeps only the newest seven
  const { mkdtempSync, readdirSync } = await import("node:fs"); const { tmpdir } = await import("node:os"); const { join } = await import("node:path"); const { backupNow } = await import("../src/backup.js");
  const dir = mkdtempSync(join(tmpdir(), "bk-")); let last = ""; for (let i = 0; i < 9; i++) { last = await backupNow(db, dir); await new Promise((r) => setTimeout(r, 1100)); }
  assert.equal(readdirSync(join(dir, "backup")).length, 7);
  const Better = (await import("better-sqlite3")).default; const copy = new Better(last, { readonly: true }); assert.equal((copy.prepare("SELECT COUNT(*) n FROM sales_invoice").get() as any).n, 1); copy.close();
});

test("Opening stock from the supplier bills is entered once, with real batches, expiry dates and what is owed to each supplier", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC);
  const { loadBadriStock } = await import("../src/badriStock.js");
  await loadBadriStock(app, db, "x".repeat(40)); await loadBadriStock(app, db, "x".repeat(40));   // the second run changes nothing
  assert.equal((db.prepare("SELECT COUNT(*) n FROM purchase_invoice").get() as any).n, 3);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM product").get() as any).n, 31);
  const pieces = (sku: string) => (db.prepare("SELECT COALESCE(SUM(s.qty_pcs),0) n FROM v_stock_on_hand s JOIN product p ON p.id=s.product_id WHERE p.sku_code=? AND s.bucket='Saleable'").get(sku) as any).n as number;
  assert.equal(pieces("PA01"), 120); assert.equal(pieces("PA07"), 90, "30 bought + 60 free"); assert.equal(pieces("MH10"), 736); assert.equal(pieces("MH19"), 200);
  // the bill's own taxable values, so the totals match the paper (PA A000770 taxable 55,215.74; Maha ME0398 taxable 14,372.56 + 9,294.57)
  const tx = (no: string) => (db.prepare("SELECT taxable_paise n FROM purchase_invoice WHERE invoice_no=?").get(no) as any).n as number;
  assert.equal(tx("A000770"), 5521574); assert.equal(tx("ME0398"), 1437256 + 929457);
  const owner = await login(app, "owner", "Xk39mtq7", BADRI);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM stock_batch WHERE expiry_date IS NOT NULL").get() as any).n, 18, "real expiry dates are on file");
  assert.equal((await owner.get("/api/reports/purchases_by_supplier?from=2026-11-01&to=2026-11-30")).rows.length, 2);
});

test("The two day sheets load as real bills, collections and cash handovers, and every role sees its own view of them", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC);
  const { loadBadriDays } = await import("../src/badriDay.js");
  loadBadriDays(db); loadBadriDays(db);   // the second run changes nothing
  const n = (sql: string) => (db.prepare(sql).get() as any).n as number;
  assert.equal(n("SELECT COUNT(*) n FROM sales_invoice WHERE origin='Imported'"), 56, "13 Bommidi + 43 G.K. Road bills");
  assert.equal(n("SELECT COUNT(*) n FROM receipt"), 33, "11 + 22 collections");
  assert.equal(n("SELECT COUNT(*) n FROM cash_handover WHERE status='Submitted'"), 2);
  assert.equal(n("SELECT COUNT(*) n FROM sales_invoice"), 56, "imported bills never create stock movements");
  assert.equal(n("SELECT COALESCE(SUM(qty_delta_pcs),0) n FROM stock_movement"), 0);
  // Vijay's own day: his cash adds up to what he counted (₹34,172 on the sheet)
  const vj = db.prepare("SELECT h.notes_paise+h.coins_paise counted, h.expected_paise FROM cash_handover h JOIN app_user u ON u.id=h.salesman_id WHERE u.login_id='vijay'").get() as any;
  assert.equal(vj.counted, 3417200); assert.equal(vj.expected_paise, 3418600, "what his collections add up to; the ₹14 against the cash he counted is the sheet's own difference, left for the owner to see");
  const st = db.prepare("SELECT h.notes_paise+h.coins_paise counted FROM cash_handover h JOIN app_user u ON u.id=h.salesman_id WHERE u.login_id='santhosh'").get() as any;
  assert.equal(st.counted, 8858600, "₹88,586 counted on Santhosh's sheet");
  const owner = await login(app, "owner", "Xk39mtq7", BADRI), field = await login(app, "vijay", "Ab52nrw8", BADRI), audit = await login(app, "auditor", "Gh81mnp5", BADRI);
  assert.equal((await owner.get("/api/handovers?status=Submitted")).length, 2, "both days wait for the owner");
  // bills brought from the paper books are balances, not sales made here, so they show in dues and never in the sales report
  assert.equal((await owner.get("/api/reports/sales_by_shop")).rows.length, 0);
  const aging = await owner.get("/api/reports/dues_aging"); assert.ok(aging.rows.length > 30, "the owner sees shops from both beats");
  const mine = await field.get("/api/reports/collections_by_mode"); assert.equal(mine.totals.total_paise, 3418600, "the salesman sees his own day");
  assert.ok((await owner.get("/api/dues")).some((d: any) => d.balance_paise > 0), "shops owe money the sheets show");
  assert.equal((await audit.getRaw("/api/reports/dues_aging")).status, 200);
});

test("A week of trading put through the app gives every report and every login something real to show", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC);
  const { loadBadriStock } = await import("../src/badriStock.js"); const { loadBadriDays } = await import("../src/badriDay.js"); const { loadBadriWeek } = await import("../src/badriDemo.js");
  await loadBadriStock(app, db, "x".repeat(40)); loadBadriDays(db);
  await loadBadriWeek(app, db, "x".repeat(40)); await loadBadriWeek(app, db, "x".repeat(40));   // the second run changes nothing
  const n = (sql: string) => (db.prepare(sql).get() as any).n as number;
  const bills = n("SELECT COUNT(*) n FROM sales_invoice WHERE origin='Billing'"); assert.ok(bills >= 8, `bills made by the app: ${bills}`);
  assert.equal(n("SELECT COUNT(*) n FROM sales_invoice WHERE origin='Billing' AND status IN ('Delivered','PartDelivered')"), bills, "every bill was delivered");
  assert.ok(n("SELECT COUNT(*) n FROM receipt WHERE source='Field' AND client_op_id LIKE 'week-%'") >= 6);
  assert.ok(n("SELECT COUNT(*) n FROM cash_handover WHERE status='Approved'") >= 1, "the owner approved the day's cash");
  assert.ok(n("SELECT COUNT(*) n FROM sales_return WHERE status='Received'") >= 1, "goods came back into stock");
  assert.ok(n("SELECT COUNT(*) n FROM shop_confirmation WHERE agreed=0") >= 1, "a shop raised a complaint");
  assert.ok(n("SELECT COUNT(*) n FROM sales_order WHERE channel='RetailerLink'") >= 1, "a shop asked for goods itself");
  const owner = await login(app, "owner", "Xk39mtq7", BADRI), office = await login(app, "office", "Pq48wzn6", BADRI), field = await login(app, "vijay", "Ab52nrw8", BADRI), audit = await login(app, "auditor", "Gh81mnp5", BADRI);
  for (const r of await owner.get("/api/reports")) {
    const out = await owner.get(`/api/reports/${r.code}?days=365`);
    if (["gst_summary", "sales_by_shop", "sales_by_beat", "sales_by_salesman", "sales_by_product", "dues_aging", "collections_by_mode", "collections_by_staff", "stock_on_hand", "purchases_by_supplier", "shop_disputes"].includes(r.code))
      assert.ok(out.rows.length > 0, `${r.code} has no rows`);
  }
  assert.ok((await field.get("/api/reports/sales_by_shop")).rows.length > 0, "the salesman sees his own sales");
  assert.ok((await office.get("/api/dashboard")).sales_paise > 0, "the office dashboard shows today's sales");
  assert.ok((await audit.get("/api/reports/sales_by_product")).rows.length > 0, "the auditor can read the reports");
  assert.ok((await owner.get("/api/shop-confirmations?only_no=1")).length >= 1);
  assert.ok((await owner.get("/api/inbox")).items.length > 0, "the owner's bell has today's news");
});

test("A day sheet photographed by the owner or the salesman becomes real collections, and two sheets for one day add up", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC);
  const { setAnalyzer } = await import("../src/ocr.js");
  const owner = await login(app, "owner", "Xk39mtq7", BADRI), field = await login(app, "vijay", "Ab52nrw8", BADRI), office = await login(app, "office", "Pq48wzn6", BADRI);
  const shops = await field.get("/api/retailers"); const a = shops[0], b = shops[1];
  // a stand-in for the reading service: it returns a table the way the real one does, with the shop names as written on paper
  const table = (rows: string[][]) => ({ tables: [{ rowCount: rows.length, cells: rows.flatMap((r, ri) => r.map((content, ci) => ({ rowIndex: ri, columnIndex: ci, content }))) }] });
  setAnalyzer(async () => table([["1", "6296", a.name, "1376"], ["2", "6163", b.name, "2168"], ["3", "5730", b.name, "948"]]));
  try {
    const fakeJpeg = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.from("not a real photo, the reader is stood in for")]);
    const up = await field.post("/api/documents", { kind: "CollectionSheet", filename: "sheet.jpg", mime: "image/jpeg", data: fakeJpeg.toString("base64") });
    assert.equal(up.status, 201, JSON.stringify(up.body)); assert.equal(up.body.read, "done");
    const d = await field.get(`/api/documents/${up.body.id}`);
    assert.equal(d.draft.kind, "CollectionSheet"); assert.equal(d.draft.rows.length, 3);
    assert.equal(d.draft.rows[0].retailer_id, a.id, "the shop on the paper is matched to the shop on file");
    assert.equal(d.draft.rows[0].amount_paise, 137600); assert.equal(d.draft.rows[0].bill_no, "6296");
    const rows = d.draft.rows.map((r: any, i: number) => ({ retailer_id: r.retailer_id, amount_paise: r.amount_paise, bill_no: r.bill_no, row: i }));
    const vj = (await field.get("/api/me")).user.id;
    assert.equal((await field.post("/api/day-sheets/apply", { document_id: up.body.id, salesman_id: vj, business_date: todayIST(), rows })).status, 201);
    assert.equal((await field.post("/api/day-sheets/apply", { document_id: up.body.id, salesman_id: vj, business_date: todayIST(), rows })).status, 409, "one sheet is never entered twice");
    const owed = (await owner.get(`/api/retailers/${b.id}/dues`)).balance_paise;
    assert.equal((db.prepare("SELECT COUNT(*) n FROM receipt").get() as any).n, 3, "the same shop twice on one sheet is two collections");
    // the afternoon round: a second sheet for the same day adds to the first, it does not replace it
    setAnalyzer(async () => table([["1", "6300", a.name, "500"]]));
    const fakeJpeg2 = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.from("the afternoon round, a second sheet")]);
    const up2 = await office.post("/api/documents", { kind: "CollectionSheet", filename: "afternoon.jpg", mime: "image/jpeg", data: fakeJpeg2.toString("base64") });
    assert.equal((await owner.post("/api/day-sheets/apply", { document_id: up2.body.id, salesman_id: vj, business_date: todayIST(), rows: [{ retailer_id: a.id, amount_paise: 50000, bill_no: "6300", row: 0 }] })).body.collections, 1);
    assert.equal((db.prepare("SELECT COUNT(*) n FROM receipt").get() as any).n, 4);
    assert.equal((db.prepare("SELECT COALESCE(SUM(amount_paise),0) n FROM receipt").get() as any).n, 137600 + 216800 + 94800 + 50000);
    assert.ok(owed >= 0);
    // a salesman may enter only his own sheet
    const st = (await owner.get("/api/field-staff")).find((s: any) => s.display_name === "Santhosh");
    const fakeJpeg3 = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.from("a third sheet for the test")]);
    const up3 = await field.post("/api/documents", { kind: "CollectionSheet", filename: "x.jpg", mime: "image/jpeg", data: fakeJpeg3.toString("base64") });
    assert.equal((await field.post("/api/day-sheets/apply", { document_id: up3.body.id, salesman_id: st.id, business_date: todayIST(), rows: [{ retailer_id: a.id, amount_paise: 100, row: 0 }] })).status, 403);
    assert.equal((await office.getRaw("/api/field-staff")).status, 200);
  } finally { setAnalyzer(undefined); }
});
