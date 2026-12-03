import { useEffect, useState } from "react";
import { CheckCircle2, Smartphone } from "lucide-react";
import { api, ApiErr, rupees } from "./api";
import { useT, useLang, setLang } from "./i18n";
import { brand } from "./brand";
import { LogoMark } from "./Logo";
import { Err, Loading } from "./ui";

interface PayInfo { status: "Open" | "Claimed" | "Expired" | "Cancelled"; business: string; shop: string; amount_paise: number; upi_uri: string | null; svg: string | null }

/** The page a shop opens from the WhatsApp link. No sign-in: the link itself is the key, and it works for one amount only. */
export function PayPage({ token }: { token: string }) {
  const t = useT(); const [lang] = useLang();
  const [info, setInfo] = useState<PayInfo | null>(null); const [err, setErr] = useState<string | null>(null);
  const [utr, setUtr] = useState(""); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  useEffect(() => { api.get<PayInfo>(`/api/public/pay/${encodeURIComponent(token)}`).then(setInfo).catch((e) => setErr(e instanceof ApiErr ? e.message : "Error")); }, [token]);
  const claim = async () => {
    setBusy(true); setErr(null);
    try { await api.post(`/api/public/pay/${encodeURIComponent(token)}/claim`, { utr }); setDone(true); }
    catch (e) { setErr(e instanceof ApiErr ? e.message : "Error"); } finally { setBusy(false); }
  };
  const closed = info && (info.status === "Expired" ? t("linkExpired") : info.status !== "Open" ? t("linkUsed") : null);
  return (
    <div className="app">
      <div className="hero">
        <button className="lang" aria-label="Language" onClick={() => setLang(lang === "ta" ? "en" : "ta")}>{lang === "ta" ? "EN" : "தமிழ்"}</button>
        <div className="brandrow"><LogoMark size={56} tile="#1E3A8A" /><div className="bname">{info?.business ?? brand.name}<small style={{ letterSpacing: 0, textTransform: "none" }}>{brand.name} · {brand.nameTa}</small></div></div>
      </div>
      <div className="sheet">
        <Err msg={err} />{!info && !err && <Loading />}
        {info && <div className="card" style={{ textAlign: "center" }}><div className="muted">{info.shop}</div><div className="muted">{t("amountToPay")}</div><div className="num" style={{ fontSize: 44 }}>{rupees(info.amount_paise)}</div></div>}
        {closed && <div className="err" role="alert">{closed}</div>}
        {done && <div className="okbox" style={{ textAlign: "center", fontSize: 22 }}><CheckCircle2 size={48} aria-hidden /><div>{t("paidThanks")}</div></div>}
        {info?.status === "Open" && !done && <>
          <a className="btn go block" href={info.upi_uri!} style={{ textDecoration: "none" }}><Smartphone aria-hidden /> {t("payWithUpi")}</a>
          {info.svg && <div className="card" style={{ textAlign: "center" }}><div className="muted">{t("scanToPay")}</div><div style={{ width: 220, margin: "8px auto", background: "#fff" }} dangerouslySetInnerHTML={{ __html: info.svg }} /></div>}
          <label className="f">{t("afterPay")}<input inputMode="numeric" value={utr} onChange={(e) => setUtr(e.target.value.replace(/\W/g, ""))} /></label>
          <button className="btn block" disabled={busy || utr.length < 6} onClick={claim}><CheckCircle2 aria-hidden /> {t("iPaid")}</button></>}
      </div>
    </div>
  );
}
