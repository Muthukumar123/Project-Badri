import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ctxOf } from "../core.js";

/** The bell inside the staff portal: what happened that this person should know. Each person sees only their own. */
export function inboxRoutes(app: FastifyInstance) {
  app.get("/api/inbox", async (req) => {
    const c = ctxOf(req);
    const q = z.object({ limit: z.coerce.number().int().min(1).max(100).default(40) }).parse(req.query);
    const items = c.db.prepare("SELECT id, template_code code, title_ta, title_en, body_ta, body_en, read_at, created_at FROM inbox_item WHERE tenant_id=? AND to_user_id=? ORDER BY created_at DESC, id DESC LIMIT ?").all(c.tenantId, c.userId, q.limit);
    const unread = (c.db.prepare("SELECT COUNT(*) n FROM inbox_item WHERE tenant_id=? AND to_user_id=? AND read_at IS NULL").get(c.tenantId, c.userId) as any).n as number;
    return { unread, items };
  });
  /** Marks one item, or all of them, as read. */
  app.post("/api/inbox/read", async (req) => {
    const c = ctxOf(req); const b = z.object({ id: z.string().optional() }).parse(req.body ?? {});
    const r = b.id
      ? c.db.prepare("UPDATE inbox_item SET read_at=datetime('now') WHERE tenant_id=? AND to_user_id=? AND id=? AND read_at IS NULL").run(c.tenantId, c.userId, b.id)
      : c.db.prepare("UPDATE inbox_item SET read_at=datetime('now') WHERE tenant_id=? AND to_user_id=? AND read_at IS NULL").run(c.tenantId, c.userId);
    return { marked: r.changes };
  });
}
