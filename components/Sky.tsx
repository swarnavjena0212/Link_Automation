"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { animate, useMotionValue, useMotionValueEvent, useReducedMotion } from "motion/react";
import { ArrowRight, Sparkles } from "lucide-react";
import { BEST_MIN, online, type QueueItem } from "@/lib/data";
import { fmtDay, fmtIn, fmtTime, minutesOf, withMinutes } from "@/lib/format";
import { nightness, skyAt, sunHeight } from "@/lib/sky";
import { useNow, useStore } from "@/lib/store";

const STEP = 15;
const LAST = 1440 - STEP;
// Fixed pseudo-random scatter: the same sky on every render.
const rnd = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
const STARS = Array.from({ length: 90 }, (_, i) => ({ x: rnd(i), y: rnd(i + 500) * 0.66, r: 0.5 + rnd(i + 900) * 1.1 }));

// Where a flick would come to rest (Apple's scroll-deceleration formula), capped at
// 90 minutes because picking a time needs precision more than momentum.
const project = (v: number) => Math.max(-90, Math.min(90, ((v / 1000) * 0.97) / (1 - 0.97)));

function hill(w: number, h: number, height: (min: number) => number) {
  let d = `M0 ${h}`;
  for (let m = 0; m <= 1440; m += 12) d += `L${((m / 1440) * w).toFixed(1)} ${height(m).toFixed(1)}`;
  return `${d}L${w} ${h}Z`;
}

export function Sky({ item, onRead }: { item: QueueItem | undefined; onRead: (i: QueueItem) => void }) {
  const { updateQueue, say, agents } = useStore();
  const now = useNow();
  const nowMin = minutesOf(now);
  const still = useReducedMotion();

  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1200, h: 620 });
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  const { w, h } = size;

  /* The post marker and the sky each follow their own spring. */
  const saved = item?.at ? minutesOf(item.at) : BEST_MIN;
  const mark = useMotionValue(saved);
  const sky = useMotionValue(nowMin);
  const [m, setM] = useState(saved);
  const [s, setS] = useState(nowMin);
  useMotionValueEvent(mark, "change", setM);
  useMotionValueEvent(sky, "change", setS);
  const [held, setHeld] = useState(false);
  const grab = useRef<{ dx: number; trail: { t: number; m: number }[]; from: number } | null>(null);

  const glide = (v: typeof mark, to: number, velocity = 0, bounce = 0) => {
    if (still) return void v.jump(to);
    animate(v, to, { type: "spring", visualDuration: 0.45, bounce, velocity });
  };
  useEffect(() => { if (!grab.current) glide(mark, saved); }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!held) glide(sky, nowMin); }, [nowMin, held]); // eslint-disable-line react-hooks/exhaustive-deps

  // A post going out today can't be moved into the past.
  const first = item?.at && fmtDay(item.at) === "Today" ? Math.min(LAST, Math.ceil((nowMin + 5) / STEP) * STEP) : 0;
  const snap = (v: number) => Math.min(LAST, Math.max(first, Math.round(v / STEP) * STEP));

  const commit = (to: number, velocity = 0) => {
    if (!item?.at) return;
    glide(mark, to, velocity, velocity ? 0.18 : 0);
    if (to === saved) return;
    const before = item.at;
    updateQueue(item.id, { at: withMinutes(before, to) });
    say(`Moved to ${fmtTime(to)}`, () => updateQueue(item.id, { at: before }));
  };

  const toMin = (clientX: number) => ((clientX - box.current!.getBoundingClientRect().left) / w) * 1440;
  const down = (e: PointerEvent<HTMLElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    mark.stop();
    grab.current = { dx: toMin(e.clientX) - mark.get(), trail: [], from: e.clientX };
    setHeld(true);
  };
  const move = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    let next = toMin(e.clientX) - g.dx;
    // Soft edges: past the limit it follows less and less.
    const over = next < first ? next - first : next > LAST ? next - LAST : 0;
    if (over) next = next - over + (over * 120 * 0.55) / (120 + 0.55 * Math.abs(over));
    mark.set(next);
    if (!still) animate(sky, next, { type: "spring", visualDuration: 0.35, bounce: 0 });
    g.trail.push({ t: e.timeStamp, m: next });
    if (g.trail.length > 6) g.trail.shift();
  };
  const up = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    grab.current = null;
    setHeld(false);
    const a = g.trail[0];
    const b = g.trail.at(-1);
    const fresh = a && b && b.t > a.t && e.timeStamp - b.t < 60;
    const v = fresh ? ((b.m - a.m) / (b.t - a.t)) * 1000 : 0;
    if (Math.abs(e.clientX - g.from) < 3) return commit(saved);
    commit(snap(mark.get() + project(v)), Math.max(-2000, Math.min(2000, v)));
  };
  const key = (e: KeyboardEvent) => {
    const by = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP, PageUp: 60, PageDown: -60 }[e.key];
    const to = by ? saved + by : e.key === "Home" ? first : e.key === "End" ? LAST : null;
    if (to === null) return;
    e.preventDefault();
    commit(snap(to));
  };

  /* Geometry */
  const base = h - 34;
  const rise = Math.min(170, h * 0.27);
  const crest = (min: number) => base - 26 - (online(min) / 100) * rise;
  const paths = useMemo(() => ({
    near: hill(w, h, crest),
    far: hill(w, h, (x) => base - 64 - (online(x * 0.8 + 210) / 100) * rise * 0.95),
  }), [w, h]); // eslint-disable-line react-hooks/exhaustive-deps

  const c = skyAt(s);
  const night = nightness(s);
  const X = (min: number) => (min / 1440) * w;
  const horizon = base - rise * 0.55;
  // On phones the text spans the full width, so the sun and moon stay below it.
  const climb = h * (w < 760 ? 0.13 : 0.5);
  const sunY = horizon - sunHeight(s) * climb;
  // The moon runs the other half of the day.
  const moonAt = s < 720 ? s + 1440 : s;
  const moonT = (moonAt - 1110) / 690;
  const moonY = horizon - Math.sin(moonT * Math.PI) * climb;

  const shown = snap(m);
  const pct = Math.min(100, Math.round((online(shown) / online(BEST_MIN)) * 100));
  const markX = Math.min(w - 8, Math.max(8, X(m)));
  const pillX = Math.min(w - 62, Math.max(62, markX));

  return (
    <section className="sky" aria-label="Next post" style={{ background: `linear-gradient(${c.top} 34%, ${c.low} 90%)` }}>
      <div className="sky-stage" ref={box}>
        <svg width={w} height={h} aria-hidden="true">
          <defs>
            <radialGradient id="glow"><stop offset="0" stopColor="#ffe9b8" stopOpacity=".5" /><stop offset="1" stopColor="#ffd48a" stopOpacity="0" /></radialGradient>
          </defs>
          {night > 0 && <g opacity={night} fill="#fff">{STARS.map((p, i) => <circle key={i} cx={p.x * w} cy={p.y * h} r={p.r} opacity={0.35 + (i % 4) * 0.18} />)}</g>}
          {moonT > 0 && moonT < 1 && (
            <g opacity={Math.max(0.15, night)} transform={`translate(${X(s)} ${moonY})`}>
              <circle r="17" fill="#eef2ff" /><circle r="4" cx="-5" cy="-3" fill="#d3dbf2" /><circle r="2.6" cx="6" cy="5" fill="#d3dbf2" />
            </g>
          )}
          {sunHeight(s) > -0.25 && <g transform={`translate(${X(s)} ${sunY})`}><circle r="96" fill="url(#glow)" /><circle r="22" fill="#fff3d1" /></g>}
          <path d={paths.far} fill={c.far} />
          <path d={paths.near} fill={c.near} />
          {item && <line x1={markX} x2={markX} y1={crest(m) - 34} y2={crest(m)} stroke="#fff" strokeWidth="2" />}
          {(w > 700 ? [0, 3, 6, 9, 12, 15, 18, 21] : [0, 6, 12, 18]).map((hr) => (
            <text key={hr} x={X(hr * 60) + 12} y={h - 14} className="hour">{fmtTime(hr * 60).replace(":00", "")}</text>
          ))}
        </svg>

        {item && (
          <div className={`marker ${held ? "held" : ""}`} role="slider" tabIndex={0} aria-label="Posting time"
            aria-valuemin={first} aria-valuemax={LAST} aria-valuenow={shown} aria-valuetext={`${fmtTime(shown)}, ${pct}% of your busiest hour`}
            style={{ transform: `translate(${markX}px, ${crest(m)}px)` }}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
            <span className="pill" style={{ transform: `translate(calc(-50% + ${pillX - markX}px), -66px)` }}>{fmtTime(shown)}</span>
            <span className="knob" />
          </div>
        )}
      </div>

      <div className="sky-copy">
        {item ? (
          <>
            <p className="when">{agents.poster ? `Goes out ${fmtDay(item.at!).toLowerCase()}, ${fmtIn(withMinutes(item.at!, shown) - now)}` : "Poster is paused"}</p>
            <h1>{item.topic}</h1>
            <p className="hint" aria-live="off">
              {pct >= 97 ? "Your busiest hour. " : `${pct}% as busy as your best hour. `}
              <span>Drag the marker to change the time.</span>
            </p>
            <div className="row">
              <button className="btn on-sky" onClick={() => onRead(item)}>Read post</button>
              {snap(BEST_MIN) !== saved && (
                <button className="btn on-sky quiet" onClick={() => commit(snap(BEST_MIN))}><Sparkles size={17} aria-hidden="true" />Move to {fmtTime(snap(BEST_MIN))}</button>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="when">Nothing scheduled</p>
            <h1>Give a post a time and it will appear here</h1>
            <div className="row"><a className="btn on-sky" href="/queue">Open queue<ArrowRight size={17} aria-hidden="true" /></a></div>
          </>
        )}
      </div>
    </section>
  );
}
