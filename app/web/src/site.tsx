import { ArrowRight, Boxes, ClipboardList, HandCoins, Languages, MessageCircle, PackageCheck, QrCode, ReceiptIndianRupee, ShieldCheck, Smartphone, Store, Truck, Users, Wallet } from "lucide-react";
import { useLang, setLang } from "./i18n";
import { brand } from "./brand";
import { LogoMark } from "./Logo";
import { Help } from "./help";
import "./site.css";

// The public website. It opens with the features; the private portal (company name, user ID, password) lives at /portal.
// Tamil wording is a first draft and needs a native-speaker review before it is advertised.
type L = { ta: string; en: string };
const FEATURES: { icon: typeof Store; title: L; text: L }[] = [
  { icon: HandCoins, title: { ta: "கடையிலேயே வசூல்", en: "Collections at the shop" }, text: { ta: "ரொக்கம், UPI, செக், வங்கி — பணம் வாங்கிய உடனே ரசீது. பகுதி பணமும் பதியலாம். இரண்டு முறை தட்டினாலும் ஒரே பதிவு.", en: "Cash, UPI, cheque or bank, with a receipt at once. Part payments work. A double tap never makes two entries." } },
  { icon: QrCode, title: { ta: "UPI QR மற்றும் பே லிங்க்", en: "UPI QR and pay link" }, text: { ta: "பணம் நேராக உங்கள் வங்கிக் கணக்குக்கே. நாங்கள் பணத்தைத் தொடுவதில்லை. வங்கியில் வந்ததைப் பார்த்து நீங்கள் உறுதி செய்தால்தான் கணக்கில் ஏறும்.", en: "Money goes straight to your own bank. We never hold it. It reaches the books only when you confirm it in your bank." } },
  { icon: ClipboardList, title: { ta: "கடை வாரியாக ஆர்டர்", en: "Orders, shop by shop" }, text: { ta: "ஒரு கடை பல பொருட்களை ஆர்டர் செய்யலாம். சரக்கு இல்லாததைப் பிறகு கொடுக்க காத்திருக்கும்; புதிய சரக்கு வந்ததும் பழைய ஆர்டருக்கே முதலில்.", en: "One shop can order many items. What is out of stock waits, and new stock goes to the oldest order first." } },
  { icon: Boxes, title: { ta: "சரக்கு வரவு மற்றும் இருப்பு", en: "Goods in and stock" }, text: { ta: "சப்ளையர் பில், பெட்டி கணக்கு, குறை மற்றும் சேதத்துக்கான கிளெய்ம், பேட்ச் மற்றும் காலாவதி தேதி. எது எவ்வளவு இருக்கிறது என்று எப்போதும் தெரியும்.", en: "Supplier bill, cartons, claims for short and damaged goods, batches and expiry. You always know what is on the shelf." } },
  { icon: PackageCheck, title: { ta: "பேக் செய்தால் பில்", en: "Pack it, bill it" }, text: { ta: "ஒரே தட்டில் பேக் முடிந்து GST பில் தயார். பில் எண் ஆண்டு வாரியாக தானாக வரும்.", en: "One tap packs the order and makes the GST bill. Bill numbers run by financial year on their own." } },
  { icon: Truck, title: { ta: "டெலிவரியில் குறை, சேதம்", en: "Delivery with shorts and damage" }, text: { ta: "டெலிவரி செய்பவர் குறைந்ததையும் சேதமானதையும் பதிவார். மதிப்புக்கு கிரெடிட் நோட் தயாராகி, உரிமையாளர் ஒப்புதலுக்கு வரும்.", en: "The delivery person records what was short or damaged. A credit note is prepared for the owner to approve." } },
  { icon: Wallet, title: { ta: "பண ஒப்படைப்பு", en: "Cash handover" }, text: { ta: "நோட்டு வாரியாக எண்ணி ஒப்படைப்பு. வித்தியாசம் இருந்தால் காரணம் எழுத வேண்டும். உரிமையாளர் ஒப்புக்கொண்டால் மட்டுமே முடியும்.", en: "Notes counted by denomination. A difference needs a reason, and the owner approves it." } },
  { icon: ReceiptIndianRupee, title: { ta: "பாக்கி மற்றும் உரிமையாளர் பார்வை", en: "Dues and the owner's view" }, text: { ta: "எந்தக் கடை எவ்வளவு தர வேண்டும், எத்தனை நாள் தாமதம் என்று ஒரே பார்வையில். ஒவ்வொரு மாற்றமும் தணிக்கைப் பதிவில்.", en: "Who owes what and for how many days, at a glance. Every change is kept in an audit trail." } },
  { icon: MessageCircle, title: { ta: "WhatsApp மற்றும் மின்னஞ்சல் உறுதிகள்", en: "WhatsApp and email confirmations" }, text: { ta: "கடை, உரிமையாளர், ஊழியர் — எல்லோருக்கும் தமிழிலும் ஆங்கிலத்திலும். கடைகள் ஒப்புக்கொண்டால் மட்டுமே அனுப்பப்படும்.", en: "To the shop, the owner and staff, in Tamil and English. Sent to shops only if they agree." } },
  { icon: Languages, title: { ta: "தமிழ் முதலில், எளிய திரை", en: "Tamil first, simple screens" }, text: { ta: "பெரிய பொத்தான்கள், படங்கள், குறைவான எழுத்து. படிக்கக் குறைவாகத் தெரிந்தவர்களும் பயன்படுத்தலாம்.", en: "Big buttons, pictures, little reading. Built for people who read little." } },
  { icon: Users, title: { ta: "ஒவ்வொருவருக்கும் அவர் வேலை மட்டும்", en: "Each person sees only their job" }, text: { ta: "விற்பனை, பேக்கிங், டெலிவரி, கணக்கு, உரிமையாளர் — ஒவ்வொருவருக்கும் தனித் திரை. தெருவாரி எல்லை.", en: "Sales, packing, delivery, accounts and owner each get their own screens, limited to their own beat." } },
  { icon: ShieldCheck, title: { ta: "ஒவ்வொரு வியாபாரிக்கும் தனித் தரவு", en: "Every trader's data kept apart" }, text: { ta: "ஒரே தளம், பல வியாபாரிகள். ஒருவர் தரவை மற்றவர் பார்க்க முடியாது. எப்போதும் இணையத்தில், எந்த போனிலும்.", en: "One platform, many traders. No trader can see another's data. Online, on any phone." } },
];

const DAY: { icon: typeof Store; t: L }[] = [
  { icon: Boxes, t: { ta: "சரக்கு வரவு", en: "Goods arrive" } },
  { icon: ClipboardList, t: { ta: "கடை ஆர்டர்", en: "Shop orders" } },
  { icon: PackageCheck, t: { ta: "பேக் + பில்", en: "Pack + bill" } },
  { icon: Truck, t: { ta: "டெலிவரி", en: "Delivery" } },
  { icon: HandCoins, t: { ta: "வசூல்", en: "Collection" } },
  { icon: Wallet, t: { ta: "ஒப்படைப்பு", en: "Handover" } },
  { icon: ReceiptIndianRupee, t: { ta: "உரிமையாளர் கணக்கு", en: "Owner's books" } },
];

const ROLES: { who: L; does: L }[] = [
  { who: { ta: "உரிமையாளர்", en: "Owner" }, does: { ta: "எல்லாவற்றையும் பார்க்கலாம். ஊழியர்களைச் சேர்க்கலாம். ஒப்புதல்கள்.", en: "Sees everything, adds staff, approves." } },
  { who: { ta: "அலுவலகம்", en: "Office" }, does: { ta: "மேலாளர், கணக்கு, காசாளர், கொள்முதல், கிடங்கு, பேக்கர்: சரக்கு வரவு, இருப்பு, பேக் செய்து பில், பணம் சரிபார்த்தல், பாக்கி.", en: "Manager, accounts, cashier, purchase, warehouse, packer: goods in, stock, packing and billing, verifying money, dues." } },
  { who: { ta: "களப் பணி", en: "Field" }, does: { ta: "விற்பனை, டெலிவரி, வசூல். தன் தெருவின் கடைகள் மட்டும். குறை/சேதம், பண ஒப்படைப்பு.", en: "Sales, delivery and collection on their own beat only. Shorts and damage, cash handover." } },
  { who: { ta: "தணிக்கையாளர்", en: "Auditor" }, does: { ta: "பார்க்க மட்டும். எதையும் மாற்ற முடியாது.", en: "View only. Cannot change anything." } },
  { who: { ta: "கடை (வாங்குபவர்)", en: "Shop (retailer)" }, does: { ta: "ஊழியர் அல்ல. தன் மொபைல் எண் + PIN உடன் /shop-ல் உள்நுழைந்து பாக்கியைப் பார்க்கலாம், ஆர்டர் கேட்கலாம், சரக்கு கிடைத்ததா, பணம் கொடுத்ததா என்று ஆம்/இல்லை சொல்லலாம்.", en: "Not staff. Signs in at /shop with its mobile number and PIN: sees what it owes, asks for goods, and says yes or no to a delivery and a payment." } },
];

const NEXT: L[] = [
  { ta: "சப்ளையர் பில்லை போட்டோ எடுத்தால் தானாகப் படித்து பதிவு (மொத்த விற்பனையாளர் பில்கள் மட்டும்)", en: "Photograph a wholesale supplier bill and have it read for you" },
  { ta: "50-க்கும் மேற்பட்ட அறிக்கைகள், பங்கு வாரியான வடிப்பான்களுடன்", en: "50+ reports with filters for each role" },
  
  { ta: "சப்ளையருக்கு பணம் செலுத்தல் மற்றும் காலாவதி எச்சரிக்கை", en: "Supplier payments and expiry alerts" },
  { ta: "திட்டங்கள் மற்றும் சந்தா கட்டணம்", en: "Plans and subscription billing" },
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
  nextH: { ta: "இன்னும் கட்டப்படுபவை", en: "Not built yet" },
  nextT: { ta: "இவை இன்னும் தயாராகவில்லை. தயாரானதும் இங்கே இருந்து நீக்கப்படும்.", en: "These are not ready yet. They leave this list as they are finished." },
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
        <a className="ws-brand" href="/" aria-label={brand.name}><LogoMark size={36} tile="#4A2300" /><span>{brand.name}<i>{brand.nameTa}</i></span></a>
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
