import { mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import type { Db } from "./db.js";

const KEEP = 7;
/** Copies the whole database to a dated file next to it (SQLite's own online backup, safe while the app is running) and keeps the newest seven. */
export async function backupNow(db: Db, dataDir: string): Promise<string> {
  const dir = join(dataDir, "backup"); mkdirSync(dir, { recursive: true });
  const d = new Date(), p = (n: number) => String(n).padStart(2, "0");
  const file = join(dir, `tradeflow-${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}.db`);
  await db.backup(file);
  const all = readdirSync(dir).filter((f) => /^tradeflow-\d{8}-\d{6}\.db$/.test(f)).sort();
  for (const old of all.slice(0, Math.max(0, all.length - KEEP))) { try { unlinkSync(join(dir, old)); } catch { /* leave it */ } }
  return file;
}
/** Takes a backup when the newest one is older than 20 hours. Called every few hours. */
export async function backupIfDue(db: Db, dataDir: string): Promise<string | null> {
  if (dataDir === ":memory:") return null;
  const dir = join(dataDir, "backup");
  let newest = 0; try { for (const f of readdirSync(dir)) newest = Math.max(newest, statSync(join(dir, f)).mtimeMs); } catch { /* no folder yet */ }
  return Date.now() - newest > 20 * 3600e3 ? backupNow(db, dataDir) : null;
}
