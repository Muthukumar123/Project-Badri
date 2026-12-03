import { useEffect, useState } from "react";
import { AlertTriangle, ClipboardCheck, HandCoins, MapPin, PackagePlus, ThumbsDown, TrendingUp, Wallet } from "lucide-react";
import { api, ApiErr, rupees } from "./api";
import { useLang } from "./i18n";
import { Err, Loading } from "./ui";
import { AnimatedNumber, BarChart, DonutChart, SparkLine, AgeingBars } from "./charts";
import { ShopMap } from "./map";

const W = {
  greetMorn: { ta: "காலை வணக்கம்", en: "Good morning" },
  greetAftn: { ta: "மதிய வணக்கம்", en: "Good afternoon" },
  greetEve:  { ta: "மாலை வணக்கம்", en: "Good evening" },
  sales: { ta: "இன்றைய விற்பனை", en: "Sales today" }, bills: { ta: "பில்கள்", en: "bills" },
  collected: { ta: "இன்றைய வசூல்", en: "Collected today" }, cash: { ta: "ரொக்கம்", en: "cash" },
  dues: { ta: "மொத்த பாக்கி", en: "Total owed to you" },
  overdue: { ta: "கெடு தாண்டியது", en: "Overdue" }, shops: { ta: "கடைகள்", en: "shops" },
  waiting: { ta: "உங்கள் முடிவுக்கு காத்திருப்பது", en: "Waiting for a decision" },
  nothing: { ta: "எதுவும் காத்திருக்கவில்லை", en: "Nothing is waiting" },
  orders: { ta: "கடை ஆர்டர்கள் உறுதி செய்ய", en: "Shop orders to confirm" },
  handovers: { ta: "பண ஒப்படைப்பு சரிபார்க்க", en: "Cash handovers to check" },
  cn: { ta: "திரும்பல் / கிரெடிட் கோரிக்கை", en: "Returns and credit requests" },
  upi: { ta: "UPI பணம் சரிபார்க்க", en: "UPI payments to check" },
  bad: { ta: "கடை புகார்கள் (7 நாள்)", en: "Shop complaints (7 days)" },
  exp: { ta: "30 நாளில் காலாவதியாகும் பேட்ச்", en: "Batches expiring within 30 days" },
  week: { ta: "கடந்த 7 நாள் விற்பனை", en: "Sales, last 7 days" },
  collMode: { ta: "வசூல் முறை வாரியாக", en: "Collections by mode" },
  ageing: { ta: "பாக்கி வயது வாரியாக", en: "Dues ageing" },
  trend: { ta: "30 நாள் விற்பனை போக்கு", en: "30-day sales trend" },
  shopMap: { ta: "கடைகள் வரைபடம்", en: "Shop locations" },
};

const paseToLakhStr = (p: number) => p >= 10000000 ? (p / 10000000).toFixed(1) + "L" : p >= 100000 ? (p / 100000).toFixed(1) + "K" : (p / 100).toFixed(0);

function greeting(ta: boolean): string {
  const h = new Date().getHours();
  if (h < 12) return ta ? W.greetMorn.ta : W.greetMorn.en;
  if (h < 17) return ta ? W.greetAftn.ta : W.greetAftn.en;
  return ta ? W.greetEve.ta : W.greetEve.en;
}

/** The owner's first screen: today in rupees, what waits for a decision, charts and insights. */
export function Home() {
  const [lang] = useLang(); const ta = lang === "ta"; const L = (x: { ta: string; en: string }) => (ta ? x.ta : x.en);
  const [d, setD] = useState<any>(null); const [charts, setCharts] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api.get<any>("/api/dashboard").then(setD).catch((e) => setErr(e instanceof ApiErr ? e.message : "Could not load"));
    api.get<any>("/api/dashboard/charts").then(setCharts).catch(() => {/* charts are optional */});
  }, []);
  if (err) return <div className="page"><Err msg={err} /></div>;
  if (!d) return <div className="page"><Loading /></div>;

  const items: [string, number, any, string][] = [
    [L(W.orders), d.waiting.new_orders, PackagePlus, "#/orders"],
    [L(W.handovers), d.waiting.handovers, HandCoins, "#/approvals"],
    [L(W.cn), d.waiting.credit_notes, ClipboardCheck, "#/approvals"],
    [L(W.upi), d.waiting.upi_to_check, Wallet, "#/approvals"],
    [L(W.bad), d.waiting.shop_complaints, ThumbsDown, "#/approvals"],
    [L(W.exp), d.expiring_30, AlertTriangle, "#/reports"],
  ];
  const open = items.filter((i) => i[1] > 0);

  const weekPaise = d.week.map((x: any) => x.paise / 100);
  const weekBars = d.week.map((x: any) => ({ label: x.d.slice(8, 10) + "/" + x.d.slice(5, 7), value: x.paise / 100 }));
  const modeData = charts?.collection_modes?.map((m: any) => ({ label: m.mode, value: m.count })) ?? [];
  const ageData = charts ? [
    { label: ta ? "இன்னும் காலம்" : "Not due", value: charts.ageing.current },
    { label: ta ? "1-30 நாள்" : "1-30 days", value: charts.ageing.d1_30 },
    { label: ta ? "31-60 நாள்" : "31-60 days", value: charts.ageing.d31_60 },
    { label: ta ? "60+ நாள்" : "60+ days", value: charts.ageing.d61 },
  ].filter((a) => a.value > 0) : [];
  const trend30 = charts?.trend30?.map((x: any) => ({ label: x.d.slice(8, 10), value: x.paise / 100, color: "#2563EB" })) ?? [];

  return (
    <div className="page">
      {/* ---- Welcome ---- */}
      <h2 className="mt-1">{greeting(ta)} 👋</h2>

      {/* ---- Stat tiles ---- */}
      <div className="grid2">
        <div className="card stat-tile">
          <div className="muted">{L(W.sales)}</div>
          <div className="num stat-num">₹<AnimatedNumber value={Math.round(d.sales_paise / 100)} /></div>
          <div className="wrap-row">
            <span className="muted">{d.bills} {L(W.bills)}</span>
            {weekPaise.length > 1 && <SparkLine data={weekPaise} color="#2563EB" />}
          </div>
        </div>
        <div className="card stat-tile">
          <div className="muted">{L(W.collected)}</div>
          <div className="num stat-num">₹<AnimatedNumber value={Math.round(d.collected_paise / 100)} /></div>
          <div className="muted">{rupees(d.collected_cash_paise)} {L(W.cash)}</div>
        </div>
        <div className="card stat-tile">
          <div className="muted">{L(W.dues)}</div>
          <div className="num stat-num">₹<AnimatedNumber value={Math.round(d.dues_paise / 100)} /></div>
        </div>
        <div className="card stat-tile">
          <div className="muted">{L(W.overdue)}</div>
          <div className={"num stat-num" + (d.overdue_paise > 0 ? " text-stop" : "")}>₹<AnimatedNumber value={Math.round(d.overdue_paise / 100)} /></div>
          <div className="muted">{d.overdue_shops} {L(W.shops)}</div>
        </div>
      </div>

      {/* ---- Action items ---- */}
      <div className="card">
        <h2>{L(W.waiting)}</h2>
        {!open.length && <div className="muted mt-1">✔ {L(W.nothing)}</div>}
        {open.map(([label, n, I, to]) => (
          <button key={label} className="linkrow" onClick={() => { location.hash = to; }}>
            <I size={20} aria-hidden /><span className="grow">{label}</span><span className="pill stop">{n}</span>
          </button>
        ))}
      </div>

      {/* ---- 7-day sales bar chart ---- */}
      {weekBars.length > 0 && (
        <div className="card">
          <div className="chart-head">
            <TrendingUp size={18} />
            <b>{L(W.week)}</b>
          </div>
          <BarChart data={weekBars} height={130} formatValue={(v) => "₹" + paseToLakhStr(v * 100)} />
        </div>
      )}

      {/* ---- Charts row: donut + ageing ---- */}
      {charts && (
        <div className="grid2">
          {modeData.length > 0 && (
            <div className="card">
              <b className="muted">{L(W.collMode)}</b>
              <div className="mt-2">
                <DonutChart data={modeData} size={120} thickness={20} />
              </div>
            </div>
          )}
          {ageData.length > 0 && (
            <div className="card">
              <b className="muted">{L(W.ageing)}</b>
              <div className="mt-2">
                <AgeingBars data={ageData} formatValue={(v) => "₹" + paseToLakhStr(v)} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---- 30-day trend ---- */}
      {trend30.length > 2 && (
        <div className="card">
          <b>{L(W.trend)}</b>
          <BarChart data={trend30} height={100} showValues={false} />
        </div>
      )}

      {/* ---- Shop locations map ---- */}
      <div className="card">
        <div className="chart-head">
          <MapPin size={18} />
          <b>{L(W.shopMap)}</b>
        </div>
        <div className="map-wrap">
          <ShopMap />
        </div>
        <div className="map-caption">OpenStreetMap</div>
      </div>
    </div>
  );
}
