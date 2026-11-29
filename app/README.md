# Badri TradeFlow app (Node 22 + TypeScript + React)

- `src/` API (Fastify, SQLite via better-sqlite3). `web/` Tamil-first React UI. `test/` end-to-end tests.
- The database schema is generated from `../db/model.txt` (`python3 ../db/generate.py`); the app reads `schema/schema.sqlite.sql`.
- Run locally: `npm i && (cd web && npm i) && npm run seed:demo && npm run dev` (API) and `cd web && npm run dev` (UI, proxies /api).
- Tests: `npm test`. Build: `npm run build`. Production start: `node dist/server.js` (needs SESSION_SECRET, DATA_DIR).
- First real business: `node dist/provision.js "Badri Traders" 9XXXXXXXXX "Owner" PIN Dharmapuri`.
- Deploy: `deploy/azure.sh` once, then the GitHub Action `.github/workflows/deploy-app.yml`.

Data store: SQLite on the App Service disk (/home/data), one instance. Fine for the pilot and the first traders; moving to Azure SQL for many tenants means replacing the data layer (generator already emits T-SQL).
