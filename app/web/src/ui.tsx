import { useEffect, useState, type ReactNode } from "react";
import { Delete, WifiOff, Languages, MoreVertical } from "lucide-react";
import { useLang, setLang, useT } from "./i18n";
import { LogoMark } from "./Logo";

/**
 * The bar at the top. Only the two things a person reaches for often stay in sight — the bell and the menu —
 * so the business name has room to be read on a small phone instead of being cut to "Ba...".
 * Everything else lives behind the menu button.
 */
export function Top({ title, sub, left, right, menu }: { title: string; sub?: string; left?: ReactNode; right?: ReactNode; menu?: MenuItem[] }) {
  const [lang] = useLang(); const [open, setOpen] = useState(false);
  const items: MenuItem[] = [{ label: lang === "ta" ? "English" : "தமிழ்", icon: Languages, on: () => setLang(lang === "ta" ? "en" : "ta") }, ...(menu ?? [])];
  return (
    <header className="top">
      {left ?? <LogoMark size={38} tile="#1E3A8A" />}
      <div className="who"><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div>
      {right}
      <button aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}><MoreVertical size={22} aria-hidden /></button>
      {open && <>
        <div className="menushade" onClick={() => setOpen(false)} />
        <div className="topmenu" role="menu">{items.map((m) => { const I = m.icon; return (
          <button key={m.label} role="menuitem" onClick={() => { setOpen(false); m.on(); }}><I size={20} aria-hidden /> {m.label}</button>); })}</div></>}
    </header>
  );
}
export interface MenuItem { label: string; icon: any; on: () => void }

/** Warns, in the open, when the phone has lost its internet: money screens cannot save without it. */
export function OfflineBar() {
  const t = useT(); const [on, setOn] = useState(navigator.onLine);
  useEffect(() => { const u = () => setOn(true), d = () => setOn(false); addEventListener("online", u); addEventListener("offline", d); return () => { removeEventListener("online", u); removeEventListener("offline", d); }; }, []);
  return on ? null : <div className="notice off" role="alert"><WifiOff size={20} aria-hidden />{t("offline")}</div>;
}

export function Err({ msg }: { msg: string | null }) { return msg ? <div className="err" role="alert">{msg}</div> : null; }

export function NumPad({ value, onChange, max = 9, decimal = false }: { value: string; onChange: (v: string) => void; max?: number; decimal?: boolean }) {
  const press = (d: string) => {
    if (value.length >= max) return;
    const dot = value.indexOf(".");
    if (dot >= 0 && value.length - dot > 2) return;          // at most 2 digits after the point (paise)
    onChange(value === "0" ? d : value + d);
  };
  const point = () => { if (!value.includes(".") && value.length < max) onChange((value || "0") + "."); };
  return (
    <div className="pad" role="group" aria-label="number pad">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button key={d} onClick={() => press(d)}>{d}</button>)}
      <button className="del" aria-label="delete" onClick={() => onChange(value.slice(0, -1))}><Delete size={28} aria-hidden /></button>
      <button onClick={() => press("0")}>0</button>
      {decimal ? <button onClick={point} aria-label="decimal point">.</button> : <button onClick={() => onChange("")} aria-label="clear">C</button>}
    </div>
  );
}

export function Stepper({ value, onChange, step = 1, max = 100000 }: { value: number; onChange: (n: number) => void; step?: number; max?: number }) {
  return (
    <div className="stepper">
      <button aria-label="less" onClick={() => onChange(Math.max(0, value - step))}>−</button>
      <span className="v num">{value}</span>
      <button aria-label="more" onClick={() => onChange(Math.min(max, value + step))}>+</button>
    </div>
  );
}

/** While something loads, the shape of what is coming is shown, so the screen never looks broken or empty. */
export function Loading({ rows = 3 }: { rows?: number }) {
  const t = useT();
  return (<div role="status" aria-label={t("loading")} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
    {Array.from({ length: rows }, (_, i) => <div className="card" key={i} aria-hidden style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="skel" style={{ height: 14, width: `${65 - i * 12}%`, borderRadius: 6 }} />
      <div className="skel" style={{ height: 10, width: "40%", borderRadius: 5 }} />
    </div>)}
  </div>);
}

export function initial(name: string) { return (name.trim()[0] ?? "?").toUpperCase(); }

/** Speaks a short phrase in Tamil if the phone has a Tamil voice. Silent otherwise. */
export function speak(text: string) {
  try { const u = new SpeechSynthesisUtterance(text); u.lang = "ta-IN"; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* no speech support */ }
}

/**
 * Shown when a bill is refused. Says what is wrong in one plain line, and — only for someone who may allow it —
 * gives a box to write why. Everyone else is told who to ask.
 */
export function Blocked({ code, message, canAllow, onAllow, busy }: { code: string; message: string; canAllow: boolean; onAllow?: (reason: string) => void; busy?: boolean }) {
  const [lang] = useLang(); const ta = lang === "ta"; const [why, setWhy] = useState("");
  const head = code === "credit_limit" ? (ta ? "இந்த கடை கடன் வரம்பை தாண்டிவிடும்" : "This shop would go over its credit limit")
    : code === "no_stock" ? (ta ? "இந்த பொருள் கையிருப்பில் இல்லை" : "There is not enough of this item") : (ta ? "இதை இப்போது செய்ய முடியாது" : "This cannot be done yet");
  return (
    <div className="card blocked" role="alert">
      <div className="row top"><span className="blockicon" aria-hidden>!</span><div className="grow"><b style={{ fontSize: 19 }}>{head}</b><div style={{ marginTop: 4 }}>{message}</div></div></div>
      {code === "credit_limit" && (canAllow && onAllow
        ? <div style={{ marginTop: 10 }}>
            <label className="f">{ta ? "ஏன் அனுமதிக்கிறீர்கள்?" : "Why are you allowing it?"}<input value={why} onChange={(e) => setWhy(e.target.value)} /></label>
            <button className="btn wait block" style={{ marginTop: 8 }} disabled={busy || why.trim().length < 3} onClick={() => onAllow(why.trim())}>{ta ? "அனுமதித்து பில் போடு" : "Allow it and bill"}</button>
          </div>
        : <div className="muted" style={{ marginTop: 8 }}>{ta ? "உரிமையாளரிடம் கேளுங்கள்." : "Ask the owner to allow it."}</div>)}
    </div>
  );
}
