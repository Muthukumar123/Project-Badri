import Database from "better-sqlite3";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

export type Db = Database.Database;
const here = dirname(fileURLToPath(import.meta.url));

/** The schema is generated from db/model.txt. Production keeps a copy in app/schema/. */
function schemaPath(): string {
  for (const p of [join(here, "../schema/schema.sqlite.sql"), join(here, "../../schema/schema.sqlite.sql"), join(here, "../../db/schema.sqlite.sql")]) {
    if (existsSync(p)) return p;
  }
  throw new Error("schema.sqlite.sql not found");
}

export function openDb(file: string): Db {
  const db = new Database(file);
  db.pragma("foreign_keys = ON");
  if (file !== ":memory:") { db.pragma("journal_mode = WAL"); db.pragma("synchronous = NORMAL"); db.pragma("busy_timeout = 5000"); }
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='tenant'").get();
  if (!has) db.exec(readFileSync(schemaPath(), "utf8"));
  return db;
}

export const uid = () => randomUUID();
export const nowIso = () => new Date().toISOString();

/** Today's date in India. Never use the server's UTC date for a business day. */
export function todayIST(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Indian financial year, e.g. 2026-11-29 -> "2026-27". */
export function fiscalYear(date: string): string {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
