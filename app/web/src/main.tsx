import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ClipboardCheck, Coins, LogIn, LogOut, ReceiptIndianRupee, Store, Users, CalendarDays, HandCoins, Sparkles, Boxes, PackageCheck, Truck } from "lucide-react";
import "./style.css";
import { api, ApiErr, daysUntil, type Me } from "./api";
import { useT, useLang, setLang } from "./i18n";
import { Err, NumPad, OfflineBar, Top } from "./ui";
import { brand } from "./brand";
import { LogoMark, RouteArt } from "./Logo";
import { Bill, Collect, Handover, Shop, Shops, go } from "./field";
import { Approvals, Day, Dues, Staff } from "./office";
import { PayPage } from "./pay";
import { Site } from "./site";
import { Deliver, OrderScreen, Pack, Receive, Stock } from "./inventory";

function Login({ onDone }: { onDone: (m: Me) => void }) {
  const t = useT(); const [lang] = useLang();
  const [phone, setPhone] = useState(localStorage.getItem("phone") ?? ""); const [pin, setPin] = useState(""); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [choose, setChoose] = useState<{ id: string; name: string }[] | null>(null); const [stage, setStage] = useState<"phone" | "pin">(phone.length === 10 ? "pin" : "phone");
  const submit = async (tenant_id?: string) => {
    setBusy(true); setErr(null);
    try {
      const r = await api.post<any>("/api/auth/login", { phone, pin, tenant_id, device_label: navigator.userAgent.slice(0, 50), platform: "Web" });
      if (r.choose_business) { setChoose(r.choose_business); return; }
      localStorage.setItem("phone", phone); setLang(r.user.preferred_language === "en" ? "en" : "ta"); onDone(r);
    } catch (e) { setErr(e instanceof ApiErr ? (e.code === "locked" ? t("locked") : e.code === "bad_login" ? t("wrongLogin") : e.message) : t("saveFailed")); setPin(""); } finally { setBusy(false); }
  };
  return (
    <div className="app">
      <div className="hero">
        <button className="lang" aria-label="Language" onClick={() => setLang(lang === "ta" ? "en" : "ta")}>{lang === "ta" ? "EN" : "தமிழ்"}</button>
        <div className="brandrow"><LogoMark size={64} tile="#2B3CA8" /><div className="bname">{brand.name}<i>{brand.nameTa}</i><small>{brand.descriptor}</small></div></div>
        <div className="tag">{t("tagline")}</div>
        <RouteArt className="art" />
      </div>
      <div className="sheet">
        <Err msg={err} />
        {choose ? <><h2>{t("chooseBusiness")}</h2>{choose.map((c) => <button key={c.id} className="btn orders block" onClick={() => submit(c.id)}>{c.name}</button>)}</> :
          stage === "phone" ? <><h2>{t("phone")}</h2><div className="display">{phone || "—"}</div><NumPad value={phone} onChange={setPhone} max={10} />
            <button className="btn block" disabled={phone.length !== 10} onClick={() => setStage("pin")}>{t("next")}</button></> :
          <><div className="row"><div className="grow"><div className="muted">{t("phone")}</div><b className="num">{phone}</b></div><button className="btn ghost" onClick={() => { setStage("phone"); setPin(""); }}>{t("back")}</button></div>
            <h2>{t("pin")}</h2><div className="display" aria-live="polite">{"●".repeat(pin.length) || "—"}</div><NumPad value={pin} onChange={setPin} max={8} />
            <button className="btn block" disabled={pin.length < 4 || busy} onClick={() => submit()}><LogIn aria-hidden /> {t("enter")}</button></>}
        <a className="muted" style={{ display: "block", textAlign: "center", marginTop: 16, padding: 10 }} href="/">← {brand.name}</a>
      </div></div>
  );
}

type Tab = { hash: string; icon: typeof Store; label: string; show: boolean };

function Shell({ me, onOut }: { me: Me; onOut: () => void }) {
  const t = useT();
  const [hash, setHash] = useState(location.hash || "#/today");
  useEffect(() => { const f = () => setHash(location.hash || "#/today"); addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);
  const has = (p: string) => me.roles.includes("Owner") || me.permissions.includes(p);
  const simple = me.user.ui_mode === "Simple";
  const field = me.roles.some((r) => ["Salesman", "Delivery"].includes(r)) && !me.roles.includes("Owner");
  const tabs: Tab[] = [
    { hash: "#/today", icon: Store, label: t("shops"), show: has("visit.read") },
    { hash: "#/handover", icon: HandCoins, label: t("handover"), show: has("handover.submit") && field },
    { hash: "#/day", icon: CalendarDays, label: t("day"), show: has("receipt.read_all") },
    { hash: "#/approvals", icon: ClipboardCheck, label: t("approvals"), show: has("handover.approve") || has("receipt.verify") },
    { hash: "#/stock", icon: Boxes, label: t("stock"), show: has("stock.read") },
    { hash: "#/pack", icon: PackageCheck, label: t("pack"), show: has("order.pick") && !has("user.manage") },
    { hash: "#/deliver", icon: Truck, label: t("deliver"), show: has("delivery.run") && field },
    { hash: "#/dues", icon: ReceiptIndianRupee, label: t("dues"), show: has("dues.read") && !simple && !has("user.manage") },
    { hash: "#/staff", icon: Users, label: t("manage"), show: has("user.manage") },
  ].filter((x) => x.show);
  const first = field ? "#/today" : tabs[0]?.hash ?? "#/today";
  const [, a, b] = hash.split("/");
  let body;
  if (a === "shop" && b) body = <Shop me={me} id={b} />;
  else if (a === "collect" && b) body = <Collect id={b} />;
  else if (a === "bill" && b) body = <Bill id={b} />;
  else if (a === "handover") body = <Handover />;
  else if (a === "stock") body = <Stock me={me} />;
  else if (a === "receive") body = <Receive />;
  else if (a === "order" && b) body = <OrderScreen id={b} />;
  else if (a === "pack") body = <Pack />;
  else if (a === "deliver") body = <Deliver />;
  else if (a === "day") body = <Day />;
  else if (a === "approvals") body = <Approvals />;
  else if (a === "dues") body = <Dues />;
  else if (a === "staff") body = <Staff me={me} />;
  else if (a === "today") body = <Shops me={me} />;
  else { go(first); body = null; }
  const active = tabs.find((x) => x.hash.slice(2) === a)?.hash;
  const title = me.business.name;
  const [lang] = useLang();
  const who = [lang === "ta" && me.user.display_name_ta ? me.user.display_name_ta : me.user.display_name, me.roles.map((r) => t(("role" + r) as any)).join(", ")].join(" · ");
  const trial = me.roles.includes("Owner") && me.subscription?.status === "Trial" && me.subscription.trial_ends_at ? daysUntil(me.subscription.trial_ends_at) : null;
  return (
    <div className={`app ${simple ? "simple" : ""}`}>
      <Top title={title} sub={who} right={<button aria-label={t("signOut")} onClick={async () => { try { await api.post("/api/auth/logout"); } catch { /* already out */ } onOut(); }}><LogOut size={20} aria-hidden /></button>} />
      <OfflineBar />
      {trial !== null && <div className="notice" role="status"><Sparkles size={20} aria-hidden />{trial >= 0 ? `${t("trial")} · ${trial} ${t("days")} ${t("left")}` : t("trialOver")}</div>}
      {body}
      {tabs.length > 1 && !["collect", "bill", "receive", "order"].includes(a ?? "") && <nav className="bar" aria-label="menu"><div>{tabs.slice(0, simple ? 3 : 5).map((x) => { const I = x.icon; return <button key={x.hash} className={active === x.hash || (a === "shop" && x.hash === "#/today") ? "on" : ""} onClick={() => go(x.hash)}><span className="ico"><I size={24} aria-hidden /></span><span className="t">{x.label}</span></button>; })}</div></nav>}
    </div>
  );
}

function App() {
  const isApp = location.pathname === "/app" || location.pathname.startsWith("/app/");
  const payToken = location.pathname.startsWith("/pay/") ? location.pathname.split("/")[2] : null;
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const load = useCallback(() => { api.get<Me>("/api/me").then(setMe).catch(() => setMe(null)); }, []);
  useEffect(() => { if (!payToken && isApp) load(); }, [load, payToken, isApp]);
  if (payToken) return <PayPage token={payToken} />;
  if (!isApp) return <Site />;
  if (me === undefined) return null;
  return me ? <Shell me={me} onOut={() => { setMe(null); location.hash = ""; }} /> : <Login onDone={(m) => { setMe(m); location.hash = ""; }} />;
}
createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
export { Coins };
