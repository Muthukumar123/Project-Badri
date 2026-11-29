# Badri TradeFlow — Dharmapuri trader platform

This repo now contains a working public homepage (`/`) and a role-protected trader portal (`/app`) served by the same React + ASP.NET Core container. It is **not publicly deployed on Azure yet** and is **not a fully completed supply-chain product**.

## Implemented

- Tamil/English mobile-first marketing site with working portal navigation.
- Username/password sign-in backed entirely by server-side `BADRI_USERS_JSON`, HTTP-only session cookies, Owner/Accounts/Salesman roles, and server-derived tenant identity. No Entra or client-provided X-Dev role headers.
- Retailers, opening bills, payment capture, pending/cleared status, receivables, cash counting/handover, owner approval, and real receipt PDF downloads.
- Actual private PDF/JPG/PNG uploads (15 MB max), authenticated originals, reviewed document statuses, and real Azure AI Document Intelligence OCR integration when credentials are configured.
- Real OpenAI Responses-powered workflow chatbot when a server API key is configured; without it the app reports unavailability instead of faking answers.
- SQLite local persistence and optional Azure SQL provider. The demo bank-verification endpoint has been removed; no screenshot can clear a bank payment.
- Human review of extracted invoice evidence does **not** post inventory or money automatically.

## Run locally

See [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md) for private environment variables, user password setup, PBKDF2 hash generation, and OCR / AI configuration.

```bash
docker compose -f compose.preview.yml up --build -d
# public site: http://127.0.0.1:5090/
# portal: http://127.0.0.1:5090/app
```

Local Compose intentionally binds to 127.0.0.1. Do not expose it directly on the internet. Credentials are mandatory and are never committed. Documentation for production prerequisites: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Outstanding requirements

This is a functional bounded MVP, not a fully ready multi-vendor SaaS release. Production still requires versioned EF migrations, Azure SQL provisioning and restore testing, private Azure Blob, malware scanning, asynchronous OCR jobs/retries, security audits and abuse protection, Unicode Tamil receipt PDFs, bank reconciliation, stock/GRN, supplier AP, subscriptions, monitoring, and trader UAT. The detailed original requirements remain in [docs/BADRI_TRADEFLOW_REQUIREMENTS_v2.0.md](docs/BADRI_TRADEFLOW_REQUIREMENTS_v2.0.md).
