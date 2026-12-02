/**
 * Lightweight SVG chart components — no library dependency.
 * BarChart, DonutChart, SparkLine, AgeingBars, AnimatedNumber, MiniProgress.
 */
import { useEffect, useRef, useState } from "react";

/* ---- Palette ---- */
const PAL = {
  blue: "#2563EB", indigo: "#6366F1", navy: "#1E3A8A", teal: "#0D9488",
  green: "#16A34A", amber: "#D97706", orange: "#EA580C", red: "#DC2626",
  purple: "#7C3AED", sky: "#0EA5E9", rose: "#E11D48", slate: "#64748B",
};
const SERIES_COLORS = [PAL.blue, PAL.indigo, PAL.teal, PAL.amber, PAL.purple, PAL.sky, PAL.orange, PAL.rose];
const AGEING_COLORS = [PAL.green, PAL.amber, PAL.orange, PAL.red, "#991B1B"];

/* ---- Animated counter ---- */
export function AnimatedNumber({ value, duration = 900, prefix = "", suffix = "" }: { value: number; duration?: number; prefix?: string; suffix?: string }) {
  const [display, setDisplay] = useState(0);
  const ref = useRef(0);
  useEffect(() => {
    const start = ref.current; const diff = value - start;
    if (diff === 0) return;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const ease = 1 - Math.pow(1 - p, 3); // ease-out cubic
      const v = Math.round(start + diff * ease);
      setDisplay(v); ref.current = v;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [value, duration]);
  return <>{prefix}{display.toLocaleString("en-IN")}{suffix}</>;
}

/* ---- Bar chart ---- */
interface BarDatum { label: string; value: number; color?: string }
export function BarChart({ data, height = 160, showValues = true, valuePrefix = "", formatValue }: {
  data: BarDatum[]; height?: number; showValues?: boolean; valuePrefix?: string; formatValue?: (v: number) => string;
}) {
  if (!data.length) return null;
  const max = Math.max(1, ...data.map((d) => d.value));
  const barW = Math.min(48, Math.max(16, 600 / data.length - 8));
  const totalW = data.length * (barW + 8);
  const fmt = formatValue ?? ((v: number) => valuePrefix + (v >= 100000 ? (v / 100000).toFixed(1) + "L" : v >= 1000 ? (v / 1000).toFixed(1) + "K" : String(v)));
  return (
    <div style={{ overflowX: data.length > 10 ? "auto" : "visible", margin: "8px 0" }}>
      <svg viewBox={`0 0 ${Math.max(totalW, 200)} ${height + 32}`} width="100%" style={{ maxHeight: height + 32, minWidth: totalW }}>
        <defs>
          {data.map((d, i) => {
            const c = d.color ?? SERIES_COLORS[i % SERIES_COLORS.length];
            return (
              <linearGradient key={i} id={`bg${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={c} stopOpacity={0.95} />
                <stop offset="100%" stopColor={c} stopOpacity={0.7} />
              </linearGradient>
            );
          })}
        </defs>
        {/* grid lines */}
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={0} x2={totalW} y1={height - height * f + 8} y2={height - height * f + 8} stroke="#E2E8F0" strokeDasharray="4 3" />
        ))}
        {data.map((d, i) => {
          const h = Math.max(2, (d.value / max) * (height - 20));
          const x = i * (barW + 8) + 4;
          const y = height - h + 8;
          return (
            <g key={i}>
              <rect x={x} y={y} width={barW} height={h} rx={Math.min(7, barW / 3)} fill={`url(#bg${i})`}>
                <animate attributeName="height" from="0" to={h} dur="0.6s" fill="freeze" />
                <animate attributeName="y" from={height + 8} to={y} dur="0.6s" fill="freeze" />
              </rect>
              {showValues && d.value > 0 && (
                <text x={x + barW / 2} y={y - 5} textAnchor="middle" fontSize={10} fontWeight={700} fill="#334155">{fmt(d.value)}</text>
              )}
              <text x={x + barW / 2} y={height + 24} textAnchor="middle" fontSize={10} fill="#64748B" fontWeight={500}>
                {d.label.length > 6 ? d.label.slice(0, 5) + "…" : d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ---- Donut chart ---- */
interface DonutDatum { label: string; value: number; color?: string }
export function DonutChart({ data, size = 140, thickness = 24, showLegend = true }: {
  data: DonutDatum[]; size?: number; thickness?: number; showLegend?: boolean;
}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0) return null;
  const r = (size - thickness) / 2;
  const cx = size / 2, cy = size / 2;
  let cumAngle = -90;
  const arcs = data.map((d, i) => {
    const pct = d.value / total;
    const angle = pct * 360;
    const start = cumAngle;
    cumAngle += angle;
    const startRad = (start * Math.PI) / 180;
    const endRad = ((start + angle) * Math.PI) / 180;
    const x1 = cx + r * Math.cos(startRad), y1 = cy + r * Math.sin(startRad);
    const x2 = cx + r * Math.cos(endRad), y2 = cy + r * Math.sin(endRad);
    const large = angle > 180 ? 1 : 0;
    return { d: `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`, color: d.color ?? SERIES_COLORS[i % SERIES_COLORS.length], label: d.label, pct, value: d.value };
  });
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {arcs.map((a, i) => (
          <path key={i} d={a.d} fill="none" stroke={a.color} strokeWidth={thickness} strokeLinecap="round" opacity={0.88}>
            <animate attributeName="stroke-dasharray" from="0 999" to={`${a.pct * 2 * Math.PI * r} 999`} dur="0.8s" fill="freeze" />
          </path>
        ))}
        <text x={cx} y={cy - 4} textAnchor="middle" fontSize={20} fontWeight={700} fill="#0F172A">{total >= 100 ? (total / 100).toFixed(0) : total}</text>
        <text x={cx} y={cy + 12} textAnchor="middle" fontSize={10} fill="#64748B">total</text>
      </svg>
      {showLegend && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {arcs.map((a, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: a.color, flexShrink: 0 }} />
              <span style={{ color: "#334155", fontWeight: 500 }}>{a.label}</span>
              <span style={{ color: "#94A3B8", fontSize: 12 }}>{(a.pct * 100).toFixed(0)}%</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---- Sparkline (tiny inline trend) ---- */
export function SparkLine({ data, width = 80, height = 28, color = PAL.blue }: {
  data: number[]; width?: number; height?: number; color?: string;
}) {
  if (!data.length) return null;
  const max = Math.max(1, ...data); const min = Math.min(0, ...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => `${(i / Math.max(1, data.length - 1)) * width},${height - ((v - min) / range) * (height - 4) - 2}`).join(" ");
  const areaPath = `M 0,${height} L ${pts.split(" ").map((p) => p).join(" L ")} L ${width},${height} Z`;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: "block" }}>
      <path d={areaPath} fill={color} opacity={0.08} />
      <polyline points={pts} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      {data.length > 1 && (
        <circle cx={(data.length - 1) / Math.max(1, data.length - 1) * width} cy={height - ((data[data.length - 1] - min) / range) * (height - 4) - 2} r={2.5} fill={color} />
      )}
    </svg>
  );
}

/* ---- Ageing horizontal bars ---- */
interface AgeingDatum { label: string; value: number }
export function AgeingBars({ data, formatValue }: { data: AgeingDatum[]; formatValue?: (v: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const fmt = formatValue ?? ((v: number) => "₹" + (v >= 100000 ? (v / 100000).toFixed(1) + "L" : v >= 1000 ? (v / 1000).toFixed(0) + "K" : String(v)));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {data.map((d, i) => (
        <div key={i}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 600, color: "#334155", marginBottom: 2 }}>
            <span>{d.label}</span><span>{fmt(d.value)}</span>
          </div>
          <div style={{ height: 8, background: "#F1F5F9", borderRadius: 4, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${Math.max(2, (d.value / max) * 100)}%`, background: AGEING_COLORS[Math.min(i, AGEING_COLORS.length - 1)], borderRadius: 4, transition: "width 0.6s ease" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---- Mini progress ring ---- */
export function MiniProgress({ value, max, size = 40, color = PAL.blue }: { value: number; max: number; size?: number; color?: string }) {
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  const r = (size - 6) / 2, circ = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E2E8F0" strokeWidth={4} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={4} strokeDasharray={`${pct * circ} ${circ}`} strokeLinecap="round" transform={`rotate(-90 ${size / 2} ${size / 2})`}>
        <animate attributeName="stroke-dasharray" from={`0 ${circ}`} to={`${pct * circ} ${circ}`} dur="0.8s" fill="freeze" />
      </circle>
      <text x={size / 2} y={size / 2 + 4} textAnchor="middle" fontSize={10} fontWeight={700} fill="#334155">{Math.round(pct * 100)}%</text>
    </svg>
  );
}

/* ---- Pipeline / lifecycle tracker ---- */
export function Pipeline({ steps, current }: { steps: { label: string; count: number }[]; current: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 0, overflow: "auto" }}>
      {steps.map((s, i) => {
        const done = i < current, active = i === current;
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", flex: 1, minWidth: 0 }}>
            <div style={{
              display: "flex", flexDirection: "column", alignItems: "center", gap: 2, flex: 1,
            }}>
              <div style={{
                width: 32, height: 32, borderRadius: "50%", display: "grid", placeItems: "center",
                background: done ? PAL.green : active ? PAL.blue : "#E2E8F0",
                color: done || active ? "#fff" : "#94A3B8", fontSize: 13, fontWeight: 700,
                boxShadow: active ? `0 0 0 3px ${PAL.blue}33` : "none",
                transition: "all 0.3s",
              }}>{done ? "✓" : s.count}</div>
              <span style={{ fontSize: 10, fontWeight: 600, color: active ? PAL.blue : "#64748B", textAlign: "center", lineHeight: 1.2 }}>{s.label}</span>
            </div>
            {i < steps.length - 1 && <div style={{ height: 2, flex: "0 0 20px", background: done ? PAL.green : "#E2E8F0", borderRadius: 1 }} />}
          </div>
        );
      })}
    </div>
  );
}
