import { useState } from "react";
import { KeyRound } from "lucide-react";
import { api, ApiErr } from "./api";
import { useLang } from "./i18n";
import { Err } from "./ui";
import { AuthFrame } from "./authframe";

/** Forgot password: ask for a code (it goes to the email saved for that person), then choose a new password. */
export function Forgot({ company, userId, onBack }: { company: string; userId: string; onBack: () => void }) {
  const [lang] = useLang(); const ta = lang === "ta";
  const [c, setC] = useState(company); const [u, setU] = useState(userId); const [code, setCode] = useState(""); const [pw, setPw] = useState("");
  const [step, setStep] = useState<1 | 2 | 3>(1); const [err, setErr] = useState<string | null>(null); const [note, setNote] = useState<string | null>(null);
  const run = async (f: () => Promise<void>) => { setErr(null); try { await f(); } catch (e) { setErr(e instanceof ApiErr ? e.message : "Error"); } };
  return (
    <AuthFrame label={ta ? "கடவுச்சொல் மீட்பு" : "Password help"}><Err msg={err} /><h2 className="formtitle"><KeyRound aria-hidden size={22} /> {ta ? "கடவுச்சொல் மீட்பு" : "Reset password"}</h2>
      {step === 1 && <><div className="muted">{ta ? "உங்கள் மின்னஞ்சலுக்கு 6 இலக்க குறியீடு அனுப்பப்படும். மின்னஞ்சல் இல்லையென்றால் உரிமையாளரிடம் கேளுங்கள்." : "A 6-digit code is emailed to the address saved for you. No email saved? Ask the owner to reset it."}</div>
        <label className="f">{ta ? "நிறுவனம்" : "Company"}<input value={c} onChange={(e) => setC(e.target.value)} /></label>
        <label className="f">{ta ? "பயனர் ஐடி" : "User ID"}<input autoCapitalize="none" value={u} onChange={(e) => setU(e.target.value)} /></label>
        <button className="btn go block" disabled={!c.trim() || !u.trim()} onClick={() => run(async () => { const r = await api.post<{ message: string }>("/api/auth/forgot", { company: c.trim(), user_id: u.trim() }); setNote(r.message); setStep(2); })}>{ta ? "குறியீடு அனுப்பு" : "Send code"}</button></>}
      {step === 2 && <>{note && <div className="okbox">{note}</div>}
        <label className="f">{ta ? "6 இலக்க குறியீடு" : "6-digit code"}<input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></label>
        <label className="f">{ta ? "புதிய கடவுச்சொல்" : "New password"}<input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <button className="btn go block" disabled={code.length !== 6 || pw.length < 6} onClick={() => run(async () => { await api.post("/api/auth/reset", { company: c.trim(), user_id: u.trim(), code, new_password: pw }); setStep(3); })}>{ta ? "சேமி" : "Save"}</button></>}
      {step === 3 && <div className="okbox">{ta ? "கடவுச்சொல் மாற்றப்பட்டது. இப்போது உள்ளே செல்லவும்." : "Password changed. You can sign in now."}</div>}
      <button className="btn ghost block" style={{ marginTop: 12 }} onClick={onBack}>← {ta ? "உள்நுழைவு" : "Sign in"}</button></AuthFrame>
  );
}
