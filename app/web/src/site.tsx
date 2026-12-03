import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, ArrowDown, Boxes, Building2, Camera, CheckCircle2, ClipboardCheck, ClipboardList, FileText, HandCoins, Languages, LineChart, Lock, MessageCircle, PackageCheck, QrCode, ReceiptIndianRupee, RotateCcw, ScanLine, ShieldCheck, Smartphone, Store, Truck, Users, Wallet, Zap, ChevronRight, Play, Eye, Package, IndianRupee, BarChart3, Shield } from "lucide-react";
import { useLang, setLang } from "./i18n";
import { brand } from "./brand";
import { LogoMark } from "./Logo";
import { Help } from "./help";
import "./site.css";

type L = { ta: string; en: string };

/* ═══════════════════════════════════════════════════════════════
   Scroll-triggered reveal hook
   ═══════════════════════════════════════════════════════════════ */
function useReveal(threshold = 0.15) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisible(true); obs.disconnect(); } }, { threshold });
    obs.observe(el);
    return () => obs.disconnect();
  }, [threshold]);
  return { ref, visible };
}

/* Animated counter */
function Counter({ to, suffix = "", duration = 1600 }: { to: number; suffix?: string; duration?: number }) {
  const [val, setVal] = useState(0);
  const { ref, visible } = useReveal(0.3);
  useEffect(() => {
    if (!visible) return;
    let start = 0; const step = Math.max(1, Math.floor(duration / to));
    const id = setInterval(() => { start++; setVal(start); if (start >= to) clearInterval(id); }, step);
    return () => clearInterval(id);
  }, [visible, to, duration]);
  return <span ref={ref}>{val}{suffix}</span>;
}

/* ═══════════════════════════════════════════════════════════════
   GROUPED FEATURES — 6 pillars, each with a visual animation
   ═══════════════════════════════════════════════════════════════ */
const PILLARS: { icon: typeof Store; title: L; tagline: L; color: string; items: { icon: typeof Store; label: L }[] }[] = [
  {
    icon: Package, title: { ta: "சரக்கு வரவு", en: "Stock In" },
    tagline: { ta: "பில் போட்டோ → AI படிப்பு → இருப்பு", en: "Photo bill → AI reads → Stock updated" },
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
    tagline: { ta: "QR → வங்கி நேரடி → ஒப்படைப்பு", en: "QR → Direct to bank → Handover" },
    color: "#D97706", items: [
      { icon: QrCode, label: { ta: "UPI QR + பே லிங்க்", en: "UPI QR + pay link" } },
      { icon: Wallet, label: { ta: "நோட்டு வாரி ஒப்படைப்பு", en: "Note-wise cash handover" } },
      { icon: ReceiptIndianRupee, label: { ta: "கடன் வரம்பு & பாக்கி", en: "Credit limit & dues" } },
      { icon: RotateCcw, label: { ta: "திருப்பி & கிரெடிட் நோட்", en: "Returns & credit notes" } },
    ],
  },
  {
    icon: BarChart3, title: { ta: "அறிக்கைகள்", en: "Reports" },
    tagline: { ta: "டாஷ்போர்ட் → அறிக்கை → PDF", en: "Dashboard → Report → PDF" },
    color: "#9333EA", items: [
      { icon: LineChart, label: { ta: "டாஷ்போர்ட் + அறிக்கைகள்", en: "Dashboard + reports" } },
      { icon: MessageCircle, label: { ta: "மணி + மின்னஞ்சல் அறிவிப்பு", en: "Bell + email alerts" } },
      { icon: ClipboardCheck, label: { ta: "முழு தணிக்கை வரலாறு", en: "Full audit trail" } },
    ],
  },
  {
    icon: Shield, title: { ta: "அணுகல் & பாதுகாப்பு", en: "Access & Security" },
    tagline: { ta: "தமிழ் UI → பணி வாரி திரை → பாதுகாப்பு", en: "Tamil UI → Role screens → Secure" },
    color: "#1E3A8A", items: [
      { icon: Languages, label: { ta: "தமிழ் முதலில், எளிய திரை", en: "Tamil first, simple screens" } },
      { icon: Users, label: { ta: "பணி வாரியாக திரை அணுகல்", en: "Role-based screen access" } },
      { icon: ShieldCheck, label: { ta: "தனித் தரவு + தினம் காப்பு", en: "Isolated data + daily backup" } },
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
  { icon: Zap, who: { ta: "உரிமையாளர்", en: "Owner" }, does: { ta: "எல்லாம் பார்ப்பார், ஒப்புதல், ஊழியர் மேலாண்மை", en: "Full visibility, approvals, staff management" }, color: "#D97706" },
  { icon: Building2, who: { ta: "அலுவலகம்", en: "Office" }, does: { ta: "சரக்கு, பேக், பில், கணக்கு, கிடங்கு", en: "Stock, pack, bill, accounts, warehouse" }, color: "#2563EB" },
  { icon: Truck, who: { ta: "களப் பணி", en: "Field" }, does: { ta: "விற்பனை, டெலிவரி, வசூல் — தன் தெரு மட்டும்", en: "Sales, delivery, collection — own beat only" }, color: "#16A34A" },
  { icon: Eye, who: { ta: "தணிக்கை", en: "Auditor" }, does: { ta: "பார்க்க மட்டும். மாற்ற இயலாது.", en: "View only. Cannot change anything." }, color: "#9333EA" },
  { icon: Store, who: { ta: "கடை", en: "Shop" }, does: { ta: "பாக்கி, ஆர்டர், சரக்கு / பணம் உறுதிப்படுத்தல்", en: "Dues, orders, delivery & payment confirmation" }, color: "#0891B2" },
];

const NEXT: L[] = [
  { ta: "SaaS சந்தா & கட்டணம்", en: "SaaS billing & subscriptions" },
  { ta: "WhatsApp அறிவிப்பு (Meta API)", en: "WhatsApp notifications (Meta API)" },
  { ta: "PO ↔ பில் ↔ சரக்கு 3-வழி சரிபார்ப்பு", en: "PO ↔ invoice ↔ goods 3-way match" },
  { ta: "பார்கோடு / QR சரக்கு தேடல்", en: "Barcode / QR stock lookup" },
];

const COPY = {
  signIn: { ta: "உள்ளே வாருங்கள்", en: "Sign in" },
  features: { ta: "அம்சங்கள்", en: "Features" }, roles: { ta: "பணிகள்", en: "Roles" }, day: { ta: "ஒரு நாள்", en: "A day" }, next: { ta: "அடுத்து", en: "Next" },
  h1: { ta: "விநியோகஸ்தருக்கான\nமுழுமையான OS", en: "The complete OS\nfor distributors" },
  sub: { ta: "சரக்கு வரவு → விற்பனை → டெலிவரி → வசூல் → அறிக்கை.\nதமிழில், போனிலேயே.", en: "Goods in → Sales → Delivery → Collection → Reports.\nIn Tamil, on the phone." },
  explore: { ta: "அம்சங்களைப் பாருங்கள்", en: "Explore features" },
  workflowH: { ta: "ஒரு நாள், தொடக்கம் முதல் முடிவு வரை", en: "One day, start to finish" },
  workflowT: { ta: "ஒவ்வொரு படியும் அடுத்ததை இயக்கும். எதையும் இரண்டு முறை எழுத வேண்டாம்.", en: "Each step drives the next. Nothing is typed twice." },
  rolesH: { ta: "ஒவ்வொருவருக்கும் தன் திரை", en: "Every person sees only their job" },
  rolesT: { ta: "உரிமையாளர் பணி கொடுப்பார். உள்ளே வந்ததும் அவரவர் திரை மட்டுமே.", en: "The owner assigns roles. Each person sees only their own screens." },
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
function PillarCard({ p, lang, delay }: { p: typeof PILLARS[0]; lang: "ta" | "en"; delay: number }) {
  const [expanded, setExpanded] = useState(false);
  const { ref, visible } = useReveal(0.1);
  const I = p.icon;
  return (
    <div ref={ref} className={`ws-pillar${visible ? " ws-visible" : ""}`} style={{ "--pillar-color": p.color, animationDelay: `${delay}ms` } as React.CSSProperties} onClick={() => setExpanded(!expanded)}>
      <div className="ws-pillar-head">
        <span className="ws-pillar-icon"><I size={28} /></span>
        <div className="ws-pillar-info">
          <h3>{p.title[lang]}</h3>
          <p>{p.tagline[lang]}</p>
        </div>
        <ChevronRight size={20} className={`ws-pillar-arrow${expanded ? " ws-open" : ""}`} />
      </div>
      <div className={`ws-pillar-items${expanded ? " ws-expanded" : ""}`}>
        {p.items.map((it, i) => { const Ic = it.icon; return (
          <div key={i} className="ws-pillar-item" style={{ animationDelay: `${i * 80}ms` }}>
            <Ic size={18} /> <span>{it.label[lang]}</span>
          </div>
        ); })}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   ANIMATED PIPELINE — workflow steps
   ═══════════════════════════════════════════════════════════════ */
function Pipeline({ lang }: { lang: "ta" | "en" }) {
  const { ref, visible } = useReveal(0.1);
  const [activeStep, setActiveStep] = useState(-1);

  useEffect(() => {
    if (!visible) return;
    let i = 0;
    const id = setInterval(() => { setActiveStep(i); i++; if (i >= FLOW.length) { setTimeout(() => setActiveStep(-1), 1500); i = 0; } }, 600);
    return () => clearInterval(id);
  }, [visible]);

  return (
    <div ref={ref} className="ws-pipeline">
      {FLOW.map((s, i) => {
        const I = s.icon;
        const active = i <= activeStep;
        return (
          <div key={i} className="ws-pipe-step">
            {i > 0 && <div className={`ws-pipe-line${active ? " ws-active" : ""}`} />}
            <div className={`ws-pipe-node${active ? " ws-active" : ""}`} style={{ "--pipe-color": s.color } as React.CSSProperties}>
              <I size={22} />
            </div>
            <span className={`ws-pipe-label${active ? " ws-active" : ""}`}>{s.label[lang]}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   ROLE CARD — animated reveal
   ═══════════════════════════════════════════════════════════════ */
function RoleCard({ r, lang, delay }: { r: typeof ROLES[0]; lang: "ta" | "en"; delay: number }) {
  const { ref, visible } = useReveal(0.1);
  const I = r.icon;
  return (
    <div ref={ref} className={`ws-role-card${visible ? " ws-visible" : ""}`} style={{ "--role-color": r.color, animationDelay: `${delay}ms` } as React.CSSProperties}>
      <span className="ws-role-avatar"><I size={22} /></span>
      <b>{r.who[lang]}</b>
      <span>{r.does[lang]}</span>
    </div>
  );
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
        <a className="ws-brand" href="/" aria-label={brand.name}><LogoMark size={36} tile="#1E3A8A" /><span>{brand.name}<i>{brand.nameTa}</i></span></a>
        <nav aria-label="sections"><a href="#features">{c("features")}</a><a href="#workflow">{c("day")}</a><a href="#roles">{c("roles")}</a><a href="#help">{lang === "ta" ? "உதவி" : "Help"}</a></nav>
        <button className="ws-lang" aria-label="Language" onClick={() => setLang(lang === "ta" ? "en" : "ta")}>{lang === "ta" ? "EN" : "தமிழ்"}</button>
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
              <button className="ws-btn ws-btn-gold" onClick={() => document.getElementById("features")?.scrollIntoView({ behavior: "smooth" })}>{c("explore")} <ArrowDown size={20} /></button>
              <button className="ws-btn ws-btn-outline" onClick={open}>{c("signIn")} <ArrowRight size={20} /></button>
            </div>
          </div>

          {/* Animated stats ring */}
          <div className="ws-hero-visual">
            <div className="ws-ring">
              <div className="ws-ring-inner">
                <div className="ws-ring-stat"><b><Counter to={18} suffix="+" /></b><span>{lang === "ta" ? "அம்சங்கள்" : "Features"}</span></div>
              </div>
              <div className="ws-ring-orbit ws-orbit-1"><span className="ws-orbit-dot" style={{ background: "#6366F1" }}><ScanLine size={14} /></span></div>
              <div className="ws-ring-orbit ws-orbit-2"><span className="ws-orbit-dot" style={{ background: "#16A34A" }}><Truck size={14} /></span></div>
              <div className="ws-ring-orbit ws-orbit-3"><span className="ws-orbit-dot" style={{ background: "#D97706" }}><IndianRupee size={14} /></span></div>
            </div>
            <div className="ws-trust-row">
              <span><Languages size={14} /> {lang === "ta" ? "தமிழ் முதலில்" : "Tamil first"}</span>
              <span><Smartphone size={14} /> {lang === "ta" ? "போனில்" : "On phone"}</span>
              <span><Lock size={14} /> {lang === "ta" ? "பாதுகாப்பு" : "Secure"}</span>
            </div>
          </div>
        </div>
        <div className="ws-hero-wave"><svg viewBox="0 0 1440 80" preserveAspectRatio="none"><path d="M0,48 C360,80 720,0 1080,48 C1260,72 1380,56 1440,48 L1440,80 L0,80 Z" fill="#fff" /></svg></div>
      </section>

      {/* ── Features — 6 pillars ── */}
      <section id="features" className="ws-wrap ws-section">
        <div className="ws-section-head">
          <div className="ws-kicker">{lang === "ta" ? "அம்சங்கள்" : "FEATURES"}</div>
          <h2>{lang === "ta" ? "6 தூண்கள், ஒரே தளம்" : "6 pillars, one platform"}</h2>
          <p className="ws-lead">{lang === "ta" ? "ஒவ்வொரு தூணையும் தட்டி விரிவாகப் பாருங்கள்" : "Tap each pillar to expand"}</p>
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
