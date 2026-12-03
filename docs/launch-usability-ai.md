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
The owner dashboard also offers four bounded, read-only work queues for overdue invoices, expiring batches, supplier invoice review, and unresolved cash handovers. These are review aids, not autonomous agents: they do not produce purchase quantities, reconcile line items, send reminders, or approve or post transactions. The first 20 records are shown per queue. The local assistant supports a limited set of Tamil and English report questions without an external AI service and declines ambiguous or unsupported requests.

Optional Azure OpenAI classifier: AZURE_OPENAI_ENABLED=true, AZURE_OPENAI_ENDPOINT (HTTPS Azure OpenAI resource URL), AZURE_OPENAI_API_KEY (server-only secret), AZURE_OPENAI_DEPLOYMENT (compatible chat model deployment). Disabled by default. Exact task buttons require no AI service. User questions may be sent to Azure; no database rows or credentials are sent to the model. The server chooses from six fixed, read-only queries after checking report and all-beat permissions. No model-generated SQL or posting. Verify pricing, deployment compatibility, usage limits and privacy before enabling. No paid resources are created by this release.

## Next agents (not implemented)
1. Collections: deterministic overdue shop queue, draft route-specific reminders; owner confirms before any message.
2. Stock: FEFO and expiry alerts, demand-based suggested purchase quantities with human confirmation.
3. Purchase: OCR review, duplicate invoice detection, PO/GRN reconciliation; approval before posting.
4. Daily closing: reconcile captured vs cleared payments, cash handover and differences; never auto-adjust journals.
5. Tamil voice: speech input only after device/browser accuracy and consent tests.

## Commercial validation
Test willingness to pay against paper, spreadsheets and existing billing tools; lead with reduced missed collections, less duplicate data entry and simpler stock visibility rather than AI. Test pricing (not published promises) at INR 499 and INR 999/month per business. Include onboarding and support time in unit economics. Do not promise zero-cost Azure AI or production-grade uptime on free hosting.
