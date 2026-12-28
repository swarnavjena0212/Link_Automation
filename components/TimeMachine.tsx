"use client";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { animate, useMotionValue, useMotionValueEvent, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Word } from "./Word";

export type Moment = { id: string; at: number; title: string; note?: string };

/** Your posts in a line running back through time. Newest in front; drag, press or use the arrows to fly. */
export function TimeMachine({ items, onOpen }: { items: Moment[]; onOpen: (i: number) => void }) {
  const still = useReducedMotion();
  const last = items.length - 1;
  const pos = useMotionValue(0);
  const [p, setP] = useState(0);
  useMotionValueEvent(pos, "change", setP);
  // On arrival the posts come forward out of the distance.
  useEffect(() => {
    if (still) return;
    pos.jump(-2.5);
    const a = animate(pos, 0, { type: "spring", bounce: 0, visualDuration: 1.1 });
    return () => a.stop();
  }, [pos, still]);

  const front = Math.max(0, Math.min(last, Math.round(p)));
  const [goal, setGoal] = useState(0);
  const fly = (to: number, velocity = 0) => {
    const t = Math.max(0, Math.min(last, Math.round(to)));
    setGoal(t);
    if (still) return void pos.jump(t);
    animate(pos, t, { type: "spring", bounce: velocity ? 0.12 : 0, visualDuration: 0.5, velocity });
  };

  const grab = useRef<{ x: number; from: number; far: boolean; trail: { t: number; p: number }[] } | null>(null);
  const down = (e: PointerEvent) => { if (e.button) return; pos.stop(); grab.current = { x: e.clientX, from: pos.get(), far: false, trail: [] }; };
  const move = (e: PointerEvent<HTMLElement>) => {
    const g = grab.current;
    if (!g) return;
    const dx = e.clientX - g.x;
    if (!g.far && Math.abs(dx) < 6) return;
    if (!g.far) { g.far = true; e.currentTarget.setPointerCapture(e.pointerId); }
    let to = g.from + dx / 130; // pull right to go back in time
    const over = to < 0 ? to : to > last ? to - last : 0;
    if (over) to = to - over + (over * 0.55) / (1 + 0.55 * Math.abs(over));
    pos.set(to);
    g.trail.push({ t: e.timeStamp, p: to });
    if (g.trail.length > 6) g.trail.shift();
  };
  const up = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    grab.current = null;
    const [a, b] = [g.trail[0], g.trail.at(-1)];
    const v = g.far && a && b && b.t > a.t && e.timeStamp - b.t < 60 ? Math.max(-16, Math.min(16, ((b.p - a.p) / (b.t - a.t)) * 1000)) : 0;
    fly(pos.get() + v * 0.25, v);
  };
  const key = (e: KeyboardEvent) => {
    const by = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (by) { e.preventDefault(); fly(goal + by); }
  };

  const rise = innerWidth < 961 ? 25 : 44; // how far each older post peeks out above the one in front
  const date = new Date(items[front].at);
  return (
    <section className="tunnel" aria-label="Fly back through your posts" onKeyDown={key} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <h1 className="clock empty era"><Word text={date.toLocaleDateString("en-GB", { month: "short" })} small={String(date.getFullYear())} /></h1>
      <div className="tunnel-cards">
        {items.map((m, i) => {
          const d = i - p;
          if (d < -1.2 || d > 7) return null;
          const past = Math.max(0, d), gone = Math.max(0, -d);
          return (
            <button key={m.id} className="moment glass" tabIndex={i === front ? 0 : -1} aria-hidden={i !== front}
              style={{ zIndex: 60 - i, opacity: gone ? Math.max(0, 1 - gone * 1.3) : Math.min(1, 7 - d), filter: past > 0.05 ? `brightness(${1 - past * 0.11})` : undefined, transform: `translate3d(0, ${gone * 190 - past * rise}px, 0) scale(${1 / (1 + past * 0.13) + gone * 0.35})`, pointerEvents: gone > 0.5 ? "none" : undefined }}
              onClick={() => (i === front ? onOpen(i) : fly(i))}>
              <span className="moment-date">{new Date(m.at).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
              <strong>{m.title}</strong>
              <span className="moment-foot">{m.note ?? "Read the post"}</span>
            </button>
          );
        })}
      </div>
      {last > 0 && <div className="tunnel-bar glass" onPointerDown={(e) => e.stopPropagation()}>
        <button className="round" onClick={() => fly(goal + 1)} disabled={goal === last} aria-label="Older post"><ChevronLeft size={22} aria-hidden="true" /></button>
        {/* Oldest on the left, newest on the right, like any timeline. */}
        <input type="range" min={0} max={last} step={1} value={last - goal} aria-label="Move through time" aria-valuetext={`${items[goal].title}, ${new Date(items[goal].at).toLocaleDateString("en-GB")}`}
          style={{ "--at": `${((last - Math.max(0, Math.min(last, p))) / last) * 100}%` } as CSSProperties} onChange={(e) => fly(last - Number(e.target.value))} onKeyDown={(e) => e.stopPropagation()} />
        <button className="round" onClick={() => fly(goal - 1)} disabled={goal === 0} aria-label="Newer post"><ChevronRight size={22} aria-hidden="true" /></button>
      </div>}
    </section>
  );
}
