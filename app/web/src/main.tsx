import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Building2, Eye, EyeOff, HelpCircle, Lock, UserRound, BarChart3, ClipboardCheck, Coins, LogIn, LogOut, ReceiptIndianRupee, Store, Users, CalendarDays, HandCoins, Sparkles, Boxes, FileUp, FileText, PackageCheck, Type, Truck, KeyRound, MoreHorizontal, X } from "lucide-react";
import "./style.css";
import "./redesign.css";
import { api, ApiErr, daysUntil, type Me } from "./api";
import { useT, useLang, setLang } from "./i18n";
import { Err, OfflineBar, Top } from "./ui";
import { brand } from "./brand";
import { LogoMark, RouteArt } from "./Logo";
import { Bill, Collect, Handover, Shop, Shops, go } from "./field";
import { Approvals, Day, Dues, Staff } from "./office";
import { PayPage } from "./pay";
import { Site } from "./site";
import { Bell } from "./bell";
import { Home } from "./home";
import { Assistant } from "./assistant";
import { Purchase } from "./purchase";
import { Tour } from "./tour";
import { Deliver, NewOrders, ProductDetail, OrderScreen, Pack, Receive, Stock } from "./inventory";
import { ShopPortal } from "./shopportal";
import { Reports } from "./reports";
import { Documents } from "./documents";
import { Forgot } from "./forgot";
import { AuthFrame } from "./authframe";

function Login({ onDone }: { onDone: (m: Me) => void }) {
  const t = useT(); const [lang] = useLang();
  const [company, setCompany] = useState(localStorage.getItem("company") ?? ""); const [userId, setUserId] = useState(localStorage.getItem("userId") ?? ""); const [pw, setPw] = useState("");
  const [show, setShow] = useState(false); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const r = await api.post<any>("/api/auth/login", { company: company.trim(), user_id: userId.trim(), password: pw, device_label: navigator.userAgent.slice(0, 50), platform: "Web" });
      localStorage.setItem("company", company.trim()); localStorage.setItem("userId", userId.trim()); onDone(r);
    } catch (e) { setErr(e instanceof ApiErr ? (e.code === "locked" ? t("locked") : e.code === "bad_login" ? t("wrongLogin") : e.message) : t("saveFailed")); setPw(""); } finally { setBusy(false); }
  };
  const [forgot, setForgot] = useState(false);
  if (forgot) return <Forgot company={company} userId={userId} onBack={() => setForgot(false)} />;
  return (
    <AuthFrame label={lang === "ta" ? "பணியாளர் நுழைவு" : "Staff sign-in"} onSubmit={submit}>
      <Err msg={err} />
      <h2 className="formtitle"><LogIn aria-hidden size={24} /> {t("signIn")}</h2>
      <div className="muted formsub">{lang === "ta" ? "உங்கள் நிறுவனத்தின் பெயர், பயனர் ஐடி மற்றும் கடவுச்சொல்லை உள்ளிடவும்." : "Enter your company name, user ID and password."}</div>
      <label className="f withicon"><span>{t("company")}</span><span className="inwrap"><Building2 aria-hidden size={20} /><input name="company" autoComplete="organization" autoCapitalize="words" value={company} onChange={(e) => setCompany(e.target.value)} /></span></label>
      <label className="f withicon"><span>{t("userId")}</span><span className="inwrap"><UserRound aria-hidden size={20} /><input name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={userId} onChange={(e) => setUserId(e.target.value)} /></span></label>
      <label className="f withicon"><span>{t("pin")}</span><span className="inwrap"><Lock aria-hidden size={20} /><input name="password" type={show ? "text" : "password"} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /><button type="button" className="eye" aria-pressed={show} aria-label={show ? t("hidePwd") : t("showPwd")} onClick={() => setShow(!show)}>{show ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}</button></span></label>
      <button className="btn block big mt-1" type="submit" disabled={!company.trim() || !userId.trim() || !pw || busy}><LogIn aria-hidden /> {t("enter")}</button>
      <button type="button" className="linkbtn" onClick={() => setForgot(true)}>{lang === "ta" ? "கடவுச்சொல் மறந்துவிட்டதா?" : "Forgot password?"}</button>
      <div className="altlinks"><a href="/shop"><Store size={16} aria-hidden /> {lang === "ta" ? "கடைக்காரர் நுழைவு" : "Shop sign-in"}</a><a href="/#help"><HelpCircle size={16} aria-hidden /> {lang === "ta" ? "உதவி" : "Help"}</a><a href="/">← {t("backSite")}</a></div>
    </AuthFrame>
  );
}

function ChangePassword() {
  const t = useT(); const [o, setO] = useState(""); const [n, setN] = useState(""); const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState(false);
  const save = async (e: React.FormEvent) => { e.preventDefault(); setErr(null); setOk(false); try { await api.post("/api/auth/change-password", { old_password: o, new_password: n }); setOk(true); setO(""); setN(""); } catch (x) { setErr(x instanceof ApiErr ? x.message : t("saveFailed")); } };
  return (
    <form className="page" onSubmit={save}><Err msg={err} />{ok && <div className="okbox" role="status">{t("passwordChanged")}</div>}
      <div className="card"><h2><KeyRound aria-hidden size={22} /> {t("changePassword")}</h2>
        <label className="f">{t("oldPassword")}<input type="password" autoComplete="current-password" value={o} onChange={(e) => setO(e.target.value)} /></label>
        <label className="f">{t("newPassword")}<input type="password" autoComplete="new-password" value={n} onChange={(e) => setN(e.target.value)} /><span className="muted">{t("pwdHelp")}</span></label>
        <button className="btn go block mt-3" type="submit" disabled={!o || n.length < 6}>{t("save")}</button></div></form>
  );
}

function MustChange({ me, onDone }: { me: Me; onDone: () => void }) {
  const [lang] = useLang(); const ta = lang === "ta"; const [o, setO] = useState(""); const [n, setN] = useState(""); const [err, setErr] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => { e.preventDefault(); setErr(null); try { await api.post("/api/auth/change-password", { old_password: o, new_password: n }); onDone(); } catch (x) { setErr(x instanceof ApiErr ? x.message : "Error"); } };
  return (<div className="app"><Top title={me.business.name} sub={me.user.display_name} /><form className="page" onSubmit={save}><Err msg={err} />
    <div className="card"><h2><KeyRound aria-hidden size={22} /> {ta ? "உங்கள் சொந்த கடவுச்சொல்லை வைக்கவும்" : "Choose your own password"}</h2>
      <div className="muted">{ta ? "கொடுக்கப்பட்டது தற்காலிகம். புதியது குறைந்தது 6 எழுத்து." : "The one you were given is temporary. The new one needs at least 6 characters."}</div>
      <label className="f">{ta ? "தற்போதைய (தற்காலிக) கடவுச்சொல்" : "Temporary password"}<input type="password" autoComplete="current-password" value={o} onChange={(e) => setO(e.target.value)} /></label>
      <label className="f">{ta ? "புதிய கடவுச்சொல்" : "New password"}<input type="password" autoComplete="new-password" value={n} onChange={(e) => setN(e.target.value)} /></label>
      <button className="btn go block" type="submit" disabled={!o || n.length < 6}>{ta ? "சேமி" : "Save"}</button></div></form></div>);
}

type Tab = { hash: string; icon: typeof Store; label: string; show: boolean };

function Shell({ me, onOut }: { me: Me; onOut: () => void }) {
  const t = useT();
  const [lang] = useLang(); const ta = lang === "ta";
  const field = me.roles.some((r) => ["Salesman", "Delivery"].includes(r)) && !me.roles.includes("Owner");
  const landing = field ? "#/deliver" : "#/home";
  const [hash, setHash] = useState(location.hash || landing);
  useEffect(() => { const f = () => setHash(location.hash || landing); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, [landing]);
  const has = (p: string) => me.roles.includes("Owner") || me.permissions.includes(p);
  const simple = me.user.ui_mode === "Simple";
  const tabs: Tab[] = [
    { hash: "#/home", icon: Sparkles, label: t("homeTab"), show: has("report.view") && !field },
    { hash: "#/today", icon: Store, label: t("shops"), show: has("visit.read") },
    { hash: "#/handover", icon: HandCoins, label: t("handover"), show: has("handover.submit") },
    { hash: "#/day", icon: CalendarDays, label: t("day"), show: has("receipt.read_all") },
    { hash: "#/approvals", icon: ClipboardCheck, label: t("approvals"), show: has("handover.approve") || has("receipt.verify") },
    { hash: "#/purchase", icon: FileUp, label: t("purchaseTab"), show: has("stock.receive") },
    { hash: "#/documents", icon: FileText, label: ta ? "ஆவணம்" : "Docs", show: has("stock.receive") || has("receipt.create") },
    { hash: "#/stock", icon: Boxes, label: t("stock"), show: has("stock.read") },
    { hash: "#/orders", icon: ClipboardCheck, label: t("shopOrders"), show: has("order.confirm") || has("order.confirm_own") },
    { hash: "#/pack", icon: PackageCheck, label: t("pack"), show: has("order.pick") },
    { hash: "#/deliver", icon: Truck, label: t("deliver"), show: has("delivery.run") },
    { hash: "#/dues", icon: ReceiptIndianRupee, label: t("dues"), show: has("dues.read") && !field },
    { hash: "#/reports", icon: BarChart3, label: t("reports"), show: has("report.view") || has("report.own_only") },
    { hash: "#/staff", icon: Users, label: ta ? "பணியாளர் & அமைப்புகள்" : "Team & settings", show: has("user.manage") },
  ].filter((x) => x.show);
  const [more, setMore] = useState(false);
  const [search, setSearch] = useState("");
  const [finder, setFinder] = useState(false);
  const priority = field ? ["#/deliver","#/today","#/handover","#/reports"] : ["#/home","#/orders","#/today","#/pack","#/deliver","#/purchase","#/documents","#/stock","#/dues","#/day","#/handover","#/approvals","#/reports","#/staff"];
  tabs.sort((x,y)=>priority.indexOf(x.hash)-priority.indexOf(y.hash));
  const groups = [{label:ta?"விற்பனை & டெலிவரி":"Sales & delivery",links:["#/orders","#/today","#/pack","#/deliver"]},{label:ta?"கொள்முதல் & சரக்கு":"Purchase & stock",links:["#/purchase","#/documents","#/stock"]},{label:ta?"பணம் & கணக்கு":"Money & accounts",links:["#/dues","#/day","#/handover","#/approvals"]},{label:ta?"அறிக்கைகள் & அமைப்புகள்":"Reports & settings",links:["#/reports","#/staff"]}];
  useEffect(() => { setMore(false); setFinder(false); setSearch(""); window.scrollTo(0,0); }, [hash]);
  const cutoff = simple ? 3 : 4;
  const first = field ? "#/deliver" : tabs[0]?.hash ?? "#/home";
  const [, a, b] = hash.split("/");
  let body;
  if (a === "shop" && b) body = <Shop me={me} id={b} />;
  else if (a === "collect" && b) body = <Collect id={b} />;
  else if (a === "bill" && b) body = <Bill id={b} me={me} />;
  else if (a === "handover") body = <Handover meId={me.user.id} />;
  else if (a === "password") body = <ChangePassword />;
  else if (a === "purchase") body = <Purchase />;
  else if (a === "documents") body = <Documents />;
  else if (a === "stock") body = <Stock me={me} />;
  else if (a === "receive") body = <Receive />;
  else if (a === "order" && b) body = <OrderScreen id={b} />;
  else if (a === "home") body = <Home assistant={has("report.view")&&has("scope.all_beats")?<Assistant allowed={tabs.map(x=>x.hash)} />:undefined} />;
  else if (a === "product" && b) body = <ProductDetail id={b} />;
  else if (a === "orders") body = <NewOrders />;
  else if (a === "pack") body = <Pack me={me} />;
  else if (a === "deliver") body = <Deliver />;
  else if (a === "day") body = <Day />;
  else if (a === "approvals") body = <Approvals />;
  else if (a === "dues") body = <Dues />;
  else if (a === "staff") body = <Staff me={me} />;
  else if (a === "reports") body = <Reports />;
  else if (a === "today") body = <Shops me={me} />;
  else { go(first); body = null; }
  const active = tabs.find((x) => x.hash.slice(2) === a)?.hash;
  const parent = ({shop:"today",collect:"today",bill:"today",receive:"stock",product:"stock",order:"orders"} as Record<string,string>)[a??""];
  const pageName = tabs.find(x=>x.hash===hash || x.hash==="#/"+parent)?.label ?? (a==="password"?t("changePassword"):"");
  const title = me.business.name;
  const tourKey = `tour:${me.business.id}:${me.user.id}`;
  const [tour, setTour] = useState(() => { try { return !me.user.tour_seen && localStorage.getItem(tourKey) !== "done"; } catch { return false; } });
  const closeTour = () => { try { localStorage.setItem(tourKey, "done"); } catch { /* private window */ } setTour(false); void api.post("/api/me/tour").catch(()=>{}); };
  const profile = me.roles.includes("Owner") ? (ta ? "உரிமையாளர்" : "Owner") : field ? (ta ? "டெலிவரி பணியாளர்" : "Delivery person") : me.roles.every(r => r === "Auditor") ? (ta ? "தணிக்கை" : "Auditor") : (ta ? "அலுவலகம்" : "Office");
  const who = [lang === "ta" && me.user.display_name_ta ? me.user.display_name_ta : me.user.display_name, profile].join(" · ");
  const trial = me.roles.includes("Owner") && me.subscription?.status === "Trial" && me.subscription.trial_ends_at ? daysUntil(me.subscription.trial_ends_at) : null;
  return (
    <div className={`app portal ${simple ? "simple" : ""}`}>
      <Top title={title} sub={who} right={<Bell base="/api/inbox" />} menu={[
        { label: simple ? t("normalScreens") : t("bigScreens"), icon: Type, on: async () => { try { await api.put("/api/me/display", { ui_mode: simple ? "Standard" : "Simple" }); location.reload(); } catch { /* the switch can wait */ } } },
        { label: t("howItWorks"), icon: HelpCircle, on: () => setTour(true) },
        { label: t("changePassword"), icon: KeyRound, on: () => go("#/password") },
        { label: t("signOut"), icon: LogOut, on: async () => { try { await api.post("/api/auth/logout"); } catch { /* the session ends either way */ } onOut(); } },
      ]} />
      {tour && <Tour roles={me.roles} onDone={closeTour} />}
      <OfflineBar />
      {trial !== null && <div className="notice" role="status"><Sparkles size={20} aria-hidden />{trial >= 0 ? `${t("trial")} · ${trial} ${t("days")} ${t("left")}` : t("trialOver")}</div>}
      <div className="workspace-tools no-print"><div className="workspace-location"><span>{ta?"பணியிடம்":"Workspace"}</span><strong>{pageName}</strong></div><button className="workspace-find" onClick={()=>setFinder(!finder)} aria-expanded={finder} aria-controls="task-finder">{ta?"வேலை தேடு":"Find a task"} <MoreHorizontal size={20} aria-hidden /></button><button className="workspace-find" onClick={()=>go(first)}>{ta?"முகப்பு":"Home"}</button></div>
      {finder&&<div id="task-finder" className="workspace-finder no-print"><label className="f">{ta?"என்ன செய்ய வேண்டும்?":"What do you want to do?"}<input autoFocus value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Escape")setFinder(false);}} placeholder={ta?"பில், சரக்கு, வசூல்…":"Orders, stock, collections…"} aria-label={ta?"வேலை தேடு":"Search available tasks"}/></label>{groups.concat([{label:ta?"முகப்பு":"Home",links:["#/home"]}]).map(g=>{const matches=tabs.filter(x=>g.links.includes(x.hash)&&(!search||(`${x.label} ${x.hash} ${g.label}`).toLowerCase().includes(search.toLowerCase())));return matches.length>0&&<section key={g.label}><h3>{g.label}</h3>{matches.map(x=><button key={x.hash} onClick={()=>{setFinder(false);go(x.hash);}}>{x.label}</button>)}</section>;})}</div>}
      {body}
      {tabs.length > 1 && <nav className={`bar ${["collect", "bill", "receive", "order"].includes(a ?? "") ? "hide-m" : ""}`} aria-label="menu"><div>{tabs.map((x, i) => { const I = x.icon; const group = groups.find(g=>g.links[0]===x.hash || (g.links.includes(x.hash)&&!tabs.slice(0,i).some(y=>g.links.includes(y.hash)))); return <div key={x.hash} className={`nav-entry ${i>=cutoff?"nav-entry-hidden":""}`}>{group&&<span className="nav-group-title">{group.label}</span>}<button key={x.hash} className={`${active === x.hash || (a === "shop" && x.hash === "#/today") ? "on" : ""} ${i >= cutoff ? "m-hide" : ""}`} aria-current={active === x.hash ? "page" : undefined} onClick={() => { setMore(false); go(x.hash); }}><span className="ico"><I size={24} aria-hidden /></span><span className="t">{x.label}</span></button></div>; })}{tabs.length > cutoff && <button className="more-toggle" aria-expanded={more} aria-controls="more-navigation" onClick={() => setMore(!more)}><span className="ico"><MoreHorizontal size={24} aria-hidden /></span><span className="t">{ta ? "மேலும்" : "More"}</span></button>}</div></nav>}
      {more && <div className="nav-overflow" onClick={() => setMore(false)}><div id="more-navigation" className="nav-overflow-panel" role="dialog" aria-label={ta ? "மேலும்" : "More navigation"} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === "Escape") setMore(false); }}><button onClick={() => setMore(false)} autoFocus><X size={20} />{ta ? "மூடு" : "Close"}</button>{tabs.slice(cutoff).map(x => { const I = x.icon; return <button key={x.hash} className={active === x.hash ? "on" : ""} onClick={() => { setMore(false); go(x.hash); }}><I size={20} aria-hidden />{x.label}</button>; })}</div></div>}
    </div>
  );
}

function App() {
  const isApp = location.pathname === "/portal" || location.pathname.startsWith("/portal/");
  const isShop = location.pathname === "/shop" || location.pathname.startsWith("/shop/");
  const payToken = location.pathname.startsWith("/pay/") ? location.pathname.split("/")[2] : null;
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const load = useCallback(() => { api.get<Me>("/api/me").then(setMe).catch(() => setMe(null)); }, []);
  useEffect(() => { if (!payToken && isApp) load(); }, [load, payToken, isApp]);
  if (payToken) return <PayPage token={payToken} />;
  if (isShop) return <ShopPortal />;
  if (!isApp) return <Site />;
  if (me === undefined) return null;
  if (me?.user.must_change_password) return <MustChange me={me} onDone={() => { load(); }} />;
  return me ? <Shell me={me} onOut={() => { setMe(null); location.hash = ""; }} /> : <Login onDone={(m) => { setMe(m); location.hash = ""; }} />;
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
export { Coins };
