import { brand } from "./brand";

/** The Naanayam mark: a gold coin with a tick. Naanayam means both "coin" and "honesty, good credit standing". */
export function LogoMark({ size = 36, tile = "#16205A" }: { size?: number; tile?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" role="img" aria-label={brand.name} style={{ flex: "none" }}>
      <rect width="96" height="96" rx="22" fill={tile} />
      <circle cx="48" cy="48" r="30" fill="#F2A900" />
      <circle cx="48" cy="48" r="24" fill="none" stroke={tile} strokeWidth="2.5" opacity=".5" />
      <path d="M35 49 L45 59 L63 38" fill="none" stroke={tile} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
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
