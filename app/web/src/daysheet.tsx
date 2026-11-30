import { useEffect, useRef, useState } from "react";
import { Camera, FileUp, CheckCircle2 } from "lucide-react";
import { api, ApiErr, rupees, todayISO } from "./api";
import { useLang } from "./i18n";
import { Err } from "./ui";

const W = {
  title: { ta: "நாளின் வசூல் ஷீட்டை பதிவேற்று", en: "Upload the day's collection sheet" },
  hint: { ta: "கையெழுத்து ஷீட்டை படம் எடுங்கள். படித்து வரிகளை காட்டும் — நீங்கள் சரிபார்த்த பிறகே பதிவாகும்.", en: "Photograph the handwritten sheet. It is read for you, and nothing is recorded until you have checked each row." },
  photo: { ta: "ஷீட்டை படம் எடு", en: "Take a photo of the sheet" }, file: { ta: "கோப்பு தேர்ந்தெடு", en: "Choose a file" },
  reading: { ta: "படிக்கிறது…", en: "Reading…" }, readOff: { ta: "தானியங்கி வாசிப்பு இயங்கவில்லை", en: "Automatic reading is not switched on" },
  rows: { ta: "படித்த வரிகள் — சரிபார்க்கவும்", en: "What was read — please check" }, none: { ta: "வரி எதுவும் படிக்க முடியவில்லை", en: "No rows could be read" },
  who: { ta: "யார் வசூலித்தது", en: "Who collected" }, date: { ta: "தேதி", en: "Date" }, mode: { ta: "எப்படி", en: "How" },
  shop: { ta: "கடை", en: "Shop" }, choose: { ta: "கடையை தேர்ந்தெடுங்கள்…", en: "Choose the shop…" }, amount: { ta: "தொகை ₹", en: "Amount ₹" }, bill: { ta: "பில் எண்", en: "Bill no" },
  save: { ta: "இந்த வசூலை பதிவு செய்", en: "Record these collections" }, saved: { ta: "பதிவானது", en: "Recorded" },
  skip: { ta: "விடு", en: "Skip" }, total: { ta: "மொத்தம்", en: "Total" },
  twice: { ta: "ஒரே நாளில் இரண்டு ஷீட் இருந்தால் இரண்டையும் பதிவேற்றுங்கள் — இரண்டும் கூட்டப்படும்.", en: "If there are two sheets for one day, upload both. They add up, nothing is replaced." },
};
type Row = { text: string; retailer_id?: string; retailer_name?: string; amount_paise?: number; bill_no?: string; use: boolean };

/** The paper day sheet, photographed and turned into collections after a person has checked every row. */
export function DaySheet({ mine, meId }: { mine: boolean; meId: string }) {
  const [lang] = useLang(); const ta = lang === "ta"; const L = (x: { ta: string; en: string }) => (ta ? x.ta : x.en);
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [ok, setOk] = useState<string | null>(null);
  const [doc, setDoc] = useState<string | null>(null); const [rows, setRows] = useState<Row[] | null>(null);
  const [shops, setShops] = useState<any[]>([]); const [staff, setStaff] = useState<any[]>([]);
  const [whoId, setWhoId] = useState(meId); const [date, setDate] = useState(todayISO()); const [mode, setMode] = useState("Cash");
  const cam = useRef<HTMLInputElement>(null); const pick = useRef<HTMLInputElement>(null);
  const msg = (e: unknown) => (e instanceof ApiErr ? e.message : ta ? "முடியவில்லை" : "Could not do that");
  useEffect(() => {
    api.get<any[]>("/api/retailers").then(setShops).catch(() => undefined);
    if (!mine) api.get<any[]>("/api/field-staff").then(setStaff).catch(() => undefined);
  }, [mine]);
  const upload = async (f: File) => {
    setErr(null); setOk(null); setBusy(true);
    try {
      const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] ?? ""); r.onerror = () => rej(new Error("read")); r.readAsDataURL(f); });
      const up = await api.post<{ id: string; read: string; error?: string }>("/api/documents", { kind: "CollectionSheet", filename: f.name, mime: f.type, data });
      setDoc(up.id);
      const d = await api.get<any>(`/api/documents/${up.id}`);
      const got: Row[] = (d.draft?.rows ?? []).map((r: any) => ({ text: r.text, retailer_id: r.retailer_id, retailer_name: r.retailer_name, amount_paise: r.amount_paise, bill_no: r.bill_no, use: !!(r.retailer_id && r.amount_paise) }));
      setRows(got);
      if (up.read === "off") setErr(L(W.readOff)); else if (up.read === "failed") setErr(up.error ?? L(W.readOff));
    } catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  const save = async () => {
    if (!doc || !rows) return; setBusy(true); setErr(null);
    try {
      const use = rows.filter((r) => r.use && r.retailer_id && (r.amount_paise ?? 0) > 0);
      const r = await api.post<{ collections: number; total_paise: number }>("/api/day-sheets/apply", { document_id: doc, salesman_id: whoId, business_date: date, mode,
        rows: use.map((x, i) => ({ retailer_id: x.retailer_id!, amount_paise: x.amount_paise!, bill_no: x.bill_no, row: i })) });
      setOk(`${L(W.saved)}: ${r.collections} · ${rupees(r.total_paise)}`); setRows(null); setDoc(null);
    } catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  const total = (rows ?? []).filter((r) => r.use).reduce((s, r) => s + (r.amount_paise ?? 0), 0);
  const set = (i: number, x: Partial<Row>) => setRows((rows ?? []).map((r, k) => (k === i ? { ...r, ...x } : r)));
  return (
    <div className="card">
      <h2><Camera size={22} aria-hidden /> {L(W.title)}</h2>
      <Err msg={err} />{ok && <div className="okbox" role="status">✔ {ok}</div>}
      {!rows && <>
        <div className="muted" style={{ marginBottom: 8 }}>{L(W.hint)}</div>
        <input ref={cam} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        <input ref={pick} type="file" accept="application/pdf,image/jpeg,image/png" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
        <button className="btn go big block" disabled={busy} onClick={() => cam.current?.click()}><Camera size={26} aria-hidden /> {busy ? L(W.reading) : L(W.photo)}</button>
        <button className="btn ghost block" style={{ marginTop: 8 }} disabled={busy} onClick={() => pick.current?.click()}><FileUp size={20} aria-hidden /> {L(W.file)}</button>
        <div className="muted" style={{ marginTop: 8 }}>{L(W.twice)}</div></>}
      {rows && <>
        <div className="grid2">
          {!mine && <label className="f">{L(W.who)}<select value={whoId} onChange={(e) => setWhoId(e.target.value)}><option value="">—</option>{staff.map((s) => <option key={s.id} value={s.id}>{ta && s.display_name_ta ? s.display_name_ta : s.display_name}</option>)}</select></label>}
          <label className="f">{L(W.date)}<input type="date" max={todayISO()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
        </div>
        <div className="seg" style={{ margin: "8px 0" }}>{["Cash", "Upi", "Cheque"].map((m) => <button key={m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>{m}</button>)}</div>
        <b>{L(W.rows)}</b>
        {!rows.length && <div className="muted">{L(W.none)}</div>}
        {rows.map((r, i) => <div key={i} className="drow">
          <div className="row"><label className="row grow" style={{ gap: 8 }}><input type="checkbox" checked={r.use} onChange={(e) => set(i, { use: e.target.checked })} /><span className="muted">{r.text.slice(0, 48)}</span></label></div>
          <div className="grid2">
            <label className="f">{L(W.shop)}<select value={r.retailer_id ?? ""} onChange={(e) => set(i, { retailer_id: e.target.value || undefined, use: !!e.target.value })}>
              <option value="">{L(W.choose)}</option>{shops.map((s) => <option key={s.id} value={s.id}>{ta && s.name_ta ? s.name_ta : s.name}</option>)}</select></label>
            <label className="f">{L(W.amount)}<input inputMode="decimal" value={r.amount_paise != null ? String(r.amount_paise / 100) : ""} onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ""); set(i, { amount_paise: v ? Math.round(Number(v) * 100) : undefined }); }} /></label>
          </div>
          <label className="f">{L(W.bill)}<input value={r.bill_no ?? ""} onChange={(e) => set(i, { bill_no: e.target.value })} /></label>
        </div>)}
        <div className="row" style={{ marginTop: 10 }}><b className="grow">{L(W.total)}</b><b className="num">{rupees(total)}</b></div>
        <button className="btn go big block" style={{ marginTop: 8 }} disabled={busy || !total || !whoId} onClick={save}><CheckCircle2 size={24} aria-hidden /> {L(W.save)}</button>
        <button className="linkbtn" style={{ marginTop: 8 }} onClick={() => { setRows(null); setDoc(null); }}>{L(W.skip)}</button></>}
    </div>
  );
}
