#!/usr/bin/env python3
"""Runs a full day of the trader workflow against the generated SQLite schema.

The figures come from the Vijay / Bommidi sheet (12 Nov 2026): eleven cash rows adding to ₹34,178 on the sheet
(row 7 read as ₹230), a note count of ₹34,172, so the bag is ₹6 short. Shop names are synthetic.
Run:  python3 db/generate.py && python3 db/test_model.py
"""
import pathlib, sqlite3, uuid

HERE = pathlib.Path(__file__).parent
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
db.executescript((HERE / "schema.sqlite.sql").read_text(encoding="utf-8"))
passed = 0


def uid(): return str(uuid.uuid4())


def ins(table, **kw):
    cols = ",".join(kw); ph = ",".join("?" * len(kw))
    db.execute(f"INSERT INTO {table} ({cols}) VALUES ({ph})", list(kw.values()))
    return kw.get("id")


def one(sql, *a): return db.execute(sql, a).fetchone()[0]


def fails(label, fn):
    global passed
    try:
        fn()
    except sqlite3.IntegrityError as e:
        passed += 1; print(f"  ok  blocked: {label}  ({str(e)[:70]})"); return
    except sqlite3.DatabaseError as e:
        if "append-only" in str(e):
            passed += 1; print(f"  ok  blocked: {label}"); return
        raise
    raise AssertionError("NOT blocked: " + label)


def check(label, got, want):
    global passed
    assert got == want, f"{label}: got {got}, want {want}"
    passed += 1; print(f"  ok  {label} = {got}")


rupees = lambda r: r * 100

# ---------------------------------------------------------------- setup
T = ins("tenant", id=uid(), name="Pilot Distributor")
T2 = ins("tenant", id=uid(), name="Other Distributor")
owner = ins("app_user", id=uid(), tenant_id=T, login_id="owner", login_phone="9000000001", display_name="Owner")
sales = ins("app_user", id=uid(), tenant_id=T, login_id="salesman-a", login_phone="9000000002", display_name="Salesman A")
ins("user_role", tenant_id=T, user_id=owner, role="Owner")
ins("user_role", tenant_id=T, user_id=sales, role="Salesman")
beat = ins("beat", id=uid(), tenant_id=T, code="BOM", name="Bommidi")
ins("beat_staff", id=uid(), tenant_id=T, beat_id=beat, user_id=sales, duty="Salesman", valid_from="2026-11-01")
dev = ins("device", id=uid(), tenant_id=T, user_id=sales, label="Salesman A phone")

amounts = [1376, 2168, 948, 5000, 3184, 11847, 230, 5089, 2079, 1131, 1126]   # sheet rows 1-11 (row 7 as 230)
shops, bills = [], []
for i, amt in enumerate(amounts, 1):
    r = ins("retailer", id=uid(), tenant_id=T, code=f"S{i:02d}", name=f"Shop {i}", beat_id=beat, beat_seq=i)
    shops.append(r)
    b = ins("sales_invoice", id=uid(), tenant_id=T, fiscal_year="2026-27", bill_no=str(6000 + i), retailer_id=r,
            bill_date="2026-11-01", due_date="2026-11-15", origin="OpeningBalance", taxable_paise=rupees(amt),
            tax_paise=0, created_by=owner)
    bills.append(b)
    ins("ar_entry", id=uid(), tenant_id=T, retailer_id=r, invoice_id=b, entry_date="2026-11-01", entry_type="OpeningBalance",
        amount_paise=rupees(amt), source_type="sales_invoice", source_id=b, posting_key=f"invoice:{b}",
        posted_by=owner, posted_at="2026-11-01T00:00:00Z")
upi_shop = ins("retailer", id=uid(), tenant_id=T, code="S12", name="Shop 12", beat_id=beat)
upi_bill = ins("sales_invoice", id=uid(), tenant_id=T, fiscal_year="2026-27", bill_no="6301", retailer_id=upi_shop,
               bill_date="2026-11-01", due_date="2026-11-15", origin="OpeningBalance", taxable_paise=rupees(3528),
               tax_paise=0, created_by=owner)
ins("ar_entry", id=uid(), tenant_id=T, retailer_id=upi_shop, invoice_id=upi_bill, entry_date="2026-11-01",
    entry_type="OpeningBalance", amount_paise=rupees(3528), source_type="sales_invoice", source_id=upi_bill,
    posting_key=f"invoice:{upi_bill}", posted_by=owner, posted_at="2026-11-01T00:00:00Z")
other_shop = ins("retailer", id=uid(), tenant_id=T2, code="X1", name="Other tenant shop")
print("1. master data")
check("total owed before collection (₹)", one("SELECT SUM(balance_paise) FROM v_retailer_balance WHERE tenant_id=?", T) // 100,
      sum(amounts) + 3528)
fails("same bill number twice in one financial year",
      lambda: ins("sales_invoice", id=uid(), tenant_id=T, fiscal_year="2026-27", bill_no="6001", retailer_id=shops[0],
                  bill_date="2026-11-02", due_date="2026-11-16", taxable_paise=100, tax_paise=0, created_by=owner))
ins("sales_invoice", id=uid(), tenant_id=T, fiscal_year="2027-28", bill_no="6001", retailer_id=shops[0],
    bill_date="2027-04-05", due_date="2027-04-20", taxable_paise=100, tax_paise=0, created_by=owner)
check("same bill number allowed in the next financial year", 1, 1)

# ---------------------------------------------------------------- capture
print("2. capture at the shop")
rcpts = []
for i, (r, b, amt) in enumerate(zip(shops, bills, amounts), 1):
    rid = ins("receipt", id=uid(), tenant_id=T, retailer_id=r, collected_by=sales, beat_id=beat, business_date="2026-11-12",
              captured_at="2026-11-12T08:00:00Z", amount_paise=rupees(amt), mode="Cash", client_op_id=f"op-{i}", device_id=dev)
    ins("receipt_allocation", id=uid(), tenant_id=T, receipt_id=rid, invoice_id=b, amount_paise=rupees(amt))
    rcpts.append(rid)
upi_r = ins("receipt", id=uid(), tenant_id=T, retailer_id=upi_shop, collected_by=sales, beat_id=beat, business_date="2026-11-12",
            captured_at="2026-11-12T09:00:00Z", amount_paise=rupees(3528), mode="Upi", client_op_id="op-upi", device_id=dev)
ins("receipt_allocation", id=uid(), tenant_id=T, receipt_id=upi_r, invoice_id=upi_bill, amount_paise=rupees(3528))
ins("upi_detail", id=uid(), tenant_id=T, receipt_id=upi_r, utr="UTR0001", screenshot_key="blob/shot1.jpg")
fails("double tap: same client_op_id",
      lambda: ins("receipt", id=uid(), tenant_id=T, retailer_id=shops[0], collected_by=sales, business_date="2026-11-12",
                  captured_at="2026-11-12T08:00:01Z", amount_paise=rupees(1376), mode="Cash", client_op_id="op-1"))
fails("receipt pointing at another tenant's shop",
      lambda: ins("receipt", id=uid(), tenant_id=T, retailer_id=other_shop, collected_by=sales, business_date="2026-11-12",
                  captured_at="2026-11-12T08:00:01Z", amount_paise=100, mode="Cash", client_op_id="op-x"))
fails("receipt of zero rupees",
      lambda: ins("receipt", id=uid(), tenant_id=T, retailer_id=shops[0], collected_by=sales, business_date="2026-11-12",
                  captured_at="x", amount_paise=0, mode="Cash", client_op_id="op-0"))
fails("receipt with no payment mode",
      lambda: ins("receipt", id=uid(), tenant_id=T, retailer_id=shops[0], collected_by=sales, business_date="2026-11-12",
                  captured_at="x", amount_paise=100, client_op_id="op-nomode"))
fails("marked Cleared without a cleared time",
      lambda: db.execute("UPDATE receipt SET status='Cleared' WHERE id=?", (rcpts[0],)))
check("cash still to hand over (₹)", one("SELECT expected_paise FROM v_cash_to_hand_over WHERE salesman_id=?", sales) // 100, 34178)
check("UPI is not in the cash expected", one("SELECT receipt_count FROM v_cash_to_hand_over WHERE salesman_id=?", sales), 11)
check("shop balance unchanged by pending money (₹)", one("SELECT balance_paise FROM v_retailer_balance WHERE retailer_id=?", shops[0]) // 100, 1376)
check("…but pending is shown (₹)", one("SELECT pending_paise FROM v_retailer_balance WHERE retailer_id=?", shops[0]) // 100, 1376)

# ---------------------------------------------------------------- handover
print("3. cash count and handover")
H = ins("cash_handover", id=uid(), tenant_id=T, handover_no="H-2627-0001", salesman_id=sales, business_date="2026-11-12",
        expected_paise=rupees(34178), notes_paise=rupees(34150), coins_paise=rupees(22), status="Submitted",
        submitted_at="2026-11-12T17:00:00Z")
for d, n in [(500, 39), (200, 37), (100, 69), (50, 6), (20, 2), (10, 1)]:
    ins("cash_denomination", id=uid(), tenant_id=T, handover_id=H, denomination=d, note_count=n)
check("notes by denomination (₹)", one("SELECT SUM(denomination*note_count) FROM cash_denomination WHERE handover_id=?", H), 34150)
fails("a ₹3 note", lambda: ins("cash_denomination", id=uid(), tenant_id=T, handover_id=H, denomination=3, note_count=1))
fails("the same denomination counted twice",
      lambda: ins("cash_denomination", id=uid(), tenant_id=T, handover_id=H, denomination=500, note_count=1))
for rid in rcpts:
    ins("cash_handover_receipt", tenant_id=T, handover_id=H, receipt_id=rid)
    db.execute("UPDATE receipt SET status='InHandover' WHERE id=?", (rid,))
H2 = ins("cash_handover", id=uid(), tenant_id=T, handover_no="H-2627-0002", salesman_id=sales, business_date="2026-11-12")
fails("one receipt in two live handovers",
      lambda: ins("cash_handover_receipt", tenant_id=T, handover_id=H2, receipt_id=rcpts[0]))
check("counted (₹)", one("SELECT counted_paise FROM cash_handover WHERE id=?", H) // 100, 34172)
check("difference (paise, − is short)", one("SELECT difference_paise FROM cash_handover WHERE id=?", H), -600)
check("nothing left to hand over", db.execute("SELECT COUNT(*) FROM v_cash_to_hand_over WHERE salesman_id=? AND expected_paise>0",
                                              (sales,)).fetchone()[0], 0)
fails("approve without a reviewer",
      lambda: db.execute("UPDATE cash_handover SET status='Approved' WHERE id=?", (H,)))

print("4. owner approves: clear receipts, post to the shop ledger, record the ₹6 shortage")
ins("cash_shortage", id=uid(), tenant_id=T, handover_id=H, salesman_id=sales, amount_paise=600)
db.execute("UPDATE cash_handover SET status='Approved', reviewed_by=?, reviewed_at='2026-11-12T18:00:00Z', reason='₹6 short' WHERE id=?",
           (owner, H))
for rid in rcpts:
    row = db.execute("SELECT retailer_id, amount_paise FROM receipt WHERE id=?", (rid,)).fetchone()
    inv = one("SELECT invoice_id FROM receipt_allocation WHERE receipt_id=?", rid)
    db.execute("UPDATE receipt SET status='Cleared', cleared_at='2026-11-12T18:00:00Z', cleared_by=? WHERE id=?", (owner, rid))
    db.execute("UPDATE receipt_allocation SET status='Posted' WHERE receipt_id=?", (rid,))
    ins("ar_entry", id=uid(), tenant_id=T, retailer_id=row[0], invoice_id=inv, entry_date="2026-11-12", entry_type="Receipt",
        amount_paise=-row[1], source_type="receipt", source_id=rid, posting_key=f"receipt:{rid}:cleared", posted_by=owner,
        posted_at="2026-11-12T18:00:00Z")
check("all eleven shops now owe (₹)", one("SELECT SUM(balance_paise) FROM v_retailer_balance WHERE retailer_id IN (%s)" % ",".join("?" * 11), *shops), 0)
check("handover unexplained (paise)", one("SELECT unexplained_paise FROM v_handover_summary WHERE handover_id=?", H), -600)
fails("posting the same receipt to the ledger twice",
      lambda: ins("ar_entry", id=uid(), tenant_id=T, retailer_id=shops[0], invoice_id=bills[0], entry_date="2026-11-12",
                  entry_type="Receipt", amount_paise=-rupees(1376), source_type="receipt", source_id=rcpts[0],
                  posting_key=f"receipt:{rcpts[0]}:cleared", posted_by=owner, posted_at="x"))
fails("editing a ledger row", lambda: db.execute("UPDATE ar_entry SET amount_paise=1 WHERE retailer_id=?", (shops[0],)))
fails("deleting a ledger row", lambda: db.execute("DELETE FROM ar_entry WHERE retailer_id=?", (shops[0],)))

# ---------------------------------------------------------------- UPI
print("5. UPI stays pending until verified")
check("UPI shop still owes (₹)", one("SELECT balance_paise FROM v_retailer_balance WHERE retailer_id=?", upi_shop) // 100, 3528)
check("and shows pending (₹)", one("SELECT pending_paise FROM v_retailer_balance WHERE retailer_id=?", upi_shop) // 100, 3528)
bt = ins("bank_account", id=uid(), tenant_id=T, label="Current A/c", bank_name="Sample Bank", account_last4="1234")
txn = ins("bank_transaction", id=uid(), tenant_id=T, bank_account_id=bt, txn_date="2026-11-12", direction="Credit",
          amount_paise=rupees(3528), reference="UTR0001")
db.execute("UPDATE upi_detail SET verification='Verified', bank_txn_id=?, verified_by=?, verified_at='2026-11-13T10:00:00Z' WHERE receipt_id=?",
           (txn, owner, upi_r))
db.execute("UPDATE receipt SET status='Cleared', cleared_at='2026-11-13T10:00:00Z', cleared_by=? WHERE id=?", (owner, upi_r))
ins("ar_entry", id=uid(), tenant_id=T, retailer_id=upi_shop, invoice_id=upi_bill, entry_date="2026-11-13", entry_type="Receipt",
    amount_paise=-rupees(3528), source_type="receipt", source_id=upi_r, posting_key=f"receipt:{upi_r}:cleared", posted_by=owner,
    posted_at="2026-11-13T10:00:00Z")
check("after bank match the shop owes (₹)", one("SELECT balance_paise FROM v_retailer_balance WHERE retailer_id=?", upi_shop), 0)
fails("same UTR used for two receipts",
      lambda: (ins("receipt", id=(r2 := uid()), tenant_id=T, retailer_id=upi_shop, collected_by=sales, business_date="2026-11-13",
                   captured_at="x", amount_paise=100, mode="Upi", client_op_id="op-upi2"),
               ins("upi_detail", id=uid(), tenant_id=T, receipt_id=r2, utr="UTR0001")))

# ---------------------------------------------------------------- HC
print("6. earlier collection (HC) counts only after the owner accepts")
hc_bill = ins("sales_invoice", id=uid(), tenant_id=T, fiscal_year="2026-27", bill_no="7001", retailer_id=shops[0],
              bill_date="2026-11-05", due_date="2026-11-20", taxable_paise=rupees(6679), tax_paise=0, created_by=owner)
hc = ins("earlier_collection", id=uid(), tenant_id=T, retailer_id=shops[0], invoice_id=hc_bill, amount_paise=rupees(3000), created_by=sales)
fails("accept HC without approver and reason",
      lambda: db.execute("UPDATE earlier_collection SET status='Accepted' WHERE id=?", (hc,)))
db.execute("UPDATE earlier_collection SET status='Accepted', decided_by=?, decided_at='x', decision_reason='Receipt book seen' WHERE id=?", (owner, hc))
check("HC accepted", one("SELECT status FROM earlier_collection WHERE id=?", hc), "Accepted")

# ---------------------------------------------------------------- stock
print("7. supplier bill, GRN and stock")
sup = ins("supplier", id=uid(), tenant_id=T, code="PA", name="Supplier A")
wh = ins("warehouse", id=uid(), tenant_id=T, name="Main", is_default=1)
prod = ins("product", id=uid(), tenant_id=T, sku_code="P1", name="Item 1", hsn="19059020", mrp_paise=4500, gst_rate_bp=500)
batch = ins("stock_batch", id=uid(), tenant_id=T, product_id=prod, batch_no="B1", expiry_date="2028-09-30")
pi = ins("purchase_invoice", id=uid(), tenant_id=T, supplier_id=sup, invoice_no="A000770", invoice_date="2026-11-02",
         taxable_paise=5521574, tax_paise=276082, round_off_paise=44, printed_total_paise=5797700, entered_by=owner)
check("purchase invoice total computed (₹)", one("SELECT total_paise FROM purchase_invoice WHERE id=?", pi) / 100, 57977.0)
check("approving the bill adds no stock", one("SELECT COUNT(*) FROM stock_movement"), 0)
fails("same supplier bill entered twice",
      lambda: ins("purchase_invoice", id=uid(), tenant_id=T, supplier_id=sup, invoice_no="A000770", invoice_date="2026-11-02",
                  taxable_paise=1, tax_paise=0, printed_total_paise=1, entered_by=owner))
pil = ins("purchase_invoice_line", id=uid(), tenant_id=T, invoice_id=pi, line_no=1, supplier_desc="ITEM 1", qty_pcs=120,
          rate_paise=4000, gst_rate_bp=500, taxable_paise=480000, tax_paise=24000)
grn = ins("goods_receipt", id=uid(), tenant_id=T, grn_no="G-1", invoice_id=pi, warehouse_id=wh, received_by=owner,
          received_at="2026-11-03T10:00:00Z", status="Posted")
ins("goods_receipt_line", id=uid(), tenant_id=T, grn_id=grn, invoice_line_id=pil, product_id=prod, batch_id=batch,
    accepted_pcs=115, short_pcs=5)
ins("stock_movement", id=uid(), tenant_id=T, warehouse_id=wh, product_id=prod, batch_id=batch, bucket="Saleable",
    movement_type="GRN", qty_delta_pcs=115, source_type="goods_receipt", source_id=grn, posting_key=f"grn:{grn}:{pil}",
    event_at="2026-11-03T10:00:00Z", posted_by=owner)
check("stock after counted GRN (pcs; 5 short are not stock)", one("SELECT qty_pcs FROM v_stock_on_hand WHERE product_id=?", prod), 115)
ins("ap_entry", id=uid(), tenant_id=T, supplier_id=sup, invoice_id=pi, entry_date="2026-11-03", entry_type="Invoice",
    amount_paise=5797700, source_type="purchase_invoice", source_id=pi, posting_key=f"pinv:{pi}", posted_by=owner, posted_at="x")
check("we owe the supplier (₹)", one("SELECT payable_paise FROM v_supplier_balance WHERE supplier_id=?", sup) / 100, 57977.0)
fails("editing the stock journal", lambda: db.execute("UPDATE stock_movement SET qty_delta_pcs=1"))

# ---------------------------------------------------------------- visits
print("8. one shop, one day: orders, bill, delivery and money grouped together")
shop = shops[1]
v = ins("retailer_visit", id=uid(), tenant_id=T, retailer_id=shop, visit_date="2026-11-14", beat_id=beat, assigned_to=sales, seq=1)
fails("two visits for the same shop on the same day",
      lambda: ins("retailer_visit", id=uid(), tenant_id=T, retailer_id=shop, visit_date="2026-11-14"))
o1 = ins("sales_order", id=uid(), tenant_id=T, order_no="O-1", retailer_id=shop, visit_id=v, order_date="2026-11-13",
         delivery_date="2026-11-14", channel="WhatsApp", taken_by=owner)
o2 = ins("sales_order", id=uid(), tenant_id=T, order_no="O-2", retailer_id=shop, visit_id=v, order_date="2026-11-14",
         delivery_date="2026-11-14", channel="Salesman", taken_by=sales)
ins("sales_order_line", id=uid(), tenant_id=T, order_id=o1, line_no=1, product_id=prod, qty_pcs=24, rate_paise=4000)
ins("sales_order_line", id=uid(), tenant_id=T, order_id=o2, line_no=1, product_id=prod, qty_pcs=12, rate_paise=4000)
fails("picking more than ordered",
      lambda: ins("sales_order_line", id=uid(), tenant_id=T, order_id=o2, line_no=2, product_id=prod, qty_pcs=5, picked_pcs=6, rate_paise=1))
db.execute("UPDATE sales_order SET status='Confirmed' WHERE visit_id=?", (v,))
check("two orders, one pick row for the shop (pcs)", one("SELECT to_pick_pcs FROM v_pick_list WHERE visit_id=?", v), 36)
check("ordered value for the shop-day (₹)", one("SELECT ordered_paise FROM v_visit_summary WHERE visit_id=?", v) // 100, 1440)
inv = ins("sales_invoice", id=uid(), tenant_id=T, fiscal_year="2026-27", bill_no="8001", retailer_id=shop, visit_id=v,
          bill_date="2026-11-14", due_date="2026-11-29", taxable_paise=144000, tax_paise=7200, created_by=owner)
ins("ar_entry", id=uid(), tenant_id=T, retailer_id=shop, invoice_id=inv, entry_date="2026-11-14", entry_type="Invoice",
    amount_paise=151200, source_type="sales_invoice", source_id=inv, posting_key=f"invoice:{inv}", posted_by=owner, posted_at="x")
dl = ins("delivery", id=uid(), tenant_id=T, delivery_date="2026-11-14", beat_id=beat, driver_id=sales)
st = ins("delivery_stop", id=uid(), tenant_id=T, delivery_id=dl, visit_id=v, retailer_id=shop, seq=1, status="Delivered",
         delivered_at="2026-11-14T11:00:00Z")
fails("same shop twice on one delivery run",
      lambda: ins("delivery_stop", id=uid(), tenant_id=T, delivery_id=dl, visit_id=v, retailer_id=shop, seq=2))
ins("receipt", id=uid(), tenant_id=T, retailer_id=shop, collected_by=sales, visit_id=v, business_date="2026-11-14",
    captured_at="2026-11-14T11:05:00Z", amount_paise=50000, mode="Cash", client_op_id="op-visit-1")
row = db.execute("SELECT order_count, billed_paise, collected_paise, cleared_paise, shop_balance_paise FROM v_visit_summary WHERE visit_id=?", (v,)).fetchone()
check("shop-day summary (orders, billed, collected, cleared, owes) in paise", row, (2, 151200, 50000, 0, 151200))
ins("order_inbox", id=uid(), tenant_id=T, retailer_id=shop, channel="WhatsApp", voice_key="blob/voice1.ogg")
check("a WhatsApp voice note waits for staff", one("SELECT COUNT(*) FROM order_inbox WHERE status='New'"), 1)
fails("a collection-sheet document (no longer read by OCR)",
      lambda: ins("document", id=uid(), tenant_id=T, doc_type="CollectionSheet", blob_key="b", sha256="a" * 64, mime_type="image/jpeg", uploaded_by=owner))
ins("document", id=uid(), tenant_id=T, doc_type="SupplierInvoice", blob_key="b", sha256="b" * 64, mime_type="image/jpeg", uploaded_by=owner)
check("a supplier invoice may be uploaded for OCR", 1, 1)

# ---------------------------------------------------------------- SaaS
print("9. subscriptions, roles, reports")
plan = ins("plan", id=uid(), code="GROWTH", name="Growth", monthly_paise=0, yearly_paise=0, max_users=20, max_retailers=1000,
           max_ocr_pages_month=200, max_whatsapp_month=2000, features_json='{"reports":true}')
sub = ins("subscription", id=uid(), tenant_id=T, plan_id=plan, seats=20, period_start="2026-11-01", status="Active")
fails("a second live subscription for the same trader",
      lambda: ins("subscription", id=uid(), tenant_id=T, plan_id=plan, seats=5, period_start="2026-12-01", status="Trial"))
ins("subscription", id=uid(), tenant_id=T, plan_id=plan, seats=5, period_start="2026-01-01", status="Cancelled")
check("a cancelled old subscription may coexist", 1, 1)
ins("subscription_invoice", id=uid(), tenant_id=T, invoice_no="S-1", subscription_id=sub, period_start="2026-11-01",
    period_end="2026-11-30", amount_paise=100000, gst_paise=18000)
check("subscription invoice total (paise)", one("SELECT total_paise FROM subscription_invoice WHERE invoice_no='S-1'"), 118000)
ins("usage_counter", id=uid(), tenant_id=T, period="2026-11", metric="OcrPages", value_count=3)
fails("two OCR counters for one month",
      lambda: ins("usage_counter", id=uid(), tenant_id=T, period="2026-11", metric="OcrPages", value_count=1))
fails("a subscription pointing at a missing plan",
      lambda: ins("subscription", id=uid(), tenant_id=T2, plan_id=uid(), seats=1, period_start="2026-11-01"))
ins("platform_user", id=uid(), login_phone="9111111111", display_name="Support A", role="Support")
aud = ins("app_user", id=uid(), tenant_id=T, login_id="auditor", login_phone="9000000009", display_name="CA Auditor")
ins("user_role", tenant_id=T, user_id=aud, role="Auditor")
fails("a made-up role", lambda: ins("user_role", tenant_id=T, user_id=aud, role="Hacker"))
ins("role_permission", tenant_id=T, role="Salesman", permission_code="collection.create", allowed=1)
ins("report_definition", id=uid(), code="DUES_AGEING", name="Dues ageing", category="Dues", default_roles="Owner,Manager,Accounts")
sr = ins("saved_report", id=uid(), tenant_id=T, owner_user_id=owner, report_code="DUES_AGEING", name="Bommidi over 30 days",
         filter_json='{"beat":"BOM","min_days":30}', is_shared=1)
ins("report_schedule", id=uid(), tenant_id=T, saved_report_id=sr, frequency="Daily", send_at="08:00", channel="WhatsApp", to_user_id=owner)
ins("report_export", id=uid(), tenant_id=T, user_id=owner, report_code="DUES_AGEING", format="XLSX", row_count=42)
fails("saved report with invalid filter JSON",
      lambda: ins("saved_report", id=uid(), tenant_id=T, owner_user_id=owner, report_code="X", name="x", filter_json="{bad"))
ins("retailer_access", id=uid(), tenant_id=T, retailer_id=shops[0], phone="9222222222")
fails("same shop phone signed in twice", lambda: ins("retailer_access", id=uid(), tenant_id=T, retailer_id=shops[1], phone="9222222222"))

# ---------------------------------------------------------------- audit
print("10. audit")
ins("audit_event", id=uid(), tenant_id=T, actor_user_id=owner, actor_role="Owner", action="cash.approved",
    entity_type="cash_handover", entity_id=H, old_json='{"status":"Submitted"}', new_json='{"status":"Approved"}')
fails("deleting an audit row", lambda: db.execute("DELETE FROM audit_event"))
fails("audit row with invalid JSON",
      lambda: ins("audit_event", id=uid(), tenant_id=T, action="x", entity_type="x", old_json="{not json"))

print(f"\n{passed} checks passed")
