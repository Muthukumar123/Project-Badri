import type { FastifyInstance } from "fastify";
import { SETUP_DEVICE } from "./app.js";
import { signSession } from "./security.js";
import { uid, nowIso, type Db } from "./db.js";

/**
 * Opening stock for Badri Traders, copied from the supplier bills the owner photographed:
 *   PA Traders A000770 (2 Nov 2026), Maha Enterprises MHHIN009140 (10 Nov 2026) and ME0398 (7 Nov 2026).
 * Each is entered as a normal goods receipt, so the stock, batches, expiry dates and what is owed to each supplier are real records.
 * Prices on a supplier bill are per case on PA's bill and per piece on Maha's; everything is stored per piece.
 * Taxable values are the bill's own, so the tax and totals match the paper. A bill already entered is never entered twice.
 * Not entered: Himalaya 5006110913 (13 Nov), whose photo is too small to read reliably.
 */
type L = { sku: string; pcs: number; taxable: number; batch?: string; exp?: string; free?: number; pack?: number };   // taxable in rupees, as printed
const INVOICES: { supplier: string; no: string; date: string; lines: L[] }[] = [
  { supplier: "PA Traders", no: "A000770", date: "2026-11-02", lines: [
    { sku: "PA01", pcs: 120, taxable: 21423.97, pack: 12 }, { sku: "PA02", pcs: 72, taxable: 12614.40, pack: 12 }, { sku: "PA03", pcs: 24, taxable: 3422.86, pack: 12 },
    { sku: "PA04", pcs: 12, taxable: 1904.76, pack: 12 }, { sku: "PA05", pcs: 48, taxable: 1728.95, pack: 48 }, { sku: "PA06", pcs: 32, taxable: 2449.60, pack: 32 },
    { sku: "PA07", pcs: 30, taxable: 5835.60, free: 60, pack: 10 }, { sku: "PA08", pcs: 120, taxable: 3890.40, pack: 60 }, { sku: "PA09", pcs: 60, taxable: 1945.20, pack: 60 } ] },
  { supplier: "Maha Enterprises", no: "ME0398", date: "2026-11-07", lines: [
    { sku: "MH19", pcs: 200, taxable: 7330.00 }, { sku: "MH20", pcs: 96, taxable: 7042.56 }, { sku: "MH21", pcs: 120, taxable: 7634.69 }, { sku: "MH22", pcs: 18, taxable: 1659.88 } ] },
  { supplier: "Maha Enterprises", no: "MHHIN009140", date: "2026-11-10", lines: [
    { sku: "MH01", pcs: 24, taxable: 1698.56, batch: "305196567L/568L/570L", exp: "2028-09-30", pack: 24 }, { sku: "MH02", pcs: 36, taxable: 914.81, batch: "BF6201", exp: "2028-09-30", pack: 96 },
    { sku: "MH03", pcs: 36, taxable: 886.81, batch: "R6385", exp: "2028-08-31", pack: 96 }, { sku: "MH04", pcs: 30, taxable: 5395.80, batch: "WN678", exp: "2028-10-31", pack: 30 },
    { sku: "MH05", pcs: 24, taxable: 1698.55, batch: "305196610A", exp: "2028-09-30", pack: 24 }, { sku: "MH06", pcs: 24, taxable: 1829.39, batch: "3348376103", exp: "2028-09-30", pack: 24 },
    { sku: "MH07", pcs: 6, taxable: 591.15, batch: "R6359", exp: "2028-08-31", pack: 24 }, { sku: "MH08", pcs: 36, taxable: 1858.68, batch: "A2281", exp: "2029-08-31", pack: 240 },
    { sku: "MH09", pcs: 120, taxable: 5993.30, batch: "A2301", exp: "2029-02-28", pack: 240 }, { sku: "MH10", pcs: 736, taxable: 8364.00, batch: "A2339", exp: "2028-08-31", pack: 736 },
    { sku: "MH11", pcs: 60, taxable: 5420.42, batch: "A2290", exp: "2029-02-28", pack: 240 }, { sku: "MH12", pcs: 12, taxable: 1724.00, batch: "B6074B5", exp: "2029-08-31", pack: 60 },
    { sku: "MH13", pcs: 6, taxable: 3557.72, batch: "A2303", exp: "2028-08-31", pack: 12 }, { sku: "MH14", pcs: 24, taxable: 1937.22, batch: "WJ958", exp: "2028-09-30", pack: 144 },
    { sku: "MH15", pcs: 24, taxable: 1937.22, batch: "WK580", exp: "2028-09-30", pack: 144 }, { sku: "MH16", pcs: 24, taxable: 1937.22, batch: "WK283", exp: "2028-09-30", pack: 144 },
    { sku: "MH17", pcs: 25, taxable: 2188.92, batch: "WL569", exp: "2028-09-30", pack: 25 }, { sku: "MH18", pcs: 4, taxable: 283.10, batch: "WG177/WK532", exp: "2028-08-31", pack: 24 } ] },
];
// sku, name, brand, hsn, MRP rupees, GST basis points (Maha ME0398)
const NEW_PRODUCTS: [string, string, string, string, number, number][] = [
  ["MH19", "Dettol Antiseptic Liquid 60ml", "Dettol", "30049099", 45.63, 500], ["MH20", "Dettol Antiseptic Liquid 125ml", "Dettol", "30049099", 91.33, 500],
  ["MH21", "Harpic 450ml", "Harpic", "38089400", 89, 1800], ["MH22", "Lysol Disinfectant Floral 500ml +25% Extra", "Lysol", "38089400", 129, 1800],
];

export async function loadBadriStock(app: FastifyInstance, db: Db, secret: string) {
  const t = db.prepare("SELECT id FROM tenant WHERE lower(replace(name,' ',''))='badritraders' AND status='Active'").get() as { id: string } | undefined; if (!t) return;
  if (INVOICES.every((i) => db.prepare("SELECT 1 FROM purchase_invoice p JOIN supplier s ON s.id=p.supplier_id WHERE p.tenant_id=? AND s.name=? AND p.invoice_no=?").get(t.id, i.supplier, i.no))) return;
  const owner = db.prepare("SELECT u.id FROM app_user u JOIN user_role r ON r.tenant_id=u.tenant_id AND r.user_id=u.id AND r.role='Owner' WHERE u.tenant_id=? AND u.status='Active' ORDER BY u.rowid LIMIT 1").get(t.id) as { id: string } | undefined; if (!owner) return;
  // a one-hour session for this start-up job only, so no password is needed and none is stored
  const dev = uid(); db.prepare("INSERT INTO device (id, tenant_id, user_id, label, platform, last_seen_at) VALUES (?,?,?,?,?,?)").run(dev, t.id, owner.id, SETUP_DEVICE, "Web", nowIso());
  const headers = { authorization: `Bearer ${signSession({ u: owner.id, t: t.id, d: dev, exp: Date.now() + 3600e3 }, secret)}` };
  const call = async (method: "POST", url: string, payload: unknown) => { const r = await app.inject({ method, url, payload: payload as any, headers }); if (r.statusCode >= 400) throw new Error(`${url} -> ${r.statusCode} ${r.body}`); return r.json(); };
  try {
    for (const [sku, name, brand, hsn, mrp, gst] of NEW_PRODUCTS) if (!db.prepare("SELECT 1 FROM product WHERE tenant_id=? AND sku_code=?").get(t.id, sku)) await call("POST", "/api/products", { sku_code: sku, name, brand, hsn, mrp_paise: Math.round(mrp * 100), gst_rate_bp: gst });
    for (const inv of INVOICES) {
      const sup = db.prepare("SELECT id FROM supplier WHERE tenant_id=? AND name=?").get(t.id, inv.supplier) as { id: string } | undefined; if (!sup) continue;
      if (db.prepare("SELECT 1 FROM purchase_invoice WHERE tenant_id=? AND supplier_id=? AND invoice_no=?").get(t.id, sup.id, inv.no)) continue;
      const lines = inv.lines.map((l) => {
        const p = db.prepare("SELECT id FROM product WHERE tenant_id=? AND sku_code=?").get(t.id, l.sku) as { id: string } | undefined; if (!p) throw new Error(`product ${l.sku} missing`);
        const taxable = Math.round(l.taxable * 100), rate = Math.ceil(taxable / l.pcs);
        return { product_id: p.id, billed_pcs: l.pcs, free_pcs: l.free ?? 0, damaged_pcs: 0, rate_paise: rate, discount_paise: rate * l.pcs - taxable, batch_no: l.batch, expiry_date: l.exp, pack_pcs: l.pack };
      });
      await call("POST", "/api/goods-receipts", { supplier_id: sup.id, invoice_no: inv.no, invoice_date: inv.date, note: "Opening stock from the supplier's paper bill", lines });
      console.log(`Opening stock entered from ${inv.supplier} ${inv.no}`);
    }
  } finally { db.prepare("UPDATE device SET status='Revoked' WHERE id=?").run(dev); }
}
