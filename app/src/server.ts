import { buildApp } from "./app.js";
import { openDb } from "./db.js";
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const production = process.env.NODE_ENV === "production";
const secret = process.env.SESSION_SECRET ?? (production ? "" : randomBytes(32).toString("hex"));
if (!secret || secret.length < 32) { console.error("SESSION_SECRET (32+ characters) is required in production"); process.exit(1); }
const dataDir = process.env.DATA_DIR ?? "./data";
if (dataDir !== ":memory:") mkdirSync(dataDir, { recursive: true });
const db = openDb(dataDir === ":memory:" ? ":memory:" : join(dataDir, "tradeflow.db"));
const here = dirname(fileURLToPath(import.meta.url));
const app = await buildApp({ db, secret, production, webRoot: process.env.WEB_ROOT ?? join(here, "../public") });
await app.listen({ port: Number(process.env.PORT ?? 8080), host: "0.0.0.0" });
