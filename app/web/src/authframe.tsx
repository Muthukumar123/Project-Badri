import type { FormEventHandler, ReactNode } from "react";
import { Boxes, HandCoins, Languages, LineChart, ShieldCheck, Truck } from "lucide-react";
import { useLang, setLang } from "./i18n";
import { brand } from "./brand";
import { LogoMark, RouteArt } from "./Logo";

type L = { ta: string; en: string };
const HEAD: L = { ta: "உங்கள் வியாபாரம், ஒரே திரையில்", en: "Your distribution business, on one screen" };
const SUB: L = { ta: "வசூல், சரக்கு, டெலிவரி, கணக்கு. தமிழ்நாட்டு வியாபாரிகளுக்காக.", en: "Collections, stock, delivery and accounts, built for traders in Tamil Nadu." };
const FEATURES: { icon: typeof Truck; t: L }[] = [
  { icon: HandCoins, t: { ta: "கடையிலேயே வசூல்: ரொக்கம், UPI, செக்", en: "Collect at the shop: cash, UPI, cheque" } },
  { icon: Boxes, t: { ta: "சரக்கு வரவு முதல் பில் வரை, பழையது முதலில்", en: "Stock in to bill out, oldest first" } },
  { icon: Truck, t: { ta: "டெலிவரி ஷீட், குறை/சேதம், கையொப்பம்", en: "Delivery sheets, shorts and damage, shop sign-off" } },
  { icon: LineChart, t: { ta: "உரிமையாளருக்கு அறிக்கைகள் மற்றும் எச்சரிக்கைகள்", en: "Reports and alerts for the owner" } },
];

/** The frame every sign-in page shares: the brand and what the product does on one side, the form on the other. On a phone the brand is a short banner above the form. */
export function AuthFrame({ label, onSubmit, children }: { label: string; onSubmit?: FormEventHandler<HTMLFormElement>; children: ReactNode }) {
  const [lang] = useLang(); const ta = lang === "ta"; const k = ta ? "ta" : "en";
  return (
    <div className="app login">
      <div className="hero">
        <div className="coins" aria-hidden />
        <button className="lang" aria-label="Language" onClick={() => setLang(ta ? "en" : "ta")}><Languages size={16} aria-hidden /> {ta ? "EN" : "தமிழ்"}</button>
        <div className="brandrow"><span className="logoglow"><LogoMark size={68} tile="#4A2300" /></span><div className="bname">{brand.name}<i>{brand.nameTa}</i><small>{label}</small></div></div>
        <h2 className="headline">{HEAD[k]}</h2>
        <p className="tag">{SUB[k]}</p>
        <ul className="feats">{FEATURES.map((f) => { const I = f.icon; return <li key={f.t.en}><span><I size={20} aria-hidden /></span>{f.t[k]}</li>; })}</ul>
        <div className="trust"><ShieldCheck size={18} aria-hidden /> {ta ? "ஒவ்வொரு வியாபாரியின் தரவும் தனியாக, பாதுகாப்பாக" : "Every business's data is kept separate and private"}</div>
        <RouteArt className="art" />
      </div>
      {onSubmit ? <form className="sheet" onSubmit={onSubmit}>{children}</form> : <div className="sheet">{children}</div>}
    </div>
  );
}
