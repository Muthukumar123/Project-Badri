import { useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import { api, ApiErr, fmtDate, rupees, todayISO } from "./api";
import { useLang } from "./i18n";
import { Err, Loading } from "./ui";

interface Col { key: string; label: string; ta: string; kind: "text" | "money" | "int" | "date" }
interface Rep { code: string; title: string; ta: string; group: string }
const GROUPS: Record<string, [string, string]> = { Sales: ["விற்பனை", "Sales"], Money: ["பணம்", "Money"], Stock: ["சரக்கு", "Stock"], Buying: ["கொள்முதல்", "Buying"] };
const addDays = (iso: string, n: number) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Reports for the owner, office, auditor and (own figures only) the salesman. What a person sees depends on the role, and the server enforces it. */
export function Reports() {
  const [lang] = useLang(); const ta = lang === "ta";
  const [list, setList] = useState<Rep[] | null>(null); const [code, setCode] = useState<string | null>(null);
  const [from, setFrom] = useState(addDays(todayISO(), -29)); const [to, setTo] = useState(todayISO()); const [days, setDays] = useState(60);
  const [data, setData] = useState<any | null>(null); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { api.get<Rep[]>("/api/reports").then(setList).catch((e) => setErr(e instanceof ApiErr ? e.message : "Error")); }, []);
  useEffect(() => {
    if (!code) return; setBusy(true); setErr(null);
    api.get<any>(`/api/reports/${code}?from=${from}&to=${to}&days=${days}`).then(setData).catch((e) => setErr(e instanceof ApiErr ? e.message : "Error")).finally(() => setBusy(false));
  }, [code, from, to, days]);
  if (!list) return <div className="page"><Err msg={err} /><Loading /></div>;
  const cur = list.find((r) => r.code === code);
  const cell = (c: Col, v: any) => v == null ? "" : c.kind === "money" ? rupees(Number(v)) : c.kind === "date" ? fmtDate(String(v)) : String(v);
  if (!cur) return (
    <div className="page"><Err msg={err} />
      {Object.keys(GROUPS).filter((g) => list.some((r) => r.group === g)).map((g) => <div className="card" key={g}><h2>{GROUPS[g]![ta ? 0 : 1]}</h2>
        {list.filter((r) => r.group === g).map((r) => <button key={r.code} className="btn ghost block" style={{ marginTop: 8, textAlign: "left" }} onClick={() => { setData(null); setCode(r.code); }}>{ta ? r.ta : r.title}</button>)}</div>)}</div>
  );
  const dated = !["stock_on_hand", "near_expiry", "dues_aging"].includes(cur.code);
  return (
    <div className="page"><button className="btn ghost" onClick={() => { setCode(null); setData(null); }}>← {ta ? "அறிக்கைகள்" : "Reports"}</button>
      <div className="card"><h2>{ta ? cur.ta : cur.title}</h2>
        {dated && <div className="row" style={{ gap: 8 }}><label className="f grow">{ta ? "முதல்" : "From"}<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label><label className="f grow">{ta ? "வரை" : "To"}<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label></div>}
        {cur.code === "near_expiry" && <label className="f">{ta ? "எத்தனை நாட்களுக்குள்" : "Within how many days"}<input type="number" min={1} max={365} value={days} onChange={(e) => setDays(Math.max(1, Math.min(365, Number(e.target.value) || 60)))} /></label>}
        <Err msg={err} />
        {data && <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <a className="btn ghost" href={`/api/reports/${cur.code}?format=csv&from=${from}&to=${to}&days=${days}`}><Download size={18} aria-hidden /> {ta ? "Excel / CSV" : "Download CSV"}</a>
          <button className="btn ghost no-print" onClick={() => window.print()}><Printer size={18} aria-hidden /> {ta ? "அச்சிடு / PDF" : "Print / PDF"}</button>
        </div>}</div>
      {busy && !data ? <Loading /> : data && (
        <div className="card" style={{ overflowX: "auto" }}>
          {data.rows.length === 0 ? <div className="muted">{ta ? "தரவு இல்லை" : "No data for this period"}</div> :
            <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr>{data.columns.map((c: Col) => <th key={c.key} style={{ textAlign: c.kind === "money" || c.kind === "int" ? "right" : "left", padding: "6px 8px", borderBottom: "2px solid var(--line)" }}>{ta ? c.ta : c.label}</th>)}</tr></thead>
              <tbody>{data.rows.map((r: any, i: number) => <tr key={i}>{data.columns.map((c: Col) => <td key={c.key} className={c.kind === "money" || c.kind === "int" ? "num" : ""} style={{ textAlign: c.kind === "money" || c.kind === "int" ? "right" : "left", padding: "6px 8px", borderBottom: "1px solid var(--line)" }}>{cell(c, r[c.key])}</td>)}</tr>)}</tbody>
              {Object.keys(data.totals).length > 0 && <tfoot><tr>{data.columns.map((c: Col, i: number) => <td key={c.key} className="num" style={{ textAlign: c.kind === "money" || c.kind === "int" ? "right" : "left", padding: "6px 8px", fontWeight: 700 }}>{i === 0 ? (ta ? "மொத்தம்" : "Total") : data.totals[c.key] != null ? cell(c, data.totals[c.key]) : ""}</td>)}</tr></tfoot>}</table>}</div>)}</div>
  );
}
