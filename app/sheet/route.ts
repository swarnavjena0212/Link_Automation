import { z } from "zod";
import type { QueueItem } from "@/lib/data";
import { readRows, SheetError, sheetRef } from "@/lib/sheet";
import { fetchPhotos } from "@/lib/photos";
import { fetchSheet } from "@/lib/sheet-fetch";
import { session } from "@/lib/supabase/server";
import { loadQueue } from "@/lib/workspace";

export const maxDuration = 30;
export type SheetReply = { ok: true; url: string; added: number; changed: number; notes: string[]; queue: QueueItem[] } | { ok: false; why: string };

const input = z.strictObject({
  url: z.string().max(500).optional(), // only when choosing a sheet
  timeZone: z.string().max(64).refine((tz) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } }),
});
const fail = (why: string, status = 200) => Response.json({ ok: false, why } satisfies SheetReply, { status });

/**
 * Reads the owner's Google Sheet into their plan. A route rather than a Server Action,
 * because actions run one at a time and a slow sheet would hold up saving.
 */
export async function POST(request: Request) {
  // Server Actions check this by themselves, routes don't: only our own pages may ask.
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  let from: string | null = null;
  try { from = new URL(request.headers.get("origin") ?? "").host; } catch {}
  if (!host || from !== host) return fail("Not allowed.", 403);
  const me = await session();
  if (!me) return fail("You've been signed out. Refresh the page to sign in.", 401);
  const f = input.safeParse(await request.json().catch(() => null));
  if (!f.success) return fail("That didn't work. Refresh the page and try again.", 400);

  try {
    let link = f.data.url;
    if (link === undefined) {
      const { data, error } = await me.db.from("settings").select("sheet_url").maybeSingle();
      if (error) throw error;
      link = data?.sheet_url ?? "";
    }
    const ref = sheetRef(link!);
    if (!ref) return fail("Paste the full link to a Google Sheet, copied from your browser's address bar.");
    const { rows, notes } = readRows(await fetchSheet(ref), f.data.timeZone);
    // Say now if photos can't be opened, not when the post is due.
    const soon = rows.filter((r) => r.file && !r.past).sort((a, b) => (a.at ?? "9").localeCompare(b.at ?? "9")).slice(0, 5);
    notes.push(...(await Promise.all(soon.map((r) => fetchPhotos(r.file, { peek: true }).then(() => "", (e: Error) => `Row ${r.row}: ${e.message}`)))).filter(Boolean));
    if (f.data.url !== undefined) {
      const { error } = await me.db.from("settings").upsert({ user_id: me.userId, sheet_url: ref.url });
      if (error) throw error;
    }
    const { data, error } = await me.db.rpc("sync_sheet", { sheet_id: `${ref.id}#${ref.gid ?? ""}`, items: rows });
    if (error) throw error;
    const { added, changed, past } = data[0] as { added: number; changed: number; past: number };
    if (past) notes.unshift(past === 1 ? "1 post wasn't added, because its date has passed." : `${past} posts weren't added, because their dates have passed.`);
    return Response.json({ ok: true, url: ref.url, added, changed, notes, queue: await loadQueue(me) } satisfies SheetReply);
  } catch (e) {
    if (e instanceof SheetError) return fail(e.message);
    const { code, message } = e as { code?: string; message?: string };
    console.error("Reading the sheet failed:", code, message);
    return fail("Your plan couldn't be updated. Try again in a minute.", 500);
  }
}
