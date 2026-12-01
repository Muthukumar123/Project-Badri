import { createHash, createHmac } from "node:crypto";
import { nowIso, uid, type Db } from "./db.js";

/**
 * Confirmations by email and WhatsApp.
 *  - Every message is written to `message_out` first, then sent. A failed send is retried, never lost, and the owner can see the log.
 *  - Sending never blocks or breaks the business action that caused it.
 *  - A channel with no provider keys set is switched off: rows are logged as Skipped, nothing leaves the server.
 *  - Money is passed in as text built from whole paise. No floating point.
 */
export type Lang = "ta" | "en" | "both";
export type Channel = "Email" | "WhatsApp";
type Audience = "shop" | "owner" | "staff";
interface Tpl { audience: Audience; ta: [subject: string, body: string]; en: [subject: string, body: string] }

// WhatsApp (Meta) templates may not start or end with a variable, so every body opens and closes with fixed words.
// Tamil wording is a first draft and needs a native-speaker review before go-live.
const TEMPLATES: Record<string, Tpl> = {
  payment_received: { audience: "shop",
    ta: ["பணம் பெறப்பட்டது", "வணக்கம் {shop}. {amount} பணம் {staff} மூலம் பெறப்பட்டது. ரசீது {receipt_no}. நன்றி. {business}."],
    en: ["Payment received", "Hello {shop}. {amount} was received by {staff}. Receipt {receipt_no}. Thank you. {business}."] },
  payment_confirmed: { audience: "shop",
    ta: ["பணம் உறுதியானது", "வணக்கம் {shop}. {amount} உங்கள் கணக்கில் சேர்க்கப்பட்டது. ரசீது {receipt_no}. மீதம் {balance}. நன்றி. {business}."],
    en: ["Payment confirmed", "Hello {shop}. {amount} is credited to your account. Receipt {receipt_no}. Balance due {balance}. Thank you. {business}."] },
  bill_created: { audience: "shop",
    ta: ["புதிய பில்", "வணக்கம் {shop}. பில் {bill_no} ({date}), தொகை {total}. மொத்த பாக்கி {balance}. நன்றி. {business}."],
    en: ["New bill", "Hello {shop}. Bill {bill_no} ({date}), amount {total}. Total balance due {balance}. Thank you. {business}."] },
  credit_note_applied: { audience: "shop",
    ta: ["கிரெடிட் நோட்", "வணக்கம் {shop}. கிரெடிட் நோட் {no}: {amount} உங்கள் கணக்கில் குறைக்கப்பட்டது. நன்றி. {business}."],
    en: ["Credit note", "Hello {shop}. Credit note {no}: {amount} has been deducted from your balance. Thank you. {business}."] },
  upi_to_verify: { audience: "owner",
    ta: ["UPI சரிபார்க்கவும்", "நாணயம்: {shop} {amount} UPI மூலம் செலுத்தியதாக கூறுகிறார் (UTR {utr}). வங்கியில் பார்த்து உறுதி செய்யவும். {business}."],
    en: ["Verify UPI payment", "Naanayam: {shop} says they paid {amount} by UPI (UTR {utr}). Check your bank, then confirm. {business}."] },
  credit_note_waiting: { audience: "owner",
    ta: ["ஒப்புதல் தேவை", "நாணயம்: {staff} {shop} கடைக்கு {amount} கிரெடிட் கேட்டுள்ளார் ({reason}). ஒப்புதல் தரவும். {business}."],
    en: ["Approval needed", "Naanayam: {staff} asks for a {amount} credit for {shop} ({reason}). Please decide. {business}."] },
  handover_waiting: { audience: "owner",
    ta: ["பண ஒப்படைப்பு", "நாணயம்: {staff} {date} அன்று {amount} ஒப்படைத்தார். சரிபார்த்து ஒப்புதல் தரவும். {business}."],
    en: ["Cash handover waiting", "Naanayam: {staff} handed over {amount} for {date}. Please check and approve. {business}."] },
  handover_waiting_off: { audience: "owner",
    ta: ["பண ஒப்படைப்பு: வேறுபாடு", "நாணயம்: {staff} {date} அன்று {amount} ஒப்படைத்தார். கணக்கில் {diff} வேறுபாடு உள்ளது. சரிபார்க்கவும். {business}."],
    en: ["Cash handover: difference", "Naanayam: {staff} handed over {amount} for {date}. It differs from the books by {diff}. Please check. {business}."] },
  handover_approved: { audience: "staff",
    ta: ["ஒப்படைப்பு ஏற்கப்பட்டது", "நாணயம்: {date} அன்றைய {amount} ஒப்படைப்பு ஏற்கப்பட்டது. நன்றி. {business}."],
    en: ["Handover approved", "Naanayam: your {amount} handover for {date} was approved. Thank you. {business}."] },
  handover_rejected: { audience: "staff",
    ta: ["ஒப்படைப்பு திருப்பப்பட்டது", "நாணயம்: {date} அன்றைய ஒப்படைப்பு ஏற்கப்படவில்லை. காரணம்: {note}. உரிமையாளரிடம் பேசவும். {business}."],
    en: ["Handover sent back", "Naanayam: your handover for {date} was not accepted. Reason: {note}. Please speak to the owner. {business}."] },
  handover_recount: { audience: "staff",
    ta: ["மீண்டும் எண்ணவும்", "நாணயம்: {date} அன்றைய பணத்தை மீண்டும் எண்ணவும். காரணம்: {note}. {business}."],
    en: ["Please recount", "Naanayam: please count the {date} cash again. Reason: {note}. {business}."] },
  reset_code: { audience: "staff",
    ta: ["கடவுச்சொல் மீட்பு குறியீடு", "நாணயம்: உங்கள் கடவுச்சொல் மீட்பு குறியீடு {code}. இது 15 நிமிடங்கள் மட்டும் செல்லும். நீங்கள் கேட்கவில்லை என்றால் இதை புறக்கணிக்கவும். {business}."],
    en: ["Password reset code", "Naanayam: your password reset code is {code}. It works for 15 minutes only. If you did not ask for it, ignore this message. {business}."] },
  shop_order: { audience: "owner",
    ta: ["கடையிலிருந்து புதிய ஆர்டர்", "நாணயம்: {shop} கடை {lines} பொருட்களுக்கு ஆர்டர் கேட்டுள்ளது ({order_no}). சரிபார்த்து உறுதி செய்யவும். {business}."],
    en: ["New order from a shop", "Naanayam: {shop} asked for {lines} items ({order_no}). Please check and confirm. {business}."] },
  shop_problem: { audience: "owner",
    ta: ["கடை புகார்", "நாணயம்: {shop} கடை கூறுகிறது: {what}. காரணம்: {note}. சரிபார்க்கவும். {business}."],
    en: ["A shop reports a problem", "Naanayam: {shop} says: {what}. Reason: {note}. Please look into it. {business}."] },
  expiry_alert: { audience: "owner",
    ta: ["காலாவதி எச்சரிக்கை", "நாணயம்: {count} பொருட்கள் {days} நாட்களுக்குள் காலாவதியாகும்: {list}. விரைவாக விற்கவும். {business}."],
    en: ["Expiry alert", "Naanayam: {count} items expire within {days} days: {list}. Please sell them first. {business}."] },
  credit_limit: { audience: "owner",
    ta: ["கடன் வரம்பு தாண்டியது", "நாணயம்: {shop} கடையின் பாக்கி {balance}, வரம்பு {limit} ஐ தாண்டிவிட்டது ({bill_no}). பணம் வசூலிக்கவும். {business}."],
    en: ["Credit limit crossed", "Naanayam: {shop} now owes {balance}, over its limit of {limit} ({bill_no}). Please collect before more goods go. {business}."] },
  order_confirmed: { audience: "shop",
    ta: ["உங்கள் ஆர்டர் உறுதியானது", "நாணயம்: உங்கள் ஆர்டர் {order_no} உறுதி செய்யப்பட்டது. விரைவில் அனுப்புவோம். {business}."],
    en: ["Your order is confirmed", "Naanayam: your order {order_no} is confirmed. We will send it soon. {business}."] },
  test: { audience: "owner",
    ta: ["சோதனை செய்தி", "நாணயம்: இது ஒரு சோதனை செய்தி. இது வந்துவிட்டால் அமைப்பு சரியாக உள்ளது. {business}."],
    en: ["Test message", "Naanayam: this is a test message. If you can read it, the setup works. {business}."] },
};
export const TEMPLATE_CODES = Object.keys(TEMPLATES);

/** "₹1,23,456.00" from whole paise, Indian digit grouping, no floats. */
export function inr(paise: number): string {
  const neg = paise < 0; const a = Math.abs(Math.trunc(paise));
  const rupees = String(Math.trunc(a / 100)), p = String(a % 100).padStart(2, "0");
  const last3 = rupees.slice(-3), rest = rupees.slice(0, -3);
  const grouped = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + last3 : last3;
  return `${neg ? "-" : ""}₹${grouped}.${p}`;
}

const fill = (text: string, vars: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
/** Placeholders in the order they appear. WhatsApp sends them as numbered parameters. */
const order = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 120);

export function compose(code: string, lang: Lang, vars: Record<string, string>) {
  const t = TEMPLATES[code]; if (!t) throw new Error(`unknown message template ${code}`);
  const parts = lang === "both" ? [t.ta, t.en] : [t[lang]];
  const raw = parts.map((p) => p[1]).join("\n\n");
  const names = order(raw);
  return {
    subject: parts.map((p) => p[0]).join(" / "),
    body: fill(raw, vars),
    params: names.map((n) => oneLine(vars[n] ?? "")),
    template: raw,
    names,
  };
}

/** What the owner must register in Meta Business Manager, one entry per message and language. */
export function templatesForMeta() {
  const out: { name: string; language: string; category: "UTILITY"; body: string; example: string[]; audience: Audience }[] = [];
  for (const code of TEMPLATE_CODES) for (const lang of ["ta", "en", "both"] as const) {
    const c = compose(code, lang, {}); let i = 0;
    out.push({ name: waName(code, lang), language: waLang(lang), category: "UTILITY", body: c.template.replace(/\{\w+\}/g, () => `{{${++i}}}`), example: c.names.map((n) => EXAMPLES[n] ?? "sample"), audience: TEMPLATES[code]!.audience });
  }
  return out;
}
const EXAMPLES: Record<string, string> = { shop: "Murugan Stores", amount: "₹2,500.00", staff: "Kumar", receipt_no: "RCT/2026-27/000012", business: "Badri Traders", balance: "₹12,000.00", bill_no: "INV/2026-27/000045", date: "2026-11-29", total: "₹8,400.00", no: "CN/2026-27/000003", utr: "123456789012", reason: "Return", diff: "₹100.00", note: "Count again" };
const waName = (code: string, lang: Lang) => `naanayam_${code}_${lang}`;
const waLang = (lang: Lang) => (lang === "ta" ? "ta" : "en");   // a mixed Tamil + English message is registered as an English template

// ------------------------------------------------------------------ providers
export interface Providers {
  email?: (m: { to: string; subject: string; text: string }) => Promise<string>;
  whatsapp?: (m: { to: string; template: string; language: string; params: string[] }) => Promise<string>;
}
async function postJson(url: string, headers: Record<string, string>, body: string): Promise<any> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 200)}`);
  try { return JSON.parse(text); } catch { return {}; }
}
/** Azure Communication Services Email. ACS_EMAIL_CONNECTION_STRING is "endpoint=https://….communication.azure.com/;accesskey=…", EMAIL_FROM is the verified sender address. */
function acsEmail(conn: string, from: string): NonNullable<Providers["email"]> {
  const endpoint = /endpoint=([^;]+)/i.exec(conn)?.[1], key = /accesskey=(.+)$/i.exec(conn)?.[1];
  if (!endpoint || !key) throw new Error("ACS_EMAIL_CONNECTION_STRING is not in the expected form");
  return async ({ to, subject, text }) => {
    const url = new URL("/emails:send?api-version=2023-03-31", endpoint);
    const body = JSON.stringify({ senderAddress: from, content: { subject, plainText: text }, recipients: { to: [{ address: to }] } });
    const date = new Date().toUTCString(), hash = createHash("sha256").update(body).digest("base64");
    const sig = createHmac("sha256", Buffer.from(key, "base64")).update(`POST\n${url.pathname}${url.search}\n${date};${url.host};${hash}`).digest("base64");
    const r = await postJson(url.toString(), { "x-ms-date": date, "x-ms-content-sha256": hash, Authorization: `HMAC-SHA256 SignedHeaders=x-ms-date;host;x-ms-content-sha256&Signature=${sig}` }, body);
    return String(r.id ?? "");
  };
}
/** WhatsApp Business Cloud API. WHATSAPP_TOKEN is a permanent access token, WHATSAPP_PHONE_ID the sending number's id. */
function whatsappCloud(token: string, phoneId: string, version: string): NonNullable<Providers["whatsapp"]> {
  const url = `https://graph.facebook.com/${version}/${phoneId}/messages`;
  const hdr = { Authorization: `Bearer ${token}` };
  return async ({ to, template, language, params }) => {
    const body = JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template: { name: template, language: { code: language }, components: params.length ? [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] : [] } });
    const r = await postJson(url, hdr, body);
    return String(r.messages?.[0]?.id ?? "");
  };
}
/** Sends a plain-text WhatsApp message (works within 24-hour service window, no template needed). */
export async function whatsappText(to: string, text: string): Promise<string> {
  const env = process.env;
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_ID) throw new Error("WhatsApp is not switched on");
  const ver = env.WHATSAPP_API_VERSION ?? "v21.0";
  const body = JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text } });
  const r = await postJson(`https://graph.facebook.com/${ver}/${env.WHATSAPP_PHONE_ID}/messages`, { Authorization: `Bearer ${env.WHATSAPP_TOKEN}` }, body);
  return String(r.messages?.[0]?.id ?? "");
}
export function providersFromEnv(env: NodeJS.ProcessEnv = process.env): Providers {
  const p: Providers = {};
  try { if (env.ACS_EMAIL_CONNECTION_STRING && env.EMAIL_FROM) p.email = acsEmail(env.ACS_EMAIL_CONNECTION_STRING, env.EMAIL_FROM); } catch (e) { console.error("Email not switched on:", (e as Error).message); }
  if (env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID) p.whatsapp = whatsappCloud(env.WHATSAPP_TOKEN, env.WHATSAPP_PHONE_ID, env.WHATSAPP_API_VERSION ?? "v21.0");
  return p;
}
let providers: Providers = providersFromEnv();
/** Tests and the start-up code swap the providers here. */
export const setProviders = (p: Providers) => { providers = p; };
export const channelStatus = () => ({ email: !!providers.email, whatsapp: !!providers.whatsapp });

// ------------------------------------------------------------------ who gets what
export interface Target { retailerId?: string; userIds?: string[]; owners?: boolean }
interface Recipient { retailerId?: string; userId?: string; email: string | null; phone: string | null; lang: Lang; emailOn: boolean; whatsappOn: boolean }

const wa = (p?: string | null) => { const d = (p ?? "").replace(/\D/g, ""); return d.length >= 10 ? "91" + d.slice(-10) : null; };

function recipients(db: Db, tenantId: string, t: Target): Recipient[] {
  const out: Recipient[] = [];
  if (t.retailerId) {
    const r = db.prepare("SELECT phone, whatsapp_phone FROM retailer WHERE id=? AND tenant_id=?").get(t.retailerId, tenantId) as any;
    const p = db.prepare("SELECT email, language, email_on, whatsapp_on FROM contact_pref WHERE tenant_id=? AND retailer_id=?").get(tenantId, t.retailerId) as any;
    if (r) out.push({ retailerId: t.retailerId, email: p?.email ?? null, phone: wa(r.whatsapp_phone ?? r.phone), lang: p?.language ?? "both", emailOn: p ? !!p.email_on : false, whatsappOn: p ? !!p.whatsapp_on : false });   // a shop must opt in
  }
  const ids = new Set(t.userIds ?? []);
  if (t.owners) for (const o of db.prepare("SELECT u.id FROM app_user u JOIN user_role r ON r.tenant_id=u.tenant_id AND r.user_id=u.id WHERE u.tenant_id=? AND r.role='Owner' AND u.status='Active'").all(tenantId) as { id: string }[]) ids.add(o.id);
  for (const id of ids) {
    const u = db.prepare("SELECT login_phone FROM app_user WHERE id=? AND tenant_id=? AND status='Active'").get(id, tenantId) as any;
    const p = db.prepare("SELECT email, language, email_on, whatsapp_on FROM contact_pref WHERE tenant_id=? AND user_id=?").get(tenantId, id) as any;
    if (u) out.push({ userId: id, email: p?.email ?? null, phone: wa(u.login_phone), lang: p?.language ?? "both", emailOn: p ? !!p.email_on : true, whatsappOn: p ? !!p.whatsapp_on : true });
  }
  return out;
}

/**
 * Queue one message per person per channel. `entityId` (the receipt, bill, handover…) makes it safe to call twice: the same
 * message to the same person is only ever queued once. Never throws.
 */
export function notify(db: Db, tenantId: string, code: string, entityId: string, vars: Record<string, string>, target: Target, only?: Channel): number {
  try {
    const biz = (db.prepare("SELECT name FROM tenant WHERE id=?").get(tenantId) as any)?.name ?? "";
    const all = { business: biz, ...vars };
    let queued = 0;
    for (const r of recipients(db, tenantId, target)) {
      const c = compose(code, r.lang, all);
      const who = r.retailerId ?? r.userId!;
      // The bell inside the portal: always on, both languages kept so the screen can show the one the person reads.
      if (!only) {   // a one-channel message (a password code, a test) never goes to the bell
      const ta = compose(code, "ta", all), en = compose(code, "en", all);
      db.prepare("INSERT INTO inbox_item (id, tenant_id, to_user_id, to_retailer_id, template_code, title_ta, title_en, body_ta, body_en, dedupe_key) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING")
        .run(uid(), tenantId, r.userId ?? null, r.retailerId ?? null, code, ta.subject, en.subject, ta.body, en.body, `${code}:${entityId}:Portal:${who}`); }
      const plans: { channel: Channel; to: string }[] = [];
      if (r.email && r.emailOn && (!only || only === "Email")) plans.push({ channel: "Email", to: r.email });
      if (r.phone && r.whatsappOn && (!only || only === "WhatsApp")) plans.push({ channel: "WhatsApp", to: r.phone });
      for (const p of plans) {
        const on = p.channel === "Email" ? !!providers.email : !!providers.whatsapp;
        const res = db.prepare(`INSERT INTO message_out (id, tenant_id, to_retailer_id, to_user_id, channel, to_address, template_code, language, subject, body, params_json, status, last_error, dedupe_key)
                                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`)
          .run(uid(), tenantId, r.retailerId ?? null, r.userId ?? null, p.channel, p.to, code, r.lang, c.subject, c.body, JSON.stringify(c.params), on ? "Queued" : "Skipped", on ? null : `${p.channel} is not switched on yet`, `${code}:${entityId}:${p.channel}:${who}`);
        queued += res.changes;
      }
    }
    if (queued) kick(db);
    return queued;
  } catch (e) { console.error("notify failed:", (e as Error).message); return 0; }
}

// ------------------------------------------------------------------ sending
const BACKOFF_MIN = [1, 5, 30];
async function run(db: Db): Promise<number> {
  const rows = db.prepare("SELECT * FROM message_out WHERE status='Queued' AND (next_attempt_at IS NULL OR next_attempt_at <= ?) ORDER BY created_at LIMIT 20").all(nowIso()) as any[];
  let sent = 0;
  for (const m of rows) {
    const n = m.attempts + 1;
    try {
      let ref: string;
      if (m.channel === "Email") { if (!providers.email) throw new Error("Email is not switched on"); ref = await providers.email({ to: m.to_address, subject: m.subject, text: m.body }); }
      else { if (!providers.whatsapp) throw new Error("WhatsApp is not switched on"); ref = await providers.whatsapp({ to: m.to_address, template: waName(m.template_code, m.language), language: waLang(m.language), params: JSON.parse(m.params_json ?? "[]") }); }
      db.prepare("UPDATE message_out SET status='Sent', attempts=?, sent_at=?, provider_ref=?, last_error=NULL, next_attempt_at=NULL WHERE id=?").run(n, nowIso(), ref || null, m.id); sent++;
    } catch (e) {
      const msg = (e as Error).message.slice(0, 280);
      if (n > BACKOFF_MIN.length) db.prepare("UPDATE message_out SET status='Failed', attempts=?, last_error=?, next_attempt_at=NULL WHERE id=?").run(n, msg, m.id);
      else db.prepare("UPDATE message_out SET attempts=?, last_error=?, next_attempt_at=? WHERE id=?").run(n, msg, new Date(Date.now() + BACKOFF_MIN[n - 1]! * 60_000).toISOString(), m.id);
    }
  }
  return sent;
}
let chain: Promise<unknown> = Promise.resolve();
/** Sends what is waiting. Runs one at a time so a message can never go out twice. Resolves with how many were sent. */
export function deliver(db: Db): Promise<number> { const p = chain.then(() => run(db)); chain = p.catch(() => undefined); return p; }
const kick = (db: Db) => { setImmediate(() => { deliver(db).catch((e) => console.error("deliver failed:", e)); }); };
/** Retries on a timer, so a short outage at the provider only delays a message. */
export function startOutboxTimer(db: Db, everyMs = 60_000) { const t = setInterval(() => { deliver(db).catch(() => undefined); }, everyMs); t.unref(); return t; }

// ------------------------------------------------------------------ small lookups used by the triggers
export const shopName = (db: Db, tenantId: string, id: string) => { const r = db.prepare("SELECT name, name_ta FROM retailer WHERE id=? AND tenant_id=?").get(id, tenantId) as any; return r?.name || r?.name_ta || ""; };
export const userName = (db: Db, tenantId: string, id: string) => (db.prepare("SELECT display_name n FROM app_user WHERE id=? AND tenant_id=?").get(id, tenantId) as any)?.n ?? "";
export const shopBalance = (db: Db, tenantId: string, id: string) => inr(((db.prepare("SELECT balance_paise b FROM v_retailer_balance WHERE tenant_id=? AND retailer_id=?").get(tenantId, id) as any)?.b as number | undefined) ?? 0);
