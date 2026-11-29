import { brand } from "./brand";

/** The Vazhi mark: a V (the way) with a golden leaf-blade rising from it (the vel, and growth). */
export function LogoMark({ size = 36, tile = "#16205A" }: { size?: number; tile?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" role="img" aria-label={brand.name} style={{ flex: "none" }}>
      <rect width="96" height="96" rx="22" fill={tile} />
      <path d="M23 28 L48 76 L73 28" fill="none" stroke="#fff" strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M48 8 C61 20 61 38 48 52 C35 38 35 20 48 8Z" fill="#F2A900" />
      <path d="M48 20 L48 40" stroke={tile} strokeWidth="2.6" strokeLinecap="round" opacity=".9" />
    </svg>
  );
}

/** Dotted route with stops: used as quiet decoration on banners. */
export function RouteArt({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 260 120" aria-hidden fill="none">
      <path d="M10 100 C70 100 70 60 130 60 S200 20 250 18" stroke="#fff" strokeOpacity=".5" strokeWidth="3" strokeLinecap="round" strokeDasharray="1 11" />
      <circle cx="10" cy="100" r="6" fill="#fff" /><circle cx="130" cy="60" r="6" fill="#fff" />
      <circle cx="250" cy="18" r="11" stroke="#F2A900" strokeWidth="3" /><circle cx="250" cy="18" r="5.5" fill="#F2A900" />
    </svg>
  );
}
