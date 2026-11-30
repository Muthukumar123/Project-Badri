import { useCallback, useEffect, useState } from "react";
import { Bell as BellIcon, CheckCheck, X } from "lucide-react";
import { api } from "./api";
import { useLang } from "./i18n";

interface Item { id: string; title_ta: string; title_en: string; body_ta: string; body_en: string; read_at: string | null; created_at: string }
const W = {
  title: { ta: "அறிவிப்புகள்", en: "Notifications" }, none: { ta: "புதிய அறிவிப்பு இல்லை", en: "Nothing new" },
  all: { ta: "எல்லாம் படித்தேன்", en: "Mark all read" }, close: { ta: "மூடு", en: "Close" },
};
const ago = (iso: string, ta: boolean) => {
  const t = Date.parse(iso.includes("T") ? iso : iso.replace(" ", "T") + "Z"); const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return ta ? "இப்போது" : "now"; if (m < 60) return ta ? `${m} நிமிடம் முன்` : `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return ta ? `${h} மணி முன்` : `${h} h ago`; const d = Math.round(h / 24); return ta ? `${d} நாள் முன்` : `${d} d ago`;
};

/** The bell inside the portal. `base` is "/api/inbox" for staff and "/api/public/shop/inbox" for a shop. Checks every minute. */
export function Bell({ base }: { base: string }) {
  const [lang] = useLang(); const ta = lang === "ta"; const L = (x: { ta: string; en: string }) => (ta ? x.ta : x.en);
  const [data, setData] = useState<{ unread: number; items: Item[] } | null>(null); const [open, setOpen] = useState(false);
  const load = useCallback(() => { api.get<{ unread: number; items: Item[] }>(base).then(setData).catch(() => undefined); }, [base]);
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  const readAll = async () => { try { await api.post(`${base}/read`, {}); } catch { /* try again next time */ } load(); };
  const unread = data?.unread ?? 0;
  return (
    <>
      <button className="bellbtn" aria-label={L(W.title)} onClick={() => { setOpen(true); load(); }}>
        <BellIcon size={20} aria-hidden />{unread > 0 && <span className="belldot" aria-hidden>{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && <div className="bellshade" onClick={() => setOpen(false)}>
        <aside className="bellpanel" role="dialog" aria-label={L(W.title)} onClick={(e) => e.stopPropagation()}>
          <div className="row" style={{ marginBottom: 8 }}><b className="grow" style={{ fontSize: 18 }}>{L(W.title)}</b>
            {unread > 0 && <button className="linkbtn" onClick={readAll}><CheckCheck size={16} aria-hidden /> {L(W.all)}</button>}
            <button aria-label={L(W.close)} className="linkbtn" onClick={() => setOpen(false)}><X size={20} aria-hidden /></button></div>
          {data && !data.items.length && <div className="muted" style={{ padding: 12 }}>{L(W.none)}</div>}
          {data?.items.map((i) => <div key={i.id} className={`bellrow ${i.read_at ? "" : "unread"}`}>
            <b>{ta ? i.title_ta : i.title_en}</b><div>{ta ? i.body_ta : i.body_en}</div><div className="muted" style={{ fontSize: 13 }}>{ago(i.created_at, ta)}</div></div>)}
        </aside></div>}
    </>
  );
}
