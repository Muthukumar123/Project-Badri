import type { FastifyInstance } from "fastify";
import { createReadStream, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { audit, ctxOf, forbidden } from "../core.js";
import { backupNow } from "../backup.js";
import type { AppOpts } from "../app.js";

/** The owner's copy of everything. The server keeps the newest seven on its own storage; this lets the owner keep one elsewhere. */
export function backupRoutes(app: FastifyInstance, o: AppOpts) {
  const dir = o.dataDir && o.dataDir !== ":memory:" ? join(o.dataDir, "backup") : null;
  app.get("/api/backup", async (req) => {
    const c = ctxOf(req); if (!c.roles.includes("Owner")) throw forbidden("Only the owner can see backups");
    let files: { name: string; bytes: number; at: string }[] = [];
    if (dir) try { files = readdirSync(dir).filter((f) => f.endsWith(".db")).sort().reverse().map((f) => { const s = statSync(join(dir, f)); return { name: f, bytes: s.size, at: s.mtime.toISOString() }; }); } catch { /* none yet */ }
    return { enabled: !!dir, files };
  });
  /** Takes a fresh copy now and sends it. The file holds every record, so it is owner-only and noted in the audit trail. */
  app.get("/api/backup/download", async (req, reply) => {
    const c = ctxOf(req); if (!c.roles.includes("Owner")) throw forbidden("Only the owner can download a backup");
    if (!o.dataDir || o.dataDir === ":memory:") throw forbidden("Backups are not available here");
    const file = await backupNow(c.db, o.dataDir);
    audit(c, "backup.downloaded", "backup", basename(file), null, { file: basename(file) });
    reply.header("Content-Disposition", `attachment; filename="${basename(file)}"`).type("application/octet-stream");
    return reply.send(createReadStream(file));
  });
}
