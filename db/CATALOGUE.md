# Data model v3 — table catalogue

_Generated from `db/model.txt`. Every table also has `id`, `tenant_id` and `created_at` unless noted. Money is paise (BIGINT), quantity is pieces, tax is basis points._


## A. Platform, identity, settings

### `tenant` _(notenant)_
One trader business (a SaaS customer)

| Column | Type | Notes |
|---|---|---|
| name | text(120) |  |
| legal_name | text(200) | optional |
| gstin | text(15) | optional |
| state_code | text(2) | default '33' |
| default_language | ta / en | default 'ta' |
| timezone | text(40) | default 'Asia/Kolkata' |
| district | text(60) | optional |
| address | text(300) | optional |
| bank_name | text(80) | optional |
| bank_account | text(30) | optional |
| ifsc | text(11) | optional |
| owner_phone | text(15) | optional |
| onboarding_status | Signup / Setup / Live / Churned | default 'Signup' |
| status | Active / Suspended / Closed | default 'Active' |

### `plan` _(notenant)_
A subscription plan the SaaS operator sells (limits and features)

| Column | Type | Notes |
|---|---|---|
| code | text(30) |  |
| name | text(60) |  |
| name_ta | text(60) | optional |
| monthly_paise | money | >=0 |
| yearly_paise | money | >=0 |
| max_users | int | >0 |
| max_retailers | int | >0 |
| max_ocr_pages_month | int | >=0 |
| max_whatsapp_month | int | >=0 |
| features_json | json |  |
| is_active | bool | default 1 |

### `platform_user` _(notenant)_
Staff of the SaaS operator (not a trader's staff)

| Column | Type | Notes |
|---|---|---|
| login_phone | text(15) |  |
| display_name | text(100) |  |
| role | PlatformAdmin / Support / Billing / SalesPartner |  |
| status | Active / Disabled | default 'Active' |

### `subscription`
A trader's plan. Only one live subscription per tenant

| Column | Type | Notes |
|---|---|---|
| plan_id | → plan |  |
| billing_cycle | Monthly / Yearly | default 'Monthly' |
| status | Trial / Active / PastDue / Suspended / Cancelled | default 'Trial' |
| seats | int | >0 |
| period_start | date |  |
| period_end | date | optional |
| trial_ends_at | date | optional |
| grace_until | date | optional |
| auto_renew | bool | default 1 |
| mandate_ref | text(80) | optional |
| external_ref | text(80) | optional |
| _uniqueif_ | tenant_id | status IN ('Trial','Active','PastDue') | |

### `subscription_invoice`
What we bill a trader for the subscription (GST invoice)

| Column | Type | Notes |
|---|---|---|
| invoice_no | text(30) |  |
| subscription_id | → subscription |  |
| period_start | date |  |
| period_end | date |  |
| amount_paise | money | >=0 |
| gst_paise | money | >=0 |
| total_paise | money | = amount_paise + gst_paise |
| status | Due / Paid / Failed / Void | default 'Due' |
| paid_at | ts | optional |
| payment_ref | text(80) | optional |
| _unique_ | tenant_id, invoice_no | |

### `usage_counter`
Metered usage per month, checked against plan limits

| Column | Type | Notes |
|---|---|---|
| period | text(7) |  |
| metric | ActiveUsers / Retailers / OcrPages / WhatsAppMessages / Invoices / Receipts |  |
| value_count | bigint | default 0 |
| _unique_ | tenant_id, period, metric | |

### `support_access_grant`
A trader owner lets the operator's support staff look at their data for a limited time

| Column | Type | Notes |
|---|---|---|
| platform_user_id | → platform_user |  |
| granted_by | → app_user |  |
| reason | text(300) |  |
| expires_at | ts |  |
| revoked_at | ts | optional |

### `app_user`
A person who signs in: owner, accounts, salesman, warehouse, driver

| Column | Type | Notes |
|---|---|---|
| login_id | text(40) |  |
| login_phone | text(15) |  |
| display_name | text(100) |  |
| display_name_ta | text(100) | optional |
| preferred_language | ta / en | default 'ta' |
| ui_mode | Simple / Standard | default 'Standard' |
| photo_key | text(300) | optional |
| external_subject | text(200) | optional |
| pin_hash | text(200) | optional |
| failed_pin_count | int | default 0 |
| locked_until | ts | optional |
| status | Active / Disabled | default 'Active' |
| must_change_password | bool | default 0 |
| last_login_at | ts | optional |
| _unique_ | tenant_id, login_phone | |
| _unique_ | tenant_id, login_id | |
| _uniqueif_ | tenant_id, external_subject | external_subject IS NOT NULL | |

### `user_role` _(noid)_
Which roles a user holds (one person can hold several)

| Column | Type | Notes |
|---|---|---|
| user_id | → app_user |  |
| role | Owner / Manager / Accounts / Cashier / Purchase / Warehouse / Packer / Salesman / Delivery / Supervisor / Auditor |  |
| _pk_ | user_id, role | |

### `role_permission` _(noid)_
What each role may do in this business (owner can adjust). Defaults ship with the product

| Column | Type | Notes |
|---|---|---|
| role | Owner / Manager / Accounts / Cashier / Purchase / Warehouse / Packer / Salesman / Delivery / Supervisor / Auditor |  |
| permission_code | text(60) |  |
| allowed | bool | default 1 |
| _pk_ | tenant_id, role, permission_code | |

### `device`
A phone or browser a user signs in on; can be revoked if lost

| Column | Type | Notes |
|---|---|---|
| user_id | → app_user |  |
| label | text(60) |  |
| platform | Android / iOS / Web | default 'Android' |
| push_token | text(300) | optional |
| last_seen_at | ts | optional |
| status | Active / Revoked | default 'Active' |

### `tenant_policy` _(noid)_
Owner-approved business rules (cash tolerance, posting policy, ...)

| Column | Type | Notes |
|---|---|---|
| policy_key | text(60) |  |
| policy_value | text(300) |  |
| _pk_ | tenant_id, policy_key | |

### `number_series`
Gap-free numbering per tenant, series and financial year

| Column | Type | Notes |
|---|---|---|
| series_code | RECEIPT / INVOICE / ORDER / HANDOVER / GRN / CREDITNOTE / PAYMENT / DEPOSIT / PO / SUPPAY / PRETURN |  |
| fiscal_year | text(7) |  |
| prefix | text(10) |  |
| next_no | bigint | default 1 |
| _unique_ | tenant_id, series_code, fiscal_year | |


## B. Masters

### `beat`
A route (e.g. Bommidi, GK Road, B.Mallapuram weekly Monday)

| Column | Type | Notes |
|---|---|---|
| code | text(30) |  |
| name | text(100) |  |
| name_ta | text(100) | optional |
| weekday | int | optional |
| is_active | bool | default 1 |
| _check_ | weekday IS NULL OR (weekday BETWEEN 0 AND 6) | |
| _unique_ | tenant_id, code | |

### `beat_staff`
Who may work a beat. The API checks this on every call

| Column | Type | Notes |
|---|---|---|
| beat_id | → beat |  |
| user_id | → app_user |  |
| duty | Salesman / Delivery |  |
| valid_from | date |  |
| valid_to | date | optional |
| _unique_ | tenant_id, beat_id, user_id, duty, valid_from | |

### `retailer`
A shop that buys on credit

| Column | Type | Notes |
|---|---|---|
| code | text(30) |  |
| name | text(150) |  |
| name_ta | text(150) | optional |
| owner_name | text(100) | optional |
| phone | text(15) | optional |
| whatsapp_phone | text(15) | optional |
| address | text(300) | optional |
| village | text(100) | optional |
| pincode | text(6) | optional |
| gstin | text(15) | optional |
| beat_id | → beat | optional |
| beat_seq | int | optional |
| credit_limit_paise | money | default 0 |
| credit_days | int | default 0 |
| photo_key | text(300) | optional |
| landmark | text(200) | optional |
| status | Active / Blocked / Closed | default 'Active' |
| latitude | real | optional |
| longitude | real | optional |
| note | text(500) | optional |
| search_text | text(400) | optional |
| _unique_ | tenant_id, code | |

### `retailer_access`
A shop owner's own sign-in (WhatsApp link or phone code) to see bills, pay, re-order

| Column | Type | Notes |
|---|---|---|
| retailer_id | → retailer |  |
| phone | text(15) |  |
| token_hash | text(100) | optional |
| expires_at | ts | optional |
| last_used_at | ts | optional |
| failed_count | int | default 0 |
| locked_until | ts | optional |
| status | Active / Revoked | default 'Active' |
| _unique_ | tenant_id, phone | |

### `retailer_alias`
Spellings seen on paper (Sakthi (+), RM, S/M) so scans match the right shop

| Column | Type | Notes |
|---|---|---|
| retailer_id | → retailer |  |
| alias_text | text(150) |  |
| alias_norm | text(150) |  |
| _unique_ | tenant_id, alias_norm | |

### `supplier`
A company we buy from

| Column | Type | Notes |
|---|---|---|
| code | text(30) |  |
| name | text(150) |  |
| gstin | text(15) | optional |
| phone | text(15) | optional |
| address | text(300) | optional |
| payment_terms_days | int | default 0 |
| bank_name | text(80) | optional |
| ifsc | text(11) | optional |
| account_last4 | text(4) | optional |
| status | Active / Blocked | default 'Active' |
| _unique_ | tenant_id, code | |

### `warehouse`
A stock location

| Column | Type | Notes |
|---|---|---|
| name | text(100) |  |
| is_default | bool | default 0 |

### `bank_account`
The business's own account where UPI, bank and cash deposits land

| Column | Type | Notes |
|---|---|---|
| label | text(60) |  |
| bank_name | text(80) |  |
| account_last4 | text(4) |  |
| ifsc | text(11) | optional |
| upi_id | text(80) | optional |
| purpose | Collections / Payments / Both | default 'Both' |
| is_active | bool | default 1 |

### `product`
A saleable item (SKU)

| Column | Type | Notes |
|---|---|---|
| sku_code | text(40) |  |
| barcode | text(40) | optional |
| name | text(200) |  |
| name_ta | text(200) | optional |
| brand | text(80) | optional |
| hsn | text(8) |  |
| base_uom | text(10) | default 'PCS' |
| mrp_paise | money | >=0 |
| gst_rate_bp | int | >=0 |
| is_active | bool | default 1 |
| _unique_ | tenant_id, sku_code | |

### `product_pack`
Case/box sizes in pieces

| Column | Type | Notes |
|---|---|---|
| product_id | → product |  |
| pack_name | text(20) |  |
| pcs_per_pack | int | >0 |
| _unique_ | tenant_id, product_id, pack_name | |

### `product_alias`
Supplier invoice wording mapped to our product

| Column | Type | Notes |
|---|---|---|
| product_id | → product |  |
| supplier_id | → supplier | optional |
| alias_text | text(250) |  |

### `tax_rate_history`
GST rate by effective date

| Column | Type | Notes |
|---|---|---|
| product_id | → product |  |
| rate_bp | int | >=0 |
| valid_from | date |  |
| _unique_ | tenant_id, product_id, valid_from | |

### `stock_batch`
Batch and expiry of a product

| Column | Type | Notes |
|---|---|---|
| product_id | → product |  |
| batch_no | text(40) |  |
| mfg_date | date | optional |
| expiry_date | date | optional |
| _unique_ | tenant_id, product_id, batch_no | |


## C. Paper and photo documents

### `document`
An uploaded file: a wholesale (supplier) invoice for OCR, or a proof photo

| Column | Type | Notes |
|---|---|---|
| doc_type | SupplierInvoice / ProofPhoto / UpiScreenshot / ChequePhoto / Other |  |
| status | Uploaded / Extracting / NeedsReview / Verified / Rejected / Duplicate | default 'Uploaded' |
| blob_key | text(300) |  |
| sha256 | text(64) |  |
| mime_type | text(60) |  |
| page_count | int | default 1 |
| source_channel | App / WhatsApp / Email / Scanner | default 'App' |
| uploaded_by | → app_user |  |
| verified_by | → app_user | optional |
| verified_at | ts | optional |
| reject_reason | text(300) | optional |
| _unique_ | tenant_id, sha256 | |

### `document_page`
One page image with its rotation

| Column | Type | Notes |
|---|---|---|
| document_id | → document |  |
| page_no | int | >0 |
| blob_key | text(300) |  |
| rotation_deg | int | default 0 |
| _unique_ | tenant_id, document_id, page_no | |

### `document_extraction`
What OCR or e-invoice parsing read (raw, never posted directly)

| Column | Type | Notes |
|---|---|---|
| document_id | → document |  |
| engine | text(40) |  |
| extracted_json | json |  |
| confidence | int | optional |

### `document_issue`
Problems found on a document that a person must resolve

| Column | Type | Notes |
|---|---|---|
| document_id | → document |  |
| severity | Info / Warning / Blocker |  |
| code | text(40) |  |
| message | text(300) |  |
| resolved_by | → app_user | optional |
| resolved_at | ts | optional |
| resolution_note | text(300) | optional |

### `claimed_total`
The printed total on a supplier invoice versus what the system adds up

| Column | Type | Notes |
|---|---|---|
| document_id | → document |  |
| label | text(60) |  |
| claimed_paise | money |  |
| computed_paise | money |  |
| difference_paise | money | = claimed_paise - computed_paise |
| resolution | Open / AcceptedComputed / AcceptedClaimed / Corrected | default 'Open' |
| resolved_by | → app_user | optional |
| resolution_note | text(300) | optional |


## D. Sales: orders, bills, delivery

### `retailer_visit`
One shop on one day. Orders, bills, delivery and money for that shop and day hang off it

| Column | Type | Notes |
|---|---|---|
| retailer_id | → retailer |  |
| visit_date | date |  |
| beat_id | → beat | optional |
| assigned_to | → app_user | optional |
| seq | int | optional |
| status | Planned / InProgress / Done / ShopClosed / Skipped | default 'Planned' |
| note | text(300) | optional |
| _unique_ | tenant_id, retailer_id, visit_date | |

### `order_inbox`
A raw request (WhatsApp text, voice note, phone call) waiting for staff to turn into an order

| Column | Type | Notes |
|---|---|---|
| retailer_id | → retailer | optional |
| channel | WhatsApp / Phone / RetailerLink / Office |  |
| raw_text | text(1000) | optional |
| voice_key | text(300) | optional |
| from_phone | text(15) | optional |
| status | New / Converted / Dismissed | default 'New' |
| converted_order_id | id | optional |
| handled_by | → app_user | optional |

### `sales_order`
What a shop asked for. Several orders for the same shop and day group under one visit

| Column | Type | Notes |
|---|---|---|
| order_no | text(30) |  |
| retailer_id | → retailer |  |
| visit_id | → retailer_visit | optional |
| beat_id | → beat | optional |
| order_date | date |  |
| delivery_date | date |  |
| channel | Salesman / Phone / WhatsApp / RetailerLink / Office | default 'Salesman' |
| status | New / Confirmed / Picking / Packed / Invoiced / Delivered / PartDelivered / OnHold / Cancelled | default 'New' |
| taken_by | → app_user |  |
| note | text(300) | optional |
| _unique_ | tenant_id, order_no | |

### `sales_order_line`
Order line in pieces

| Column | Type | Notes |
|---|---|---|
| order_id | → sales_order |  |
| line_no | int | >0 |
| product_id | → product |  |
| qty_pcs | pcs | >0 |
| picked_pcs | pcs | default 0 |
| short_reason | text(100) | optional |
| rate_paise | money | >=0 |
| _check_ | picked_pcs <= qty_pcs | |
| _unique_ | tenant_id, order_id, line_no | |

### `sales_invoice`
A bill to a shop. Opening-balance bills come from the old books

| Column | Type | Notes |
|---|---|---|
| fiscal_year | text(7) |  |
| bill_no | text(30) |  |
| retailer_id | → retailer |  |
| bill_date | date |  |
| due_date | date |  |
| beat_id | → beat | optional |
| salesman_id | → app_user | optional |
| order_id | → sales_order | optional |
| visit_id | → retailer_visit | optional |
| origin | Billing / OpeningBalance / Imported | default 'Billing' |
| status | Issued / OutForDelivery / Delivered / PartDelivered / Returned / Cancelled | default 'Issued' |
| taxable_paise | money | >=0 |
| tax_paise | money | >=0 |
| round_off_paise | money | default 0 |
| total_paise | money | = taxable_paise + tax_paise + round_off_paise |
| pdf_key | text(300) | optional |
| created_by | → app_user |  |
| _unique_ | tenant_id, fiscal_year, bill_no | |

### `sales_invoice_line`
Bill line

| Column | Type | Notes |
|---|---|---|
| invoice_id | → sales_invoice |  |
| line_no | int | >0 |
| product_id | → product |  |
| batch_id | → stock_batch | optional |
| qty_pcs | pcs | >0 |
| free_pcs | pcs | default 0 |
| rate_paise | money | >=0 |
| discount_paise | money | default 0 |
| gst_rate_bp | int | >=0 |
| taxable_paise | money | >=0 |
| tax_paise | money | >=0 |
| _unique_ | tenant_id, invoice_id, line_no | |

### `delivery`
A delivery run for a beat on a day

| Column | Type | Notes |
|---|---|---|
| delivery_date | date |  |
| beat_id | → beat |  |
| driver_id | → app_user | optional |
| vehicle_no | text(15) | optional |
| status | Planned / OutForDelivery / Completed / Cancelled | default 'Planned' |

### `delivery_stop`
One shop on the run (all of that shop's bills for the day): delivered, part delivered, closed, refused

| Column | Type | Notes |
|---|---|---|
| delivery_id | → delivery |  |
| visit_id | → retailer_visit |  |
| retailer_id | → retailer |  |
| seq | int |  |
| status | Pending / Delivered / PartDelivered / Returned / ShopClosed / Refused | default 'Pending' |
| delivered_at | ts | optional |
| receiver_name | text(100) | optional |
| pod_photo_key | text(300) | optional |
| note | text(300) | optional |
| _unique_ | tenant_id, delivery_id, visit_id | |

### `delivery_stop_line`
What actually reached the shop

| Column | Type | Notes |
|---|---|---|
| stop_id | → delivery_stop |  |
| invoice_line_id | → sales_invoice_line |  |
| qty_delivered | pcs | >=0 |
| qty_short | pcs | default 0 |
| qty_damaged | pcs | default 0 |

### `sales_return`
Goods a shop sent back

| Column | Type | Notes |
|---|---|---|
| retailer_id | → retailer |  |
| invoice_id | → sales_invoice | optional |
| return_date | date |  |
| status | Requested / Approved / Received / Rejected | default 'Requested' |
| reason | text(300) |  |
| created_by | → app_user |  |

### `sales_return_line`
Returned item and its disposition

| Column | Type | Notes |
|---|---|---|
| return_id | → sales_return |  |
| product_id | → product |  |
| batch_id | → stock_batch | optional |
| qty_pcs | pcs | >0 |
| disposition | Resaleable / Damaged / Expired |  |

### `credit_note`
Reduces what a shop owes (return, price difference, scheme)

| Column | Type | Notes |
|---|---|---|
| credit_note_no | text(30) |  |
| retailer_id | → retailer |  |
| invoice_id | → sales_invoice | optional |
| return_id | → sales_return | optional |
| reason | Return / PriceDifference / Damage / Scheme / Other |  |
| amount_paise | money | >0 |
| status | Draft / Approved / Applied / Cancelled | default 'Draft' |
| created_by | → app_user |  |
| approved_by | → app_user | optional |
| _unique_ | tenant_id, credit_note_no | |


## E. Money collection (the core workflow)

### `receipt`
Money a salesman took from a shop. One row per collection. Not yet in the books until cleared

| Column | Type | Notes |
|---|---|---|
| receipt_no | text(30) | optional |
| retailer_id | → retailer |  |
| collected_by | → app_user |  |
| beat_id | → beat | optional |
| visit_id | → retailer_visit | optional |
| business_date | date |  |
| captured_at | ts |  |
| amount_paise | money | >0 |
| mode | Cash / Upi / Bank / Cheque |  |
| status | Captured / InHandover / Cleared / Failed / Cancelled / Reversed | default 'Captured' |
| source | Field / Office | default 'Field' |
| client_op_id | text(60) |  |
| device_id | → device | optional |
| proof_doc_id | → document | optional |
| latitude | real | optional |
| longitude | real | optional |
| share_status | NotShared / Sent / Viewed / Acknowledged | default 'NotShared' |
| shared_at | ts | optional |
| cleared_at | ts | optional |
| cleared_by | → app_user | optional |
| cancelled_by | → app_user | optional |
| cancel_reason | text(300) | optional |
| note | text(300) | optional |
| _unique_ | tenant_id, client_op_id | |
| _uniqueif_ | tenant_id, receipt_no | receipt_no IS NOT NULL | |
| _check_ | status <> 'Cleared' OR cleared_at IS NOT NULL | |
| _check_ | status NOT IN ('Cancelled','Reversed') OR cancel_reason IS NOT NULL | |

### `receipt_allocation`
Which bill(s) a receipt pays. A bill not yet in the system is held by its old number

| Column | Type | Notes |
|---|---|---|
| receipt_id | → receipt |  |
| invoice_id | → sales_invoice | optional |
| legacy_bill_no | text(30) | optional |
| amount_paise | money | >0 |
| status | Proposed / Posted / Reversed | default 'Proposed' |
| _check_ | invoice_id IS NOT NULL OR legacy_bill_no IS NOT NULL | |

### `bank_transaction`
A line from the bank statement (imported)

| Column | Type | Notes |
|---|---|---|
| bank_account_id | → bank_account |  |
| txn_date | date |  |
| direction | Credit / Debit |  |
| amount_paise | money | >0 |
| reference | text(60) | optional |
| narration | text(300) | optional |
| import_batch | text(40) | optional |
| status | Unmatched / Matched / Ignored | default 'Unmatched' |
| matched_by | → app_user | optional |

### `upi_detail`
Extra facts for a UPI/bank receipt. Cleared only after a matching bank credit or owner-verified entry

| Column | Type | Notes |
|---|---|---|
| receipt_id | → receipt |  |
| utr | text(30) | optional |
| payer_vpa | text(80) | optional |
| screenshot_key | text(300) | optional |
| paid_to_account_id | → bank_account | optional |
| verification | Pending / Verified / Failed | default 'Pending' |
| bank_txn_id | → bank_transaction | optional |
| verified_by | → app_user | optional |
| verified_at | ts | optional |
| _unique_ | tenant_id, receipt_id | |
| _uniqueif_ | tenant_id, utr | utr IS NOT NULL | |

### `payment_request`
A pay link sent to a shop for one amount. The shop pays by UPI straight into the trader's account, then tells us the UTR

| Column | Type | Notes |
|---|---|---|
| retailer_id | → retailer |  |
| invoice_id | → sales_invoice | optional |
| bank_account_id | → bank_account |  |
| amount_paise | money | >0 |
| token_hash | text(100) |  |
| status | Open / Claimed / Cancelled / Expired | default 'Open' |
| expires_at | ts |  |
| claimed_utr | text(30) | optional |
| claimed_at | ts | optional |
| receipt_id | → receipt | optional |
| created_by | → app_user |  |
| note | text(200) | optional |
| _unique_ | token_hash | |

### `contact_pref`
How to reach one shop or one staff member: email address, language, and whether they agreed to email or WhatsApp

| Column | Type | Notes |
|---|---|---|
| retailer_id | → retailer | optional |
| user_id | → app_user | optional |
| email | text(200) | optional |
| language | ta / en / both | default 'both' |
| email_on | bool | default 1 |
| whatsapp_on | bool | default 0 |
| _check_ | retailer_id IS NOT NULL OR user_id IS NOT NULL | |
| _uniqueif_ | tenant_id, retailer_id | retailer_id IS NOT NULL | |
| _uniqueif_ | tenant_id, user_id | user_id IS NOT NULL | |

### `shop_confirmation`
A shop's own yes or no from its sign-in: the goods reached it, or it did pay

| Column | Type | Notes |
|---|---|---|
| retailer_id | → retailer |  |
| kind | Delivery / Payment |  |
| invoice_id | → sales_invoice | optional |
| receipt_id | → receipt | optional |
| agreed | bool |  |
| note | text(300) | optional |
| _uniqueif_ | tenant_id, kind, invoice_id | invoice_id IS NOT NULL | |
| _uniqueif_ | tenant_id, receipt_id | receipt_id IS NOT NULL | |

### `password_reset`
A one-time code emailed to a staff member who forgot their password

| Column | Type | Notes |
|---|---|---|
| user_id | → app_user |  |
| code_hash | text(100) |  |
| expires_at | ts |  |
| tries | int | default 0 |
| used_at | ts | optional |

### `inbox_item`
A message shown inside the portal (the bell). One per person; the shop has its own. Always on, no switch

| Column | Type | Notes |
|---|---|---|
| to_user_id | → app_user | optional |
| to_retailer_id | → retailer | optional |
| template_code | text(40) |  |
| title_ta | text(200) |  |
| title_en | text(200) |  |
| body_ta | text(1500) |  |
| body_en | text(1500) |  |
| read_at | ts | optional |
| dedupe_key | text(160) | optional |
| _uniqueif_ | tenant_id, dedupe_key | dedupe_key IS NOT NULL | |

### `message_out`
Every confirmation we try to send by email or WhatsApp, and what happened to it

| Column | Type | Notes |
|---|---|---|
| to_retailer_id | → retailer | optional |
| to_user_id | → app_user | optional |
| channel | Email / WhatsApp |  |
| to_address | text(200) |  |
| template_code | text(40) |  |
| language | ta / en / both |  |
| subject | text(200) | optional |
| body | text(1500) |  |
| params_json | json | optional |
| status | Queued / Sent / Failed / Skipped | default 'Queued' |
| attempts | int | default 0 |
| next_attempt_at | ts | optional |
| last_error | text(300) | optional |
| sent_at | ts | optional |
| provider_ref | text(100) | optional |
| dedupe_key | text(160) | optional |
| _uniqueif_ | tenant_id, dedupe_key | dedupe_key IS NOT NULL | |

### `cheque_detail`
A cheque: received, deposited, cleared or bounced

| Column | Type | Notes |
|---|---|---|
| receipt_id | → receipt |  |
| cheque_no | text(12) |  |
| cheque_bank | text(80) |  |
| cheque_date | date |  |
| status | Received / Deposited / Cleared / Bounced | default 'Received' |
| deposited_at | ts | optional |
| cleared_at | ts | optional |
| bounce_reason | text(200) | optional |
| bounce_charge_paise | money | default 0 |
| _unique_ | tenant_id, receipt_id | |

### `cash_handover`
End of beat: the salesman counts the bag and hands it over

| Column | Type | Notes |
|---|---|---|
| handover_no | text(30) |  |
| salesman_id | → app_user |  |
| business_date | date |  |
| status | Draft / Submitted / Approved / Rejected / RecountRequested | default 'Draft' |
| expected_paise | money | default 0 |
| notes_paise | money | default 0 |
| coins_paise | money | default 0 |
| counted_paise | money | = notes_paise + coins_paise |
| difference_paise | money | = notes_paise + coins_paise - expected_paise |
| submitted_at | ts | optional |
| reviewed_by | → app_user | optional |
| reviewed_at | ts | optional |
| reason | text(300) | optional |
| review_note | text(300) | optional |
| _unique_ | tenant_id, handover_no | |
| _check_ | status NOT IN ('Approved','Rejected') OR reviewed_by IS NOT NULL | |

### `cash_handover_receipt` _(noid)_
Cash receipts inside a handover. A receipt can be in only one live handover

| Column | Type | Notes |
|---|---|---|
| handover_id | → cash_handover |  |
| receipt_id | → receipt |  |
| is_active | bool | default 1 |
| _pk_ | handover_id, receipt_id | |
| _uniqueif_ | tenant_id, receipt_id | is_active = 1 | |

### `cash_denomination`
Note counts

| Column | Type | Notes |
|---|---|---|
| handover_id | → cash_handover |  |
| denomination | int |  |
| note_count | int | >=0 |
| _check_ | denomination IN (2000,500,200,100,50,20,10,5,2,1) | |
| _unique_ | tenant_id, handover_id, denomination | |

### `cash_adjustment`
Things in the bag that are not collections: fuel paid, extra cash, unknown (the Others box)

| Column | Type | Notes |
|---|---|---|
| handover_id | → cash_handover |  |
| kind | Expense / ExtraCash / NotMoney / Unknown |  |
| retailer_id | → retailer | optional |
| amount_paise | money | >0 |
| note | text(200) | optional |
| classified_by | → app_user | optional |

### `cash_shortage`
A shortage (positive) or excess (negative) the owner must decide on

| Column | Type | Notes |
|---|---|---|
| handover_id | → cash_handover |  |
| salesman_id | → app_user |  |
| amount_paise | bigint | <>0 |
| status | Open / Recovered / WrittenOff / Waived | default 'Open' |
| decided_by | → app_user | optional |
| decided_at | ts | optional |
| decision_note | text(300) | optional |

### `cash_deposit`
Cash banked from approved handovers

| Column | Type | Notes |
|---|---|---|
| deposit_no | text(30) |  |
| bank_account_id | → bank_account |  |
| deposit_date | date |  |
| amount_paise | money | >0 |
| slip_key | text(300) | optional |
| status | Prepared / Deposited / Confirmed | default 'Prepared' |
| prepared_by | → app_user |  |
| confirmed_txn_id | → bank_transaction | optional |
| _unique_ | tenant_id, deposit_no | |

### `cash_deposit_handover` _(noid)_
Which handovers a deposit contains

| Column | Type | Notes |
|---|---|---|
| deposit_id | → cash_deposit |  |
| handover_id | → cash_handover |  |
| _pk_ | deposit_id, handover_id | |
| _unique_ | tenant_id, handover_id | |

### `earlier_collection`
HC: money the old paper books say was taken earlier (opening data). Counts only after the owner accepts it

| Column | Type | Notes |
|---|---|---|
| retailer_id | → retailer |  |
| invoice_id | → sales_invoice | optional |
| legacy_bill_no | text(30) | optional |
| amount_paise | money | >0 |
| source_marker | text(20) | default 'HC' |
| status | Unproven / Accepted / Rejected | default 'Unproven' |
| created_by | → app_user |  |
| decided_by | → app_user | optional |
| decided_at | ts | optional |
| decision_reason | text(300) | optional |
| _check_ | invoice_id IS NOT NULL OR legacy_bill_no IS NOT NULL | |
| _check_ | status = 'Unproven' OR (decided_by IS NOT NULL AND decision_reason IS NOT NULL) | |

### `retailer_dispute`
A shop says a receipt or bill is wrong

| Column | Type | Notes |
|---|---|---|
| retailer_id | → retailer |  |
| receipt_id | → receipt | optional |
| invoice_id | → sales_invoice | optional |
| raised_via | Link / Phone / Salesman / Office |  |
| status | Open / Investigating / Resolved / Rejected | default 'Open' |
| description | text(500) |  |
| resolved_by | → app_user | optional |
| resolved_at | ts | optional |
| resolution | text(300) | optional |

### `approval_request`
Anything a second person must approve

| Column | Type | Notes |
|---|---|---|
| kind | CashClose / EarlierCollection / ReceiptReversal / CreditNote / StockAdjustment / SupplierPayment / ShortageDecision / OpeningBalance |  |
| entity_type | text(40) |  |
| entity_id | id |  |
| requested_by | → app_user |  |
| amount_paise | money | optional |
| status | Pending / Approved / Rejected / Cancelled | default 'Pending' |
| decided_by | → app_user | optional |
| decided_at | ts | optional |
| decision_reason | text(300) | optional |

### `day_close`
The owner's close of a business day. A closed day cannot be edited, only reversed

| Column | Type | Notes |
|---|---|---|
| business_date | date |  |
| status | Open / Closed / Reopened | default 'Open' |
| cash_cleared_paise | money | default 0 |
| digital_cleared_paise | money | default 0 |
| pending_paise | money | default 0 |
| closed_by | → app_user | optional |
| closed_at | ts | optional |
| note | text(300) | optional |
| _unique_ | tenant_id, business_date | |


## F. Retailer ledger

### `ar_entry` _(appendonly)_
What shops owe. Debit +, credit -. Never edited: corrections are reversal rows

| Column | Type | Notes |
|---|---|---|
| retailer_id | → retailer |  |
| invoice_id | → sales_invoice | optional |
| entry_date | date |  |
| entry_type | Invoice / OpeningBalance / Receipt / EarlierCollection / CreditNote / SalesReturn / ChequeBounce / Adjustment / Reversal |  |
| amount_paise | bigint | <>0 |
| source_type | text(30) |  |
| source_id | id |  |
| posting_key | text(100) |  |
| reversal_of_id | → ar_entry | optional |
| posted_by | → app_user |  |
| posted_at | ts |  |
| note | text(300) | optional |
| _unique_ | tenant_id, posting_key | |


## G. Purchase and stock

### `purchase_order`
What we asked a supplier for

| Column | Type | Notes |
|---|---|---|
| po_no | text(30) |  |
| supplier_id | → supplier |  |
| order_date | date |  |
| expected_date | date | optional |
| status | Draft / Approved / Sent / PartReceived / Closed / Cancelled | default 'Draft' |
| created_by | → app_user |  |
| approved_by | → app_user | optional |
| _unique_ | tenant_id, po_no | |

### `purchase_order_line`
PO line

| Column | Type | Notes |
|---|---|---|
| po_id | → purchase_order |  |
| line_no | int | >0 |
| product_id | → product |  |
| qty_pcs | pcs | >0 |
| rate_paise | money | >=0 |
| _unique_ | tenant_id, po_id, line_no | |

### `purchase_invoice`
A supplier bill. Approving it never adds stock; only a posted GRN does

| Column | Type | Notes |
|---|---|---|
| supplier_id | → supplier |  |
| invoice_no | text(40) |  |
| invoice_date | date |  |
| due_date | date | optional |
| status | Uploaded / NeedsReview / Approved / AwaitingGRN / PartReceived / FullyReceived / Exception / Rejected | default 'NeedsReview' |
| po_id | → purchase_order | optional |
| irn | text(64) | optional |
| ack_no | text(30) | optional |
| einvoice_verified | bool | default 0 |
| source | Ocr / EInvoiceQr / Manual | default 'Manual' |
| extraction_id | → document_extraction | optional |
| taxable_paise | money | >=0 |
| tax_paise | money | >=0 |
| discount_paise | money | default 0 |
| round_off_paise | money | default 0 |
| total_paise | money | = taxable_paise + tax_paise + round_off_paise |
| printed_total_paise | money |  |
| document_id | → document | optional |
| entered_by | → app_user |  |
| _unique_ | tenant_id, supplier_id, invoice_no | |

### `purchase_invoice_line`
Supplier bill line

| Column | Type | Notes |
|---|---|---|
| invoice_id | → purchase_invoice |  |
| line_no | int | >0 |
| product_id | → product | optional |
| supplier_desc | text(250) |  |
| hsn | text(8) | optional |
| qty_pcs | pcs | >=0 |
| free_pcs | pcs | default 0 |
| rate_paise | money | >=0 |
| discount_paise | money | default 0 |
| gst_rate_bp | int | >=0 |
| taxable_paise | money | >=0 |
| tax_paise | money | >=0 |
| batch_text | text(200) | optional |
| expiry_text | text(60) | optional |
| match_status | Matched / NeedsMapping / NewProduct | default 'NeedsMapping' |
| confidence | int | optional |
| _unique_ | tenant_id, invoice_id, line_no | |

### `purchase_invoice_note`
Handwritten marks on a supplier bill (entry done, 8 cts). Notes only, never data

| Column | Type | Notes |
|---|---|---|
| invoice_id | → purchase_invoice |  |
| note_text | text(200) |  |
| entered_by | → app_user |  |

### `goods_receipt`
A GRN: goods physically counted at the warehouse

| Column | Type | Notes |
|---|---|---|
| grn_no | text(30) |  |
| invoice_id | → purchase_invoice |  |
| warehouse_id | → warehouse |  |
| received_by | → app_user |  |
| received_at | ts |  |
| status | Draft / Posted / Cancelled | default 'Draft' |
| vehicle_no | text(15) | optional |
| note | text(300) | optional |
| _unique_ | tenant_id, grn_no | |

### `goods_receipt_line`
Counted quantities

| Column | Type | Notes |
|---|---|---|
| grn_id | → goods_receipt |  |
| invoice_line_id | → purchase_invoice_line |  |
| product_id | → product |  |
| batch_id | → stock_batch |  |
| accepted_pcs | pcs | >=0 |
| damaged_pcs | pcs | default 0 |
| rejected_pcs | pcs | default 0 |
| short_pcs | pcs | default 0 |
| free_pcs | pcs | default 0 |

### `stock_movement` _(appendonly)_
Stock journal. On hand = sum of qty_delta_pcs

| Column | Type | Notes |
|---|---|---|
| warehouse_id | → warehouse |  |
| product_id | → product |  |
| batch_id | → stock_batch |  |
| bucket | Saleable / Damaged / Quarantine |  |
| movement_type | GRN / Sale / SalesReturn / Damage / CountAdjust / Adjustment / Transfer / SupplierReturn |  |
| qty_delta_pcs | bigint | <>0 |
| source_type | text(30) |  |
| source_id | id |  |
| posting_key | text(100) |  |
| reversal_of_id | → stock_movement | optional |
| event_at | ts |  |
| posted_by | → app_user |  |
| _unique_ | tenant_id, posting_key | |

### `stock_count`
A physical count of a warehouse

| Column | Type | Notes |
|---|---|---|
| warehouse_id | → warehouse |  |
| count_date | date |  |
| status | Open / Submitted / Approved | default 'Open' |
| counted_by | → app_user |  |
| approved_by | → app_user | optional |

### `stock_count_line`
System versus counted

| Column | Type | Notes |
|---|---|---|
| count_id | → stock_count |  |
| product_id | → product |  |
| batch_id | → stock_batch |  |
| system_pcs | pcs |  |
| counted_pcs | pcs | >=0 |
| variance_reason | text(200) | optional |
| _unique_ | tenant_id, count_id, product_id, batch_id | |

### `stock_reservation`
Stock held for a confirmed order

| Column | Type | Notes |
|---|---|---|
| order_line_id | → sales_order_line |  |
| product_id | → product |  |
| batch_id | → stock_batch | optional |
| qty_pcs | pcs | >0 |
| status | Active / Released / Consumed | default 'Active' |

### `ap_entry` _(appendonly)_
What we owe suppliers. Payable +, payment -

| Column | Type | Notes |
|---|---|---|
| supplier_id | → supplier |  |
| invoice_id | → purchase_invoice | optional |
| entry_date | date |  |
| entry_type | Invoice / Payment / DebitNote / SupplierClaim / Adjustment / Reversal |  |
| amount_paise | bigint | <>0 |
| source_type | text(30) |  |
| source_id | id |  |
| posting_key | text(100) |  |
| reversal_of_id | → ap_entry | optional |
| posted_by | → app_user |  |
| posted_at | ts |  |
| note | text(300) | optional |
| _unique_ | tenant_id, posting_key | |

### `supplier_payment`
Paying a supplier. Prepared by accounts, approved by the owner

| Column | Type | Notes |
|---|---|---|
| pay_no | text(30) |  |
| supplier_id | → supplier |  |
| amount_paise | money | >0 |
| mode | Bank / Upi / Cheque / Cash |  |
| bank_account_id | → bank_account | optional |
| utr | text(30) | optional |
| status | Proposed / Approved / Paid / Failed / Cancelled | default 'Proposed' |
| prepared_by | → app_user |  |
| approved_by | → app_user | optional |
| paid_at | ts | optional |
| _unique_ | tenant_id, pay_no | |

### `supplier_payment_allocation`
Which supplier bills a payment settles

| Column | Type | Notes |
|---|---|---|
| payment_id | → supplier_payment |  |
| invoice_id | → purchase_invoice |  |
| amount_paise | money | >0 |

### `supplier_claim`
Short or damaged goods claimed from a supplier

| Column | Type | Notes |
|---|---|---|
| supplier_id | → supplier |  |
| grn_id | → goods_receipt | optional |
| invoice_id | → purchase_invoice | optional |
| reason | text(300) |  |
| amount_paise | money | >0 |
| status | Open / Accepted / Rejected / Settled | default 'Open' |

### `purchase_return`
Goods sent back to a supplier. Creates a debit note and returns stock

| Column | Type | Notes |
|---|---|---|
| return_no | text(20) |  |
| supplier_id | → supplier |  |
| invoice_id | → purchase_invoice | optional |
| return_date | text(10) |  |
| reason | text(300) |  |
| total_paise | money | >=0 |
| status | Draft / Sent / Acknowledged / Cancelled | default 'Draft' |
| created_by | → app_user |  |
| _unique_ | tenant_id, return_no | |

### `purchase_return_line`
Items being returned to a supplier

| Column | Type | Notes |
|---|---|---|
| return_id | → purchase_return |  |
| line_no | int | >0 |
| product_id | → product |  |
| batch_id | → stock_batch | optional |
| qty_pcs | int | >0 |
| rate_paise | money | >=0 |
| reason | text(200) | optional |


## H. Cross-cutting

### `audit_event` _(appendonly)_
Who did what, when, from which phone, with before and after

| Column | Type | Notes |
|---|---|---|
| actor_user_id | → app_user | optional |
| actor_role | text(20) | optional |
| action | text(60) |  |
| entity_type | text(40) |  |
| entity_id | id | optional |
| old_json | json | optional |
| new_json | json | optional |
| reason | text(300) | optional |
| ip | text(45) | optional |
| device_id | → device | optional |
| correlation_id | text(60) | optional |

### `idempotency_record` _(noid)_
Remembers a finished request so a retry or double tap returns the same answer

| Column | Type | Notes |
|---|---|---|
| idem_key | text(120) |  |
| request_hash | text(64) |  |
| response_status | int |  |
| response_body | json | optional |
| expires_at | ts |  |
| _pk_ | tenant_id, idem_key | |

### `report_definition` _(notenant)_
The report catalogue shipped with the product

| Column | Type | Notes |
|---|---|---|
| code | text(40) |  |
| name | text(100) |  |
| name_ta | text(100) | optional |
| category | Sales / Orders / Collections / Dues / Cash / Delivery / Stock / Purchase / Accounts / People / Audit / Platform |  |
| description | text(300) | optional |
| default_roles | text(200) |  |

### `saved_report`
A person's saved filter set for a report (e.g. 'Bommidi dues over 30 days')

| Column | Type | Notes |
|---|---|---|
| owner_user_id | → app_user |  |
| report_code | text(40) |  |
| name | text(100) |  |
| filter_json | json |  |
| columns_json | json | optional |
| is_shared | bool | default 0 |

### `report_schedule`
Send a saved report every day, week or month

| Column | Type | Notes |
|---|---|---|
| saved_report_id | → saved_report |  |
| frequency | Daily / Weekly / Monthly |  |
| send_at | text(5) |  |
| channel | WhatsApp / Email |  |
| to_user_id | → app_user |  |
| is_active | bool | default 1 |
| last_sent_at | ts | optional |

### `report_export`
Who exported what data, and when

| Column | Type | Notes |
|---|---|---|
| user_id | → app_user |  |
| report_code | text(40) |  |
| filter_json | json | optional |
| format | Screen / CSV / XLSX / PDF / WhatsApp |  |
| row_count | int | default 0 |

### `outbox_event`
Messages to publish after the transaction commits

| Column | Type | Notes |
|---|---|---|
| event_type | text(60) |  |
| payload_json | json |  |
| status | Pending / Sent / Failed | default 'Pending' |
| attempts | int | default 0 |
| next_attempt_at | ts | optional |
| sent_at | ts | optional |

### `notification`
WhatsApp, SMS or push to a user or a shop, in Tamil by default

| Column | Type | Notes |
|---|---|---|
| to_user_id | → app_user | optional |
| to_retailer_id | → retailer | optional |
| channel | WhatsApp / SMS / Push |  |
| template_code | text(40) |  |
| language | ta / en | default 'ta' |
| payload_json | json |  |
| status | Queued / Sent / Delivered / Failed | default 'Queued' |
| sent_at | ts | optional |
| _check_ | to_user_id IS NOT NULL OR to_retailer_id IS NOT NULL | |
