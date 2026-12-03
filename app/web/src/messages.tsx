import { useEffect, useState } from "react";
import { Mail, MessageCircle, Send, Phone, RefreshCw, CheckCircle, XCircle, Clock, AlertTriangle } from "lucide-react";
import { api, ApiErr, fmtDate } from "./api";
import { useLang, useT } from "./i18n";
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
const STATUS_ICON: Record<string, any> = { Sent: CheckCircle, Queued: Clock, Failed: XCircle, Skipped: AlertTriangle };

/** Channel status row with icon and test button */
function ChannelRow({ name, icon: Icon, on, onTest, busy }: { name: string; icon: any; on: boolean; onTest: () => void; busy: boolean }) {
  const t = useT(); const [lang] = useLang();
  return (
    <div style={{ padding: "10px 0", borderBottom: "1px solid var(--border, #e5e7eb)" }}>
      <div className="row" style={{ gap: 8 }}>
        <Icon aria-hidden size={22} style={{ flex: "none", color: on ? "var(--go, #16a34a)" : "var(--muted-fg, #94a3b8)" }} />
        <b className="grow" style={{ minWidth: 100 }}>{name}</b>
        <span className={`pill ${on ? "go" : "wait"}`} style={{ fontSize: 13 }}>{on ? (lang === "ta" ? "அமைக்கப்பட்டது; அனுப்பல் சோதிக்கப்படவில்லை" : "Configured; delivery not verified") : t("channelOff")}</span>
      </div>
      {on && <button className="btn ghost" style={{ marginTop: 6, fontSize: 13 }} onClick={onTest} disabled={busy}>
        <Send size={14} aria-hidden style={{ marginRight: 4 }} />{busy ? t("sending") : t("sendTest")}
      </button>}
    </div>
  );
}

/** Quick WhatsApp test: send plain text to any phone, no template needed */
function QuickWhatsAppTest() {
  const t = useT();
  const [phone, setPhone] = useState("");
  const [text, setText] = useState("Naanayam · நாணயம் — test message. If you see this, WhatsApp is working! ✅");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const send = async () => {
    setErr(null); setResult(null); setBusy(true);
    try {
      const r = await api.post<{ sent: boolean; to: string; message_id: string }>("/api/messages/test-text", { phone, text });
      setResult(`${t("msgSentOk")} → ${r.to} (${r.message_id.slice(0, 12)}…)`);
    } catch (e) { setErr(msg(e)); }
    setBusy(false);
  };

  return (
    <div style={{ marginTop: 12, padding: 12, background: "var(--surface-raised, #f8fafc)", borderRadius: 8, border: "1px solid var(--border, #e5e7eb)" }}>
      <div className="row" style={{ gap: 6, marginBottom: 8 }}><Phone size={16} aria-hidden /><b>{t("testWhatsApp")}</b></div>
      <div className="muted" style={{ fontSize: 13, marginBottom: 8 }}>{t("testWhatsAppHelp")}</div>
      <Err msg={err} />
      {result && <div className="okbox" role="status" style={{ marginBottom: 8 }}>{result}</div>}
      <label className="f">{t("phoneNumber")}
        <input type="tel" inputMode="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} style={{ fontVariantNumeric: "tabular-nums" }} />
      </label>
      <label className="f" style={{ marginTop: 6 }}>
        <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} style={{ width: "100%", resize: "vertical", fontFamily: "inherit", fontSize: 14, padding: 8, borderRadius: 6, border: "1px solid var(--border, #cbd5e1)" }} />
      </label>
      <button className="btn go" style={{ marginTop: 8 }} onClick={send} disabled={busy || phone.replace(/\D/g, "").length < 10}>
        <MessageCircle size={16} aria-hidden style={{ marginRight: 4 }} />{busy ? t("sending") : t("sendNow")}
      </button>
    </div>
  );
}

/** Message log table */
function MessageLog({ filter }: { filter?: string }) {
  const t = useT();
  const [log, setLog] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    const qs = filter && filter !== "all" ? `?limit=50&status=${filter}` : "?limit=50";
    api.get<any[]>(`/api/messages${qs}`).then(setLog).catch(() => undefined).finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, [filter]);

  if (loading) return <div className="muted" style={{ padding: 12 }}>{t("loading")}</div>;
  if (!log.length) return <div className="muted" style={{ padding: 12 }}>{t("noMessages")}</div>;

  return (
    <div style={{ marginTop: 8 }}>
      {log.map((m) => {
        const SIcon = STATUS_ICON[m.status] || Clock;
        return (
          <div key={m.id} className="row" style={{ padding: "8px 0", borderBottom: "1px solid var(--border, #f1f5f9)", gap: 8 }}>
            {m.channel === "WhatsApp" ? <MessageCircle size={16} aria-hidden style={{ flex: "none", color: "#25D366" }} /> : <Mail size={16} aria-hidden style={{ flex: "none", color: "#3b82f6" }} />}
            <div className="grow" style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 500, fontSize: 14 }}>{m.to_name || "—"}</div>
              <div className="muted" style={{ fontSize: 12 }}>
                {m.template_code} · {m.language} · {fmtDate(m.created_at.slice(0, 10))}
                {m.sent_at && ` · ${m.sent_at.slice(11, 16)}`}
              </div>
              {m.last_error && <div style={{ fontSize: 12, color: "var(--stop, #dc2626)", marginTop: 2 }}>{m.last_error.slice(0, 80)}</div>}
            </div>
            <span className={`pill ${STATUS_CLASS[m.status]}`} style={{ fontSize: 12, whiteSpace: "nowrap" }}>
              <SIcon size={12} aria-hidden style={{ marginRight: 3, verticalAlign: -1 }} />{t(("msg" + m.status) as any)}
            </span>
          </div>
        );
      })}
      <button className="btn ghost block" style={{ marginTop: 8, fontSize: 13 }} onClick={load}>
        <RefreshCw size={14} aria-hidden style={{ marginRight: 4 }} />{t("retry")}
      </button>
    </div>
  );
}

/** Owner's view: which channels are switched on, my own contact, a test button, and what was sent. */
export function MessagesCard() {
  const t = useT();
  const [st, setSt] = useState<{ email: boolean; whatsapp: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<"status" | "test" | "log" | "contact">("status");
  const [logFilter, setLogFilter] = useState("all");

  const load = () => { api.get<{ email: boolean; whatsapp: boolean }>("/api/messages/status").then(setSt).catch((e) => setErr(msg(e))); };
  useEffect(() => { load(); }, []);

  const test = async (channel: "Email" | "WhatsApp") => {
    setErr(null); setInfo(null); setBusy(channel);
    try { await api.post("/api/messages/test", { channel }); setInfo(t("queuedTest")); }
    catch (e) { setErr(msg(e)); }
    setBusy(null);
  };

  return (
    <details className="card" open>
      <summary><b><MessageCircle aria-hidden size={20} style={{ marginRight: 4 }} /> {t("messages")}</b></summary>
      <Err msg={err} />
      {info && <div className="okbox" role="status">{info}</div>}

      {/* Sub-tabs */}
      <div className="seg" role="group" style={{ marginTop: 10, marginBottom: 10 }}>
        {([["status", t("messages")], ["test", t("quickTest")], ["log", t("msgLog")], ["contact", t("myContact")]] as const).map(([k, l]) =>
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)} style={{ fontSize: 13 }}>{l}</button>
        )}
      </div>

      {/* ---- Channels tab ---- */}
      {tab === "status" && !st && <div className="muted">{t("loading")}</div>}
      {tab === "status" && st && <>
        <ChannelRow name="WhatsApp" icon={MessageCircle} on={!!st?.whatsapp} onTest={() => test("WhatsApp")} busy={busy === "WhatsApp"} />
        <ChannelRow name="Email" icon={Mail} on={!!st?.email} onTest={() => test("Email")} busy={busy === "Email"} />

        {!st?.whatsapp && <div style={{ marginTop: 10, padding: 10, background: "#fef3c7", borderRadius: 6, fontSize: 13 }}>
          <b>WhatsApp setup:</b> Add <code>WHATSAPP_TOKEN</code> and <code>WHATSAPP_PHONE_ID</code> in Azure → App Service → Environment variables, then restart.
        </div>}
        {!st?.email && <div style={{ marginTop: 10, padding: 10, background: "#fef3c7", borderRadius: 6, fontSize: 13 }}>
          <b>Email setup:</b> Add <code>ACS_EMAIL_CONNECTION_STRING</code> and <code>EMAIL_FROM</code> in Azure → App Service → Environment variables, then restart.
        </div>}

        <div style={{ marginTop: 12 }}>
          <button className="btn ghost" style={{ fontSize: 13 }} onClick={load}><RefreshCw size={14} aria-hidden style={{ marginRight: 4 }} />{t("retry")}</button>
        </div>
      </>}

      {/* ---- Quick Test tab ---- */}
      {tab === "test" && <>
        {st?.whatsapp && <QuickWhatsAppTest />}
        {!st?.whatsapp && <div className="muted" style={{ padding: 12 }}>WhatsApp {t("channelOff")}</div>}
      </>}

      {/* ---- Log tab ---- */}
      {tab === "log" && <>
        <div className="seg" role="group" style={{ marginBottom: 8 }}>
          {[["all", t("allChannels")], ["Sent", t("msgSent")], ["Queued", t("msgQueued")], ["Failed", t("msgFailed")]].map(([k, l]) =>
            <button key={k!} className={logFilter === k ? "on" : ""} onClick={() => setLogFilter(k!)} style={{ fontSize: 12 }}>{l}</button>
          )}
        </div>
        <MessageLog filter={logFilter} />
      </>}

      {/* ---- My Contact tab ---- */}
      {tab === "contact" && <ContactForm path="/api/contacts/me" />}
    </details>
  );
}
