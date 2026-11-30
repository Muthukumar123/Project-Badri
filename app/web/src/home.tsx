import { useEffect, useState } from "react";
import { AlertTriangle, ClipboardCheck, HandCoins, PackagePlus, ThumbsDown, Wallet } from "lucide-react";
import { api, ApiErr, rupees } from "./api";
import { useLang } from "./i18n";
import { Err, Loading } from "./ui";

const W = {
  sales: { ta: "இன்றைய விற்பனை", en: "Sales today" }, bills: { ta: "பில்கள்", en: "bills" }, collected: { ta: "இன்றைய வசூல்", en: "Collected today" }, cash: { ta: "ரொக்கம்", en: "cash" },
  dues: { ta: "மொத்த பாக்கி", en: "Total owed to you" }, overdue: { ta: "கெடு தாண்டியது", en: "Overdue" }, shops: { ta: "கடைகள்", en: "shops" },
  waiting: { ta: "உங்கள் முடிவுக்கு காத்திருப்பது", en: "Waiting for a decision" }, nothing: { ta: "எதுவும் காத்திருக்கவில்லை", en: "Nothing is waiting" },
  orders: { ta: "கடை ஆர்டர்கள் உறுதி செய்ய", en: "Shop orders to confirm" }, handovers: { ta: "பண ஒப்படைப்பு சரிபார்க்க", en: "Cash handovers to check" },
  cn: { ta: "திரும்பல் / கிரெடிட் கோரிக்கை", en: "Returns and credit requests" }, upi: { ta: "UPI பணம் சரிபார்க்க", en: "UPI payments to check" }, bad: { ta: "கடை புகார்கள் (7 நாள்)", en: "Shop complaints (7 days)" },
  exp: { ta: "30 நாளில் காலாவதியாகும் பேட்ச்", en: "Batches expiring within 30 days" }, week: { ta: "கடந்த 7 நாள் விற்பனை", en: "Sales, last 7 days" },
};

/** The owner's first screen: today in rupees, what waits for a decision, and what needs a look. */
export function Home() {
  const [lang] = useLang(); const ta = lang === "ta"; const L = (x: { ta: string; en: string }) => (ta ? x.ta : x.en);
  const [d, setD] = useState<any>(null); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.get<any>("/api/dashboard").then(setD).catch((e) => setErr(e instanceof ApiErr ? e.message : "Could not load")); }, []);
  if (err) return <div className="page"><Err msg={err} /></div>;
  if (!d) return <div className="page"><Loading /></div>;
  const items: [string, number, any, string][] = [
    [L(W.orders), d.waiting.new_orders, PackagePlus, "#/orders"], [L(W.handovers), d.waiting.handovers, HandCoins, "#/approvals"], [L(W.cn), d.waiting.credit_notes, ClipboardCheck, "#/approvals"],
    [L(W.upi), d.waiting.upi_to_check, Wallet, "#/approvals"], [L(W.bad), d.waiting.shop_complaints, ThumbsDown, "#/approvals"], [L(W.exp), d.expiring_30, AlertTriangle, "#/reports"],
  ];
  const open = items.filter((i) => i[1] > 0); const max = Math.max(1, ...d.week.map((x: any) => x.paise));
  return (
    <div className="page">
      <div className="grid2">
        <div className="card"><div className="muted">{L(W.sales)}</div><div className="num" style={{ fontSize: 28 }}>{rupees(d.sales_paise)}</div><div className="muted">{d.bills} {L(W.bills)}</div></div>
        <div className="card"><div className="muted">{L(W.collected)}</div><div className="num" style={{ fontSize: 28 }}>{rupees(d.collected_paise)}</div><div className="muted">{rupees(d.collected_cash_paise)} {L(W.cash)}</div></div>
        <div className="card"><div className="muted">{L(W.dues)}</div><div className="num" style={{ fontSize: 28 }}>{rupees(d.dues_paise)}</div></div>
        <div className="card"><div className="muted">{L(W.overdue)}</div><div className="num" style={{ fontSize: 28, color: d.overdue_paise > 0 ? "#B00020" : undefined }}>{rupees(d.overdue_paise)}</div><div className="muted">{d.overdue_shops} {L(W.shops)}</div></div>
      </div>
      <div className="card"><b>{L(W.waiting)}</b>
        {!open.length && <div className="muted" style={{ marginTop: 6 }}>✔ {L(W.nothing)}</div>}
        {open.map(([label, n, I, to]) => <button key={label} className="row linkrow" style={{ width: "100%", marginTop: 8, textAlign: "left", background: "none", border: 0, padding: 0 }} onClick={() => { location.hash = to; }}><I size={22} aria-hidden /><span className="grow">{label}</span><span className="pill stop">{n}</span></button>)}</div>
      {d.week.length > 0 && <div className="card"><b>{L(W.week)}</b>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 90, marginTop: 8 }}>{d.week.map((x: any) => <div key={x.d} title={`${x.d}: ${rupees(x.paise)}`} style={{ flex: 1, height: `${Math.max(6, (x.paise / max) * 100)}%`, background: "#D98A00", borderRadius: 4 }} />)}</div></div>}
    </div>
  );
}
