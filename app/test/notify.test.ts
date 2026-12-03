import { test } from "node:test";
import assert from "node:assert/strict";
import { login, provisionTenant, setup, provisionTestTenant } from "./helpers.js";
import { compose, deliver, inr, setProviders, templatesForMeta, TEMPLATE_CODES, type Providers } from "../src/notify.js";
import { todayIST } from "../src/db.js";

const R = (n: number) => n * 100;

function fake() {
  const sent: { ch: string; to: string; [k: string]: any }[] = [];
  const p: Providers = {
    email: async (m) => { sent.push({ ch: "email", ...m }); return "mail-1"; },
    whatsapp: async (m) => { sent.push({ ch: "wa", ...m }); return "wa-1"; },
  };
  return { sent, p };
}
async function world() {
  const { app, db } = await setup();
  provisionTestTenant(db, { name: "Pilot Traders", ownerPhone: "9000000001", ownerName: "Owner", password: "482915" });
  const owner = await login(app, "9000000001", "482915");
  const sm = await owner.post("/api/users", { phone: "9000000002", display_name: "Vijay", roles: ["Salesman"] });
  const users = await owner.get("/api/users");
  const vijayId = users.find((u: any) => u.display_name === "Vijay").id;
  const beat = (await owner.post("/api/beats", { code: "BOM", name: "Bommidi" })).body.id;
  await owner.post(`/api/beats/${beat}/staff`, { user_id: vijayId, duty: "Salesman", valid_from: "2026-01-01" });
  const prod = (await owner.post("/api/products", { sku_code: "P1", name: "Biscuit", hsn: "1905", mrp_paise: 1000, gst_rate_bp: 0 })).body.id;
  const shop = (await owner.post("/api/retailers", { code: "S1", name: "Murugan Stores", phone: "9876543210", beat_id: beat })).body.id;
  const vijay = await login(app, "9000000002", sm.body.temporary_password);
  return { app, db, owner, vijay, vijayId, shop, prod };
}
const rows = (db: any, where = "1=1") => db.prepare(`SELECT channel, to_address, template_code, status, attempts, language, to_retailer_id, to_user_id FROM message_out WHERE ${where} ORDER BY created_at, channel`).all();

test("rupees print with Indian grouping and exact paise", () => {
  assert.equal(inr(0), "₹0.00"); assert.equal(inr(5), "₹0.05"); assert.equal(inr(99900), "₹999.00");
  assert.equal(inr(R(1234)), "₹1,234.00"); assert.equal(inr(R(123456) + 50), "₹1,23,456.50"); assert.equal(inr(R(12345678)), "₹1,23,45,678.00");
});

test("every message has Tamil and English, and no WhatsApp text starts or ends with a variable", () => {
  for (const t of templatesForMeta()) {
    assert.doesNotMatch(t.body, /^\{\{/, `${t.name} starts with a variable`);
    assert.doesNotMatch(t.body.trim(), /\}\}$/, `${t.name} ends with a variable`);
    const n = [...t.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
    assert.deepEqual(n, n.map((_, i) => i + 1), `${t.name} parameters are not 1,2,3…`);
    assert.equal(n.length, t.example.length);
  }
  assert.equal(templatesForMeta().length, TEMPLATE_CODES.length * 3);
  const c = compose("payment_confirmed", "both", { shop: "A", amount: "₹1.00", receipt_no: "R1", balance: "₹0.00", business: "B" });
  assert.match(c.body, /உங்கள் கணக்கில்/); assert.match(c.body, /is credited to your account/);
  assert.equal(c.params.length, c.names.length); assert.equal(c.names.length, 10);   // each value appears once per language
});

test("cash to a shop is confirmed by email and WhatsApp once, only after the shop agreed", async () => {
  const { sent, p } = fake(); setProviders(p);
  const { db, vijay, shop, owner } = await world();
  const op = (n: string) => ({ retailer_id: shop, amount_paise: R(1500), mode: "Cash", client_op_id: n });

  // the shop has not agreed to anything yet: nothing goes out
  assert.equal((await vijay.post("/api/receipts", op("op-cash-0001"))).status, 201);
  await deliver(db);
  assert.equal(rows(db, "to_retailer_id IS NOT NULL").length, 0); assert.equal(sent.length, 0);

  // the salesman records the shop's email and yes to WhatsApp
  assert.equal((await vijay.put(`/api/contacts/retailer/${shop}`, { email: "not-an-email" })).status, 400);
  const saved = await vijay.put(`/api/contacts/retailer/${shop}`, { email: "murugan@example.com", whatsapp_on: true, language: "both" });
  assert.equal(saved.status, 200); assert.equal(saved.body.whatsapp_on, true);
  const r2 = await vijay.post("/api/receipts", op("op-cash-0002"));
  await vijay.post("/api/receipts", op("op-cash-0002"));          // double tap: same collection, no second message
  await deliver(db);
  const m = rows(db, "to_retailer_id IS NOT NULL");
  assert.deepEqual(m.map((x: any) => [x.channel, x.status, x.template_code]), [["Email", "Sent", "payment_received"], ["WhatsApp", "Sent", "payment_received"]]);
  assert.equal(m.find((x: any) => x.channel === "WhatsApp").to_address, "919876543210");
  const mail = sent.find((s) => s.ch === "email")!, wa = sent.find((s) => s.ch === "wa")!;
  assert.equal(mail.to, "murugan@example.com"); assert.match(mail.text, /₹1,500\.00/); assert.match(mail.text, /Vijay/); assert.match(mail.text, new RegExp(r2.body.receipt_no.replace(/\//g, "\\/")));
  assert.equal(wa.template, "naanayam_payment_received_both"); assert.equal(wa.language, "en"); assert.ok(wa.params.includes("₹1,500.00"));
  assert.equal(sent.length, 2);

  // owner sees the log; a salesman does not
  const log = await owner.get("/api/messages"); assert.equal(log.length >= 2, true); assert.equal(log[0].to_name, "Murugan Stores");
  assert.equal((await vijay.getRaw("/api/messages")).status, 403);
  setProviders({});
});

test("with no provider keys nothing leaves the server and the log says why", async () => {
  setProviders({});
  const { db, vijay, shop, owner } = await world();
  await vijay.put(`/api/contacts/retailer/${shop}`, { email: "murugan@example.com", whatsapp_on: true });
  await vijay.post("/api/receipts", { retailer_id: shop, amount_paise: R(100), mode: "Cash", client_op_id: "op-cash-0003" });
  await deliver(db);
  const m = rows(db, "to_retailer_id IS NOT NULL");
  assert.equal(m.length, 2); assert.ok(m.every((x: any) => x.status === "Skipped"));
  const log = await owner.get("/api/messages"); assert.match(log[0].last_error, /not switched on/);
  assert.deepEqual(await owner.get("/api/messages/status"), { email: false, whatsapp: false });
  assert.equal((await owner.post("/api/messages/test", { channel: "Email" })).status, 400);
});

test("a failed send is retried a few times and then marked Failed", async () => {
  let calls = 0; setProviders({ email: async () => { calls++; throw new Error("503 provider down"); } });
  const { db, vijay, shop } = await world();
  await vijay.put(`/api/contacts/retailer/${shop}`, { email: "murugan@example.com" });
  await vijay.post("/api/receipts", { retailer_id: shop, amount_paise: R(100), mode: "Cash", client_op_id: "op-cash-0003" });
  for (let i = 0; i < 5; i++) { await deliver(db); db.prepare("UPDATE message_out SET next_attempt_at = '2000-01-01T00:00:00.000Z' WHERE status='Queued'").run(); }
  const m = rows(db, "to_retailer_id IS NOT NULL")[0];
  assert.equal(m.status, "Failed"); assert.equal(m.attempts, 4); assert.equal(calls, 4);
  setProviders({});
});

test("owner hears about UPI to verify; shop hears once the owner confirms, with the new balance", async () => {
  const { sent, p } = fake(); setProviders(p);
  const { app, db, owner, vijay, shop, prod } = await world();
  await owner.post("/api/invoices", { retailer_id: shop, lines: [{ product_id: prod, qty_pcs: 1, rate_paise: R(5000) }] });
  await owner.put("/api/upi/account", { upi_id: "badri@okhdfcbank" });
  await owner.put("/api/contacts/me", { email: "owner@example.com", whatsapp_on: false, language: "en" });
  await vijay.put(`/api/contacts/retailer/${shop}`, { whatsapp_on: true, email_on: false });
  const pr = await vijay.post(`/api/retailers/${shop}/payment-requests`, { amount_paise: R(1000) });
  const token = pr.body.url.split("/pay/")[1];
  const claim = await app.inject({ method: "POST", url: `/api/public/pay/${token}/claim`, payload: { utr: "123456789012" } }); assert.equal(claim.statusCode, 200, claim.body);
  await deliver(db);
  const toOwner = sent.filter((s) => s.to === "owner@example.com"); assert.equal(toOwner.length, 1);
  assert.match(toOwner[0]!.text, /UTR 123456789012/); assert.match(toOwner[0]!.text, /₹1,000\.00/); assert.doesNotMatch(toOwner[0]!.text, /உங்கள்|ஒப்/, "English only when the owner chose English");
  assert.equal(sent.filter((s) => s.ch === "wa" && s.to === "919876543210").length, 0, "shop is told only after the money is confirmed");

  const receipt = (await owner.get("/api/receipts?status=Captured"))[0];
  await owner.post(`/api/receipts/${receipt.id}/verify`, { result: "Verified" });
  await deliver(db);
  const wa = sent.find((s) => s.ch === "wa" && s.to === "919876543210")!;
  assert.equal(wa.template, "naanayam_payment_confirmed_both"); assert.ok(wa.params.includes("₹4,000.00"), "balance after the payment is ₹4,000");
  setProviders({});
});
test("staff hear their handover result; owner hears a credit request; shop hears when it is approved", async () => {
  const { sent, p } = fake(); setProviders(p);
  const { db, owner, vijay, vijayId, shop } = await world();
  await owner.put("/api/contacts/me", { email: "owner@example.com", whatsapp_on: false });
  assert.equal((await owner.put(`/api/contacts/user/${vijayId}`, { email: "vijay@example.com", whatsapp_on: false })).status, 200);
  assert.equal((await vijay.put(`/api/contacts/user/${vijayId}`, { email: "x@example.com" })).status, 403, "staff cannot edit other people's contacts");
  await owner.put(`/api/contacts/retailer/${shop}`, { email: "murugan@example.com", whatsapp_on: false });

  await vijay.post("/api/receipts", { retailer_id: shop, amount_paise: R(500), mode: "Cash", client_op_id: "op-cash-0004" });
  const counts = [{ denomination: 500, note_count: 1 }];
  const ho = await vijay.post("/api/handovers", { business_date: todayIST(), counts, coins_paise: 0 });
  assert.equal(ho.status, 201, JSON.stringify(ho.body));
  await owner.post(`/api/handovers/${ho.body.id}/decide`, { decision: "Approve" });
  const cn = await vijay.post("/api/credit-notes", { retailer_id: shop, amount_paise: R(200), reason: "Return" });
  await owner.post(`/api/credit-notes/${cn.body.id}/decide`, { decision: "Approve" });
  await deliver(db);
  const codes = (to: string) => sent.filter((s) => s.to === to).map((s) => (s.subject as string).split(" / ")[1]);
  assert.deepEqual(codes("owner@example.com"), ["Cash handover waiting", "Approval needed"]);
  assert.deepEqual(codes("vijay@example.com"), ["Handover approved"]);
  assert.deepEqual(codes("murugan@example.com"), ["Payment received", "Credit note"]);
  setProviders({});
});

test("shop import can carry an email and the shop's yes to WhatsApp", async () => {
  const { owner, db } = await world();
  const csv = "name,phone,email,whatsapp_ok\nRaja Stores,9811111111,raja@example.com,yes\nSelvi Shop,9822222222,,no\nBad Mail,9833333333,nope,no";
  const bad = await owner.post("/api/import/retailers", { csv, dry_run: false });
  assert.equal(bad.body.errors, 1); assert.equal(bad.body.saved, false);
  const ok = await owner.post("/api/import/retailers", { csv: csv.split("\n").slice(0, 3).join("\n"), dry_run: false });
  assert.equal(ok.body.saved, true);
  const p = db.prepare("SELECT r.name, c.email, c.email_on, c.whatsapp_on FROM contact_pref c JOIN retailer r ON r.id=c.retailer_id").all();
  assert.deepEqual(p, [{ name: "Raja Stores", email: "raja@example.com", email_on: 1, whatsapp_on: 1 }]);
});
