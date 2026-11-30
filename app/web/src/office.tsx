import { useEffect, useState } from "react";
import { Building2, CheckCircle2, XCircle, RotateCcw, UserPlus, KeyRound, CalendarDays, BadgeCheck, Clock, Smartphone, Upload } from "lucide-react";
import { api, ApiErr, fmtDate, rupees, type Me } from "./api";
import { useLang, useT } from "./i18n";
import { Err, Loading } from "./ui";
import { go } from "./field";
import { MessagesCard } from "./messages";
import { DaySheet } from "./daysheet";

const msg = (e: unknown) => (e instanceof ApiErr ? e.message : "Error");

// ---------------------------------------------------------------- the day, grouped by shop
export function Day() {
  const t = useT(); const [d, setD] = useState<any>(null); const [err, setErr] = useState<string | null>(null);
  const [date, setDate] = useState(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
  useEffect(() => { setD(null); api.get<any>(`/api/day?date=${date}`).then(setD).catch((e) => setErr(msg(e))); }, [date]);
  const sum = (f: (x: any) => boolean) => (d?.totals ?? []).filter(f).reduce((s: number, x: any) => s + x.paise, 0);
  return (
    <div className="page">
      <DaySheet mine={false} meId="" />
      <label className="datebtn"><CalendarDays size={22} aria-hidden /><span>{fmtDate(date)}</span><input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label={t("pickDate")} /></label>
      <button className="btn ghost block" onClick={() => go("#/dues")}>{t("dues")}</button>
      <Err msg={err} />{!d && !err && <Loading />}
      {d && <>
        <div className="banner">
          <div className="kicker">{t("day_total")} · {d.shops.length} {t("shopsVisited")}</div>
          <div className="big3">{rupees(sum(() => true))}</div>
        </div>
        <div className="stats">
          <div className="card stat"><span className="chip go"><BadgeCheck size={20} aria-hidden /></span><span className="muted">{t("clearedHere")}</span><b className="num" style={{ color: "var(--go)" }}>{rupees(sum((x) => x.status === "Cleared"))}</b></div>
          <div className="card stat"><span className="chip wait"><Clock size={20} aria-hidden /></span><span className="muted">{t("receivedNotCleared")}</span><b className="num" style={{ color: "var(--wait)" }}>{rupees(sum((x) => ["Captured", "InHandover"].includes(x.status)))}</b></div>
        </div>
        {d.shops.map((s: any) => (
          <div key={s.visit_id} className="card">
            <div className="row"><b className="grow name" style={{ fontSize: 18 }}>{s.name_ta || s.name}</b>{s.collected_paise > 0 && <span className={`pill ${s.cleared_paise >= s.collected_paise ? "go" : "wait"}`}>{s.cleared_paise >= s.collected_paise ? <BadgeCheck size={15} aria-hidden /> : <Clock size={15} aria-hidden />}{rupees(s.collected_paise)}</span>}</div>
            <div className="dayrow">
              <div><span>{t("billed")}</span><b className="num">{rupees(s.billed_paise)}</b></div>
              <div><span>{t("collected")}</span><b className="num">{s.collected_paise ? rupees(s.collected_paise) : "–"}</b></div>
              <div><span>{t("owes")}</span><b className="num" style={{ color: s.shop_balance_paise > 0 ? "var(--stop)" : undefined }}>{rupees(s.shop_balance_paise)}</b></div>
            </div>
          </div>
        ))}
      </>}
    </div>
  );
}

// ---------------------------------------------------------------- approvals: cash handovers and UPI
export function Approvals() {
  const t = useT(); const [hs, setHs] = useState<any[] | null>(null); const [upi, setUpi] = useState<any[]>([]); const [cn, setCn] = useState<any[]>([]); const [open, setOpen] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null); const [note, setNote] = useState(""); const [sd, setSd] = useState<"Open" | "WrittenOff" | "Waived">("Open");
  const load = () => { api.get<any[]>("/api/handovers?status=Submitted").then(setHs).catch((e) => setErr(msg(e))); api.get<any[]>("/api/receipts?status=Captured&mode=Upi").then(setUpi).catch(() => setUpi([])); api.get<any[]>("/api/credit-notes?status=Draft").then(setCn).catch(() => setCn([])); };
  const decideCn = async (id: string, decision: "Approve" | "Reject") => { try { await api.post(`/api/credit-notes/${id}/decide`, { decision, note: decision === "Reject" ? "Not accepted" : undefined }); load(); } catch (e) { setErr(msg(e)); } };
  useEffect(load, []);
  const show = async (id: string) => { setErr(null); setNote(""); setSd("Open"); setOpen(await api.get(`/api/handovers/${id}`)); };
  const decide = async (decision: "Approve" | "Reject" | "Recount") => {
    setErr(null);
    try { await api.post(`/api/handovers/${open.id}/decide`, { decision, review_note: note || undefined, shortage_decision: decision === "Approve" && open.summary.unexplained_paise !== 0 ? sd : undefined }); setOpen(null); load(); }
    catch (e) { setErr(msg(e)); }
  };
  const verify = async (id: string, result: "Verified" | "Failed") => { try { await api.post(`/api/receipts/${id}/verify`, { result, reason: result === "Failed" ? "Not found in bank" : undefined }); load(); } catch (e) { setErr(msg(e)); } };
  if (open) {
    const off = open.summary.unexplained_paise as number;
    return (
      <div className="page">
        <button className="btn ghost" onClick={() => setOpen(null)}>{t("back")}</button><Err msg={err} />
        <div className="card"><h2>{open.handover_no} · {fmtDate(open.business_date)}</h2>
          <div className="row"><span className="grow">{t("expected")}</span><span className="num">{rupees(open.summary.expected_paise)}</span></div>
          <div className="row"><span className="grow">{t("counted")}</span><span className="num">{rupees(open.summary.counted_paise)}</span></div>
          <div className="row"><span className="grow">{t("difference")}</span><span className={`pill ${off === 0 ? "go" : "stop"}`}>{off === 0 ? t("match") : `${off < 0 ? t("short") : t("extra")} ${rupees(Math.abs(off))}`}</span></div>
          {open.reason && <div className="muted">“{open.reason}”</div>}</div>
        <div className="card">{open.receipts.map((r: any) => <div key={r.id} className="row"><span className="grow">{r.retailer_name_ta || r.retailer_name}</span><span className="num">{rupees(r.amount_paise)}</span>
          <a className="linkbtn" href={`/api/receipts/${r.id}/print`} target="_blank" rel="noreferrer" style={{ marginLeft: 6 }}>🖨</a></div>)}</div>
        {off !== 0 && <div className="seg">{([["Open", t("recoverLater")], ["WrittenOff", t("writeOff")], ["Waived", t("waive")]] as const).map(([k, l]) => <button key={k} className={sd === k ? "on" : ""} onClick={() => setSd(k)}>{l}</button>)}</div>}
        <label className="f">{t("note")}<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <div className="grid2"><button className="btn go big" onClick={() => decide("Approve")}><CheckCircle2 size={34} aria-hidden />{t("approve")}</button>
          <button className="btn wait big" disabled={!note} onClick={() => decide("Recount")}><RotateCcw size={34} aria-hidden />{t("recount")}</button></div>
        <button className="btn stop block" disabled={!note} onClick={() => decide("Reject")}><XCircle aria-hidden />{t("reject")}</button>
        {!note && <div className="muted">{t("needNote")}</div>}
      </div>
    );
  }
  return (
    <div className="page"><Err msg={err} />{!hs && <Loading />}
      <h2>{t("handoverWaiting")}</h2>
      {hs && !hs.length && <div className="card muted">{t("nothingPending")}</div>}
      {hs?.map((h) => <button key={h.handover_id} className="shop" onClick={() => show(h.handover_id)}><div className="grow"><div className="name">{h.salesman_name}</div><div className="sub">{h.handover_no} · {fmtDate(h.business_date)}</div></div>
        <div style={{ textAlign: "right" }}><div className="num">{rupees(h.counted_paise)}</div>{h.unexplained_paise !== 0 && <span className="pill stop">{rupees(Math.abs(h.unexplained_paise))}</span>}</div></button>)}
      <h2>{t("pendingUpi")}</h2>
      {!upi.length && <div className="card muted">{t("nothingPending")}</div>}
      {upi.map((u) => <div key={u.id} className="card row"><div className="grow"><b>{u.retailer_name_ta || u.retailer_name}</b><div className="muted">{u.collected_by_name} · {u.business_date}</div></div><span className="num">{rupees(u.amount_paise)}</span>
        <button className="btn go" aria-label={t("verify")} onClick={() => verify(u.id, "Verified")}><CheckCircle2 aria-hidden /></button><button className="btn stop" aria-label={t("fail")} onClick={() => verify(u.id, "Failed")}><XCircle aria-hidden /></button></div>)}
      <h2>{t("creditRequests")}</h2>
      {!cn.length && <div className="card muted">{t("nothingPending")}</div>}
      {cn.map((n) => <div key={n.id} className="card row"><div className="grow"><b>{n.retailer_name_ta || n.retailer_name}</b><div className="muted">{n.requested_by} · {t(("ret_" + n.reason) as any)}</div></div><span className="num">{rupees(n.amount_paise)}</span>
        <button className="btn go" aria-label={t("approve")} onClick={() => decideCn(n.id, "Approve")}><CheckCircle2 aria-hidden /></button><button className="btn stop" aria-label={t("reject")} onClick={() => decideCn(n.id, "Reject")}><XCircle aria-hidden /></button></div>)}
    </div>
  );
}

// ---------------------------------------------------------------- dues
export function Dues() {
  const t = useT(); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState<string | null>(null); const [q, setQ] = useState("");
  useEffect(() => { api.get<any[]>("/api/dues").then(setRows).catch((e) => setErr(msg(e))); }, []);
  const shown = (rows ?? []).filter((r) => !q || (r.name + (r.name_ta ?? "") + (r.village ?? "")).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="page"><input placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("search")} /><Err msg={err} />{!rows && !err && <Loading />}
      {shown.map((r) => <button key={r.retailer_id} className="shop" onClick={() => go(`#/shop/${r.retailer_id}`)}><div className="grow"><div className="name">{r.name_ta || r.name}</div><div className="sub">{r.village}</div></div>
        <div style={{ textAlign: "right" }}><div className="num" style={{ color: "var(--stop)" }}>{rupees(r.balance_paise)}</div>{r.pending_paise > 0 && <span className="pill wait">{rupees(r.pending_paise)}</span>}</div></button>)}
    </div>
  );
}

// ---------------------------------------------------------------- staff (owner)
// Three staff groups (the owner's decision). A group is a bundle of roles; the shop is not staff.
const GROUPS = {
  Office: { ta: "அலுவலகம்", en: "Office", roles: ["Manager", "Accounts", "Cashier", "Purchase", "Warehouse", "Packer"], noteTa: "மேலாளர், கணக்கு, காசாளர், கொள்முதல், கிடங்கு, பேக்கர்", noteEn: "Manager, accounts, cashier, purchase, warehouse, packer" },
  Field: { ta: "களப் பணி", en: "Field", roles: ["Salesman", "Delivery"], noteTa: "விற்பனை, டெலிவரி, வசூல் (தன் தெரு மட்டும்)", noteEn: "Sales, delivery, collection (own beat only)" },
  Auditor: { ta: "தணிக்கை", en: "Auditor", roles: ["Auditor"], noteTa: "பார்க்க மட்டும்", noteEn: "View only" },
} as const;
type Group = keyof typeof GROUPS;
const groupOf = (roles: string[]): string => roles.includes("Owner") ? "Owner" : (Object.keys(GROUPS) as Group[]).find((g) => GROUPS[g].roles.some((r) => roles.includes(r))) ?? "";
export function Staff({ me }: { me: Me }) {
  const t = useT(); const [lang] = useLang(); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState<string | null>(null); const [shown, setShown] = useState<string | null>(null);
  const [f, setF] = useState({ uid: "", phone: "", name: "", role: "Field", email: "" });
  const load = () => api.get<any[]>("/api/users").then(setRows).catch((e) => setErr(msg(e)));
  useEffect(() => { load(); }, []);
  const roleLabel = (r: string) => t(("role" + r) as any);
  const add = async () => { setErr(null); try { const r = await api.post<{ user_id: string; temporary_password: string }>("/api/users", { user_id: f.uid.trim() || undefined, phone: f.phone, display_name: f.name, roles: [...GROUPS[f.role as Group].roles], email: f.email.trim() || undefined }); setShown(`${f.name} · ${t("userId")}: ${r.user_id} · ${r.temporary_password}`); setF({ uid: "", phone: "", name: "", role: "Field", email: "" }); load(); } catch (e) { setErr(msg(e)); } };
  const reset = async (id: string, name: string) => { try { const r = await api.post<{ temporary_password: string }>(`/api/users/${id}/reset-password`); setShown(`${name}: ${r.temporary_password}`); } catch (e) { setErr(msg(e)); } };
  const saveEmail = async (u: any) => {
    const v = window.prompt(lang === "ta" ? `${u.display_name} மின்னஞ்சல்` : `Email for ${u.display_name}`, u.email ?? "");
    if (v === null) return;
    try { await api.put(`/api/contacts/user/${u.id}`, { email: v.trim() || null, language: "both", email_on: true, whatsapp_on: false }); load(); } catch (e) { setErr(msg(e)); }
  };
  const toggle = async (u: any) => { try { await api.patch(`/api/users/${u.id}`, { status: u.status === "Active" ? "Disabled" : "Active" }); load(); } catch (e) { setErr(msg(e)); } };
  return (
    <div className="page"><Err msg={err} />
      {shown && <div className="okbox"><div>{t("tempPassword")}</div><div className="num" style={{ fontSize: 30 }}>{shown}</div></div>}
      {me.roles.includes("Owner") && <BusinessCard />}<UpiCard /><MessagesCard /><ImportCard />{me.roles.includes("Owner") && <BackupCard />}
      <div className="card"><h2><UserPlus aria-hidden size={22} /> {t("addStaff")}</h2>
        <label className="f">{t("name")}<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="f">{t("userIdOpt")}<input autoCapitalize="none" autoCorrect="off" value={f.uid} onChange={(e) => setF({ ...f, uid: e.target.value.replace(/\s/g, "") })} /></label>
        <label className="f">{t("phone")}<input inputMode="numeric" maxLength={10} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, "") })} /></label>
        <label className="f">{lang === "ta" ? "மின்னஞ்சல் (எச்சரிக்கைகளுக்கும் கடவுச்சொல் மீட்புக்கும்)" : "Email (for alerts and password reset)"}<input type="email" autoCapitalize="none" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label className="f">{t("role")}<select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{(Object.keys(GROUPS) as Group[]).map((g) => <option key={g} value={g}>{lang === "ta" ? GROUPS[g].ta : GROUPS[g].en}</option>)}</select><span className="muted">{lang === "ta" ? GROUPS[f.role as Group].noteTa : GROUPS[f.role as Group].noteEn}</span></label>
        <button className="btn go block" style={{ marginTop: 10 }} disabled={f.phone.length !== 10 || !f.name} onClick={add}>{t("save")}</button></div>
      {!rows && <Loading />}
      {rows?.map((u) => <div key={u.id} className="card row"><div className="grow"><b>{u.display_name}</b><div className="muted">{u.login_id} · {u.login_phone} · {groupOf(u.roles) === "Owner" ? roleLabel("Owner") : (GROUPS[groupOf(u.roles) as Group]?.[lang === "ta" ? "ta" : "en"] ?? "")}{u.status !== "Active" ? (lang === "ta" ? " · முடக்கம்" : " · disabled") : ""}<br />{u.email ?? (lang === "ta" ? "மின்னஞ்சல் இல்லை" : "no email")}</div></div>
        {u.status === "Disabled" && <span className="pill stop">{t("disable")}</span>}
        <button className="btn ghost" aria-label="email" onClick={() => saveEmail(u)}>@</button>
        <button className="btn ghost" aria-label={t("resetPassword")} onClick={() => reset(u.id, u.display_name)}><KeyRound aria-hidden /></button>
        {u.id !== me.user.id && <button className="btn ghost" onClick={() => toggle(u)}>{u.status === "Active" ? t("disable") : t("enable")}</button>}</div>)}
    </div>
  );
}

// ---------------------------------------------------------------- business profile (address + bank for invoices)
function BusinessCard() {
  const [lang] = useLang(); const ta = lang === "ta";
  const [d, setD] = useState<any>(null); const [saved, setSaved] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.get<any>("/api/business").then(setD).catch((e) => setErr(msg(e))); }, []);
  const upd = (k: string, v: string) => { setD({ ...d, [k]: v }); setSaved(false); };
  const save = async () => { setErr(null); setSaved(false); try { await api.put("/api/business", d); setSaved(true); } catch (e) { setErr(msg(e)); } };
  if (!d) return <Loading />;
  return (
    <div className="card">
      <h2><Building2 aria-hidden size={22} /> {ta ? "வணிக விவரங்கள்" : "Business details"}</h2>
      <div className="muted" style={{ marginBottom: 8 }}>{ta ? "இது உங்கள் பில்லில் அச்சாகும்" : "This appears on your printed invoices"}</div>
      <Err msg={err} />
      <label className="f">{ta ? "சட்டப்பூர்வ பெயர்" : "Legal name"}<input value={d.legal_name ?? ""} onChange={(e) => upd("legal_name", e.target.value)} /></label>
      <label className="f">{ta ? "GSTIN" : "GSTIN"}<input value={d.gstin ?? ""} maxLength={15} onChange={(e) => upd("gstin", e.target.value.toUpperCase())} /></label>
      <label className="f">{ta ? "முகவரி" : "Address"}<input value={d.address ?? ""} onChange={(e) => upd("address", e.target.value)} /></label>
      <label className="f">{ta ? "மாவட்டம்" : "District"}<input value={d.district ?? ""} onChange={(e) => upd("district", e.target.value)} /></label>
      <label className="f">{ta ? "மாநில குறியீடு" : "State code"}<input value={d.state_code ?? ""} maxLength={5} onChange={(e) => upd("state_code", e.target.value)} /></label>
      <label className="f">{ta ? "வங்கி பெயர்" : "Bank name"}<input value={d.bank_name ?? ""} onChange={(e) => upd("bank_name", e.target.value)} /></label>
      <label className="f">{ta ? "கணக்கு எண்" : "Account number"}<input value={d.bank_account ?? ""} onChange={(e) => upd("bank_account", e.target.value)} /></label>
      <label className="f">{ta ? "IFSC குறியீடு" : "IFSC code"}<input value={d.ifsc ?? ""} maxLength={11} onChange={(e) => upd("ifsc", e.target.value.toUpperCase())} /></label>
      <button className="btn go block" style={{ marginTop: 10 }} onClick={save}>{saved ? "✔ " : ""}{ta ? "சேமி" : "Save"}</button>
    </div>
  );
}

// ---------------------------------------------------------------- the trader's UPI ID
function UpiCard() {
  const t = useT(); const [v, setV] = useState(""); const [saved, setSaved] = useState(false); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.get<{ upi_id: string | null }>("/api/upi/account").then((r) => setV(r.upi_id ?? "")).catch(() => undefined); }, []);
  const save = async () => { setErr(null); setSaved(false); try { await api.put("/api/upi/account", { upi_id: v.trim() }); setSaved(true); } catch (e) { setErr(msg(e)); } };
  return (
    <div className="card"><h2><Smartphone aria-hidden size={22} /> {t("upiId")}</h2><div className="muted">{t("upiIdHelp")}</div><Err msg={err} />
      <input value={v} placeholder="name@bank" autoCapitalize="none" onChange={(e) => { setV(e.target.value); setSaved(false); }} aria-label={t("upiId")} />
      <button className="btn go block" style={{ marginTop: 10 }} disabled={v.trim().length < 5} onClick={save}>{saved ? "✔ " : ""}{t("saveUpi")}</button></div>
  );
}

// ---------------------------------------------------------------- day one: shops and what each already owes
function ImportCard() {
  const t = useT(); const [text, setText] = useState(""); const [res, setRes] = useState<any>(null); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const run = async (dry: boolean) => { setBusy(true); setErr(null); try { setRes(await api.post("/api/import/retailers", { csv: text, dry_run: dry })); } catch (e) { setErr(msg(e)); } finally { setBusy(false); } };
  return (
    <details className="card"><summary><b><Upload aria-hidden size={20} /> {t("importShops")}</b></summary><Err msg={err} />
      <div className="muted" style={{ margin: "8px 0", overflowWrap: "anywhere" }}>{t("importHelp")}</div>
      <textarea rows={6} style={{ width: "100%" }} value={text} onChange={(e) => { setText(e.target.value); setRes(null); }} aria-label={t("importShops")} />
      <div className="grid2" style={{ marginTop: 8 }}><button className="btn orders" disabled={busy || text.length < 5} onClick={() => run(true)}>{t("preview")}</button>
        <button className="btn go" disabled={busy || !res || !res.dry_run || res.errors > 0 || res.to_add === 0} onClick={() => run(false)}>{t("importSave")}</button></div>
      {res && <div className={res.saved ? "okbox" : "card"} style={{ marginTop: 8 }}>
        <div className="row"><span className="grow">{t("willAdd")}</span><b>{res.to_add}</b></div><div className="row"><span className="grow">{t("skipped")}</span><b>{res.skipped}</b></div>
        <div className="row"><span className="grow">{t("errorsFound")}</span><b>{res.errors}</b></div><div className="row"><span className="grow">{t("openingTotal")}</span><b className="num">{rupees(res.opening_total_paise)}</b></div>
        {res.results.filter((r: any) => r.status === "error").map((r: any) => <div key={r.line} className="err" style={{ marginTop: 6 }}>{r.line}: {r.name} — {r.message}</div>)}</div>}
    </details>
  );
}

/** The owner's copy of all records. The server also keeps the newest seven on its own storage. */
function BackupCard() {
  const [lang] = useLang(); const ta = lang === "ta"; const [d, setD] = useState<{ enabled: boolean; files: { name: string; at: string }[] } | null>(null);
  useEffect(() => { api.get<any>("/api/backup").then(setD).catch(() => undefined); }, []);
  if (!d?.enabled) return null;
  return (<div className="card"><h2>{ta ? "பாதுகாப்பு நகல் (Backup)" : "Backup"}</h2>
    <div className="muted">{d.files[0] ? `${ta ? "கடைசி நகல்" : "Last copy"}: ${new Date(d.files[0].at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}` : (ta ? "இன்னும் நகல் இல்லை" : "No copy yet")} · {ta ? "ஒவ்வொரு நாளும் தானாக" : "automatic every day, newest 7 kept"}</div>
    <a className="btn block" style={{ marginTop: 8 }} href="/api/backup/download">{ta ? "இப்போது நகல் எடுத்து பதிவிறக்கு" : "Take a copy now and download"}</a></div>);
}
