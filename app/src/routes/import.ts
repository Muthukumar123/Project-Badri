import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, bad, ctxOf, need } from "../core.js";
import { nowIso, todayIST, uid } from "../db.js";

/** Splits one CSV line. Handles "quoted, commas" and doubled quotes. */
function splitLine(line: string): string[] {
  const out: string[] = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ",") { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  out.push(cur.trim()); return out;
}
/** "12,500.50" -> 1250050 paise. Text only, no floating point. Returns null when it is not a money amount. */
export function paiseFromText(t: string): number | null {
  const s = t.replace(/[₹,\s]/g, "");
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(s);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || 0) : null;
}
const searchText = (r: { code: string; name: string; name_ta?: string | null; phone?: string | null; village?: string | null }) => [r.code, r.name, r.name_ta, r.phone, r.village].filter(Boolean).join(" ").toLowerCase();

/** Day-one load: shops and what each one already owes. Columns: name, name_ta, phone, village, beat, opening_balance (rupees), and optional email and whatsapp_ok (yes if the shop agreed to WhatsApp messages). */
export function importRoutes(app: FastifyInstance) {
  app.post("/api/import/retailers", async (req) => {
    const c = ctxOf(req); need(c, "settings.manage");
    const b = z.object({ csv: z.string().min(3).max(900_000), dry_run: z.boolean().default(true) }).parse(req.body);
    const lines = b.csv.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
    const head = splitLine(lines[0]!).map((h) => h.toLowerCase().replace(/\s+/g, "_"));
    if (!head.includes("name")) throw bad("no_name_column", "The first line must have a column called name");
    const col = (row: string[], k: string) => { const i = head.indexOf(k); return i < 0 ? "" : (row[i] ?? ""); };
    const beats = new Map((c.db.prepare("SELECT id, code, name FROM beat WHERE tenant_id=?").all(c.tenantId) as any[]).flatMap((x) => [[x.code.toLowerCase(), x.id], [x.name.toLowerCase(), x.id]]));
    const have = new Set((c.db.prepare("SELECT name, COALESCE(phone,'') phone FROM retailer WHERE tenant_id=?").all(c.tenantId) as any[]).map((r) => `${r.name.toLowerCase()}|${r.phone}`));
    let seq = (c.db.prepare("SELECT COUNT(*) n FROM retailer WHERE tenant_id=?").get(c.tenantId) as any).n;
    const results: { line: number; name: string; status: "ok" | "skipped" | "error"; message?: string; opening_paise?: number }[] = [];
    const good: any[] = [];
    lines.slice(1).forEach((l, i) => {
      const row = splitLine(l), name = col(row, "name"), phone = col(row, "phone").replace(/\D/g, "").slice(-10);
      const line = i + 2, fail = (message: string) => results.push({ line, name, status: "error", message });
      if (!name) return fail("Shop name is empty");
      if (col(row, "phone") && phone.length !== 10) return fail("Phone must be 10 digits");
      const key = `${name.toLowerCase()}|${phone}`;
      if (have.has(key)) return void results.push({ line, name, status: "skipped", message: "Already in the list" });
      const beatText = col(row, "beat"); const beat = beatText ? beats.get(beatText.toLowerCase()) : undefined;
      if (beatText && !beat) return fail(`Route "${beatText}" does not exist. Add it first`);
      const balText = col(row, "opening_balance"); const bal = balText ? paiseFromText(balText) : 0;
      if (bal === null) return fail("Opening balance is not an amount in rupees");
      const email = col(row, "email"); if (email && !/^[^\s@]{1,64}@[^\s@]{1,150}\.[^\s@]{2,}$/.test(email)) return fail("Email address does not look right");
      const wok = /^(y|yes|true|1|ஆம்)$/i.test(col(row, "whatsapp_ok"));
      if (wok && !phone) return fail("WhatsApp needs the shop's phone number");
      have.add(key); seq++;
      good.push({ code: `S${String(seq).padStart(4, "0")}`, name, name_ta: col(row, "name_ta") || null, phone: phone || null, village: col(row, "village") || null, beat_id: beat ?? null, bal, email: email || null, wok });
      results.push({ line, name, status: "ok", opening_paise: bal ?? 0 });
    });
    const summary = { to_add: good.length, skipped: results.filter((r) => r.status === "skipped").length, errors: results.filter((r) => r.status === "error").length, opening_total_paise: good.reduce((s, g) => s + g.bal, 0) };
    if (b.dry_run || summary.errors > 0) return { dry_run: true, saved: false, ...summary, results };
    c.db.transaction(() => {
      for (const g of good) {
        const id = uid();
        c.db.prepare("INSERT INTO retailer (id, tenant_id, code, name, name_ta, phone, whatsapp_phone, village, beat_id, search_text) VALUES (?,?,?,?,?,?,?,?,?,?)").run(id, c.tenantId, g.code, g.name, g.name_ta, g.phone, g.phone, g.village, g.beat_id, searchText(g));
        if (g.email || g.wok) c.db.prepare("INSERT INTO contact_pref (id, tenant_id, retailer_id, email, language, email_on, whatsapp_on) VALUES (?,?,?,?, 'both', ?, ?)").run(uid(), c.tenantId, id, g.email, g.email ? 1 : 0, g.wok ? 1 : 0);
        if (g.bal > 0) c.db.prepare("INSERT INTO ar_entry (id, tenant_id, retailer_id, entry_date, entry_type, amount_paise, source_type, source_id, posting_key, posted_by, posted_at, note) VALUES (?,?,?,?, 'OpeningBalance', ?, 'import', ?, ?, ?, ?, 'Opening balance')").run(uid(), c.tenantId, id, todayIST(), g.bal, id, `open:${id}`, c.userId, nowIso());
      }
      audit(c, "import.retailers", "retailer", null, null, summary);
    })();
    return { dry_run: false, saved: true, ...summary, results };
  });
}
