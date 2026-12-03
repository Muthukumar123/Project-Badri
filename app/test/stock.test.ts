import { test } from "node:test";
import assert from "node:assert/strict";
import { login, provisionTenant, setup } from "./helpers.js";

const R = (n: number) => n * 100;

export async function world() {
  const { app, db } = await setup();
  provisionTenant(db, { name: "Pilot Traders", ownerPhone: "9000000001", ownerName: "Owner", password: "482915" });
  const owner = await login(app, "9000000001", "482915");
  const mk = async (phone: string, name: string, role: string) => { const r = await owner.post("/api/users", { phone, display_name: name, roles: [role] }); return login(app, phone, r.body.temporary_password); };
  const store = await mk("9000000004", "Gopi", "Warehouse");
  const sales = await mk("9000000002", "Vijay", "Salesman");
  const users = await owner.get("/api/users");
  const beat = (await owner.post("/api/beats", { code: "BOM", name: "Bommidi" })).body.id;
  await owner.post(`/api/beats/${beat}/staff`, { user_id: users.find((u: any) => u.display_name === "Vijay").id, duty: "Salesman", valid_from: "2026-01-01" });
  const prod = async (sku: string, name: string, gst: number) => (await owner.post("/api/products", { sku_code: sku, name, hsn: "1806", mrp_paise: R(100), gst_rate_bp: gst })).body.id as string;
  const choc = await prod("KK", "KitKat", 1800), milo = await prod("ML", "Milo", 1800), bisc = await prod("DG", "Digestive biscuit", 1800);
  const nestle = (await owner.post("/api/suppliers", { name: "Nestle wholesaler", payment_terms_days: 15 })).body.id as string;
  return { app, db, owner, store, sales, beat, choc, milo, bisc, nestle };
}
export const stockOf = async (c: any, id: string) => (await c.get("/api/stock")).find((s: any) => s.id === id);

test("goods in: stock rises by what was counted, a shortfall becomes a supplier claim, the bill is a payable", async () => {
  const { db, owner, store, sales, choc, milo, nestle } = await world();
  const bill = { supplier_id: nestle, invoice_no: "NE/881", invoice_date: "2026-11-27", vehicle_no: "TN29AB1234", lines: [
    { product_id: choc, billed_pcs: 100, rate_paise: R(10), pack_pcs: 20, batch_no: "B1", expiry_date: "2027-06-01" },
    { product_id: milo, billed_pcs: 50, free_pcs: 5, counted_pcs: 50, damaged_pcs: 2, rate_paise: R(20) },   // bill says 55, counted 50 good + 2 broken = 3 short
  ] };
  assert.equal((await sales.post("/api/goods-receipts", bill)).status, 403, "a salesman cannot receive goods");
  assert.equal((await store.post("/api/goods-receipts", { ...bill, lines: [{ ...bill.lines[0], counted_pcs: 101 }] })).status, 400, "cannot count more than the bill");
  const r = await store.post("/api/goods-receipts", bill);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  // KitKat: 100 x 10 = 1000 + 18% = 1180. Milo: 50 x 20 = 1000 + 18% = 1180. Total 2360.00
  assert.equal(r.body.total_paise, R(2360));
  assert.equal(r.body.claim_paise, Math.round(R(20) * 5 * 1.18), "5 pieces (3 short + 2 broken) claimed with tax");
  const k = await stockOf(owner, choc), m = await stockOf(owner, milo);
  assert.equal(k.on_hand_pcs, 100); assert.equal(k.pack_pcs, 20); assert.equal(k.next_expiry, "2027-06-01");
  assert.equal(m.on_hand_pcs, 50); assert.equal(m.damaged_pcs, 2); assert.equal(m.available_pcs, 50);
  const ap = db.prepare("SELECT SUM(amount_paise) n FROM ap_entry").get() as any; assert.equal(ap.n, R(2360));
  assert.equal((await store.post("/api/goods-receipts", bill)).status, 409, "the same supplier bill cannot be entered twice");
  assert.equal((await owner.get("/api/goods-receipts"))[0].problem_pcs, 5);
});

test("a count on the shelf corrects the book and leaves a reason", async () => {
  const { owner, store, choc, nestle } = await world();
  await store.post("/api/goods-receipts", { supplier_id: nestle, invoice_no: "A1", invoice_date: "2026-11-27", lines: [{ product_id: choc, billed_pcs: 40, rate_paise: R(10) }] });
  assert.equal((await store.post("/api/stock/adjust", { product_id: choc, counted_pcs: 37 })).status, 400, "reason needed");
  const a = await store.post("/api/stock/adjust", { product_id: choc, counted_pcs: 37, reason: "3 broken in the godown" });
  assert.equal(a.body.changed, -3); assert.equal((await stockOf(owner, choc)).on_hand_pcs, 37);
});
