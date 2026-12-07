import { useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowRight, Calendar, ClipboardCheck, FileText, HandCoins, IndianRupee,
  MapPin, PackagePlus, PiggyBank, ThumbsDown, TrendingDown, TrendingUp, Truck, Wallet,
} from "lucide-react";
import { api, ApiErr, rupees } from "./api";
import { useLang } from "./i18n";
import { Err, Loading } from "./ui";
import { AnimatedNumber, BarChart, DonutChart, SparkLine, AgeingBars } from "./charts";
import { ShopMap } from "./map";

/* ---- Bilingual labels ---- */
const W = {
  greetMorn: { ta: "காலை வணக்கம்", en: "Good morning" },
  greetAftn: { ta: "மதிய வணக்கம்", en: "Good afternoon" },
  greetEve:  { ta: "மாலை வணக்கம்", en: "Good evening" },
  today: { ta: "இன்று", en: "Today" },
  thisWeek: { ta: "இந்த வாரம்", en: "This week" },
  sales: { ta: "விற்பனை", en: "Sales" },
  bills: { ta: "பில்கள்", en: "bills" },
  collected: { ta: "வசூல்", en: "Collected" },
  cash: { ta: "ரொக்கம்", en: "cash" },
  dues: { ta: "மொத்த பாக்கி", en: "Total dues" },
  overdue: { ta: "கெடு தாண்டியது", en: "Overdue" },
  shops: { ta: "கடைகள்", en: "shops" },
  actions: { ta: "செயல் தேவை", en: "Needs attention" },
  nothing: { ta: "எல்லாம் சரி ✔", en: "All clear ✔" },
  orders: { ta: "புதிய ஆர்டர்கள்", en: "New orders" },
  handovers: { ta: "பண ஒப்படைப்பு", en: "Cash handovers" },
  cn: { ta: "கிரெடிட் கோரிக்கை", en: "Credit requests" },
  upi: { ta: "UPI சரிபார்ப்பு", en: "UPI to verify" },
  bad: { ta: "புகார்கள்", en: "Complaints" },
  exp: { ta: "காலாவதி பேட்ச்", en: "Expiring batches" },
  week: { ta: "கடந்த 7 நாள்", en: "Last 7 days" },
  collMode: { ta: "வசூல் முறை", en: "Collections by mode" },
  ageing: { ta: "பாக்கி வயது", en: "Dues ageing" },
  trend: { ta: "30 நாள் போக்கு", en: "30-day trend" },
  shopMap: { ta: "கடை இடங்கள்", en: "Shop locations" },
  quickUpload: { ta: "ஆவணம் பதிவேற்று", en: "Upload document" },
  quickShops: { ta: "கடைகள் பார்", en: "View shops" },
  quickReports: { ta: "அறிக்கைகள்", en: "Reports" },
  quickDelivery: { ta: "டெலிவரி", en: "Delivery" },
  insights: { ta: "நுண்ணறிவுகள்", en: "Insights" },
  geography: { ta: "புவியியல்", en: "Geography" },
};

const paseToLakhStr = (p: number) =>
  p >= 10000000 ? (p / 10000000).toFixed(1) + "L" : p >= 100000 ? (p / 100000).toFixed(1) + "K" : (p / 100).toFixed(0);

function greeting(ta: boolean): string {
  const h = new Date().getHours();
  if (h < 12) return ta ? W.greetMorn.ta : W.greetMorn.en;
  if (h < 17) return ta ? W.greetAftn.ta : W.greetAftn.en;
  return ta ? W.greetEve.ta : W.greetEve.en;
}

/** Owner dashboard — today + week stats, action items, charts, map */
export function Home({assistant}: {assistant?: ReactNode} = {}) {
  const [lang] = useLang();
  const ta = lang === "ta";
  const L = (x: { ta: string; en: string }) => (ta ? x.ta : x.en);
  const [d, setD] = useState<any>(null);
  const [charts, setCharts] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.get<any>("/api/dashboard").then(setD).catch((e) => setErr(e instanceof ApiErr ? e.message : "Could not load"));
    api.get<any>("/api/dashboard/charts").then(setCharts).catch(() => {});
  }, []);

  if (err) return <div className="page"><Err msg={err} /></div>;
  if (!d) return <div className="page"><Loading /></div>;

  /* ---- Stat data ---- */
  const weekPaise = d.week.map((x: any) => x.paise / 100);
  const weekBars = d.week.map((x: any) => ({ label: x.d.slice(8, 10) + "/" + x.d.slice(5, 7), value: x.paise / 100 }));
  const modeData = charts?.collection_modes?.map((m: any) => ({ label: m.mode, value: m.total_paise })) ?? [];
  const ageData = charts
    ? [
        { label: ta ? "இன்னும் காலம்" : "Not due", value: charts.ageing.current },
        { label: ta ? "1-30 நாள்" : "1-30 days", value: charts.ageing.d1_30 },
        { label: ta ? "31-60 நாள்" : "31-60 days", value: charts.ageing.d31_60 },
        { label: ta ? "60+ நாள்" : "60+ days", value: charts.ageing.d61 },
      ].filter((a) => a.value > 0)
    : [];
  const trend30 = charts?.trend30?.map((x: any) => ({ label: x.d.slice(8, 10), value: x.paise / 100, color: "#2563EB" })) ?? [];

  /* ---- Action items ---- */
  const items: [string, number, any, string][] = [
    [L(W.orders), d.waiting.new_orders, PackagePlus, "#/orders"],
    [L(W.handovers), d.waiting.handovers, HandCoins, "#/approvals"],
    [L(W.cn), d.waiting.credit_notes, ClipboardCheck, "#/approvals"],
    [L(W.upi), d.waiting.upi_to_check, Wallet, "#/approvals"],
    [L(W.bad), d.waiting.shop_complaints, ThumbsDown, "#/approvals"],
    [L(W.exp), d.expiring_30, AlertTriangle, "#/reports"],
  ];
  const open = items.filter((i) => i[1] > 0);
  const pendingCount = open.reduce((sum, item) => sum + item[1], 0);
  const overdueShare = d.dues_paise > 0 ? Math.min(100, Math.round(100 * d.overdue_paise / d.dues_paise)) : 0;

  /* ---- Quick action buttons ---- */
  const quickActions: [string, any, string][] = [
    [L(W.quickUpload), FileText, "#/documents"],
    [L(W.quickShops), MapPin, "#/today"],
    [L(W.quickDelivery), Truck, "#/deliver"],
    [L(W.quickReports), TrendingUp, "#/reports"],
  ];

  return (
    <div className="page dashboard">
      <div className="full-w dashboard-heading"><h1>{ta ? "வணிக நிலவரம்" : "Business overview"}</h1><p className="muted">{greeting(ta)} · {new Intl.DateTimeFormat(ta ? "ta-IN" : "en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(new Date())}</p></div>

      <section className="card full-w daily-brief">
        <h2>{ta ? "இன்றைய முக்கிய தகவல்" : "Today's business briefing"}</h2>
        <div className="brief-grid">
          <button onClick={()=>location.hash="#/dues"}><span>{ta?"கெடு கடந்த பாக்கி":"Overdue share of dues"}</span><strong>{overdueShare}%</strong><small>{rupees(d.overdue_paise)} · {d.overdue_shops} {L(W.shops)}</small></button>
          <button onClick={()=>location.hash="#/reports"}><span>{ta?"30 நாளில் காலாவதி":"Expiring within 30 days"}</span><strong>{d.expiring_30}</strong><small>{ta?"பேட்ச் அறிக்கை":"Review batch reports"}</small></button>
          <button onClick={()=>document.getElementById("dashboard-actions")?.scrollIntoView()}><span>{ta?"கவனிக்க வேண்டியவை":"Open exceptions"}</span><strong>{pendingCount}</strong><small>{ta?"கீழே உள்ள பணிகளை பார்க்கவும்":"See the action list below"}</small></button>
        </div>
        <p className="muted">{ta?"தற்போதைய வணிகத் தரவிலிருந்து கணக்கிடப்பட்டது":"Calculated from current business records, not an AI prediction."}</p>
      </section>
      {/* ---- Today + Week twin stat tiles ---- */}
      <div className="grid2 stat-grid">
        {/* Sales: today vs week */}
        <div className="card stat-tile">
          <div className="stat-icon" style={{background:"#DBEAFE"}}><IndianRupee size={20} color="#2563EB" /></div>
          <h2>{L(W.sales)}</h2>
          <div className="stat-twin">
            <div className="stat-col">
              <div className="stat-label">{L(W.today)}</div>
              <div className="num stat-num">₹<AnimatedNumber value={Math.round(d.sales_paise / 100)} /></div>
              <div className="muted">{d.bills} {L(W.bills)}</div>
            </div>
            <div className="stat-divider" />
            <div className="stat-col">
              <div className="stat-label muted"><Calendar size={12} /> {L(W.thisWeek)}</div>
              <div className="num stat-num-sm">₹<AnimatedNumber value={Math.round((d.week_sales_paise ?? 0) / 100)} /></div>
              <div className="muted">{d.week_bills ?? 0} {L(W.bills)}</div>
            </div>
          </div>
          
          {weekPaise.length > 1 && <SparkLine data={weekPaise} color="#2563EB" />}
        </div>

        {/* Collections: today vs week */}
        <div className="card stat-tile">
          <div className="stat-icon" style={{background:"#DCFCE7"}}><PiggyBank size={20} color="#16A34A" /></div>
          <h2>{L(W.collected)}</h2>
          <div className="stat-twin">
            <div className="stat-col">
              <div className="stat-label">{L(W.today)}</div>
              <div className="num stat-num">₹<AnimatedNumber value={Math.round(d.collected_paise / 100)} /></div>
              <div className="muted">{rupees(d.collected_cash_paise)} {L(W.cash)}</div>
            </div>
            <div className="stat-divider" />
            <div className="stat-col">
              <div className="stat-label muted"><Calendar size={12} /> {L(W.thisWeek)}</div>
              <div className="num stat-num-sm">₹<AnimatedNumber value={Math.round((d.week_collected_paise ?? 0) / 100)} /></div>
            </div>
          </div>
          
        </div>

        {/* Total dues */}
        <div className="card stat-tile">
          <div className="stat-icon" style={{background:"#FEF3C7"}}><Wallet size={20} color="#D97706" /></div>
          <h2>{L(W.dues)}</h2>
          <div className="num stat-num">₹<AnimatedNumber value={Math.round(d.dues_paise / 100)} /></div>
        </div>

        {/* Overdue */}
        <div className="card stat-tile">
          <div className="stat-icon" style={{background: d.overdue_paise > 0 ? "#FEE2E2" : "#DCFCE7"}}>
            <TrendingDown size={20} color={d.overdue_paise > 0 ? "#DC2626" : "#16A34A"} />
          </div>
          <h2>{L(W.overdue)}</h2>
          <div className={"num stat-num" + (d.overdue_paise > 0 ? " text-stop" : "")}>
            ₹<AnimatedNumber value={Math.round(d.overdue_paise / 100)} />
          </div>
          <div className="muted">{d.overdue_shops} {L(W.shops)}</div>
        </div>
      </div>

      {/* ---- Quick actions row ---- */}
      <div className="card full-w quick-row">
        {quickActions.map(([label, Icon, to]) => (
          <button key={label} className="quick-btn" onClick={() => { location.hash = to; }}>
            <Icon size={18} /><span>{label}</span><ArrowRight size={14} className="quick-arrow" />
          </button>
        ))}
      </div>

      {/* ---- Action items ---- */}
      <div className="card full-w" id="dashboard-actions">
        <h2>{L(W.actions)}</h2>
        {!open.length && <div className="muted mt-1">{L(W.nothing)}</div>}
        {open.map(([label, n, I, to]) => (
          <button key={label} className="linkrow" onClick={() => { location.hash = to; }}>
            <I size={20} aria-hidden /><span className="grow">{label}</span><span className="pill stop">{n}</span>
          </button>
        ))}
      </div>

      {assistant}
      {/* ---- Section: Insights ---- */}
      <div className="section-label">{L(W.insights)}</div>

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

      {/* ---- Charts: donut + ageing ---- */}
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

      {/* ---- 30-day trend ---- */}
      {trend30.length > 2 && (
        <div className="card">
          <div className="chart-head">
            <TrendingUp size={18} />
            <b>{L(W.trend)}</b>
          </div>
          <BarChart data={trend30} height={100} showValues={false} />
        </div>
      )}

      {/* ---- Section: Geography ---- */}
      <div className="section-label">{L(W.geography)}</div>

      {/* ---- Shop locations map ---- */}
      <div className="card full-w">
        <div className="chart-head">
          <MapPin size={18} />
          <b>{L(W.shopMap)}</b>
        </div>
        <ShopMap />
      </div>
    </div>
  );
}
