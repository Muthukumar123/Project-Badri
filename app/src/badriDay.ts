import { audit, nextNumber, type Ctx } from "./core.js";
import { fiscalYear, nowIso, uid, type Db } from "./db.js";
import { ensureVisit } from "./ledger.js";

/**
 * Two real working days of Badri Traders, copied from the salesmen's own sheets that the owner photographed:
 *   Vijay, Bommidi beat, 12 Nov 2026 — his daily collection sheet with bill numbers and the cash he counted.
 *   Santhosh, G.K. Road beat, 14 Nov 2026 — his beat sheet of what each shop was billed, and his collection sheet.
 * The bills are entered as "Imported": they came from the old paper books, so they add what each shop owes without
 * touching stock (the goods had already gone out before the app existed). The collections are real receipts by the
 * salesman who took the money, and each day ends with the cash handover he counted.
 * Nothing here is invented: every shop, bill number and amount is on the sheets. Runs once; a second run changes nothing.
 */
type Bill = [shop: string, rupees: number, billNo?: string];
type Take = [shop: string, rupees: number, billNo?: string];
const DAYS: { who: string; beat: string; date: string; bills: Bill[]; takes: Take[]; counts: Record<string, number>; coins: number }[] = [
  { who: "vijay", beat: "BOM", date: "2026-11-12",
    bills: [["Kumar Maligai", 1376, "6296"], ["Koriji Store", 2168, "6163"], ["Koriji Store", 948, "5730"], ["Siva Sakthi Maligai", 5000, "3444"], ["Sakthi", 3184, "6298"],
      ["Raja", 11847, "6112"], ["Velmurugan Maligai", 238, "6168"], ["Sakthi Maligai", 5089, "6175"], ["Sadosa", 2079, "6113"], ["ARK Store", 1131, "6096"], ["KSS Maligai", 1126, "6319"],
      ["RM", 13994, "6317"], ["Bala S/M", 3528, "6301"]],
    takes: [["Kumar Maligai", 1376, "6296"], ["Koriji Store", 2168, "6163"], ["Koriji Store", 948, "5730"], ["Siva Sakthi Maligai", 5000, "3444"], ["Sakthi", 3184, "6298"],
      ["Raja", 11847, "6112"], ["Velmurugan Maligai", 238, "6168"], ["Sakthi Maligai", 5089, "6175"], ["Sadosa", 2079, "6113"], ["ARK Store", 1131, "6096"], ["KSS Maligai", 1126, "6319"]],
    counts: { "500": 39, "200": 37, "100": 69, "50": 6, "20": 2, "10": 1 }, coins: 2200 },
  { who: "santhosh", beat: "GKR", date: "2026-11-14",
    bills: [["Shri Dhanush Dept", 4811], ["Sathya Maligai", 1486], ["SRM Maligai", 3355], ["Sri Vinayaga Maligai", 200], ["Kumar Maligai (Vasi)", 1548], ["RK Medicals", 1470],
      ["Dhanshika Maligai", 1750], ["Idhu Namma Kadai", 2464], ["Angalamman Maligai", 1139], ["Angalamman S/M", 6679], ["Local Customer", 548], ["Om Muruga", 3630], ["Alagumayil", 616],
      ["Preethvi Maligai", 227], ["Selvam Maligai", 769], ["Baskar Maligai", 394], ["Santhosh Store", 7792], ["Livein", 690], ["Sri Krishna S/M", 4268], ["Malar", 591], ["Syed Peer Maligai", 914],
      ["Vinayaga Department", 18113], ["Kovai Lala", 1274], ["Shanmuga", 3427], ["Naveen S/M", 7962], ["ESU Dept", 4748], ["Ganga", 4867], ["Kavi Pharmacy", 2635], ["Sri Lakshmi S/M", 3522],
      ["Iyyappa", 1152], ["Elango Maligai", 2562], ["Jeevan S/M", 1430], ["Kanagavalli Store", 3024], ["Monesh S/M", 2434], ["Mini Mart", 3179], ["Janani Department", 3114],
      ["Sree Naa Super Market", 2316], ["Aara Super Market", 4505], ["Balasi Dept", 10294], ["Lakshmi Maligai", 134], ["SP Muthu", 1952], ["AKS Maligai", 1337], ["Priyan S/M", 628]],
    takes: [["Angalamman S/M", 3679], ["Livein", 690], ["Naveen S/M", 7962], ["Ganga", 4867], ["Kavi Pharmacy", 2635], ["Sri Lakshmi S/M", 3522], ["Jeevan S/M", 1430], ["Kanagavalli Store", 3024],
      ["Vinayaga Department", 18113], ["Lakshmi Maligai", 154], ["SP Muthu", 1952], ["RK Medicals", 1470], ["Dhanshika Maligai", 1750], ["Elango Maligai", 2562], ["Om Muruga", 3630],
      ["Kovai Lala", 274], ["Sri Krishna S/M", 4268], ["Santhosh Store", 7792], ["Angalamman Maligai", 1139], ["SRM Maligai", 3355], ["Sree Naa Super Market", 2316], ["Aara Super Market", 4505]],
    counts: { "500": 116, "200": 39, "100": 213, "50": 17, "20": 24, "10": 11 }, coins: 4600 },
];
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function loadBadriDays(db: Db) {
  const t = db.prepare("SELECT id FROM tenant WHERE lower(replace(name,' ',''))='badritraders' AND status='Active'").get() as { id: string } | undefined; if (!t) return;
  if (db.prepare("SELECT 1 FROM sales_invoice WHERE tenant_id=? AND origin='Imported'").get(t.id)) return;   // already loaded
  const shops = (db.prepare("SELECT id, name, beat_id FROM retailer WHERE tenant_id=?").all(t.id) as any[]).map((r) => ({ ...r, k: key(r.name) }));
  const find = (name: string) => { const k = key(name); return shops.find((s) => s.k === k) ?? shops.find((s) => s.k.startsWith(k) || k.startsWith(s.k)); };
  for (const day of DAYS) {
    const u = db.prepare("SELECT id FROM app_user WHERE tenant_id=? AND login_id=?").get(t.id, day.who) as { id: string } | undefined;
    const beat = db.prepare("SELECT id FROM beat WHERE tenant_id=? AND code=?").get(t.id, day.beat) as { id: string } | undefined;
    if (!u || !beat) continue;
    const c: Ctx = { db, tenantId: t.id, userId: u.id, deviceId: "", roles: ["Salesman"], perms: new Set(), ip: "", reqId: uid() };
    const fy = fiscalYear(day.date);
    db.transaction(() => {
      const billOf = new Map<string, string>();
      for (const [name, rupees, billNo] of day.bills) {
        const shop = find(name); if (!shop) { console.error(`Day load: shop not found: ${name}`); continue; }
        const id = uid(), paise = rupees * 100, visit = ensureVisit(c, shop.id, day.date, shop.beat_id ?? beat.id);
        const no = billNo ? `OLD/${fy}/${billNo}` : nextNumber(c, "INVOICE", fy, "INV");
        db.prepare(`INSERT INTO sales_invoice (id, tenant_id, fiscal_year, bill_no, retailer_id, bill_date, due_date, beat_id, salesman_id, visit_id, origin, status, taxable_paise, tax_paise, round_off_paise, created_by)
                    VALUES (?,?,?,?,?,?,?,?,?,?, 'Imported', 'Delivered', ?,0,0,?)`).run(id, t.id, fy, no, shop.id, day.date, day.date, shop.beat_id ?? beat.id, u.id, visit, paise, u.id);
        db.prepare(`INSERT INTO ar_entry (id, tenant_id, retailer_id, invoice_id, entry_date, entry_type, amount_paise, source_type, source_id, posting_key, posted_by, posted_at, note)
                    VALUES (?,?,?,?,?, 'Invoice', ?, 'invoice', ?, ?, ?, ?, ?)`).run(uid(), t.id, shop.id, id, day.date, paise, id, `invoice:${id}`, u.id, nowIso(), "From the paper books");
        if (billNo) billOf.set(`${key(name)}|${billNo}`, id); else billOf.set(key(name), id);
      }
      const receiptIds: string[] = [];
      for (const [name, rupees, billNo] of day.takes) {
        const shop = find(name); if (!shop) { console.error(`Day load: shop not found: ${name}`); continue; }
        const id = uid(), paise = rupees * 100, visit = ensureVisit(c, shop.id, day.date, shop.beat_id ?? beat.id);
        const no = nextNumber(c, "RECEIPT", fy, "RCT");
        db.prepare(`INSERT INTO receipt (id, tenant_id, receipt_no, retailer_id, collected_by, beat_id, visit_id, business_date, captured_at, amount_paise, mode, source, client_op_id, note)
                    VALUES (?,?,?,?,?,?,?,?,?,?, 'Cash', 'Field', ?, ?)`).run(id, t.id, no, shop.id, u.id, shop.beat_id ?? beat.id, visit, day.date, `${day.date}T12:00:00.000Z`, paise, `sheet-${day.date}-${key(name)}-${billNo ?? rupees}`, "From the daily collection sheet");
        const inv = billOf.get(`${key(name)}|${billNo ?? ""}`) ?? billOf.get(key(name));
        if (inv) db.prepare("INSERT INTO receipt_allocation (id, tenant_id, receipt_id, invoice_id, amount_paise) VALUES (?,?,?,?,?)").run(uid(), t.id, id, inv, paise);
        receiptIds.push(id);
      }
      // the cash he counted at the end of the day, note by note
      if (receiptIds.length) {
        const hid = uid(), notes = Object.entries(day.counts).reduce((s, [d, n]) => s + Number(d) * 100 * n, 0);
        const expected = receiptIds.reduce((s, id) => s + (db.prepare("SELECT amount_paise n FROM receipt WHERE id=?").get(id) as any).n, 0);
        const hno = nextNumber(c, "HANDOVER", fy, "HOV");
        db.prepare("INSERT INTO cash_handover (id, tenant_id, handover_no, salesman_id, business_date, status, expected_paise, notes_paise, coins_paise, submitted_at) VALUES (?,?,?,?,?, 'Submitted', ?,?,?,?)")
          .run(hid, t.id, hno, u.id, day.date, expected, notes, day.coins, `${day.date}T19:00:00.000Z`);
        for (const [d, n] of Object.entries(day.counts)) db.prepare("INSERT INTO cash_denomination (id, tenant_id, handover_id, denomination, note_count) VALUES (?,?,?,?,?)").run(uid(), t.id, hid, Number(d), n);
        for (const id of receiptIds) { db.prepare("INSERT INTO cash_handover_receipt (tenant_id, handover_id, receipt_id, is_active) VALUES (?,?,?,1)").run(t.id, hid, id); db.prepare("UPDATE receipt SET status='InHandover' WHERE id=?").run(id); }
      }
      audit(c, "day.imported", "retailer_visit", null, null, { date: day.date, who: day.who, bills: day.bills.length, collections: day.takes.length });
    })();
    console.log(`Day sheet loaded: ${day.who} ${day.date}`);
  }
}
