import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, PackagePlus, PackageCheck, Truck, Plus, ClipboardList, FileCheck2, ScanBarcode } from "lucide-react";
import { api, ApiErr, billLabel, fmtDate, rupees, toPaise, todayISO, type Me } from "./api";
import { useT } from "./i18n";
import { Blocked, Err, Loading, Stepper } from "./ui";
import { go } from "./field";

const msg = (e: unknown) => (e instanceof ApiErr ? e.message : "Error");
const useTa = () => (localStorage.getItem("lang") ?? "ta") === "ta";
const pname = (p: { name: string; name_ta?: string | null; product_name?: string; product_name_ta?: string | null }, ta: boolean) => ta ? (p.name_ta ?? p.product_name_ta) || (p.name ?? p.product_name) : (p.name ?? p.product_name);
/** 130 pieces in cartons of 20 reads "6 × 20 + 10". Without a carton size it is just the pieces. */
const cartonText = (n: number, pack: number | null, pcs: string) => pack && Math.abs(n) >= pack ? `${Math.trunc(n / pack)} × ${pack}${n % pack ? ` + ${Math.abs(n % pack)}` : ""}` : `${n} ${pcs}`;
const can = (me: Me, p: string) => me.roles.includes("Owner") || me.permissions.includes(p);

interface StockRow { id: string; sku_code: string; name: string; name_ta: string | null; mrp_paise: number; on_hand_pcs: number; damaged_pcs: number; reserved_pcs: number; available_pcs: number; waiting_pcs: number; pack_pcs: number | null; next_expiry: string | null; gst_rate_bp: number }

// ---------------------------------------------------------------- stock on the shelf
export function Stock({ me }: { me: Me }) {
  const t = useT(); const ta = useTa(); const [rows, setRows] = useState<StockRow[] | null>(null); const [err, setErr] = useState<string | null>(null); const [q, setQ] = useState("");
  const [count, setCount] = useState<{ id: string; qty: string; reason: string } | null>(null); const [recent, setRecent] = useState<any[]>([]);
  const [scanCode, setScanCode] = useState(""); const [scanResult, setScanResult] = useState<any>(null); const [scanning, setScanning] = useState(false);
  const load = () => { api.get<StockRow[]>("/api/stock").then(setRows).catch((e) => setErr(msg(e))); api.get<any[]>("/api/goods-receipts").then(setRecent).catch(() => undefined); };
  useEffect(() => { load(); }, []);
  const shown = (rows ?? []).filter((r) => !q || (r.name + (r.name_ta ?? "") + r.sku_code).toLowerCase().includes(q.toLowerCase()));
  const waiting = (rows ?? []).filter((r) => r.waiting_pcs > 0);
  const saveCount = async () => { if (!count) return; setErr(null); try { await api.post("/api/stock/adjust", { product_id: count.id, counted_pcs: Number(count.qty), reason: count.reason }); setCount(null); load(); } catch (e) { setErr(msg(e)); } };
  return (
    <div className="page"><Err msg={err} />
      {can(me, "stock.receive") && <button className="btn go big block" onClick={() => go("#/receive")}><PackagePlus size={34} aria-hidden />{t("receiveGoods")}</button>}
      {waiting.length > 0 && <div className="card"><h2>{t("toOrder")}</h2>{waiting.map((r) => <div key={r.id} className="row"><span className="grow">{pname(r, ta)}</span><span className="pill stop">{r.waiting_pcs} {t("pcs")}</span></div>)}</div>}
      <input placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("search")} />
      <div className="card" style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <ScanBarcode size={22} />
        <input style={{ flex: 1 }} placeholder={ta ? "பார்கோட் / SKU உள்ளிடு" : "Barcode or SKU"} value={scanCode} onChange={(e) => setScanCode(e.target.value)} onKeyDown={async (e) => { if (e.key === "Enter" && scanCode.trim()) { setScanning(true); setScanResult(null); try { setScanResult(await api.get<any>(`/api/products/scan?code=${encodeURIComponent(scanCode.trim())}`)); } catch { setScanResult({ error: true }); } finally { setScanning(false); } } }} />
        <button className="btn go" disabled={scanning || !scanCode.trim()} onClick={async () => { setScanning(true); setScanResult(null); try { setScanResult(await api.get<any>(`/api/products/scan?code=${encodeURIComponent(scanCode.trim())}`)); } catch { setScanResult({ error: true }); } finally { setScanning(false); } }}>{scanning ? "…" : ta ? "தேடு" : "Scan"}</button>
      </div>
      {scanResult && !scanResult.error && <div className="card" style={{ borderLeft: "4px solid var(--go)" }}>
        <div className="row"><div className="grow"><b>{pname(scanResult, ta)}</b><div className="muted">{scanResult.sku_code}{scanResult.barcode ? ` · ${scanResult.barcode}` : ""}</div></div>
          <div style={{ textAlign: "right" }}><div className="num" style={{ fontSize: 22 }}>{scanResult.on_hand_pcs}</div><div className="muted">{ta ? "கையிருப்பு" : "on hand"}</div></div></div>
        {scanResult.damaged_pcs > 0 && <span className="pill wait">{ta ? "சேதம்" : "Damaged"} {scanResult.damaged_pcs}</span>}
        {scanResult.batches?.length > 0 && <div style={{ marginTop: 6 }}>{scanResult.batches.map((b: any, i: number) => <div key={i} className="row muted" style={{ fontSize: "0.85em" }}><span className="grow">{b.batch_no}{b.expiry_date ? ` · ⏳ ${fmtDate(b.expiry_date)}` : ""}</span><span>{b.good_pcs} pcs</span></div>)}</div>}
      </div>}
      {scanResult?.error && <div className="card" style={{ borderLeft: "4px solid var(--stop)" }}><div className="muted">{ta ? "பொருள் கிடைக்கவில்லை" : "Product not found"}</div></div>}
      {!rows && !err && <Loading />}
      {shown.map((r) => (
        <div key={r.id} className="card">
          <div className="row"><div className="grow"><b><a href={`#/product/${r.id}`} style={{ color: "inherit" }}>{pname(r, ta)}</a></b><div className="muted">{r.sku_code}{r.next_expiry ? ` · ⏳ ${fmtDate(r.next_expiry)}` : ""}</div></div>
            <div style={{ textAlign: "right" }}><div className="num" style={{ fontSize: 24, color: r.on_hand_pcs < 0 ? "var(--stop)" : undefined }}>{r.on_hand_pcs}</div><div className="muted">{cartonText(r.on_hand_pcs, r.pack_pcs, t("pcs"))}</div></div></div>
          <div className="row" style={{ flexWrap: "wrap", gap: 6, marginTop: 6 }}>
            <span className="pill go">{t("availableQty")} {r.available_pcs}</span>
            {r.reserved_pcs > 0 && <span className="pill info">{t("setAside")} {r.reserved_pcs}</span>}
            {r.waiting_pcs > 0 && <span className="pill stop">{t("waitingShops")} {r.waiting_pcs}</span>}
            {r.damaged_pcs > 0 && <span className="pill wait">{t("damagedStock")} {r.damaged_pcs}</span>}
            {can(me, "stock.adjust") && <button className="btn ghost" style={{ marginLeft: "auto" }} onClick={() => setCount(count?.id === r.id ? null : { id: r.id, qty: String(Math.max(0, r.on_hand_pcs)), reason: "" })}><ClipboardList size={18} aria-hidden /> {t("countStock")}</button>}</div>
          {count?.id === r.id && <div style={{ marginTop: 8 }}>
            <label className="f">{t("countedPcs")}<input inputMode="numeric" value={count.qty} onChange={(e) => setCount({ ...count, qty: e.target.value.replace(/\D/g, "") })} /></label>
            <label className="f">{t("reasonLabel")}<input value={count.reason} onChange={(e) => setCount({ ...count, reason: e.target.value })} /></label>
            <button className="btn go block" style={{ marginTop: 8 }} disabled={count.qty === "" || count.reason.trim().length < 3} onClick={saveCount}>{t("save")}</button></div>}
        </div>))}
      {can(me, "master.write") && <AddProduct onDone={load} />}
      {recent.length > 0 && <div className="card"><h2>{t("recentGoods")}</h2>{recent.slice(0, 8).map((g) => <div key={g.id} className="row" style={{ marginTop: 6 }}><div className="grow"><b>{g.supplier_name}</b><div className="muted">{g.invoice_no} · {fmtDate(g.invoice_date)} · {g.grn_no}</div></div><div style={{ textAlign: "right" }}><div className="num">{rupees(g.total_paise)}</div>{g.problem_pcs > 0 && <span className="pill wait">{g.problem_pcs}</span>}</div></div>)}</div>}
    </div>
  );
}

function AddProduct({ onDone }: { onDone: () => void }) {
  const t = useT(); const [f, setF] = useState({ sku: "", name: "", name_ta: "", hsn: "1806", mrp: "", gst: "18" }); const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState(false);
  const save = async () => { setErr(null); setOk(false); try { await api.post("/api/products", { sku_code: f.sku.trim(), name: f.name.trim(), name_ta: f.name_ta.trim() || undefined, hsn: f.hsn, mrp_paise: toPaise(f.mrp), gst_rate_bp: Math.round(Number(f.gst) * 100) }); setF({ ...f, sku: "", name: "", name_ta: "", mrp: "" }); setOk(true); onDone(); } catch (e) { setErr(msg(e)); } };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: e.target.value }); setOk(false); };
  return (
    <details className="card"><summary><b><Plus aria-hidden size={20} /> {t("addProduct")}</b></summary><Err msg={err} />{ok && <div className="okbox" role="status">✔</div>}
      <label className="f">{t("skuCode")}<input value={f.sku} onChange={set("sku")} /></label>
      <label className="f">{t("productName")}<input value={f.name} onChange={set("name")} /></label>
      <label className="f">{t("productName")} (தமிழ்)<input value={f.name_ta} onChange={set("name_ta")} /></label>
      <div className="grid2"><label className="f">HSN<input inputMode="numeric" value={f.hsn} onChange={set("hsn")} /></label><label className="f">{t("gstPct")}<input inputMode="decimal" value={f.gst} onChange={set("gst")} /></label></div>
      <label className="f">{t("mrp")}<input inputMode="decimal" value={f.mrp} onChange={set("mrp")} /></label>
      <button className="btn go block" style={{ marginTop: 10 }} disabled={!f.sku.trim() || !f.name.trim() || f.hsn.length < 4} onClick={save}>{t("save")}</button></details>
  );
}

// ---------------------------------------------------------------- goods arrive with the supplier's bill
interface Line { product_id: string; cartons: string; pack: string; loose: string; free: string; damaged: string; counted: string; rate: string; batch: string; expiry: string }
const blank = (): Line => ({ product_id: "", cartons: "", pack: "", loose: "", free: "", damaged: "", counted: "", rate: "", batch: "", expiry: "" });
const n = (s: string) => Number(s.replace(/\D/g, "") || "0");

export function Receive() {
  const t = useT(); const ta = useTa(); const [prods, setProds] = useState<StockRow[]>([]); const [sup, setSup] = useState<{ id: string; name: string }[]>([]); const [err, setErr] = useState<string | null>(null);
  const [supplier, setSupplier] = useState(""); const [billNo, setBillNo] = useState(""); const [billDate, setBillDate] = useState(todayISO()); const [vehicle, setVehicle] = useState(""); const [lines, setLines] = useState<Line[]>([blank()]);
  const [newSup, setNewSup] = useState(""); const [busy, setBusy] = useState(false); const [done, setDone] = useState<any>(null);
  const [fromFile, setFromFile] = useState<{ document_id?: string; unmatched: number } | null>(null);
  // A bill that was uploaded and read fills this form in, so the office only checks it instead of typing it
  useEffect(() => {
    let raw: string | null = null; try { raw = sessionStorage.getItem("ocrDraft"); sessionStorage.removeItem("ocrDraft"); } catch { /* private window */ }
    if (!raw) return;
    try {
      const d = JSON.parse(raw);
      if (d.supplier_id) setSupplier(d.supplier_id);
      if (d.invoice_no) setBillNo(String(d.invoice_no));
      if (d.date && /^\d{4}-\d{2}-\d{2}$/.test(d.date) && d.date <= todayISO()) setBillDate(d.date);
      const ls: Line[] = (d.lines ?? []).filter((l: any) => l.product_id).map((l: any) => ({
        ...blank(), product_id: l.product_id, loose: l.qty ? String(l.qty) : "",
        rate: l.unit_price_paise ? (l.unit_price_paise / 100).toFixed(2) : l.amount_paise && l.qty ? (l.amount_paise / l.qty / 100).toFixed(2) : "",
      }));
      if (ls.length) setLines(ls);
      setFromFile({ document_id: d.document_id, unmatched: (d.lines ?? []).filter((l: any) => !l.product_id).length });
    } catch { /* a draft that cannot be read is simply ignored */ }
  }, []);
  useEffect(() => { api.get<StockRow[]>("/api/stock").then(setProds).catch((e) => setErr(msg(e))); api.get<any[]>("/api/suppliers").then((s) => { setSup(s); if (s.length === 1) setSupplier(s[0].id); }).catch((e) => setErr(msg(e))); }, []);
  const upd = (i: number, x: Partial<Line>) => setLines(lines.map((l, k) => (k === i ? { ...l, ...x } : l)));
  const pick = (i: number, id: string) => { const p = prods.find((x) => x.id === id); upd(i, { product_id: id, pack: p?.pack_pcs ? String(p.pack_pcs) : lines[i]!.pack }); };
  const billed = (l: Line) => n(l.cartons) * n(l.pack) + n(l.loose);
  const ok = supplier && billNo.trim() && lines.every((l) => l.product_id && billed(l) > 0 && toPaise(l.rate) > 0);
  const addSupplier = async () => { try { const r = await api.post<{ id: string }>("/api/suppliers", { name: newSup.trim() }); setSup([...sup, { id: r.id, name: newSup.trim() }]); setSupplier(r.id); setNewSup(""); } catch (e) { setErr(msg(e)); } };
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      setDone(await api.post("/api/goods-receipts", { supplier_id: supplier, invoice_no: billNo.trim(), invoice_date: billDate, vehicle_no: vehicle.trim() || undefined, document_id: fromFile?.document_id,
        lines: lines.map((l) => ({ product_id: l.product_id, billed_pcs: billed(l), free_pcs: n(l.free), damaged_pcs: n(l.damaged), counted_pcs: l.counted !== "" ? n(l.counted) : undefined, rate_paise: toPaise(l.rate), batch_no: l.batch.trim() || undefined, expiry_date: l.expiry || undefined, pack_pcs: n(l.pack) || undefined })) }));
    } catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  if (done) return (
    <div className="page"><div className="okbox" role="status"><div style={{ fontSize: 22 }}>✔ {t("goodsSaved")}</div><div className="num">{done.grn_no} · {rupees(done.total_paise)}</div>
      {done.claim_paise > 0 && <div style={{ marginTop: 6 }}>{t("claimOpen")}: {rupees(done.claim_paise)}</div>}
      {done.orders_filled > 0 && <div style={{ marginTop: 6 }}>{t("pending")}: {done.orders_filled}</div>}</div>
      <button className="btn go big block" onClick={() => go("#/stock")}>{t("stock")}</button></div>);
  return (
    <div className="page"><button className="btn ghost" onClick={() => go("#/stock")}><ArrowLeft aria-hidden /> {t("back")}</button><Err msg={err} />
      {fromFile && <div className="notice" role="status"><FileCheck2 size={20} aria-hidden /><div>{t("filledFromBill")}{fromFile.unmatched > 0 ? ` · ${fromFile.unmatched} ${t("linesNotMatched")}` : ""}</div></div>}
      <div className="card">
        <label className="f">{t("supplier")}<select value={supplier} onChange={(e) => setSupplier(e.target.value)}><option value="">—</option>{sup.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <div className="row" style={{ marginTop: 8 }}><input className="grow" placeholder={t("addSupplier")} value={newSup} onChange={(e) => setNewSup(e.target.value)} /><button className="btn ghost" disabled={newSup.trim().length < 2} onClick={addSupplier}><Plus aria-hidden /></button></div>
        <div className="grid2"><label className="f">{t("billNo")}<input value={billNo} onChange={(e) => setBillNo(e.target.value)} /></label><label className="f">{t("billDate")}<input type="date" max={todayISO()} value={billDate} onChange={(e) => setBillDate(e.target.value)} /></label></div>
        <label className="f">{t("vehicleNo")}<input value={vehicle} onChange={(e) => setVehicle(e.target.value.toUpperCase())} /></label>
      </div>
      {lines.map((l, i) => (
        <div key={i} className="card">
          <label className="f">{t("productName")}<select value={l.product_id} onChange={(e) => pick(i, e.target.value)}><option value="">—</option>{prods.map((p) => <option key={p.id} value={p.id}>{pname(p, ta)}</option>)}</select></label>
          <div className="grid2" style={{ marginTop: 8 }}>
            <label className="f">{t("cartons")}<input inputMode="numeric" value={l.cartons} onChange={(e) => upd(i, { cartons: e.target.value })} /></label>
            <label className="f">{t("packSize")}<input inputMode="numeric" value={l.pack} onChange={(e) => upd(i, { pack: e.target.value })} /></label>
            <label className="f">{t("loosePcs")}<input inputMode="numeric" value={l.loose} onChange={(e) => upd(i, { loose: e.target.value })} /></label>
            <label className="f">{t("ratePc")}<input inputMode="decimal" value={l.rate} onChange={(e) => upd(i, { rate: e.target.value })} /></label>
            <label className="f">{t("freePcs")}<input inputMode="numeric" value={l.free} onChange={(e) => upd(i, { free: e.target.value })} /></label>
            <label className="f">{t("damagedPcs")}<input inputMode="numeric" value={l.damaged} onChange={(e) => upd(i, { damaged: e.target.value })} /></label>
          </div>
          <details style={{ marginTop: 8 }}><summary className="muted">{t("batchNo")} · {t("expiryDate")} · {t("countedPcs")}</summary>
            <label className="f">{t("batchNo")}<input value={l.batch} onChange={(e) => upd(i, { batch: e.target.value })} /></label>
            <label className="f">{t("expiryDate")}<input type="date" value={l.expiry} onChange={(e) => upd(i, { expiry: e.target.value })} /></label>
            <label className="f">{t("countedPcs")}<input inputMode="numeric" value={l.counted} onChange={(e) => upd(i, { counted: e.target.value })} /></label></details>
          <div className="row" style={{ marginTop: 8 }}><b className="grow">= {billed(l)} {t("pcs")}</b>{billed(l) > 0 && toPaise(l.rate) > 0 && <span className="num">{rupees(billed(l) * toPaise(l.rate))}</span>}{lines.length > 1 && <button className="btn ghost" onClick={() => setLines(lines.filter((_, k) => k !== i))}>✕</button>}</div>
        </div>))}
      <button className="btn ghost block" onClick={() => setLines([...lines, blank()])}><Plus aria-hidden /> {t("addLine")}</button>
      <button className="btn go big block" disabled={!ok || busy} onClick={submit}><PackageCheck size={30} aria-hidden />{t("saveGoods")}</button>
    </div>
  );
}

// ---------------------------------------------------------------- a shop orders several items
export function OrderScreen({ id }: { id: string }) {
  const t = useT(); const ta = useTa(); const [prods, setProds] = useState<StockRow[] | null>(null); const [rates, setRates] = useState<Record<string, number>>({}); const [shop, setShop] = useState<any>(null);
  const [qty, setQty] = useState<Record<string, number>>({}); const [rate, setRate] = useState<Record<string, string>>({}); const [q, setQ] = useState(""); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [placed, setPlaced] = useState<any>(null);
  useEffect(() => {
    api.get<StockRow[]>("/api/stock").then(setProds).catch((e) => setErr(msg(e)));
    api.get<Record<string, number>>(`/api/retailers/${id}/last-rates`).then(setRates).catch(() => undefined);
    api.get<any[]>("/api/retailers?limit=200").then((l) => setShop(l.find((r) => r.id === id))).catch(() => undefined);
  }, [id]);
  const rateOf = (p: StockRow) => (rate[p.id] !== undefined ? toPaise(rate[p.id]!) : rates[p.id] ?? p.mrp_paise);
  const shown = (prods ?? []).filter((p) => !q || (p.name + (p.name_ta ?? "") + p.sku_code).toLowerCase().includes(q.toLowerCase()));
  const chosen = (prods ?? []).filter((p) => (qty[p.id] ?? 0) > 0);
  const total = chosen.reduce((s, p) => s + (qty[p.id] ?? 0) * rateOf(p), 0);
  const place = async () => {
    setBusy(true); setErr(null);
    try { setPlaced(await api.post("/api/orders", { retailer_id: id, lines: chosen.map((p) => ({ product_id: p.id, qty_pcs: qty[p.id], rate_paise: rateOf(p) })) }, { "Idempotency-Key": `ord-${id}-${JSON.stringify(qty)}-${todayISO()}` })); }
    catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  if (placed) {
    const wait = placed.lines.filter((l: any) => l.waiting_pcs > 0);
    return (
      <div className="page"><div className="okbox" role="status"><div style={{ fontSize: 22 }}>✔ {t("orderPlaced")}</div><div className="num">{placed.order_no}</div></div>
        <div className="card">{placed.lines.map((l: any) => <div key={l.id} className="row" style={{ marginTop: 4 }}><span className="grow">{pname(l, ta)}</span><span className="num">{l.qty_pcs}</span>{l.waiting_pcs > 0 ? <span className="pill stop">{l.waiting_pcs} {t("pending")}</span> : <span className="pill go">✔</span>}</div>)}</div>
        {wait.length > 0 && <div className="notice" role="status">{t("stayPending")}</div>}
        <button className="btn go big block" onClick={() => go(`#/shop/${id}`)}>{t("back")}</button></div>);
  }
  return (
    <div className="page"><button className="btn ghost" onClick={() => go(`#/shop/${id}`)}><ArrowLeft aria-hidden /> {t("back")}</button>
      {shop && <h2>{(ta && shop.name_ta) || shop.name}</h2>}<Err msg={err} />
      <input placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("search")} />{!prods && !err && <Loading />}
      {shown.map((p) => { const v = qty[p.id] ?? 0; return (
        <div key={p.id} className="card">
          <div className="row"><div className="grow"><b>{pname(p, ta)}</b><div className="muted">{t("availableQty")}: {Math.max(0, p.available_pcs)}{p.pack_pcs ? ` · ${p.pack_pcs}/${t("cartons")}` : ""}</div></div>
            <Stepper value={v} onChange={(x) => setQty({ ...qty, [p.id]: x })} step={1} /></div>
          {v > 0 && <div className="row" style={{ marginTop: 8, gap: 8, flexWrap: "wrap" }}>
            {p.pack_pcs && <button className="btn ghost" onClick={() => setQty({ ...qty, [p.id]: v + p.pack_pcs! })}>+ {t("cartons")} ({p.pack_pcs})</button>}
            <label className="f grow" style={{ minWidth: 120 }}>{t("ratePc")}<input inputMode="decimal" value={rate[p.id] ?? String(rateOf(p) / 100)} onChange={(e) => setRate({ ...rate, [p.id]: e.target.value })} /></label>
            {v > Math.max(0, p.available_pcs) && <span className="pill stop">{v - Math.max(0, p.available_pcs)} {t("pending")}</span>}</div>}
        </div>); })}
      {chosen.length > 0 && <div className="card" style={{ position: "sticky", bottom: 70 }}><div className="row"><b className="grow">{chosen.length}</b><span className="num" style={{ fontSize: 22 }}>{rupees(total)}</span></div>
        <button className="btn go big block" style={{ marginTop: 8 }} disabled={busy} onClick={place}>{t("placeOrder")}</button></div>}
    </div>
  );
}

// ---------------------------------------------------------------- the packer's list
export function Pack({ me }: { me?: Me }) {
  const t = useT(); const ta = useTa(); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState<string | null>(null);
  const load = () => api.get<any[]>("/api/pack-list").then(setRows).catch((e) => setErr(msg(e)));
  useEffect(() => { load(); }, []);
  const byBeat = useMemo(() => { const m = new Map<string, any[]>(); for (const o of rows ?? []) { const k = o.beat_name ?? "—"; m.set(k, [...(m.get(k) ?? []), o]); } return [...m.entries()]; }, [rows]);
  const [blocked, setBlocked] = useState<{ id: string; code: string; message: string } | null>(null);
  const pack = async (o: any, creditOverride?: string) => {
    setErr(null); setOk(null); setBlocked(null);
    try { const r = await api.post<{ bill_no: string }>(`/api/orders/${o.id}/pack`, { credit_override_reason: creditOverride }); setOk(`${t("billMade")}: ${billLabel(r.bill_no)}`); load(); }
    catch (e) { if (e instanceof ApiErr && ["credit_limit", "no_stock"].includes(e.code)) setBlocked({ id: o.id, code: e.code, message: e.message }); else setErr(msg(e)); }
  };
  return (
    <div className="page"><Err msg={err} />{ok && <div className="okbox" role="status">✔ {ok}</div>}{!rows && !err && <Loading />}
      {rows && !rows.length && <div className="card muted">{t("nothingToPack")}</div>}
      {byBeat.map(([beat, orders]) => <div key={beat}><h2>{beat}</h2>
        {orders.map((o) => <div key={o.id} className="card">
          <div className="row"><div className="grow"><b>{(ta && o.retailer_name_ta) || o.retailer_name}</b><div className="muted">{o.order_no} · {o.village ?? ""}</div></div></div>
          {o.lines.filter((l: any) => l.reserved_pcs > 0 || l.waiting_pcs > 0).map((l: any) => <div key={l.id} className="row" style={{ marginTop: 6 }}><span className="grow">{pname(l, ta)}</span>
            {l.reserved_pcs > 0 && <span className="num" style={{ fontSize: 22 }}>{l.reserved_pcs}</span>}{l.waiting_pcs > 0 && <span className="pill stop">{l.waiting_pcs} {t("pending")}</span>}</div>)}
          <button className="btn go big block" style={{ marginTop: 10 }} onClick={() => pack(o)}><PackageCheck size={30} aria-hidden />{t("packedBill")}</button>
          {blocked && blocked.id === o.id && <div style={{ marginTop: 10 }}><Blocked code={blocked.code} message={blocked.message} canAllow={!!me && (me.roles.includes("Owner") || me.permissions.includes("retailer.credit_limit"))} onAllow={(r) => pack(o, r)} /></div>}</div>)}</div>)}
    </div>
  );
}

// ---------------------------------------------------------------- the person delivering
export function Deliver() {
  const t = useT(); const ta = useTa(); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null); const [prob, setProb] = useState<Record<string, { short: number; dmg: number }>>({}); const [who, setWho] = useState("");
  const load = () => api.get<any[]>("/api/deliveries/pending").then(setRows).catch((e) => setErr(msg(e)));
  useEffect(() => { load(); }, []);
  const send = async (inv: any, withProblems: boolean) => {
    setErr(null); setOk(null);
    try {
      const lines = withProblems ? inv.lines.map((l: any) => ({ invoice_line_id: l.id, short_pcs: prob[l.id]?.short ?? 0, damaged_pcs: prob[l.id]?.dmg ?? 0 })).filter((l: any) => l.short_pcs + l.damaged_pcs > 0) : [];
      const r = await api.post<{ credit_paise: number }>(`/api/invoices/${inv.id}/delivery`, { lines, receiver_name: who.trim() || undefined });
      setOk(r.credit_paise > 0 ? `${t("deliveryDone")}. ${t("creditAsked")}: ${rupees(r.credit_paise)}` : t("deliveryDone")); setOpen(null); setWho(""); load();
    } catch (e) { setErr(msg(e)); }
  };
  return (
    <div className="page"><Err msg={err} />{ok && <div className="okbox" role="status">✔ {ok}</div>}{!rows && !err && <Loading />}
      {rows && !rows.length && <div className="card muted">{t("nothingPending")}</div>}
      {rows && <PrintSheets rows={rows} />}
      {rows?.map((i) => <div key={i.id} className="card">
        <div className="row"><Truck aria-hidden size={22} /><div className="grow"><b>{(ta && i.retailer_name_ta) || i.retailer_name}</b><div className="muted">{billLabel(i.bill_no)} · {i.village ?? ""}</div></div><span className="num">{rupees(i.total_paise)}</span></div>
        {i.lines.map((l: any) => <div key={l.id} className="row muted" style={{ marginTop: 4 }}><span className="grow">{pname(l, ta)}</span><span className="num">{l.qty_pcs}{l.free_pcs > 0 ? ` +${l.free_pcs}` : ""}</span></div>)}
        {open === i.id ? <div style={{ marginTop: 8 }}>
          {i.lines.map((l: any) => <div key={l.id} style={{ marginTop: 8 }}><b>{pname(l, ta)}</b>
            <div className="row" style={{ gap: 12, flexWrap: "wrap" }}><div><div className="muted">{t("shortPcs")}</div><Stepper value={prob[l.id]?.short ?? 0} max={l.qty_pcs} onChange={(x) => setProb({ ...prob, [l.id]: { short: x, dmg: prob[l.id]?.dmg ?? 0 } })} /></div>
              <div><div className="muted">{t("damagedPcs")}</div><Stepper value={prob[l.id]?.dmg ?? 0} max={l.qty_pcs} onChange={(x) => setProb({ ...prob, [l.id]: { short: prob[l.id]?.short ?? 0, dmg: x } })} /></div></div></div>)}
          <label className="f" style={{ marginTop: 8 }}>{t("receiverName")}<input value={who} onChange={(e) => setWho(e.target.value)} /></label>
          <button className="btn wait big block" style={{ marginTop: 8 }} onClick={() => send(i, true)}>{t("confirmBtn")}</button></div>
          : <div className="grid2" style={{ marginTop: 10 }}><button className="btn go big" onClick={() => send(i, false)}>{t("deliveredAll")}</button><button className="btn wait big" onClick={() => setOpen(i.id)}>{t("problemBtn")}</button></div>}
      </div>)}
    </div>
  );
}

/** Paper sheets for the van: delivery list and collection list. The paper is only a carrier: the numbers written on it are typed back into the Deliver and Collect screens the same day. */
export function PrintSheets({ rows }: { rows: any[] }) {
  const [dues, setDues] = useState<any[] | null>(null); const [kind, setKind] = useState<"" | "delivery" | "collection">("");
  useEffect(() => { api.get<any[]>("/api/dues").then(setDues).catch(() => setDues([])); }, []);
  const print = (k: "delivery" | "collection") => { setKind(k); document.body.classList.add("printing"); setTimeout(() => { window.print(); document.body.classList.remove("printing"); setKind(""); }, 150); };
  const byVillage = <T extends { village?: string | null }>(xs: T[]) => { const m = new Map<string, T[]>(); for (const x of xs) { const v = x.village || "—"; m.set(v, [...(m.get(v) ?? []), x]); } return [...m.entries()]; };
  const today = fmtDate(todayISO());
  return <>
    <div className="card"><b>Paper sheets · தாள்கள்</b>
      <div className="muted">Print for the van. Write what happened on paper, then type it in the Deliver and Collect screens. · வண்டிக்கு அச்சிடுங்கள்; எழுதியதை அன்றே செயலியில் பதியுங்கள்.</div>
      <div className="grid2" style={{ marginTop: 8 }}><button className="btn big" onClick={() => print("delivery")} disabled={!rows.length}>Delivery sheet</button><button className="btn big" onClick={() => print("collection")} disabled={!dues?.length}>Collection sheet</button></div></div>
    {kind && <div className="printsheet">
      <h2>{kind === "delivery" ? "Delivery sheet · டெலிவரி தாள்" : "Collection sheet · வசூல் தாள்"} — {today}</h2>
      {kind === "delivery" ? byVillage(rows).map(([v, xs]) => <div key={v}><h3>{v}</h3>
        <table><thead><tr><th>Shop</th><th>Bill</th><th>Items (pcs)</th><th>Amount</th><th>Delivered</th><th>Short</th><th>Damaged</th><th>Cash / UPI</th><th>Sign</th></tr></thead>
          <tbody>{xs.map((i: any) => <tr key={i.id}><td>{i.retailer_name}</td><td>{billLabel(i.bill_no)}</td><td>{i.lines.map((l: any) => `${l.product_name} ${l.qty_pcs}${l.free_pcs > 0 ? `+${l.free_pcs}` : ""}`).join(", ")}</td><td className="num">{rupees(i.total_paise)}</td><td></td><td></td><td></td><td></td><td></td></tr>)}</tbody></table></div>)
        : byVillage(dues ?? []).map(([v, xs]) => <div key={v}><h3>{v}</h3>
        <table><thead><tr><th>Shop</th><th>Owes</th><th>Oldest due</th><th>Cash</th><th>UPI</th><th>Cheque no.</th><th>Sign</th></tr></thead>
          <tbody>{xs.map((d: any) => <tr key={d.retailer_id}><td>{d.name}</td><td className="num">{rupees(d.balance_paise)}</td><td>{d.oldest_due ? fmtDate(d.oldest_due) : ""}</td><td></td><td></td><td></td><td></td></tr>)}</tbody></table></div>)}
    </div>}
  </>;
}

// ---------------------------------------------------------------- new orders waiting to be confirmed (shop asks; owner, office or the beat's salesman confirms)
export function NewOrders() {
  const t = useT(); const ta = useTa(); const [rows, setRows] = useState<any[] | null>(null); const [err, setErr] = useState<string | null>(null); const [ok, setOk] = useState<string | null>(null);
  const load = () => api.get<any[]>("/api/orders?status=open").then((r) => setRows(r.filter((o) => o.status === "New"))).catch((e) => setErr(msg(e)));
  useEffect(() => { load(); }, []);
  const confirm = async (o: any) => { setErr(null); setOk(null); try { await api.post(`/api/orders/${o.id}/confirm`, {}); setOk(`${t("orderConfirmed")}: ${o.order_no}`); load(); } catch (e) { setErr(msg(e)); } };
  return (
    <div className="page"><Err msg={err} />{ok && <div className="okbox" role="status">✔ {ok}</div>}{!rows && !err && <Loading />}
      {rows && !rows.length && <div className="card muted">{t("noNewOrders")}</div>}
      {rows?.map((o) => <div key={o.id} className="card">
        <div className="row"><div className="grow"><b>{(ta && o.retailer_name_ta) || o.retailer_name}</b><div className="muted">{o.order_no} · {o.village ?? ""}{o.channel === "RetailerLink" ? " · 🛒" : ""}</div></div></div>
        {o.lines.map((l: any) => <div key={l.id} className="row" style={{ marginTop: 6 }}><span className="grow">{pname(l, ta)}</span><span className="num">{l.qty_pcs}</span></div>)}
        <button className="btn go big block" style={{ marginTop: 10 }} onClick={() => confirm(o)}><PackageCheck size={30} aria-hidden />{t("confirmOrder")}</button></div>)}
    </div>
  );
}

// ---------------------------------------------------------------- one product in full
export function ProductDetail({ id }: { id: string }) {
  const t = useT(); const ta = useTa(); const [d, setD] = useState<any>(null); const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api.get<any>(`/api/products/${id}/detail`).then(setD).catch((e) => setErr(msg(e))); }, [id]);
  if (err) return <div className="page"><Err msg={err} /></div>;
  if (!d) return <div className="page"><Loading /></div>;
  const p = d.product, pk = d.packs.find((x: any) => x.pack_name === "CASE")?.pcs_per_pack as number | undefined;
  const L = (a: string, b: string) => (ta ? a : b);
  const kv = (k: string, v: React.ReactNode) => <div className="row" style={{ marginTop: 4 }}><span className="grow muted">{k}</span><b>{v}</b></div>;
  const move: Record<string, [string, string]> = { GRN: ["வரவு", "Goods in"], Sale: ["விற்பனை", "Sale"], SalesReturn: ["திரும்பியது", "Returned"], Damage: ["சேதம்", "Damage"], CountAdjust: ["எண்ணிக்கை திருத்தம்", "Count fix"], Adjustment: ["திருத்தம்", "Adjustment"], Transfer: ["மாற்றம்", "Transfer"], SupplierReturn: ["சப்ளையருக்கு திருப்பம்", "Back to supplier"] };
  return (
    <div className="page">
      <button className="btn ghost" onClick={() => go("#/stock")}><ArrowLeft size={18} aria-hidden /> {t("back")}</button>
      <div className="card"><h2>{pname(p, ta)}</h2><div className="muted">{p.sku_code}{p.brand ? ` · ${p.brand}` : ""}</div>
        {kv("HSN", p.hsn)}{kv("MRP", rupees(p.mrp_paise))}{kv("GST", `${p.gst_rate_bp / 100}%`)}{pk && kv(L("பெட்டியில்", "Pieces per case"), pk)}
        {d.last_cost_paise != null && kv(L("கடைசி கொள்முதல் விலை (ஒரு பீஸ்)", "Last buying price (per piece)"), rupees(d.last_cost_paise))}
        {d.last_landed_paise != null && kv(L("வரியுடன் செலவு (ஒரு பீஸ்)", "Cost with GST (per piece)"), rupees(d.last_landed_paise))}
        {d.margin_on_mrp_pct != null && kv(L("MRP-ல் லாபம்", "Margin on MRP"), `${d.margin_on_mrp_pct}%`)}</div>
      <div className="grid2">
        <div className="card"><div className="muted">{t("onHand")}</div><div className="num" style={{ fontSize: 28 }}>{d.on_hand_pcs}</div><div className="muted">{cartonText(d.on_hand_pcs, pk ?? null, t("pcs"))}</div></div>
        <div className="card"><div className="muted">{t("damagedStock")}</div><div className="num" style={{ fontSize: 28 }}>{d.damaged_pcs}</div><div className="muted">{L("கடைகள் கேட்டது", "Asked by shops")}: {d.asked_by_shops_pcs}</div></div>
        <div className="card"><div className="muted">{L("30 நாள் விற்பனை", "Sold, 30 days")}</div><div className="num" style={{ fontSize: 28 }}>{d.sold_30d.pcs}</div><div className="muted">{rupees(d.sold_30d.paise)} · {d.sold_30d.shops} {L("கடைகள்", "shops")}</div></div>
      </div>
      <div className="card"><h2>{L("பேட்ச் வாரியாக", "By batch and expiry")}</h2>
        {!d.batches.length && <div className="muted">—</div>}
        {d.batches.map((b: any) => <div key={b.id} className="row" style={{ marginTop: 6 }}><div className="grow"><b>{b.batch_no ?? "—"}</b><div className="muted">{b.expiry_date ? `⏳ ${fmtDate(b.expiry_date)} (${b.days_left} ${L("நாள்", "days")})` : L("காலாவதி இல்லை", "No expiry")}</div></div>
          <span className={`pill ${b.days_left != null && b.days_left < 90 ? "stop" : "go"}`}>{b.good_pcs}</span>{b.damaged_pcs !== 0 && <span className="pill wait">{b.damaged_pcs}</span>}</div>)}</div>
      <div className="card"><h2>{L("கொள்முதல் வரலாறு", "Buying history")}</h2>
        {!d.purchases.length && <div className="muted">—</div>}
        {d.purchases.map((x: any, i: number) => <div key={i} className="row" style={{ marginTop: 6 }}><div className="grow"><b>{x.supplier}</b><div className="muted">{x.invoice_no} · {fmtDate(x.invoice_date)}{x.batch_text ? ` · ${x.batch_text}` : ""}</div></div><div style={{ textAlign: "right" }}><div className="num">{x.qty_pcs}{x.free_pcs ? ` +${x.free_pcs}` : ""}</div><div className="muted">{rupees(x.rate_paise)}</div></div></div>)}</div>
      <div className="card"><h2>{L("நகர்வுகள்", "Stock movements")}</h2>
        {d.movements.map((m: any, i: number) => <div key={i} className="row muted" style={{ marginTop: 4 }}><span className="grow">{fmtDate(m.event_at.slice(0, 10))} · {(move[m.movement_type] ?? [m.movement_type, m.movement_type])[ta ? 0 : 1]}{m.bucket === "Damaged" ? ` · ${t("damagedStock")}` : ""}</span><b className={m.qty_delta_pcs < 0 ? "" : ""}>{m.qty_delta_pcs > 0 ? "+" : ""}{m.qty_delta_pcs}</b></div>)}</div>
    </div>
  );
}
