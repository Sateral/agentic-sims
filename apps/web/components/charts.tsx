"use client";

import { useEffect, useRef, useState } from "react";

// Chart tokens for the dark dashboard surface (validated: series blue clears 3:1 on the panel).
const SERIES = "#338ced";
const SURFACE = "#13131c";
const GRID = "#262634";
const AXIS = "#3a3a4c";
const MUTED = "#8b8ba3";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en");
const tick = (n: number) => (n >= 10_000 ? compact.format(n) : full.format(n));

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Rounds the axis maximum up to a clean step so the ticks read 0 / 250 / 500 ... */
function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

function Tooltip({ x, y, value, label }: { x: number; y: number; value: string; label: string }) {
  return (
    <div
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border border-line bg-bg px-2.5 py-1.5 text-xs shadow-lg"
      style={{ left: x, top: y - 10 }}
    >
      <div className="font-semibold tabular-nums text-zinc-100">{value}</div>
      <div className="text-muted">{label}</div>
    </div>
  );
}

const dayLabel = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });

/** Single-series line with a crosshair readout. */
export function LineChart({ points, label }: { points: { day: string; views: number }[]; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const height = 220;
  const m = { top: 16, right: 48, bottom: 28, left: 48 };
  const w = Math.max(width - m.left - m.right, 1);
  const h = height - m.top - m.bottom;
  const ticks = niceTicks(Math.max(...points.map((p) => p.views), 0));
  const yMax = ticks.at(-1)!;
  const x = (i: number) => m.left + (points.length > 1 ? (i / (points.length - 1)) * w : w / 2);
  const y = (v: number) => m.top + h - (v / yMax) * h;
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.views)}`).join("");
  const area = `${path}L${x(points.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(w / 80))));
  const last = points.length - 1;

  function onMove(e: React.PointerEvent<SVGRectElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - box.left) / box.width) * last);
    setHover(Math.min(last, Math.max(0, i)));
  }

  return (
    <div ref={ref} className="relative">
      {width > 0 && points.length > 0 && (
        <svg width={width} height={height} role="img" aria-label={label}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={m.left} x2={m.left + w} y1={y(t)} y2={y(t)} stroke={t === 0 ? AXIS : GRID} strokeWidth={1} />
              <text x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={MUTED} className="tabular-nums">
                {tick(t)}
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            i % labelEvery === 0 || i === last ? (
              <text key={p.day} x={x(i)} y={height - 8} textAnchor="middle" fontSize={11} fill={MUTED}>
                {dayLabel(p.day)}
              </text>
            ) : null,
          )}
          <path d={area} fill={SERIES} fillOpacity={0.1} />
          <path d={path} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={x(last)} cy={y(points[last].views)} r={4} fill={SERIES} stroke={SURFACE} strokeWidth={2} />
          <text x={x(last) + 8} y={y(points[last].views)} dy="0.32em" fontSize={11} fill="#e4e4e7" className="tabular-nums">
            {tick(points[last].views)}
          </text>
          {hover !== null && (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={m.top} y2={m.top + h} stroke={MUTED} strokeWidth={1} />
              <circle cx={x(hover)} cy={y(points[hover].views)} r={4} fill={SERIES} stroke={SURFACE} strokeWidth={2} />
            </>
          )}
          <rect
            x={m.left}
            y={m.top}
            width={w}
            height={h}
            fill="transparent"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
      )}
      {hover !== null && (
        <Tooltip x={x(hover)} y={y(points[hover].views)} value={`${full.format(points[hover].views)} views`} label={dayLabel(points[hover].day)} />
      )}
    </div>
  );
}

/** Horizontal bars, value at the tip; hovering a row shows how many posts it averages. */
export function BarChart({ rows, label }: { rows: { label: string; value: number; posts: number }[]; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const band = 36;
  const bar = 20;
  const m = { left: 120, right: 56 };
  const w = Math.max(width - m.left - m.right, 1);
  const max = Math.max(...rows.map((r) => r.value), 1);
  const height = rows.length * band;

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label}>
          {rows.map((r, i) => {
            const len = Math.max((r.value / max) * w, r.value > 0 ? 2 : 0);
            const top = i * band + (band - bar) / 2;
            const radius = Math.min(4, len);
            const d = `M${m.left},${top}h${len - radius}a${radius},${radius} 0 0 1 ${radius},${radius}v${bar - 2 * radius}a${radius},${radius} 0 0 1 -${radius},${radius}h-${len - radius}Z`;
            return (
              <g key={r.label} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
                <rect x={0} y={i * band} width={width} height={band} fill="transparent" />
                <text x={m.left - 10} y={top + bar / 2} dy="0.32em" textAnchor="end" fontSize={12} fill="#e4e4e7">
                  {r.label.length > 16 ? `${r.label.slice(0, 15)}…` : r.label}
                </text>
                {len > 0 && <path d={d} fill={SERIES} opacity={hover === null || hover === i ? 1 : 0.6} />}
                <text x={m.left + len + 8} y={top + bar / 2} dy="0.32em" fontSize={12} fill="#e4e4e7" className="tabular-nums">
                  {tick(r.value)}
                </text>
              </g>
            );
          })}
          <line x1={m.left} x2={m.left} y1={0} y2={height} stroke={AXIS} strokeWidth={1} />
        </svg>
      )}
      {hover !== null && (
        <Tooltip
          x={m.left + Math.max((rows[hover].value / max) * w, 0) / 2}
          y={hover * band + (band - bar) / 2}
          value={`${full.format(rows[hover].value)} avg views`}
          label={`${rows[hover].label} · ${rows[hover].posts} post${rows[hover].posts === 1 ? "" : "s"}`}
        />
      )}
    </div>
  );
}
