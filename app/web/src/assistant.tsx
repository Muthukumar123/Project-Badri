import { useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { api, ApiErr, rupees } from "./api";
import { useLang } from "./i18n";
const tasks = [
 ["orders","புதிய ஆர்டர்கள்","New orders"],
 ["dues","தாமதமான பாக்கி","Overdue money"],
 ["expiry","30 நாளில் காலாவதி / ஏற்கனவே காலாவதி","Expired or expiring within 30 days"],
 ["handover","நிலுவை பண ஒப்படைப்பு","Pending cash handovers"],
 ["sales","இன்றைய பில் விற்பனை","Today's billed sales"],
 ["collections","இன்று உறுதியான வசூல்","Today's cleared collections"],
 ["overdue_shops","பாக்கி தாமதமான கடைகள்","Shops with overdue money"],
 ["pending_collections","இன்று உறுதியாகாத வசூல்","Today’s pending collections"],
 ["upi_pending","சரிபார்க்க வேண்டிய UPI","UPI payments awaiting verification"]
] as const;
type Answer = {supported:boolean;usedAI:boolean;today:string;choice?:string;value?:number;unit?:string;target?:string;message?:string};
export function Assistant({allowed}:{allowed:string[]}) {
 const [lang]=useLang(); const ta=lang==="ta"; const [question,setQuestion]=useState("");const [answer,setAnswer]=useState<Answer|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState(""); const [consent,setConsent]=useState(false);
 const ask=async(q:string,allowExternal=false)=>{if(busy||!q.trim())return;setBusy(true);if(allowExternal)setConsent(false);setError("");setAnswer(null);try{setAnswer(await api.post<Answer>("/api/assistant",{question:q,lang,allowExternal}));}catch(e){if(e instanceof ApiErr&&["ai_unavailable","ai_config"].includes(e.code))setError(e.message);else if(e instanceof ApiErr&&e.status===429)setError(ta?"சிறிது நேரம் கழித்து மீண்டும் முயலவும்.":"Too many requests. Try again in a minute.");else setError(ta?"தகவலை பெற முடியவில்லை. மீண்டும் முயலவும்.":"Could not retrieve information. Try a task button or retry.");}finally{setBusy(false);}};
 return <section className="card full-w trader-assistant">
  <h2><Sparkles size={22} aria-hidden />{ta?"என் வணிக உதவியாளர்":"My business assistant"}</h2>
  <p className="muted">{ta?"இன்றைய வேலைகளை பாருங்கள். AI இயக்கப்பட்டிருந்தால் தமிழிலும் கேட்கலாம்.":"Choose a task to see live business data. Ask in Tamil or English when AI is enabled."}</p>
  <div className="assistant-tasks">{tasks.map(t=><button key={t[0]} type="button" disabled={busy} onClick={()=>void ask(t[0])}>{t[ta?1:2]}</button>)}</div>
  <form className="assistant-form" onSubmit={e=>{e.preventDefault();if(consent)void ask(question,true);}}><label className="f">{ta?"உங்கள் கேள்வி":"Your question"}<input maxLength={400} value={question} onChange={e=>setQuestion(e.target.value)} placeholder={ta?"எவ்வளவு பாக்கி தாமதமாகியுள்ளது?":"How much money is overdue?"}/></label><label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} /> {ta?"இந்தக் கேள்வியை Azure AI-க்கு அனுப்ப ஒப்புக்கொள்கிறேன்.":"I agree to send this question to Azure AI."}</label><button className="btn" disabled={busy||!question.trim()||!consent}>{ta?"கேள்":"Ask"}</button></form>
  <p className="muted">{ta?"கேள்வியில் வாடிக்கையாளர் தனிப்பட்ட தகவலை உள்ளிட வேண்டாம்.":"Do not enter customer personal information. Questions may be sent to Azure AI if enabled."}</p>
  <div aria-live="polite">{busy&&(ta?"தகவல் பெறுகிறது…":"Retrieving information…")}{error&&<p className="err">{error}</p>}{answer&&(answer.supported?<div className="assistant-answer"><span>{tasks.find(t=>t[0]===answer.choice)?.[ta?1:2]} · {answer.today}</span><strong className="num">{answer.unit==="paise"?rupees(answer.value??0):answer.value}</strong><small>{answer.usedAI?(ta?"AI தேர்ந்தெடுத்த நேரடி தரவு":"AI-selected live data"):(ta?"நேரடி தரவு":"Live data")}</small>{answer.target&&allowed.includes(answer.target)&&<a href={answer.target}>{ta?"விவரம் பார்":"View details"} <ArrowRight size={16} aria-hidden /></a>}</div>:<p>{answer.message}</p>)}</div>
 </section>;
}
