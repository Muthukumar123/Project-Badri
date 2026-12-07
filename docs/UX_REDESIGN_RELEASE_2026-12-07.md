# TradeFlow UI/UX release review — 7 December 2026

## Scope and evidence
Source review: `app/web/src/main.tsx`, `home.tsx`, `field.tsx`, `office.tsx`, `purchase.tsx`, `inventory.tsx`, `shopportal.tsx`, `documents.tsx`, `reports.tsx`, and `app/src/routes/*`. This is a **code-based feature inventory**, not a claim that the hosted Azure application has been end-to-end tested. No production data was modified.

## Current workflows visible in source
| Persona | Workflows/routes | UX priority |
| --- | --- | --- |
| Owner | Dashboard, orders, stock, purchase, reports, staff, approvals | Exception-first action queue, role-specific launch shortcuts |
| Office/accounts | Shop ledgers, day book, dues, collections, approvals | Clear amount and status, independent verification |
| Sales/delivery | Assigned shop visits, orders, collection, handover, delivery | Large targets, bilingual prompts, one action per screen |
| Warehouse/packer | Receiving, batches, stock, order picking and packing | Scanning/confirmation, visible mismatch exceptions |
| Retail shop | Separate shop PIN portal, orders and account views | Short simple mobile flows with no back-office jargon |

## Changes in this proposed release
- Retypeset Latin UI in self-hosted **Noto Sans**; retain self-hosted **Noto Sans Tamil** for script coverage and no external font dependency.
- Replace glossy navy/blue styling with a calmer **teal, parchment, amber** system, applied across public website, sign-in, portal, cards, buttons, dashboard and navigation.
- Increase contrast and task navigation targets; retain differentiated green/amber/red transaction meanings.
- Preserve responsive mobile bottom navigation and desktop grouped sidebar instead of rewriting sensitive business routes.
- Label task search and associate expanded navigation with controls for assistive technology.
- Respect reduced-motion preferences and printable financial reports.

## Stability gate — required before production
1. `cd app && npm ci && npm run typecheck && npm test && npm run build`.
2. Run phone and desktop smoke checks on `/`, `/portal`, `/shop`, and `/api/health`.
3. With representative role accounts, test at least: login/logout, shop visit, new order, stock receiving, packing, delivery, cash/UPI receipt and handover approvals. Confirm transaction data remains correct and access remains role-restricted.
4. Test Tamil and English at 360px, 768px and 1280px; check long shop names, screen reader controls, keyboard escape, reduced motion and focus.
5. Verify deployment credentials/OIDC, database backup, rollback point, and GitHub release workflow status. Do not deploy unverified UI into live money workflows.

## Feature gaps for next release (not implemented by this styling change)
- Explicit reconciliation to a verified bank statement/provider callback; screenshots cannot count as payment settlement.
- Robust offline queue with idempotent retry for unreliable field coverage.
- OCR confidence threshold + mandatory operator preview before committing stock or accounting data.
- Row-level traceability of each invoice line across GRN, batch, sales dispatch, return and credit note.
- Per-role exception queues, operational SLAs and alert deduplication.
- Tenant-safe migrations, backup-restore drills, auditable admin security and SaaS subscription enforcement.

Avoid calling these features complete solely because routes or draft data models exist. The production release gate must test actual side effects and persistence.
