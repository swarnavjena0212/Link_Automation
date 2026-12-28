"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { animate, useMotionValue, useMotionValueEvent, useReducedMotion } from "motion/react";
import { Dial } from "@/components/Dial";
import { atDay, dayOffset, fmtDay, fmtIn, fmtTime, minutesOf } from "@/lib/format";
import { spring, sun } from "@/lib/scene";
import { useNow, useStore } from "@/lib/store";
import { DAYS, SLOT, bestMinute, busyHours, levelOf, nextBest, nextSlot, rival, scoreAt, type Level } from "@/lib/timing";

const LAST = DAYS * 1440 - SLOT;
const ANSWER: Record<Level, string> = { great: "Great time", good: "Good time", quiet: "Not now" };
const project = (v: number) => Math.max(-90, Math.min(90, (v / 1000) * 32));
const range = (a: number, b: number) => {
  const [x, y] = [fmtTime(a), fmtTime(b)];
  return `${x.slice(-2) === y.slice(-2) ? x.slice(0, -3) : x} to ${y}`;
};

export default function Timing() {
  const { queue, next: soonest, updateQueue, say, agents, toggleAgent, write } = useStore();
  const router = useRouter();
  const wanted = useSearchParams().get("post");
  // Plan sends you here for one post. Opened any other way, it is about your next one.
  const chosen = queue.find((q) => q.id === wanted && !q.sending);
  const next = chosen ?? soonest;
  const now = useNow();
  const still = useReducedMotion();
  // Minutes since midnight today, so dragging past midnight simply keeps counting.
  const nowMin = minutesOf(now);
  const first = nextSlot(now);
  const [picked, setPicked] = useState<number | null>(() => {
    const d = chosen?.at ? dayOffset(chosen.at, now) : -1; // start where the post already is
    return d >= 0 && d < DAYS && chosen!.at! > now ? d * 1440 + minutesOf(chosen!.at!) : null;
  }); // null = follow the clock
  const sel = picked ?? nowMin;
  const day = Math.min(DAYS - 1, Math.floor(sel / 1440));

  const mark = useMotionValue(sel);
  const [shown, setShown] = useState(sel);
  useMotionValueEvent(mark, "change", (v) => { setShown(v); sun.set(atDay(0) + v * 60_000); });

  useEffect(() => () => mark.stop(), [mark]); // leaving the screen hands the sun back

  const snap = (v: number) => Math.min(LAST, Math.max(first, Math.round(v / SLOT) * SLOT));
  const glide = (to: number, velocity = 0) => {
    if (to === mark.get()) return spring(sun, atDay(0) + to * 60_000, 1.6); // handle is already there, only the light moves
    sun.stop();
    if (still) return void mark.jump(to);
    // Whole days are skipped, so the sun never whips round more than once.
    const skip = Math.round((to - mark.get()) / 1440) * 1440;
    if (skip) mark.jump(mark.get() + skip);
    animate(mark, to, { type: "spring", visualDuration: 0.6, bounce: velocity ? 0.15 : 0, velocity });
  };
  const pick = (to: number, velocity = 0) => { const m = snap(to); setPicked(m); glide(m, velocity); };
  const toNow = () => { setPicked(null); glide(nowMin); };
  useEffect(() => { if (picked === null) glide(nowMin); }, [nowMin]); // eslint-disable-line react-hooks/exhaustive-deps

  const at = picked === null ? now : atDay(day, sel % 1440);
  const weekday = new Date(atDay(day)).getDay();
  const score = scoreAt(at);
  const level = levelOf(score);
  const best = nextBest(now);
  const dayBest = bestMinute(weekday, day === 0 ? first : 0);
  const isBest = picked !== null && at === best.at;

  // What the button would do: your chosen time, or the agent's when you have not chosen one.
  const target = picked !== null ? at : level === "great" ? atDay(0, first) : best.at;
  const label = `${fmtDay(target).toLowerCase().replace(/^\w{3},/, (s) => s[0].toUpperCase() + s.slice(1))}, ${fmtTime(minutesOf(target))}`;
  const clash = rival(queue, target, next?.id);
  const move = () => {
    if (!next) return;
    const { id, at: was } = next;
    updateQueue(id, { at: target });
    say(`${was ? "Moved to" : "Set for"} ${label}`, () => updateQueue(id, { at: was }));
    if (chosen) router.push(`/plan?day=${dayOffset(target, now)}`);
  };

  if (!agents.timer) return (
    <div className="page timing"><div className="advice">
      <h1 className="verdict">Paused</h1>
      <p>The Timekeeper is off, so it isn&apos;t watching for busy hours.</p>
      <div className="advice-actions"><button className="btn" onClick={() => toggleAgent("timer")}>Turn it on</button></div>
    </div></div>
  );

  return (
    <>
      <Dial mark={mark} at={shown} weekday={weekday} best={dayBest} first={first} last={LAST} text={`${fmtDay(at)}, ${fmtTime(sel)}. ${ANSWER[level]}`}
        onHold={() => { mark.stop(); sun.stop(); }} onDrag={(m) => { mark.set(m); setPicked(snap(m)); }} onDrop={(m, v) => pick(m + project(v), v)} onPick={(m) => pick(m)} />
      <div className="page timing">
        <div className="advice">
          <Link href="/plan" className="link back"><ChevronLeft size={18} aria-hidden="true" />Plan</Link>
          {chosen && <p className="for">{chosen.topic}</p>}
          <p className="ask">{picked === null ? "Is now a good time to post?" : `Is ${fmtDay(at).toLowerCase() === "today" || day === 1 ? fmtDay(at).toLowerCase() : fmtDay(at)}, ${fmtTime(sel)} a good time?`}</p>
          <h1 className={`verdict ${level}`} aria-live="polite">{picked === null && level === "great" ? "Post now" : picked !== null && level === "quiet" ? "Too quiet" : ANSWER[level]}</h1>
          <p>{level === "great" ? "This is when most of your followers are active." : level === "good" ? "Plenty of followers are active, but not the most." : "Few of your followers are active."} It&apos;s {score}% as busy as the best hour of your week.</p>
          {!isBest && <p className="better">Best time coming up: <button className="link inline" onClick={() => pick(best.day * 1440 + best.min)}>{fmtDay(best.at)}, {fmtTime(best.min)}</button> <span className="muted">{fmtIn(best.at - now)}</span></p>}
          {isBest && <p className="better">This is the best time coming up, {fmtIn(best.at - now)}.</p>}
          <div className="advice-actions">
            {!next ? <button className="btn" onClick={() => write({ at: target })}>Write a post for {label}</button>
              : next.at === target ? <p className="set">{chosen ? "This post" : "Your next post"} is already set for {label}</p>
              : <button className="btn" onClick={move}>{chosen ? (chosen.at ? "Move to" : "Set for") : "Move next post to"} {label}</button>}
            {picked !== null && <button className="btn soft" onClick={toNow}>Back to now</button>}
          </div>
          {clash && next && <p className="warn small">Another post goes out within 12 hours of this, so they may compete.</p>}
        </div>

        <section className="glass group week" aria-labelledby="busy">
          <div className="days" role="group" aria-label="Choose a day">
            {Array.from({ length: DAYS }, (_, d) => {
              const ts = atDay(d), min = bestMinute(new Date(ts).getDay(), d === 0 ? first : 0), s = min === null ? 0 : scoreAt(atDay(d, min));
              return (
                <button key={d} aria-pressed={d === day} disabled={min === null} aria-label={`${fmtDay(ts)}, best time ${min === null ? "has passed" : `${fmtTime(min)}, ${ANSWER[levelOf(s)] === "Not now" ? "quiet" : levelOf(s)}`}`} onClick={() => pick(d * 1440 + min!)}>
                  <span className="day-bar"><i className={levelOf(s)} style={{ height: `${Math.max(8, s)}%` }} /></span>
                  <span>{d === 0 ? "Today" : new Date(ts).toLocaleDateString("en-GB", { weekday: "short" })}</span>
                </button>
              );
            })}
          </div>
          <h2 id="busy">Busy hours {day < 2 ? fmtDay(at).toLowerCase() : `on ${new Date(at).toLocaleDateString("en-GB", { weekday: "long" })}`}</h2>
          <ul className="spans">
            {busyHours(weekday).map((s) => {
              const over = day === 0 && s.to <= first;
              return <li key={s.from}><button disabled={over} onClick={() => pick(day * 1440 + Math.max(s.peak, day === 0 ? first : 0))}>{range(s.from, s.to)}{over && <span className="muted"> passed</span>}</button></li>;
            })}
          </ul>
          <p className="key small muted"><i className="great" />Great<i className="good" />Good<i className="quiet" />Quiet</p>
        </section>
      </div>
    </>
  );
}
