import { useEffect, useState } from "react";
import { Mail, MessageCircle } from "lucide-react";
import { api, ApiErr, fmtDate } from "./api";
import { useT } from "./i18n";
import { Err } from "./ui";

const msg = (e: unknown) => (e instanceof ApiErr ? e.message : "Error");
interface Pref { email: string | null; language: string; email_on: boolean; whatsapp_on: boolean }

/** One person's or one shop's email address, language and yes/no for email and WhatsApp. `path` is /api/contacts/me or /api/contacts/retailer/<id>. */
export function ContactForm({ path, shop = false }: { path: string; shop?: boolean }) {
  const t = useT(); const [p, setP] = useState<Pref | null>(null); const [err, setErr] = useState<string | null>(null); const [saved, setSaved] = useState(false);
  useEffect(() => { api.get<Pref>(path).then(setP).catch((e) => setErr(msg(e))); }, [path]);
  if (!p) return <Err msg={err} />;
  const set = (x: Partial<Pref>) => { setP({ ...p, ...x }); setSaved(false); };
  const save = async () => { setErr(null); try { setP(await api.put<Pref>(path, { email: p.email ?? "", language: p.language, email_on: p.email_on, whatsapp_on: p.whatsapp_on })); setSaved(true); } catch (e) { setErr(msg(e)); } };
  return (
    <div><Err msg={err} />
      {shop && <div className="muted" style={{ marginBottom: 6 }}>{t("shopAgreed")}</div>}
      <label className="f">{t("emailAddr")}<input type="email" inputMode="email" autoCapitalize="none" value={p.email ?? ""} onChange={(e) => set({ email: e.target.value, email_on: e.target.value ? true : p.email_on })} /></label>
      <label className="row" style={{ margin: "8px 0", gap: 12 }}><input type="checkbox" style={{ width: 26, height: 26, flex: "none", padding: 0 }} checked={p.email_on} onChange={(e) => set({ email_on: e.target.checked })} /><span className="grow">{t("emailOk")}</span></label>
      <label className="row" style={{ margin: "8px 0", gap: 12 }}><input type="checkbox" style={{ width: 26, height: 26, flex: "none", padding: 0 }} checked={p.whatsapp_on} onChange={(e) => set({ whatsapp_on: e.target.checked })} /><span className="grow">{t("whatsappOk")}</span></label>
      <div className="seg" role="group" aria-label={t("langLabel")}>{([["both", t("langBoth")], ["ta", t("langTa")], ["en", t("langEn")]] as const).map(([k, l]) => <button key={k} className={p.language === k ? "on" : ""} onClick={() => set({ language: k })}>{l}</button>)}</div>
      <button className="btn go block" style={{ marginTop: 10 }} onClick={save}>{saved ? "✔ " : ""}{t("saveContact")}</button>
    </div>
  );
}

const STATUS_CLASS: Record<string, string> = { Sent: "go", Queued: "wait", Failed: "stop", Skipped: "wait" };

/** Owner's view: which channels are switched on, my own contact, a test button, and what was sent. */
export function MessagesCard() {
  const t = useT(); const [st, setSt] = useState<{ email: boolean; whatsapp: boolean } | null>(null); const [log, setLog] = useState<any[]>([]); const [err, setErr] = useState<string | null>(null); const [info, setInfo] = useState<string | null>(null);
  const load = () => { api.get<{ email: boolean; whatsapp: boolean }>("/api/messages/status").then(setSt).catch((e) => setErr(msg(e))); api.get<any[]>("/api/messages?limit=10").then(setLog).catch(() => undefined); };
  useEffect(() => { load(); }, []);
  const test = async (channel: "Email" | "WhatsApp") => { setErr(null); setInfo(null); try { await api.post("/api/messages/test", { channel }); setInfo(t("queuedTest")); setTimeout(load, 3000); } catch (e) { setErr(msg(e)); } };
  return (
    <details className="card"><summary><b><Mail aria-hidden size={20} /> {t("messages")}</b></summary><Err msg={err} />{info && <div className="okbox" role="status">{info}</div>}
      {([["Email", Mail, st?.email], ["WhatsApp", MessageCircle, st?.whatsapp]] as const).map(([ch, Icon, on]) => <div key={ch} style={{ margin: "12px 0" }}>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}><Icon aria-hidden size={20} style={{ flex: "none" }} /><b className="grow" style={{ minWidth: 110 }}>{ch === "Email" ? t("emailAddr") : "WhatsApp"}</b><span className={`pill ${on ? "go" : "wait"}`}>{on ? t("channelOn") : t("channelOff")}</span></div>
        {on && <button className="btn ghost block" style={{ marginTop: 6 }} onClick={() => test(ch)}>{t("sendTest")}</button>}</div>)}
      <ContactForm path="/api/contacts/me" />
      <h2 style={{ marginTop: 14 }}>{t("messages")}</h2>
      {!log.length && <div className="muted">{t("noMessages")}</div>}
      {log.map((m) => <div key={m.id} className="row" style={{ marginTop: 6 }}><div className="grow"><b>{m.to_name}</b><div className="muted">{m.channel} · {fmtDate(m.created_at.slice(0, 10))}{m.last_error ? ` · ${m.last_error}` : ""}</div></div><span className={`pill ${STATUS_CLASS[m.status]}`}>{t(("msg" + m.status) as any)}</span></div>)}
    </details>
  );
}
