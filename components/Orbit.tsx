"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { animate, useMotionValue, useMotionValueEvent, useReducedMotion } from "motion/react";
import { fmtDay } from "@/lib/format";
import { cam, orbitSpot } from "@/lib/scene";

export const TURN = 14; // days in one trip around the planet
const STEP = (2 * Math.PI) / TURN;
const mod = (n: number) => ((n % TURN) + TURN) % TURN;

export type Day = { at: number; title: string | null; more: number; note: string; waiting: boolean };

/**
 * Two weeks as cards circling the Earth. Cards at the back sit on a lower layer than the
 * planet's canvas, so they really do pass behind it. Drag or flick to turn.
 */
export function Orbit({ days, day, onDay }: { days: Day[]; day: number; onDay: (d: number) => void }) {
  const still = useReducedMotion();
  const [spot, setSpot] = useState(() => orbitSpot(innerWidth, innerHeight));
  useEffect(() => {
    const fit = () => setSpot(orbitSpot(innerWidth, innerHeight));
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, []);

  const pos = useMotionValue(day);
  const [p, setP] = useState(day);
  // The planet turns with the days.
  useMotionValueEvent(pos, "change", (v) => { setP(v); cam.turn.set(v * (360 / TURN)); });
  const live = useRef(day);
  useEffect(() => { live.current = day; }, [day]);
  useEffect(() => () => pos.stop(), [pos]);

  const glide = (to: number, velocity = 0) => {
    cam.turn.stop();
    const next = mod(to);
    if (next !== live.current) { live.current = next; onDay(next); }
    if (still) return void pos.jump(to);
    animate(pos, to, { type: "spring", visualDuration: 0.55, bounce: velocity ? 0.16 : 0, velocity });
  };
  /** The short way round to a day. */
  const turnTo = (d: number) => { const from = Math.round(pos.get()); glide(from + mod(d - from + TURN / 2) - TURN / 2); };

  const [arrived, setArrived] = useState(!!still);
  useEffect(() => { const t = setTimeout(() => setArrived(true), 40); return () => clearTimeout(t); }, []);

  const grab = useRef<{ x: number; from: number; far: boolean; trail: { t: number; p: number }[] } | null>(null);
  const perPx = 1 / (spot.rx * Math.sin(STEP));
  const down = (e: PointerEvent) => {
    if (e.button) return;
    pos.stop(); cam.turn.stop();
    grab.current = { x: e.clientX, from: pos.get(), far: false, trail: [] };
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const g = grab.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    if (!g.far && Math.abs(dx) < 6) return;
    if (!g.far) { g.far = true; e.currentTarget.setPointerCapture(e.pointerId); }
    pos.set(g.from - dx * perPx);
    g.trail.push({ t: e.timeStamp, p: pos.get() });
    if (g.trail.length > 6) g.trail.shift();
  };
  const up = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    grab.current = null;
    if (!g.far) return void (pos.get() % 1 && glide(Math.round(pos.get())));
    const [a, b] = [g.trail[0], g.trail.at(-1)];
    const v = a && b && b.t > a.t && e.timeStamp - b.t < 60 ? Math.max(-14, Math.min(14, ((b.p - a.p) / (b.t - a.t)) * 1000)) : 0;
    glide(Math.round(pos.get() + v * 0.28), v);
  };
  const key = (e: KeyboardEvent) => {
    const to = e.key === "ArrowRight" ? Math.round(pos.get()) + 1 : e.key === "ArrowLeft" ? Math.round(pos.get()) - 1 : null;
    if (to !== null) { e.preventDefault(); glide(to); }
    if (e.key === "Home") { e.preventDefault(); turnTo(0); }
  };
  // Keep the keyboard on the day in front as it changes.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (box.current?.contains(document.activeElement)) (box.current.querySelector(`[data-day="${day}"]`) as HTMLElement)?.focus({ preventScroll: true }); }, [day]);

  const { x, y, rx, ry } = spot;
  return (
    <div className={arrived ? "orbit in" : "orbit"} ref={box} role="group" aria-label="Choose a day. Use the left and right arrow keys." onKeyDown={key}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="orbit-hold" style={{ height: y + ry + 96 }} />
      <svg className="orbit-ring back" aria-hidden="true"><path d={`M${x - rx} ${y}A${rx} ${ry} 0 0 1 ${x + rx} ${y}`} /></svg>
      <svg className="orbit-ring" aria-hidden="true"><path d={`M${x + rx} ${y}A${rx} ${ry} 0 0 1 ${x - rx} ${y}`} /></svg>
      {days.map((d, i) => {
        const a = (i - p) * STEP, z = Math.cos(a), near = (z + 1) / 2;
        const date = new Date(d.at);
        return (
          <button key={i} data-day={i} className={`day${i === day ? " on" : ""}${d.title ? " has" : ""}`} aria-pressed={i === day} tabIndex={i === day ? 0 : -1}
            aria-label={`${fmtDay(d.at)}. ${d.title ? `${d.title}${d.more ? ` and ${d.more} more` : ""}` : "Nothing planned"}`}
            style={{ zIndex: z < 0 ? 1 : 3 + Math.round(z * 6), opacity: arrived ? 1 : 0, filter: near < 0.97 ? `brightness(${(0.3 + near * 0.7).toFixed(2)})` : undefined, transform: `translate(-50%, -50%) translate3d(${x + Math.sin(a) * rx}px, ${y + z * ry}px, 0) scale(${(arrived ? 1 : 0.6) * (0.5 + near * 0.5)})` }}
            onClick={() => turnTo(i)}>
            <span className="day-name">{i === 0 ? "Today" : date.toLocaleDateString("en-GB", { weekday: "short" })}</span>
            <span className="day-num">{date.getDate()}</span>
            <span className="day-what">{d.title ?? d.note}</span>
            {(d.more > 0 || d.waiting) && <span className="day-tag">{d.waiting ? "Needs your OK" : `+${d.more} more`}</span>}
          </button>
        );
      })}
    </div>
  );
}
