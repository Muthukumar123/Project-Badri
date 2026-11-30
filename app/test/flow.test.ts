import { test } from "node:test";
import assert from "node:assert/strict";
import { login, provisionTenant, provisionTestTenant, setup, type Client } from "./helpers.js";
import { todayIST } from "../src/db.js";

const R = (n: number) => n * 100;                       // rupees -> paise
const AMOUNTS = [1376, 2168, 948, 5000, 3184, 11847, 230, 5089, 2079, 1131, 1126]; // Vijay / Bommidi sheet, 12 Nov 2026

test("a full collection day, from sign-in to owner approval", async () => {
  const { app, db } = await setup();
  const { tenantId } = provisionTestTenant(db, { name: "Pilot Traders", ownerPhone: "9000000001", ownerName: "Owner", password: "482915" });
  const owner = await login(app, "9000000001", "482915");

  // --- staff: the owner adds a salesman and a delivery boy; PINs are generated, shown once
  const sm = await owner.post("/api/users", { phone: "9000000002", display_name: "Vijay", roles: ["Salesman"] });
  assert.equal(sm.status, 201); assert.match(sm.body.temporary_password, /^\d{6}$/, "salesman (field staff) gets a 6-digit password in Simple mode");
  const db1 = await owner.post("/api/users", { phone: "9000000003", display_name: "Kumar", roles: ["Delivery"] });
  assert.match(db1.body.temporary_password, /^\d{6}$/, "delivery staff get a 6-digit password and Simple mode");
  const users = await owner.get("/api/users");
  assert.equal(users.find((u: any) => u.display_name === "Kumar").ui_mode, "Simple");

  // --- masters
  const beat = (await owner.post("/api/beats", { code: "BOM", name: "Bommidi", name_ta: "பொம்மிடி" })).body.id;
  const salesmanId = users.find((u: any) => u.display_name === "Vijay").id;
  await owner.post(`/api/beats/${beat}/staff`, { user_id: salesmanId, duty: "Salesman", valid_from: "2026-01-01" });
  const prod = (await owner.post("/api/products", { sku_code: "P1", name: "Biscuit", hsn: "1905", mrp_paise: 1000, gst_rate_bp: 0 })).body.id;
  const shopIds: string[] = [];
  for (let i = 0; i < AMOUNTS.length; i++) {
    const r = await owner.post("/api/retailers", { code: `S${i + 1}`, name: `Shop ${i + 1}`, beat_id: beat, beat_seq: i + 1, credit_days: 14 });
    assert.equal(r.status, 201); shopIds.push(r.body.id);
  }
  const upiShop = (await owner.post("/api/retailers", { code: "S12", name: "Shop 12", beat_id: beat })).body.id;
  const outside = (await owner.post("/api/retailers", { code: "Z1", name: "Not on Vijay's beat" })).body.id;

  // --- bills (owner billing) so the shops owe the amounts
  const billIds: string[] = [];
  for (let i = 0; i < AMOUNTS.length; i++) {
    const b = await owner.post("/api/invoices", { retailer_id: shopIds[i], lines: [{ product_id: prod, qty_pcs: 1, rate_paise: R(AMOUNTS[i]) }] });
    assert.equal(b.status, 201); assert.equal(b.body.total_paise, R(AMOUNTS[i])); billIds.push(b.body.id);
  }
  const upiBill = (await owner.post("/api/invoices", { retailer_id: upiShop, lines: [{ product_id: prod, qty_pcs: 1, rate_paise: R(3528) }] })).body.id;

  // --- sign-in as the salesman; beat scoping
  const vijay = await login(app, "9000000002", sm.body.temporary_password);
  const mine = await vijay.get("/api/retailers");
  assert.equal(mine.length, 12, "salesman sees the 12 shops on his beat");
  assert.ok(!mine.some((r: any) => r.id === outside), "…and not shops of other beats");
  const denied = await vijay.post("/api/receipts", { client_op_id: "op-out-1", retailer_id: outside, amount_paise: R(100), mode: "Cash" });
  assert.equal(denied.status, 403);
  assert.equal((await vijay.post("/api/users", { phone: "9111111111", display_name: "x", roles: ["Owner"] })).status, 403, "a salesman cannot add users");

  // --- capture eleven cash receipts, each allocated to the shop's bill
  const today = todayIST();
  const rcpt: string[] = [];
  for (let i = 0; i < AMOUNTS.length; i++) {
    const r = await vijay.post("/api/receipts", { client_op_id: `op-${i + 1}-uuid`, retailer_id: shopIds[i], amount_paise: R(AMOUNTS[i]), mode: "Cash", allocations: [{ invoice_id: billIds[i], amount_paise: R(AMOUNTS[i]) }] });
    assert.equal(r.status, 201, JSON.stringify(r.body)); rcpt.push(r.body.id);
  }
  // double tap: same client_op_id gives the same receipt, not a second one
  const again = await vijay.post("/api/receipts", { client_op_id: "op-1-uuid", retailer_id: shopIds[0], amount_paise: R(AMOUNTS[0]), mode: "Cash" });
  assert.equal(again.body.id, rcpt[0]); assert.equal(again.body.replay, true);
  assert.equal((await vijay.post("/api/receipts", { client_op_id: "op-1-uuid", retailer_id: shopIds[0], amount_paise: R(999), mode: "Cash" })).status, 409, "same id, different money is refused");
  assert.equal((await vijay.post("/api/receipts", { client_op_id: "op-nomode-1", retailer_id: shopIds[0], amount_paise: R(10) })).status, 400, "missing mode is an error, never silently cash");
  // UPI without proof is refused; with UTR it is captured but not yet in the books
  assert.equal((await vijay.post("/api/receipts", { client_op_id: "op-upi-bad", retailer_id: upiShop, amount_paise: R(3528), mode: "Upi" })).status, 400);
  const upi = await vijay.post("/api/receipts", { client_op_id: "op-upi-1-uuid", retailer_id: upiShop, amount_paise: R(3528), mode: "Upi", upi: { utr: "UTR000001" }, allocations: [{ invoice_id: upiBill, amount_paise: R(3528) }] });
  assert.equal(upi.status, 201);
  assert.equal((await vijay.post("/api/receipts", { client_op_id: "op-upi-2-uuid", retailer_id: shopIds[0], amount_paise: R(50), mode: "Upi", upi: { utr: "UTR000001" } })).status, 409, "same UTR twice");

  // money is "received, not cleared": shop still owes until clearing
  const dues0 = await vijay.get(`/api/retailers/${shopIds[0]}/dues`);
  assert.equal(dues0.balance_paise, R(AMOUNTS[0])); assert.equal(dues0.received_not_cleared_paise, R(AMOUNTS[0]));

  // one row per shop in "today's shops", with money on it
  const visits = await vijay.get(`/api/visits?date=${today}`);
  const v0 = visits.find((v: any) => v.retailer_id === shopIds[0]);
  assert.equal(v0.billed_paise, R(AMOUNTS[0])); assert.equal(v0.collected_paise, R(AMOUNTS[0])); assert.equal(v0.cleared_paise, 0);

  // --- hand over the cash: bag is ₹6 short
  const expected = AMOUNTS.reduce((a, b) => a + b, 0);
  assert.equal(expected, 34178);
  const todo = await vijay.get("/api/handovers/to-hand-over");
  assert.equal(todo[0].expected_paise, R(34178));
  const counts = [{ denomination: 500, note_count: 39 }, { denomination: 200, note_count: 37 }, { denomination: 100, note_count: 69 }, { denomination: 50, note_count: 6 }, { denomination: 20, note_count: 2 }, { denomination: 10, note_count: 1 }];
  const noReason = await vijay.post("/api/handovers", { business_date: today, counts, coins_paise: R(22) });
  assert.equal(noReason.status, 400, "a short bag needs a reason from the salesman");
  const ho = await vijay.post("/api/handovers", { business_date: today, counts, coins_paise: R(22), reason: "Gave change to a shop" });
  assert.equal(ho.status, 201, JSON.stringify(ho.body));
  assert.equal(ho.body.expected_paise, R(34178)); assert.equal(ho.body.counted_paise, R(34172)); assert.equal(ho.body.unexplained_paise, -R(6));

  // --- owner: cannot approve a short bag without deciding; then approves and receipts clear
  assert.equal((await vijay.post(`/api/handovers/${ho.body.id}/decide`, { decision: "Approve" })).status, 403, "salesman cannot approve");
  const noDecision = await owner.post(`/api/handovers/${ho.body.id}/decide`, { decision: "Approve" });
  assert.equal(noDecision.status, 400); assert.equal(noDecision.body.error, "shortage_decision_needed");
  const ok = await owner.post(`/api/handovers/${ho.body.id}/decide`, { decision: "Approve", shortage_decision: "Open", review_note: "Recover next week" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const after = await vijay.get(`/api/retailers/${shopIds[5]}/dues`);
  assert.equal(after.balance_paise, 0, "cleared cash reduces the shop's dues");
  assert.equal((await owner.get("/api/shortages"))[0].amount_paise, R(6));
  assert.equal((await owner.post(`/api/handovers/${ho.body.id}/decide`, { decision: "Approve" })).status, 409, "cannot approve twice");

  // --- UPI: the collector cannot verify; accounts/owner can; then it posts
  assert.equal((await vijay.post(`/api/receipts/${upi.body.id}/verify`, { result: "Verified" })).status, 403);
  assert.equal((await owner.post(`/api/receipts/${upi.body.id}/verify`, { result: "Verified" })).status, 200);
  assert.equal((await owner.get(`/api/retailers/${upiShop}/dues`)).balance_paise, 0);

  // --- the owner's day: grouped by shop, totals by mode
  const day = await owner.get(`/api/day?date=${today}`);
  const cashCleared = day.totals.find((t: any) => t.mode === "Cash" && t.status === "Cleared");
  assert.equal(cashCleared.paise, R(34178));
  assert.equal(day.shops.length, 12);

  // --- audit trail exists and is append-only
  const n = (db.prepare("SELECT COUNT(*) n FROM audit_event WHERE tenant_id=?").get(tenantId) as any).n;
  assert.ok(n > 30);
  assert.throws(() => db.prepare("UPDATE audit_event SET action='x'").run(), /append-only/i);
  assert.throws(() => db.prepare("DELETE FROM ar_entry").run(), /append-only/i);
});

test("one business can never see another's data", async () => {
  const { app, db } = await setup();
  provisionTestTenant(db, { name: "A", ownerPhone: "9000000011", ownerName: "A owner", password: "482915" });
  provisionTestTenant(db, { name: "B", ownerPhone: "9000000012", ownerName: "B owner", password: "593026" });
  const a = await login(app, "9000000011", "482915", "A"), b = await login(app, "9000000012", "593026", "B");
  const shop = (await a.post("/api/retailers", { code: "S1", name: "A shop" })).body.id;
  assert.equal((await b.getRaw(`/api/retailers/${shop}/dues`)).status, 404);
  assert.equal((await b.get("/api/retailers")).length, 0);
  assert.equal((await b.patch(`/api/retailers/${shop}`, { name: "hacked" })).status, 404);
  assert.equal((await b.post("/api/visits", { retailer_id: shop })).status, 404);
});

test("sign-in: wrong password locks after 5 tries, bad session is refused, device revoke works", async () => {
  const { app, db } = await setup();
  provisionTestTenant(db, { name: "Pilot Traders", ownerPhone: "9000000021", ownerName: "Owner", password: "482915" });
  for (let i = 0; i < 5; i++) assert.equal((await app.inject({ method: "POST", url: "/api/auth/login", payload: { company: "Pilot Traders", user_id: "9000000021", password: "000111" } })).statusCode, 401);
  const locked = await app.inject({ method: "POST", url: "/api/auth/login", payload: { company: "Pilot Traders", user_id: "9000000021", password: "482915" } });
  assert.equal(locked.statusCode, 423, "correct password is also refused while locked");
  assert.equal((await app.inject({ method: "GET", url: "/api/me" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/api/me", headers: { authorization: "Bearer forged.token" } })).statusCode, 401);
  db.prepare("UPDATE app_user SET locked_until=NULL, failed_pin_count=0").run();
  const o = await login(app, "9000000021", "482915");
  assert.equal((await o.get("/api/me")).user.display_name, "Owner");
  const devs = await o.get("/api/devices");
  await o.post(`/api/devices/${devs[0].id}/revoke`);
  assert.equal((await o.getRaw("/api/me")).status, 401, "a revoked phone stops working at once");
});

test("bills: numbering per financial year, tax and round-off, duplicate-safe, cancel reverses", async () => {
  const { app, db } = await setup();
  provisionTestTenant(db, { name: "Pilot Traders", ownerPhone: "9000000031", ownerName: "Owner", password: "482915" });
  const o = await login(app, "9000000031", "482915");
  const shop = (await o.post("/api/retailers", { code: "S1", name: "Shop", credit_days: 7, credit_limit_paise: R(1000) })).body.id;
  const p = (await o.post("/api/products", { sku_code: "P", name: "Oil", hsn: "1512", mrp_paise: 0, gst_rate_bp: 500 })).body.id;
  const key = { "idempotency-key": "bill-key-1" };
  const body = { retailer_id: shop, bill_date: "2026-11-02", lines: [{ product_id: p, qty_pcs: 3, rate_paise: 33333 }] };
  const blocked = await o.post("/api/invoices", { ...body, lines: [...body.lines] }, { "idempotency-key": "bill-key-blocked" });
  assert.equal(blocked.status, 409, "the bill would take the shop over its credit limit"); assert.equal(blocked.body.error, "credit_limit");
  const b1 = await o.post("/api/invoices", { ...body, credit_override_reason: "Owner allowed it, long-standing shop" }, key);
  assert.equal(b1.status, 201);
  assert.equal(b1.body.taxable_paise, 99999); assert.equal(b1.body.tax_paise, 5000); // 99999*5% = 4999.95 -> 5000
  assert.equal(b1.body.round_off_paise, 1); assert.equal(b1.body.total_paise, 105000, "99,999 + 5,000 tax = 1,049.99, rounded to 1,050");
  assert.match(b1.body.bill_no, /^INV\/2026-27\/000001$/);
  const replay = await o.post("/api/invoices", { ...body, credit_override_reason: "Owner allowed it, long-standing shop" }, key);
  assert.equal(replay.body.id, b1.body.id, "retry with same key returns the same bill");
  assert.equal((await o.get(`/api/retailers/${shop}/dues`)).bills.length, 1);
  assert.ok(b1.body.credit_warning, "over the credit limit is flagged");
  const b2 = await o.post("/api/invoices", { ...body, bill_date: "2027-04-02", credit_override_reason: "Owner allowed it, long-standing shop" });
  assert.match(b2.body.bill_no, /^INV\/2027-28\/000001$/, "numbering restarts each financial year");
  assert.equal((await o.post(`/api/invoices/${b1.body.id}/cancel`, { reason: "wrong shop" })).status, 200);
  assert.equal((await o.get(`/api/retailers/${shop}/dues`)).balance_paise, b2.body.total_paise);
});

test("UPI and cheque do not reach the books until cleared; a bounced cheque is reversed", async () => {
  const { app, db } = await setup();
  provisionTestTenant(db, { name: "Pilot Traders", ownerPhone: "9000000041", ownerName: "Owner", password: "482915" });
  const o = await login(app, "9000000041", "482915");
  const shop = (await o.post("/api/retailers", { code: "S1", name: "Shop" })).body.id;
  const p = (await o.post("/api/products", { sku_code: "P", name: "X", hsn: "1905", mrp_paise: 0, gst_rate_bp: 0 })).body.id;
  const bill = (await o.post("/api/invoices", { retailer_id: shop, lines: [{ product_id: p, qty_pcs: 1, rate_paise: R(5000) }] })).body.id;
  const bad = await o.post("/api/receipts", { client_op_id: "chq-bad-1", retailer_id: shop, amount_paise: R(2000), mode: "Cheque", cheque: { cheque_no: "12", cheque_bank: "SBI", cheque_date: todayIST() } });
  assert.equal(bad.status, 400, "cheque number must be 6 digits");
  const ch = await o.post("/api/receipts", { client_op_id: "chq-ok-111", retailer_id: shop, amount_paise: R(2000), mode: "Cheque", cheque: { cheque_no: "123456", cheque_bank: "SBI", cheque_date: todayIST() }, allocations: [{ invoice_id: bill, amount_paise: R(2000) }] });
  assert.equal(ch.status, 201);
  assert.equal((await o.get(`/api/retailers/${shop}/dues`)).balance_paise, R(5000), "not in the books yet");
  assert.equal((await o.post(`/api/receipts/${ch.body.id}/cheque`, { action: "Clear" })).status, 409, "must deposit first");
  await o.post(`/api/receipts/${ch.body.id}/cheque`, { action: "Deposit" });
  await o.post(`/api/receipts/${ch.body.id}/cheque`, { action: "Clear" });
  assert.equal((await o.get(`/api/retailers/${shop}/dues`)).balance_paise, R(3000));
  const bounce = await o.post(`/api/receipts/${ch.body.id}/cheque`, { action: "Bounce", bounce_reason: "Insufficient funds", bounce_charge_paise: R(150) });
  assert.equal(bounce.status, 200, JSON.stringify(bounce.body));
  assert.equal((await o.get(`/api/retailers/${shop}/dues`)).balance_paise, R(5150), "bounce puts the money back and adds the bank charge");
});

test("earlier collections (HC) count only after the owner accepts them", async () => {
  const { app, db } = await setup();
  provisionTestTenant(db, { name: "Pilot Traders", ownerPhone: "9000000051", ownerName: "Owner", password: "482915" });
  const o = await login(app, "9000000051", "482915");
  const shop = (await o.post("/api/retailers", { code: "S1", name: "Shop" })).body.id;
  const p = (await o.post("/api/products", { sku_code: "P", name: "X", hsn: "1905", mrp_paise: 0, gst_rate_bp: 0 })).body.id;
  const bill = (await o.post("/api/invoices", { retailer_id: shop, lines: [{ product_id: p, qty_pcs: 1, rate_paise: R(1000) }] })).body.id;
  const hc = (await o.post("/api/earlier-collections", { retailer_id: shop, invoice_id: bill, amount_paise: R(400) })).body.id;
  assert.equal((await o.get(`/api/retailers/${shop}/dues`)).balance_paise, R(1000));
  assert.equal((await o.post(`/api/earlier-collections/${hc}/decide`, { decision: "Accepted" })).status, 400, "a reason is required");
  await o.post(`/api/earlier-collections/${hc}/decide`, { decision: "Accepted", reason: "Seen in the old book, page 4" });
  assert.equal((await o.get(`/api/retailers/${shop}/dues`)).balance_paise, R(600));
});

test("rupees and paise: a receipt of ₹1,234.56 and one of 50 paise are kept exactly", async () => {
  const { app, db } = await setup();
  provisionTestTenant(db, { name: "Pilot Traders", ownerPhone: "9000000041", ownerName: "Owner", password: "482915" });
  const o = await login(app, "9000000041", "482915");
  const shop = (await o.post("/api/retailers", { code: "S1", name: "Shop" })).body.id;
  const op = { retailer_id: shop, amount_paise: 123456, mode: "Cash", client_op_id: "paise-op-1" };
  assert.equal((await o.post("/api/receipts", op)).status, 201);
  assert.equal((await o.post("/api/receipts", { ...op, amount_paise: 50, client_op_id: "paise-op-2" })).status, 201, "50 paise is a valid amount");
  assert.equal((await o.post("/api/receipts", { ...op, amount_paise: 0, client_op_id: "paise-op-3" })).status, 400, "zero is refused");
  assert.equal((await o.post("/api/receipts", { ...op, amount_paise: 12.5, client_op_id: "paise-op-4" })).status, 400, "fractions of a paisa are refused");
  const total = (db.prepare("SELECT SUM(amount_paise) s FROM receipt").get() as any).s;
  assert.equal(total, 123506);
});

test("sign-in takes company name, user ID and password; each user has their own role", async () => {
  const { app, db } = await setup();
  provisionTestTenant(db, { name: "Badri  Traders", ownerLoginId: "Badri", ownerPhone: "9000000061", ownerName: "Owner", password: "Owner@2026" });
  provisionTestTenant(db, { name: "Other Co", ownerLoginId: "badri", ownerPhone: "9000000062", ownerName: "Other", password: "Other@2026" });
  assert.throws(() => provisionTestTenant(db, { name: " badri traders ", ownerPhone: "9000000063", ownerName: "x", password: "Whatever1" }), /already exists/);
  const post = (payload: any) => app.inject({ method: "POST", url: "/api/auth/login", payload });
  // Company name ignores case and extra spaces; user ID ignores case; the same user ID can exist in two companies.
  const r = await post({ company: "BADRI traders", user_id: "BADRI", password: "Owner@2026" });
  assert.equal(r.statusCode, 200); assert.equal(r.json().business.name, "Badri Traders"); assert.equal(r.json().user.login_id, "badri");
  assert.equal((await post({ company: "Other Co", user_id: "badri", password: "Other@2026" })).json().business.name, "Other Co");
  // A wrong company, user ID or password all give the same answer.
  for (const p of [{ company: "Nobody", user_id: "badri", password: "Owner@2026" }, { company: "Badri Traders", user_id: "nobody", password: "Owner@2026" }, { company: "Badri Traders", user_id: "badri", password: "wrong-one" }])
    assert.equal((await post(p)).statusCode, 401);
  const owner = await login(app, "badri", "Owner@2026", "Badri Traders");
  const sm = await owner.post("/api/users", { user_id: "Vijay.S", phone: "9000000064", display_name: "Vijay", roles: ["Salesman"] });
  assert.equal(sm.status, 201); assert.equal(sm.body.user_id, "vijay.s");
  assert.equal((await owner.post("/api/users", { user_id: "vijay.s", phone: "9000000065", display_name: "Dup", roles: ["Salesman"] })).status, 409, "user ID is unique in a company");
  assert.equal((await owner.post("/api/users", { user_id: "a b", phone: "9000000066", display_name: "Bad", roles: ["Salesman"] })).status, 400);
  const vijay = await login(app, "vijay.s", sm.body.temporary_password, "Badri Traders", true);
  assert.equal((await vijay.getRaw("/api/retailers")).status, 403, "a temporary password must be changed before anything else");
  assert.equal((await vijay.post("/api/users", { phone: "9111111111", display_name: "x", roles: ["Owner"] })).status, 403, "the salesman's role does not allow adding users");
  assert.equal((await vijay.getRaw("/api/users")).status, 403);
  // Change password: old one must match, weak ones are refused, the new one works and the old one stops.
  assert.equal((await vijay.post("/api/auth/change-password", { old_password: "nope", new_password: "Fresh#2026" })).status, 401);
  assert.equal((await vijay.post("/api/auth/change-password", { old_password: sm.body.temporary_password, new_password: "123456" })).status, 400);
  assert.equal((await vijay.post("/api/auth/change-password", { old_password: sm.body.temporary_password, new_password: "vijay.s" })).status, 400);
  assert.equal((await vijay.post("/api/auth/change-password", { old_password: sm.body.temporary_password, new_password: "Fresh#2026" })).status, 200);
  assert.equal((await post({ company: "Badri Traders", user_id: "vijay.s", password: sm.body.temporary_password })).statusCode, 401);
  assert.equal((await post({ company: "Badri Traders", user_id: "vijay.s", password: "Fresh#2026" })).statusCode, 200);
  const rs = await owner.post(`/api/users/${sm.body.id}/reset-password`);
  assert.equal(rs.status, 200); assert.match(rs.body.temporary_password, /^\d{6}$/, "salesman reset also gets a 6-digit password (Simple mode)");
});
