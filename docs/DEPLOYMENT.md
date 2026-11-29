# Deployment readiness — Badri TradeFlow (29 November 2026)

**Current status: not deployed publicly.** This branch implements functional public website + protected portal source and an authenticated, localhost-only Docker preview. There is no Azure subscription, custom domain, production database or hosting secret configured in this repository. Do not equate GitHub CI success with a live web deployment.

## Implemented code

| Layer | Current state |
|---|---|
| Home & portal | Public homepage at `/`, working portal route at `/app`; React / Vite bundle served through .NET |
| Authentication | Environment-only `BADRI_USERS_JSON`, HTTP-only session cookie, hashed-password support, Owner/Accounts/Salesman mapping, authenticated tenant from server claims; Entra not needed |
| Business data | EF Core SQLite local; optional SQL Server/Azure SQL provider, tenant-scoped endpoints |
| Payment controls | Capture receipts, review cash handover, owner approval; simulated UPI/bank verification removed |
| Documents | Real private PDF/JPG/PNG storage + retrieval, DB metadata, human approve/reject, Azure Document Intelligence OCR with supplied key |
| AI chatbot | Server-side OpenAI Responses call with API key; no local canned AI output |
| PDF receipts | Real generated download with payment state warning, basic Latin font pending Tamil Unicode upgrade |
| Observability | Basic health and database audit records; full security and metrics instrumentation not yet done |

## Before any real public release

**Must close before exposing real customer data:**

1. Supply Azure subscription, location, approved public domain, DNS, operator access, signed authorization to process financial records.
2. Build production IaC, HTTPS ingress with trusted proxy headers, WAF/rate limits, centralized logs/alerts, secrets in Azure environment secrets or Key Vault, managed identity where applicable.
3. Provision Azure SQL, create and review **EF migrations** instead of startup `EnsureCreated`, back up + restore test, cross-tenant access tests, tenant provisioning design.
4. Replace local private file directory with private Azure Blob; implement virus scanning, quotas, antivirus and retention; queue OCR jobs for retry/timeout/cost and dead-letter monitoring.
5. Resolve NuGet security advisories, add dependency scanning and independent security/accessibility testing (particularly cookie login and tenant isolation).
6. Add comprehensive bank/provider reconciliation with evidence (UPI screenshot alone never clears bank payments) and an owner-approved adjustments process. Do not advertise missing supplier AP, GRN, stock, delivery/POD, subscriptions as finished.
7. Provide Unicode/Tamil PDF rendering, language UAT with salesmen and shop staff, mobile connectivity/offline strategy, operator account recovery, account-lockout policy.
8. Deploy to Azure Container Apps/App Service with Azure SQL and private Blob configuration, run a post-deploy smoke test and record the actual URL and build SHA.

No Entra requirement for pilot. The identity records remain in secured environment variables, not in GitHub or browser. For commercial SaaS add proper account lifecycle controls (secure resets, MFA for owners, credential rotation and access reviews) even when not using Entra.

## Local instructions

See [LOCAL_SETUP.md](LOCAL_SETUP.md). Local Docker is intentionally bound to `127.0.0.1:5090`, uses test data, and requires configured credentials.

## External references

- [Azure Container Apps](https://learn.microsoft.com/en-us/azure/container-apps/overview)
- [Azure Document Intelligence](https://learn.microsoft.com/en-us/azure/ai-services/document-intelligence/)
- [Azure SQL](https://learn.microsoft.com/en-us/azure/azure-sql/)
