"use client";

import { useMemo, useRef, useState } from "react";

/* Small, dependency-free charts for the reports page.
   Thin marks, one axis, recessive grid, text in ink colours, hover tooltips, table fallbacks. */

function niceMax(v: number) {
  if (v <= 4) return Math.max(1, Math.ceil(v));
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Weekly line chart: reported vs returned. */
export function TrendChart({ data }: { data: { week: string; reported: number; returned: number }[] }) {
  const W = 720;
  const H = 260;
  const P = { l: 36, r: 84, t: 16, b: 32 };
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const max = niceMax(Math.max(1, ...data.flatMap((d) => [d.reported, d.returned])));
  const x = (i: number) => P.l + (data.length <= 1 ? 0 : (i / (data.length - 1)) * (W - P.l - P.r));
  const y = (v: number) => P.t + (1 - v / max) * (H - P.t - P.b);
  const ticks = [0, max / 2, max];
  const path = (k: "reported" | "returned") => data.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d[k])}`).join(" ");
  const last = data[data.length - 1];
  const labelEvery = Math.ceil(data.length / 6);

  function onMove(e: React.PointerEvent) {
    const r = svg.current?.getBoundingClientRect();
    if (!r || data.length === 0) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - P.l) / (W - P.l - P.r)) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  }

  return (
    <div className="relative">
      <div className="mb-3 flex flex-wrap gap-4 text-sm" aria-hidden>
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-5 rounded bg-[var(--series-1)]" /> Reported found
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-5 rounded bg-[var(--series-2)]" /> Returned to owner
        </span>
      </div>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full touch-none" role="img" aria-label="Items reported and returned per week" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" strokeWidth="1" />
            <text x={P.l - 8} y={y(t) + 4} textAnchor="end" fontSize="12" fill="var(--muted)" className="tabular">
              {Math.round(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) =>
          i % labelEvery === 0 ? (
            <text key={d.week} x={x(i)} y={H - 8} textAnchor="middle" fontSize="12" fill="var(--muted)">
              {shortDate(d.week)}
            </text>
          ) : null
        )}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} stroke="var(--muted)" strokeWidth="1" strokeDasharray="3 3" />}
        <path d={path("reported")} fill="none" stroke="var(--series-1)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <path d={path("returned")} fill="none" stroke="var(--series-2)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {last && (
          <>
            <circle cx={x(data.length - 1)} cy={y(last.reported)} r="4" fill="var(--series-1)" stroke="var(--card)" strokeWidth="2" />
            <circle cx={x(data.length - 1)} cy={y(last.returned)} r="4" fill="var(--series-2)" stroke="var(--card)" strokeWidth="2" />
            <text x={x(data.length - 1) + 10} y={y(last.reported) + (last.reported === last.returned ? -6 : 4)} fontSize="12" fill="var(--ink)">
              Reported
            </text>
            <text x={x(data.length - 1) + 10} y={y(last.returned) + (last.reported === last.returned ? 14 : 4)} fontSize="12" fill="var(--ink)">
              Returned
            </text>
          </>
        )}
        {hover != null && (
          <>
            <circle cx={x(hover)} cy={y(data[hover].reported)} r="4" fill="var(--series-1)" stroke="var(--card)" strokeWidth="2" />
            <circle cx={x(hover)} cy={y(data[hover].returned)} r="4" fill="var(--series-2)" stroke="var(--card)" strokeWidth="2" />
          </>
        )}
      </svg>
      {hover != null && (
        <div
          className="glass pointer-events-none rounded-2xl px-3 py-2 text-sm"
          style={{
            position: "absolute",
            top: 36,
            width: 150,
            left: `clamp(0px, calc(${(x(hover) / W) * 100}% - 75px), calc(100% - 150px))`,
          }}
          role="status"
        >
          <p className="font-semibold">Week of {shortDate(data[hover].week)}</p>
          <p className="tabular">Reported: {data[hover].reported}</p>
          <p className="tabular">Returned: {data[hover].returned}</p>
        </div>
      )}
    </div>
  );
}

/** Horizontal bars for a ranked list (one hue, value labels at the end). */
export function BarList({ data, unit = "items", max: maxRows = 10 }: { data: { name: string; count: number }[]; unit?: string; max?: number }) {
  const rows = data.slice(0, maxRows);
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (rows.length === 0) return <p className="text-muted">No data in this period.</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.name} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3 sm:grid-cols-[minmax(0,11rem)_1fr]" title={`${r.name}: ${r.count} ${unit}`}>
          <span className="truncate text-sm">{r.name}</span>
          <span className="flex items-center gap-2">
            <span className="h-3 rounded-r-[4px] bg-[var(--series-1)]" style={{ width: `${Math.max(2, (r.count / max) * 100)}%` }} />
            <span className="tabular shrink-0 text-sm font-semibold">{r.count}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Weekday x hour heatmap of when items are found (sequential, one hue). */
export function Heatmap({ weekdays, grid }: { weekdays: string[]; grid: number[][] }) {
  const max = Math.max(1, ...grid.flat());
  const [hover, setHover] = useState<{ d: number; h: number } | null>(null);
  const hours = useMemo(() => Array.from({ length: 24 }, (_, i) => i), []);
  const label = (h: number) => (h === 0 ? "12a" : h < 12 ? `${h}a` : h === 12 ? "12p" : `${h - 12}p`);
  return (
    <div>
      {/* relative: keeps the hidden screen-reader labels inside the scroll area on phones */}
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[560px] table-fixed border-separate" style={{ borderSpacing: 2 }} aria-label="Items found by day and hour">
          <thead>
            <tr>
              <th className="w-10">
                <span className="sr-only">Day</span>
              </th>
              {hours.map((h) => (
                <th key={h} scope="col" className="text-[10px] font-normal text-muted">
                  {h % 3 === 0 ? label(h) : <span className="sr-only">{label(h)}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((row, d) => (
              <tr key={weekdays[d]}>
                <th scope="row" className="pr-1 text-left text-xs font-normal text-muted">
                  {weekdays[d]}
                </th>
                {row.map((v, h) => (
                  <td
                    key={h}
                    onPointerEnter={() => setHover({ d, h })}
                    onPointerLeave={() => setHover(null)}
                    title={`${weekdays[d]} ${label(h)}: ${v} item${v === 1 ? "" : "s"}`}
                    className="h-6 rounded-[4px]"
                    style={{
                      background: v === 0 ? "var(--chart-grid)" : `color-mix(in oklab, var(--series-1) ${20 + (v / max) * 80}%, var(--card))`,
                      outline: hover?.d === d && hover?.h === h ? "2px solid var(--ink)" : undefined,
                    }}
                  >
                    <span className="sr-only">{v}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-muted">
        <span aria-live="polite" className="tabular">
          {hover ? `${weekdays[hover.d]}, ${label(hover.h)} to ${label((hover.h + 1) % 24)}: ${grid[hover.d][hover.h]} found` : "Point at a square to see the count."}
        </span>
        <span className="flex items-center gap-2" aria-hidden>
          Fewer
          {[0.2, 0.4, 0.6, 0.8, 1].map((t) => (
            <span key={t} className="h-3 w-5 rounded-[3px]" style={{ background: `color-mix(in oklab, var(--series-1) ${t * 100}%, var(--card))` }} />
          ))}
          More
        </span>
      </div>
    </div>
  );
}
