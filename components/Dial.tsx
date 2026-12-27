"use client";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { animate, useReducedMotion, type MotionValue } from "motion/react";
import { lightAt, nightAt } from "@/lib/daylight";
import { fmtTime } from "@/lib/format";
import { dialSpot } from "@/lib/scene";
import { SLOT, levelOf, score } from "@/lib/timing";

const BARS = 96;
const rad = (min: number) => ((min / 4 - 180) * Math.PI) / 180; // midnight at the bottom, noon at the top
const spot = (min: number, r: number) => [Math.sin(rad(min)) * r, -Math.cos(rad(min)) * r] as const;
const wrap = (d: number) => ((((d + 720) % 1440) + 1440) % 1440) - 720;

type Props = {
  mark: MotionValue<number>; at: number; weekday: number; best: number | null; first: number; last: number; text: string;
  onHold: () => void; onDrag: (min: number) => void; onDrop: (min: number, velocity: number) => void; onPick: (min: number) => void;
};

/** A 24-hour ring around the planet. The handle sits exactly where the sunlight comes from. */
export function Dial({ mark, at, weekday, best, first, last, text, onHold, onDrag, onDrop, onPick }: Props) {
  const still = useReducedMotion();
  const [{ x, y, r }, setSpot] = useState(() => dialSpot(innerWidth, innerHeight));
  useEffect(() => {
    const fit = () => setSpot(dialSpot(innerWidth, innerHeight));
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, []);

  // Bars flow from one day's shape to the next, starting from whatever is on screen.
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0));
  const live = useRef(levels);
  useEffect(() => {
    const from = live.current;
    const to = from.map((_, i) => score(weekday, (i + 0.5) * SLOT));
    const put = (k: number) => { live.current = from.map((a, i) => a + (to[i] - a) * k); setLevels(live.current); };
    if (still) return put(1);
    const a = animate(0, 1, { type: "spring", bounce: 0, visualDuration: 0.6, onUpdate: put });
    return () => a.stop();
  }, [weekday, still]);

  const box = useRef<HTMLDivElement>(null);
  const grab = useRef<{ off: number; trail: { t: number; m: number }[] } | null>(null);
  const [held, setHeld] = useState(false);
  const clockAt = (e: { clientX: number; clientY: number }) => {
    const b = box.current!.getBoundingClientRect();
    return ((Math.atan2(e.clientX - b.left, b.top - e.clientY) * 180) / Math.PI + 180) * 4;
  };
  const down = (e: PointerEvent<HTMLElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    onHold();
    grab.current = { off: wrap(clockAt(e) - mark.get()), trail: [] };
    setHeld(true);
  };
  const move = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    // Follow the finger the short way round, so passing midnight carries on into the next day.
    let m = mark.get() + wrap(clockAt(e) - g.off - mark.get());
    const over = m < first ? m - first : m > last ? m - last : 0;
    if (over) m = m - over + (over * 66) / (120 + 0.55 * Math.abs(over));
    g.trail.push({ t: e.timeStamp, m });
    if (g.trail.length > 6) g.trail.shift();
    onDrag(m);
  };
  const up = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    grab.current = null; setHeld(false);
    const [a, b] = [g.trail[0], g.trail.at(-1)];
    const v = a && b && b.t > a.t && e.timeStamp - b.t < 60 ? ((b.m - a.m) / (b.t - a.t)) * 1000 : 0;
    onDrop(mark.get(), Math.max(-1500, Math.min(1500, v)));
  };
  const key = (e: KeyboardEvent) => {
    const by = { ArrowRight: SLOT, ArrowUp: SLOT, ArrowLeft: -SLOT, ArrowDown: -SLOT, PageUp: 60, PageDown: -60 }[e.key];
    const to = by ? Math.round(at / SLOT) * SLOT + by : e.key === "Home" ? first : e.key === "End" ? last : null;
    if (to === null) return;
    e.preventDefault(); onPick(to);
  };

  const inner = r * 1.16, reach = r * 0.3, tod = ((at % 1440) + 1440) % 1440;
  const [kx, ky] = spot(tod, inner + reach + 4);
  const day = Math.floor(at / 1440);
  return (
    <div ref={box} className="dial" style={{ left: x, top: y, "--light": lightAt(tod), "--night": nightAt(tod) } as CSSProperties}>
      <svg width="1" height="1" aria-hidden="true">
        {/* Invisible band: press anywhere on the ring to go there. */}
        <circle r={inner + reach / 2} fill="none" stroke="transparent" strokeWidth={reach + 16} className="dial-hit"
          onClick={(e) => onPick(day * 1440 + Math.round(clockAt(e) / SLOT) * SLOT)} />
        {levels.map((v, i) => {
          const m = (i + 0.5) * SLOT;
          const near = Math.exp(-((wrap(m - tod) / 48) ** 2));
          const [x1, y1] = spot(m, inner), [x2, y2] = spot(m, inner + r * 0.025 + (v / 100) * reach * 0.78 + near * reach * 0.12);
          const gone = day * 1440 + m < first;
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={Math.max(2.4, r * 0.021)} className={`tick ${levelOf(v)}${gone ? " gone" : ""}`} />;
        })}
        {best !== null && (() => { const [bx, by] = spot(best, inner - r * 0.065); return <circle cx={bx} cy={by} r="4" className="best-dot" />; })()}
        {[0, 6, 12, 18].map((h) => { const [tx, ty] = spot(h * 60, inner + reach + 12); return <text key={h} x={tx} y={ty} dy=".35em" textAnchor="middle" className="axis">{fmtTime(h * 60).replace(":00", "")}</text>; })}
      </svg>
      <div className={held ? "knob held" : "knob"} role="slider" tabIndex={0} aria-label="Time to check" aria-valuemin={first} aria-valuemax={last} aria-valuenow={Math.round(at)} aria-valuetext={text}
        style={{ transform: `translate(${kx}px, ${ky}px)` }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}><span /></div>
    </div>
  );
}
