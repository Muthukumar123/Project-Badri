import { useLang } from "./i18n";
import type { ReactNode } from "react";

// Help guide shown on the public website at /#help. It describes only what the portal does today.
type L = { ta: string; en: string };
const FLOWS: { id: string; title: L; steps: L[]; example?: L }[] = [
  { id: "receive", title: { ta: "சரக்கு வருகை: வாங்கும் பில் முதல் இருப்பு வரை", en: "Goods in: from supplier invoice to stock" },
    steps: [
      { ta: "அலுவலகம் 'சரக்கு பெறுதல்' திரையில் சப்ளையர், பில் எண், தேதியைப் பதிவு செய்கிறது.", en: "Office opens Receive goods and enters the supplier, invoice number and date." },
      { ta: "ஒவ்வொரு பொருளுக்கும் எண்ணிக்கை, விலை, பேட்ச், காலாவதி தேதி சேர்க்கப்படும்.", en: "For every product: quantity, cost, batch and expiry date." },
      { ta: "சேமித்ததும் இருப்பு உயரும்; சப்ளையருக்கு தர வேண்டிய தொகை (payable) உருவாகும்; சேதம்/குறை இருந்தால் சப்ளையர் கோரிக்கை பதிவாகும்.", en: "On save, stock goes up, a payable to the supplier is created, and any short or damaged goods become a supplier claim." },
    ],
    example: { ta: "எ.கா: 100 பெட்டி பிஸ்கட், பேட்ச் B12, காலாவதி மார்ச் 2027 → இருப்பு 100.", en: "Example: 100 cartons of biscuits, batch B12, expiry March 2027 → stock shows 100." } },
  { id: "order", title: { ta: "ஆர்டர்: கடைக்காரர் ஆர்டர் முதல் பில் வரை", en: "Order: from shop order to bill" },
    steps: [
      { ta: "விற்பனையாளர் கடைக்குச் சென்று கடையின் திரையில் 'ஆர்டர்' அழுத்தி பொருட்களைச் சேர்ப்பார்.", en: "The salesman opens the shop and taps Order, then adds products." },
      { ta: "இருப்பு குறைவாக இருந்தால், உள்ளது மட்டும் பழைய பேட்ச் முதலில் ஒதுக்கப்படும்; மீதி அடுத்த டெலிவரிக்கு காத்திருக்கும்.", en: "If stock is short, what exists is set aside oldest batch first; the rest waits for the next delivery." },
      { ta: "பேக்கர் 'பேக்' திரையில் பொருட்களை எடுத்து முடித்ததும் GST பில் உருவாகும்.", en: "When the packer finishes on the Pack screen, the GST bill is made." },
    ],
    example: { ta: "எ.கா: கடை 20 கேட்டது, இருப்பு 12 → 12 பில் ஆகும், 8 காத்திருக்கும்.", en: "Example: shop wants 20, stock is 12 → 12 are billed, 8 wait." } },
  { id: "deliver", title: { ta: "டெலிவரி மற்றும் வசூல் தாள்", en: "Delivery and collection sheets" },
    steps: [
      { ta: "'டெலிவரி' திரையில் 'Delivery sheet' அல்லது 'Collection sheet' அழுத்தி அச்சிடலாம். கிராமம் வாரியாக கடைகள் இருக்கும்.", en: "On the Deliver screen, tap Delivery sheet or Collection sheet to print. Shops are grouped by village." },
      { ta: "தாளில் கொடுத்தது, குறைவு, சேதம், பணம்/UPI எழுதலாம்.", en: "Write delivered, short, damaged and cash/UPI on the paper in the van." },
      { ta: "அன்றே அதே திரைகளில் பதிவு செய்தால் தாள் வேலை முடிந்தது. குறைவு/சேதம் இருப்பில் திரும்பி, உரிமையாளர் ஒப்புதலுக்கு கடன் குறிப்பு உருவாகும்.", en: "Type the same numbers into the screens that day. Shorts and damage go back to stock and a credit note waits for the owner to approve." },
    ],
    example: { ta: "வசூல் தாளில் உள்ள தொகை = கடை இன்னும் தர வேண்டியது (பழைய பாக்கி உட்பட).", en: "The amount on the collection sheet is what the shop still owes, old dues included." } },
  { id: "money", title: { ta: "பணம்: வசூல், UPI, ஒப்படைப்பு", en: "Money: collection, UPI, handover" },
    steps: [
      { ta: "பணம், UPI, காசோலை எதுவானாலும் கடையின் திரையில் பதிவு செய்யலாம்.", en: "Record cash, UPI or cheque on the shop screen." },
      { ta: "நாள் முடிவில் விற்பனையாளர் பணத்தை உரிமையாளரிடம் ஒப்படைத்து பதிவு செய்கிறார்; குறை இருந்தால் தெரியும்.", en: "At day end the salesman hands the cash to the owner and records it; any shortage shows." },
    ] },
  { id: "reports", title: { ta: "உரிமையாளர் பார்வை", en: "Owner view" },
    steps: [
      { ta: "'நாள்' திரையில் அன்றைய கடைகள், பணம் வகை, நிலை வாரியாக மொத்தம் தெரியும்.", en: "The Day screen shows every shop with totals by money type and status." },
      { ta: "'பாக்கி' திரையில் யார் எவ்வளவு தர வேண்டும் என்பது தெரியும். இருப்பு திரையில் பொருள் வாரியாக இருப்பு தெரியும்.", en: "Dues shows who owes how much; Stock shows quantity by product." },
      { ta: "இன்னும் உருவாக்கப்படாதவை: விரிவான அறிக்கைகள், காலாவதி எச்சரிக்கை, சப்ளையர் பில் OCR.", en: "Not built yet: the full report set, expiry alerts and supplier invoice OCR." },
    ] },
];
const TIPS: L[] = [
  { ta: "உள்ளே வர: நிறுவனப் பெயர், பயனர் ஐடி, கடவுச்சொல். முதல் முறை உள்ளே வந்ததும் கடவுச்சொல்லை மாற்றுங்கள் (மேலே சாவி படம்).", en: "To sign in: company name, user ID and password. Change the password after the first sign-in (key icon at the top)." },
  { ta: "ஊழியர்கள் மூன்று குழுக்கள்: அலுவலகம், களப் பணி, தணிக்கை. உரிமையாளர் ஒவ்வொருவரையும் ஒரு குழுவில் சேர்க்கிறார்; ஒவ்வொரு குழுவுக்கும் அதன் திரைகள் மட்டும் தெரியும்.", en: "Staff are in three groups: Office, Field and Auditor. The owner puts each person in one group, and each group sees only its own screens." },
  { ta: "தொலைபேசி, கணினி எதிலும் இதே இணையதளம் வேலை செய்யும்; தனி ஆப் இல்லை.", en: "The same website works on phone and computer. There is no separate app." },
  { ta: "WhatsApp / மின்னஞ்சல் அறிவிப்புகள் சேவை சாவிகள் சேர்த்த பிறகே அனுப்பப்படும்.", en: "WhatsApp and email notices are sent only after the provider keys are added." },
];

export function Help({ heading }: { heading: ReactNode }) {
  const [lang] = useLang();
  return <section id="help" className="ws-wrap" style={{ paddingTop: 44, paddingBottom: 44 }}>
    {heading}
    <div className="ws-help">
      {FLOWS.map((f) => <details key={f.id} className="ws-card" open={f.id === "receive"}><summary><b>{f.title[lang]}</b></summary>
        <ol>{f.steps.map((s, i) => <li key={i}>{s[lang]}</li>)}</ol>{f.example && <p className="ws-eg">{f.example[lang]}</p>}</details>)}
      <div className="ws-card"><b>{lang === "ta" ? "குறிப்புகள்" : "Tips"}</b><ul>{TIPS.map((t, i) => <li key={i}>{t[lang]}</li>)}</ul></div>
    </div></section>;
}
