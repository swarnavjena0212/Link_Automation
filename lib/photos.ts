/**
 * The photos of a post: a PDF in the owner's Google Drive, which LinkedIn shows as pages to swipe.
 * Everything here happens before a post is published, so any failure means nothing went out.
 */
export class PhotosError extends Error {
  /** `status`: LinkedIn's answer, when it was LinkedIn that said no. */
  readonly status?: number;
  constructor(message: string, status?: number) { super(message); this.status = status; }
}
type Get = typeof fetch;

const MAX_BYTES = 20 * 1024 * 1024;
const PRIVATE = "Google says the photos file is private. In Drive, press Share, then set General access to Anyone with the link.";
const DOWN = "Google Drive didn't answer.";
export const PHOTOS_ID = /^[\w-]{20,100}$/;

/** The file's id from a Google Drive link, or null. */
export function photosId(link: string) {
  let u: URL;
  try { u = new URL(link.trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.hostname !== "drive.google.com") return null;
  const id = u.pathname.match(/^\/file\/(?:u\/\d+\/)?d\/([^/]+)/)?.[1] ?? (/^\/(open|uc)$/.test(u.pathname) ? u.searchParams.get("id") : null);
  return id && PHOTOS_ID.test(id) ? id : null;
}
export const photosUrl = (id: string) => `https://drive.google.com/file/d/${id}/view`;

const allowed = (u: URL) => u.protocol === "https:" && !u.port && !u.username && (u.hostname === "drive.google.com" || u.hostname.endsWith(".googleusercontent.com") || u.hostname === "drive.usercontent.google.com");

/** Downloads the PDF, following Google's own redirects and nothing else. `peek` only checks that it can be read. */
export async function fetchPhotos(id: string, { peek = false, get = fetch as Get } = {}): Promise<Uint8Array<ArrayBuffer>> {
  if (!PHOTOS_ID.test(id)) throw new PhotosError(DOWN);
  let url = new URL(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`);
  const signal = AbortSignal.timeout(peek ? 6_000 : 12_000);
  try {
    for (let hop = 0; hop < 4; hop++) {
      const r = await get(url, { redirect: "manual", cache: "no-store", signal });
      const to = r.headers.get("location");
      if (r.status >= 300 && r.status < 400 && to) {
        url = new URL(to, url);
        if (url.hostname === "accounts.google.com") throw new PhotosError(PRIVATE);
        if (!allowed(url)) throw new PhotosError(DOWN);
        continue;
      }
      if (r.status === 401 || r.status === 403) throw new PhotosError(PRIVATE);
      if (r.status === 404) throw new PhotosError("Google can't find the photos file. Check its link, and that it's shared with Anyone with the link.");
      if (!r.ok || !r.body) throw new PhotosError(DOWN);
      if (r.headers.get("content-type")?.startsWith("text/html")) throw new PhotosError(PRIVATE);
      return await readPdf(r.body, peek);
    }
  } catch (e) {
    if (e instanceof PhotosError) throw e;
  }
  throw new PhotosError(DOWN);
}

async function readPdf(stream: ReadableStream<Uint8Array>, peek: boolean) {
  const reader = stream.getReader(), parts: Uint8Array[] = [];
  let size = 0, known = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (value) { parts.push(value); size += value.byteLength; }
    if (!known && (size >= 5 || done)) {
      known = Buffer.concat(parts).subarray(0, 5).toString("latin1") === "%PDF-";
      if (!known) { await reader.cancel(); throw new PhotosError("The photos file isn't a PDF."); }
    }
    if (size > MAX_BYTES) { await reader.cancel(); throw new PhotosError("The photos file is over 20 MB."); }
    if (done) break;
    if (peek && known) { await reader.cancel(); break; }
  }
  return new Uint8Array(Buffer.concat(parts));
}

/** Hands the PDF to LinkedIn and returns its id there. Uploading publishes nothing. */
export async function uploadPhotos(pdf: Uint8Array<ArrayBuffer>, owner: string, token: string, version: string, { get = fetch as Get, pause = 2_000 } = {}): Promise<string> {
  const headers = { Authorization: `Bearer ${token}`, "X-Restli-Protocol-Version": "2.0.0", "Linkedin-Version": version };
  const ask = async (url: string, init: RequestInit) => {
    const r = await get(url, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12_000) }).catch(() => null);
    if (!r?.ok) throw new PhotosError(`LinkedIn didn't take the photos (${r?.status ?? "no answer"}).`, r?.status);
    return r;
  };
  const start = await ask("https://api.linkedin.com/rest/documents?action=initializeUpload", {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ initializeUploadRequest: { owner } }),
  });
  const { uploadUrl, document } = ((await start.json().catch(() => null)) as { value?: { uploadUrl?: string; document?: string } } | null)?.value ?? {};
  let to: URL | null = null;
  try { to = new URL(uploadUrl ?? ""); } catch {}
  // The token goes with the file, so it may only go to LinkedIn.
  if (!to || to.protocol !== "https:" || !/(^|\.)linkedin\.com$/.test(to.hostname) || !document || !/^urn:li:document:[\w-]+$/.test(document)) throw new PhotosError("LinkedIn's answer about the photos wasn't clear.");
  await ask(to.href, { method: "PUT", headers: { Authorization: headers.Authorization, "Content-Type": "application/pdf" }, body: pdf });

  // LinkedIn prepares the pages in the background. Not being told how it's going is fine, a failure isn't.
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, pause));
    const r = await get(`https://api.linkedin.com/rest/documents/${encodeURIComponent(document)}`, { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4_000) }).catch(() => null);
    const status = r?.ok ? ((await r.json().catch(() => null)) as { status?: string } | null)?.status : null;
    if (status === "AVAILABLE") break;
    if (status === "PROCESSING_FAILED") throw new PhotosError("LinkedIn couldn't read the photos file.");
    if (r && !r.ok && i >= 1) break;
  }
  return document;
}
