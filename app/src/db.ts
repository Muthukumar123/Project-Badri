import { DEFAULT_PERMISSIONS } from "./permissions.js";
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
  if (!has) db.exec(readFileSync(schemaPath(), "utf8")); else migrate(db);
  ensureStaffProfile(db);
  return db;
}

/** Additive profile fields; existing accounts and credentials are preserved. */
function ensureStaffProfile(db: Db) {
  const cols = db.prepare("PRAGMA table_info(app_user)").all() as {name:string}[];
  for (const [name,ddl] of [["home_address","TEXT"],["alternate_phone","TEXT"],["joined_on","TEXT"],["tour_seen","INTEGER NOT NULL DEFAULT 0"]] as const) {
    if (!cols.some(c=>c.name===name)) db.exec(`ALTER TABLE app_user ADD COLUMN ${name} ${ddl}`);
  }
}

/** Tables added after the first release. A database created earlier gets them on start-up; nothing existing is touched. */
const ADDED_TABLES = ["payment_request", "contact_pref", "message_out", "shop_confirmation", "password_reset", "inbox_item", "purchase_return", "purchase_return_line"];
export function migrate(db: Db) {
  const sql = readFileSync(schemaPath(), "utf8");
  for (const t of ADDED_TABLES) {
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t)) continue;
    const parts = [new RegExp(`CREATE TABLE ${t} \\([\\s\\S]*?\\n\\);`).exec(sql)?.[0], ...(sql.match(new RegExp(`CREATE (?:UNIQUE )?INDEX \\w+ ON ${t} [^;]*;`, "g")) ?? [])];
    if (!parts[0]) throw new Error(`schema for ${t} not found`);
    db.exec(parts.join("\n"));
  }
  // A user ID was added later: existing people keep signing in with what they had (their phone number as user ID).
  const cols = db.prepare("PRAGMA table_info(app_user)").all() as { name: string }[];
  if (!cols.some((c) => c.name === "login_id")) {
    db.exec("ALTER TABLE app_user ADD COLUMN login_id TEXT; UPDATE app_user SET login_id = lower(login_phone) WHERE login_id IS NULL; CREATE UNIQUE INDEX uq_app_user_login_id ON app_user (tenant_id, login_id);");
  }
  const addCol = (table: string, col: string, ddl: string) => {
    if (!(db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
  };
  // Seller address and bank details came later, for a proper tax invoice.
  for (const c of ["address TEXT NULL", "bank_name TEXT NULL", "bank_account TEXT NULL", "ifsc TEXT NULL"]) addCol("tenant", c.split(" ")[0]!, c.slice(c.indexOf(" ") + 1));
  addCol("app_user", "must_change_password", "INTEGER NOT NULL DEFAULT 0");
  addCol("product", "barcode", "TEXT NULL");
  addCol("retailer_access", "failed_count", "INTEGER NOT NULL DEFAULT 0");
  addCol("retailer_access", "locked_until", "TEXT NULL");
  // Widen the series_code CHECK on number_series to include PO, SUPPAY, PRETURN
  const ckSql = (db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='number_series'").get() as { sql: string } | undefined)?.sql ?? "";
  if (ckSql && !ckSql.includes("SUPPAY")) {
    db.exec(`
      CREATE TABLE number_series_new AS SELECT * FROM number_series;
      DROP TABLE number_series;
    `);
    db.exec(sql.match(/CREATE TABLE number_series \([\s\S]*?\n\);/)![0]);
    db.exec(`INSERT INTO number_series SELECT * FROM number_series_new; DROP TABLE number_series_new;`);
    // Re-create indexes
    for (const ix of sql.match(/CREATE (?:UNIQUE )?INDEX \w+ ON number_series [^;]*;/g) ?? []) db.exec(ix);
  }
  syncPermissions(db);
}

/** A permission added in a later release is given to every business that has no row for it yet, with its default roles. A business that already set it keeps its own choice. */
export function syncPermissions(db: Db) {
  const tenants = db.prepare("SELECT id FROM tenant").all() as { id: string }[];
  const has = db.prepare("SELECT 1 FROM role_permission WHERE tenant_id=? AND permission_code=?");
  const add = db.prepare("INSERT INTO role_permission (tenant_id, role, permission_code, allowed) VALUES (?,?,?,1)");
  for (const t of tenants) for (const [code, roles] of Object.entries(DEFAULT_PERMISSIONS)) if (!has.get(t.id, code)) for (const r of roles) add.run(t.id, r, code);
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
