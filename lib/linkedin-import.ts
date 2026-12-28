/**
 * Reads the posts out of LinkedIn's "Get a copy of your data" download: the ZIP itself,
 * or the Shares.csv inside it. The smaller ("Basic") ZIP has no Shares.csv, only the words
 * that went with each photo, in Rich_Media.csv. Runs in the browser, so the rest of that file (messages,
 * contacts) never leaves the computer.
 */
export type ImportedPost = { url: string; body: string; at: number };
/** `partial`: read from the smaller download, so only posts with a photo, and no links. */
export type ImportResult = { posts: ImportedPost[]; skipped: number; partial?: boolean };

/** Photo posts come without a link. They get this one, which opens the owner's own activity, plus their time to tell them apart. */
const NO_LINK = "https://www.linkedin.com/in/me/recent-activity/all/#photo-";
export const hasLink = (p: { url: string }) => !p.url.startsWith(NO_LINK);

/** A problem worth explaining to the person, in words they can act on. */
export class ImportError extends Error {}

const MAX_CSV = 50 * 1024 * 1024;
export const MAX_BODY = 4000;

export async function readExport(file: Blob): Promise<ImportResult> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const zipped = head[0] === 0x50 && head[1] === 0x4b;
  if (!zipped && file.size > MAX_CSV) throw new ImportError("That file is too big to be a list of posts. Choose the ZIP from LinkedIn, or Shares.csv.");
  if (!zipped) { const text = await file.text(); return isPhotoList(text) ? parsePhotos(text) : parseShares(text); }
  const shares = await fromZip(file, /(^|\/)shares[^/]*\.csv$/i);
  if (shares !== null) return parseShares(shares);
  const photos = await fromZip(file, /(^|\/)rich_media\.csv$/i);
  const found = photos === null ? null : parsePhotos(photos);
  if (found?.posts.length) return found;
  throw new ImportError("There are no posts in that ZIP. Ask LinkedIn for the larger download, which includes everything.");
}

/* ---------- ZIP: read the list of contents at the end, then only the one file we need ---------- */

async function fromZip(file: Blob, wanted: RegExp): Promise<string | null> {
  const broken = new ImportError("That ZIP couldn't be opened. Download it from LinkedIn again.");
  const tailAt = Math.max(0, file.size - 65_557);
  const tail = new DataView(await file.slice(tailAt).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw broken;
  const size = tail.getUint32(end + 12, true), start = tail.getUint32(end + 16, true);
  if (start + size > file.size) throw broken;

  const dir = new DataView(await file.slice(start, start + size).arrayBuffer());
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50;) {
    const nameLen = dir.getUint16(p + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nameLen));
    if (wanted.test(name) && !name.startsWith("__MACOSX")) {
      const method = dir.getUint16(p + 10, true), packed = dir.getUint32(p + 20, true), at = dir.getUint32(p + 42, true);
      const local = new DataView(await file.slice(at, at + 30).arrayBuffer());
      if (local.byteLength < 30 || local.getUint32(0, true) !== 0x04034b50) throw broken;
      const from = at + 30 + local.getUint16(26, true) + local.getUint16(28, true);
      const data = file.slice(from, from + packed);
      if (method !== 0 && method !== 8) throw broken;
      try { return await readText(method === 8 ? data.stream().pipeThrough(new DecompressionStream("deflate-raw")) : data.stream()); }
      catch (e) { throw e instanceof ImportError ? e : broken; }
    }
    p += 46 + nameLen + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
  }
  return null;
}

/** Counts as it goes, so a tiny ZIP can't unpack into something enormous. */
async function readText(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader(), decoder = new TextDecoder();
  let text = "", bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > MAX_CSV) { await reader.cancel(); throw new ImportError("The list of posts in that file is too big to read."); }
    text += decoder.decode(value, { stream: true });
  }
}

/* ---------- CSV ---------- */

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const s = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    }
    else if (c === '"' && cell === "") quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

// LinkedIn doesn't document these names, so spacing and capitals are ignored and likely variants accepted.
const COLUMNS = { at: ["date", "shareddate", "createdat"], url: ["sharelink", "posturl", "link", "url"], body: ["sharecommentary", "commentary", "posttext", "text"] };

export function parseShares(text: string): ImportResult {
  const rows = parseCsv(text);
  const find = (row: string[], names: string[]) => {
    const cells = row.map((c) => c.toLowerCase().replace(/[^a-z]/g, ""));
    return names.map((n) => cells.indexOf(n)).find((i) => i >= 0) ?? -1;
  };
  // Some LinkedIn files start with a few lines of notes, so look for the headings.
  const top = rows.slice(0, 10).findIndex((r) => Object.values(COLUMNS).every((names) => find(r, names) >= 0));
  if (top < 0) throw new ImportError("That doesn't look like LinkedIn's list of posts. Choose the ZIP from LinkedIn, or Shares.csv.");
  const [at, url, body] = [COLUMNS.at, COLUMNS.url, COLUMNS.body].map((names) => find(rows[top], names));

  const posts = new Map<string, ImportedPost>();
  let skipped = 0;
  for (const r of rows.slice(top + 1)) {
    if (r.every((c) => !c.trim())) continue;
    const when = parseDate(r[at] ?? ""), link = cleanUrl(r[url] ?? "");
    if (when === null || !link) { skipped++; continue; }
    posts.set(link, { url: link, at: when, body: cleanBody(r[body] ?? "") });
  }
  return { posts: [...posts.values()].sort((a, b) => b.at - a.at), skipped };
}

const isPhotoList = (text: string) => /^\uFEFF?"?Date\/Time"?,"?Media Description/i.test(text);

/** Photos added to posts, with the words of the post. Profile photos and photos without words are left out. */
export function parsePhotos(text: string): ImportResult {
  const posts = new Map<number, ImportedPost>();
  for (const [what = "", words = ""] of parseCsv(text)) {
    const m = what.trim().match(/^You uploaded a feed \w+ on ([A-Z][a-z]+ \d{1,2}, \d{4}) at (\d{1,2}:\d\d [AP]M) \(GMT\)$/);
    const at = m ? Date.parse(`${m[1]} ${m[2]} GMT`) : NaN, body = cleanBody(words);
    if (Number.isNaN(at) || !/[^\s-]/.test(body)) continue;
    // Several photos in one post share its time; keep the fullest text.
    if (body.length > (posts.get(at)?.body.length ?? 0)) posts.set(at, { url: NO_LINK + at, at, body });
  }
  return { posts: [...posts.values()].sort((a, b) => b.at - a.at), skipped: 0, partial: true };
}

// The smaller download turns emoji, dashes and accents into "?", so only plain letters and digits are compared.
const plain = (body: string) => body.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 80);
/** Whether a post read from a photo is the same as one with a link: same opening words, within two days. */
export function samePost(a: { body: string; at: number }, b: { body: string; at: number }) {
  return Math.abs(a.at - b.at) <= 2 * 86_400_000 && plain(a.body) !== "" && plain(a.body) === plain(b.body);
}

/** Times without a timezone are read as UTC. */
function parseDate(raw: string) {
  const m = raw.trim().match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d))?(?:\.\d+)?)?\s*(?:UTC|Z)?$/i);
  if (!m) return null;
  const [y, mo, d, h = 0, mi = 0, s = 0] = m.slice(1).map((n) => (n === undefined ? undefined : Number(n))) as number[];
  const t = Date.UTC(y, mo - 1, d, h, mi, s);
  return new Date(t).getUTCDate() === d && y >= 2003 && t <= Date.now() + 86_400_000 ? t : null;
}

function cleanUrl(raw: string) {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && /(^|\.)linkedin\.com$/.test(u.hostname) && u.href.length <= 500 ? u.href : null;
  } catch { return null; }
}

/** LinkedIn's export wraps line breaks inside a post in stray quote marks. */
const cleanBody = (raw: string) => raw.replace(/"\n"/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_BODY);

/** The first line, short enough for a list. */
export function titleOf(body: string) {
  const line = body.split("\n").find((l) => l.trim())?.trim() ?? "";
  if (!line) return "Repost, no text added";
  return line.length > 90 ? `${line.slice(0, 88).trimEnd()}…` : line;
}
