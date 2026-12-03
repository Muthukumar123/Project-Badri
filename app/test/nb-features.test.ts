import test from "node:test";
import assert from "node:assert/strict";
import { setup, login, provisionTestTenant } from "./helpers.js";
import { loadBadri, BADRI } from "../src/badri.js";
import { uid } from "../src/db.js";

const SPEC = "owner:Xk39mtq7;office:Pq48wzn6;vijay:Ab52nrw8;santhosh:Cd64pqz3;auditor:Gh81mnp5";

test("NB-04: barcode scan lookup + barcode set", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC);
  const owner = await login(app, "owner", "Xk39mtq7", BADRI);
  const stock = await owner.get("/api/stock");
  const prod = stock[0];

  // set barcode
  const r1 = await owner.put(`/api/products/${prod.id}/barcode`, { barcode: "8901234567890" });
  assert.equal(r1.status, 200);

  // scan by barcode
  const found = await owner.get(`/api/products/scan?code=8901234567890`);
  assert.equal(found.id, prod.id);
  assert.ok(found.on_hand_pcs != null);

  // scan by sku_code
  const found2 = await owner.get(`/api/products/scan?code=${encodeURIComponent(prod.sku_code)}`);
  assert.equal(found2.id, prod.id);

  // duplicate barcode rejected
  const prod2 = stock[1];
  const dup = await owner.put(`/api/products/${prod2.id}/barcode`, { barcode: "8901234567890" });
  assert.equal(dup.status, 409);
});

test("NB-06: supplier payments list and supplier ledger", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC);
  const office = await login(app, "office", "Pq48wzn6", BADRI);
  const owner = await login(app, "owner", "Xk39mtq7", BADRI);

  const sups = await office.get("/api/suppliers");
  const sup = sups[0];
  const prod = (await office.get("/api/stock"))[0];

  // receive goods with a unique invoice number
  const invNo = `NB06-${uid().slice(0, 6)}`;
  const grn = await office.post("/api/goods-receipts", { supplier_id: sup.id, invoice_no: invNo, invoice_date: "2026-11-28", lines: [{ product_id: prod.id, billed_pcs: 100, damaged_pcs: 0, rate_paise: 1000 }] });
  assert.equal(grn.status, 201, `GRN creation failed: ${JSON.stringify(grn.body)}`);

  // find the invoice we just created
  const bills = await office.get("/api/purchase-invoices");
  const bill = bills.find((b: any) => b.invoice_no === invNo);
  assert.ok(bill, "Should find the invoice we just created");
  assert.ok(bill.owed_paise > 0);

  // pay
  const pay = await office.post("/api/supplier-payments", { invoice_id: bill.id, amount_paise: 5000, mode: "Bank" });
  assert.equal(pay.status, 201, `Payment failed: ${JSON.stringify(pay.body)}`);

  // payments list
  const pays = await office.get("/api/supplier-payments");
  assert.ok(pays.length >= 1);
  assert.equal(pays[0].amount_paise, 5000);

  // supplier ledger
  const ledger = await office.get(`/api/suppliers/${sup.id}/ledger`);
  assert.ok(ledger.supplier);
  assert.equal(ledger.supplier.id, sup.id);
  assert.ok(ledger.entries.length >= 2); // invoice + payment
  assert.ok(ledger.balance_paise != null);
});

test("NB-03: 3-way matching PO ↔ invoice ↔ GRN", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC);
  const office = await login(app, "office", "Pq48wzn6", BADRI);

  const sups = await office.get("/api/suppliers");
  const sup = sups[0];
  const prod = (await office.get("/api/stock"))[0];

  // receive goods with unique invoice
  const invNo = `MATCH-${uid().slice(0, 6)}`;
  const grn = await office.post("/api/goods-receipts", { supplier_id: sup.id, invoice_no: invNo, invoice_date: "2026-11-28", lines: [{ product_id: prod.id, billed_pcs: 100, damaged_pcs: 2, rate_paise: 1000 }] });
  assert.equal(grn.status, 201);

  // find the invoice
  const bills = await office.get("/api/purchase-invoices");
  const bill = bills.find((b: any) => b.invoice_no === invNo);
  assert.ok(bill);

  // 3-way match
  const match = await office.get(`/api/purchase-invoices/${bill.id}/match`);
  assert.ok(match.invoice);
  assert.ok(match.rows.length >= 1);
  assert.equal(match.rows[0].billed_pcs, 100);
  assert.ok(match.rows[0].received_pcs != null);
});

test("NB-07: purchase returns create + list + status", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC);
  const office = await login(app, "office", "Pq48wzn6", BADRI);

  const sups = await office.get("/api/suppliers");
  const sup = sups[0];
  const prod = (await office.get("/api/stock"))[0];

  // need stock first — receive goods with unique invoice
  const invNo = `RET-${uid().slice(0, 6)}`;
  const grn = await office.post("/api/goods-receipts", { supplier_id: sup.id, invoice_no: invNo, invoice_date: "2026-11-28", lines: [{ product_id: prod.id, billed_pcs: 100, damaged_pcs: 0, rate_paise: 1000 }] });
  assert.equal(grn.status, 201, `GRN failed: ${JSON.stringify(grn.body)}`);

  const before = (await office.get("/api/stock")).find((s: any) => s.id === prod.id);

  // create a purchase return
  const ret = await office.post("/api/purchase-returns", { supplier_id: sup.id, reason: "Expired goods", lines: [{ product_id: prod.id, qty_pcs: 10, rate_paise: 1000 }] });
  assert.equal(ret.status, 201, `Purchase return failed: ${JSON.stringify(ret.body)}`);
  assert.ok(ret.body.return_no);
  assert.ok(ret.body.total_paise > 0);

  // list
  const rets = await office.get("/api/purchase-returns");
  assert.ok(rets.length >= 1);
  assert.equal(rets[0].status, "Draft");

  // send
  const send = await office.post(`/api/purchase-returns/${ret.body.id}/status`, { status: "Sent" });
  assert.equal(send.status, 200);
  assert.equal(send.body.status, "Sent");

  // acknowledge
  const ack = await office.post(`/api/purchase-returns/${ret.body.id}/status`, { status: "Acknowledged" });
  assert.equal(ack.status, 200);
  assert.equal(ack.body.status, "Acknowledged");

  // cannot go backwards
  const bad = await office.post(`/api/purchase-returns/${ret.body.id}/status`, { status: "Draft" });
  assert.ok(bad.status >= 400);

  // check stock was reduced
  const after = (await office.get("/api/stock")).find((s: any) => s.id === prod.id);
  assert.ok(after.on_hand_pcs === before.on_hand_pcs - 10, `Stock should drop by 10: before=${before.on_hand_pcs} after=${after.on_hand_pcs}`);

  // check AP entry (debit note)
  const ledger = await office.get(`/api/suppliers/${sup.id}/ledger`);
  assert.ok(ledger.entries.some((e: any) => e.entry_type === "DebitNote"));
});

test("NB-05: receipt print returns HTML", async () => {
  const { db, app } = await setup();
  await loadBadri(app, db, SPEC);
  const office = await login(app, "office", "Pq48wzn6", BADRI);
  const field = await login(app, "vijay", "Ab52nrw8", BADRI);

  const sup = (await office.get("/api/suppliers"))[0];
  const prod = (await office.get("/api/stock"))[0];

  // receive goods first
  const invNo = `RCPT-${uid().slice(0, 6)}`;
  await office.post("/api/goods-receipts", { supplier_id: sup.id, invoice_no: invNo, invoice_date: "2026-11-28", lines: [{ product_id: prod.id, billed_pcs: 50, damaged_pcs: 0, rate_paise: 1000 }] });

  // bill a shop
  const shop = (await field.get("/api/retailers"))[0];
  const order = await field.post("/api/orders", { retailer_id: shop.id, lines: [{ product_id: prod.id, qty_pcs: 5, rate_paise: 1000 }] });
  assert.equal(order.status, 201, `Order failed: ${JSON.stringify(order.body)}`);
  const bill = await office.post("/api/invoices", { retailer_id: shop.id, order_id: order.body.id, lines: [{ product_id: prod.id, qty_pcs: 5, rate_paise: 1000 }] });
  assert.equal(bill.status, 201, `Invoice failed: ${JSON.stringify(bill.body)}`);

  // collect money
  const rec = await field.post("/api/receipts", { client_op_id: `op-${uid().slice(0, 8)}`, retailer_id: shop.id, amount_paise: 500, mode: "Cash", allocations: [{ invoice_id: bill.body.id, amount_paise: 500 }] });
  assert.equal(rec.status, 201, `Receipt failed: ${JSON.stringify(rec.body)}`);

  // print receipt — raw because it returns HTML, not JSON
  const print = await office.getRaw(`/api/receipts/${rec.body.id}/print`);
  assert.equal(print.status, 200, `Print failed: ${JSON.stringify(print.body)}`);
});
