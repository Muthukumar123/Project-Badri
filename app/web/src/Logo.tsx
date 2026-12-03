import { brand } from "./brand";

/** The Naanayam mark: a stack of gold coins, the top one ticked. Naanayam means both "coin" and "honesty, good credit standing". */
export function LogoMark({ size = 36, tile = "#1E3A8A" }: { size?: number; tile?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" role="img" aria-label={brand.name} style={{ flex: "none" }}>
      <rect width="96" height="96" rx="22" fill={tile} />
      <path d="M24 55 v10 a24 9 0 0 0 48 0 v-10Z" fill="#C98A00" />
      <ellipse cx="48" cy="55" rx="24" ry="9" fill="#F2A900" />
      <path d="M24 43 v10 a24 9 0 0 0 48 0 v-10Z" fill="#C98A00" />
      <ellipse cx="48" cy="43" rx="24" ry="9" fill="#F2A900" />
      <path d="M24 31 v10 a24 9 0 0 0 48 0 v-10Z" fill="#C98A00" />
      <ellipse cx="48" cy="31" rx="24" ry="9" fill="#F2A900" />
      <path d="M39 31 L45 36 L57 26" fill="none" stroke={tile} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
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
