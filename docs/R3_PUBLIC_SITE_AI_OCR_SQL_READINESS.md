# Badri TradeFlow — Public website, portal and provider readiness (29 November 2026)

## Working URLs after this branch is merged and deployed
- Public website: https://badritraders-hga6f6amdubqbhfb.southindia-01.azurewebsites.net/
- Real role-specific portal: https://badritraders-hga6f6amdubqbhfb.southindia-01.azurewebsites.net/portal/
- Health: https://badritraders-hga6f6amdubqbhfb.southindia-01.azurewebsites.net/health

## Implemented code — no fake API results
- Responsive, Tamil-first public business website, with clear call-to-action to the real owner/salesperson/retailer portal.
- Larger readable controls, `Nunito Sans` and `Noto Sans Tamil`, persistent read-aloud button supported by browser speech synthesis.
- OpenAI Responses API backed help in public website and authenticated portal. Server-side key, user role-guided navigation only, `store=false`, provider failure returns 502/503. Public IP rate limits. **No fabricated AI answers**.
- Azure AI Document Intelligence `prebuilt-layout` OCR for actual uploaded PDF/PNG/JPEG files. Owner consents before sending to external provider; OCR result includes page/line and original text. Side-by-side original-document review, per-line manual corrections, reviewed-by/timestamp, cannot approve unchecked lines. **No OCR-derived financial or stock transaction is automatically posted**.
- Real persisted collection records generate downloadable PDF acknowledgment via `GET /api/collections/{id}/receipt.pdf` with role/shop/beat authorization and clear pending-versus-cleared status. Not a tax invoice, bank settlement confirmation or fabricated record.
- [Normalized tenant-aware Azure SQL core schema](../sql/0001_core_and_source.sql) and [transactional trade schema](../sql/0002_trade_finance.sql) are checked into source for review; they are **not deployed, migrated or connected**. Do not mix the SQL proposal with the production XML file.

## Real provider configuration needed from the Azure owner

In Azure Portal → `badritraders` → Settings → Environment variables → App settings, add:

| Setting | Purpose | Status confirmed by 29 Nov read-only Azure check |
|---|---|---|
| `BADRI_PASS_OWNER` | Owner password, provisioned privately | Existing deploy manages privately; no value read or printed |
| `BADRI_PASS_SALESMAN` / `BADRI_PASS_SALESPERSON` | Built-in salesperson password | Existing deploy manages privately |
| `BADRI_PASS_RETAILER` | Built-in retailer password | Existing deploy manages privately |
| `OPENAI_API_KEY` | OpenAI API provider authentication | **NOT configured** |
| `OPENAI_MODEL` | Enabled model identifier | **NOT configured** |
| `DOCUMENT_INTELLIGENCE_ENDPOINT` | Azure Document Intelligence resource HTTPS endpoint | **NOT configured** |
| `DOCUMENT_INTELLIGENCE_KEY` | Azure Document Intelligence key | **NOT configured** |

Never supply keys or passwords in chat or commit them into GitHub. Restart the App Service after adding settings. `/api/public/capabilities` reports **only booleans**, never secret values. OCR is opt-in because it sends uploaded document contents to the separately configured provider.

**The live pilot does not use Entra to log in.** Three built-in credentials are held in Azure App Service environment variables and derived PBKDF2 hashes in the persisted single-trader XML; additional individually created accounts have unique salted hashes in XML. A future SQL migration stores only salted hashes and keeps the built-in passwords in environment settings.

## Azure SQL permission blocker

The existing GitHub deployment OIDC identity has permissions to deploy `badritraders` App Service but **cannot read `Microsoft.Sql/servers`** in resource group `badritradersPOC` (Azure `AuthorizationFailed`; checked in workflow runs 46264830751 and 46265839172).

Consequently we **cannot truthfully claim SQL database implementation or migration**. To enable it, an Azure owner must create/review a dedicated Azure SQL resource (or grant an appropriately scoped temporary database-provisioning role to the deployment identity) and make an authenticated connection available via protected App Service configuration. Schema should be reviewed by accountant/security engineer before a controlled backup / dry-run / rollback migration. Do **not** disable working XML operations or import unverified paper values on its own.

## Non-negotiable remaining business requirements

Automated OCR cannot reliably infer every handwritten Tamil shop name, paper mark or bank settlement. The three uploaded example paper images require manual confirmation of dates, unclear values and denomination math. No uploaded scan becomes a bill, cash clear, stock change, supplier payable or old balance without verified provenance and explicit owner approval.

This release is a working R3 UX, real PDF/AI/OCR **integration** with gated provider enablement, but not a finished production multi-tenant SaaS or verified GST accounting package. See [25-requirement audit](REQUIREMENTS_COVERAGE_AUDIT_2026-11-22.md) and [open issues](https://github.com/Muthukumar123/Project-Badri/issues).
