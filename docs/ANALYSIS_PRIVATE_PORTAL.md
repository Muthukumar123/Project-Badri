# Badri TradeFlow — private portal review (29 Nov 2026)

Scope: everything behind the login in `main` (`src/TradeFlow.Api`, `web/`, tests) checked against the v2.0 requirements, the seven real documents, and the people who will use it: salesmen, helpers and shop owners in Dharmapuri district who read Tamil more comfortably than English and may read little.

> **Update 29 Nov (later):** the product is now **online only** (no offline queue, no offline receipt-number blocks) and **OCR is for wholesale supplier invoices only**; collection and delivery sheets are captured digitally. Where this review mentions offline use or sheet upload (W1, W5, section 5.2 rule 7, decision 3), `docs/PRODUCT_BLUEPRINT_v3.md` replaces it.

Companion files: `docs/DB_MODEL_v3.md` (new database), `db/` (schema, ERD, tests).

---

## 1. Bottom line

1. **The portal is a developer demo, not yet a workflow.** It has five tabs, and only the owner's view exists. There is no screen for approving cash, verifying UPI, accepting an earlier collection (HC), adding an opening bill, or reading the audit log, even though the API has endpoints for all of them.
2. **Money rules are mostly right in intent but there are 14 findings, 5 of them high** (section 3). The worst: a double tap on *Record Receipt* creates two receipts, because the screen invents a new idempotency key on every click.
3. **The screen is not usable by the intended people.** It is English-heavy, jargon-heavy, text-only, and built for an owner at a desk. White text on the orange buttons has a contrast of 2.8:1 (minimum for readable text is 4.5:1).
4. **The database cannot carry the workflows.** No users, beats, receipt numbers, cheques, cash-bag contents, shortages, ledger, stock or purchase tables. Note counts are not even saved. A new 83-table model is in `db/` and is tested against a full scripted day (56 checks pass).
5. **Nothing here is production-safe yet** (forged `X-Dev-*` headers, SQLite, `EnsureCreated`). That gate stays until sign-in and migrations exist.

---

## 2. What exists today

| Area | Built | Not built |
|---|---|---|
| Retailers | Create with free-text beat | Edit, phone, address, GSTIN, credit limit, route order, search, duplicate check |
| Bills | Opening bill API | Any screen; sales invoices, lines, products |
| Collections | Capture cash/UPI/bank/cheque, part payment, idempotency key, over-payment check | Receipt number, share to shop, undo/cancel, cheque states, bill picker with balance, per-salesman list |
| Cash | Count by denomination, one submission a day, owner approve (API only) | Owner screen, reject/recount, shortage handling, "Others" box, bank deposit |
| UPI/bank | Demo "verify" button (API only) | Bank statement match, fail/reject |
| HC (earlier collections) | Create and decide (API only) | Screen, link to receipt book, effect on legacy bills |
| Documents | Metadata row only | Upload, OCR, review, mark/total checks |
| Sign-in | Forgeable headers | Real users, roles per person, beat-level access |
| Reports | Retailer due list | Day summary, salesman, beat, ageing, cash |
| Delivery, supplier invoices, GRN, stock, returns, credit notes, payables | — | All of R2–R3 |
| Tests | 4 unit tests of the money helpers | API, database, UI tests |

---

## 3. Workflow bugs in the current code

| # | Severity | Where | What goes wrong | Fix |
|---|---|---|---|---|
| B1 | **High** | `web/src/main.tsx:13` | `Idempotency-Key` is `crypto.randomUUID()` on every request, so a double tap, a slow network retry or a re-submit after an error creates **a second receipt**. The button is also not disabled while saving. | One key per receipt form, created when the form opens, reused on retry; disable the button while sending. Server also stores the result (`idempotency_record`). |
| B2 | **High** | `Program.cs:112-122` | Approving a cash handover marks **every receipt Cleared even when the bag is short or over**. The difference only lives in a free-text reason. Nobody owns the shortage. | Approval clears receipts and writes a `cash_shortage` row the owner must decide on (recover, write off, waive). |
| B3 | **High** | `Program.cs:99-100`, `Domain.cs` | The **note counts are never saved**, only the total. A recount or dispute cannot be checked. Receipt ids are stored as a JSON string, so the database cannot stop one receipt joining two handovers. | `cash_denomination` and `cash_handover_receipt` tables with a unique live link per receipt. |
| B4 | **High** | `Program.cs:95`, `TradeDb.cs` | **One handover per salesman per day**. A second beat, a late collection or a rejected count has nowhere to go. There is no reject/recount action at all. | Many handovers per day, each numbered, with Submitted / Approved / Rejected / Recount. |
| B5 | **High** | `Program.cs:54`, `:177` | If `mode` is missing from the request it silently becomes **Cash** (the enum's first value). Cash is the mode that skips verification. | Make mode required (nullable in the request type, reject when null). |
| B6 | Medium | `Program.cs:141-155` | Retailer due ignores accepted HC amounts that are tied only to an old bill number, never reduces `UnspecifiedOpeningDue`, and counts "Unallocated" receipts in any state. Totals on the dues screen can be wrong without any error. | Ledger-based balance (`ar_entry`): one signed row per event, balance is a sum. |
| B7 | Medium | `Program.cs:59-66` | Remaining-balance check reads then inserts with no transaction, so two salesmen can overpay the same bill. Receipts against an old bill number (no bill row) have **no cap at all**. | Insert and check in one transaction; row version on the bill; cap from the ledger view. |
| B8 | Medium | `Program.cs` (no route), `Domain.cs` (`Reversed` state) | There is **no way to cancel or reverse a wrong receipt**. The state exists but nothing sets it. | Cancel before handover (salesman, with reason), reversal after clearing (owner, approval request, reversal ledger row). |
| B9 | Medium | `Program.cs:76-78`, `:141` | Any role, including a salesman, can list **all** collections and **all** shops' dues. Not limited to their beat. | Beat-level access from `beat_staff`; salesman sees only his shops and his own receipts. |
| B10 | Medium | `web/src/main.tsx:28` | For an old bill the app calls the browser `prompt()`, and if the user cancels it saves the bill number as `UNKNOWN`. Junk data, and `prompt()` is hostile on a phone. | In-screen number field, required, with a list of that shop's open bills first. |
| B11 | Low | `web/src/main.tsx:21` | Cash date defaults to the **UTC** date; the server uses IST. Between midnight and 05:30 IST the screen offers yesterday. | Use the tenant's timezone for every business date. |
| B12 | Low | `TradeDb.cs` | Bill number is unique per tenant only. Paper bill numbers (4 digits) will repeat in the next financial year. | Unique on (financial year, bill number). |
| B13 | Low | `Domain.cs` | Audit rows hold only an action name and id: no before/after, role, device or reason. | `audit_event` with old/new JSON, reason, device. |
| B14 | Low | `Domain.cs` (`Rules`) | Denominations list has ₹1, 2, 5 but not ₹2000 (still on the paper form) and no separate coin total (the Santhosh sheet has a "coins" line). | Allow 2000; keep coins as a separate amount. |

Not bugs, but worth knowing: server correctly refuses to start outside Development; amounts use decimal rounding checks; unit tests for the money helpers are sound.

---

## 4. Missing features, by workflow

Priority: **P0** = pilot cannot run a day without it, **P1** = needed for daily use after week 2, **P2** = later releases.

| Workflow | Missing | Priority |
|---|---|---|
| **W0 Sign-in and roles** | Real users, phone number + 4-digit PIN (OTP only to enrol), one person with several roles, beat access, device list, revoke a lost phone | P0 |
| **W1 Capture a collection** | Shop list for *my beat* in route order, open-bill list with balance, quick amounts ("full bill", "half"), receipt number, confirm screen, share receipt (WhatsApp/SMS/print), cancel-before-handover, clear retry if the network drops | P0 |
| **W2 Cash handover** | Expected-cash shown *after* counting, notes + coins, Others box classified (fuel, extra cash, not money), shortage record, owner approve/reject/recount, bank deposit slip | P0 |
| **W3 UPI, bank, cheque** | Per-mode details (UTR, cheque no/date/bank), bank statement import and match, cheque deposited/cleared/bounced with charges, "failed" path | P0 UPI, P1 cheque |
| **W4 Old bills and HC** | Opening-balance import with dry run and owner approval, receipts held by old bill number until the bill exists, HC accept/reject screen, link to the paper receipt | P0 |
| **W5 Sheet and invoice upload** | Real file upload, duplicate check by hash, rotation, extraction review side-by-side, handwritten total vs computed, paper marks (circle, tick, G/P) kept as data to confirm | P1 |
| **W6 Retailer dues** | Ledger-based dues, ageing buckets, overdue list per beat, credit limit warning, statement to share with a shop | P0 dues, P1 ageing |
| **W7 Day close** | Owner day-end screen (cash cleared, UPI cleared, pending, shortages, unapproved), lock the day | P1 |
| **W8 Delivery** | Beat run sheet, delivered / part / shop closed, proof (receiver name, photo), shortages | P2 (R2) |
| **W9 Supplier bills and stock** | Invoice review, GRN with counts and batches, stock journal, supplier payable and payments with approval, claims, reorder | P2 (R2–R3) |
| **W10 Returns and credit notes** | Return with disposition, credit note approval, effect on dues and stock | P2 |
| **W11 Reports** | Day summary, salesman-wise, beat-wise, pending approvals | P1 |
| **W12 Owner tools** | Maker/checker approvals inbox, audit log viewer, retailer edit/merge, alias list for scan matching | P1 |
| **W13 SaaS** | Tenant sign-up, plans and seats, support access with consent | P2 (R4) |

---

## 5. UI and Tamil usability

### 5.1 What is wrong now

| Problem | Evidence in the code |
|---|---|
| Mostly English, even in "Tamil mode" | Headline "Business Control", KPI labels "Received, not cleared", messages ("Cash difference requires reason"), placeholders, and the status words (`Cleared`, `BankAwaitingVerification`) are English |
| Developer text shown to users | Error banner says "Start the .NET API on port 5090"; a red DEMO ONLY badge and a long English warning sit on every screen |
| Jargon | Pending, cleared, unallocated, opening balance, metadata draft, idempotency, reference |
| One screen for everyone | Hard-coded owner identity; no salesman home, no warehouse home |
| Too many choices at once | The shop is a drop-down of every shop; payment mode is a drop-down; nine note inputs in a grid |
| No feedback that reassures | No receipt after saving, no "₹ 5,000 – ஐந்தாயிரம் ரூபாய்" read-back, no undo, no sound or colour change |
| Small and low-contrast text | 11–13px text in 7 places; grey help text at 3.9:1; white on orange buttons at 2.8:1 |
| Tabs scroll sideways | Five text tabs hide the last ones on a small phone |
| Missing screens | Approvals, UPI check, HC, audit, opening bills, shop edit |
| Everything in one 45-line file with minified CSS | Hard to review, test or translate |

### 5.2 Design rules for the new screens

1. **Tamil first, English second line** (small), chosen per user. Every label is a Tamil word plus an icon. No sentence longer than ten words.
2. **One question per screen** on the money path. Large buttons (56px high or more), 18px minimum text, contrast 4.5:1 or better. Use dark brown text on cream; use dark orange (#9a3412) on white or white on dark orange instead of white on bright orange.
3. **Pick, don't type.** Shops as big tiles in route order; mode as four big pictures (cash, UPI, cheque, bank); amount with a number pad and "full bill" / "half" buttons.
4. **Always confirm in words.** "₹ 5,000 · ஐந்தாயிரம் ரூபாய் · ரொக்கம் · குமார் மளிகை" with Confirm and Back. After saving, show a green tick and the receipt, then **Share on WhatsApp**.
5. **Colour plus shape plus word** for status: orange clock "காத்திருக்கு" (waiting), green tick "முடிந்தது" (done), red cross "பிரச்சனை" (problem). Never colour alone.
6. **Plain money words.** "வசூல்" collected, "பாக்கி" balance due, "ஒப்படைப்பு" handover. Replace "cleared/pending" with done/waiting.
7. **Safe by default.** Undo for 5 minutes before handover; no delete; the app never loses a receipt when the network drops (saved on the phone, "அனுப்பப்படவில்லை" until synced).
8. **Voice help (P2):** a speaker button that reads the screen in Tamil.
9. Tamil labels in this document are working terms. **A native Tamil speaker on the team must review every label** before UAT.

### 5.3 Screens by role

**Salesman (phone, one hand)**

```
Home                    Shop                     Amount
┌───────────────────┐   ┌───────────────────┐   ┌───────────────────┐
│ இன்றைய கடைகள்     │   │ குமார் மளிகை       │   │ எவ்வளவு?          │
│ Bommidi  8 / 22   │   │ பாக்கி ₹ 8,420     │   │      ₹ 1,376      │
│ [ குமார் மளிகை ]  │   │ பில் 6296  ₹1,376 ✓│   │ [முழு பில்][பாதி] │
│ [ சக்தி ]         │   │ பில் 6163  ₹2,168  │   │  1 2 3 / 4 5 6 …  │
│ [ ராஜா ]          │   │ [ வசூல் செய் ]     │   │ [ அடுத்து ]       │
│ ───────────────── │   └───────────────────┘   └───────────────────┘
│ [ நாள் முடிவு ]   │
└───────────────────┘
Mode (4 pictures) → Confirm in words → Receipt + Share → back to Home
```
Home also shows a cash-in-bag total and "இன்னும் அனுப்பவில்லை" (not yet synced) count. **End of day** walks through: notes (500, 200, 100 …), coins, Others, then the difference and Submit.

**Owner / Accounts**: *Today* with four tiles (waiting for approval, cash to deposit, UPI to check, shops overdue) → approval inbox (one card per item, Approve / Reject with a spoken-style reason list: short cash, wrong amount, other) → shop dues → day close.

**Warehouse (R2):** Today's receipts and dispatches, count screen with big +/- buttons.

---

## 6. The workflows, corrected

Principles: money is **captured, then cleared, then posted**. Only cleared money changes what a shop owes. Every step has a person, a time and an audit row. Corrections are new rows, never edits.

### W1–W3 Collection to ledger
```mermaid
stateDiagram-v2
    [*] --> Captured: salesman records, receipt shared
    Captured --> Cancelled: salesman or owner, with reason
    Captured --> InHandover: cash joins a submitted handover
    InHandover --> Captured: handover rejected (receipt released)
    InHandover --> Cleared: owner approves the handover
    Captured --> Cleared: UPI/bank matched to bank credit, or cheque cleared
    Captured --> Failed: UPI not found, cheque bounced
    Cleared --> Reversed: owner approval, reversal ledger row
```
Posting rule: **when a receipt becomes Cleared**, write one `ar_entry` (credit, key `receipt:<id>:cleared`) per allocation. The key is unique, so retries cannot post twice.

### Cash handover
`Draft` (counting) → `Submitted` → `Approved` / `Rejected` / `RecountRequested`. On submit the server fixes the expected amount from the live cash receipts, never from what the phone says. Difference is saved. A non-zero difference needs a reason; on approval it becomes a `cash_shortage` the owner decides. The **Others** box is classified into expense, extra cash or not money before approval. Approved handovers go into a **bank deposit**.

### Old bills and HC
Opening balances are imported with a dry run and approved by the owner. A receipt for a bill that is not in the system is saved by its old bill number and stays *unallocated* until the bill exists. HC amounts are *unproven* and do **not** reduce the balance until the owner accepts them with a reason (then an `EarlierCollection` ledger row is posted).

### Sheets and invoices
Upload → duplicate check → extract → review with the handwritten total shown against the computed one → human confirms → *only then* receipts, allocations or invoices are created. Approving a supplier invoice never adds stock; only a posted GRN does.

### Day close
Owner closes the day when no receipts are waiting for approval. A closed day is locked; later fixes are reversals dated today.

---

## 7. The new database

Full detail and the old-to-new mapping are in `docs/DB_MODEL_v3.md`. In short:

- **83 tables** in eight areas: identity and settings, masters, documents, sales and delivery, collections and cash, retailer ledger, purchase and stock, audit and messaging.
- **Tenant safety in the database:** every foreign key includes the tenant, so a row cannot point at another business's row.
- **Ledgers are journals:** `ar_entry`, `ap_entry`, `stock_movement`, `audit_event` cannot be updated or deleted.
- **Money is whole paise, stock is whole pieces**, so sums are exact on SQLite and Azure SQL.
- **Receipt numbers come from the server** at the moment of saving (online only).
- Tested: `python3 db/test_model.py` runs a full day (eleven cash receipts from the Bommidi sheet, a ₹6 short bag, a pending-then-verified UPI payment, HC, supplier bill and GRN) and **56 checks pass**. The Azure SQL script is generated from the same model but has **not** been run on a live server.

---

## 8. Decisions needed from the owner

| # | Decision | Suggested default |
|---|---|---|
| 1 | Who bears a cash shortage, and under what amount is it waived? | Owner decides each time; waive under ₹10 |
| 2 | When does a cheque reduce the shop's balance? | Only after the bank clears it |
| 3 | Receipt number format and who issues it | One series per tenant, issued by the server |
| 4 | How does a shop get its receipt? | WhatsApp link first, SMS later (SMS needs DLT registration), printed copy if a Bluetooth printer is bought |
| 5 | Staff sign-in | Phone number + 4-digit PIN; one-time code only when a phone is first added |
| 6 | Salesman sees whose dues? | Only shops on his beats |
| 7 | Financial year for bill numbers | April–March |
| 8 | Who reviews the Tamil labels? | A named native speaker, before UAT |

---

## 9. Suggested build order

1. **Foundation:** new schema with migrations, sign-in, roles and beat access, idempotency, audit. Remove the demo identity.
2. **Salesman app (Tamil):** beat shop list, capture, confirm, receipt share, end-of-day count.
3. **Owner console:** approvals inbox (cash, UPI, HC, reversal), shortages, deposits, dues, day close.
4. **Opening balances and old-bill handling,** then **sheet upload and review**.
5. **R2 and later:** delivery, supplier invoices, GRN, stock, returns, credit notes, payables, reports.

Pilot gate stays as in `docs/DEPLOYMENT.md`: no public use of the real app until sign-in, migrations and the owner's written agreement are in place.

---

## 10. Checked and unchecked

Checked: every finding in section 3 was read in the code (line numbers above); the new schema loads in SQLite and passes the scripted day; contrast and font sizes were measured from `style.css`.
Not checked: nothing was run in a browser or on a phone (no .NET SDK in this environment); the Azure SQL script has not been executed; Tamil labels are working terms awaiting review; B5 follows from how .NET binds a missing enum and should be confirmed by a test when the SDK is available.
