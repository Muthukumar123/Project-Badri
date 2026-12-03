/**
 * Leaflet + OpenStreetMap map component for shop locations and delivery routes.
 * Truly free — no API key needed. Tiles from OSM.
 */
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useLang } from "./i18n";
import { Loading } from "./ui";
import L from "leaflet";
const escapeMapText = (value: string) => value.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
import "leaflet/dist/leaflet.css";

/* Custom marker icons using SVG data URIs — no external images needed */
const ICON_SHOP = L.divIcon({
  className: "map-marker-shop",
  html: `<svg width="28" height="36" viewBox="0 0 28 36" xmlns="http://www.w3.org/2000/svg">
    <path d="M14 0C6.27 0 0 6.27 0 14c0 10.5 14 22 14 22s14-11.5 14-22C28 6.27 21.73 0 14 0z" fill="#2563EB"/>
    <circle cx="14" cy="13" r="6" fill="#fff"/>
    <path d="M11 11h6v1h-6z M10 13h8v1h-8z M11 15h6v1h-6z" fill="#2563EB"/>
  </svg>`,
  iconSize: [28, 36], iconAnchor: [14, 36], popupAnchor: [0, -36],
});

const ICON_STOP = L.divIcon({
  className: "map-marker-stop",
  html: `<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
    <circle cx="12" cy="12" r="10" fill="#7C3AED" stroke="#fff" stroke-width="2"/>
    <text x="12" y="16" text-anchor="middle" fill="#fff" font-size="12" font-weight="700">●</text>
  </svg>`,
  iconSize: [24, 24], iconAnchor: [12, 12], popupAnchor: [0, -12],
});

interface ShopLocation {
  id: string; name: string; name_ta?: string; village?: string;
  lat: number; lng: number; balance_paise?: number;
}

interface RouteStop extends ShopLocation { sequence: number; status?: string }

const W = {
  shopMap: { ta: "கடைகள் வரைபடம்", en: "Shop map" },
  route: { ta: "டெலிவரி பாதை", en: "Delivery route" },
  noLoc: { ta: "இடங்கள் கிடைக்கவில்லை", en: "No locations available" },
  loadError: { ta: "இடங்களை ஏற்ற முடியவில்லை. மீண்டும் முயலுங்கள்.", en: "Could not load locations. Please try again." },
  tileError: { ta: "வரைபட பின்னணி ஏற்றப்படவில்லை. இணைய இணைப்பை சரிபார்த்து மீண்டும் முயலுங்கள்.", en: "The map background could not load. Check your connection and try again." },
  retry: { ta: "மீண்டும் முயல்", en: "Try again" },
  balance: { ta: "பாக்கி", en: "Balance" },
  stop: { ta: "நிறுத்தம்", en: "Stop" },
};

/** Map showing all shops in the beat on a given day */
export function ShopMap({ beatId }: { beatId?: string }) {
  const [lang] = useLang(); const ta = lang === "ta"; const L2 = (x: { ta: string; en: string }) => (ta ? x.ta : x.en);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const [shops, setShops] = useState<ShopLocation[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const url = beatId ? `/api/shops/map?beat_id=${beatId}` : "/api/shops/map";
    let active = true; setShops(null); setLoadError(false);
    api.get<ShopLocation[]>(url).then(v => { if (active) setShops(v); }).catch(() => { if (active) { setLoadError(true); setShops([]); } });
    return () => { active = false; };
  }, [beatId, attempt]);

  useEffect(() => {
    if (!shops || !mapRef.current) return;
    if (mapInstance.current) { mapInstance.current.remove(); mapInstance.current = null; }

    const located = shops.filter((s) => s.lat && s.lng);
    if (!located.length) return;

    const map = L.map(mapRef.current, { zoomControl: true, attributionControl: true });
    setTileError(false);
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
      crossOrigin: true,
      referrerPolicy: "origin",
    }).addTo(map);
    tiles.on("tileerror", () => setTileError(true));
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => map.invalidateSize());
    observer?.observe(mapRef.current);

    const markers = located.map((s) => {
      const name = ta && s.name_ta ? s.name_ta : s.name;
      const popup = `<b>${escapeMapText(name)}</b>${s.village ? `<br/>${escapeMapText(s.village)}` : ""}${s.balance_paise ? `<br/>${L2(W.balance)}: ₹${(s.balance_paise / 100).toFixed(0)}` : ""}`;
      return L.marker([s.lat, s.lng], { icon: ICON_SHOP }).bindPopup(popup).addTo(map);
    });

    const group = L.featureGroup(markers);
    map.fitBounds(group.getBounds().pad(0.1));
    mapInstance.current = map;

    return () => { observer?.disconnect(); map.remove(); mapInstance.current = null; };
  }, [shops, ta]);

  if (shops === null) return <Loading />;
  if (loadError) return <div role="alert">{L2(W.loadError)} <button type="button" onClick={() => setAttempt(n => n + 1)}>{L2(W.retry)}</button></div>;
  if (!shops.filter((s) => s.lat && s.lng).length) return <div className="muted" style={{ textAlign: "center", padding: 16 }}>{L2(W.noLoc)}</div>;

  return (
    <div>
      <div ref={mapRef} style={{ height: 360, borderRadius: "var(--r)", overflow: "hidden", border: "1px solid var(--line)" }} />
      {tileError && <p role="alert">{L2(W.tileError)} <button type="button" onClick={() => setAttempt(n => n + 1)}>{L2(W.retry)}</button></p>}
      <div className="muted" style={{ fontSize: 11, marginTop: 4, textAlign: "right" }}>{shops.filter((s) => s.lat && s.lng).length} {L2(W.shopMap).toLowerCase()}</div>
    </div>
  );
}

/** Map showing delivery route with connected stops */
export function RouteMap({ date, salesmanId }: { date?: string; salesmanId?: string }) {
  const [lang] = useLang(); const ta = lang === "ta"; const L2 = (x: { ta: string; en: string }) => (ta ? x.ta : x.en);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const [stops, setStops] = useState<RouteStop[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams();
    if (date) params.set("date", date);
    if (salesmanId) params.set("salesman_id", salesmanId);
    let active = true; setStops(null); setLoadError(false);
    api.get<RouteStop[]>(`/api/delivery/route?${params}`).then(v => { if (active) setStops(v); }).catch(() => { if (active) { setLoadError(true); setStops([]); } });
    return () => { active = false; };
  }, [date, salesmanId, attempt]);

  useEffect(() => {
    if (!stops || !mapRef.current) return;
    if (mapInstance.current) { mapInstance.current.remove(); mapInstance.current = null; }

    const located = stops.filter((s) => s.lat && s.lng);
    if (!located.length) return;

    const map = L.map(mapRef.current, { zoomControl: true });
    setTileError(false);
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
      crossOrigin: true,
      referrerPolicy: "origin",
    }).addTo(map);
    tiles.on("tileerror", () => setTileError(true));
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => map.invalidateSize());
    observer?.observe(mapRef.current);

    // Draw route line
    if (located.length > 1) {
      const coords = located.sort((a, b) => a.sequence - b.sequence).map((s) => [s.lat, s.lng] as [number, number]);
      L.polyline(coords, { color: "#7C3AED", weight: 3, opacity: 0.7, dashArray: "8 6" }).addTo(map);
    }

    // Add numbered markers
    const markers = located.map((s, i) => {
      const name = ta && s.name_ta ? s.name_ta : s.name;
      const numIcon = L.divIcon({
        className: "map-marker-num",
        html: `<div style="width:28px;height:28px;border-radius:50%;background:#7C3AED;color:#fff;display:grid;place-items:center;font-weight:700;font-size:13px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3)">${i + 1}</div>`,
        iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14],
      });
      return L.marker([s.lat, s.lng], { icon: numIcon })
        .bindPopup(`<b>${L2(W.stop)} ${i + 1}: ${escapeMapText(name)}</b>${s.village ? `<br/>${escapeMapText(s.village)}` : ""}${s.status ? `<br/>${escapeMapText(s.status)}` : ""}`)
        .addTo(map);
    });

    const group = L.featureGroup(markers);
    map.fitBounds(group.getBounds().pad(0.15));
    mapInstance.current = map;

    return () => { observer?.disconnect(); map.remove(); mapInstance.current = null; };
  }, [stops, ta]);

  if (stops === null) return <Loading />;
  if (loadError) return <div role="alert">{L2(W.loadError)} <button type="button" onClick={() => setAttempt(n => n + 1)}>{L2(W.retry)}</button></div>;
  if (!stops.filter((s) => s.lat && s.lng).length) return <div className="muted" style={{ textAlign: "center", padding: 16 }}>{L2(W.noLoc)}</div>;

  return (
    <div>
      <div ref={mapRef} style={{ height: 400, borderRadius: "var(--r)", overflow: "hidden", border: "1px solid var(--line)" }} />
      {tileError && <p role="alert">{L2(W.tileError)} <button type="button" onClick={() => setAttempt(n => n + 1)}>{L2(W.retry)}</button></p>}
      <div className="muted" style={{ fontSize: 11, marginTop: 4, textAlign: "right" }}>{stops.filter((s) => s.lat && s.lng).length} {L2(W.stop).toLowerCase()}s</div>
    </div>
  );
}
