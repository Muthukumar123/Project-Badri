import { ArrowRight, ArrowDown, Boxes, Building2, Camera, ClipboardCheck, ClipboardList, FileText, HandCoins, Languages, LineChart, MessageCircle, PackageCheck, QrCode, ReceiptIndianRupee, RotateCcw, ScanLine, ShieldCheck, Smartphone, Store, Truck, Users, Wallet, Package, IndianRupee, BarChart3, Shield } from "lucide-react";
import { useLang, setLang } from "./i18n";
import { brand } from "./brand";
import { LogoMark } from "./Logo";
import { Help } from "./help";
import "./site.css";

type L = { ta: string; en: string };

/* ═══════════════════════════════════════════════════════════════
   Scroll-triggered reveal hook
   ═══════════════════════════════════════════════════════════════ */

/* Animated counter */

/* ═══════════════════════════════════════════════════════════════
   GROUPED FEATURES — 6 pillars, each with a visual animation
   ═══════════════════════════════════════════════════════════════ */
const PILLARS: { icon: typeof Store; title: L; tagline: L; color: string; items: { icon: typeof Store; label: L }[] }[] = [
  {
    icon: Package, title: { ta: "சரக்கு வரவு", en: "Stock In" },
    tagline: { ta: "பில் பதிவேற்று → சரிபார் → சரக்கு வரவு", en: "Upload bill → Review extracted data → Receive stock" },
    color: "#6366F1", items: [
      { icon: ScanLine, label: { ta: "AI பில் படிப்பான் (OCR)", en: "AI invoice reader (OCR)" } },
      { icon: Boxes, label: { ta: "பேட்ச் & காலாவதி கண்காணிப்பு", en: "Batch & expiry tracking" } },
      { icon: FileText, label: { ta: "கொள்முதல் ஆர்டர் (PO)", en: "Purchase orders (PO)" } },
    ],
  },
  {
    icon: ClipboardList, title: { ta: "விற்பனை & பில்", en: "Sales & Billing" },
    tagline: { ta: "ஆர்டர் → பேக் → GST பில் → PDF", en: "Order → Pack → GST bill → PDF" },
    color: "#2563EB", items: [
      { icon: ClipboardList, label: { ta: "கடை வாரியாக ஆர்டர்", en: "Shop-wise orders" } },
      { icon: PackageCheck, label: { ta: "பேக் + GST பில்", en: "Pack + GST bill" } },
      { icon: Building2, label: { ta: "GSTIN, வங்கி — பில்லில் அச்சு", en: "GSTIN, bank — printed on bill" } },
    ],
  },
  {
    icon: Truck, title: { ta: "டெலிவரி & வசூல்", en: "Delivery & Collection" },
    tagline: { ta: "கொடுத்தது → வாங்கியது → ரசீது", en: "Delivered → Collected → Receipt" },
    color: "#16A34A", items: [
      { icon: Truck, label: { ta: "முழு / பகுதி / தோல்வி பதிவு", en: "Full / partial / failed record" } },
      { icon: HandCoins, label: { ta: "ரொக்கம், UPI, காசோலை வசூல்", en: "Cash, UPI, cheque collection" } },
      { icon: Camera, label: { ta: "வசூல் தாள் AI போட்டோ", en: "Collection sheet AI photo" } },
    ],
  },
  {
    icon: IndianRupee, title: { ta: "பணம்", en: "Money" },
    tagline: { ta: "UPI → பணம் சரிபார்ப்பு → ஒப்படைப்பு", en: "UPI details → Verify receipt → Cash handover" },
    color: "#D97706", items: [
      { icon: QrCode, label: { ta: "UPI QR + பே லிங்க்", en: "UPI QR + pay link" } },
      { icon: Wallet, label: { ta: "நோட்டு வாரி ஒப்படைப்பு", en: "Note-wise cash handover" } },
      { icon: ReceiptIndianRupee, label: { ta: "கடன் வரம்பு & பாக்கி", en: "Credit limit & dues" } },
      { icon: RotateCcw, label: { ta: "திருப்பி & கிரெடிட் நோட்", en: "Returns & credit notes" } },
    ],
  },
  {
    icon: BarChart3, title: { ta: "அறிக்கைகள்", en: "Reports" },
    tagline: { ta: "டாஷ்போர்ட் → அறிக்கை → CSV", en: "Dashboard → Reports → CSV" },
    color: "#9333EA", items: [
      { icon: LineChart, label: { ta: "டாஷ்போர்ட் + அறிக்கைகள்", en: "Dashboard + reports" } },
      { icon: MessageCircle, label: { ta: "மணி + மின்னஞ்சல் அறிவிப்பு", en: "Bell + email alerts" } },
      { icon: ClipboardCheck, label: { ta: "முழு தணிக்கை வரலாறு", en: "Activity and audit records" } },
    ],
  },
  {
    icon: Shield, title: { ta: "அணுகல் & பாதுகாப்பு", en: "Access & Security" },
    tagline: { ta: "தமிழ் UI → பணி வாரி திரை → பாதுகாப்பு", en: "Tamil UI → Role screens → Secure" },
    color: "#1E3A8A", items: [
      { icon: Languages, label: { ta: "தமிழ் முதலில், எளிய திரை", en: "Tamil first, simple screens" } },
      { icon: Users, label: { ta: "பணி வாரியாக திரை அணுகல்", en: "Role-based screen access" } },
      { icon: ShieldCheck, label: { ta: "பணிக்கு ஏற்ற தரவு அணுகல்", en: "Role-specific data access" } },
      { icon: Store, label: { ta: "கடைக்காரர் போர்டல்", en: "Shop self-service portal" } },
    ],
  },
];

/* ═══════════════════════════════════════════════════════════════
   WORKFLOW STEPS (animated pipeline)
   ═══════════════════════════════════════════════════════════════ */
const FLOW: { icon: typeof Store; label: L; color: string }[] = [
  { icon: ScanLine, label: { ta: "சரக்கு வரவு", en: "Goods In" }, color: "#6366F1" },
  { icon: ClipboardList, label: { ta: "ஆர்டர்", en: "Orders" }, color: "#2563EB" },
  { icon: PackageCheck, label: { ta: "பேக் + பில்", en: "Pack + Bill" }, color: "#0891B2" },
  { icon: Truck, label: { ta: "டெலிவரி", en: "Delivery" }, color: "#16A34A" },
  { icon: HandCoins, label: { ta: "வசூல்", en: "Collect" }, color: "#D97706" },
  { icon: Wallet, label: { ta: "ஒப்படைப்பு", en: "Handover" }, color: "#EA580C" },
  { icon: RotateCcw, label: { ta: "திருப்பி", en: "Returns" }, color: "#DC2626" },
  { icon: LineChart, label: { ta: "அறிக்கை", en: "Reports" }, color: "#9333EA" },
];

/* ═══════════════════════════════════════════════════════════════
   ROLES — compact with animated entry
   ═══════════════════════════════════════════════════════════════ */
const ROLES: { icon: typeof Store; who: L; does: L; color: string }[] = [
  { icon: Building2, who: { ta: "உரிமையாளர்", en: "Owner" }, does: { ta: "அனைத்து வேலைகளும், அறிக்கைகளும், அமைப்புகளும்.", en: "Full access to every activity, report and business setting." }, color: "#2563EB" },
  { icon: Users, who: { ta: "அலுவலகம்", en: "Office" }, does: { ta: "கணக்கு, சரக்கு, கொள்முதல், விற்பனை, பில்லிங்.", en: "Accounts, inventory, purchasing, sales, billing and stock." }, color: "#2563EB" },
  { icon: Truck, who: { ta: "டெலிவரி பணியாளர்", en: "Delivery person" }, does: { ta: "டெலிவரி, வசூல், பண ஒப்படைப்பு.", en: "Deliver goods, collect payments and hand over cash on assigned routes." }, color: "#2563EB" },
  { icon: Store, who: { ta: "கடைக்காரர்", en: "Retailer" }, does: { ta: "ஆர்டர், சொந்த பாக்கி, பணம் செலுத்துதல்.", en: "Place orders, view own dues and make payments." }, color: "#2563EB" },
];

const NEXT: L[] = [
  { ta: "SaaS சந்தா & கட்டணம்", en: "SaaS billing & subscriptions" },
  { ta: "WhatsApp அறிவிப்பு (Meta API)", en: "WhatsApp notifications (Meta API)" },
  { ta: "PO ↔ பில் ↔ சரக்கு 3-வழி சரிபார்ப்பு", en: "PO ↔ invoice ↔ goods 3-way match" },
  { ta: "பார்கோடு / QR சரக்கு தேடல்", en: "Barcode / QR stock lookup" },
];

const COPY = {
  signIn: { ta: "உள்ளே வாருங்கள்", en: "Sign in" },
  features: { ta: "அம்சங்கள்", en: "Features" }, roles: { ta: "உங்கள் குழு", en: "Your team" }, day: { ta: "ஒரு நாள்", en: "A day" }, next: { ta: "அடுத்து", en: "Next" },
  h1: { ta: "உங்கள் விநியோக வியாபாரம்.\nஒரே இடத்தில்.", en: "Your distribution business.\nAll in one place." },
  sub: { ta: "சரக்கு, பில், டெலிவரி, வசூல், பாக்கி — அனைத்தையும் தமிழில் நிர்வகிக்கலாம். நீங்களே செய்தாலும், சிறு குழுவுடன் செய்தாலும் எளிது.", en: "Manage stock, billing, deliveries, collections and outstanding payments in one place. Built for owner-operated businesses and small teams." },
  explore: { ta: "அம்சங்களைப் பாருங்கள்", en: "Explore features" },
  workflowH: { ta: "ஒரு நாள், தொடக்கம் முதல் முடிவு வரை", en: "One day, start to finish" },
  workflowT: { ta: "ஒவ்வொரு கட்டத்திலும் தெளிவான நிலை; தேவையான இடத்தில் பணியாளர் சரிபார்ப்பு.", en: "Follow each step with clear status and operator review where needed." },
  rolesH: { ta: "நான்கு எளிய அணுகல் வகைகள்", en: "Four simple access profiles" },
  rolesT: { ta: "நீங்களே வியாபாரத்தை நடத்தலாம். தேவைக்கு ஏற்ப அலுவலகம் மற்றும் டெலிவரி பணியாளர்களை சேர்க்கலாம். கடைக்காரர்களுக்கு தனி அணுகல் உண்டு.", en: "Run the business yourself or add office and delivery staff when needed. Retailers have their own private access." },
  ctaH: { ta: "தமிழ்நாட்டு வியாபாரிகளுக்காக", en: "Made for Tamil Nadu traders" },
  ctaT: { ta: "தருமபுரி மாவட்ட விநியோகஸ்தருடன் சேர்ந்து உருவாக்கப்படுகிறது.\nசிறு குழுக்களாக வியாபாரிகளை இணைக்கிறோம்.", en: "Built with a distributor in Dharmapuri district.\nAdding traders in small groups." },
  cta: { ta: "நிறுவனப் பெயர், பயனர் ஐடி, கடவுச்சொல் கொண்டு உள்ளே வாருங்கள்.", en: "Sign in with company name, user ID and password." },
  open: { ta: "உள்ளே வாருங்கள்", en: "Sign in" },
  nextH: { ta: "அடுத்து வருபவை", en: "Coming next" },
  nextT: { ta: "இவை உருவாக்கப்பட்டு வருகின்றன.", en: "These are being built." },
};

/* ═══════════════════════════════════════════════════════════════
   PILLAR CARD — expandable, animated
   ═══════════════════════════════════════════════════════════════ */
function PillarCard({ p, lang }: { p: typeof PILLARS[0]; lang: "ta" | "en"; delay: number }) {
  const I = p.icon;
  return <article className="ws-pillar ws-visible">
    <div className="ws-pillar-head"><span className="ws-pillar-icon"><I size={26} aria-hidden /></span><div className="ws-pillar-info"><h3>{p.title[lang]}</h3><p>{p.tagline[lang]}</p></div></div>
    <div className="ws-pillar-items ws-expanded">{p.items.map(it => { const Ic = it.icon; return <div key={it.label.en} className="ws-pillar-item"><Ic size={18} aria-hidden /><span>{it.label[lang]}</span></div>; })}</div>
  </article>;
}

/* ═══════════════════════════════════════════════════════════════
   ANIMATED PIPELINE — workflow steps
   ═══════════════════════════════════════════════════════════════ */
function Pipeline({ lang }: { lang: "ta" | "en" }) {
  return <div className="ws-pipeline">{FLOW.map((s, i) => { const I = s.icon; return <div key={s.label.en} className="ws-pipe-step"><span className="ws-step-number">{String(i + 1).padStart(2, "0")}</span><div className="ws-pipe-node"><I size={22} aria-hidden /></div><span className="ws-pipe-label">{s.label[lang]}</span></div>; })}</div>;
}

/* ═══════════════════════════════════════════════════════════════
   ROLE CARD — animated reveal
   ═══════════════════════════════════════════════════════════════ */
function RoleCard({ r, lang }: { r: typeof ROLES[0]; lang: "ta" | "en"; delay: number }) {
  const I = r.icon;
  return <article className="ws-role-card ws-visible"><span className="ws-role-avatar"><I size={24} aria-hidden /></span><b>{r.who[lang]}</b><span>{r.does[lang]}</span></article>;
}

/* ═══════════════════════════════════════════════════════════════
   MAIN SITE COMPONENT
   ═══════════════════════════════════════════════════════════════ */
export function Site() {
  const [lang] = useLang();
  const c = (k: keyof typeof COPY) => COPY[k][lang];
  const open = () => { location.href = "/portal"; };
  const openShop = () => { location.href = "/shop"; };

  return (
    <div className="ws">
      {/* ── Nav ── */}
      <header className="ws-nav"><div className="ws-wrap ws-navin">
        <a className="ws-brand" href="/" aria-label={brand.name}><LogoMark size={36} tile="#0e766d" /><span>{brand.name}<i>{brand.nameTa}</i></span></a>
        <nav aria-label={lang === "ta" ? "தளப் பகுதிகள்" : "Site sections"}><a href="#features">{c("features")}</a><a href="#workflow">{c("day")}</a><a href="#roles">{c("roles")}</a><a href="#help">{lang === "ta" ? "உதவி" : "Help"}</a></nav>
        <button className="ws-lang" aria-label={lang === "ta" ? "Change language to English" : "தமிழுக்கு மாற்று"} onClick={() => setLang(lang === "ta" ? "en" : "ta")}>{lang === "ta" ? "EN" : "தமிழ்"}</button>
        <button className="ws-btn ws-small" onClick={open}>{c("signIn")}</button>
      </div></header>

      {/* ── Hero — cinematic, animated ── */}
      <section className="ws-hero">
        <div className="ws-hero-bg" />
        <div className="ws-wrap ws-hero-content">
          <div className="ws-hero-text">
            <h1>{c("h1")}</h1>
            <p>{c("sub")}</p>
            <div className="ws-hero-actions">
              <button className="ws-btn ws-btn-gold" onClick={() => document.getElementById("features")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}>{c("explore")} <ArrowDown size={20} /></button>
              <button className="ws-btn ws-btn-outline" onClick={open}>{c("signIn")} <ArrowRight size={20} /></button>
            </div>
          </div>

          <div className="ws-hero-visual ws-workspace-preview">
            <div className="ws-preview-head"><LogoMark size={30} tile="#0e766d" /><strong>{lang === "ta" ? "என் வியாபாரம்" : "My business"}</strong><span>{lang === "ta" ? "பணிகள்" : "Workspace"}</span></div>
            <div className="ws-preview-body">
              {PILLARS.slice(0, 4).map(p => { const I = p.icon; return <a key={p.title.en} href="#features" className="ws-preview-tile"><I size={24} aria-hidden /><strong>{p.title[lang]}</strong><span>{p.tagline[lang]}</span></a>; })}
              <div className="ws-preview-wide"><LineChart size={22} aria-hidden /><span>{lang === "ta" ? "விற்பனை, பாக்கி, இருப்பு — ஒரே பார்வையில்" : "Sales, dues and stock at a glance"}</span></div>
            </div>
            <div className="ws-preview-foot">{lang === "ta" ? "தமிழ் • ஆங்கிலம் • கணினி • கைபேசி" : "Tamil · English · Desktop · Mobile"}</div>
          </div>
        </div>
      </section>

      {/* Quick entry is intentionally more prominent than marketing claims. */}
      <section className="ws-entry-band" aria-label={lang === "ta" ? "உள்நுழைவு தேர்வுகள்" : "Choose your sign-in"}>
        <div className="ws-wrap ws-entry-grid">
          <a className="ws-entry-card" href="/portal">
            <span className="ws-entry-icon"><Building2 size={26} aria-hidden /></span>
            <span className="ws-entry-copy"><strong>{lang === "ta" ? "உரிமையாளர் & பணியாளர்" : "Owner & staff"}</strong><small>{lang === "ta" ? "விற்பனை, சரக்கு, கணக்கு, டெலிவரி வேலைகள்" : "Sales, stock, accounts and delivery"}</small></span>
            <ArrowRight size={22} aria-hidden />
          </a>
          <a className="ws-entry-card" href="/shop">
            <span className="ws-entry-icon"><Store size={26} aria-hidden /></span>
            <span className="ws-entry-copy"><strong>{lang === "ta" ? "கடைக்காரர்" : "Retail shop"}</strong><small>{lang === "ta" ? "ஆர்டர் மற்றும் கடை கணக்கு" : "Order goods and view your shop account"}</small></span>
            <ArrowRight size={22} aria-hidden />
          </a>
          <a className="ws-entry-card" href="#help">
            <span className="ws-entry-icon"><MessageCircle size={26} aria-hidden /></span>
            <span className="ws-entry-copy"><strong>{lang === "ta" ? "எப்படி பயன்படுத்துவது?" : "Need help?"}</strong><small>{lang === "ta" ? "தமிழில், ஆங்கிலத்தில் வழிகாட்டுதல்" : "Step-by-step guidance in Tamil and English"}</small></span>
            <ArrowRight size={22} aria-hidden />
          </a>
        </div>
      </section>

      {/* ── Features — 6 pillars ── */}
      <section id="features" className="ws-wrap ws-section">
        <div className="ws-section-head">
          <div className="ws-kicker">{lang === "ta" ? "அம்சங்கள்" : "FEATURES"}</div>
          <h2>{lang === "ta" ? "அன்றாட வேலைகளுக்கு ஒரே தளம்" : "Everything you need for the working day"}</h2>
          <p className="ws-lead">{lang === "ta" ? "கொள்முதல் முதல் பண வசூல் வரை" : "From supplier invoices to collecting payments"}</p>
        </div>
        <div className="ws-feature-intro">
          <span>{lang === "ta" ? "6 முக்கிய பணிகள்" : "6 connected work areas"}</span>
          <p>{lang === "ta" ? "கீழே உள்ள ஒவ்வொரு பகுதியும் நேரடியாக உங்கள் அன்றாட வேலையுடன் தொடர்புடையது." : "Choose the work area below to see what your team can do."}</p>
        </div>
        <div className="ws-pillars">
          {PILLARS.map((p, i) => <PillarCard key={i} p={p} lang={lang} delay={i * 100} />)}
        </div>
      </section>

      {/* ── Workflow — animated pipeline ── */}
      <section id="workflow" className="ws-band">
        <div className="ws-wrap ws-section">
          <div className="ws-section-head">
            <div className="ws-kicker">{lang === "ta" ? "பணிப்போக்கு" : "WORKFLOW"}</div>
            <h2>{c("workflowH")}</h2>
            <p className="ws-lead">{c("workflowT")}</p>
          </div>
          <Pipeline lang={lang} />
        </div>
      </section>

      {/* ── Roles — animated cards ── */}
      <section id="roles" className="ws-wrap ws-section">
        <div className="ws-section-head">
          <div className="ws-kicker">{lang === "ta" ? "பணிகள்" : "WHO USES IT"}</div>
          <h2>{c("rolesH")}</h2>
          <p className="ws-lead">{c("rolesT")}</p>
        </div>
        <div className="ws-roles-grid">
          {ROLES.map((r, i) => <RoleCard key={i} r={r} lang={lang} delay={i * 120} />)}
        </div>
      </section>

      <hr className="ws-divider" />

      {/* ── CTA ── */}
      <section className="ws-wrap ws-section ws-cta-section">
        <div className="ws-cta-box">
          <Smartphone size={32} className="ws-cta-phone" />
          <h2>{c("ctaH")}</h2>
          <p>{c("ctaT")}</p>
          <p className="ws-cta-sub">{c("cta")}</p>
          <div className="ws-cta-btns">
            <button className="ws-btn ws-btn-gold" onClick={open}>{c("open")} <ArrowRight size={20} /></button>
            <button className="ws-btn ws-btn-outline" onClick={openShop}>{lang === "ta" ? "கடைக்காரர் உள்நுழைவு" : "Shop sign-in"}</button>
          </div>
        </div>
      </section>

      {/* ── Help ── */}
      <Help heading={<h2>{lang === "ta" ? "எப்படிப் பயன்படுத்துவது" : "How to use it"}</h2>} />

      {/* ── Coming next ── */}
      <section id="next" className="ws-wrap ws-section ws-next">
        <div className="ws-kicker">{lang === "ta" ? "வரவிருக்கிறது" : "ROADMAP"}</div>
        <h2>{c("nextH")}</h2>
        <p className="ws-lead">{c("nextT")}</p>
        <div className="ws-next-grid">
          {NEXT.map((n, i) => <div key={i} className="ws-next-card"><span className="ws-next-num">{i + 1}</span><span>{n[lang]}</span></div>)}
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="ws-foot"><div className="ws-wrap"><b>{brand.name} · {brand.nameTa}</b> <span>{brand.descriptor}</span><span>© 2026</span></div></footer>
    </div>
  );
}
