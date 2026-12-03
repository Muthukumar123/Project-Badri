import { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, FileSearch, FileText, FileUp, Landmark, Package, Receipt, Truck, Upload } from "lucide-react";
import { api, ApiErr, fmtDate, rupees } from "./api";
import { useLang } from "./i18n";
import { Err, Loading } from "./ui";

const W = {
  title: { ta: "ஆவணங்கள்", en: "Documents" },
  sub: { ta: "பில், ஆர்டர் அல்லது சீட் பதிவேற்றுங்கள்", en: "Upload a bill, order or collection sheet" },
  pickType: { ta: "ஆவண வகையைத் தேர்ந்தெடுக்கவும்", en: "What are you uploading?" },
  invoice: { ta: "சப்ளையர் பில்", en: "Supplier bill" },
  invoiceDesc: { ta: "சப்ளையர் அனுப்பிய இன்வாய்ஸ்", en: "An invoice from your supplier" },
  po: { ta: "கொள்முதல் ஆர்டர்", en: "Purchase order" },
  poDesc: { ta: "நீங்கள் அனுப்பிய ஆர்டர்", en: "An order you placed with a supplier" },
  collection: { ta: "வசூல் சீட்", en: "Collection sheet" },
  collDesc: { ta: "விற்பனையாளர் வசூல் தாள்", en: "A salesman's handwritten collection sheet" },
  delivery: { ta: "டெலிவரி சீட்", en: "Delivery sheet" },
  delDesc: { ta: "டெலிவரி தாள் / பாரசல் சீட்", en: "A delivery challan or parcel sheet" },
  chooseFile: { ta: "கோப்பு தேர்ந்தெடு", en: "Choose a file" },
  takePhoto: { ta: "படம் எடு", en: "Take a photo" },
  hint: { ta: "PDF, JPG அல்லது PNG · 4 MB வரை", en: "PDF, JPG or PNG, up to 4 MB" },
  uploading: { ta: "பதிவேற்றுகிறது…", en: "Uploading…" },
  reading: { ta: "படிக்கிறது…", en: "Reading the file…" },
  readOff: { ta: "தானியங்கி வாசிப்பு இன்னும் இயங்கவில்லை", en: "Automatic reading is not switched on yet" },
  readFail: { ta: "படிக்க முடியவில்லை", en: "Could not read the file" },
  readOk: { ta: "படிக்கப்பட்டது — சரிபார்க்கவும்", en: "Read successfully — please review" },
  recentDocs: { ta: "சமீபத்திய ஆவணங்கள்", en: "Recent documents" },
  noDocs: { ta: "இன்னும் ஆவணம் இல்லை", en: "No documents yet" },
  view: { ta: "பார்", en: "Open" },
  back: { ta: "← வேறு வகை", en: "← Different type" },
  success: { ta: "பதிவேற்றப்பட்டது!", en: "Uploaded!" },
  goToPurchase: { ta: "கொள்முதல் பக்கத்தில் பார்க்க →", en: "View in Buying →" },
};

type DocKind = "SupplierInvoice" | "PurchaseOrder" | "CollectionSheet" | "DeliverySheet";
type L = { ta: string; en: string };

const DOC_TYPES: { kind: DocKind; icon: typeof Receipt; label: L; desc: L; color: string }[] = [
  { kind: "SupplierInvoice", icon: Receipt, label: W.invoice, desc: W.invoiceDesc, color: "var(--brand)" },
  { kind: "PurchaseOrder", icon: Package, label: W.po, desc: W.poDesc, color: "var(--orders)" },
  { kind: "CollectionSheet", icon: Landmark, label: W.collection, desc: W.collDesc, color: "var(--go)" },
  { kind: "DeliverySheet", icon: Truck, label: W.delivery, desc: W.delDesc, color: "var(--delivery)" },
];

const KIND_LABEL: Record<string, L> = {
  SupplierInvoice: W.invoice, PurchaseOrder: W.po, CollectionSheet: W.collection, DeliverySheet: W.delivery,
};

/** Standalone document upload module — user picks document type first, then uploads. */
export function Documents() {
  const [lang] = useLang(); const ta = lang === "ta"; const L = (x: L) => (ta ? x.ta : x.en);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<DocKind | null>(null);
  const [status, setStatus] = useState<{ storage: boolean; ocr: boolean } | null>(null);
  const [files, setFiles] = useState<any[]>([]);
  const [result, setResult] = useState<{ id: string; read: string; error?: string } | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);

  const loadFiles = () => {
    api.get<any>("/api/documents/status").then(setStatus).catch(() => undefined);
    api.get<any[]>("/api/documents").then(setFiles).catch(() => undefined);
  };
  useEffect(loadFiles, []);

  const upload = async (f: File) => {
    if (!kind) return;
    setErr(null); setBusy(true); setResult(null);
    try {
      const data = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result).split(",")[1] ?? "");
        r.onerror = () => rej(new Error("read"));
        r.readAsDataURL(f);
      });
      const r = await api.post<{ id: string; read: string; error?: string }>("/api/documents", { kind, filename: f.name, mime: f.type, data });
      setResult(r);
      if (r.read === "off") setErr(L(W.readOff));
      else if (r.read === "failed") setErr(`${L(W.readFail)}${r.error ? ` (${r.error})` : ""}`);
      loadFiles();
    } catch (e) { setErr(e instanceof ApiErr ? e.message : ta ? "முடியவில்லை" : "Could not upload"); }
    finally { setBusy(false); }
  };

  const kindLabel = (k: string) => { const l = KIND_LABEL[k]; return l ? L(l) : k; };

  return (
    <div className="page">
      <Err msg={err} />

      {/* ---- Step 1: Pick document type ---- */}
      {!kind && (
        <div className="card">
          <h2><FileUp size={22} aria-hidden /> {L(W.title)}</h2>
          <div className="muted">{L(W.pickType)}</div>
          <div className="doc-type-grid mt-3">
            {DOC_TYPES.map((dt) => {
              const I = dt.icon;
              return (
                <button key={dt.kind} className="doc-type-card" onClick={() => { setKind(dt.kind); setResult(null); setErr(null); }}>
                  <span className="doc-type-icon" style={{ color: dt.color }}><I size={28} /></span>
                  <span className="doc-type-label">{L(dt.label)}</span>
                  <span className="doc-type-desc muted">{L(dt.desc)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ---- Step 2: Upload for the chosen type ---- */}
      {kind && !result && (
        <div className="card">
          <div className="row mb-2">
            <button className="linkbtn" onClick={() => setKind(null)}>{L(W.back)}</button>
          </div>
          <h2>
            {DOC_TYPES.find((d) => d.kind === kind)?.icon && (() => { const I = DOC_TYPES.find((d) => d.kind === kind)!.icon; return <I size={22} aria-hidden />; })()}
            {" "}{kindLabel(kind)}
          </h2>
          <input ref={pick} type="file" accept="application/pdf,image/jpeg,image/png" style={{ display: "none" }}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
          <input ref={cam} type="file" accept="image/*" capture="environment" style={{ display: "none" }}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
          <button className="btn big block" disabled={busy || status?.storage === false} onClick={() => cam.current?.click()}>
            <Camera size={20} aria-hidden /> {busy ? L(W.uploading) : L(W.takePhoto)}
          </button>
          <button className="btn ghost block mt-2" disabled={busy || status?.storage === false} onClick={() => pick.current?.click()}>
            <Upload size={20} aria-hidden /> {L(W.chooseFile)}
          </button>
          <div className="muted mt-2">{L(W.hint)}{status ? ` · ${status.ocr ? (ta ? "தானாக படிக்கும்" : "auto-read on") : L(W.readOff)}` : ""}</div>
        </div>
      )}

      {/* ---- Step 3: Upload result ---- */}
      {kind && result && (
        <div className="card">
          <div className="okbox" role="status">
            <CheckCircle2 size={20} aria-hidden /> {L(W.success)} — {kindLabel(kind)}
          </div>
          <div className="muted mt-1">
            {result.read === "done" ? L(W.readOk) : result.read === "off" ? L(W.readOff) : L(W.readFail)}
          </div>
          {(kind === "SupplierInvoice" || kind === "PurchaseOrder") && (
            <button className="btn block mt-3" onClick={() => { location.hash = "#/purchase"; }}>{L(W.goToPurchase)}</button>
          )}
          <button className="btn ghost block mt-2" onClick={() => { setKind(null); setResult(null); setErr(null); }}>
            <FileUp size={18} aria-hidden /> {ta ? "இன்னொன்று பதிவேற்று" : "Upload another"}
          </button>
        </div>
      )}

      {/* ---- Recent documents list ---- */}
      <div className="card">
        <h2><FileSearch size={22} aria-hidden /> {L(W.recentDocs)}</h2>
        {!files.length && <div className="muted">{L(W.noDocs)}</div>}
        {files.map((f) => {
          const fKind = String(f.kind || "");
          return (
            <div key={f.id} className="row mt-2">
              <div className="grow">
                <b>{f.filename}</b>
                <div className="muted">{kindLabel(fKind)} · {f.status} · {fmtDate(String(f.uploaded_at).slice(0, 10))}</div>
              </div>
              <a className="linkbtn" href={`/api/documents/${f.id}/file`} target="_blank" rel="noreferrer">{L(W.view)}</a>
            </div>
          );
        })}
      </div>
    </div>
  );
}
