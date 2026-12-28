/**
 * Reads posts out of the owner's Google Sheet: Topic, Expert, Post text, Date, Time, Photos.
 * A cell that can't be read is reported and left alone, never guessed.
 */
import { parseCsv, titleOf } from "./linkedin-import.ts";
import { photosId } from "./photos.ts";

/** A problem worth explaining to the person, in words they can act on. */
export class SheetError extends Error {}

export const HEADINGS = ["Topic", "Expert", "Post text", "Date", "Time", "Photos"];
export const MAX_ROWS = 500;

/** `wall` is the date and time as written, with no timezone; `at` is that moment in the owner's timezone. */
export type SheetRow = {
  key: string; row: number; topic: string; expert: string; body: string; wall: string | null; at: string | null;
  file: string; // the photos, a PDF's id in Google Drive
  past: boolean; keep_body: boolean; keep_at: boolean; keep_file: boolean; // keep_*: the cell couldn't be read, so don't touch what's saved
};

/** The parts of a Google Sheets link that matter, and a tidy link to save. */
export function sheetRef(link: string) {
  let u: URL;
  try { u = new URL(link.trim()); } catch { return null; }
  const id = u.pathname.match(/^\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]{20,100})(?:\/|$)/)?.[1];
  if (u.protocol !== "https:" || u.hostname !== "docs.google.com" || !id) return null;
  const gid = (u.hash + "&" + u.search).match(/[#?&]gid=(\d{1,12})/)?.[1] ?? null;
  return { id, gid, url: `https://docs.google.com/spreadsheets/d/${id}/edit${gid ? `#gid=${gid}` : ""}` };
}

const COLUMNS = {
  topic: ["topic", "topics", "title"], expert: ["expert", "experts", "subject"],
  body: ["posttext", "post", "text"], date: ["date", "postdate"], time: ["time", "posttime"],
  file: ["photos", "photo", "images", "pdf"],
};
type Column = keyof typeof COLUMNS;
const NAMES: Record<Column, string> = { topic: "Topic", expert: "Expert", body: "Post text", date: "Date", time: "Time", file: "Photos" };

export function readRows(csv: string, timeZone: string, now = Date.now()): { rows: SheetRow[]; notes: string[] } {
  const all = parseCsv(csv.replaceAll("\0", ""));
  const plain = (r: string[]) => r.map((c) => c.toLowerCase().replace(/[^a-z]/g, ""));
  const find = (r: string[], c: Column) => plain(r).findIndex((h) => COLUMNS[c].includes(h));
  const top = all.slice(0, 10).findIndex((r) => find(r, "topic") >= 0 && find(r, "body") >= 0);
  if (top < 0) throw new SheetError(`The headings weren't found. The first row needs: ${HEADINGS.join(", ")}.`);
  const at = Object.fromEntries((Object.keys(COLUMNS) as Column[]).map((c) => [c, find(all[top], c)])) as Record<Column, number>;

  const rows = new Map<string, SheetRow>(), notes: string[] = [];
  const missing = (Object.keys(at) as Column[]).filter((c) => at[c] < 0 && c !== "file").map((c) => NAMES[c]);
  if (missing.length) notes.push(`No column called ${missing.join(" or ")}.`);

  for (let i = top + 1; i < all.length; i++) {
    const cell = (c: Column) => (at[c] < 0 ? "" : all[i][at[c]] ?? "").trim();
    const body = cell("body"), row = i + 1;
    if (!cell("topic") && !body) continue;
    if (rows.size === MAX_ROWS) { notes.push(`Only the first ${MAX_ROWS} posts are read.`); break; }
    const topic = (cell("topic") || titleOf(body)).slice(0, 300).trim(), expert = cell("expert").slice(0, 100).trim();
    const key = `${topic}|${expert}`.toLowerCase().replace(/\s+/g, " ");
    const twin = rows.get(key);
    if (twin) { notes.push(`Row ${row} has the same topic and expert as row ${twin.row}, so it was left out.`); continue; }

    const keep_body = body.length > 3000;
    if (keep_body) notes.push(`Row ${row}: the post text is over LinkedIn's 3,000 characters.`);
    const when = readWhen(cell("date"), cell("time"));
    if ("problem" in when) notes.push(`Row ${row}: ${when.problem}`);
    const link = cell("file"), file = photosId(link) ?? "", keep_file = !!link && !file;
    if (keep_file) notes.push(`Row ${row}: Photos needs a Google Drive link to a PDF.`);
    const wall = "wall" in when ? when.wall : null, ms = wall ? toUtc(wall, timeZone) : null;
    rows.set(key, {
      key, row, topic, expert, body: keep_body ? "" : body, wall, at: ms === null ? null : new Date(ms).toISOString(),
      file, past: ms !== null && ms <= now, keep_body, keep_file, keep_at: "problem" in when,
    });
  }
  return { rows: [...rows.values()], notes };
}

/* ---------- Dates and times, as Google Sheets shows them ---------- */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const two = (n: number) => String(n).padStart(2, "0");

function readWhen(date: string, time: string): { wall: string | null } | { problem: string } {
  if (!date) return time ? { problem: "it has a time but no date." } : { wall: null };
  const day = readDate(date);
  if (typeof day === "string") return { problem: day };
  const min = time ? readTime(time) : 540; // no time: 9:00 AM
  if (min === null) return { problem: `the time "${time.slice(0, 30)}" isn't clear. Write it like 9:00 AM.` };
  return { wall: `${day.y}-${two(day.m)}-${two(day.d)}T${two(Math.floor(min / 60))}:${two(min % 60)}` };
}

/** The date, or a sentence saying what's wrong with it. */
function readDate(raw: string): { y: number; m: number; d: number } | string {
  const quoted = `"${raw.slice(0, 30)}"`;
  const s = raw.toLowerCase().replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*[,.\s]+/, "").replace(/(\d)(st|nd|rd|th)\b/g, "$1");
  const word = (w: string) => (w.length >= 3 ? MONTHS.indexOf(w.slice(0, 3)) + 1 : 0);
  let y = 0, m = 0, d = 0, x: RegExpMatchArray | null;
  if ((x = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) [y, m, d] = [+x[1], +x[2], +x[3]];
  else if ((x = s.match(/^(\d{1,2})[\s-]+([a-z]+)[.,]?[\s-]+(\d{4}|\d\d)$/))) [y, m, d] = [+x[3], word(x[2]), +x[1]];
  else if ((x = s.match(/^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/))) [y, m, d] = [+x[3], word(x[1]), +x[2]];
  else if ((x = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d\d)$/))) {
    const a = +x[1], b = +x[2];
    if (a <= 12 && b <= 12 && a !== b) return `the date ${quoted} could mean two different days. Write it like 5 Jan 2027.`;
    [y, m, d] = a > 12 ? [+x[3], b, a] : [+x[3], a, b];
  }
  else if (/^(\d{1,2}[\s-]+[a-z]+|[a-z]+\.?\s+\d{1,2})$/.test(s)) return `the date ${quoted} has no year. Write it like 5 Jan 2027.`;
  if (y < 100) y += 2000;
  const real = new Date(Date.UTC(y, m - 1, d));
  if (!m || !d || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d || y < 2020 || y > 2100) return `the date ${quoted} isn't clear. Write it like 5 Jan 2027.`;
  return { y, m, d };
}

/** Minutes past midnight, or null. */
function readTime(raw: string) {
  const x = raw.toLowerCase().replace(/\s+/g, "").replace(/([ap])\.?m\.?$/, "$1m").match(/^(\d{1,2})(?:[:.](\d\d))?(?::\d\d)?(am|pm)?$/);
  if (!x || (!x[2] && !x[3])) return null; // "9" alone could be morning or evening
  const h = +x[1], min = +(x[2] ?? 0);
  if (min > 59 || h > 23 || (x[3] && (h < 1 || h > 12))) return null;
  return (x[3] ? (h % 12) + (x[3] === "pm" ? 12 : 0) : h) * 60 + min;
}

/** The moment a clock in `timeZone` shows this date and time. Checked twice, because the offset can change that day. */
export function toUtc(wall: string, timeZone: string) {
  const want = Date.parse(`${wall}:00Z`);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
  const offset = (t: number) => {
    const p = Object.fromEntries(parts.formatToParts(t).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t;
  };
  const first = want - offset(want);
  return want - offset(first);
}
