import { useCallback, useEffect, useState } from "react";
import { Building2, Lock, Phone, UserRound, CheckCircle2, LogIn, LogOut, PackagePlus, QrCode, ReceiptIndianRupee, Store, ThumbsDown, ThumbsUp } from "lucide-react";
import "./style.css";
import { api, ApiErr, fmtDate, rupees, toPaise } from "./api";
import { useLang, setLang } from "./i18n";
import { Err, Loading, Stepper, Top } from "./ui";
import { Bell } from "./bell";
import { brand } from "./brand";
import { AuthFrame } from "./authframe";

// The shop's own page: sign in with the mobile number and the six-digit PIN the supplier's office gave, see what you owe,
// say whether the goods reached you and whether you paid, ask for goods. Nothing here changes the books by itself.
type L = { ta: string; en: string };
const W = {
  sameAgain: { ta: "மீண்டும் இதே ஆர்டர்", en: "Order the same again" },
  print: { ta: "பில் அச்சிடு / PDF", en: "Print bill / PDF" },
  title: { ta: "என் கடை கணக்கு", en: "My shop account" } as L,
  company: { ta: "வியாபாரி பெயர்", en: "Supplier name" } as L, phone: { ta: "கடை மொபைல் எண்", en: "Shop mobile number" } as L, pin: { ta: "ஆறு இலக்க PIN", en: "Six-digit PIN" } as L,
  enter: { ta: "உள்ளே", en: "Sign in" } as L, out: { ta: "வெளியே", en: "Sign out" } as L, bad: { ta: "பெயர், எண் அல்லது PIN தவறு", en: "Name, number or PIN is wrong" } as L,
  locked: { ta: "பல தவறான முயற்சிகள். 15 நிமிடம் கழித்து முயலவும்", en: "Too many wrong tries. Try again in 15 minutes" } as L,
  owe: { ta: "நீங்கள் தர வேண்டியது", en: "You owe" } as L, pay: { ta: "UPI மூலம் செலுத்து", en: "Pay by UPI" } as L,
  home: { ta: "கணக்கு", en: "Account" } as L, bills: { ta: "பில்கள்", en: "Bills" } as L, paid: { ta: "செலுத்தியவை", en: "Payments" } as L, order: { ta: "ஆர்டர்", en: "Order" } as L,
  open: { ta: "பாக்கி பில்கள்", en: "Bills not yet paid" } as L, due: { ta: "கெடு", en: "due" } as L, late: { ta: "நாள் தாமதம்", en: "days late" } as L, none: { ta: "எதுவும் இல்லை", en: "Nothing here" } as L,
  got: { ta: "சரக்கு கிடைத்ததா?", en: "Did the goods reach you?" } as L, yes: { ta: "ஆம்", en: "Yes" } as L, no: { ta: "இல்லை", en: "No" } as L,
  gave: { ta: "இந்தத் தொகை கொடுத்தீர்களா?", en: "Did you pay this?" } as L, why: { ta: "என்ன பிரச்சினை? எழுதவும்", en: "What went wrong? Please write" } as L, send: { ta: "அனுப்பு", en: "Send" } as L,
  thanks: { ta: "நன்றி. பதிவு செய்யப்பட்டது", en: "Thank you. Noted" } as L, said: { ta: "நீங்கள் சொன்னது", en: "You said" } as L,
  search: { ta: "பொருளைத் தேடு", en: "Search an item" } as L, ask: { ta: "ஆர்டர் அனுப்பு", en: "Send order" } as L, sent: { ta: "ஆர்டர் அனுப்பப்பட்டது. வியாபாரி உறுதி செய்வார்", en: "Order sent. The supplier will confirm it" } as L,
  note: { ta: "குறிப்பு", en: "Note" } as L, myOrders: { ta: "என் ஆர்டர்கள்", en: "My orders" } as L, credit: { ta: "கிரெடிட் நோட்", en: "Credit notes" } as L,
  payAmt: { ta: "செலுத்தும் தொகை (₹)", en: "Amount to pay (₹)" } as L, payGo: { ta: "செலுத்தப் போ", en: "Go to pay" } as L,
};
const msg = (e: unknown, ta: boolean) => (e instanceof ApiErr ? (e.code === "locked" ? W.locked[ta ? "ta" : "en"] : e.code === "bad_login" ? W.bad[ta ? "ta" : "en"] : e.message) : "Error");

export function ShopPortal() {
  const [lang] = useLang(); const ta = lang === "ta"; const L = (x: L) => x[ta ? "ta" : "en"];
  const [me, setMe] = useState<any | null | undefined>(undefined);
  useEffect(() => { api.get<any>("/api/public/shop/me").then(setMe).catch(() => setMe(null)); }, []);
  if (me === undefined) return null;
  return me ? <Home me={me} onOut={() => setMe(null)} /> : <SignIn onDone={setMe} />;
  function SignIn({ onDone }: { onDone: (m: any) => void }) {
    const [company, setCompany] = useState(localStorage.getItem("shopCompany") ?? ""); const [phone, setPhone] = useState(""); const [pin, setPin] = useState(""); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
    const go = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(null); try { const r = await api.post<any>("/api/public/shop/login", { company: company.trim(), phone, pin }); localStorage.setItem("shopCompany", company.trim()); onDone(r); } catch (x) { setErr(msg(x, ta)); setPin(""); } finally { setBusy(false); } };
    return (
      <AuthFrame label={L(W.title)} onSubmit={go}><Err msg={err} /><h2 className="formtitle"><Store aria-hidden size={24} /> {L(W.title)}</h2>
        <div className="muted formsub">{ta ? "உங்கள் மொபைல் எண்ணும், வியாபாரி கொடுத்த PIN-உம் போதும்." : "Your mobile number and the PIN your supplier gave you."}</div>
        <label className="f withicon"><span>{L(W.company)}</span><span className="inwrap"><Building2 aria-hidden size={20} /><input autoCapitalize="words" value={company} onChange={(e) => setCompany(e.target.value)} /></span></label>
        <label className="f withicon"><span>{L(W.phone)}</span><span className="inwrap"><Phone aria-hidden size={20} /><input inputMode="numeric" maxLength={10} autoComplete="username" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} /></span></label>
        <label className="f withicon"><span>{L(W.pin)}</span><span className="inwrap"><Lock aria-hidden size={20} /><input inputMode="numeric" type="password" autoComplete="current-password" maxLength={12} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} /></span></label>
        <button className="btn block big mt-1" type="submit" disabled={!company.trim() || phone.length !== 10 || pin.length < 4 || busy}><LogIn aria-hidden /> {L(W.enter)}</button>
        <div className="altlinks"><a href="/portal"><UserRound size={16} aria-hidden /> {ta ? "பணியாளர் நுழைவு" : "Staff sign-in"}</a><a href="/">← {brand.name}</a></div></AuthFrame>
    );
  }
  function Home({ me, onOut }: { me: any; onOut: () => void }) {
    const [tab, setTab] = useState<"home" | "bills" | "paid" | "order">("home");
    const [st, setSt] = useState<any | null>(null); const [err, setErr] = useState<string | null>(null);
    const load = useCallback(() => { api.get<any>("/api/public/shop/statement").then(setSt).catch((e) => setErr(msg(e, ta))); }, []);
    useEffect(load, [load]);
    return (
      <div className="app portal retailer-workspace"><Top title={ta && me.shop_ta ? me.shop_ta : me.shop} sub={me.business}
        right={<><Bell base="/api/public/shop/inbox" /><button aria-label={L(W.out)} onClick={async () => { try { await api.post("/api/public/shop/logout"); } catch { /* ignore */ } onOut(); }}><LogOut size={20} aria-hidden /></button></>} />
        <div className="workspace-tools"><div className="workspace-location"><span>{L(W.title)}</span><strong>{L(tab==="home"?W.home:tab==="bills"?W.bills:tab==="paid"?W.paid:W.order)}</strong></div><button className="workspace-find" onClick={()=>setTab("home")}>{L(W.home)}</button></div><Err msg={err} />{!st ? <Loading /> : tab === "home" ? <Account st={st} /> : tab === "bills" ? <Bills st={st} reload={load} /> : tab === "paid" ? <Paid st={st} reload={load} /> : <Order st={st} reload={load} done={() => setTab("home")} />}
        <nav className="bar" aria-label="menu"><div>
          {([["home", ReceiptIndianRupee, W.home], ["bills", CheckCircle2, W.bills], ["paid", ThumbsUp, W.paid], ["order", PackagePlus, W.order]] as const).map(([k, I, lbl]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}><span className="ico"><I aria-hidden /></span><span className="t">{L(lbl)}</span></button>)}</div></nav></div>
    );
  }
  function Account({ st }: { st: any }) {
    const [amt, setAmt] = useState(""); const [err, setErr] = useState<string | null>(null);
    const payNow = async () => { setErr(null); try { const paise = toPaise(amt); const r = await api.post<{ url: string }>("/api/public/shop/pay", { amount_paise: paise }); location.href = r.url; } catch (e) { setErr(msg(e, ta)); } };
    return (
      <div className="page"><Err msg={err} /><div className="card"><div className="muted">{L(W.owe)}</div><div className="num display-xl">{rupees(st.balance_paise)}</div></div>
        {st.balance_paise > 0 && <div className="card"><h2><QrCode aria-hidden size={22} /> {L(W.pay)}</h2><label className="f">{L(W.payAmt)}<input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, ""))} placeholder={String(st.balance_paise / 100)} /></label>
          <button className="btn go block" disabled={toPaise(amt) < 100} onClick={payNow}>{L(W.payGo)}</button></div>}
        <div className="card"><h2>{L(W.open)}</h2>{st.open.length === 0 && <div className="muted">{L(W.none)}</div>}
          {st.open.map((b: any) => <div className="row" key={b.invoice_id}><div className="grow"><b>{b.bill_no.split("/").pop()}</b> · {fmtDate(b.bill_date)}<div className="muted">{L(W.due)} {fmtDate(b.due_date)}{b.days_overdue > 0 ? ` · ${b.days_overdue} ${L(W.late)}` : ""}</div></div><b className="num">{rupees(b.balance_paise)}</b></div>)}</div>
        {st.credits.length > 0 && <div className="card"><h2>{L(W.credit)}</h2>{st.credits.map((c: any) => <div className="row" key={c.credit_note_no}><div className="grow">{c.credit_note_no} · {c.reason}</div><b className="num">-{rupees(c.amount_paise)}</b></div>)}</div>}
        {st.orders.length > 0 && <div className="card"><h2>{L(W.myOrders)}</h2>{st.orders.map((o: any) => <div className="row" key={o.order_no}><div className="grow">{o.order_no} · {fmtDate(o.order_date)}</div><span className="muted">{o.status}</span></div>)}</div>}</div>
    );
  }
  function Say({ path, then }: { path: string; then: () => void }) {
    const [no, setNo] = useState(false); const [note, setNote] = useState(""); const [err, setErr] = useState<string | null>(null);
    const go = async (agreed: boolean) => { setErr(null); try { await api.post(path, { agreed, note: agreed ? undefined : note }); then(); } catch (e) { setErr(msg(e, ta)); } };
    return (<div><Err msg={err} />{!no ? <div className="row gap-2"><button className="btn go grow" onClick={() => go(true)}><ThumbsUp aria-hidden /> {L(W.yes)}</button><button className="btn ghost grow" onClick={() => setNo(true)}><ThumbsDown aria-hidden /> {L(W.no)}</button></div>
      : <div><label className="f">{L(W.why)}<input value={note} onChange={(e) => setNote(e.target.value)} /></label><button className="btn block" disabled={!note.trim()} onClick={() => go(false)}>{L(W.send)}</button></div>}</div>);
  }
  function Bills({ st, reload }: { st: any; reload: () => void }) {
    return (<div className="page">{st.bills.length === 0 && <div className="card muted">{L(W.none)}</div>}
      {st.bills.map((b: any) => <div className="card" key={b.id}><div className="row"><div className="grow"><b>{b.bill_no.split("/").pop()}</b> · {fmtDate(b.bill_date)}<div className="muted">{b.status}</div></div><b className="num">{rupees(b.total_paise)}</b></div>
        <a className="linkbtn mt-1" style={{ display: "inline-block" }} href={`/api/public/shop/bills/${b.id}/print`} target="_blank" rel="noreferrer">🖨 {L(W.print)}</a>
        {["Delivered", "PartDelivered"].includes(b.status) && (b.confirmed == null ? <div className="mt-2"><div>{L(W.got)}</div><Say path={`/api/public/shop/bills/${b.id}/confirm`} then={reload} /></div> : <div className="muted mt-1">{L(W.said)}: {b.confirmed ? L(W.yes) : L(W.no)}</div>)}</div>)}</div>);
  }
  function Paid({ st, reload }: { st: any; reload: () => void }) {
    return (<div className="page">{st.receipts.length === 0 && <div className="card muted">{L(W.none)}</div>}
      {st.receipts.map((r: any) => <div className="card" key={r.id}><div className="row"><div className="grow"><b>{r.receipt_no ?? ""}</b> · {fmtDate(r.business_date)}<div className="muted">{r.mode}</div></div><b className="num">{rupees(r.amount_paise)}</b></div>
        {r.confirmed == null ? <div className="mt-2"><div>{L(W.gave)}</div><Say path={`/api/public/shop/receipts/${r.id}/confirm`} then={reload} /></div> : <div className="muted mt-1">{L(W.said)}: {r.confirmed ? L(W.yes) : L(W.no)}</div>}</div>)}</div>);
  }
  function Order({ reload, done }: { st: any; reload: () => void; done: () => void }) {
    const [prods, setProds] = useState<any[] | null>(null); const [q, setQ] = useState(""); const [qty, setQty] = useState<Record<string, number>>({}); const [note, setNote] = useState(""); const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState(false);
    const [mine, setMine] = useState<any[]>([]);
    useEffect(() => { api.get<any[]>("/api/public/shop/products").then(setProds).catch((e) => setErr(msg(e, ta))); api.get<any[]>("/api/public/shop/orders").then(setMine).catch(() => undefined); }, []);
    const STAT: Record<string, [string, string]> = { New: ["காத்திருக்கிறது", "Waiting for us to confirm"], Confirmed: ["உறுதியானது", "Confirmed"], Picking: ["தயாராகிறது", "Being packed"], Invoiced: ["பில் போடப்பட்டது", "Billed, on the way"], PartDelivered: ["பகுதி டெலிவரி", "Part delivered"], Delivered: ["டெலிவரி ஆனது", "Delivered"] };
    const repeat = (o: any) => { const m: Record<string, number> = {}; for (const l of o.lines) if (prods?.some((p) => p.id === l.product_id)) m[l.product_id] = l.qty_pcs; setQty(m); window.scrollTo({ top: 0, behavior: "smooth" }); };
    const lines = Object.entries(qty).filter(([, n]) => n > 0).map(([product_id, qty_pcs]) => ({ product_id, qty_pcs }));
    const send = async () => { setErr(null); try { await api.post("/api/public/shop/orders", { lines, note: note || undefined }); setOk(true); setQty({}); reload(); setTimeout(done, 1800); } catch (e) { setErr(msg(e, ta)); } };
    if (!prods) return <Loading />;
    const list = prods.filter((p) => !q.trim() || `${p.name} ${p.name_ta ?? ""} ${p.brand ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()));
    return (<div className="page"><Err msg={err} />{ok && <div className="okbox" role="status">{L(W.sent)}</div>}
      {mine.length > 0 && <details className="card"><summary><b>{L(W.myOrders)}</b></summary>{mine.map((o) => <div key={o.id} className="mt-3"><div className="row"><b className="grow">{o.order_no.split("/").pop()} · {fmtDate(o.order_date)}</b><span className="pill">{(STAT[o.status] ?? [o.status, o.status])[ta ? 0 : 1]}</span></div>
        <div className="muted">{o.lines.map((l: any) => `${ta && l.name_ta ? l.name_ta : l.name} × ${l.qty_pcs}`).join(", ")}</div><button className="btn ghost mt-1" onClick={() => repeat(o)}>{L(W.sameAgain)}</button></div>)}</details>}
      <input placeholder={L(W.search)} value={q} onChange={(e) => setQ(e.target.value)} style={{ width: "100%", marginBottom: 8 }} />
      {list.map((p) => <div className="card row" key={p.id}><div className="grow"><b>{ta && p.name_ta ? p.name_ta : p.name}</b><div className="muted">{p.brand ?? ""} · MRP {rupees(p.mrp_paise)}</div></div><Stepper value={qty[p.id] ?? 0} onChange={(n) => setQty({ ...qty, [p.id]: n })} /></div>)}
      <label className="f">{L(W.note)}<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <button className="btn go block big" disabled={!lines.length} onClick={send}>{L(W.ask)} ({lines.length})</button></div>);
  }
}
