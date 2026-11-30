import { test } from "node:test";
import assert from "node:assert/strict";
import { login, provisionTenant, setup, provisionTestTenant } from "./helpers.js";
import { paiseFromText } from "../src/routes/import.js";
import { rupeesText, upiUri } from "../src/upi.js";

const R = (n: number) => n * 100;

async function world() {
  const { app, db } = await setup();
  provisionTestTenant(db, { name: "Pilot Traders", ownerPhone: "9000000001", ownerName: "Owner", password: "482915" });
  const owner = await login(app, "9000000001", "482915");
  const sm = await owner.post("/api/users", { phone: "9000000002", display_name: "Vijay", roles: ["Salesman"] });
  const users = await owner.get("/api/users");
  const beat = (await owner.post("/api/beats", { code: "BOM", name: "Bommidi" })).body.id;
  await owner.post(`/api/beats/${beat}/staff`, { user_id: users.find((u: any) => u.display_name === "Vijay").id, duty: "Salesman", valid_from: "2026-01-01" });
  const prod = (await owner.post("/api/products", { sku_code: "P1", name: "Biscuit", hsn: "1905", mrp_paise: 1000, gst_rate_bp: 0 })).body.id;
  const shop = (await owner.post("/api/retailers", { code: "S1", name: "Murugan Stores", beat_id: beat })).body.id;
  const bill = (await owner.post("/api/invoices", { retailer_id: shop, lines: [{ product_id: prod, qty_pcs: 1, rate_paise: R(5000) }] })).body.id;
  const vijay = await login(app, "9000000002", sm.body.temporary_password);
  return { app, db, owner, vijay, shop, bill, beat };
}
const balance = async (owner: any, shop: string) => (await owner.get(`/api/retailers/${shop}/dues`)).balance_paise;

test("UPI link is built from whole paise and carries the fixed amount", () => {
  assert.equal(rupeesText(123456), "1234.56");
  assert.equal(rupeesText(5), "0.05");
  const u = upiUri({ vpa: "badri@okhdfcbank", payee: "Badri Traders", amountPaise: 500000, ref: "TF-abc 123", note: "Murugan Stores" });
  assert.match(u, /^upi:\/\/pay\?pa=badri%40okhdfcbank&pn=Badri%20Traders&am=5000\.00&cu=INR&/);
  assert.match(u, /tr=TFabc123$/);
});

test("shop pays from a link, owner verifies, balance falls once", async () => {
  const { app, owner, vijay, shop, bill } = await world();
  // no UPI ID yet
  assert.equal((await vijay.post(`/api/retailers/${shop}/payment-requests`, { amount_paise: R(1000) })).status, 400);
  assert.equal((await vijay.put("/api/upi/account", { upi_id: "x@y" })).status, 403, "only the owner sets the UPI ID");
  assert.equal((await owner.put("/api/upi/account", { upi_id: "not a vpa" })).status, 400);
  assert.equal((await owner.put("/api/upi/account", { upi_id: "badri@okhdfcbank" })).status, 200);

  const qr = await vijay.get(`/api/upi/qr?retailer_id=${shop}&amount_paise=${R(1000)}`);
  assert.match(qr.upi_uri, /am=1000\.00/); assert.match(qr.svg, /<svg/);

  const pr = await vijay.post(`/api/retailers/${shop}/payment-requests`, { amount_paise: R(1000), invoice_id: bill });
  assert.equal(pr.status, 201);
  const token = pr.body.url.split("/pay/")[1];

  // the shop opens the link: no sign-in
  const page = await app.inject({ method: "GET", url: `/api/public/pay/${token}` });
  assert.equal(page.statusCode, 200);
  assert.equal(page.json().amount_paise, R(1000)); assert.equal(page.json().status, "Open"); assert.match(page.json().upi_uri, /^upi:\/\/pay/);
  assert.equal((await app.inject({ method: "GET", url: "/api/public/pay/not-a-real-token" })).statusCode, 404);

  // a bad UTR is refused, a good one is recorded, a second claim is refused
  assert.equal((await app.inject({ method: "POST", url: `/api/public/pay/${token}/claim`, payload: { utr: "12" } })).statusCode, 400);
  const claim = await app.inject({ method: "POST", url: `/api/public/pay/${token}/claim`, payload: { utr: "412345678901" } });
  assert.equal(claim.statusCode, 200); assert.match(claim.json().receipt_no, /^RCT\//);
  assert.equal((await app.inject({ method: "POST", url: `/api/public/pay/${token}/claim`, payload: { utr: "412345678902" } })).statusCode, 409);

  // not in the books until verified; the person who sent the link cannot verify it
  assert.equal(await balance(owner, shop), R(5000));
  const list = await owner.get("/api/receipts?status=Captured&mode=Upi");
  assert.equal(list.length, 1); assert.equal(list[0].amount_paise, R(1000));
  assert.equal((await vijay.post(`/api/receipts/${list[0].id}/verify`, { result: "Verified" })).status, 403);
  assert.equal((await owner.post(`/api/receipts/${list[0].id}/verify`, { result: "Verified" })).status, 200);
  assert.equal(await balance(owner, shop), R(4000));

  // same UTR on another link is refused
  const pr2 = await vijay.post(`/api/retailers/${shop}/payment-requests`, { amount_paise: R(500) });
  const t2 = pr2.body.url.split("/pay/")[1];
  assert.equal((await app.inject({ method: "POST", url: `/api/public/pay/${t2}/claim`, payload: { utr: "412345678901" } })).statusCode, 409);
});

test("an expired link cannot be claimed", async () => {
  const { app, db, owner, vijay, shop } = await world();
  await owner.put("/api/upi/account", { upi_id: "badri@okhdfcbank" });
  const token = (await vijay.post(`/api/retailers/${shop}/payment-requests`, { amount_paise: R(100) })).body.url.split("/pay/")[1];
  db.prepare("UPDATE payment_request SET expires_at='2020-01-01T00:00:00.000Z'").run();
  assert.equal((await app.inject({ method: "GET", url: `/api/public/pay/${token}` })).json().status, "Expired");
  assert.equal((await app.inject({ method: "POST", url: `/api/public/pay/${token}/claim`, payload: { utr: "412345678999" } })).statusCode, 409);
});

test("credit note: the field asks, the owner approves, the balance falls once", async () => {
  const { owner, vijay, shop, bill } = await world();
  const ask = await vijay.post("/api/credit-notes", { retailer_id: shop, invoice_id: bill, amount_paise: R(250), reason: "Damage" });
  assert.equal(ask.status, 201);
  assert.equal(await balance(owner, shop), R(5000), "a request alone changes nothing");
  assert.equal((await vijay.post(`/api/credit-notes/${ask.body.id}/decide`, { decision: "Approve" })).status, 403, "the salesman cannot approve");
  assert.equal((await owner.post(`/api/credit-notes/${ask.body.id}/decide`, { decision: "Approve" })).status, 200);
  assert.equal(await balance(owner, shop), R(4750));
  assert.equal((await owner.post(`/api/credit-notes/${ask.body.id}/decide`, { decision: "Approve" })).status, 409, "no second posting");
  const rej = await vijay.post("/api/credit-notes", { retailer_id: shop, amount_paise: R(10), reason: "Other" });
  assert.equal((await owner.post(`/api/credit-notes/${rej.body.id}/decide`, { decision: "Reject" })).status, 400, "a reason is needed to reject");
  assert.equal((await owner.post(`/api/credit-notes/${rej.body.id}/decide`, { decision: "Reject", note: "Not our goods" })).status, 200);
  assert.equal(await balance(owner, shop), R(4750));
});

test("expenses at handover reduce the cash expected in the bag", async () => {
  const { owner, vijay, shop } = await world();
  const today = new Date().toISOString().slice(0, 10);
  void today;
  const r = await vijay.post("/api/receipts", { client_op_id: "op-cash-0001", retailer_id: shop, amount_paise: R(1000), mode: "Cash" });
  assert.equal(r.status, 201);
  const day = (await vijay.get("/api/handovers/to-hand-over"))[0];
  // bag holds 950 and Vijay spent 50 on fuel: nothing unexplained
  const h = await vijay.post("/api/handovers", { business_date: day.business_date, counts: [{ denomination: 500, note_count: 1 }, { denomination: 100, note_count: 4 }, { denomination: 50, note_count: 1 }], adjustments: [{ kind: "Expense", amount_paise: R(50), note: "Fuel" }] });
  assert.equal(h.status, 201);
  assert.equal(h.body.unexplained_paise, 0);
  void owner;
});

test("opening balances: preview first, then save; bad rows block the save", async () => {
  const { owner, vijay, shop } = await world();
  const csv = ["name,name_ta,phone,village,beat,opening_balance", "Lakshmi Maligai,லட்சுமி மளிகை,9876543210,Bommidi,BOM,\"12,500.50\"", "Annamalai Stores,,9876543211,Bommidi,Bommidi,3000", "Murugan Stores,,,,,100"].join("\n");
  assert.equal((await vijay.post("/api/import/retailers", { csv })).status, 403);
  const prev = await owner.post("/api/import/retailers", { csv });
  assert.equal(prev.body.dry_run, true); assert.equal(prev.body.to_add, 2); assert.equal(prev.body.skipped, 1);
  assert.equal(prev.body.opening_total_paise, 1250050 + R(3000));
  assert.equal((await owner.get("/api/retailers?limit=100")).length, 1, "a preview saves nothing");
  const bad = await owner.post("/api/import/retailers", { csv: "name,beat,opening_balance\nA,Nowhere,10", dry_run: false });
  assert.equal(bad.body.saved, false); assert.equal(bad.body.errors, 1);
  const saved = await owner.post("/api/import/retailers", { csv, dry_run: false });
  assert.equal(saved.body.saved, true);
  const shops = await owner.get("/api/retailers?limit=100");
  assert.equal(shops.length, 3);
  const lak = shops.find((s: any) => s.name === "Lakshmi Maligai");
  assert.equal(await balance(owner, lak.id), 1250050);
  const again = await owner.post("/api/import/retailers", { csv, dry_run: false });
  assert.equal(again.body.to_add, 0, "a second upload adds nothing");
  void shop;
});

test("money text is parsed exactly", () => {
  assert.equal(paiseFromText("12,500.50"), 1250050);
  assert.equal(paiseFromText("₹ 3000"), 300000);
  assert.equal(paiseFromText("0.1"), 10);
  assert.equal(paiseFromText("1.234"), null);
  assert.equal(paiseFromText("-5"), null);
  assert.equal(paiseFromText("abc"), null);
});

test("a database made before pay links existed is upgraded on start-up", async () => {
  const { openDb, migrate } = await import("../src/db.js");
  const { mkdtempSync } = await import("node:fs"); const { join } = await import("node:path"); const { tmpdir } = await import("node:os");
  const file = join(mkdtempSync(join(tmpdir(), "tf-")), "old.db");
  const db = openDb(file);
  db.exec("DROP TABLE payment_request");
  assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name='payment_request'").get(), undefined);
  db.close();
  const again = openDb(file);
  assert.ok(again.prepare("SELECT 1 FROM sqlite_master WHERE name='payment_request'").get());
  assert.ok(again.prepare("SELECT 1 FROM sqlite_master WHERE name='ix_payment_request_fk_retailer_id'").get());
  migrate(again); // running it twice is harmless
  again.close();
});
