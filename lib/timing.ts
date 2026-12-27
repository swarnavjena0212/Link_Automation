/**
 * The Timekeeper. Decides whether a moment is worth posting in, and finds better ones.
 * The rules live here; the activity numbers they read come from lib/data.ts.
 */
import { DAY_WEIGHT, online, type QueueItem } from "./data";
import { atDay, minutesOf } from "./format";

export const SLOT = 15;
export const DAYS = 7;
export type Level = "great" | "good" | "quiet";

const weekend = (day: number) => day === 0 || day === 6;
/** How many people are active, 0 to 100, on a weekday (0 = Sunday) at a minute past midnight. */
const active = (day: number, min: number) => online(weekend(day) ? min - 90 : min) * DAY_WEIGHT[day];
const SLOTS = Array.from({ length: 1440 / SLOT }, (_, i) => i * SLOT);
const top = (day: number) => Math.max(...SLOTS.map((m) => active(day, m)));
const DAY_TOP = DAY_WEIGHT.map((_, d) => top(d));
const WEEK_TOP = Math.max(...DAY_TOP);

/** 100 = the busiest moment of the whole week. */
export const score = (day: number, min: number) => Math.max(0, Math.min(100, Math.round((active(day, min) / WEEK_TOP) * 100)));
/** 100 = the busiest moment of that one day. */
export const shareOfDay = (day: number, min: number) => Math.max(0, Math.min(100, (active(day, min) / DAY_TOP[day]) * 100));
export const levelOf = (s: number): Level => (s >= 80 ? "great" : s >= 60 ? "good" : "quiet");
export const scoreAt = (ts: number) => score(new Date(ts).getDay(), minutesOf(ts));

export const nextSlot = (ts: number) => Math.ceil((minutesOf(ts) + 1) / SLOT) * SLOT;
/** Busiest minute of a day, optionally only counting what is left of it. */
export function bestMinute(day: number, from = 0) {
  const left = SLOTS.filter((m) => m >= from);
  return left.length ? left.reduce((a, b) => (active(day, b) > active(day, a) ? b : a)) : null;
}
/** The soonest great moment, or failing that the best one this week. */
export function nextBest(now: number) {
  const options = Array.from({ length: DAYS }, (_, d) => {
    const min = bestMinute(new Date(atDay(d)).getDay(), d === 0 ? nextSlot(now) : 0);
    return min === null ? null : { day: d, min, at: atDay(d, min), score: scoreAt(atDay(d, min)) };
  }).filter((o) => o !== null);
  return options.find((o) => levelOf(o.score) === "great") ?? options.reduce((a, b) => (b.score > a.score ? b : a));
}
/** Stretches of a day that reach at least three quarters of its peak. */
export function busyHours(day: number) {
  const spans: { from: number; to: number; peak: number }[] = [];
  for (const m of SLOTS) {
    if (shareOfDay(day, m) < 75) continue;
    const last = spans.at(-1);
    if (last && last.to === m) { last.to = m + SLOT; if (active(day, m) > active(day, last.peak)) last.peak = m; }
    else spans.push({ from: m, to: m + SLOT, peak: m });
  }
  return spans;
}
/** Another post close enough to compete for the same readers. */
export const rival = (queue: QueueItem[], ts: number, self?: string) =>
  queue.find((q) => q.id !== self && q.at && q.status !== "draft" && Math.abs(q.at - ts) < 12 * 3_600_000);
