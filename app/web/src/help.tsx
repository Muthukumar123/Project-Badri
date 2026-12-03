import { useLang } from "./i18n";
import type { ReactNode } from "react";

// Help guide shown on the public website at /#help. It describes only what the portal does today.
type L = { ta: string; en: string };
const FLOWS: { id: string; title: L; steps: L[]; example?: L }[] = [
  { id: "receive", title: { ta: "சரக்கு வரவு: சப்ளையர் பில் → AI படிப்பு → இருப்பு", en: "Goods in: supplier bill → AI read → stock" },
    steps: [
      { ta: "சப்ளையர் பில்லை போட்டோ எடுத்து 'ஆவணங்கள்' திரையில் பதிவேற்றுங்கள். AI (Azure OCR) தானாகப் படிக்கும் — சப்ளையர் பெயர், GSTIN, பொருட்கள், எண்ணிக்கை, விலை, GST.", en: "Photograph the supplier bill and upload on the Documents screen. AI (Azure OCR) reads it — supplier name, GSTIN, items, quantities, prices, GST." },
      { ta: "AI படித்ததைச் சரிபார்க்கவும் — தவறு இருந்தால் திருத்தவும். 'ஒப்புக்கொள்' அழுத்தவும்.", en: "Review the AI output — correct mistakes. Tap Approve." },
      { ta: "ஒப்புக்கொண்டதும் சரக்கு பதிவு (Goods receipt) தானாக உருவாகும் — ஒவ்வொரு பொருளுக்கும் பேட்ச் எண், காலாவதி தேதி, பெட்டி எண்ணிக்கை.", en: "On approval a Goods receipt is created — each item with batch, expiry date and carton count." },
      { ta: "இருப்பு உயரும். சப்ளையருக்கு தர வேண்டிய தொகை (payable) பதிவாகும். காலாவதியான பேட்ச்கள் தானாகத் தடைப்படும்.", en: "Stock goes up. Supplier payable is recorded. Expired batches are automatically blocked from sale." },
    ],
    example: { ta: "எ.கா: 100 பெட்டி பிஸ்கட், பேட்ச் B12, காலாவதி மார்ச் 2027 → இருப்பு 100. AI பில்லிலிருந்து இவை எல்லாம் படிக்கும்.", en: "Example: 100 cartons of biscuits, batch B12, expiry March 2027 → stock shows 100. AI reads all this from the bill." } },
  { id: "purchase", title: { ta: "கொள்முதல் ஆர்டர் (PO)", en: "Purchase orders (PO)" },
    steps: [
      { ta: "சப்ளையரைத் தேர்ந்தெடுத்து 'புதிய PO' உருவாக்கவும். பொருட்கள், எண்ணிக்கை சேர்க்கவும்.", en: "Select a supplier and create a New PO. Add products and quantities." },
      { ta: "நாள் முழுவதும் அதே PO-வில் வரிகள் சேர்க்கலாம். 'அனுப்பு' (Sent) ஆனதும் பூட்டப்படும்.", en: "Add more lines to the same PO through the day. It locks once marked Sent." },
      { ta: "சரக்கு வந்ததும் PO-வுடன் ஒப்பிட்டு பார்க்கலாம்.", en: "When goods arrive, compare against the PO." },
    ] },
  { id: "order", title: { ta: "ஆர்டர் → பேக் → GST பில்", en: "Order → pack → GST bill" },
    steps: [
      { ta: "விற்பனையாளர், அலுவலகம் அல்லது கடையே (Shop portal) ஆர்டர் செய்யலாம்.", en: "Salesman, office or the shop itself (Shop portal) can place an order." },
      { ta: "இருப்பு குறைவாக இருந்தால் உள்ளது மட்டும் பழைய பேட்ச் முதலில் ஒதுக்கப்படும்; மீதி காத்திருக்கும்.", en: "If stock is short, available quantity is set aside oldest batch first; the rest waits." },
      { ta: "கடன் வரம்பு தாண்டினால் பில் தடைப்படும் — உரிமையாளர் காரணம் கொடுத்தால் மட்டுமே மேலே போகும்.", en: "If the credit limit is exceeded, billing is blocked — only the owner can override with a reason." },
      { ta: "பேக்கர் 'பேக்' திரையில் பொருட்களை எடுத்து முடித்ததும் GST பில் உருவாகும் — CGST/SGST தனித்தனி. PDF-ல் அச்சிடலாம்.", en: "When the packer finishes on the Pack screen, the GST bill is generated — CGST/SGST split line by line. Print as PDF." },
    ],
    example: { ta: "எ.கா: கடை 20 கேட்டது, இருப்பு 12 → 12 பில் ஆகும், 8 காத்திருக்கும்.", en: "Example: shop wants 20, stock is 12 → 12 are billed, 8 wait." } },
  { id: "deliver", title: { ta: "டெலிவரி + வசூல் + தாள் போட்டோ", en: "Delivery + collection + sheet photo" },
    steps: [
      { ta: "டெலிவரி ஆள் கடைக்குச் சரக்கு கொடுத்ததும் 'டெலிவரி' திரையில் பதிவு — முழு / பகுதி / தோல்வி.", en: "Delivery person records on the Delivery screen — full / partial / failed." },
      { ta: "குறைவு அல்லது சேதம் இருந்தால் கிரெடிட் நோட் தயாராகி உரிமையாளர் ஒப்புதலுக்கு வரும்.", en: "Shorts or damage create a credit note waiting for owner approval." },
      { ta: "பணம் வாங்கினால் உடனே ரசீது — ரொக்கம் / UPI / காசோலை. பகுதி பணமும் பதிவாகும்.", en: "If money is collected, an instant receipt — cash / UPI / cheque. Part payments work." },
      { ta: "காகித வசூல் தாளை போட்டோ எடுத்து 'ஆவணங்கள்' திரையில் பதிவேற்றினால், AI கடை, பில் எண், தொகை படிக்கும். ஒரு நாளில் இரண்டு தாள்கள் சேரும்.", en: "Photograph the paper collection sheet and upload on Documents — AI reads shop, bill number and amount. Two sheets for one day add up." },
    ],
    example: { ta: "வசூல் தாளில் உள்ள தொகை = கடை இன்னும் தர வேண்டியது (பழைய பாக்கி உட்பட).", en: "The amount on the collection sheet is what the shop still owes, old dues included." } },
  { id: "money", title: { ta: "பணம்: வசூல் → ஒப்படைப்பு → ஒப்புதல்", en: "Money: collection → handover → approval" },
    steps: [
      { ta: "வசூல் — ரொக்கம், UPI, காசோலை எதுவானாலும் கடையின் திரையில் பதிவு. UPI QR / பே லிங்க் மூலமும் வாங்கலாம் — பணம் நேராக உங்கள் வங்கிக்கே.", en: "Collection — record cash, UPI or cheque on the shop screen. UPI QR / pay link sends money straight to your bank." },
      { ta: "நாள் முடிவில் விற்பனையாளர் நோட்டு வாரியாக எண்ணி பணத்தை உரிமையாளரிடம் ஒப்படைக்கிறார்.", en: "At day end the salesman counts notes by denomination and hands the cash to the owner." },
      { ta: "வித்தியாசம் இருந்தால் காரணம் எழுத வேண்டும். உரிமையாளர் ஒப்புக்கொண்டால் / நிராகரித்தால் பதிவு.", en: "Any shortage needs a written reason. The owner approves or rejects with a record." },
      { ta: "காசோலை வங்கியில் போனதும் 'cleared' / 'bounced' என்று குறிக்கலாம்.", en: "Cheques can be marked cleared or bounced after banking." },
    ] },
  { id: "returns", title: { ta: "திருப்பி + கிரெடிட் நோட்", en: "Returns + credit notes" },
    steps: [
      { ta: "சேதம், காலாவதி, தவறான பொருள், விற்காதது — எந்த காரணத்துக்கும் திருப்பி வரலாம்.", en: "Damage, expiry, wrong item, unsold — returns for any reason." },
      { ta: "நல்ல நிலையில் உள்ள சரக்கு தானாக இருப்புக்குத் திரும்பும்.", en: "Goods in good condition return to stock automatically." },
      { ta: "கிரெடிட் நோட் உருவாகி உரிமையாளர் ஒப்புதலுக்கு வரும் — ஒப்புக்கொண்டால் கடையின் பாக்கி குறையும்.", en: "Credit note is created for owner approval — once approved, the shop's dues decrease." },
    ] },
  { id: "reports", title: { ta: "உரிமையாளர்: டாஷ்போர்ட் + அறிக்கைகள்", en: "Owner: dashboard + reports" },
    steps: [
      { ta: "டாஷ்போர்ட் — இன்றைய விற்பனை, வசூல், பாக்கி, நிலுவை ஆர்டர்கள், காலாவதி ஆகும் சரக்கு ஒரே பார்வையில்.", en: "Dashboard — today's sales, collections, dues, pending orders, expiring stock at a glance." },
      { ta: "'பாக்கி' திரையில் யார் எவ்வளவு தர வேண்டும், எத்தனை நாள் தாமதம்.", en: "Dues screen shows who owes what and how many days overdue." },
      { ta: "அறிக்கைகள் — விற்பனை, வசூல், சரக்கு நகர்வு, சப்ளையர் கணக்கு, வயதான பாக்கி (aging), ஊழியர் செயல்திறன்.", en: "Reports — sales, collections, stock movement, supplier ledger, aging, staff performance." },
      { ta: "தணிக்கை வரலாறு — யார், எப்போது, என்ன மாற்றினார்கள் எல்லாம் பதிவு.", en: "Audit trail — who changed what and when, everything recorded." },
      { ta: "தினசரி காப்பு நகல் (backup) தானாக நடக்கும்.", en: "Daily automatic backup runs automatically." },
    ] },
  { id: "shop", title: { ta: "கடைக்காரர் போர்டல் (Shop portal)", en: "Shop self-service portal" },
    steps: [
      { ta: "கடைக்காரர் தன் மொபைல் எண் + PIN-ல் /shop என்ற முகவரியில் உள்நுழையலாம்.", en: "Retailer signs in at /shop with mobile number + PIN." },
      { ta: "பாக்கி பார்க்கலாம், பழைய பில்கள் PDF-ல் பார்க்கலாம்.", en: "View dues and past invoices as PDF." },
      { ta: "நேரடியாக ஆர்டர் செய்யலாம், பழைய ஆர்டரை மீண்டும் செய்யலாம்.", en: "Place orders directly, repeat past orders." },
      { ta: "சரக்கு / பணம் உறுதிப்படுத்தலாம் (ஆம் / இல்லை).", en: "Confirm delivery and payment (yes / no)." },
    ] },
];
const TIPS: L[] = [
  { ta: "உள்ளே வர: நிறுவனப் பெயர், பயனர் ஐடி, கடவுச்சொல். முதல் முறை உள்ளே வந்ததும் கடவுச்சொல்லை மாற்றுங்கள் (மேலே சாவி படம்).", en: "To sign in: company name, user ID and password. Change the password after the first sign-in (key icon at the top)." },
  { ta: "களப் ஊழியர்கள் (விற்பனை, டெலிவரி, பேக்கர்) 6-இலக்க PIN பயன்படுத்துவார்கள் — எளிய பயன்முறை. அலுவலக ஊழியர்கள் நிலையான கடவுச்சொல்.", en: "Field staff (sales, delivery, packer) use a 6-digit PIN — Simple mode. Office staff use a standard password." },
  { ta: "ஊழியர்கள் மூன்று குழுக்கள்: அலுவலகம் (மேலாளர், கணக்கு, காசாளர், கொள்முதல், கிடங்கு, பேக்கர்), களப் பணி (விற்பனை, டெலிவரி), தணிக்கை.", en: "Staff in three groups: Office (manager, accounts, cashier, purchase, warehouse, packer), Field (salesman, delivery), Auditor." },
  { ta: "தொலைபேசி, கணினி எதிலும் இதே இணையதளம் வேலை செய்யும்; தனி ஆப் இல்லை.", en: "The same website works on phone and computer. There is no separate app." },
  { ta: "மின்னஞ்சல் அறிவிப்புகள் உள்ளன. WhatsApp Meta API இணைப்புக்குப் பிறகு வரும்.", en: "Email notifications are live. WhatsApp comes after Meta API integration." },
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
