import { SheetError } from "./sheet.ts";

const MAX_BYTES = 2 * 1024 * 1024;
const PRIVATE = "Google says this sheet is private. In the sheet, press Share, then set General access to Anyone with the link.";
const DOWN = "Google didn't answer. Try again in a minute.";
const allowed = (u: URL) => u.protocol === "https:" && !u.port && !u.username && (u.hostname === "docs.google.com" || u.hostname.endsWith(".googleusercontent.com"));

/** Downloads one tab as CSV. Follows Google's own redirects and nothing else, so a link can't point the server elsewhere. */
export async function fetchSheet({ id, gid }: { id: string; gid: string | null }, get: typeof fetch = fetch): Promise<string> {
  let url = new URL(`https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ""}`);
  const signal = AbortSignal.timeout(10_000);
  try {
    for (let hop = 0; hop < 4; hop++) {
      const r = await get(url, { redirect: "manual", cache: "no-store", signal });
      const to = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && to) {
        url = new URL(to, url);
        if (url.hostname === "accounts.google.com") throw new SheetError(PRIVATE);
        if (!allowed(url)) throw new SheetError(DOWN);
        continue;
      }
      if (r.status === 401 || r.status === 403) throw new SheetError(PRIVATE);
      if (r.status === 404 || r.status === 410) throw new SheetError("Google can't find that sheet. Check the link, and that the sheet wasn't deleted.");
      if (r.status === 400) throw new SheetError("Google can't find that tab. Open the tab with your posts and copy the link again.");
      if (!r.ok || !r.body) throw new SheetError(DOWN);
      if (!r.headers.get("content-type")?.startsWith("text/csv")) throw new SheetError(PRIVATE);
      return await readText(r.body);
    }
  } catch (e) {
    if (e instanceof SheetError) throw e;
  }
  throw new SheetError(DOWN);
}

async function readText(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader(), decoder = new TextDecoder();
  let text = "", bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > MAX_BYTES) { await reader.cancel(); throw new SheetError("That sheet is too big to read. Keep your posts in a sheet of their own."); }
    text += decoder.decode(value, { stream: true });
  }
}
