import { useEffect, useRef, useState } from "react";
import { api, rupees } from "./api";
import { useLang } from "./i18n";
import { Loading } from "./ui";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

interface Place { id:string; name:string; name_ta?:string; village?:string; lat:number; lng:number; balance_paise?:number; sequence?:number; status?:string }
const valid = (p:Place) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat)<=90 && Math.abs(p.lng)<=180 && !(p.lat===0 && p.lng===0);
const esc = (v:string) => v.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const providers = {
  osm: {url:"https://tile.openstreetmap.org/{z}/{x}/{y}.png", attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}
};
function LocationMap({url,route=false}:{url:string;route?:boolean}) {
  const [lang]=useLang(); const ta=lang==="ta"; const t=(en:string, tamil:string)=>ta?tamil:en;
  const [rows,setRows]=useState<Place[]|null>(null), [error,setError]=useState(false), [attempt,setAttempt]=useState(0);
  const [tileError,setTileError]=useState(false);
  const [azure,setAzure]=useState(false), [style,setStyle]=useState<"road"|"satellite"|"dark"|"osm">("road"), [fallback,setFallback]=useState(false);
  useEffect(()=>{let active=true;api.get<{azure:boolean}>("/api/maps/config").then(v=>{if(active)setAzure(v.azure)}).catch(()=>{});return()=>{active=false}},[]);
  const [village,setVillage]=useState(""), [search,setSearch]=useState(""), [dues,setDues]=useState(false), [expanded,setExpanded]=useState(false);
  const [mode,setMode]=useState<"pins"|"balances">("pins");
  const mapRef=useRef<HTMLDivElement>(null), instance=useRef<L.Map|null>(null);
  useEffect(()=>{let active=true;setRows(null);setError(false);setVillage("");api.get<Place[]>(url).then(r=>{if(active)setRows(r)}).catch(()=>{if(active){setRows([]);setError(true)}});return()=>{active=false}},[url,attempt]);
  const name=(p:Place)=>ta&&p.name_ta?p.name_ta:p.name;
  const filtered=(rows??[]).filter(p=>(!village||p.village===village)&&(!dues||(p.balance_paise??0)>0)&&(!search||[p.name,p.name_ta,p.village].some(s=>s?.toLowerCase().includes(search.toLowerCase()))));
  const located=filtered.filter(valid).sort((a,b)=>(a.sequence??0)-(b.sequence??0));
  const key=JSON.stringify(located);
  useEffect(()=>{
    if(!mapRef.current||!located.length)return;
    const map=L.map(mapRef.current,{scrollWheelZoom:false, maxZoom:19});instance.current=map;setTileError(false);
    setFallback(false);
    const useAzure=azure&&style!=="osm";
    const base=providers.osm;
    const tiles=L.tileLayer(useAzure?"/api/maps/tile/"+style+"/{z}/{x}/{y}":base.url,{attribution:useAzure?"Microsoft Azure Maps":base.attribution,maxZoom:19,referrerPolicy:"origin",noWrap:true,updateWhenIdle:true}).addTo(map);
    let active=true, switched=false, requestId=0, attribution="Microsoft Azure Maps";
    const switchBase=()=>{if(!active||switched)return;switched=true;setFallback(true);map.removeLayer(tiles);map.attributionControl.removeAttribution(attribution);const alt=L.tileLayer(base.url,{attribution:base.attribution,maxZoom:19,referrerPolicy:"origin"}).addTo(map);alt.on("tileerror",()=>setTileError(true));};
    tiles.on("tileerror",()=>useAzure?switchBase():setTileError(true));
    const refreshAttribution=()=>{if(!useAzure||switched||!active)return;const id=++requestId;const b=map.getBounds();const bounds=[Math.max(-180,b.getWest()),Math.max(-90,b.getSouth()),Math.min(180,b.getEast()),Math.min(90,b.getNorth())].map(n=>n.toFixed(6)).join(",");
      api.get<{attributions:string[]}>("/api/maps/attribution?"+new URLSearchParams({style,zoom:String(map.getZoom()),bounds})).then(v=>{if(!active||switched||id!==requestId)return;if(!v.attributions.length){switchBase();return}const plain=v.attributions.map(s=>new DOMParser().parseFromString(s,"text/html").body.textContent??"").join(" · ");map.attributionControl.removeAttribution(attribution);attribution="Microsoft Azure Maps · "+esc(plain);map.attributionControl.addAttribution(attribution)}).catch(()=>{if(active&&id===requestId)switchBase()});};

    const group=L.layerGroup().addTo(map);
    const coords=located.map(p=>L.latLng(p.lat,p.lng));
    if(route&&coords.length>1)L.polyline(coords,{color:"#0e766d",weight:3,dashArray:"6 8",opacity:.8}).addTo(map);
    if(coords.length===1)map.setView(coords[0]!,15);else map.fitBounds(L.latLngBounds(coords),{padding:[35,35],maxZoom:15});
    refreshAttribution();map.on("moveend",refreshAttribution);
    const popup=(p:Place)=>{const box=document.createElement("div");const title=document.createElement("strong");title.textContent=name(p);box.append(title);
      const detail=document.createElement("p");detail.textContent=[p.village,p.status,!route&&p.balance_paise!==undefined? t("Balance","பாக்கி")+": "+rupees(p.balance_paise):""].filter(Boolean).join(" · ");box.append(detail);
      const link=document.createElement("a");link.href="https://www.google.com/maps/dir/?api=1&destination="+encodeURIComponent(p.lat+","+p.lng);link.target="_blank";link.rel="noopener noreferrer";link.textContent=t("Open directions","வழி காண்க");box.append(link);return box;};
    const draw=()=>{group.clearLayers();const buckets=new Map<string,Place[]>();
      for(const p of located){const pt=map.project([p.lat,p.lng],map.getZoom());const cell=Math.floor(pt.x/56)+":"+Math.floor(pt.y/56);const arr=buckets.get(cell)??[];arr.push(p);buckets.set(cell,arr)}
      for(const arr of buckets.values()){
        const center=L.latLng(arr.reduce((s,p)=>s+p.lat,0)/arr.length,arr.reduce((s,p)=>s+p.lng,0)/arr.length);
        const balance=arr.reduce((s,p)=>s+(p.balance_paise??0),0);
        const color=mode==="balances"&&balance>0?"#b45309":route?"#1d4ed8":"#0e766d";
        if(mode==="balances"&&!route&&balance>0)L.circleMarker(center,{radius:Math.min(32,10+Math.log10(1+balance)*3),color,fillColor:color,fillOpacity:.2,weight:1,interactive:false}).addTo(group);
        const label=arr.length>1?String(arr.length):route?String(arr[0]!.sequence??located.indexOf(arr[0]!)+1):"•";
        const icon=L.divIcon({className:"naanayam-map-pin",html:'<span style="background:'+color+'">'+esc(label)+'</span>',iconSize:[34,34],iconAnchor:[17,17]});
        const marker=L.marker(center,{icon}).addTo(group);
        if(arr.length===1)marker.bindPopup(()=>popup(arr[0]!));else marker.on("click",()=>{const bounds=L.latLngBounds(arr.map(p=>[p.lat,p.lng] as [number,number]));if(map.getZoom()<18&&!bounds.getSouthWest().equals(bounds.getNorthEast()))map.fitBounds(bounds,{maxZoom:18,padding:[30,30]});else{const list=document.createElement("div");for(const p of arr){list.append(popup(p));}marker.bindPopup(list,{maxHeight:240}).openPopup();}});
      }};
    draw();map.on("zoomend",draw);
    const observer=typeof ResizeObserver==="undefined"?null:new ResizeObserver(()=>map.invalidateSize());observer?.observe(mapRef.current);
    return()=>{active=false;observer?.disconnect();map.remove();instance.current=null};
  },[key,mode,ta,route,azure,style]);
  useEffect(()=>{if(!expanded)return;const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setExpanded(false)};window.addEventListener("keydown",close);return()=>window.removeEventListener("keydown",close)},[expanded]);
  if(rows===null)return <Loading/>;
  if(error)return <div role="alert">{t("Could not load locations","இடங்களை ஏற்ற முடியவில்லை")} <button className="btn ghost" onClick={()=>setAttempt(n=>n+1)}>{t("Retry","மீண்டும் முயல்")}</button></div>;
  const villages=[...new Set(rows.map(p=>p.village).filter((x):x is string=>!!x))].sort();
  const missing=rows.filter(p=>!valid(p)).length;
  return <section className={"geo-workspace"+(expanded?" geo-expanded":"")} aria-label={t("Location workspace","இடங்கள்")}>
    <div className="geo-summary"><strong>{located.length} / {filtered.length} {t("mapped","வரைபடத்தில்")}</strong><span>{missing} {t("missing coordinates","இடம் பதிவு இல்லை")}</span><button className="btn ghost" onClick={()=>setExpanded(v=>!v)}>{expanded?t("Close","மூடு"):t("Expand map","பெரிய வரைபடம்")}</button></div>
    <div className="geo-controls"><label>{t("Search shops","கடை தேடு")}<input placeholder={t("Search shop or village","கடை அல்லது ஊர் தேடு")} value={search} onChange={e=>setSearch(e.target.value)}/></label>
    <label>{t("Village","ஊர்")}<select value={village} onChange={e=>setVillage(e.target.value)}><option value="">{t("All villages","அனைத்து ஊர்கள்")}</option>{villages.map(v=><option key={v}>{v}</option>)}</select></label>
    {azure&&<label>{t("Map style","வரைபட வகை")}<select value={style} onChange={e=>setStyle(e.target.value as typeof style)}><option value="road">Azure Maps · {t("Road","சாலை")}</option><option value="satellite">{t("Satellite","செயற்கைக்கோள்")}</option><option value="dark">{t("Dark","இருள்")}</option><option value="osm">OpenStreetMap</option></select></label>}
    {!route&&<><label>{t("View","பார்வை")}<select value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="pins">{t("Shops","கடைகள்")}</option><option value="balances">{t("Outstanding balance bubbles","பாக்கி அளவு")}</option></select></label><label className="geo-check"><input type="checkbox" checked={dues} onChange={e=>setDues(e.target.checked)}/>{t("Only shops with dues","பாக்கி உள்ள கடைகள்")}</label></>}
    </div>
    {located.length>0?<div ref={mapRef} className="geo-canvas"/>:<p className="muted">{t("No valid coordinates match this filter.","இந்த தேர்வில் இடங்கள் இல்லை.")}</p>}
    {fallback&&<p role="status">{t("Azure Maps unavailable. Showing OpenStreetMap.","Azure Maps கிடைக்கவில்லை. OpenStreetMap காட்டப்படுகிறது.")}</p>}
    {tileError&&<p role="alert">{t("Map tiles unavailable. Shop list is still available.","வரைபடம் கிடைக்கவில்லை. கடை பட்டியல் உள்ளது.")}</p>}
    {route&&<p className="muted">{t("Dashed line shows assigned stop order, not a road route. Open directions for navigation.","கோடு கடை வரிசையை மட்டும் காட்டுகிறது. வழி காண்க.")}</p>}
    <details className="geo-list">
      <summary>{t("Shop list and directions","கடை பட்டியல் மற்றும் வழி")} ({filtered.length})</summary>
      <div className="geo-list-body" role="region" aria-label={t("Shop directory","கடை பட்டியல்")} tabIndex={0}>
        <div className="geo-list-head"><span>{t("Shop","கடை")}</span><span>{route?t("Status","நிலை"):t("Outstanding","பாக்கி")}</span><span>{t("Location","இடம்")}</span></div>
        {filtered.length===0&&<p className="muted" style={{padding:12}}>{t("No matching shops","கடைகள் இல்லை")}</p>}
        {filtered.map(p=><div key={p.id} className="geo-list-row">
          <span><strong>{name(p)}</strong><small>{p.village??""}</small></span>
          <span>{route?(p.status??"—"):(p.balance_paise===undefined?"—":rupees(p.balance_paise))}</span>
          {valid(p)?<button type="button" className="btn ghost" aria-label={t("Locate","இடம்")+" "+name(p)} onClick={()=>{instance.current?.setView([p.lat,p.lng],18);mapRef.current?.scrollIntoView({block:"start"});}}>{t("Locate","இடம்")}</button>:<span className="geo-no-gps">{t("No GPS","GPS இல்லை")}</span>}
        </div>)}
      </div>
    </details>
  </section>;
}
export function ShopMap({beatId}:{beatId?:string}) {return <LocationMap url={"/api/shops/map"+(beatId?"?beat_id="+encodeURIComponent(beatId):"")}/>;}
export function RouteMap({date,salesmanId}:{date?:string;salesmanId?:string}) {const q=new URLSearchParams();if(date)q.set("date",date);if(salesmanId)q.set("salesman_id",salesmanId);return <LocationMap route url={"/api/delivery/route?"+q}/>;}
