import { ContactForm } from "./messages";
import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, PackageMinus, Smartphone, FileText, Landmark, Phone, Receipt, Store, ArrowLeft, Volume2, ClipboardList, CheckCircle2, XCircle, Plus, Minus, HandCoins, ChevronRight, MapPin } from "lucide-react";
import { api, ApiErr, billLabel, fmtDate, newOp, rupees, rupeesShort, todayISO, toPaise, typed, type Me, type Visit } from "./api";
import { useLang, useT } from "./i18n";
import { Blocked, Err, Loading, NumPad, Stepper, initial, speak } from "./ui";
import { DaySheet } from "./daysheet";
import { RouteMap } from "./map";

export const go = (h: string) => { location.hash = h; };
const shopName = (v: { name: string; name_ta: string | null }, ta: boolean) => (ta && v.name_ta) || v.name;
const msg = (e: unknown, t: ReturnType<typeof useT>) => (e instanceof ApiErr ? (e.code === "bad_login" ? t("wrongLogin") : e.code === "locked" ? t("locked") : e.message) : t("saveFailed"));

const avClass = (name: string) => ["", "a1", "a2", "a3", "a4"][(name.codePointAt(0) ?? 0) % 5];

/** The day at a glance for the person on the route: how many shops are done, money collected, money still owed. */
function DayBanner({ rows }: { rows: Visit[] }) {
  const t = useT();
  const done = rows.filter((v) => v.collected_paise > 0 || v.status === "Done" || v.status === "ShopClosed").length;
  const collected = rows.reduce((a, v) => a + v.collected_paise, 0);
  const owed = rows.reduce((a, v) => a + Math.max(0, v.shop_balance_paise ?? 0), 0);
  const pct = rows.length ? Math.round((done / rows.length) * 100) : 0;
  const speakSummary = () => speak(`${done} கடைகள் முடிந்தது. மொத்தம் ${rows.length}. வசூல் ${Math.floor(collected / 100)} ரூபாய்`);
  return (
    <div className="banner">
      <div className="kicker">{t("todayRoute")} · {fmtDate(todayISO())}</div>
      <div className="big3">{done}/{rows.length} <span style={{ fontSize: 16, fontWeight: 600 }}>{t("shopsDone")}</span>
        <button className="voice-hint" style={{ marginLeft: 8, background: "rgba(255,255,255,.15)", color: "#fff" }} onClick={speakSummary}><Volume2 size={16} aria-hidden /></button></div>
      <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: pct + "%" }} /></div>
      <div className="cols"><div><span>{t("collected")}</span><b>{rupees(collected)}</b></div>{rows.some((v) => v.shop_balance_paise !== undefined) && <div><span>{t("stillOwed")}</span><b>{rupees(owed)}</b></div>}</div>
    </div>
  );
}

// ---------------------------------------------------------------- today's shops
export function Shops({ me }: { me: Me }) {
  const t = useT();
  const [rows, setRows] = useState<Visit[] | null>(null);
  const [allShops, setAllShops] = useState<any[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [offset,setOffset]=useState(0);
  const [more,setMore]=useState(false);
  const ta = (localStorage.getItem("lang") ?? "ta") === "ta";
  const isOwner = me.roles.some((r: string) => ["Owner", "Manager", "Accounts"].includes(r));
  useEffect(() => {
    if (isOwner) {
      // Owner/Manager sees ALL shops with dues

    }
    api.get<Visit[]>("/api/visits").then(setRows).catch((e) => setErr(msg(e, t)));
  }, []);
  useEffect(()=>{
    if(!isOwner)return;
    let active=true;
    const timer=setTimeout(()=>{api.get<any[]>("/api/retailers?limit=50&offset="+offset+"&q="+encodeURIComponent(q.trim().slice(0,60))).then(v=>{if(active){setAllShops(v);setMore(v.length===50);}}).catch(e=>{if(active)setErr(msg(e,t));});},200);
    return ()=>{active=false;clearTimeout(timer);};
  },[isOwner,q,offset]);
  const simple = me.user.ui_mode === "Simple";
  // For owner: show all shops; for field: show today's visits
  const displayRows = isOwner && allShops ? allShops : null;
  const visitRows = rows;
  const shown = useMemo(() => {
    if (isOwner && allShops) return allShops;
    return (rows ?? []).filter((v) => !q || (v.name + " " + (v.name_ta ?? "") + v.code).toLowerCase().includes(q.toLowerCase()));
  }, [rows, allShops, q, isOwner]);
  const loaded = isOwner ? !!allShops : !!rows;
  return (
    <div className="page">
      <Err msg={err} />
      {!isOwner && rows && rows.length > 0 && <DayBanner rows={rows} />}
      {!isOwner && <section className="card"><h2>{ta ? "இன்றைய வழித்தடம்" : "Today's route"}</h2><RouteMap /></section>}
      {isOwner && allShops && <div className="banner" style={{ background: "var(--navy)" }}>
        <div className="kicker" style={{ color: "rgba(255,255,255,.7)" }}>{t("allShops")}</div>
        <div className="big3">{offset+allShops.length} <span style={{ fontSize: 16, fontWeight: 600 }}>{ta ? "வரை காட்டப்படுகிறது" : "shown through"}</span></div>
      </div>}
      <input placeholder={t("search")} value={q} onChange={(e) => {setQ(e.target.value);setOffset(0);}} aria-label={t("search")} />
      {!loaded && !err && <Loading />}
      {loaded && !shown.length && <div className="card muted">{t("noShops")}</div>}
      {isOwner ? shown.map((s: any) => (
        <button key={s.id} className="shop" onClick={() => go(`#/shop/${s.id}`)}>
          <div className={`avatar ${avClass(shopName(s, ta))}`} aria-hidden>{initial(shopName(s, ta))}</div>
          <div className="grow">
            <div className="name">{shopName(s, ta)}</div>
            <div className="sub">{s.village && <MapPin size={14} aria-hidden />}{[s.village, s.landmark, s.code].filter(Boolean).join(" · ")}</div>
          </div>
          <ChevronRight className="chev" size={22} aria-hidden />
        </button>
      )) : shown.map((v) => {
        const done = v.collected_paise > 0 || v.status === "Done", closed = v.status === "ShopClosed";
        return (
          <button key={v.visit_id} className={`shop ${closed ? "closed" : done ? "done" : ""}`} onClick={() => go(`#/shop/${v.retailer_id}`)}>
            <div className={`avatar ${done ? "" : closed ? "" : avClass(shopName(v, ta))}`} aria-hidden>{closed ? "✕" : done ? "✓" : initial(shopName(v, ta))}</div>
            <div className="grow">
              <div className="name">{shopName(v, ta)}</div>
              <div className="sub">{v.village && <MapPin size={14} aria-hidden />}{[v.village, v.landmark].filter(Boolean).join(" · ")}</div>
              {v.shop_balance_paise !== undefined && <div className="wrap-row mt-1">
                <span className={`pill ${v.shop_balance_paise > 0 ? "stop" : "go"}`}>{t("owes")} {rupees(v.shop_balance_paise)}</span>
                {v.collected_paise > 0 && <span className={`pill ${v.cleared_paise >= v.collected_paise ? "go" : "wait"}`}>{t("collected")} {rupees(v.collected_paise)}</span>}
              </div>}
            </div>
            <ChevronRight className="chev" size={22} aria-hidden />
          </button>
        );
      })}
      {isOwner&&<div className="grid2"><button className="btn ghost" disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-50))}>{ta?"முந்தையவை":"Previous"}</button><button className="btn ghost" disabled={!more} onClick={()=>setOffset(offset+50)}>{ta?"அடுத்தவை":"Next"}</button></div>}
    </div>
  );
}

// ---------------------------------------------------------------- one shop: four big buttons
interface Dues { balance_paise: number; received_not_cleared_paise: number; bills: { invoice_id: string; bill_no: string; due_date: string; balance_paise: number; days_overdue: number }[]; buckets: Record<string, number> }

/** The office gives a shop its own sign-in: its mobile number and a six-digit PIN, shown once. */
function ShopAccess({ id }: { id: string }) {
  const [lang] = useLang(); const ta = lang === "ta";
  const [st, setSt] = useState<{ enabled: boolean; phone?: string } | null>(null); const [pin, setPin] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const load = () => api.get<{ enabled: boolean; phone?: string }>(`/api/retailers/${id}/shop-access`).then(setSt).catch(() => setSt(null));
  useEffect(() => { load(); }, [id]);
  const give = async () => { setErr(null); try { const r = await api.post<{ pin: string; phone: string }>(`/api/retailers/${id}/shop-access`); setPin(r.pin); load(); } catch (e) { setErr(e instanceof ApiErr ? e.message : "Error"); } };
  return (
    <div className="card"><h2>{ta ? "கடையின் சொந்த உள்நுழைவு" : "Shop's own sign-in"}</h2>
      {err && <div className="err" role="alert">{err}</div>}
      {pin && st?.phone && <div className="okbox"><div>{ta ? "கடைக்குச் சொல்லுங்கள் (இது ஒரு முறை மட்டுமே காட்டப்படும்)" : "Tell the shop (shown once)"}</div><div className="num display-sm">{st.phone} · {pin}</div><div className="muted">{location.origin}/shop</div></div>}
      <div className="muted">{st?.enabled ? (ta ? "இந்தக் கடை உள்நுழையலாம்." : "This shop can sign in.") : (ta ? "இன்னும் உள்நுழைவு இல்லை." : "Not set up yet.")}</div>
      <button className="btn ghost block mt-2" onClick={give}>{st?.enabled ? (ta ? "புதிய PIN கொடு" : "Give a new PIN") : (ta ? "உள்நுழைவு கொடு" : "Give sign-in")}</button></div>
  );
}

export function Shop({ me, id }: { me: Me; id: string }) {
  const t = useT();
  const [shop, setShop] = useState<any>(null); const [dues, setDues] = useState<Dues | null>(null); const [err, setErr] = useState<string | null>(null);
  const [ret, setRet] = useState<{ amount: string; reason: string } | null>(null); const [sent, setSent] = useState(false);
  const ta = (localStorage.getItem("lang") ?? "ta") === "ta";
  const can = (p: string) => me.permissions.includes(p) || me.roles.includes("Owner");
  useEffect(() => {
    api.get<any>(`/api/retailers/${id}`).then(setShop).catch((e) => setErr(msg(e, t)));
    if (can("dues.read")) api.get<Dues>(`/api/retailers/${id}/dues`).then(setDues).catch((e) => setErr(msg(e, t)));
  }, [id]);
  const closeShop = async () => { try { const v = await api.post<{ id: string }>("/api/visits", { retailer_id: id }); await api.post(`/api/visits/${v.id}/status`, { status: "ShopClosed" }); go("#/today"); } catch (e) { setErr(msg(e, t)); } };
  return (
    <div className="page">
      <button className="btn ghost" onClick={() => go("#/today")}><ArrowLeft aria-hidden /> {t("back")}</button>
      <Err msg={err} />
      {shop && <div className="card row"><div className="avatar" aria-hidden>{initial(shopName(shop, ta))}</div><div className="grow"><h2>{shopName(shop, ta)}</h2><div className="muted">{[shop.village, shop.landmark].filter(Boolean).join(" · ")}</div></div>
        <button className="voice-hint" onClick={() => speak(`${shopName(shop, ta)}${dues ? `. ${ta ? "பாக்கி" : "Owes"} ${Math.floor((dues?.balance_paise ?? 0) / 100)} ${ta ? "ரூபாய்" : "rupees"}` : ""}`)} aria-label={ta ? "படித்து காட்டு" : "Read aloud"}><Volume2 size={18} aria-hidden /></button></div>}
      {dues && <div className="card">
        <div className="row"><span className="grow">{t("owes")}</span><span className={`num big-num ${dues.balance_paise > 0 ? "text-stop" : "text-go"}`}>{rupees(dues.balance_paise)}</span></div>
        {dues.received_not_cleared_paise > 0 && <div className="pill wait mt-2">{t("receivedNotCleared")}: {rupees(dues.received_not_cleared_paise)}</div>}
        {dues.bills.slice(0, 5).map((b) => <div key={b.invoice_id} className="row muted mt-1"><span className="grow">{billLabel(b.bill_no)} · {fmtDate(b.due_date)}</span>{b.days_overdue > 0 && <span className="pill stop">{b.days_overdue} {t("days")}</span>}<span className="num">{rupees(b.balance_paise)}</span></div>)}
      </div>}
      <div className="grid2">
        {can("receipt.create") && <button className="btn go big" onClick={() => go(`#/collect/${id}`)}><Banknote size={40} aria-hidden />{t("collect")}</button>}
        {can("order.create") && <button className="btn orders big" onClick={() => go(`#/order/${id}`)}><ClipboardList size={40} aria-hidden />{t("orderBtn")}</button>}
        {can("invoice.create") && <button className="btn ghost big" onClick={() => go(`#/bill/${id}`)}><FileText size={40} aria-hidden />{t("bill")}</button>}
        {shop?.phone && <a className="btn delivery big" href={`tel:${shop.phone}`} style={{ textDecoration: "none" }}><Phone size={40} aria-hidden />{t("call")}</a>}
        {can("receipt.create") && <button className="btn wait big" onClick={() => setRet(ret ? null : { amount: "", reason: "Return" })}><PackageMinus size={40} aria-hidden />{t("returned")}</button>}
        <button className="btn ghost big" onClick={closeShop}><Store size={40} aria-hidden />{t("closed")}</button>
      </div>
      {can("retailer.write") && <ShopAccess id={id} />}
      {can("receipt.create") && <details className="card"><summary><b>{t("receiptsToShop")}</b></summary><ContactForm path={`/api/contacts/retailer/${id}`} shop /></details>}
      {sent && <div className="okbox" role="status">{t("requestSent")}</div>}
      {ret && <ReturnGoods id={id} onSent={() => { setRet(null); setSent(true); }} />}
      {ret && <details className="card"><summary><b>{t("priceDiffOther")}</b></summary>
        <h2>{t("returned")}</h2>
        <div className="display">{typed(ret.amount)}</div><NumPad value={ret.amount} onChange={(v) => setRet({ ...ret, amount: v })} max={12} decimal />
        <div className="seg mt-3">{(["Return", "Damage", "PriceDifference", "Other"] as const).map((k) => <button key={k} className={ret.reason === k ? "on" : ""} onClick={() => setRet({ ...ret, reason: k })}>{t(("ret_" + k) as any)}</button>)}</div>
        <button className="btn go block" disabled={toPaise(ret.amount) < 1} onClick={async () => { try { await api.post("/api/credit-notes", { retailer_id: id, amount_paise: toPaise(ret.amount), reason: ret.reason }); setRet(null); setSent(true); } catch (e) { setErr(msg(e, t)); } }}>{t("send")}</button></details>}
    </div>
  );
}

// ---------------------------------------------------------------- goods a shop sends back
function ReturnGoods({ id, onSent }: { id: string; onSent: () => void }) {
  const t = useT(); const [lang] = useLang(); const ta = lang === "ta";
  const [bills, setBills] = useState<any[] | null>(null); const [err, setErr] = useState<string | null>(null);
  const [pick, setPick] = useState<Record<string, { qty: number; disp: "Resaleable" | "Damaged" | "Expired" }>>({}); const [reason, setReason] = useState(""); const [bill, setBill] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { api.get<any[]>(`/api/retailers/${id}/returnable`).then(setBills).catch((e) => setErr(msg(e, t))); }, [id]);
  const cur = bills?.find((b) => b.id === bill); const chosen = cur ? cur.lines.filter((l: any) => (pick[l.id]?.qty ?? 0) > 0) : [];
  const send = async () => { if (!cur) return; setBusy(true); setErr(null); try { await api.post("/api/returns", { invoice_id: cur.id, reason: reason.trim() || "Goods returned", lines: chosen.map((l: any) => ({ invoice_line_id: l.id, qty_pcs: pick[l.id]!.qty, disposition: pick[l.id]!.disp })) }); onSent(); } catch (e) { setErr(msg(e, t)); } finally { setBusy(false); } };
  return (<div className="card"><h2>{t("returnGoods")}</h2><Err msg={err} />{!bills && !err && <Loading />}
    {bills && !bills.length && <div className="muted">{t("nothingToReturn")}</div>}
    {bills?.map((b) => <button key={b.id} className={`btn ${bill === b.id ? "go" : "ghost"} block mt-2`} onClick={() => { setBill(b.id); setPick({}); }}>{billLabel(b.bill_no)} · {fmtDate(b.bill_date)}</button>)}
    {cur && <div className="mt-3">{cur.lines.map((l: any) => <div key={l.id} className="mt-3"><b>{ta && l.name_ta ? l.name_ta : l.name}</b> <span className="muted">(≤ {l.room})</span>
      <Stepper value={pick[l.id]?.qty ?? 0} max={l.room} onChange={(x) => setPick({ ...pick, [l.id]: { qty: x, disp: pick[l.id]?.disp ?? "Resaleable" } })} />
      {(pick[l.id]?.qty ?? 0) > 0 && <div className="seg mt-2">{(["Resaleable", "Damaged", "Expired"] as const).map((k) => <button key={k} className={(pick[l.id]?.disp ?? "Resaleable") === k ? "on" : ""} onClick={() => setPick({ ...pick, [l.id]: { qty: pick[l.id]!.qty, disp: k } })}>{t(("disp_" + k) as any)}</button>)}</div>}</div>)}
      <label className="f mt-3">{t("reasonLabel")}<input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <button className="btn go big block mt-2" disabled={busy || !chosen.length} onClick={send}>{t("send")}</button></div>}</div>);
}

// ---------------------------------------------------------------- step indicator dots
const stepList = ["amount", "mode", "detail", "check"] as const;
function Steps({ current }: { current: string }) {
  const idx = stepList.indexOf(current as any);
  if (idx < 0) return null;
  return (<div className="steps" aria-label="Progress">{stepList.map((s, i) => <div key={s} className={`dot ${i === idx ? "on" : i < idx ? "past" : ""}`} />)}</div>);
}

// ---------------------------------------------------------------- collect money: amount, how paid, check, save
export function Collect({ id }: { id: string }) {
  const t = useT();
  const [step, setStep] = useState<"amount" | "mode" | "detail" | "check" | "done">("amount");
  const [digits, setDigits] = useState(""); const [mode, setMode] = useState<"Cash" | "Upi" | "Cheque" | "Bank" | null>(null);
  const [utr, setUtr] = useState(""); const [chq, setChq] = useState({ no: "", bank: "", date: new Date().toISOString().slice(0, 10) });
  const [dues, setDues] = useState<Dues | null>(null); const [shop, setShop] = useState<any>(null); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const op = useRef(newOp()); // one id per screen: a retry or a double tap can never save the money twice
  const [qr, setQr] = useState<string | null>(null); const [qrNote, setQrNote] = useState<string | null>(null); const [linkBusy, setLinkBusy] = useState(false);
  const ta = (localStorage.getItem("lang") ?? "ta") === "ta";
  useEffect(() => { api.get<Dues>(`/api/retailers/${id}/dues`).then(setDues).catch((e) => setErr(msg(e, t))); api.get<any[]>("/api/retailers?limit=200").then((l) => setShop(l.find((r) => r.id === id))); }, [id]);
  const amount = toPaise(digits);
  useEffect(() => {
    if (step !== "detail" || mode !== "Upi") return;
    setQr(null); setQrNote(null);
    api.get<{ svg: string }>(`/api/upi/qr?retailer_id=${id}&amount_paise=${amount}`).then((r) => setQr(r.svg)).catch((e) => setQrNote(e instanceof ApiErr && e.code === "no_upi_id" ? t("noUpiId") : msg(e, t)));
  }, [step, mode]);
  const sendLink = async () => {
    setLinkBusy(true); setErr(null);
    try {
      const r = await api.post<{ url: string }>(`/api/retailers/${id}/payment-requests`, { amount_paise: amount });
      const text = `${rupees(amount)} — ${r.url}`;
      window.open(shop?.phone ? `https://wa.me/91${shop.phone}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
    } catch (e) { setErr(msg(e, t)); } finally { setLinkBusy(false); }
  };
  const allocations = useMemo(() => { let left = amount; const out: { invoice_id: string; amount_paise: number; bill_no: string }[] = []; for (const b of dues?.bills ?? []) { if (left <= 0) break; const a = Math.min(left, b.balance_paise); out.push({ invoice_id: b.invoice_id, amount_paise: a, bill_no: b.bill_no }); left -= a; } return { out, advance: left }; }, [dues, amount]);
  const save = async () => {
    if (busy) return; setBusy(true); setErr(null);
    try {
      await api.post("/api/receipts", { client_op_id: op.current, retailer_id: id, amount_paise: amount, mode, allocations: allocations.out.map(({ invoice_id, amount_paise }) => ({ invoice_id, amount_paise })),
        upi: mode === "Upi" || mode === "Bank" ? { utr: utr || undefined } : undefined, cheque: mode === "Cheque" ? { cheque_no: chq.no, cheque_bank: chq.bank, cheque_date: chq.date } : undefined });
      setStep("done");
    } catch (e) { setErr(msg(e, t)); } finally { setBusy(false); }
  };
  const modes = [["Cash", t("cash"), Banknote, "go"], ["Upi", t("upi"), Smartphone, "delivery"], ["Cheque", t("cheque"), FileText, "orders"], ["Bank", t("bank"), Landmark, "wait"]] as const;
  const modeName = modes.find((m) => m[0] === mode)?.[1];
  const speakAmount = () => speak(`${Math.floor(amount / 100)} ரூபாய்${amount % 100 ? ` ${amount % 100} பைசா` : ""}`);
  if (step === "done") return (
    <div className="page"><div className="okbox display-sm text-center"><CheckCircle2 size={56} aria-hidden /><div>{t("saved")}</div><div className="num display-lg">{rupees(amount)} · {modeName}</div></div>
      <button className="btn go block" onClick={() => go("#/today")}><Store aria-hidden /> {t("shops")}</button></div>);
  return (
    <div className="page">
      <button className="btn ghost" onClick={() => (step === "amount" ? go(`#/shop/${id}`) : setStep(step === "check" ? (mode === "Cash" ? "mode" : "detail") : step === "detail" ? "mode" : "amount"))}><ArrowLeft aria-hidden /> {t("back")}</button>
      {shop && <h2>{shopName(shop, ta)}</h2>}
      {dues && step === "amount" && <div className="pill stop" style={{ alignSelf: "flex-start" }}>{t("owes")} {rupees(dues.balance_paise)}</div>}
      <Steps current={step} />
      <Err msg={err} />
      {step === "amount" && <>
        <h2>{t("amount")}</h2><div className="display" aria-live="polite">{typed(digits)}</div>
        {amount > 0 && <button className="voice-hint" onClick={speakAmount}><Volume2 size={18} aria-hidden /> {ta ? "தொகை கேள்" : "Hear amount"}</button>}
        <NumPad value={digits} onChange={setDigits} max={12} decimal /><button className="btn go block" disabled={amount < 1} onClick={() => setStep("mode")}>{t("next")}</button></>}
      {step === "mode" && <><h2>{t("howPaid")}</h2><div className="card text-center" style={{ marginBottom: 12 }}><div className="num display-sm">{rupees(amount)}</div></div><div className="grid2">{modes.map(([m, label, Icon, cls]) => <button key={m} className={`btn ${cls} big`} onClick={() => { setMode(m); setStep(m === "Cash" ? "check" : "detail"); }}><Icon size={40} aria-hidden />{label}</button>)}</div></>}
      {step === "detail" && <>
        {mode === "Upi" && <>
          {qrNote && <div className="err" role="alert">{qrNote}</div>}
          {qr && <div className="card text-center"><div className="num big-num">{rupees(amount)}</div><div className="muted">{t("scanToPay")}</div><div style={{ width: 230, margin: "8px auto", background: "#fff" }} dangerouslySetInnerHTML={{ __html: qr }} /></div>}
          {qr && <button className="btn orders block" disabled={linkBusy} onClick={sendLink}><Smartphone aria-hidden /> {t("sendLink")}</button>}</>}
        {(mode === "Upi" || mode === "Bank") && <label className="f">{t("utr")}<input inputMode="numeric" value={utr} onChange={(e) => setUtr(e.target.value.replace(/\W/g, ""))} /></label>}
        {mode === "Cheque" && <><label className="f">{t("chequeNo")}<input inputMode="numeric" maxLength={6} value={chq.no} onChange={(e) => setChq({ ...chq, no: e.target.value.replace(/\D/g, "") })} /></label>
          <label className="f">{t("chequeBank")}<input value={chq.bank} onChange={(e) => setChq({ ...chq, bank: e.target.value })} /></label>
          <label className="f">{t("chequeDate")}<input type="date" value={chq.date} onChange={(e) => setChq({ ...chq, date: e.target.value })} /></label></>}
        <button className="btn go block" disabled={mode === "Cheque" ? chq.no.length !== 6 || !chq.bank : utr.length < 6} onClick={() => setStep("check")}>{t("next")}</button></>}
      {step === "check" && <>
        <h2>{t("checkIt")}</h2>
        <div className="card text-center"><div className="num display-xl">{rupees(amount)}</div><div className="display-sm">{modeName}</div>
          <button className="voice-hint mt-2" onClick={() => speak(`${Math.floor(amount / 100)} ரூபாய்${amount % 100 ? ` ${amount % 100} பைசா` : ""} ${modeName}`)}><Volume2 size={18} aria-hidden /> {t("listen")}</button></div>
        {amount > Math.max(0, (dues?.balance_paise ?? 0) - (dues?.received_not_cleared_paise ?? 0)) && <div className="err" role="alert">{t("moreThanOwed")}: {rupees(Math.max(0, (dues?.balance_paise ?? 0) - (dues?.received_not_cleared_paise ?? 0)))}</div>}
        {allocations.out.length > 0 && <div className="card"><div className="muted">{t("paysBills")}</div>{allocations.out.map((a) => <div key={a.invoice_id} className="row"><span className="grow">{billLabel(a.bill_no)}</span><span className="num">{rupees(a.amount_paise)}</span></div>)}{allocations.advance > 0 && <div className="row"><span className="grow">{t("advance")}</span><span className="num">{rupees(allocations.advance)}</span></div>}</div>}
        <div className="grid2"><button className="btn stop big" onClick={() => setStep("amount")}><XCircle size={36} aria-hidden />{t("no")}</button><button className="btn go big" disabled={busy} onClick={save}><CheckCircle2 size={36} aria-hidden />{t("confirm")}</button></div></>}
    </div>
  );
}

// ---------------------------------------------------------------- make a bill
export function Bill({ id, me }: { id: string; me?: Me }) {
  const t = useT();
  const [products, setProducts] = useState<any[]>([]); const [q, setQ] = useState(""); const [qty, setQty] = useState<Record<string, number>>({}); const [rate, setRate] = useState<Record<string, number>>({});
  const [err, setErr] = useState<string | null>(null); const [done, setDone] = useState<any>(null); const [busy, setBusy] = useState(false);
  const key = useRef(newOp());
  const ta = (localStorage.getItem("lang") ?? "ta") === "ta";
  useEffect(() => { api.get<any[]>(`/api/products?q=${encodeURIComponent(q)}&limit=60`).then(setProducts).catch((e) => setErr(msg(e, t))); }, [q]);
  const [blocked, setBlocked] = useState<{ code: string; message: string } | null>(null);
  const lines = products.filter((p) => (qty[p.id] ?? 0) > 0).map((p) => ({ product_id: p.id, qty_pcs: qty[p.id], rate_paise: rate[p.id] ?? p.mrp_paise, gst: p.gst_rate_bp }));
  const total = lines.reduce((s, l) => s + Math.round(l.qty_pcs * l.rate_paise * (1 + l.gst / 10000)), 0);
  const make = async (creditOverride?: string) => {
    if (busy) return; setBusy(true); setErr(null); setBlocked(null);
    try { setDone(await api.post("/api/invoices", { retailer_id: id, lines: lines.map(({ gst, ...l }) => l), credit_override_reason: creditOverride }, { "idempotency-key": key.current })); }
    catch (e) {
      // a refusal the person can act on is shown as its own card, not as a line of red text
      if (e instanceof ApiErr && ["credit_limit", "no_stock"].includes(e.code)) setBlocked({ code: e.code, message: e.message });
      else setErr(msg(e, t));
    } finally { setBusy(false); }
  };
  if (done) return <div className="page"><div className="okbox text-center"><CheckCircle2 size={56} aria-hidden /><div className="big-num">{t("billDone")}</div><div className="num display-lg">{rupees(done.total_paise)}</div><div>{done.bill_no}</div></div>
    <a className="btn block" style={{ marginBottom: 8 }} href={`/api/invoices/${done.id}/print`} target="_blank" rel="noreferrer">🖨 {t("printBill")}</a>{done.credit_warning && <div className="err">{t("creditWarn")}</div>}<button className="btn go block" onClick={() => go(`#/shop/${id}`)}>{t("back")}</button></div>;
  return (
    <div className="page">
      <button className="btn ghost" onClick={() => go(`#/shop/${id}`)}><ArrowLeft aria-hidden /> {t("back")}</button>
      <input placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("search")} />
      <Err msg={err} />
      {blocked && <Blocked code={blocked.code} message={blocked.message} canAllow={!!me && (me.roles.includes("Owner") || me.permissions.includes("retailer.credit_limit"))} busy={busy} onAllow={(r) => make(r)} />}
      {!products.length && <div className="card muted">{t("noProducts")}</div>}
      {products.map((p) => <div key={p.id} className="card row"><div className="grow"><b>{(ta && p.name_ta) || p.name}</b><div className="muted">{rupees(rate[p.id] ?? p.mrp_paise)}</div></div><Stepper value={qty[p.id] ?? 0} onChange={(n) => setQty({ ...qty, [p.id]: n })} /></div>)}
      <div className="bar"><div style={{ padding: 8, gap: 8, alignItems: "center" }}><div className="grow"><div className="muted">{t("total")}</div><div className="num display-sm">{rupees(total)}</div></div><button className="btn go" disabled={!lines.length || busy} onClick={() => make()}><FileText aria-hidden />{t("createBill")}</button></div></div>
    </div>
  );
}

// ---------------------------------------------------------------- hand over the cash
const DENOMS = [500, 200, 100, 50, 20, 10, 5, 2, 1];
export function Handover({ meId }: { meId: string }) {
  const t = useT();
  const [todo, setTodo] = useState<{ business_date: string; receipt_count: number; expected_paise: number }[] | null>(null);
  const [counts, setCounts] = useState<Record<number, number>>({}); const [coinsText, setCoinsText] = useState(""); const coinsPaise = toPaise(coinsText); const [reason, setReason] = useState(""); const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false); const [busy, setBusy] = useState(false); const [mine, setMine] = useState<any[]>([]);
  const load = () => { api.get<any[]>("/api/handovers/to-hand-over").then(setTodo).catch((e) => setErr(msg(e, t))); api.get<any[]>("/api/handovers").then(setMine).catch(() => undefined); };
  useEffect(load, []);
  const [exps, setExps] = useState<{ amount: string; note: string }[]>([]); const [ex, setEx] = useState({ amount: "", note: "exp_fuel" });
  const expTotal = exps.reduce((s, e) => s + toPaise(e.amount), 0);
  const day = todo?.[0]; const counted = DENOMS.reduce((s, d) => s + d * (counts[d] ?? 0), 0) * 100 + coinsPaise; const diff = day ? counted + expTotal - day.expected_paise : 0;
  const submit = async () => {
    if (!day || busy) return; setBusy(true); setErr(null);
    try { await api.post("/api/handovers", { business_date: day.business_date, counts: DENOMS.filter((d) => counts[d]).map((d) => ({ denomination: d, note_count: counts[d] })), coins_paise: coinsPaise, adjustments: exps.map((e) => ({ kind: "Expense", amount_paise: toPaise(e.amount), note: t(e.note as any) })), reason: reason || undefined }); setDone(true); load(); }
    catch (e) { setErr(msg(e, t)); } finally { setBusy(false); }
  };
  if (!todo) return <div className="page"><Err msg={err} /><Loading /></div>;
  if (done) return <div className="page"><div className="okbox text-center display-sm"><CheckCircle2 size={56} aria-hidden /><div>{t("saved")}</div></div></div>;
  const reasons = [["r_change", t("r_change")], ["r_expense", t("r_expense")], ["r_unknown", t("r_unknown")]] as const;
  return (
    <div className="page">
      <DaySheet mine meId={meId} />
      <Err msg={err} />
      {mine.filter((h) => ["RecountRequested", "Rejected"].includes(h.status)).map((h) => <div key={h.handover_id} className="err">{h.handover_no}: {h.status}</div>)}
      {!day ? <div className="card muted">{t("noCash")}</div> : <>
        <div className="card"><div className="muted">{t("toHandOver")} · {fmtDate(day.business_date)}</div><div className="num display-lg">{rupees(day.expected_paise)}</div></div>
        <h2>{t("countNotes")}</h2>
        {DENOMS.map((d) => <div key={d} className="card row"><div className="grow num display-sm">₹{d}</div><Stepper value={counts[d] ?? 0} onChange={(n) => setCounts({ ...counts, [d]: n })} /></div>)}
        <label className="f">{t("coins")} (₹)<input inputMode="decimal" value={coinsText} placeholder="0.00" onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ""); if (/^\d*\.?\d{0,2}$/.test(v)) setCoinsText(v); }} /></label>
        <h2>{t("expenses")}</h2>
        {exps.map((e, i) => <div key={i} className="card row"><span className="grow">{t(e.note as any)}</span><span className="num">{rupees(toPaise(e.amount))}</span><button className="btn ghost" aria-label="remove" onClick={() => setExps(exps.filter((_, j) => j !== i))}><XCircle aria-hidden /></button></div>)}
        <div className="card"><div className="seg">{(["exp_fuel", "exp_load", "exp_food", "exp_other"] as const).map((k) => <button key={k} className={ex.note === k ? "on" : ""} onClick={() => setEx({ ...ex, note: k })}>{t(k)}</button>)}</div>
          <label className="f mt-2">₹<input inputMode="decimal" value={ex.amount} placeholder="0.00" onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ""); if (/^\d*\.?\d{0,2}$/.test(v)) setEx({ ...ex, amount: v }); }} /></label>
          <button className="btn orders block mt-2" disabled={toPaise(ex.amount) < 1} onClick={() => { setExps([...exps, ex]); setEx({ ...ex, amount: "" }); }}><Plus aria-hidden /> {t("addExpense")}</button></div>
        <div className="card"><div className="row"><span className="grow">{t("counted")}</span><span className="num">{rupees(counted)}</span></div>
          <div className="row"><span className="grow">{t("difference")}</span><span className={`pill ${diff === 0 ? "go" : "stop"}`}>{diff === 0 ? t("match") : `${diff < 0 ? t("short") : t("extra")} ${rupees(Math.abs(diff))}`}</span></div></div>
        {diff !== 0 && <><h2>{t("whyDifferent")}</h2><div className="seg">{reasons.map(([k, label]) => <button key={k} className={reason === label ? "on" : ""} onClick={() => setReason(label)}>{label}</button>)}</div></>}
        <button className="btn go block" disabled={busy || counted === 0 || (diff !== 0 && !reason)} onClick={submit}><HandCoins aria-hidden /> {t("submit")}</button></>}
    </div>
  );
}
export { Receipt, Plus, Minus };
