import { useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { api, rupees } from "./api";
import { useLang } from "./i18n";
const tasks = [
 ["orders","புதிய ஆர்டர்கள்","New orders"],
 ["dues","தாமதமான பாக்கி","Overdue money"],
 ["expiry","30 நாளில் காலாவதி / ஏற்கனவே காலாவதி","Expired or expiring within 30 days"],
 ["handover","நிலுவை பண ஒப்படைப்பு","Pending cash handovers"],
 ["sales","இன்றைய பில் விற்பனை","Today's billed sales"],
 ["collections","இன்று உறுதியான வசூல்","Today's cleared collections"]
] as const;
type Answer = {supported:boolean;usedAI:boolean;today:string;choice?:string;value?:number;unit?:string;target?:string;message?:string};
type Workflows = {today:string;collections:{name:string;code:string;amount_paise:number;oldest_due:string}[];stock:{name:string;batch_no:string;expiry_date:string;qty_pcs:number}[];purchase:{name:string;invoice_no:string;status:string;total_paise:number;printed_total_paise:number}[];closing:{handover_no:string;status:string;expected_paise:number;counted_paise:number;unexplained_paise:number}[]};
export function Assistant({allowed}:{allowed:string[]}) {
 const [lang]=useLang(); const ta=lang==="ta"; const [question,setQuestion]=useState("");const [answer,setAnswer]=useState<Answer|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 const [workflows,setWorkflows]=useState<Workflows|null>(null);
 const ask=async(q:string)=>{if(busy||!q.trim())return;setBusy(true);setError("");setAnswer(null);try{setAnswer(await api.post<Answer>("/api/assistant",{question:q,lang}));}catch{setError(ta?"தகவலை பெற முடியவில்லை. மீண்டும் முயலவும்.":"Could not retrieve information. Try a task button or retry.");}finally{setBusy(false);}};
 const loadWorkflows=async()=>{setBusy(true);setError("");try{setWorkflows(await api.get<Workflows>("/api/assistant/workflows"));}catch{setError(ta?"வேலைப் பட்டியலை பெற முடியவில்லை.":"Could not load workflow reviews.");}finally{setBusy(false);}};
 return <section className="card full-w trader-assistant">
  <h2><Sparkles size={22} aria-hidden />{ta?"என் வணிக உதவியாளர்":"My business assistant"}</h2>
  <p className="muted">{ta?"இன்றைய வேலைகளை தேர்வு செய்யுங்கள் அல்லது எளிய தமிழில் கேளுங்கள்.":"Choose a task or ask a simple question about today's sales, collections, overdue money, expiry, new orders or pending handovers."}</p>
  <div className="assistant-tasks">{tasks.map(t=><button key={t[0]} type="button" disabled={busy} onClick={()=>void ask(t[0])}>{t[ta?1:2]}</button>)}</div>
  <form className="assistant-form" onSubmit={e=>{e.preventDefault();void ask(question);}}><label className="f">{ta?"உங்கள் கேள்வி":"Your question"}<input maxLength={400} value={question} onChange={e=>setQuestion(e.target.value)} placeholder={ta?"எவ்வளவு பாக்கி தாமதமாகியுள்ளது?":"How much money is overdue?"}/></label><button className="btn" disabled={busy||!question.trim()}>{ta?"கேள்":"Ask"}</button></form>
  <p className="muted">{ta?"கேள்வியில் வாடிக்கையாளர் தனிப்பட்ட தகவலை உள்ளிட வேண்டாம்.":"Do not enter customer personal information. Questions may be sent to Azure AI if enabled."}</p>
  <div aria-live="polite">{busy&&(ta?"தகவல் பெறுகிறது…":"Retrieving information…")}{error&&<p className="err">{error}</p>}{answer&&(answer.supported?<div className="assistant-answer"><span>{tasks.find(t=>t[0]===answer.choice)?.[ta?1:2]} · {answer.today}</span><strong className="num">{answer.unit==="paise"?rupees(answer.value??0):answer.value}</strong><small>{answer.usedAI?(ta?"AI தேர்ந்தெடுத்த நேரடி தரவு":"AI-selected live data"):(ta?"நேரடி தரவு":"Live data")}</small>{answer.target&&allowed.includes(answer.target)&&<a href={answer.target}>{ta?"விவரம் பார்":"View details"} <ArrowRight size={16} aria-hidden /></a>}</div>:<p>{answer.message}</p>)}</div>
  <button type="button" className="btn ghost" disabled={busy} onClick={()=>void loadWorkflows()}>{ta?"நான்கு வேலைப் பட்டியல்களைப் பார்":"Review four work queues"}</button>
  {workflows&&<div className="assistant-answer"><p>{ta?"இவை பரிந்துரைகள் மட்டும். செய்தி அனுப்பவோ, கணக்கை மாற்றவோ இல்லை.":"Review only: no messages are sent and no accounts are changed."}</p>
   <details><summary>{ta?"வசூல்":"Collections"} ({workflows.collections.length})</summary>{workflows.collections.map(x=><p key={x.code}>{x.name} · {rupees(x.amount_paise)} · {x.oldest_due}</p>)}</details>
   <details><summary>{ta?"காலாவதி சரக்கு":"Expiring stock"} ({workflows.stock.length})</summary>{workflows.stock.map((x,i)=><p key={i}>{x.name} · {x.batch_no} · {x.expiry_date} · {x.qty_pcs}</p>)}</details>
   <details><summary>{ta?"கொள்முதல் சரிபார்":"Purchase review"} ({workflows.purchase.length})</summary>{workflows.purchase.map((x,i)=><p key={i}>{x.name} · {x.invoice_no} · {x.status} · {rupees(x.total_paise)} {x.total_paise!==x.printed_total_paise?` / ${rupees(x.printed_total_paise)}`:""}</p>)}</details>
   <details><summary>{ta?"தினசரி ஒப்படைப்பு":"Daily closing"} ({workflows.closing.length})</summary>{workflows.closing.map(x=><p key={x.handover_no}>{x.handover_no} · {x.status} · {ta?"வித்தியாசம்":"Unexplained"}: {rupees(x.unexplained_paise)}</p>)}</details></div>}
 </section>;
}
