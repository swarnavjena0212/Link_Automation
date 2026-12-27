export const MIN = 60_000;
export const DAY = 86_400_000;

/** A timestamp `offset` days from today, at `min` minutes past midnight. */
export function atDay(offset: number, min = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  d.setMinutes(min);
  return d.getTime();
}

export function minutesOf(ts: number) {
  const d = new Date(ts);
  return d.getHours() * 60 + d.getMinutes();
}

/** Same calendar day, new time of day. */
export function withMinutes(ts: number, min: number) {
  const d = new Date(ts);
  d.setHours(0, min, 0, 0);
  return d.getTime();
}

export function dayOffset(ts: number, now = Date.now()) {
  const a = new Date(ts).setHours(0, 0, 0, 0);
  const b = new Date(now).setHours(0, 0, 0, 0);
  return Math.round((a - b) / DAY);
}

export function fmtTime(min: number) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export const fmtDate = (ts: number) =>
  new Date(ts).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function fmtDay(ts: number) {
  const o = dayOffset(ts);
  if (o === 0) return "Today";
  if (o === 1) return "Tomorrow";
  if (o === -1) return "Yesterday";
  return new Date(ts).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

export function fmtIn(ms: number) {
  const m = Math.max(0, Math.round(ms / MIN));
  if (m >= 2880) return `in ${Math.round(m / 1440)} days`;
  if (m >= 60) return `in ${Math.floor(m / 60)} h ${m % 60} min`;
  return `in ${m} min`;
}

export function fmtAgo(min: number) {
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 1440)} d ago`;
}

export function fmtNum(n: number) {
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}K`;
  return Math.round(n).toLocaleString("en-US");
}

/** Value for <input type="datetime-local"> in the viewer's own timezone. */
export function toInput(ts: number) {
  const d = new Date(ts);
  return new Date(ts - d.getTimezoneOffset() * MIN).toISOString().slice(0, 16);
}
