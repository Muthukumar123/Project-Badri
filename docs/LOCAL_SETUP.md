# Badri TradeFlow — run the functional website and portal

This repository now includes a public marketing homepage at `/` and an authenticated work portal at `/app`. Both are hosted by the same container. The frontend does **not** contain sample retailer data, bypass identity headers, fake OCR, or simulated bank approval.

## 1. Configure identities (no Entra)

User IDs, passwords and roles are read **server-side only** from `BADRI_USERS_JSON`. Keep the actual value in Docker environment / Azure Container Apps secrets, **never** in Git, React/Vite variables, screenshots, or browser storage. Format:

```json
[
  {"username":"owner","password":"REPLACE_WITH_STRONG_SECRET","role":"Owner","tenantId":"YOUR_TENANT_GUID"},
  {"username":"accounts","password":"REPLACE_WITH_STRONG_SECRET","role":"Accounts","tenantId":"YOUR_TENANT_GUID"},
  {"username":"salesman","password":"REPLACE_WITH_STRONG_SECRET","role":"Salesman","tenantId":"YOUR_TENANT_GUID"}
]
```

All staff working for one trader use the **same tenant GUID**. Different subscribing traders require **different** tenant GUIDs and credentials. Use the same GUID after restarts and redeploys. The app deliberately refuses to start without this variable.

**Preferred:** replace `password` with `passwordHash`, using PBKDF2-HMAC-SHA256 with at least 150,000 iterations. Generate hashes locally (do not enter passwords into an online generator):

```bash
python3 scripts/hash_password.py
# Enter password in secure prompt. Copy emitted value into "passwordHash" field.
```

The example is intentionally not an enabled account. Password changes currently require environment-secret updates and service restart. Passwords never belong in the site source, localStorage or frontend build config.

## 2. Run locally in Docker

Create an uncommitted `.env` file in the repo root, set `BADRI_USERS_JSON` to a **single-line** JSON array as above, and optionally configure OCR/AI keys. On Windows or macOS you can instead export the variable in your terminal before running Docker Compose.

```bash
docker compose -f compose.preview.yml up --build -d
# public site: http://127.0.0.1:5090/
# sign in:    http://127.0.0.1:5090/app
# health:     http://127.0.0.1:5090/health
```

`BADRI_DOCUMENT_ROOT=/data/private-documents` stores uploaded originals and OCR results on the named private Docker volume. SQLite is used **only for local development**, also on `/data`. Back up both the database and document directory. Never expose this localhost-only configuration directly to the internet.

## 3. Enable real invoice OCR

Create an **Azure AI Document Intelligence** resource and set:

```bash
AZURE_DOCUMENT_INTELLIGENCE_ENDPOINT=https://YOUR-DI-RESOURCE.cognitiveservices.azure.com
AZURE_DOCUMENT_INTELLIGENCE_KEY=...          # secret
```

The app sends PDFs/JPEG/PNG files to Azure `prebuilt-invoice` (supplier invoices) or `prebuilt-read` (collection/delivery sheets), polls the real analysis, stores extracted text/fields and presents it beside the **original authenticated file** for staff verification.

If OCR credentials are absent, the original is **actually uploaded** but visibly marked `not-configured`. No fake invoice extraction or automatic stock posting occurs. A failed/timed-out OCR request stays reviewable; retry queue and automated malware scanning must be added before unrestricted public onboarding.

## 4. Enable the AI chatbot

Set `OPENAI_API_KEY` server-side and optionally `OPENAI_MODEL` (default: `gpt-4.1-mini`). Messages reach the live Responses API; the assistant only provides workflow guidance. Without a key, it returns an explicit service-not-configured error rather than canned fake AI answers.

## 5. Current working flows

- Real sign-in, session cookie, logout, tenant isolation based on server-side user mapping; Owner / Accounts / Salesman roles.
- Retailers, opening bills, cash/UPI/bank/cheque collection capture, genuine receipt PDF downloads, outstanding balances.
- Cash denomination count, employee handover, owner-only approval. Unverified UPI and bank payments are **never** automatically cleared.
- Actual PDF/JPG/PNG uploads, private retrieval, Azure OCR when configured, side-by-side human review and audited verify/reject status.
- English/Tamil UX, large tap targets, focused screens and contextual AI help when configured.

## 6. Production gates before real customer data

This is **implemented source**, not a claim that Azure has been deployed. No Azure credentials/subscription/domain are connected to the repository. Do not publicly expose a financial SaaS service until:

1. Configure HTTPS, secrets store, verified domain, security headers, real monitoring/alerts, per-IP rate limiting and validated proxy trust.
2. Provision managed Azure SQL (`ConnectionStrings__TradeDb` using `Server=tcp:...`), implement and apply versioned EF migrations instead of `EnsureCreated`, and test backup/restore.
3. Move private PDFs to Azure Blob Storage with encryption/retention, antivirus scanning and asynchronous OCR retry/queue; never share files publicly.
4. Address NuGet dependency advisories reported in CI and perform multi-tenant penetration/security testing.
5. Add bank/provider evidence reconciliation (no demo clearing endpoint exists), GRN, stock, supplier AP and other requirements before selling the product as a complete supply-chain platform.
6. Verify real Tamil/PDF UAT, mobile accessibility, low-literacy staff training, billing/compliance and responsible access to uploaded invoices.

For now the PDF receipt uses a basic PDF font; non-ASCII store names may be substituted. Add an embedded licensed Unicode/Tamil PDF font before customer roll-out.

**No fixed production password is created or distributed by the software.**
