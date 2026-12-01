import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, bad, ctxOf, need, notFound, type Ctx } from "../core.js";
import { todayIST, uid } from "../db.js";
import { assertRetailerInScope } from "../scope.js";
import { channelStatus, notify, templatesForMeta, whatsappText } from "../notify.js";

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,150}\.[^\s@]{2,}$/;
export const prefIn = z.object({
  email: z.union([z.string().trim().max(200).regex(EMAIL_RE, "That email address does not look right"), z.literal("")]).nullable().optional(),
  language: z.enum(["ta", "en", "both"]).optional(),
  email_on: z.boolean().optional(),
  whatsapp_on: z.boolean().optional(),
});
type Pref = z.infer<typeof prefIn>;
type Key = { retailer_id: string } | { user_id: string };

function readPref(c: Ctx, k: Key) {
  const col = "retailer_id" in k ? "retailer_id" : "user_id", val = Object.values(k)[0]!;
  const p = c.db.prepare(`SELECT email, language, email_on, whatsapp_on FROM contact_pref WHERE tenant_id=? AND ${col}=?`).get(c.tenantId, val) as any;
  const staff = col === "user_id";   // staff are on by default; a shop must say yes
  return p ? { email: p.email as string | null, language: p.language as string, email_on: !!p.email_on, whatsapp_on: !!p.whatsapp_on } : { email: null, language: "both", email_on: staff, whatsapp_on: staff };
}
/** Merges the changes into what is stored. Fields not sent stay as they were. */
function savePref(c: Ctx, k: Key, patch: Pref) {
  const col = "retailer_id" in k ? "retailer_id" : "user_id", val = Object.values(k)[0]!;
  const cur = readPref(c, k);
  const next = { email: patch.email === undefined ? cur.email : (patch.email || null), language: patch.language ?? cur.language, email_on: patch.email_on ?? (patch.email ? true : cur.email_on), whatsapp_on: patch.whatsapp_on ?? cur.whatsapp_on };
  const has = c.db.prepare(`SELECT id FROM contact_pref WHERE tenant_id=? AND ${col}=?`).get(c.tenantId, val) as any;
  if (has) c.db.prepare("UPDATE contact_pref SET email=?, language=?, email_on=?, whatsapp_on=? WHERE id=?").run(next.email, next.language, next.email_on ? 1 : 0, next.whatsapp_on ? 1 : 0, has.id);
  else c.db.prepare(`INSERT INTO contact_pref (id, tenant_id, ${col}, email, language, email_on, whatsapp_on) VALUES (?,?,?,?,?,?,?)`).run(uid(), c.tenantId, val, next.email, next.language, next.email_on ? 1 : 0, next.whatsapp_on ? 1 : 0);
  audit(c, "contact_pref.saved", "contact_pref", val, null, { language: next.language, email_on: next.email_on, whatsapp_on: next.whatsapp_on, has_email: !!next.email });
  return next;
}

/** Email and WhatsApp: who is reachable, what was sent, and whether each channel is switched on. */
export function messageRoutes(app: FastifyInstance) {
  app.get("/api/contacts/me", async (req) => readPref(ctxOf(req), { user_id: ctxOf(req).userId }));
  app.put("/api/contacts/me", async (req) => savePref(ctxOf(req), { user_id: ctxOf(req).userId }, prefIn.parse(req.body)));

  app.put("/api/contacts/user/:id", async (req) => {
    const c = ctxOf(req); need(c, "settings.manage");
    const { id } = req.params as { id: string };
    if (!c.db.prepare("SELECT 1 FROM app_user WHERE id=? AND tenant_id=?").get(id, c.tenantId)) throw notFound("Person not found");
    return savePref(c, { user_id: id }, prefIn.parse(req.body));
  });

  // Field staff record a shop's email and its yes to WhatsApp while standing in the shop.
  app.get("/api/contacts/retailer/:id", async (req) => {
    const c = ctxOf(req); need(c, "receipt.create"); const { id } = req.params as { id: string };
    assertRetailerInScope(c, id, todayIST());
    return readPref(c, { retailer_id: id });
  });
  app.put("/api/contacts/retailer/:id", async (req) => {
    const c = ctxOf(req); need(c, "receipt.create"); const { id } = req.params as { id: string };
    assertRetailerInScope(c, id, todayIST());
    return savePref(c, { retailer_id: id }, prefIn.parse(req.body));
  });

  app.get("/api/messages/status", async (req) => { const c = ctxOf(req); need(c, "settings.manage"); return channelStatus(); });

  app.get("/api/messages", async (req) => {
    const c = ctxOf(req); need(c, "settings.manage");
    const q = z.object({ limit: z.coerce.number().int().min(1).max(200).default(30), status: z.enum(["Queued", "Sent", "Failed", "Skipped"]).optional() }).parse(req.query);
    return c.db.prepare(`SELECT m.id, m.channel, m.template_code, m.language, m.status, m.last_error, m.attempts, m.created_at, m.sent_at,
                                COALESCE(r.name, u.display_name) to_name
                         FROM message_out m LEFT JOIN retailer r ON r.tenant_id=m.tenant_id AND r.id=m.to_retailer_id LEFT JOIN app_user u ON u.tenant_id=m.tenant_id AND u.id=m.to_user_id
                         WHERE m.tenant_id=? ${q.status ? "AND m.status=?" : ""} ORDER BY m.created_at DESC LIMIT ?`).all(c.tenantId, ...(q.status ? [q.status] : []), q.limit);
  });

  /** Sends a test to the signed-in person, so the owner can see that the keys work before real shops get messages. */
  app.post("/api/messages/test", async (req) => {
    const c = ctxOf(req); need(c, "settings.manage");
    const b = z.object({ channel: z.enum(["Email", "WhatsApp"]) }).parse(req.body);
    const st = channelStatus();
    if (b.channel === "Email" && !st.email) throw bad("channel_off", "Email is not switched on yet. The provider settings are missing");
    if (b.channel === "WhatsApp" && !st.whatsapp) throw bad("channel_off", "WhatsApp is not switched on yet. The provider settings are missing");
    const me = readPref(c, { user_id: c.userId });
    if (b.channel === "Email" && !me.email) throw bad("no_email", "Save your email address first");
    const n = notify(c.db, c.tenantId, "test", uid(), {}, { userIds: [c.userId] }, b.channel);
    if (!n) throw bad("not_queued", b.channel === "Email" ? "Turn on email for yourself and save an address first" : "Turn on WhatsApp for yourself first");
    return { queued: n };
  });

  /** Send a plain-text WhatsApp message to a phone number. No template needed — works in 24-hour service window. */
  app.post("/api/messages/test-text", async (req) => {
    const c = ctxOf(req); need(c, "settings.manage");
    const b = z.object({ phone: z.string().min(10).max(15), text: z.string().min(1).max(500).default("Naanayam · நாணயம் — test message. If you see this, WhatsApp is working! ✅") }).parse(req.body);
    const to = "91" + b.phone.replace(/\D/g, "").slice(-10);
    const ref = await whatsappText(to, b.text);
    return { sent: true, to, message_id: ref };
  });

  /** The texts to register once with Meta (WhatsApp). Approval takes a day or two. */
  app.get("/api/messages/templates", async (req) => { const c = ctxOf(req); need(c, "settings.manage"); return templatesForMeta(); });
}
