"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent, type CSSProperties, type PointerEvent } from "react";
import { animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform } from "motion/react";
import { Send } from "lucide-react";
import { type QueueItem } from "@/lib/data";
import { lightAt, nightAt } from "@/lib/daylight";
import { fmtDay, fmtIn, fmtTime, minutesOf, withMinutes } from "@/lib/format";
import { CITIES, cam, homeCity, launch, spring, sun } from "@/lib/scene";
import { useNow, useStore } from "@/lib/store";
import { bestMinute, shareOfDay } from "@/lib/timing";
import { Word } from "./Word";

const STEP = 15;
const LAST = 1440 - STEP;
const H = 176;
const BASE = H - 34;
const LIFT = 22; // how far bars rise under the handle

const height = (day: number, min: number) => 6 + (shareOfDay(day, min) / 100) * (BASE - LIFT - 26);
/** Bars swell near a point and settle with distance, like the Mac Dock. */
const lens = (d: number) => Math.exp(-((d / 62) ** 2));
const crest = (day: number, min: number) => BASE - height(day, min) - LIFT;
// Where a flick would come to rest (Apple's scroll-deceleration formula), capped at
// 90 minutes because picking a time needs precision more than momentum.
const project = (v: number) => Math.max(-90, Math.min(90, ((v / 1000) * 0.97) / (1 - 0.97)));

/** Shows the most urgent thing only. The order of the checks below is the order of importance. */
export function NextPost() {
  const { queue, next, agents, write } = useStore();
  const now = useNow();
  const router = useRouter();
  const plan = () => router.push("/plan");

  const unsure = queue.find((q) => q.sending);
  if (unsure) return <Ask word="Check" note="LinkedIn didn't confirm this post" title={unsure.topic} action="Check it" onAction={() => write({ item: unsure })} />;
  const stuck = queue.find((q) => q.problem);
  if (stuck) return <Ask word="Oops" note="This post couldn't go out" title={stuck.topic} action="See why" onAction={plan} />;
  // The Poster still sends a post up to 15 minutes late, so it isn't missed before that.
  const missed = queue.find((q) => q.status === "ready" && q.at && q.at < now - (agents.poster ? 900_000 : 0));
  if (missed) return <Ask word="Missed" note="The time for this post has passed" title={missed.topic} action="Pick a new time" onAction={() => write({ item: missed })} />;
  if (next?.at) return <Picker item={next} at={next.at} />;
  const review = queue.filter((q) => q.status === "review");
  if (review.length) return <Ask word="Review" note="Waiting for your OK" title={review.length === 1 ? review[0].topic : `${review.length} posts are ready to read`} action={review.length === 1 ? "Review post" : "Review posts"} onAction={plan} />;
  const drafts = queue.filter((q) => q.status === "draft");
  if (drafts.length) return <Ask word="Draft" note={drafts.length === 1 ? "One unfinished post" : `${drafts.length} unfinished posts`} title={drafts[0].topic} action="Finish it" onAction={() => write({ item: drafts[0] })} />;
  return <Ask word="Quiet" note="Nothing scheduled" title="What do you want to say next?" action="Write a post" onAction={() => write({})} />;
}

function Ask({ word, note, title, action, onAction }: { word: string; note: string; title: string; action: string; onAction: () => void }) {
  return (
    <section className="hero" aria-label="What to do now">
      <h1 className="clock empty"><Word key={word} text={word} /></h1>
      <div className="deck-panel ask-panel glass"><div className="panel-top"><div className="grow"><p className="muted">{note}</p><p className="next-title">{title}</p></div><button className="btn" onClick={onAction}>{action}</button></div></div>
    </section>
  );
}

let greeted = false; // the arrival lights play once per visit
const sendAll = () => launch(CITIES.filter((c) => c !== homeCity()).map((c) => c.at));

function Picker({ item, at }: { item: QueueItem; at: number }) {
  const { write, updateQueue, say, agents, linkedin, setYou } = useStore();
  const now = useNow();
  const still = useReducedMotion();

  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(932);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  const saved = minutesOf(at);
  const mark = useMotionValue(saved);
  const [m, setM] = useState(saved);
  // While you hold the handle, it moves the real sun.
  useMotionValueEvent(mark, "change", (v) => { setM(v); if (grab.current) sun.set(at + (v - saved) * 60_000); });
  useEffect(() => { spring(sun, at, 1.6); }, [at]);
  const drift = useTransform(cam.nudgeLon, (v) => v * 3);
  useEffect(() => {
    if (greeted) return;
    const t = setTimeout(() => { greeted = true; sendAll(); }, 2100);
    return () => clearTimeout(t);
  }, []);
  const [held, setHeld] = useState(false);

  // Bars rise from the baseline, left to right, when the screen opens.
  const rise = useMotionValue(0);
  const [grow, setGrow] = useState(0);
  useMotionValueEvent(rise, "change", setGrow);
  // A smaller ripple follows the mouse; `ripple` fades it in and out.
  const pointer = useMotionValue(saved);
  const ripple = useMotionValue(0);
  const [hover, setHover] = useState(saved);
  const [near0, setNear0] = useState(0);
  useMotionValueEvent(pointer, "change", setHover);
  useMotionValueEvent(ripple, "change", setNear0);
  useEffect(() => {
    if (still) return void rise.jump(1);
    const a = animate(rise, 1, { type: "spring", bounce: 0, visualDuration: 0.8 });
    return () => a.stop();
  }, [rise, still]);
  const grab = useRef<{ dx: number; trail: { t: number; m: number }[]; from: number } | null>(null);

  const glide = (to: number, velocity = 0) => {
    if (still) return void mark.jump(to);
    // Bounce only when a flick put momentum into it.
    animate(mark, to, { type: "spring", visualDuration: 0.4, bounce: velocity ? 0.18 : 0, velocity });
  };
  useEffect(() => { if (!grab.current) glide(saved); }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  // A post going out today can't be moved into the past.
  const first = fmtDay(at) === "Today" ? Math.min(LAST, Math.ceil((minutesOf(now) + 5) / STEP) * STEP) : 0;
  const snap = (v: number) => Math.min(LAST, Math.max(first, Math.round(v / STEP) * STEP));

  const commit = (to: number, velocity = 0) => {
    glide(to, velocity);
    if (to === saved) return spring(sun, at);
    updateQueue(item.id, { at: withMinutes(at, to) });
    say(`Moved to ${fmtTime(to)}`, () => updateQueue(item.id, { at }));
  };

  const wander = (e: PointerEvent) => {
    if (still || e.pointerType !== "mouse") return;
    const to = toMin(e.clientX);
    if (ripple.get() < 0.05) pointer.jump(to);
    else animate(pointer, to, { type: "spring", bounce: 0, visualDuration: 0.18 });
    animate(ripple, 1, { type: "spring", bounce: 0, visualDuration: 0.25 });
  };
  const leave = () => { animate(ripple, 0, { type: "spring", bounce: 0, visualDuration: 0.35 }); };

  const toMin = (clientX: number) => ((clientX - box.current!.getBoundingClientRect().left) / w) * 1440;
  const down = (e: PointerEvent<HTMLElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    mark.stop(); sun.stop();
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

  const weekday = new Date(at).getDay();
  const shown = snap(m);
  const [clock, half] = fmtTime(shown).split(" ");
  const pct = Math.round(shareOfDay(weekday, shown));
  const best = snap(bestMinute(weekday)!);
  const x = (m / 1440) * w;
  const connected = !linkedin || (!!linkedin.account && linkedin.account.until > now);
  const bars = w > 640 ? 96 : 48;
  const gap = w / bars;
  const light = lightAt(m);

  return (
    <section className="hero" aria-label="Next post" style={{ "--light": light, "--night": nightAt(m) } as CSSProperties}>
      <motion.h1 className="clock" style={{ x: drift }}><Word text={clock} small={half} /></motion.h1>
      <div className="deck-panel glass">
      <div className="panel-top">
        <div className="grow">
          <p className="when">{!connected ? "Connect LinkedIn so this can go out" : agents.poster ? `Next post ${fmtDay(at).toLowerCase()}, ${fmtIn(withMinutes(at, shown) - now)}` : "Posting is off, so this stays here"}</p>
          <p className="next-title"><button onClick={() => write({ item })}>{item.topic}</button></p>
          <p className="muted">{best === saved && !held ? "Most of your followers are online then" : <>{pct}% as busy as the best hour that day. <button className="link inline" onClick={() => commit(best)}>Use {fmtTime(best)}</button></>}</p>
        </div>
        {!connected || !agents.poster ? <button className="btn" onClick={() => setYou(true)}>{connected ? "Turn on posting" : "Connect LinkedIn"}</button>
          : <button className="btn" onClick={() => { sendAll(); say("Just a preview. Nothing was posted."); }}><Send size={17} aria-hidden="true" />Preview launch</button>}
      </div>

      <div className="track" ref={box} onPointerMove={wander} onPointerLeave={leave}>
        <svg width={w} height={H} aria-hidden="true" onClick={(e) => commit(snap(toMin(e.clientX)))}>
          <rect width={w} height={H} fill="transparent" />
          {Array.from({ length: bars }, (_, i) => {
            const t = ((i + 0.5) / bars) * 1440;
            const near = lens(t - m);
            const tall = (height(weekday, t) + near * LIFT + lens(t - hover) * near0 * (1 - near) * 14) * Math.min(1, Math.max(0, grow * 1.6 - (i / bars) * 0.6));
            return (
              <g key={i}>
                <rect x={i * gap} y={BASE - tall} width={gap * 0.5} height={tall} rx={gap * 0.25} className="bar" />
                {near > 0.02 && <rect x={i * gap} y={BASE - tall} width={gap * 0.5} height={tall} rx={gap * 0.25} fill={light} opacity={near} />}
              </g>
            );
          })}
          {[0, 6, 12, 18, 24].map((h) => (
            <text key={h} x={(h / 24) * w} y={H - 8} className="axis" textAnchor={h === 0 ? "start" : h === 24 ? "end" : "middle"}>{fmtTime(h * 60).replace(":00", "")}</text>
          ))}
        </svg>
        <div className={held ? "knob held" : "knob"} role="slider" tabIndex={0} aria-label="Posting time"
          aria-valuemin={first} aria-valuemax={LAST} aria-valuenow={shown} aria-valuetext={`${fmtTime(shown)}, ${pct}% of the busiest hour that day`}
          style={{ transform: `translate(${x}px, ${crest(weekday, m)}px)` }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}><span /></div>
      </div>
      </div>
    </section>
  );
}
