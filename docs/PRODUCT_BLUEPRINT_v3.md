# Badri TradeFlow — product blueprint v3 (29 Nov 2026)

Decisions taken from your last three messages, the design that follows from them, and what is still needed from you. Companion: `docs/ANALYSIS_PRIVATE_PORTAL.md` (what is wrong today), `docs/DB_MODEL_v3.md` + `db/` (database, 83 tables, 56 passing checks).

## 0. What you asked for, and what I decided

| You said | Decision |
|---|---|
| Daily collections and orders arrive; **group by retailer** | One **retailer visit** = one shop on one day. Orders (from any channel), bills, delivery and money for that shop-day all hang off it. Everything on screen is shown per shop, not per transaction. |
| **Full blown online** | No offline mode and no offline receipt numbers. Receipt numbers are issued by the server at the moment of saving. If the network drops, the screen keeps what was typed and shows a big "மீண்டும் முயற்சி" (try again) button; a receipt is never created twice (idempotency). |
| **Only wholesale invoices use OCR** | OCR reads supplier (wholesale) invoices only. Collection and delivery sheets are retired: money, orders and delivery are captured digitally. Photo uploads for proof (UPI screenshot, cheque) are stored, not read. |
| **No more mocks; real; deploy** | No seeded fake data, no demo identity. A new business starts empty and is filled by an onboarding import. Section 11 says exactly what can and cannot be deployed from here. |
| **Delivery boys have little literacy** | A separate **Simple mode**: three buttons in the bottom bar, photos of shops, no typing, one action per screen (section 5). |
| **All reports, every filter, every role** | more than 50 reports with one shared filter bar, saved filters, scheduled sending and export logging (section 8). |
| **Missing roles?** | Yes. Section 2. |
| **50+ traders in the district, subscription** | Shared-database multi-tenant SaaS with plans, metering, GST subscription invoices, trial and grace, a support-access consent flow and a rollout plan (section 9). |

---

## 1. The daily flow, grouped by retailer

```mermaid
flowchart LR
    A[Order arrives<br/>Salesman · Phone · WhatsApp text/voice · Shop link · Office] --> B[Order inbox → Order]
    B --> C[Grouped under the shop's visit for the delivery date]
    C --> D[Warehouse pick list<br/>by shop, and total by product for loading]
    D --> E[Bill created from picked quantities]
    E --> F[Delivery run: one stop per shop]
    F --> G[Delivered / part / closed / refused]
    G --> H[Money taken at the door<br/>or later by the salesman]
    H --> I[Handover → owner approves → shop balance falls]
```

- **Visit** (`retailer_visit`): unique per shop per day. Several orders from one shop on the same day (for example a WhatsApp message at night and the salesman's order in the morning) become **one pick, one bill group and one delivery stop**.
- **Shop card** shows, in this order: today's orders, what is being delivered, money to collect (bill + older dues), money taken today (waiting / done), and shop balance. Same card for every role; each role sees only the buttons that are theirs.
- **Collections are grouped the same way:** a salesman's list is "shops I visit today", never a list of receipts.
- A weekly beat (for example "B.Mallapuram weekly Monday") generates its visits automatically on that weekday.

### Order intake channels (all land in one place)
| Channel | How | Notes |
|---|---|---|
| Salesman | Product tiles with case/piece counters, repeat last order | Works from the shop |
| Phone call | Office staff key it in on the *New order* screen | Shop search by Tamil/English name, code, phone, village |
| WhatsApp | Message or **voice note** lands in the **Order inbox**; staff convert it to an order in two taps | Voice notes matter: many shop owners will not type. Needs a WhatsApp Business account |
| Shop link | Shop opens a WhatsApp link, sees last items, taps counts | Phase 2 |
| Office | Manager creates on behalf | |

Cut-off time per tenant: orders after it join the next day's visit automatically, with a note.

---

## 2. Roles — you did miss some

| Role | Who | Home screen | Typical access |
|---|---|---|---|
| **Owner** | Trader | Today / approvals | Everything in the business, billing of the subscription |
| **Manager** *(new)* | Trusted second person, godown or office head | Today | Everything except subscription, user deletion and owner-only approvals |
| **Accounts** | Accountant, clerk | Money | Dues, bank match, cheques, supplier bills, reports; cannot count stock |
| **Cashier** *(new)* | Receives cash from salesmen and delivery staff | Cash desk | Receive and count handovers, prepare bank deposit; cannot approve shortages |
| **Purchase** *(new)* | Buys from wholesalers | Purchases | Supplier invoices (OCR), purchase orders, supplier payments (prepare only) |
| **Warehouse / Store keeper** | Godown | Receiving and stock | GRN, counts, damage, returns |
| **Packer / Loader** *(new)* | Picks and loads vehicles | Pick list | Simple mode: pick list by shop, tick when packed |
| **Salesman** | Takes orders, collects | Today's shops | Own beat only: orders, collections, own cash |
| **Delivery** | Delivers, often takes cash | Today's stops (Simple mode) | Own run only: deliver, take money, shop closed |
| **Supervisor** | Area/field supervisor | Exceptions | Read beats, resolve disputes and short stock, no money approvals |
| **Auditor / CA** *(new)* | Chartered accountant, GST consultant | Reports | Read-only everything, plus exports; no edits |
| **Retailer** *(external, new)* | Shop owner | WhatsApp link | Own bills, receipts, balance, order again, raise a dispute |
| **Platform Admin / Support / Billing / Sales partner** *(new, ours)* | SaaS operator | Platform console | Plans, tenants, usage, invoices; **support sees a trader's data only after the owner grants a time-limited consent** |

One person can hold several roles (an owner who also delivers). Permissions are a table (`role_permission`), so an owner can change what a role may do without a code change. Defaults ship with the product.

### Permission matrix (default)
✔ full, ◐ own beat or own work only, ✎ prepare only (someone else approves), 👁 read only, – none

| Module | Owner | Mgr | Acct | Cash | Purch | Store | Pack | Sales | Deliv | Super | Audit |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Orders | ✔ | ✔ | 👁 | – | – | 👁 | 👁 | ◐ | 👁 | 👁 | 👁 |
| Pick / pack | ✔ | ✔ | – | – | – | ✔ | ✔ | – | – | 👁 | 👁 |
| Bills | ✔ | ✔ | ✔ | – | – | 👁 | – | 👁 | 👁 | 👁 | 👁 |
| Delivery | ✔ | ✔ | 👁 | – | – | 👁 | 👁 | 👁 | ◐ | ✔ | 👁 |
| Collect money | ✔ | ✔ | ✔ | ✔ | – | – | – | ◐ | ◐ | – | 👁 |
| Cash handover | ✔ | ✔ | ✎ | ✔ | – | – | – | ◐ | ◐ | 👁 | 👁 |
| Approve shortage / reversal | ✔ | ✔ | – | – | – | – | – | – | – | – | – |
| Bank match, cheques | ✔ | ✔ | ✔ | ✎ | – | – | – | – | – | – | 👁 |
| Supplier invoice (OCR) | ✔ | ✔ | ✔ | – | ✔ | 👁 | – | – | – | – | 👁 |
| Goods receipt, stock | ✔ | ✔ | 👁 | – | ✎ | ✔ | – | – | – | 👁 | 👁 |
| Supplier payment | ✔ | ✎ | ✎ | – | ✎ | – | – | – | – | – | 👁 |
| Retailers, products | ✔ | ✔ | ✔ | – | ✔ | – | – | 👁 | 👁 | 👁 | 👁 |
| Reports | ✔ | ✔ | ✔ | ◐ | ◐ | ◐ | – | ◐ | ◐ | ✔ | ✔ |
| Users, settings | ✔ | ◐ | – | – | – | – | – | – | – | – | – |
| Audit log | ✔ | ✔ | 👁 | – | – | – | – | – | – | 👁 | ✔ |

The API checks this on every call; hiding a button is never the protection.

---

## 3. Menus and icons

Icons are one library (**Lucide**, open source) so every screen looks the same. Every icon has its Tamil word beside it; never icon alone, never word alone. Bottom bar on phones, left menu on a desk.

| Role | Menu (icon · Tamil · English) |
|---|---|
| **Delivery (Simple mode)** | `Truck` இன்றைய கடைகள் · `IndianRupee` என் பணம் · `Phone` உதவி |
| **Packer (Simple mode)** | `PackageCheck` எடுக்க வேண்டியவை · `Truck` வண்டி ஏற்று · `Phone` உதவி |
| **Salesman** | `Store` இன்றைய கடைகள் · `ShoppingCart` ஆர்டர் · `IndianRupee` வசூல் · `Wallet` என் பணம் |
| **Cashier** | `Wallet` பண மேசை · `Landmark` வங்கிக்கு · `Search` தேடு |
| **Warehouse** | `PackageCheck` எடு/ஏற்று · `Boxes` சரக்கு · `ClipboardCheck` எண்ணிக்கை · `Undo2` திரும்பல் |
| **Purchase** | `ScanLine` சப்ளையர் பில் · `FileText` ஆர்டர்கள் · `Building2` சப்ளையர்கள் |
| **Accounts** | `IndianRupee` பணம் · `Landmark` வங்கி · `FileText` பில்கள் · `BarChart3` அறிக்கைகள் |
| **Owner / Manager** | `LayoutDashboard` இன்று · `ShieldCheck` ஒப்புதல் · `ShoppingCart` ஆர்டர் · `Truck` டெலிவரி · `IndianRupee` பணம் · `Store` கடைகள் · `Boxes` சரக்கு · `ScanLine` சப்ளையர் · `BarChart3` அறிக்கைகள் · `Users` ஆட்கள் · `Settings` அமைப்பு |
| **Auditor** | `BarChart3` அறிக்கைகள் · `ScrollText` தணிக்கை பதிவு |
| **Platform** | `Building2` வணிகங்கள் · `CreditCard` சந்தா · `Gauge` பயன்பாடு · `LifeBuoy` ஆதரவு |

Owner menu: 11 items on a desk, but on a phone only the first five show, the rest under `Menu` (☰ மேலும்). Field roles never have more than four.

Tamil words here are working terms; a native speaker reviews every label before the pilot.

---

## 4. Colour code

Traffic-light rules for **state** (what a person must understand without reading); one colour per **area** (so a tile is recognised at a glance). All pairs below were measured; the minimum accepted is 4.5 : 1.

| Meaning | Colour | Used for | Contrast |
|---|---|---|---|
| **Go / done / money in** | Green `#15803D` (tint `#DCFCE7`, text `#14532D`) | Confirm buttons, cleared money, delivered | white on green 5.0; text on tint 8.3 |
| **Wait** | Amber tint `#FEF3C7`, text `#7C2D12` | Waiting for approval, pending, not yet cleared | 8.4 |
| **Stop / problem** | Red `#B91C1C` (tint `#FEE2E2`, text `#7F1D1D`) | Shortage, failed, cancel, overdue | 6.5 / 8.2 |
| **Neutral action** | Ink `#1F1A17` on cream `#FFF8EF` | Normal text and background | 16.4 |
| Muted text | `#5C5048` on cream | Help lines | 7.4 |

| Area | Colour | Where it appears |
|---|---|---|
| Brand | Orange `#C2410C` | Logo, top bar only (white on it 5.2) |
| Orders | Blue `#1D4ED8` (tint `#DBEAFE`) | Order tiles, order badges (6.7 / 8.5) |
| Delivery | Purple `#6D28D9` (tint `#EDE9FE`) | Delivery stops, run sheet (7.1 / 9.2) |
| Stock | Teal `#0F766E` (tint `#CCFBF1`) | Stock, GRN, counts (5.5 / 8.4) |
| Purchase | Brown `#92400E` | Supplier invoices, payables (7.1) |
| Money | Green (same as "done") | Collections, cash, bank |

Rules: red is only ever a problem or a cancel, never decoration. Colour is never the only signal; each status also has a **shape** (clock, tick, cross) and a **word**. Large text (18px+), buttons 56px high or more.

---

## 5. Delivery boy and packer: Simple mode

Design test: a person who cannot read a sentence must still finish the day without help.

**Home — "இன்றைய கடைகள்"**: a vertical list of **big shop cards in route order**. Each card: the **shop's photo** (shop front or board), the Tamil name in 24px, a **status icon** (clock waiting / tick done / cross closed), the amount to collect. The next shop is highlighted and pinned at the top. No filters, no search, no menus beyond the three bottom buttons.

**Open a shop** (one screen, four big buttons, nothing to type):

| Button | Icon | What happens |
|---|---|---|
| கொடுத்தாச்சு | green `CircleCheck` | Delivered everything. Ask nothing more. |
| பணம் வாங்கினேன் | green `IndianRupee` | Go to money: amount (default = what the shop should pay, big number pad, "முழுதும்" full / "பாதி" half), picture of mode (cash, UPI, cheque), read-back in Tamil words, confirm. |
| சில பொருள் இல்லை | amber `PackageMinus` | Part delivery: tick the items not given, with a + / − counter. |
| கடை பூட்டியிருக்கு | red `DoorClosed` | Shop closed or refused: pick a picture reason. Visit goes back to the manager. |

**Always:** confirm in words ("₹ 5,000 · ஐந்தாயிரம் ரூபாய் · ரொக்கம் · குமார் மளிகை"), a green tick and a sound after saving, a 5-minute **undo**, and a **call the owner** button on every screen that dials in one tap. A speaker button reads the screen aloud in Tamil (phase 2).

**Cash at the end of the day:** a picture of each note (₹500, ₹200 …) with a − / + counter; the screen then says "மொத்தம் ₹34,172" and sends to the cashier. The delivery boy never sees the expected amount before counting and never sees shop balances for other shops.

**Packer:** pick list by shop (photo, name), a tick per item with the count; the last tick says "ஏற்றலாம்" (ready to load).

**Sign-in:** phone number + 4-digit PIN, remembered on the phone; the owner can reset a PIN and revoke a lost phone. No passwords, no email.

**What they never see:** margins, supplier names, other shops' dues, settings, reports.

---

## 6. Supplier invoice (wholesale) → database

OCR is for **wholesale invoices only**. Other documents are digital from the start.

```mermaid
flowchart LR
    A[Photo or PDF<br/>app · WhatsApp · email] --> B[Private storage + hash<br/>duplicate check]
    B --> C{e-invoice QR?}
    C -- yes --> D[Read signed QR: exact invoice data]
    C -- no --> E[OCR + table extraction<br/>Azure Document Intelligence]
    D --> F[Draft invoice]
    E --> F
    F --> G[Review screen: photo left, fields right<br/>problems highlighted]
    G --> H{Accounts confirms}
    H --> I[Purchase invoice + lines saved]
    I --> J[Payable posted once]
    I --> K[Awaiting goods receipt]
    K --> L[Warehouse counts → stock added]
```

Checks on the draft, each shown as a plain problem on the review screen:
- Same supplier + invoice number already exists → **duplicate**, cannot save.
- Printed total ≠ lines + tax + round-off → shows the difference and the likely row.
- GST rate or HSN differs from the product master → warn.
- Supplier GSTIN not found or invalid → warn.
- Product line does not match our catalogue → **NeedsMapping** (pick the product; the choice is remembered as an alias for next time) or **NewProduct**.
- Quantities in cases + pieces, free goods, scheme discounts, batch and expiry inside the description (as on the Maha invoice) are parsed into columns.
- Missing page (the Himalaya invoice says "continued in page 2") → blocked until all pages are present.
- Rotated or skewed photo → auto-rotate, show the page for a human check.
- Handwritten marks ("entry done", "8 cts") are kept as notes, never as data.

Approving an invoice never adds stock; **only a posted goods receipt does**. Cost of OCR is metered per page against the plan (section 9).

---

## 7. Menus in practice: what each owner screen contains

| Screen | Contents |
|---|---|
| **இன்று / Today** | Tiles: orders to confirm, to pick, out for delivery, money waiting for approval, cash to bank, UPI to check, shops overdue, new voice notes. Tap a tile → the list, already filtered. |
| **ஒப்புதல் / Approvals** | One card per item (cash close, shortage, reversal, HC, supplier payment, stock adjustment). Approve or reject with picked reasons. |
| **ஆர்டர் / Orders** | Inbox, orders by shop and date, pick lists, new order |
| **டெலிவரி / Delivery** | Runs, stops, live status, exceptions |
| **பணம் / Money** | Collections, cash desk, bank and UPI match, cheques, deposits, shortages |
| **கடைகள் / Shops** | Shop list with search, shop card (bills, receipts, statement, balance, notes), merge duplicates, block/unblock |
| **சரக்கு / Stock** | On hand, batches and expiry, counts, damage, returns |
| **சப்ளையர் / Suppliers** | Invoices (OCR inbox), purchase orders, payables, payments, claims |
| **அறிக்கைகள் / Reports** | Section 8 |
| **ஆட்கள் / People** | Users, roles, PIN reset, devices, beats |
| **அமைப்பு / Settings** | Business, tax, numbering, cut-off time, permissions, subscription |

---

## 8. Reports

One screen layout for every report: **filter bar on top → summary strip → table → export**.

**Shared filters (any report uses the ones that apply):** date range (today, yesterday, this week, month, financial year, custom) · beat/route · salesman · delivery person · shop (type-ahead on Tamil or English name, code, phone, village) · product, brand, category · supplier · payment mode · status · amount range · bill, receipt, order or UTR number · warehouse · "group by" (shop, beat, person, product, day, month).
**Every report:** save the filter set with a name, share it with a role, schedule it (daily, weekly, monthly on WhatsApp or email), export (screen, CSV, Excel, PDF, WhatsApp), and every export is logged (who, what, when).
**Scope:** each role sees only what it is allowed to (a salesman's reports show his beat only).

| Area | Reports |
|---|---|
| **Sales and orders** | Day book · Sales by shop · by product/brand · by beat · by salesman · Order fill rate (ordered vs supplied) · Orders by channel · Cancelled and held orders · New / lost shops |
| **Collections** | Collection register (every receipt) · By mode · By salesman / delivery person · By beat · Pending-not-cleared receipts · Cancelled / reversed receipts |
| **Dues** | Shop dues (outstanding) · Dues **ageing** (0–7, 8–15, 16–30, 31–60, 60+) · Overdue by beat/salesman · Credit-limit breaches · Shop statement (shareable) · Promise-to-pay list |
| **Cash and bank** | Handover register · Shortages and excess · Cash in hand today · Deposit register · UPI/bank unmatched · Cheque register (received, deposited, cleared, bounced) |
| **Delivery** | Run sheet · Delivery performance (on time, part, closed, refused) · Returns and shortages at the door · Stops per person |
| **Stock** | Stock on hand · Batch and expiry (near expiry) · Slow / dead stock · Reorder suggestions · Stock movement ledger · Count variances · Damage and return |
| **Purchase** | Purchase register (GST input) · Supplier payables and ageing · Supplier-wise purchases · Goods received vs invoiced · Claims on suppliers · OCR review queue and accuracy |
| **Accounts** | GST summary by rate · Credit notes · Trial summary of receivable and payable · Profit by product *(after cost is captured from purchase)* |
| **People and audit** | Staff activity · Logins and devices · **Audit log** (who changed what, from where, with before/after) · Export log |
| **Platform (our team only)** | Traders by district and status · Trials ending · Subscriptions due and failed · Usage against plan (users, shops, OCR pages, WhatsApp messages) · Churn and growth |

Reports read the database **views and journals**, not stored totals, so a report always agrees with the books. The catalogue itself is a table (`report_definition`) so reports can be added without changing the app.

---

## 9. SaaS for 50+ traders across the district

### Tenancy and safety
- **One shared database, every row tagged with its trader**, and the database itself refuses cross-trader links (tested). Add Azure SQL row-level security so even a bug in the app cannot read another trader's rows. Comfortable for several hundred traders; a very large trader can later move to its own database.
- Backup per database with point-in-time restore; **per-trader data export** (CSV/Excel) at any time, and on leaving.
- Operator staff cannot read trader data unless the owner grants **time-limited support access** (`support_access_grant`); every look is audited.

### Plans, limits and billing
- Plans are rows (`plan`): users, shops, OCR pages per month, WhatsApp messages per month, and feature flags. **Prices are your decision**; the structure allows a monthly or yearly price per plan.
- Metering (`usage_counter`): active users, shops, OCR pages, WhatsApp messages, bills, receipts per month. At 80% the owner is warned in Tamil; at the limit the feature pauses with a clear message (never the money screens).
- Billing: a GST **subscription invoice** per period (`subscription_invoice`). Trial → active → past due → grace → suspended (read-only, never deleted). Payments by UPI AutoPay / card through a payment provider (Razorpay or similar; you open the account).
- One live subscription per trader (enforced by the database).

### Onboarding a new trader (the same wizard for trader 1 and trader 50)
1. Sign-up (owner phone, business name, GSTIN, district).
2. Import **shops** (Excel template with Tamil and English names, phone, village, beat), **products** (code, name, HSN, GST, MRP, pack size), **opening dues** (by bill, with date) — each with a **dry run** that shows errors before saving, and owner approval of the opening balances.
3. Add people and roles, assign beats, set PINs.
4. Set cut-off time, numbering, bank accounts, tax settings.
5. First day in "shadow week": paper and app side by side, with a daily mismatch report.

### District rollout (suggested)
Pilot with Badri Traders → 3–5 traders in the same district → open sign-up through **sales partners** (a platform role) who onboard traders and get a commission report. Tamil-first support line and a one-page WhatsApp guide per role.

---

## 10. All the possibilities, and what the product does

| Situation | Behaviour |
|---|---|
| Shop is closed / refuses | Stop marked, reason by picture, visit returns to the manager, order stays open |
| Part delivery | Items short are recorded; bill is adjusted or a credit note raised; stock returns |
| Wrong item / damaged at the door | Return line with disposition (resaleable, damaged, expired) |
| Shop pays more than the bill | Excess held as an unallocated credit on the shop, shown on the next visit |
| Shop pays an old bill | Allocated to that bill, or held by its old number until it exists |
| Shop pays less / part pays | Allocated oldest bill first by default, salesman can pick |
| Shop over credit limit | Warning on order; owner/manager override with reason |
| Two orders from one shop same day | One visit, one pick, one delivery |
| Order after cut-off | Goes to the next delivery date with a note |
| Duplicate order (same items minutes apart) | Warning "similar order exists" |
| Stock short for an order | Pick short with a reason; part supply or back-order |
| Price changed after order | Bill uses the price at billing; difference shown to the manager |
| Bill edited after packing | Allowed only before delivery; creates a revision, audited |
| Salesman collects, delivery boy delivers | Both attached to the same visit; each money row names who took it |
| Wrong shop on a receipt | Cancel before handover; reversal with approval after clearing |
| Cash short or excess | Saved as a shortage/excess item for the owner to decide |
| UPI to the wrong account / not found | Stays waiting; never reduces dues until matched |
| Cheque bounces | Status bounced, charge added, dues restored |
| Handover rejected | Receipts released back to "captured" |
| Phone lost / staff leaves | Revoke the device and the user at once |
| Wrong PIN many times | Locked; owner resets |
| Day closed with items waiting | Blocked until approved or moved |
| Supplier invoice duplicate | Blocked at upload by hash and by number |
| OCR misreads | Human review screen; nothing posts without confirmation |
| Goods short / damaged at the godown | Supplier claim; payable follows the policy |
| Near-expiry stock | Expiry report; discount list |
| GST rate changes | Effective-dated rate history |
| Sunday / holiday | Beat calendar with holidays; visits roll forward |
| Shop merged or renamed | Merge keeps all history; old spellings become aliases |
| Tenant stops paying | Grace, then read-only; data kept and exportable |
| Network drops mid-save | Screen keeps the entry; retry never double-creates |

---

## 11. Real, tested and deployed: the honest status

**What exists and is tested now:** the database design (83 tables; the scripted day plus visits, SaaS, roles and reports passes 56 checks in SQLite).

**What is not built yet:** the new API, the Tamil screens, OCR, reports, billing. No amount of design replaces that work; section 12 gives the order.

**What I cannot do from this environment:**
- **Deploy.** No Azure credentials and no network route to Azure or NuGet from here, and the GitHub app that would let me push is not installed. I can build and test locally and give you a deploy package, an Azure script and a GitHub Actions workflow that you or CI run.
- **Compile .NET.** There is no .NET SDK here and no way to install one. This is why I am asking you about the technology stack (below).
- **Read live OCR.** Needs an Azure Document Intelligence resource and key.

**Accounts you need to open** (cost and approval, so yours to decide): Azure subscription (you have `badritradersPOC`) with an App Service plan above Free, Azure SQL, Blob Storage, Document Intelligence, Key Vault; a WhatsApp Business account with approved Tamil templates; SMS provider with India DLT registration (optional); a payment provider for subscriptions; a domain name.

**Public vs private:** `Badri-Public` stays the marketing site. The real application gets its own App Service, with sign-in, a managed database and no development switches. The development-only API in `main` must never be deployed; it is replaced, not hardened.

---

## 12. Build order

1. **Foundation:** schema + migrations, sign-in (phone + PIN), roles and permissions, audit, tenant onboarding import.
2. **Money path:** shops, bills, visits, collection, handover, approvals, dues. Simple-mode delivery app.
3. **Orders and delivery:** order inbox, orders, pick lists, bills from orders, delivery runs.
4. **Supplier invoice OCR → purchase invoice → goods receipt → stock.**
5. **Reports:** the shared filter bar and the 50+ reports, saved filters, schedules, export log.
6. **SaaS layer:** plans, metering, subscription invoices, platform console, support access.
7. **Hardening:** row-level security, load test for 50 traders, backup/restore drill, security test, Tamil review, trader training.

Each step is demonstrated on a real tenant with no demo data.
