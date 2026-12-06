"use client";
// Inline SVG charts (no chart library; CSP is self-only). One measure per chart, hover + keyboard tooltip,
// every chart sits next to a table with the same numbers.
import { useState } from "react";

const BLUE = "#257de0", RED = "#dc3c3d", GRID = "#e7e7e7", AXIS = "#c2c2c2";
export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17"];
const compact = (v) => (Math.abs(v) >= 10000 ? `${(v / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}B` : v.toLocaleString("tr-TR", { maximumFractionDigits: 0 }));
function niceMax(v) { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }

// Columns over time. series: [{ key, label, color }] (max 2, same unit); rows: [{ [xKey], ...values }]
export function ColumnChart({ rows, xKey, xLabel = (v) => v, series, format = (v) => v, height = 220, ariaLabel }) {
  const [tip, setTip] = useState(null);
  if (!rows?.length) return null;
  const W = 760, H = height, L = 46, R = 8, T = 10, B = 26;
  const max = niceMax(Math.max(1, ...rows.flatMap((r) => series.map((s) => Number(r[s.key] || 0)))));
  const band = (W - L - R) / rows.length, bw = Math.min(24, (band - 4 - (series.length - 1) * 2) / series.length);
  const y = (v) => T + (H - T - B) * (1 - Number(v || 0) / max);
  const every = Math.ceil(rows.length / 12);
  return (
    <div className="chart" onMouseLeave={() => setTip(null)}>
      {series.length > 1 && <div className="legend">{series.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}</div>}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}>
        {[0, 0.5, 1].map((f) => (<g key={f}><line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} stroke={f ? GRID : AXIS} strokeWidth="1" />
          <text className="tick" x={L - 6} y={y(max * f) + 4} textAnchor="end">{compact(max * f)}</text></g>))}
        {rows.map((r, i) => {
          const x0 = L + i * band + (band - (bw * series.length + 2 * (series.length - 1))) / 2;
          return (
            <g key={r[xKey]} tabIndex={0} aria-label={`${xLabel(r[xKey])}: ${series.map((s) => `${s.label} ${format(r[s.key])}`).join(", ")}`}
              onMouseEnter={() => setTip({ i, x: ((L + i * band + band / 2) / W) * 100 })} onFocus={() => setTip({ i, x: ((L + i * band + band / 2) / W) * 100 })} onBlur={() => setTip(null)}>
              <rect x={L + i * band} y={T} width={band} height={H - T - B} fill={tip?.i === i ? "#f1f5fb" : "transparent"} />
              {series.map((s, k) => { const v = Number(r[s.key] || 0), h = Math.max(v > 0 ? 1.5 : 0, H - B - y(v)); const x = x0 + k * (bw + 2);
                return <path key={s.key} fill={s.color} d={`M${x},${H - B} V${H - B - h + Math.min(4, h)} Q${x},${H - B - h} ${x + Math.min(4, bw / 2)},${H - B - h} H${x + bw - Math.min(4, bw / 2)} Q${x + bw},${H - B - h} ${x + bw},${H - B - h + Math.min(4, h)} V${H - B} Z`} />; })}
              {i % every === 0 && <text className="tick" x={L + i * band + band / 2} y={H - 8} textAnchor="middle">{xLabel(r[xKey])}</text>}
            </g>
          );
        })}
      </svg>
      {tip && <div className="chart-tip" style={{ left: `${tip.x}%`, top: 8 }}>
        <div>{xLabel(rows[tip.i][xKey], true)}</div>
        {series.map((s) => <div key={s.key}><i style={{ background: s.color }} /><b>{format(rows[tip.i][s.key])}</b> {s.label}</div>)}
      </div>}
    </div>
  );
}

// Ranked horizontal bars, one hue. rows: [{ name, value, hint }]
export function RankBars({ rows, format = (v) => v, color = BLUE }) {
  const max = Math.max(1, ...rows.map((r) => Number(r.value || 0)));
  return (
    <div className="hbars">
      {rows.map((r) => [
        <span className="name" key={`n${r.name}`} title={r.name}>{r.name}</span>,
        <div key={`b${r.name}`} title={`${r.name}: ${format(r.value)}${r.hint ? ` · ${r.hint}` : ""}`}><div className="bar" style={{ width: `${(100 * Number(r.value || 0)) / max}%`, background: color }} /></div>,
        <span className="val" key={`v${r.name}`}>{format(r.value)}</span>,
      ])}
    </div>
  );
}

// One whole split into at most 6 parts. parts: [{ name, value }]
export function SplitBar({ parts, format = (v) => v }) {
  const list = parts.filter((p) => Number(p.value) > 0), total = list.reduce((a, p) => a + Number(p.value), 0);
  if (!total) return null;
  const shown = list.slice(0, 5), rest = list.slice(5).reduce((a, p) => a + Number(p.value), 0);
  const all = rest > 0 ? [...shown, { name: "Diğer", value: rest }] : shown;
  return (
    <>
      <div className="seg" role="img" aria-label={all.map((p) => `${p.name} ${format(p.value)}`).join(", ")}>
        {all.map((p, i) => { const share = (100 * p.value) / total;
          return <div key={p.name} style={{ width: `${share}%`, background: p.name === "Diğer" ? "#8a93ad" : SERIES[i] }} title={`${p.name}: ${format(p.value)} (%${share.toFixed(1)})`}>{share >= 9 ? `%${Math.round(share)}` : ""}</div>; })}
      </div>
      <div className="legend" style={{ marginTop: 8, marginBottom: 0 }}>{all.map((p, i) => <span key={p.name}><i style={{ background: p.name === "Diğer" ? "#8a93ad" : SERIES[i] }} />{p.name} · {format(p.value)}</span>)}</div>
    </>
  );
}
export const CHART = { BLUE, RED };
