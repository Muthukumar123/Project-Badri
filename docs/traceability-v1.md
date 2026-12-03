# Traceability — Trade Platform Requirements v1.0 against the built app

Reviewed on 30 November 2026 against commit `6859cf7` of `feature/tradeflow-v3`, deployed at
https://badri-tradeflow-app.azurewebsites.net. 89 tables, 5,742 lines of application code, 43 automated tests passing.

**Status key** — **Done**: built, working and covered by a test or verified live. **Part**: some of it works, the gap is named.
**No**: not built.

## Where it stands

| | P0 | P1 | P2 | Total |
|---|---|---|---|---|
| Done | 33 | 6 | 0 | **39** |
| Part | 22 | 14 | 0 | **36** |
| No | 7 | 7 | 1 | **15** |
| | 62 | 27 | 1 | **90** |

Seven P0 requirements are not built at all: invoice matching (029), purchase returns (032), stock transfer (047),
the assistant (070, 071), data retention (088) and no-mock-data (079, which is currently *broken*, see below).

## Read this first

**REQ-079 is failing right now.** To give you screens with figures in them, a week of ordinary trading
(orders, bills, deliveries, collections, handovers, a return, a shop complaint) was generated through the real API
into the **real Badri Traders company**, and it is not tagged or isolated. The supplier bills, the two day sheets and
the opening stock are genuine; that generated week is not. Before the pilot goes live this has to be either wiped, or
moved to a separate demo company. It is a one-line change to stop it (`loadBadriWeek` in `src/server.ts`); clearing what
was already written needs a fresh database or a delete script. Say the word and I will do it.

**One more thing that is entered, not generated:** `TestBill001` from Maha Enterprises dated 30 Nov, about ₹67,850 of
stock. Someone created it through the app before the opening stock was loaded. It is still in the books.

---

## Public

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 001 | Public site in Tamil and English | Part | `web/src/site.tsx` — overview, features, roles, day-in-the-life, all bilingual. **No pricing, FAQ, privacy or terms pages.** |
| 002 | Public site routes to a working portal | Done | Sign-in button → `/portal`; shop button → `/shop`. Both live, no dead ends. |
| 003 | Contact / lead request with consent | No | Not built. |

## Identity

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 004 | Platform admin creates, suspends, reactivates tenants | Part | `provisionTenant()` creates a company from `BOOTSTRAP_*` settings; `tenant.status` supports Suspended/Closed. **No platform-admin screen and no second tenant in use.** |
| 005 | Role-named usernames, passwords never exposed | Done | Company + user ID + password sign-in. scrypt hashes. Test: *"passwords never in the source"*. |
| 006 | Bootstrap credentials from environment, strong hashes after | Part | `BADRI_USERS` / `BOOTSTRAP_*` read from Azure app settings, never stored in code. **Rotation not enforced, and those settings are still present and must be deleted after sign-off.** |
| 007 | Deny-by-default RBAC | Done | `src/permissions.ts`, 38 permissions; every route calls `need()`/`can()`. |
| 008 | Tenant isolation on every row, file, query, export, job | Done | Every statement is tenant-keyed; uploaded files live under `docs/<tenant_id>/`. Test: *"one business can never see another's data"*. |
| 009 | First-login change, reset, expiry, rate limit, lockout | Done | `must_change_password`; `/api/auth/forgot` + `/reset` with a 6-digit emailed code; lock after 5 tries. Two tests cover it. |
| 010 | Immutable audit with search and export | Part | `audit_event` written on every critical action with actor, time, old and new. **No screen to search or export it.** |
| 011 | Owner manages staff, roles, activation | Done | Manage screen; `POST /api/users`, `PATCH /api/users/:id`. |
| 012 | Retailer invitations with mobile verification and consent | Part | Office issues a 6-digit PIN against the shop's mobile; shop signs in with it. **No OTP verification of the number and no recorded consent step.** |

## Tenant

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 013 | Business profile, GSTIN, invoice numbering, financial year | Part | Name, GSTIN, district, FY start month, per-FY invoice series. **No logo, address or bank details in the app.** |
| 014 | Branches, stock locations, permitted transfers | Part | `warehouse` table exists and every movement is warehouse-keyed; one default warehouse in use. **No branch management, no transfers.** |
| 015 | Subscription plan, trial, billing, grace, limits | Part | Trial with a days-left banner. **No plans, invoices, renewals or grace handling.** |
| 016 | Server-side plan enforcement | No | Not built. |

## Master data

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 017 | SKU, barcode, brand, category, pack, HSN, tax, MRP, prices | Part | SKU, name (+Tamil), brand, HSN, GST rate, MRP, case size. **No barcode, no category, no purchase/sale price fields.** |
| 018 | Indian FMCG catalogue, no fabricated inventory | Done | 31 real products typed from your PA Traders, Maha and Reckitt bills: Kopiko, Choki Choki, Malkiest, Dettol, Moov, Veet, Harpic, Lysol, Strepsils, Colin. |
| 019 | Price lists, tiers, effective dates, discounts | No | Only "what this shop paid last time" (`/api/retailers/:id/last-rates`). |
| 020 | Supplier, retailer, customer records with terms and balances | Done | `supplier` and `retailer` with GSTIN, credit days, credit limit, status, live balance. |
| 021 | Duplicate detection with merge review | Part | Unique SKU, unique supplier bill number, duplicate file blocked by SHA-256. **No party duplicate detection or merge.** |
| 022 | Carton / box / piece conversion | Done | `product_pack`; goods-in takes cartons × pack + loose; stock shows "21 × 24 + 20". |

## Purchase

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 023 | Purchase requisition from reorder levels | Part | Stock shows "to order from supplier" from what shops are waiting for. **No reorder levels or velocity.** |
| 024 | PO create, approve, send, amend, cancel, attachments | Done | Buying screen; `POST /api/purchase-orders`, `/lines` (add items through the day), `/status`. Draft → Approved → Sent → Closed/Cancelled. |
| 025 | GRN full or partial, discrepancy, damage, expiry, batch | Done | `POST /api/goods-receipts` with billed, free, counted, damaged, batch, expiry; shortfall becomes a supplier claim. Tests cover it. |
| 026 | Upload genuine PDF/image invoices from phone or desktop | Done | Buying → take a photo or choose a file. Stored with hash and metadata. |
| 027 | OCR: supplier, number, date, GST, lines, qty, price, tax, totals, **confidence per field** | Part | Azure Document Intelligence, free tier. Verified live on your PA Traders layout: supplier matched by GSTIN, number, date, total, GST and 3 of 4 lines matched. **No per-field confidence is stored or shown.** |
| 028 | Side-by-side review with uncertainty highlighted | Part | Read values listed, unmatched lines flagged in amber with a product picker, original opens in a tab. **Not side by side, no highlighting on the image.** |
| 029 | 2-way / 3-way PO–GRN–invoice matching | **No** | `purchase_invoice.po_id` exists but nothing matches or flags. |
| 030 | Prevent duplicate invoice posting | Done | Unique (tenant, supplier, invoice number) + file fingerprint. |
| 031 | Draft → extracted → reviewed → matched → approved → posted | Part | Uploaded → Extracting → NeedsReview → Verified, with actor and time. **No disputed or rejected path.** |
| 032 | Purchase returns, supplier credit notes, reversal | **No** | Only the short/damaged claim raised at goods-in. |

## Sales

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 033 | Counter, phone and portal orders; source preserved | Done | `channel` = Salesman / Phone / WhatsApp / Office / RetailerLink; `taken_by` recorded. |
| 034 | Validate stock, pack, price, tax, status, credit limit | Done | All checked in `issueInvoice`; over-limit raises an alert to the owner. |
| 035 | Order states draft → … → delivered / cancelled | Done | New → Confirmed → Picking → Packed → Invoiced → Delivered / PartDelivered / Cancelled. |
| 036 | Partial allocation and backorders without overselling | Done | Reservations, oldest order first, "close the rest". Test: *"partial stock, oldest order first, pending fills on the next delivery"*. |
| 037 | Sequential invoice PDF with HSN/GST and both parties | Part | `GET /api/invoices/:id/print` — per-FY sequential number, HSN, CGST/SGST split, both parties, Tamil and English. **Place of supply is not printed.** |
| 038 | PDF from the posted transaction, immutable reference | Part | Generated from the posted bill at a stable URL, printable and savable as PDF by the browser. **No stored PDF file with its own hash.** |
| 039 | E-invoice / IRN where applicable | **No** | Not built. |
| 040 | E-way bill where applicable | **No** | Not built. |
| 041 | Return, inspect, restock or write off, credit note | Done | `POST /api/returns` → owner approves → fit goods back to saleable, damaged to the damaged bucket, shop's balance falls. Tested. |
| 042 | Promotions with approval and margin visibility | **No** | Free goods are supported on a bill; no scheme engine. |

## Stock

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 043 | Every movement an immutable event | Done | `stock_movement`, append-only, unique `posting_key`, warehouse / product / batch / bucket / source. |
| 044 | On-hand, reserved, available, damaged; **no negative by default** | Part | All four are computed and shown. **Negative stock is allowed by default so a loaded truck can still bill; the `stock_block_negative` policy switches it off.** The document asks for the opposite default. |
| 045 | Lot and expiry, short-dated warnings, FEFO | Part | Real batches and expiry dates; earliest-expiry-first picking; near-expiry report and a daily owner alert. **Expired stock is not blocked from picking (WF08).** |
| 046 | Dual-controlled adjustment with evidence and approval | Part | Reason required, fully audited. **No second approver and no evidence upload.** |
| 047 | Branch-to-branch transfer with in-transit | **No** | Not built. |
| 048 | Cycle count with review and approval | Part | "Correct the count" with a reason. **No count sheets or approval step.** |
| 049 | Reorder alerts from thresholds and velocity | Part | Waiting-for-stock list only. |

## Delivery

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 050 | Pick list, confirm quantities, printable packing slip | Done | Pack screen by route; delivery and collection sheets print by village. |
| 051 | Agent, route, vehicle, dispatch proof | Part | A delivery run per route per driver per day. **No route planning and no vehicle on the delivery.** |
| 052 | Proof of delivery: acknowledgement, time, image/signature, retry | Part | Receiver name and time; the shop confirms "did the goods reach you" from its own sign-in. **No photo or signature capture.** |
| 053 | Short, damaged, refused or lost, settled | Done | Short and damaged recorded line by line, a credit note raised for the owner. |

## Finance

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 054 | Receivables: due, credit days, partial, ageing, statement | Done | `/api/dues`, dues-ageing report, per-shop statement in the shop portal. |
| 055 | Payables: supplier bill, payment, partial, ageing, statement | Done | Buying → supplier bills with "still to pay"; `POST /api/supplier-payments` allocates against a bill. |
| 056 | UPI, cash, bank, cheque with status and **receipt PDF** | Part | All four modes with their own states (cheque clearing, UPI verification). **No receipt PDF; the shop gets an email instead.** |
| 057 | Reconciliation of duplicates, unallocated and reversals | Part | Cash handover, UPI verification, cheque bounce reversal. **No bank statement import.** |
| 058 | Warn or block over-limit, with override approval | Part | Warns at billing and alerts the owner. **Never blocks, so there is no override to approve.** |
| 059 | CGST+SGST or IGST, rounding, credit notes, exempt, summaries | Part | CGST/SGST split, rounding, credit notes, 0% items, GST summary report. **No IGST and no place-of-supply logic.** |
| 060 | Exports for accounting and Tally | Part | Every report exports as CSV. **No XLSX and no Tally format.** |
| 061 | Role-specific dashboard cards | Done | Owner home: today's sales and collections, dues, overdue, everything waiting for a decision, 7-day bar. |
| 062 | Operational reports with filters and export | Done | 12 reports — sales by shop / route / salesman / product, GST, dues ageing, collections by mode and staff, disputes, stock, near expiry, purchases. |
| 063 | Gross margin, protected from other roles | Part | Margin on MRP on the product page. **No margin report, and it is visible to anyone who can read stock.** |
| 064 | Daily close: collections, invoices, unsettled, exceptions | Done | Day book plus the cash handover flow. |

## Experience

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 065 | Plain Tamil/English, guided steps, clear next action | Done | Tamil-first throughout, a welcome walk-through per role on first sign-in, a **?** button to replay it. |
| 066 | Low-end Android, touch targets, readable type, bad network | Part | Phone, tablet and desktop layouts; 56px buttons; bundled Inter + Noto Sans Tamil; an offline bar. **No offline queue — a collection cannot be saved without signal.** |
| 067 | Keep inputs, explain errors, prevent double submission | Part | Plain-language errors; idempotency keys stop double posting. **A failed submit keeps what was typed, but nothing is persisted if the page is closed.** |
| 068 | Keyboard, labels, WCAG 2.2 AA, contrast, visible focus | Part | Labelled fields, visible focus ring, contrast raised with the new indigo-on-white theme. **No WCAG audit has been run.** |
| 069 | Search by name, SKU, barcode, phone, invoice number | Part | Shops and products search by name, Tamil name and code. **No barcode or invoice-number search.** |

## Assistant

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 070 | Tamil/English assistant with citations | **No** | Not built. |
| 071 | No invented values, confirmation before changes | **No** | No assistant exists, so the safety rule has nothing to apply to. |
| 072 | OCR on scanned, rotated, multi-page, mixed-language, poor scans | Part | Works on photos and PDFs; manual entry always available as the fallback. **Rotation, multi-page and Tamil invoices are untested, and the file cap is 4 MB.** |
| 073 | No training on tenant data, isolation and retention for AI traffic | Part | Azure Document Intelligence does not train on submitted content, and files are tenant-scoped. **Nothing is written down as policy, and no retention rule is set.** |

## Documents

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 074 | Store originals and generated PDFs with hash, metadata, lifecycle | Part | Originals stored per tenant with SHA-256, MIME, uploader, status. **Generated bills are not stored as files, and there is no retention or deletion rule.** |
| 075 | Deterministic printable PDFs with GST, pagination, Tamil fonts | Part | A clean print page with GST detail in Tamil and English. **The browser makes the PDF, so pagination depends on the device.** |
| 076 | MIME and signature validation, size, malware scan, quarantine | Part | MIME allow-list (PDF/JPG/PNG), 4 MB cap, duplicate hash check. **No malware scan, no signature sniffing, no password-protected PDF handling.** |

## Integration

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 077 | SMS / WhatsApp / email with consent, retries, audit | Part | Email live through Azure Communication Services; 42 message templates in both languages; consent flags per shop; retry with backoff; every message logged. **WhatsApp is built but switched off (needs Meta keys); no SMS.** |
| 078 | API / webhook for downstream systems | No | Not built. |
| 079 | **Production shows persisted transactions only; sample data tagged and isolated** | **No** | **Failing.** See the note at the top: a generated week of trading sits in the real company, untagged. |

## Platform

| REQ | What it asks | Status | Evidence / gap |
|---|---|---|---|
| 080 | Relational ACID model, tenant-keyed, constraints, indexes, backups | Part | 89 tables generated from one model file, foreign keys, unique constraints, indexes, transactions, daily backups. **SQLite, not PostgreSQL or Azure SQL — one writer at a time, and it will not carry many tenants.** |
| 081 | Idempotency keys on posting APIs and jobs | Done | `Idempotency-Key` on bills and orders, `client_op_id` on receipts, `posting_key` on every ledger row, `dedupe_key` on messages. |
| 082 | Atomic reservations and invoice numbering | Done | All inside transactions; numbering is per tenant and financial year with a unique constraint. |
| 083 | Health, structured logs, traces, alerts | Part | `/api/health` and structured request logs with cookies and tokens redacted. **No traces, no alerting.** |
| 084 | Encrypted backups, restore drill, RPO/RTO | Part | A copy a day, newest seven kept, owner can download one on demand. **Not encrypted, kept on the same server, no restore drill, no stated RPO/RTO.** |
| 085 | p95 under 3 s; uploads and OCR asynchronous | Part | Screens are quick once warm. **The free Azure plan sleeps and takes ~30 s to wake; OCR runs inside the request and takes 5–20 s.** |
| 086 | At least 1,000 records a month, room to grow | Part | Comfortable at that size. **The free plan and SQLite are the ceiling.** |
| 087 | CI/CD gates for tests, migrations, secrets, rollback | Part | 43 automated tests run before each deploy; migrations run on start-up. **Deployment is by hand from Cloud Shell; no pipeline, no rollback procedure.** |
| 088 | Retention, deletion and export requests, legal hold | **No** | Not built. |
| 089 | HTTPS, CSRF/XSS/SQLi, secure cookies, rate limits, encryption | Part | HTTPS only, Helmet CSP, HttpOnly + SameSite cookies, rate limits on sign-in and shop endpoints, parameterised SQL everywhere, scrypt passwords. **No CSRF token (SameSite + bearer only); encryption at rest is whatever Azure gives the disk.** |
| 090 | Versioned API, documented errors, pagination, tenant scope | Part | Every input validated with zod, errors carry a code and a plain message, every route tenant-scoped, list endpoints capped. **No version prefix and no cursor pagination.** |

---

## What I would do next, in order

1. **Decide REQ-079.** Wipe the generated week or move it to a demo company. Nothing else should go live before this.
2. **Delete `BADRI_USERS` and `BOOTSTRAP_*`** from Azure app settings once everyone has signed in and changed their password (REQ-006).
3. **Block expired stock from picking** and make "no negative stock" the default (REQ-044, REQ-045) — both are small, and both protect the books.
4. **Credit control that blocks with an override** instead of only warning (REQ-058).
5. **3-way matching** of PO, goods-in and supplier bill (REQ-029) — this is what makes the OCR work pay off.
6. **Purchase returns** (REQ-032) and **stock transfer** (REQ-047).
7. **Real PDF files** stored with a hash for bills and receipts (REQ-038, REQ-056, REQ-074, REQ-075).
8. **Move off SQLite and the free plan** before a second tenant (REQ-080, REQ-085, REQ-086).
9. **Retention policy and audit search** (REQ-010, REQ-088).
10. The assistant (REQ-070/071), e-invoice and e-way bill (REQ-039/040) when the pilot asks for them.
