import { test } from "node:test";
import assert from "node:assert/strict";
import { login, allowBillingWithoutStock } from "./helpers.js";
import { world, stockOf } from "./stock.test.js";

const R = (n: number) => n * 100;

test("distributor flow: partial stock, oldest order first, pending fills on the next delivery, packing makes the bill", async () => {
  const w = await world();
  const { app, owner, store, sales, beat, choc, milo, bisc, nestle } = w;
  const pk = await owner.post("/api/users", { phone: "9000000005", display_name: "Ravi", roles: ["Packer"] });
  const packer = await login(app, "9000000005", pk.body.temporary_password);
  const shop = async (code: string, name: string) => (await owner.post("/api/retailers", { code, name, beat_id: beat })).body.id as string;
  const A = await shop("A", "Shop A"), B = await shop("B", "Shop B"), C = await shop("C", "Shop C");

  // Nestle delivers: 100 chocolates, 30 health drink, 40 biscuits
  await store.post("/api/goods-receipts", { supplier_id: nestle, invoice_no: "NE/1", invoice_date: "2026-11-27", lines: [
    { product_id: choc, billed_pcs: 100, rate_paise: R(10) }, { product_id: milo, billed_pcs: 30, rate_paise: R(20) }, { product_id: bisc, billed_pcs: 40, rate_paise: R(5) }] });

  // A wants 120 chocolates. B wants a little of everything, ordered later. A packer cannot take orders; a salesman cannot pack.
  assert.equal((await packer.post("/api/orders", { retailer_id: A, lines: [{ product_id: choc, qty_pcs: 5, rate_paise: R(12) }] })).status, 403);
  const oa = await sales.post("/api/orders", { retailer_id: A, lines: [{ product_id: choc, qty_pcs: 120, rate_paise: R(12) }] });
  assert.equal(oa.status, 201, JSON.stringify(oa.body));
  assert.deepEqual([oa.body.lines[0].reserved_pcs, oa.body.lines[0].waiting_pcs], [100, 20], "all 100 in stock set aside, 20 waiting");
  const ob = await sales.post("/api/orders", { retailer_id: B, lines: [{ product_id: choc, qty_pcs: 10, rate_paise: R(12) }, { product_id: milo, qty_pcs: 10, rate_paise: R(25) }, { product_id: bisc, qty_pcs: 10, rate_paise: R(6) }] });
  assert.deepEqual(ob.body.lines.map((l: any) => [l.reserved_pcs, l.waiting_pcs]), [[0, 10], [10, 0], [10, 0]], "B gets health drink and biscuits now; chocolates are all with the older order");
  let s = await stockOf(owner, choc); assert.deepEqual([s.on_hand_pcs, s.reserved_pcs, s.available_pcs, s.waiting_pcs], [100, 100, 0, 30]);
  assert.equal((await sales.post(`/api/orders/${oa.body.id}/pack`, {})).status, 403);

  // the packer's list shows what to bag per shop
  const list = await packer.get("/api/pack-list"); assert.equal(list.length, 2);

  // pack A: bill for 100 x 12 = 1200 + 18% GST, stock leaves, 20 stay pending
  const pa = await packer.post(`/api/orders/${oa.body.id}/pack`, {});
  assert.equal(pa.status, 201, JSON.stringify(pa.body)); assert.equal(pa.body.total_paise, R(1416)); assert.equal(pa.body.order.status, "Picking");
  assert.equal((await owner.get(`/api/retailers/${A}/dues`)).balance_paise, R(1416));
  s = await stockOf(owner, choc); assert.deepEqual([s.on_hand_pcs, s.reserved_pcs], [0, 0]);
  const pb = await packer.post(`/api/orders/${ob.body.id}/pack`, {}); assert.equal(pb.status, 201);
  assert.equal(pb.body.total_paise, R(366), "B billed only for milo 10 x 25 and biscuits 10 x 6, with 18% GST, rounded to the rupee"); assert.equal(pb.body.order.status, "Picking");

  // C asks for chocolates while none are left; the owner decides not to keep it pending
  const oc = await sales.post("/api/orders", { retailer_id: C, lines: [{ product_id: choc, qty_pcs: 50, rate_paise: R(12) }] });
  const closed = await owner.post(`/api/orders/${oc.body.id}/close-rest`, { reason: "Out of stock" }); assert.equal(closed.body.status, "Cancelled");

  // the next Nestle truck: 50 chocolates. Oldest first: A's 20, then B's 10; 20 stay on the shelf
  const g = await store.post("/api/goods-receipts", { supplier_id: nestle, invoice_no: "NE/2", invoice_date: "2026-11-28", lines: [{ product_id: choc, billed_pcs: 50, rate_paise: R(10) }] });
  assert.equal(g.body.orders_filled, 2);
  s = await stockOf(owner, choc); assert.deepEqual([s.on_hand_pcs, s.reserved_pcs, s.available_pcs, s.waiting_pcs], [50, 30, 20, 0]);
  const open = await owner.get("/api/orders");
  assert.deepEqual(open.map((o: any) => o.order_no).sort(), [oa.body.order_no, ob.body.order_no].sort());
  await packer.post(`/api/orders/${oa.body.id}/pack`, {}); await packer.post(`/api/orders/${ob.body.id}/pack`, {});
  assert.equal((await owner.get("/api/orders")).length, 0, "both orders are fully billed");
  s = await stockOf(owner, choc); assert.equal(s.on_hand_pcs, 20, "150 received - 130 sold");
  assert.equal((await owner.get(`/api/retailers/${A}/dues`)).balance_paise, R(1416) + R(283), "A's second bill is 20 x 12 + 18% GST");

  // a cancelled bill puts its stock back
  const bills = (await owner.get(`/api/retailers/${A}/dues`)).bills; const last = bills.find((b: any) => b.balance_paise === R(283));
  assert.equal((await owner.post(`/api/invoices/${last.invoice_id}/cancel`, { reason: "wrong shop" })).status, 200);
  assert.equal((await stockOf(owner, choc)).on_hand_pcs, 40);
});

test("direct billing takes stock earliest expiry first, and billing more than the book shows is refused unless the trader allows it", async () => {
  const { owner, store, sales, beat, choc, nestle, db } = await world();
  const shop = (await owner.post("/api/retailers", { code: "A", name: "Shop A", beat_id: beat })).body.id;
  await store.post("/api/goods-receipts", { supplier_id: nestle, invoice_no: "X1", invoice_date: "2026-11-20", lines: [{ product_id: choc, billed_pcs: 10, rate_paise: R(10), batch_no: "NEW", expiry_date: "2027-09-01" }] });
  await store.post("/api/goods-receipts", { supplier_id: nestle, invoice_no: "X2", invoice_date: "2026-11-21", lines: [{ product_id: choc, billed_pcs: 10, rate_paise: R(10), batch_no: "OLD", expiry_date: "2027-01-01" }] });
  const b = await sales.post("/api/invoices", { retailer_id: shop, lines: [{ product_id: choc, qty_pcs: 12, rate_paise: R(12) }] });
  assert.equal(b.status, 201);
  assert.equal((await stockOf(owner, choc)).next_expiry, "2027-09-01", "the OLD batch is used up first, so the NEW one is what remains");
  assert.equal((await stockOf(owner, choc)).on_hand_pcs, 8);
  // the book shows 8 left, so a bill for 10 is refused: the books can never say less than nothing
  const over = await sales.post("/api/invoices", { retailer_id: shop, lines: [{ product_id: choc, qty_pcs: 10, rate_paise: R(12) }] });
  assert.equal(over.status, 409); assert.equal(over.body.error, "no_stock");
  assert.equal((await stockOf(owner, choc)).on_hand_pcs, 8, "nothing left the godown");
  // a trader whose truck is already loaded can turn the block off, and then the book goes short until a count fixes it
  allowBillingWithoutStock(db, (db.prepare("SELECT id FROM tenant LIMIT 1").get() as any).id);
  assert.equal((await sales.post("/api/invoices", { retailer_id: shop, lines: [{ product_id: choc, qty_pcs: 10, rate_paise: R(12) }] })).status, 201);
  assert.equal((await stockOf(owner, choc)).on_hand_pcs, -2, "book stock is short by 2; a count or the next goods receipt fixes it");
});

test("goods past their expiry date are never picked for a sale", async () => {
  const { owner, store, sales, nestle, choc, beat, db } = await world();
  const shop = (await owner.post("/api/retailers", { code: "E", name: "Shop E", beat_id: beat })).body.id as string;
  await store.post("/api/goods-receipts", { supplier_id: nestle, invoice_no: "NE/EXP", invoice_date: "2026-11-01", lines: [{ product_id: choc, billed_pcs: 20, rate_paise: R(10), batch_no: "OLD", expiry_date: "2026-11-20" }] });
  const b = await sales.post("/api/invoices", { retailer_id: shop, lines: [{ product_id: choc, qty_pcs: 5, rate_paise: R(12) }] });
  assert.equal(b.status, 409); assert.match(String(b.body.message), /expiry/i);
  assert.equal((await stockOf(owner, choc)).on_hand_pcs, 20, "the expired batch is still on the shelf, waiting to be written off");
  // fresh stock arrives: the sale goes through, and only the fresh batch moves
  await store.post("/api/goods-receipts", { supplier_id: nestle, invoice_no: "NE/FRESH", invoice_date: "2026-11-28", lines: [{ product_id: choc, billed_pcs: 10, rate_paise: R(10), batch_no: "NEW", expiry_date: "2027-12-01" }] });
  assert.equal((await sales.post("/api/invoices", { retailer_id: shop, lines: [{ product_id: choc, qty_pcs: 5, rate_paise: R(12) }] })).status, 201);
  const left = db.prepare("SELECT s.batch_no, COALESCE(SUM(m.qty_delta_pcs),0) n FROM stock_movement m JOIN stock_batch s ON s.id=m.batch_id WHERE m.bucket='Saleable' GROUP BY s.batch_no").all() as any[];
  assert.equal(left.find((x) => x.batch_no === "OLD").n, 20); assert.equal(left.find((x) => x.batch_no === "NEW").n, 5);
});

test("end to end: supplier bill -> godown -> shop order -> pack and bill -> delivery with shorts -> credit approved -> cash collected -> handover", async () => {
  const { owner, store, sales, beat, choc, nestle, db } = await world();
  const shop = (await owner.post("/api/retailers", { code: "A", name: "Shop A", beat_id: beat })).body.id as string;

  // 1. goods in: bill for 100, 2 arrive broken
  const g = await store.post("/api/goods-receipts", { supplier_id: nestle, invoice_no: "NE/9", invoice_date: "2026-11-28", lines: [{ product_id: choc, billed_pcs: 100, damaged_pcs: 2, rate_paise: R(10) }] });
  assert.equal(g.status, 201); assert.equal(g.body.total_paise, R(1180));
  assert.deepEqual([(await stockOf(owner, choc)).on_hand_pcs, (await stockOf(owner, choc)).damaged_pcs], [98, 2]);

  // 2. the shop orders 40, the owner (office) packs it: stock out, shop owes 40 x 12 + 18% = 566.40 -> 566
  const o = await sales.post("/api/orders", { retailer_id: shop, lines: [{ product_id: choc, qty_pcs: 40, rate_paise: R(12) }] });
  const p = await owner.post(`/api/orders/${o.body.id}/pack`, {}); assert.equal(p.body.total_paise, R(566));
  assert.equal((await stockOf(owner, choc)).on_hand_pcs, 58);

  // 3. delivery: 3 short (never left the bag) and 2 damaged on arrival
  const pend = await sales.get("/api/deliveries/pending"); assert.equal(pend.length, 1);
  const lineId = pend[0].lines[0].id;
  assert.equal((await sales.post(`/api/invoices/${p.body.invoice_id}/delivery`, { lines: [{ invoice_line_id: lineId, short_pcs: 41 }] })).status, 400, "cannot be short by more than billed");
  const d = await sales.post(`/api/invoices/${p.body.invoice_id}/delivery`, { lines: [{ invoice_line_id: lineId, short_pcs: 3, damaged_pcs: 2 }], receiver_name: "Murugan" });
  assert.equal(d.status, 200, JSON.stringify(d.body)); assert.equal(d.body.status, "PartDelivered"); assert.equal(d.body.credit_paise, 7080, "5 of 40 pieces: 60.00 + 10.80 tax");
  const s = await stockOf(owner, choc); assert.deepEqual([s.on_hand_pcs, s.damaged_pcs], [61, 4], "3 short pieces back on the shelf, 2 damaged ones in the damaged bucket");
  assert.equal((await sales.post(`/api/invoices/${p.body.invoice_id}/delivery`, {})).status, 409, "a bill is delivered once");
  assert.equal((await owner.get("/api/orders?status=all")).find((x: any) => x.id === o.body.id).status, "PartDelivered");
  assert.equal((await owner.get(`/api/retailers/${shop}/dues`)).balance_paise, R(566), "nothing changes in the shop's account until the owner approves the credit");

  // 4. the owner approves the credit; the balance falls once
  const cn = (await owner.get("/api/credit-notes?status=Draft"))[0]; assert.equal(cn.amount_paise, 7080);
  assert.equal((await owner.post(`/api/credit-notes/${cn.id}/decide`, { decision: "Approve" })).status, 200);
  const owes = (await owner.get(`/api/retailers/${shop}/dues`)).balance_paise; assert.equal(owes, 56600 - 7080);

  // 5. the shop pays the rest in cash to the salesman, who hands it over
  const rc = await sales.post("/api/receipts", { client_op_id: "e2e-cash-0001", retailer_id: shop, amount_paise: owes, mode: "Cash" }); assert.equal(rc.status, 201, JSON.stringify(rc.body));
  const ho = await sales.post("/api/handovers", { business_date: (await import("../src/db.js")).todayIST(), counts: [{ denomination: 100, note_count: 4 }, { denomination: 50, note_count: 1 }, { denomination: 20, note_count: 2 }], coins_paise: 520 });
  assert.equal(ho.status, 201, JSON.stringify(ho.body)); assert.equal(ho.body.unexplained_paise, 0);
  assert.equal((await owner.post(`/api/handovers/${ho.body.id}/decide`, { decision: "Approve" })).status, 200);
  assert.equal((await owner.get(`/api/retailers/${shop}/dues`)).balance_paise, 0, "the shop is square");

  // supplier side: we owe Nestle 1180, and a claim for 2 broken pieces is open
  assert.equal((db.prepare("SELECT SUM(amount_paise) n FROM ap_entry").get() as any).n, R(1180));
  assert.equal((db.prepare("SELECT amount_paise a FROM supplier_claim").get() as any).a, Math.round(R(10) * 2 * 1.18));
});
