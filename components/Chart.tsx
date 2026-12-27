"use client";
import { useEffect, useRef, useState } from "react";

export type Point = { label: string; value: number; mark?: string };

/** Rounds the axis top up to a friendly number. */
function niceTop(v: number) {
  const p = 10 ** Math.floor(Math.log10(v || 1));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((n) => n * p).find((n) => n >= v)!;
}

export function Chart({ points, name, format, height = 240 }: { points: Point[]; name: string; format: (n: number) => string; height?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(700);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  const pad = { l: 48, r: 14, t: 14, b: 28 };
  const top = niceTop(Math.max(...points.map((p) => p.value)));
  const x = (i: number) => pad.l + (i / Math.max(1, points.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / top) * (height - pad.t - pad.b);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join("");
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(w / 110))));
  const hit = at === null ? null : points[at];

  return (
    <div className="chart" ref={box} tabIndex={0} role="group" aria-label={`${name} by day. Use the left and right arrow keys to read values.`}
      onPointerMove={(e) => {
        const px = e.clientX - box.current!.getBoundingClientRect().left;
        const i = Math.round(((px - pad.l) / (w - pad.l - pad.r)) * (points.length - 1));
        setAt(Math.min(points.length - 1, Math.max(0, i)));
      }}
      onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
      onKeyDown={(e) => {
        const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!by) return;
        e.preventDefault();
        setAt((i) => Math.min(points.length - 1, Math.max(0, (i ?? points.length - 1 - by) + by)));
      }}>
      <svg width={w} height={height} aria-hidden="true">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={w - pad.r} y1={y(top * f)} y2={y(top * f)} className="grid" />
            <text x={pad.l - 10} y={y(top * f) + 4} textAnchor="end" className="axis">{format(top * f)}</text>
          </g>
        ))}
        {points.map((p, i) => (points.length - 1 - i) % every === 0 && (
          <text key={i} x={x(i)} y={height - 7} className="axis" textAnchor={i === points.length - 1 ? "end" : i === 0 ? "start" : "middle"}>{p.label}</text>
        ))}
        <path d={`${line}L${x(points.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`} className="area" />
        <path d={line} className="line" />
        {points.map((p, i) => p.mark && <circle key={i} cx={x(i)} cy={y(p.value)} r="4.5" className="dot" />)}
        {hit && <line x1={x(at!)} x2={x(at!)} y1={pad.t} y2={y(0)} className="cross" />}
        {hit && <circle cx={x(at!)} cy={y(hit.value)} r="6" className="dot big" />}
      </svg>
      {hit && (
        <div className="tip" role="status" style={{ left: Math.min(w - 110, Math.max(110, x(at!))), top: Math.max(4, y(hit.value) - (hit.mark ? 92 : 70)) }}>
          <strong>{format(hit.value)}</strong><span>{hit.label}</span>
          {hit.mark && <em>Posted: {hit.mark}</em>}
        </div>
      )}
    </div>
  );
}

export function ChartTable({ points, name, format }: { points: Point[]; name: string; format: (n: number) => string }) {
  return (
    <div className="chart-table" tabIndex={0} role="region" aria-label={`${name} table`}>
      <table>
        <thead><tr><th>Day</th><th className="num">{name}</th><th>Posted</th></tr></thead>
        <tbody>{[...points].reverse().map((p) => <tr key={p.label}><td>{p.label}</td><td className="num">{format(p.value)}</td><td>{p.mark ?? ""}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
