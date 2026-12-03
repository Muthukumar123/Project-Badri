# Badri TradeFlow — database model v3

Source of truth: `db/model.txt`. Generate everything with `python3 db/generate.py`; prove it with `python3 db/test_model.py`.

| File | What it is |
|---|---|
| `db/model.txt` | The model in a small readable format (83 tables) |
| `db/schema.sqlite.sql` | Generated schema for local development and tests (executed and tested) |
| `db/schema.azuresql.sql` | Generated T-SQL for Azure SQL (**not yet run on a live server**) |
| `db/CATALOGUE.md` | Every table and column with a one-line purpose |
| `db/ERD.md` | Relationship diagrams, one per area |
| `db/test_model.py` | A full scripted day; 56 checks |

## Changes in v3.1 (from the 29 Nov requirements)

- **Retailer visit** (`retailer_visit`): one shop on one day; orders, bills, delivery stops and receipts carry its id, so everything is grouped by shop. View `v_visit_summary`.
- **Order inbox and channels:** WhatsApp text or voice, phone, shop link, salesman, office. View `v_pick_list` groups what to pick by shop and product.
- **Online only:** offline receipt-number blocks removed. **OCR only for supplier invoices:** collection and delivery sheet documents, paper marks and sheet templates removed; supplier-invoice lines carry match status and confidence.
- **More roles:** Manager, Cashier, Purchase, Packer, Auditor, plus platform staff and a shop-owner sign-in. `role_permission` makes permissions editable.
- **Low-literacy support:** `app_user.ui_mode` (Simple or Standard), `photo_key` for users and shops, `retailer.landmark`.
- **Reports:** `report_definition`, `saved_report`, `report_schedule`, `report_export`; `retailer.search_text` for type-ahead.
- **SaaS:** `plan`, `subscription` (one live per trader), `subscription_invoice`, `usage_counter`, `support_access_grant`, tenant district and onboarding status.

## Design rules

1. **Tenant safety in the database.** Every table has `tenant_id`. Every foreign key is `(tenant_id, x_id)`, so a receipt in tenant A can never point at a shop in tenant B (tested).
2. **Money is paise (BIGINT); stock is pieces (BIGINT); tax is basis points.** No decimals, so totals are exact on SQLite and Azure SQL and server-side sums work.
3. **Captured is not cleared.** `receipt` records what was taken. Only when it is *Cleared* does an `ar_entry` row reduce what the shop owes.
4. **Journals never change.** `ar_entry`, `ap_entry`, `stock_movement`, `audit_event` reject update and delete. A mistake is fixed by a reversal row. A unique `posting_key` stops the same event posting twice.
5. **Balances are sums, never stored.** Views: `v_retailer_balance`, `v_invoice_balance`, `v_cash_to_hand_over`, `v_handover_summary`, `v_visit_summary`, `v_pick_list`, `v_stock_on_hand`, `v_supplier_balance`.
6. **State is an enum with a CHECK,** and rules that must hold are constraints: cleared needs a cleared time, an approved handover needs a reviewer, an accepted HC needs an approver and reason, a receipt is in only one live handover.
7. **Online-only, double-tap safe.** `client_op_id` (one per receipt form) makes a retry harmless; receipt numbers come from `number_series` on the server at the moment of saving.

## Areas

| Area | Tables |
|---|---|
| A Platform, identity, settings | tenant, **plan, platform_user, subscription, subscription_invoice, usage_counter, support_access_grant**, app_user, user_role, **role_permission**, device, tenant_policy, number_series |
| B Masters | beat, beat_staff, retailer, **retailer_access**, retailer_alias, supplier, warehouse, bank_account, product, product_pack, product_alias, tax_rate_history, stock_batch |
| C Documents (supplier-invoice OCR and proof photos only) | document, document_page, document_extraction, document_issue, claimed_total |
| D Sales and delivery | **retailer_visit**, **order_inbox**, sales_order(+line), sales_invoice(+line), delivery, delivery_stop(+line), sales_return(+line), credit_note |
| E Collections and cash | receipt, receipt_allocation, upi_detail, cheque_detail, bank_transaction, cash_handover, cash_handover_receipt, cash_denomination, cash_adjustment, cash_shortage, cash_deposit, cash_deposit_handover, earlier_collection, retailer_dispute, approval_request, day_close |
| F Retailer ledger | ar_entry |
| G Purchase and stock | purchase_order(+line), purchase_invoice(+line, note), goods_receipt(+line), stock_movement, stock_count(+line), stock_reservation, ap_entry, supplier_payment(+allocation), supplier_claim |
| H Cross-cutting | audit_event, idempotency_record, **report_definition, saved_report, report_schedule, report_export**, outbox_event, notification |

## What changed from the current code

| Current (`Domain.cs`) | New | Why |
|---|---|---|
| `Retailer.Beat` free text | `beat` + `retailer.beat_id`, `beat_staff` | Beat-level access, route order, no spelling drift |
| `Retailer.UnspecifiedOpeningDue` | An `OpeningBalance` invoice and ledger row, owner-approved | Auditable, reducible by receipts |
| `RetailerBill` | `sales_invoice` (+ lines), unique per financial year | Bill numbers repeat each year |
| `Collection` + `PaymentState` | `receipt` + `receipt_allocation` + `upi_detail` / `cheque_detail` | Mode details, part payments across bills, cancel and reverse |
| `Collection.CollectedBy` string | `collected_by` → `app_user` | Real people |
| `IdempotencyKey` + `Fingerprint` | `client_op_id` + `idempotency_record.request_hash` | Retry returns the same answer |
| `CashHandover.ReceiptIdsJson`, no notes saved | `cash_handover_receipt`, `cash_denomination`, `cash_adjustment`, `cash_shortage`, `cash_deposit` | Notes saved, one handover per receipt, shortage owned, cash reaches the bank |
| One handover per salesman per day | Many, numbered | Late collections, second beat, recount |
| `EarlierCollection` string status | Enum status; accept posts a ledger row | HC counts only once accepted |
| Dues computed in the API | Ledger sum (`ar_entry`) via views | One source of truth |
| `DocumentDraft` metadata only | `document` (supplier invoices and proof photos only) with blob key and hash, pages, extraction, issues, claimed totals | The upload pipeline |
| `AuditEvent` (action + id) | `audit_event` with before/after, role, device, reason | Real audit |
| — | `app_user`, `user_role`, `device`, `approval_request`, `day_close`, `bank_transaction` | Sign-in, approvals, close, UPI matching |
| — | Products, purchase, GRN, stock, payables, delivery, returns, credit notes | R2–R3 workflows |

**Data migration:** the current database holds only developer test data, so recreate it rather than migrate. The mapping above is for the code.

## Posting recipes (the rules the API must follow)

| Event | Writes |
|---|---|
| Bill issued or opening bill approved | `ar_entry` debit, key `invoice:<id>` |
| Cash handover approved | each receipt → Cleared; `ar_entry` credit per allocation, key `receipt:<id>:cleared`; `cash_shortage` if difference ≠ 0 |
| UPI or bank matched to a bank credit | receipt → Cleared; same ledger row |
| Cheque cleared | receipt → Cleared; same ledger row. Bounce after clearing: `ChequeBounce` debit |
| HC accepted | `ar_entry` credit type `EarlierCollection`, key `hc:<id>` |
| Credit note applied | `ar_entry` credit, key `cn:<id>` |
| Receipt reversed | `ar_entry` reversal row pointing at the original |
| Supplier bill approved | `ap_entry` payable only; **no stock** |
| GRN posted | `stock_movement` for accepted pieces; short and damaged go to their own bucket or a supplier claim |
| Supplier payment paid | `ap_entry` payment (negative) |

## Known limits

- Azure SQL script is generated from the same model but untested on a live server; run it on a scratch database and the same `test_model` scenario before use.
- Row-level security for Azure SQL, EF Core mappings and migrations are not written yet.
- Retention rules and GST reporting views need the accountant's input.
