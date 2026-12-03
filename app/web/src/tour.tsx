import { useState } from "react";
import { ArrowLeft, ArrowRight, Boxes, ClipboardCheck, Coins, FileUp, HandCoins, PackageCheck, ReceiptIndianRupee, Store, Truck, X, BarChart3, Bell, ShoppingBag } from "lucide-react";
import { useLang } from "./i18n";
import { LogoMark } from "./Logo";

type Slide = { icon: any; ta: [string, string]; en: [string, string] };
const WELCOME: Slide = { icon: Coins,
  ta: ["நாணயம் — உங்கள் வியாபாரம், ஒரே திரையில்", "சரக்கு வரவு, கடை ஆர்டர், பில், டெலிவரி, வசூல், கணக்கு — எல்லாம் இங்கே. கீழே உள்ள பட்டைகளை தொட்டு வேலையை தொடங்குங்கள்."],
  en: ["Naanayam — your whole business on one screen", "Goods in, shop orders, bills, delivery, collections and accounts, all in one place. Use the navigation or Find a task to start."] };
const BELL: Slide = { icon: Bell,
  ta: ["மேலே உள்ள மணி 🔔 — அறிவிப்புகள்", "புதிய ஆர்டர், கடை புகார், கடன் வரம்பு, காலாவதி எச்சரிக்கை — எல்லாம் மணியில் வரும். சிவப்பு எண் படிக்காதவை."],
  en: ["The bell at the top is your notifications", "New orders, shop complaints, credit limits and expiry warnings all arrive there. The red number is what you have not read."] };
const FLOW: Slide = { icon: ShoppingBag,
  ta: ["வேலையின் ஓட்டம்", "சப்ளையர் → உங்கள் நிறுவனம் → கடைகள். சப்ளையரிடம் ஆர்டர் → பில் பதிவேற்று → சரக்கு வரவு → கடை ஆர்டர் → பேக் & பில் → டெலிவரி → வசூல் → ஒப்படைப்பு."],
  en: ["How the work flows", "Supplier → your business → shops. Order from the supplier, upload his bill, take the goods in, then shop orders, pack and bill, deliver, collect, hand over the cash."] };
const ROLE: Record<string, Slide[]> = {
  Owner: [
    { icon: ClipboardCheck, ta: ["நிறுவன அமைப்பு", "பணியாளர் & அமைப்புகள் பகுதியில் உங்கள் விவரம், நிறுவன விவரம், புதிய பணியாளர் மற்றும் வழித்தடங்களை அமைக்கவும்."], en: ["Set up your business", "Open Team & settings to complete your owner profile, company details and employee onboarding. You can run everything yourself."] },
    { icon: BarChart3, ta: ["முகப்பு — இன்றைய நிலை", "இன்றைய விற்பனை, வசூல், மொத்த பாக்கி, கெடு தாண்டியது. கீழே உங்கள் முடிவுக்கு காத்திருப்பவை."], en: ["Home — where today stands", "Today's sales and collections, what shops owe, what is overdue, and everything waiting for your decision."] },
    { icon: ClipboardCheck, ta: ["ஒப்புதல்கள்", "பண ஒப்படைப்பு, UPI பணம், பொருள் திரும்பல் — நீங்கள் ஒப்புக்கொண்டால் மட்டுமே கணக்கில் ஏறும்."], en: ["Approvals", "Cash handovers, UPI payments and goods returned reach the books only after you approve them."] },
    { icon: ReceiptIndianRupee, ta: ["அறிக்கைகள்", "கடை, தெரு, சேல்ஸ்மேன், பொருள் வாரியாக விற்பனை; பாக்கி வயது; GST; காலாவதி. CSV-ஆக இறக்கலாம்."], en: ["Reports", "Sales by shop, route, salesman and product, dues by age, GST and expiry. Each one downloads as a CSV."] },
  ],
  Office: [
    { icon: FileUp, ta: ["கொள்முதல் — பில்/ஆர்டர் பதிவேற்று", "சப்ளையர் பில்லை PDF அல்லது படமாக பதிவேற்றுங்கள். தானாக படித்து வரவு படிவத்தை நிரப்பும். ஆர்டரில் நாள் முழுவதும் பொருள் சேர்க்கலாம்."], en: ["Buying — upload the bill or order", "Upload the supplier's bill as a PDF or a photo. It is read for you and fills the goods-in form. You can keep adding items to an order through the day."] },
    { icon: Boxes, ta: ["சரக்கு", "பொருளின் பெயரை தொட்டால் பேட்ச், காலாவதி, கொள்முதல் விலை, லாபம், நகர்வுகள் எல்லாம் தெரியும்."], en: ["Stock", "Tap a product name to see its batches, expiry, buying price, margin and every movement."] },
    { icon: PackageCheck, ta: ["ஆர்டர் → பேக் → பில்", "கடை கேட்ட ஆர்டரை உறுதி செய்து, பேக் செய்து பில் போடுங்கள். GST பில் அச்சிடலாம்."], en: ["Orders, packing and bills", "Confirm what a shop asked for, pack it and make the bill. The GST bill prints or saves as a PDF."] },
  ],
  Field: [
    { icon: Store, ta: ["இன்றைய கடைகள்", "உங்கள் தெருவில் உள்ள கடைகள் மட்டும். கடையை தொட்டு வசூல், பொருள் திரும்பல் செய்யலாம்."], en: ["Your shops today", "Only the shops on your route. Tap a shop to collect money or record returns."] },
    { icon: Truck, ta: ["டெலிவரி", "கொடுத்ததை பதிவு செய்யுங்கள். குறைவு அல்லது சேதம் இருந்தால் அதையும் சொல்லுங்கள் — உரிமையாளருக்கு தானாக போகும்."], en: ["Delivery", "Record what you handed over. If something was short or damaged, say so and it goes to the owner at once."] },
    { icon: HandCoins, ta: ["வசூல் & ஒப்படைப்பு", "ரொக்கம், UPI, செக் — எப்படி வாங்கினாலும் பதிவு. நாள் முடிவில் நோட்டு வாரியாக எண்ணி ஒப்படையுங்கள்."], en: ["Collections and handover", "Cash, UPI or cheque, record it as you take it. At the end of the day count the notes and hand the bag over."] },
  ],
  Auditor: [
    { icon: BarChart3, ta: ["பார்வைக்கு மட்டும்", "எல்லா அறிக்கைகளையும் படிக்கலாம், CSV இறக்கலாம். எதையும் மாற்ற முடியாது — அதுவே உங்கள் பாதுகாப்பு."], en: ["Read only", "You can read every report and download it as a CSV. Nothing can be changed, which is the point."] },
  ],
};

/** The short walk-through a person sees the first time they sign in, and whenever they tap the question mark. */
export function Tour({ roles, onDone }: { roles: string[]; onDone: () => void }) {
  const [lang] = useLang(); const ta = lang === "ta";
  const group = roles.includes("Owner") ? "Owner" : roles.some((r) => ["Salesman", "Delivery"].includes(r)) ? "Field" : roles.includes("Auditor") && roles.length === 1 ? "Auditor" : "Office";
  const slides = [WELCOME, FLOW, BELL, ...(ROLE[group] ?? [])];
  const [i, setI] = useState(0); const s = slides[i]!; const I = s.icon;
  const [head, body] = ta ? s.ta : s.en;
  return (
    <div className="tourshade" role="dialog" aria-modal="true" aria-label={ta ? "அறிமுகம்" : "Welcome"}>
      <div className="tourcard"><div className="tour-count">{i+1} / {slides.length}</div><div className="tour-progress"><span style={{width: `${(i+1)/slides.length*100}%`}}/></div><div key={i} className="tour-slide">
        <button className="tourx" aria-label={ta ? "மூடு" : "Close"} onClick={onDone} autoFocus><X size={22} aria-hidden /></button>
        {i === 0 ? <LogoMark size={76} /> : <div className="tourIcon"><I size={44} aria-hidden /></div>}
        <h2>{head}</h2>
        <p>{body}</p>
        </div><div className="tourdots">{slides.map((_, k) => <span key={k} className={k === i ? "on" : ""} />)}</div>
        <div className="row" style={{ gap: 10 }}>
          {i > 0 && <button className="btn ghost grow" onClick={() => setI(i - 1)}><ArrowLeft size={20} aria-hidden /> {ta ? "முன்" : "Back"}</button>}
          {i < slides.length - 1
            ? <button className="btn go grow" onClick={() => setI(i + 1)}>{ta ? "அடுத்து" : "Next"} <ArrowRight size={20} aria-hidden /></button>
            : <button className="btn go grow" onClick={onDone}>{ta ? "தொடங்கலாம்" : "Let's start"}</button>}
        </div>
        {i < slides.length - 1 && <button className="linkbtn" style={{ marginTop: 10 }} onClick={onDone}>{ta ? "தவிர்" : "Skip"}</button>}
      </div>
    </div>
  );
}
