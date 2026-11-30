import { ArrowRight, Boxes, Building2, Camera, ClipboardCheck, ClipboardList, FileText, HandCoins, Languages, LineChart, MessageCircle, PackageCheck, QrCode, ReceiptIndianRupee, RotateCcw, ScanLine, ShieldCheck, Smartphone, Store, Truck, Users, Wallet } from "lucide-react";
import { useLang, setLang } from "./i18n";
import { brand } from "./brand";
import { LogoMark } from "./Logo";
import { Help } from "./help";
import "./site.css";

// The public website. It opens with the features; the private portal (company name, user ID, password) lives at /portal.
type L = { ta: string; en: string };
const FEATURES: { icon: typeof Store; title: L; text: L }[] = [
  // --- Purchasing & Stock ---
  { icon: ScanLine, title: { ta: "AI பில் படிப்பான்", en: "AI invoice reader (OCR)" }, text: { ta: "சப்ளையர் பில்லை போட்டோ எடுத்தால் AI தானாகப் படிக்கும் — சப்ளையர் பெயர், GSTIN, பொருட்கள், எண்ணிக்கை, விலை, GST எல்லாம். திருத்தலாம், ஒப்புக்கொள்ளலாம்.", en: "Photograph a supplier invoice; AI reads supplier name, GSTIN, items, quantities, prices and GST. Review, correct and approve." } },
  { icon: Boxes, title: { ta: "சரக்கு வரவு, பேட்ச், காலாவதி", en: "Goods receipt, batches, expiry" }, text: { ta: "OCR பில்லிலிருந்து நேரடியாக சரக்கு பதிவு. ஒவ்வொரு பெட்டிக்கும் பேட்ச் எண், காலாவதி தேதி. காலாவதியான சரக்கு தானாகத் தடைப்படும்.", en: "Goods receipt created from the OCR bill directly. Each carton gets batch and expiry. Expired stock is automatically blocked from sale." } },
  { icon: FileText, title: { ta: "கொள்முதல் ஆர்டர் (PO)", en: "Purchase orders" }, text: { ta: "சப்ளையருக்கு PO எழுதலாம். காலையில் 50 பேஸ்ட் ஆர்டர் செய்து, மதியம் அதே PO-வில் 20 சோப் சேர்க்கலாம். Sent ஆனதும் பூட்டப்படும்.", en: "Create purchase orders for suppliers. Add more lines to the same PO through the day. Once sent, it locks." } },
  // --- Sales & Billing ---
  { icon: ClipboardList, title: { ta: "கடை வாரியாக ஆர்டர்", en: "Orders, shop by shop" }, text: { ta: "விற்பனையாளர், அலுவலகம், கடையே ஆர்டர் செய்யலாம். இருப்பு இல்லாததைக் காத்திருக்கும்; புதிய சரக்கு வந்ததும் பழைய ஆர்டருக்கே முதலில்.", en: "Salesman, office or the shop itself can order. Out-of-stock items wait; new goods go to the oldest order first." } },
  { icon: PackageCheck, title: { ta: "பேக் + GST பில்", en: "Pack + GST bill" }, text: { ta: "ஒரே தட்டில் பேக் முடிந்து GST பில் தயார் — CGST/SGST தனித்தனி, பொருள் வாரியாக. PDF-ல் அச்சிடலாம்.", en: "Pack and generate a GST invoice in one tap — CGST/SGST split line by line. Print or save as PDF." } },
  { icon: Building2, title: { ta: "வணிக விவரங்கள் பில்லில்", en: "Business details on the bill" }, text: { ta: "நிறுவனப் பெயர், GSTIN, முகவரி, வங்கி விவரங்கள் — அனைத்தும் பில்லில் அச்சாகும். உரிமையாளர் 'நிர்வாகம்' திரையில் மாற்றலாம்.", en: "Legal name, GSTIN, address and bank details print on every bill. The owner edits them in the Manage screen." } },
  // --- Delivery & Collections ---
  { icon: Truck, title: { ta: "டெலிவரி: முழு, பகுதி, தோல்வி", en: "Delivery: full, partial, failed" }, text: { ta: "டெலிவரி செய்பவர் குறைந்ததையும் சேதமானதையும் பதிவார். கிரெடிட் நோட் தயாராகி, உரிமையாளர் ஒப்புதலுக்கு வரும்.", en: "The delivery person records shorts and damage. A credit note is prepared for the owner to approve." } },
  { icon: HandCoins, title: { ta: "வசூல்: ரொக்கம், UPI, காசோலை", en: "Collections: cash, UPI, cheque" }, text: { ta: "பணம் வாங்கிய உடனே ரசீது. பகுதி பணமும் பதியலாம். இரண்டு முறை தட்டினாலும் ஒரே பதிவு.", en: "Receipt at once. Part payments work. A double tap never makes two entries." } },
  { icon: Camera, title: { ta: "வசூல் தாள் போட்டோ", en: "Collection sheet photo" }, text: { ta: "காகித வசூல் தாளை போட்டோ எடுத்தால் AI படிக்கும் — கடை, பில் எண், தொகை. ஒரு நாளில் இரண்டு தாள்களும் சேரும்.", en: "Photograph the paper collection sheet; AI reads shop, bill number and amount. Two sheets for one day add up." } },
  // --- Money ---
  { icon: QrCode, title: { ta: "UPI QR + பே லிங்க்", en: "UPI QR + pay link" }, text: { ta: "பணம் நேராக உங்கள் வங்கிக் கணக்குக்கே. நாங்கள் பணத்தைத் தொடுவதில்லை.", en: "Money goes straight to your own bank. We never hold it." } },
  { icon: Wallet, title: { ta: "பண ஒப்படைப்பு", en: "Cash handover" }, text: { ta: "நோட்டு வாரியாக எண்ணி ஒப்படைப்பு. வித்தியாசம் இருந்தால் காரணம் எழுத வேண்டும். உரிமையாளர் ஒப்புக்கொண்டால் மட்டுமே முடியும்.", en: "Notes counted by denomination. A difference needs a reason, and the owner approves it." } },
  { icon: ReceiptIndianRupee, title: { ta: "கடன் வரம்பு + பாக்கி", en: "Credit limit + dues" }, text: { ta: "கடைக்கு கடன் வரம்பு. வரம்பு தாண்டினால் பில் தடைப்படும் — உரிமையாளர் காரணம் கொடுத்தால் மட்டுமே மேலே போகும்.", en: "Each shop has a credit limit. Billing is blocked when over the limit — only the owner can override with a reason." } },
  // --- Returns ---
  { icon: RotateCcw, title: { ta: "திருப்பி — சேதம், காலாவதி", en: "Returns — damage, expiry" }, text: { ta: "சேதம், காலாவதி, தவறு, விற்காதது திருப்பி வரும். நல்ல சரக்கு இருப்புக்குத் திரும்பும். கிரெடிட் நோட்.", en: "Damaged, expired, wrong or unsold goods come back. Good stock returns to shelf. Credit note generated." } },
  // --- Reports & visibility ---
  { icon: LineChart, title: { ta: "அறிக்கைகள் + டாஷ்போர்ட்", en: "Reports + dashboard" }, text: { ta: "இன்றைய விற்பனை, வசூல், பாக்கி, காலாவதி ஆகும் சரக்கு — ஒரே பார்வையில். விரிவான அறிக்கைகள்.", en: "Today's sales, collections, dues, expiring stock — at a glance. Detailed reports for every angle." } },
  // --- Notifications & audit ---
  { icon: MessageCircle, title: { ta: "மணி + மின்னஞ்சல் அறிவிப்பு", en: "Bell + email notifications" }, text: { ta: "ஒவ்வொரு முக்கிய நிகழ்வுக்கும் மணி ஒலிக்கும் — ஆர்டர், கடன் வரம்பு, ஒப்படைப்பு, காலாவதி. மின்னஞ்சலும் வரும்.", en: "A bell for every key event — orders, credit limit, handover, expiry. Email alerts too." } },
  // --- Access & security ---
  { icon: Languages, title: { ta: "தமிழ் முதலில், எளிய திரை", en: "Tamil first, simple screens" }, text: { ta: "பெரிய பொத்தான்கள், குறைவான எழுத்து. படிக்கக் குறைவாகத் தெரிந்தவர்களும் பயன்படுத்தலாம். எளிய பயன்முறை (Simple mode).", en: "Big buttons, little reading. Built for people who read little. Simple mode with 6-digit PIN for field staff." } },
  { icon: Users, title: { ta: "ஒவ்வொருவருக்கும் அவர் வேலை மட்டும்", en: "Each person sees only their job" }, text: { ta: "உரிமையாளர், அலுவலகம், களப் பணி, தணிக்கை, கடை — ஒவ்வொருவருக்கும் தனித் திரை. தெருவாரி எல்லை.", en: "Owner, office, field, auditor, shop — each gets their own screens, limited to their own beat." } },
  { icon: ShieldCheck, title: { ta: "ஒவ்வொரு வியாபாரிக்கும் தனித் தரவு", en: "Every trader's data kept apart" }, text: { ta: "ஒரே தளம், பல வியாபாரிகள். ஒருவர் தரவை மற்றவர் பார்க்க முடியாது. தினம் காப்பு நகல்.", en: "One platform, many traders. No trader can see another's data. Daily automatic backup." } },
  { icon: ClipboardCheck, title: { ta: "முழு தணிக்கை வரலாறு", en: "Full audit trail" }, text: { ta: "யார், எப்போது, என்ன மாற்றினார்கள் — எல்லாம் பதிவாகும். மாற்ற முடியாத பதிவு.", en: "Who changed what and when — everything is recorded. Immutable log." } },
  { icon: Store, title: { ta: "கடைக்காரர் போர்டல்", en: "Shop self-service portal" }, text: { ta: "கடைக்காரர் தன் மொபைல் எண் + PIN-ல் உள்நுழைந்து பாக்கி பார்க்கலாம், ஆர்டர் செய்யலாம், சரக்கு / பணம் உறுதிப்படுத்தலாம்.", en: "Retailers sign in with phone + PIN: see balance, place orders, confirm deliveries and payments." } },
];

const DAY: { icon: typeof Store; t: L }[] = [
  { icon: ScanLine, t: { ta: "சரக்கு வரவு — பில் போட்டோ → AI படிப்பு → சரிபார்ப்பு → பேட்ச் + காலாவதியுடன் இருப்பு சேர்க்கை", en: "Goods in — photo bill → AI reads → review → stock with batch + expiry" } },
  { icon: ClipboardList, t: { ta: "ஆர்டர் — விற்பனையாளர் / அலுவலகம் / கடை போனிலிருந்து", en: "Orders — salesman / office / shop from phone" } },
  { icon: PackageCheck, t: { ta: "பேக் + GST பில் — ஒரு தட்டு, PDF அச்சு", en: "Pack + GST bill — one tap, PDF print" } },
  { icon: Truck, t: { ta: "டெலிவரி — முழு / பகுதி / தோல்வி, குறை → கிரெடிட் நோட்", en: "Delivery — full / partial / failed, shorts → credit note" } },
  { icon: HandCoins, t: { ta: "வசூல் — ரொக்கம் / UPI / செக், வசூல் தாள் போட்டோ", en: "Collect — cash / UPI / cheque, collection sheet photo" } },
  { icon: Wallet, t: { ta: "ஒப்படைப்பு — நோட்டு வாரி எண்ணி, குறை = காரணம் + ஒப்புதல்", en: "Handover — count by denomination, shortage = reason + approval" } },
  { icon: RotateCcw, t: { ta: "திருப்பி — சேதம் / காலாவதி / தவறு → கிரெடிட் நோட்", en: "Returns — damage / expiry / wrong → credit note" } },
  { icon: LineChart, t: { ta: "உரிமையாளர் — டாஷ்போர்ட், அறிக்கை, ஒப்புதல், தணிக்கை", en: "Owner — dashboard, reports, approvals, audit" } },
];

const ROLES: { who: L; does: L }[] = [
  { who: { ta: "உரிமையாளர்", en: "Owner" }, does: { ta: "எல்லாவற்றையும் பார்க்கலாம். ஊழியர்களைச் சேர்க்கலாம். ஒப்புதல்கள்.", en: "Sees everything, adds staff, approves." } },
  { who: { ta: "அலுவலகம்", en: "Office" }, does: { ta: "மேலாளர், கணக்கு, காசாளர், கொள்முதல், கிடங்கு, பேக்கர்: சரக்கு வரவு, இருப்பு, பேக் செய்து பில், பணம் சரிபார்த்தல், பாக்கி.", en: "Manager, accounts, cashier, purchase, warehouse, packer: goods in, stock, packing and billing, verifying money, dues." } },
  { who: { ta: "களப் பணி", en: "Field" }, does: { ta: "விற்பனை, டெலிவரி, வசூல். தன் தெருவின் கடைகள் மட்டும். குறை/சேதம், பண ஒப்படைப்பு.", en: "Sales, delivery and collection on their own beat only. Shorts and damage, cash handover." } },
  { who: { ta: "தணிக்கையாளர்", en: "Auditor" }, does: { ta: "பார்க்க மட்டும். எதையும் மாற்ற முடியாது.", en: "View only. Cannot change anything." } },
  { who: { ta: "கடை (வாங்குபவர்)", en: "Shop (retailer)" }, does: { ta: "ஊழியர் அல்ல. தன் மொபைல் எண் + PIN உடன் /shop-ல் உள்நுழைந்து பாக்கியைப் பார்க்கலாம், ஆர்டர் கேட்கலாம், சரக்கு கிடைத்ததா, பணம் கொடுத்ததா என்று ஆம்/இல்லை சொல்லலாம்.", en: "Not staff. Signs in at /shop with its mobile number and PIN: sees what it owes, asks for goods, and says yes or no to a delivery and a payment." } },
];

const NEXT: L[] = [
  { ta: "திட்டங்கள் மற்றும் சந்தா கட்டணம் (SaaS billing)", en: "Plans and subscription billing (SaaS)" },
  { ta: "WhatsApp அறிவிப்பு (Meta API இணைப்பு நிலுவையில்)", en: "WhatsApp notifications (Meta API pending)" },
  { ta: "மூன்று-வழி சரிபார்ப்பு: PO ↔ பில் ↔ சரக்கு பதிவு", en: "Three-way matching: PO ↔ invoice ↔ goods receipt" },
  { ta: "பார்கோடு / QR குறியீடு அடிப்படையில் சரக்கு தேடல்", en: "Barcode / QR based stock lookup" },
];

const COPY = {
  features: { ta: "அம்சங்கள்", en: "Features" }, roles: { ta: "பணிகள்", en: "Roles" }, day: { ta: "ஒரு நாள்", en: "A day" }, next: { ta: "அடுத்து வருவது", en: "Coming next" }, signIn: { ta: "உள்ளே வாருங்கள்", en: "Sign in" },
  h1: { ta: "ஒரு விநியோகஸ்தருக்கு தேவையான எல்லாம், ஒரே இடத்தில்", en: "Everything a distributor needs, in one place" },
  sub: { ta: "சரக்கு வரவு முதல் பண ஒப்படைப்பு வரை. தமிழில், போனிலேயே, இணையத்தில்.", en: "From goods in to cash handover. In Tamil, on the phone, online." },
  seeDay: { ta: "ஒரு நாள் எப்படி ஓடுகிறது", en: "See how a day runs" },
  dayH: { ta: "ஒரு நாள், தொடக்கம் முதல் முடிவு வரை", en: "One day, start to finish" },
  dayT: { ta: "ஒவ்வொரு படியும் முந்தையதில் இருந்து தொடரும். எதையும் இரண்டு முறை எழுத வேண்டாம்.", en: "Each step carries on from the one before. Nothing is written twice." },
  forH: { ta: "தமிழ்நாட்டு வியாபாரிகளுக்காக", en: "Made for Tamil Nadu traders" },
  forT: { ta: "தருமபுரி மாவட்ட விநியோகஸ்தருடன் சேர்ந்து உருவாக்கப்படுகிறது. இது இப்போது சோதனை கட்டத்தில் உள்ளது; சிறு குழுக்களாக வியாபாரிகளை இணைத்து வருகிறோம்.", en: "Being built with a distributor in Dharmapuri district. It is in a pilot stage, and we are adding traders in small groups." },
  nextH: { ta: "அடுத்து வருபவை", en: "Coming next" },
  nextT: { ta: "இவை இன்னும் உருவாக்கப்பட்டு வருகின்றன.", en: "These are being built next." },
  cta: { ta: "உங்கள் நிறுவனத்தின் பெயர், பயனர் ஐடி, கடவுச்சொல் கொண்டு உள்ளே வாருங்கள்.", en: "Sign in with your company name, user ID and password." }, open: { ta: "உள்ளே வாருங்கள்", en: "Sign in" },
  rolesH: { ta: "ஒவ்வொருவருக்கும் தன் பணி", en: "Every person has their own role" },
  rolesT: { ta: "நிறுவனத்தின் உரிமையாளர் ஊழியர்களைச் சேர்த்து ஒவ்வொருவருக்கும் பணி கொடுக்கிறார். உள்ளே வந்ததும் அவரவர் பணிக்கான திரைகள் மட்டுமே தெரியும்.", en: "The owner adds staff and gives each person a role. After signing in, each person sees only the screens for that role." },
  note: { ta: "முன்மாதிரி திரை. உண்மையான கணக்கு அல்ல.", en: "Example screen, not a real account." },
};

export function Site() {
  const [lang] = useLang(); const c = (k: keyof typeof COPY) => COPY[k][lang]; const l = (o: L) => o[lang];
  const open = () => { location.href = "/portal"; };
  const openShop = () => { location.href = "/shop"; };
  return (
    <div className="ws">
      <header className="ws-nav"><div className="ws-wrap ws-navin">
        <a className="ws-brand" href="/" aria-label={brand.name}><LogoMark size={36} tile="#1E3A8A" /><span>{brand.name}<i>{brand.nameTa}</i></span></a>
        <nav aria-label="sections"><a href="#features">{c("features")}</a><a href="#roles">{c("roles")}</a><a href="#day">{c("day")}</a><a href="#help">{lang === "ta" ? "உதவி" : "Help"}</a><a href="#next">{c("next")}</a></nav>
        <button className="ws-lang" aria-label="Language" onClick={() => setLang(lang === "ta" ? "en" : "ta")}>{lang === "ta" ? "EN" : "தமிழ்"}</button>
        <button className="ws-btn ws-small" onClick={open}>{c("signIn")}</button>
      </div></header>

      <section className="ws-top"><div className="ws-wrap">
        <h1>{c("h1")}</h1><p>{c("sub")}</p>
      </div></section>

      <section id="features" className="ws-wrap ws-features" aria-label={c("features")}>
        {FEATURES.map((f) => { const I = f.icon; return <article key={f.title.en} className="ws-card"><span className="ws-ico"><I size={26} aria-hidden /></span><h3>{l(f.title)}</h3><p>{l(f.text)}</p></article>; })}
      </section>

      <section id="roles" className="ws-band"><div className="ws-wrap">
        <h2>{c("rolesH")}</h2><p className="ws-lead">{c("rolesT")}</p>
        <div className="ws-roles">{ROLES.map((r) => <div key={r.who.en} className="ws-role"><b>{l(r.who)}</b><span>{l(r.does)}</span></div>)}</div>
      </div></section>

      <section id="day" className="ws-wrap" style={{ paddingTop: 44, paddingBottom: 44 }}>
        <h2>{c("dayH")}</h2><p className="ws-lead">{c("dayT")}</p>
        <ol className="ws-day">{DAY.map((d, i) => { const I = d.icon; return <li key={i}><span className="ws-n">{i + 1}</span><I size={28} aria-hidden /><b>{l(d.t)}</b></li>; })}</ol>
      </section>

      <section className="ws-wrap ws-for"><div>
        <h2><Smartphone size={26} aria-hidden /> {c("forH")}</h2><p className="ws-lead">{c("forT")}</p></div>
        <div className="ws-cta"><div>{c("cta")}</div><button className="ws-btn" onClick={open}>{c("open")} <ArrowRight size={20} aria-hidden /></button><button className="ws-btn ws-small" style={{ marginLeft: 10 }} onClick={openShop}>{lang === "ta" ? "கடைக்காரர் உள்நுழைவு" : "Shop sign-in"}</button></div>
      </section>

      <Help heading={<h2>{lang === "ta" ? "எப்படிப் பயன்படுத்துவது" : "How to use it"}</h2>} />

      <section id="next" className="ws-wrap ws-next"><h2>{c("nextH")}</h2><p className="ws-lead">{c("nextT")}</p>
        <ul>{NEXT.map((n, i) => <li key={i}>{l(n)}</li>)}</ul></section>

      <footer className="ws-foot"><div className="ws-wrap"><b>{brand.name} · {brand.nameTa}</b> <span>{brand.descriptor}</span><span>© 2026</span></div></footer>
    </div>
  );
}
