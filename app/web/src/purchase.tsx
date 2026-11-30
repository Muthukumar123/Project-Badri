import { useEffect, useRef, useState } from "react";
import { FileUp, FileText, PackagePlus, Plus, Send, CheckCircle2, IndianRupee } from "lucide-react";
import { api, ApiErr, fmtDate, rupees, toPaise, typed } from "./api";
import { useLang } from "./i18n";
import { Err, Loading, Stepper } from "./ui";

const W = {
  title: { ta: "கொள்முதல்", en: "Buying" },
  upload: { ta: "பில் / ஆர்டர் பதிவேற்று", en: "Upload a bill or an order" },
  chooseFile: { ta: "கோப்பு தேர்ந்தெடு", en: "Choose a file" }, takePhoto: { ta: "பில்லை படம் எடு", en: "Take a photo of the bill" },
  hint: { ta: "PDF, JPG அல்லது PNG · 4 MB வரை", en: "PDF, JPG or PNG, up to 4 MB" },
  noPos: { ta: "இன்னும் சப்ளையர் ஆர்டர் இல்லை. \"புதிய ஆர்டர்\" தொட்டு தொடங்குங்கள்.", en: "No supplier orders yet. Tap \"New order\" to start one." },
  reading: { ta: "படிக்கிறது…", en: "Reading the file…" },
  readOff: { ta: "தானியங்கி வாசிப்பு இன்னும் இயங்கவில்லை. கைமுறையாக பதிவு செய்யுங்கள்", en: "Automatic reading is not switched on yet. Enter it by hand" },
  readFail: { ta: "படிக்க முடியவில்லை. கைமுறையாக பதிவு செய்யுங்கள்", en: "Could not read the file. Enter it by hand" },
  files: { ta: "பதிவேற்றிய கோப்புகள்", en: "Uploaded files" }, view: { ta: "பார்", en: "Open" },
  draft: { ta: "படித்தது (சரிபார்க்கவும்)", en: "What was read (please check)" },
  useIt: { ta: "இதை வைத்து வரவு பதிவு செய்", en: "Use this to receive goods" },
  pos: { ta: "சப்ளையர் ஆர்டர்கள்", en: "Orders to suppliers" }, newPo: { ta: "புதிய ஆர்டர்", en: "New order" },
  addItems: { ta: "இன்னும் பொருள் சேர்", en: "Add more items" }, approve: { ta: "ஒப்புதல்", en: "Approve" }, sent: { ta: "அனுப்பிவிட்டேன்", en: "Mark as sent" }, close: { ta: "முடி", en: "Close" },
  bills: { ta: "சப்ளையர் பில்கள்", en: "Supplier bills" }, owed: { ta: "பாக்கி", en: "Still to pay" }, pay: { ta: "பணம் கொடுத்தேன்", en: "Record a payment" },
  supplier: { ta: "சப்ளையர்", en: "Supplier" }, item: { ta: "பொருள்", en: "Item" }, qty: { ta: "எண்ணிக்கை", en: "Quantity" }, save: { ta: "சேமி", en: "Save" }, none: { ta: "—", en: "—" },
  matched: { ta: "நம் பொருளுடன் பொருந்தியது", en: "matched to our product" }, chooseProduct: { ta: "எந்த பொருள் என்று தேர்ந்தெடுங்கள்…", en: "Choose which product this is…" }, unmatched: { ta: "பொருந்தவில்லை", en: "not matched" },
  search: { ta: "தேடு", en: "Search" }, amount: { ta: "தொகை", en: "Amount" }, mode: { ta: "எப்படி", en: "How" },
};
type L = { ta: string; en: string };

/** Buying: the supplier's bill or our order as a file, what was read from it, our orders to suppliers, their bills and what we still owe. */
export function Purchase() {
  const [lang] = useLang(); const ta = lang === "ta"; const L = (x: L) => (ta ? x.ta : x.en);
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ storage: boolean; ocr: boolean } | null>(null);
  const [files, setFiles] = useState<any[]>([]); const [open, setOpen] = useState<any>(null);
  const [pos, setPos] = useState<any[]>([]); const [bills, setBills] = useState<any[]>([]);
  const [prods, setProds] = useState<any[]>([]); const [sups, setSups] = useState<any[]>([]);
  const [draftPo, setDraftPo] = useState<{ supplier_id: string; q: string; qty: Record<string, number> } | null>(null);
  const [addTo, setAddTo] = useState<{ id: string; q: string; qty: Record<string, number> } | null>(null);
  const [payFor, setPayFor] = useState<{ id: string; amount: string; mode: string } | null>(null);
  const pick = useRef<HTMLInputElement>(null); const cam = useRef<HTMLInputElement>(null);
  const msg = (e: unknown) => (e instanceof ApiErr ? e.message : ta ? "முடியவில்லை" : "Could not do that");
  const load = () => {
    api.get<any>("/api/documents/status").then(setStatus).catch(() => undefined);
    api.get<any[]>("/api/documents").then(setFiles).catch(() => undefined);
    api.get<any[]>("/api/purchase-orders").then(setPos).catch(() => undefined);
    api.get<any[]>("/api/purchase-invoices").then(setBills).catch(() => undefined);
    api.get<any[]>("/api/products?limit=300").then(setProds).catch(() => undefined);
    api.get<any[]>("/api/suppliers").then(setSups).catch(() => undefined);
  };
  useEffect(load, []);
  const upload = async (f: File, kind: "SupplierInvoice" | "PurchaseOrder") => {
    setErr(null); setBusy(true);
    try {
      const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] ?? ""); r.onerror = () => rej(new Error("read")); r.readAsDataURL(f); });
      const r = await api.post<{ id: string; read: string; error?: string }>("/api/documents", { kind, filename: f.name, mime: f.type, data });
      if (r.read === "off") setErr(L(W.readOff)); else if (r.read === "failed") setErr(`${L(W.readFail)}${r.error ? ` (${r.error})` : ""}`);
      load(); setOpen(await api.get<any>(`/api/documents/${r.id}`));
    } catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  const list = (q: string) => prods.filter((p) => !q.trim() || `${p.name} ${p.name_ta ?? ""} ${p.sku_code}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 40);
  const makePo = async () => {
    if (!draftPo) return; setBusy(true); setErr(null);
    try { await api.post("/api/purchase-orders", { supplier_id: draftPo.supplier_id, lines: Object.entries(draftPo.qty).filter(([, n]) => n > 0).map(([product_id, qty_pcs]) => ({ product_id, qty_pcs })) }); setDraftPo(null); load(); }
    catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  const addLines = async () => {
    if (!addTo) return; setBusy(true); setErr(null);
    try { await api.post(`/api/purchase-orders/${addTo.id}/lines`, { lines: Object.entries(addTo.qty).filter(([, n]) => n > 0).map(([product_id, qty_pcs]) => ({ product_id, qty_pcs })) }); setAddTo(null); load(); }
    catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  const step = async (id: string, s: string) => { setErr(null); try { await api.post(`/api/purchase-orders/${id}/status`, { status: s }); load(); } catch (e) { setErr(msg(e)); } };
  const pay = async () => {
    if (!payFor) return; setBusy(true); setErr(null);
    try { await api.post("/api/supplier-payments", { invoice_id: payFor.id, amount_paise: toPaise(payFor.amount), mode: payFor.mode }); setPayFor(null); load(); }
    catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  return (
    <div className="page"><Err msg={err} />
      <div className="card">
        <h2><FileUp size={22} aria-hidden /> {L(W.upload)}</h2>
        <input ref={pick} type="file" accept="application/pdf,image/jpeg,image/png" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f, "SupplierInvoice"); e.target.value = ""; }} />
        <input ref={cam} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f, "SupplierInvoice"); e.target.value = ""; }} />
        <button className="btn go big block" disabled={busy || status?.storage === false} onClick={() => cam.current?.click()}>{busy ? L(W.reading) : L(W.takePhoto)}</button>
        <button className="btn ghost block" style={{ marginTop: 8 }} disabled={busy || status?.storage === false} onClick={() => pick.current?.click()}>{L(W.chooseFile)}</button>
        <div className="muted" style={{ marginTop: 8 }}>{L(W.hint)}{status ? ` · ${status.ocr ? (ta ? "தானாக படிக்கும்" : "read for you automatically") : L(W.readOff)}` : ""}</div>
      </div>
      {open && <div className="card"><h2>{L(W.draft)}</h2>
        <a className="linkbtn" href={`/api/documents/${open.id}/file`} target="_blank" rel="noreferrer">{L(W.view)}: {open.filename}</a>
        {!open.draft && <div className="muted" style={{ marginTop: 6 }}>{L(W.readOff)}</div>}
        {open.draft && <div style={{ marginTop: 8 }}>
          <div className="row"><span className="grow muted">{L(W.supplier)}</span><b>{open.draft.supplier_name ?? "—"}</b></div>
          <div className="row"><span className="grow muted">Bill</span><b>{open.draft.invoice_no ?? "—"} {open.draft.date ? `· ${open.draft.date}` : ""}</b></div>
          <div className="row"><span className="grow muted">{L(W.amount)}</span><b>{open.draft.total_paise != null ? rupees(open.draft.total_paise) : "—"}</b></div>
          {open.draft.lines.map((l: any, i: number) => <div key={i} className="drow">
            <div className="row"><div className="grow"><b>{l.product_name ?? l.description}</b>
              <div className={l.product_id ? "muted" : "warnline"}>{l.product_id ? `✔ ${L(W.matched)}` : `⚠ ${L(W.unmatched)}`}{l.product_id ? "" : `: ${l.description}`}</div></div>
              <div style={{ textAlign: "right" }}><div className="num">{l.qty ?? "—"}</div><div className="muted">{l.amount_paise != null ? rupees(l.amount_paise) : ""}</div></div></div>
            {!l.product_id && <select value="" onChange={(e) => { const p = prods.find((x) => x.id === e.target.value); if (!p) return; const lines = open.draft.lines.map((x: any, k: number) => k === i ? { ...x, product_id: p.id, product_name: p.name, match: "byhand" } : x); setOpen({ ...open, draft: { ...open.draft, lines } }); }}>
              <option value="">{L(W.chooseProduct)}</option>{prods.map((p) => <option key={p.id} value={p.id}>{ta && p.name_ta ? p.name_ta : p.name}</option>)}</select>}
          </div>)}
          <button className="btn go block" style={{ marginTop: 10 }} onClick={() => { sessionStorage.setItem("ocrDraft", JSON.stringify({ ...open.draft, document_id: open.id })); location.hash = "#/receive"; }}><PackagePlus size={20} aria-hidden /> {L(W.useIt)}</button></div>}
      </div>}
      {files.length > 0 && <details className="card"><summary><b>{L(W.files)}</b></summary>
        {files.map((f) => <div key={f.id} className="row" style={{ marginTop: 6 }}><div className="grow"><b>{f.filename}</b><div className="muted">{f.status} · {fmtDate(String(f.uploaded_at).slice(0, 10))}</div></div>
          <button className="linkbtn" onClick={async () => setOpen(await api.get<any>(`/api/documents/${f.id}`))}>{L(W.view)}</button></div>)}</details>}

      <div className="card"><h2><FileText size={22} aria-hidden /> {L(W.pos)}</h2>
        {!draftPo && <button className="btn block" onClick={() => setDraftPo({ supplier_id: sups[0]?.id ?? "", q: "", qty: {} })}><Plus size={18} aria-hidden /> {L(W.newPo)}</button>}
        {!draftPo && !pos.length && <div className="muted" style={{ marginTop: 8 }}>{L(W.noPos)}</div>}
        {draftPo && <div>
          <label className="f">{L(W.supplier)}<select value={draftPo.supplier_id} onChange={(e) => setDraftPo({ ...draftPo, supplier_id: e.target.value })}>{sups.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <input placeholder={L(W.search)} value={draftPo.q} onChange={(e) => setDraftPo({ ...draftPo, q: e.target.value })} />
          {list(draftPo.q).map((p) => <div className="row" key={p.id} style={{ marginTop: 6 }}><span className="grow">{ta && p.name_ta ? p.name_ta : p.name}</span>
            <Stepper value={draftPo.qty[p.id] ?? 0} onChange={(n) => setDraftPo({ ...draftPo, qty: { ...draftPo.qty, [p.id]: n } })} /></div>)}
          <button className="btn go block" style={{ marginTop: 8 }} disabled={busy || !draftPo.supplier_id || !Object.values(draftPo.qty).some((n) => n > 0)} onClick={makePo}>{L(W.save)}</button>
        </div>}
        {pos.map((o) => <div key={o.id} style={{ marginTop: 12, borderTop: "1px solid #F1DFB5", paddingTop: 8 }}>
          <div className="row"><div className="grow"><b>{o.po_no}</b> · {o.supplier}<div className="muted">{fmtDate(o.order_date)} · {o.status}</div></div></div>
          {o.lines.map((l: any, i: number) => <div key={i} className="row muted" style={{ marginTop: 2 }}><span className="grow">{l.name}</span><b>{l.qty_pcs}</b></div>)}
          {o.status === "Draft" && <div className="row" style={{ gap: 8, marginTop: 6 }}>
            <button className="btn ghost grow" onClick={() => setAddTo(addTo?.id === o.id ? null : { id: o.id, q: "", qty: {} })}><Plus size={18} aria-hidden /> {L(W.addItems)}</button>
            <button className="btn go grow" onClick={() => step(o.id, "Approved")}><CheckCircle2 size={18} aria-hidden /> {L(W.approve)}</button></div>}
          {o.status === "Approved" && <button className="btn go block" style={{ marginTop: 6 }} onClick={() => step(o.id, "Sent")}><Send size={18} aria-hidden /> {L(W.sent)}</button>}
          {o.status === "Sent" && <button className="btn ghost block" style={{ marginTop: 6 }} onClick={() => step(o.id, "Closed")}>{L(W.close)}</button>}
          {addTo && addTo.id === o.id && <div style={{ marginTop: 8 }}>
            <input placeholder={L(W.search)} value={addTo.q} onChange={(e) => setAddTo({ ...addTo, q: e.target.value })} />
            {list(addTo.q).map((p) => <div className="row" key={p.id} style={{ marginTop: 6 }}><span className="grow">{ta && p.name_ta ? p.name_ta : p.name}</span>
              <Stepper value={addTo.qty[p.id] ?? 0} onChange={(n) => setAddTo({ ...addTo, qty: { ...addTo.qty, [p.id]: n } })} /></div>)}
            <button className="btn go block" style={{ marginTop: 8 }} disabled={busy || !Object.values(addTo.qty).some((n) => n > 0)} onClick={addLines}>{L(W.save)}</button></div>}
        </div>)}
      </div>

      <div className="card"><h2><IndianRupee size={22} aria-hidden /> {L(W.bills)}</h2>
        {!bills.length && <div className="muted">{L(W.none)}</div>}
        {bills.map((b) => <div key={b.id} style={{ marginTop: 10 }}>
          <div className="row"><div className="grow"><b>{b.supplier}</b><div className="muted">{b.invoice_no} · {fmtDate(b.invoice_date)}{b.document_id ? " · 📎" : ""}</div></div>
            <div style={{ textAlign: "right" }}><div className="num">{rupees(b.total_paise)}</div><div className="muted">{L(W.owed)} {rupees(b.owed_paise)}</div></div></div>
          {b.owed_paise > 0 && (payFor && payFor.id === b.id
            ? <PayBox p={payFor} set={setPayFor} busy={busy} onSave={pay} label={L(W.save)} />
            : <button className="btn ghost" style={{ marginTop: 6 }} onClick={() => setPayFor({ id: b.id, amount: String(Math.round(b.owed_paise / 100)), mode: "Bank" })}>{L(W.pay)}</button>)}
        </div>)}
      </div>
    </div>
  );
}

function PayBox({ p, set, busy, onSave, label }: { p: { id: string; amount: string; mode: string }; set: (v: { id: string; amount: string; mode: string }) => void; busy: boolean; onSave: () => void; label: string }) {
  return (<div style={{ marginTop: 6 }}><div className="display">{typed(p.amount)}</div>
    <input inputMode="decimal" value={p.amount} onChange={(e) => set({ ...p, amount: e.target.value.replace(/[^\d.]/g, "") })} />
    <div className="seg" style={{ margin: "8px 0" }}>{["Bank", "Upi", "Cheque", "Cash"].map((m) => <button key={m} className={p.mode === m ? "on" : ""} onClick={() => set({ ...p, mode: m })}>{m}</button>)}</div>
    <button className="btn go block" disabled={busy || toPaise(p.amount) < 1} onClick={onSave}>{label}</button></div>);
}
