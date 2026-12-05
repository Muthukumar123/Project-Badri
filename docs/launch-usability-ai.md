# Naanayam: Dharmapuri launch and usability acceptance

## Product promise
A Tamil-first daily work assistant for small FMCG distributors. One owner can run everything; Office combines sales, accounts, buying and inventory; Delivery works on assigned routes; Retailer accesses only their own account.

## Release gates
- On a low-end Android browser, a new user can find and complete an order, bill, delivery and payment without coaching. Test with actual Tamil-speaking users.
- Owner can answer today's sales, cleared collection, overdue balance and pending actions without hunting through reports.
- Office can receive a supplier invoice, verify OCR, receive stock, bill and reconcile receipts.
- Delivery can see assigned work and record cash/UPI with clear verification status. Retailer can order and see only their own bills and dues.
- Test 360, 390, 768 and 1440px widths in both languages; verify text wrapping, keyboard focus, touch targets, loading, errors, empty states and reconnect.
- Verify tenant/route boundaries, reversals, duplicate taps, backup restore, and invoice/receipt totals before charging customers.
- Pilot with Badri Traders and then 3–5 independent distributors; measure onboarding time, completed tasks without help, billing/collection time and paid renewal intent. No fabricated testimonials.

## AI configuration
Optional Azure OpenAI classifier: AZURE_OPENAI_ENABLED=true, AZURE_OPENAI_ENDPOINT (HTTPS Azure OpenAI resource URL), AZURE_OPENAI_API_KEY (server-only secret), AZURE_OPENAI_DEPLOYMENT (compatible chat model deployment). Disabled by default. Exact task buttons require no AI service. Free-text questions are sent only when the server is enabled and the user explicitly consents for that submission; fixed tasks never contact Azure. Do not enter personal information. Invalid configuration and provider failures return a recoverable error; no database rows or credentials are sent to the model. The server chooses from nine fixed, read-only queries after checking report and all-beat permissions. No model-generated SQL or posting. Verify pricing, deployment compatibility, usage limits and privacy before enabling. No paid resources are created by this release.

## Release evidence checklist (do not mark complete without evidence)
- [ ] Latest PR head: typecheck, unit/API tests, frontend build and release artifact pass.
- [ ] Assistant regression tests: all nine fixed tasks, tenant isolation, unauthorized staff, opt-in and mocked provider failures.
- [ ] Browser evidence: Tamil and English, 360/390/768/1440px, real staff workflows, focus and error states.
- [ ] Reconcile billed sales, overdue amounts, cleared collections, pending collections and unverified UPI with the ledger. Verify pending collections exclude failed, cancelled and reversed receipts.
- [ ] Restore a backup to a separate environment and reconcile balances, stock and receipt counts; document rollback before production deployment.
- [ ] Azure (optional): confirm deployment compatibility, secret storage, cost limits, consent, real Tamil/English classification and outage fallback. Keep disabled if any check fails.
- [ ] Pilot sign-off by owner, office, delivery and retailer participants, with measured results and defects resolved.
- [ ] Production release decision: review approvals, verified artifact, documented rollback, explicit deployment authorization, and post-deploy authenticated smoke tests.

## Assistant task definitions
- Existing: new orders, overdue money, expired/expiring stock batches (including already expired), submitted cash handovers, today's billed sales and today's cleared collections.
- Added: distinct shops with overdue positive invoice balances; today's captured/in-handover receipt value; count of captured UPI payments awaiting verification (all dates).
- All use the current tenant, integer paise for money and the India business date for today's metrics. The assistant never posts transactions or sends reminders.

## Next agents (not implemented)
1. Collections: deterministic overdue shop queue, draft route-specific reminders; owner confirms before any message.
2. Stock: FEFO and expiry alerts, demand-based suggested purchase quantities with human confirmation.
3. Purchase: OCR review, duplicate invoice detection, PO/GRN reconciliation; approval before posting.
4. Daily closing: reconcile captured vs cleared payments, cash handover and differences; never auto-adjust journals.
5. Tamil voice: speech input only after device/browser accuracy and consent tests.

## Commercial validation
Test willingness to pay against paper, spreadsheets and existing billing tools; lead with reduced missed collections, less duplicate data entry and simpler stock visibility rather than AI. Test pricing (not published promises) at INR 499 and INR 999/month per business. Include onboarding and support time in unit economics. Do not promise zero-cost Azure AI or production-grade uptime on free hosting.
