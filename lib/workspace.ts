import "server-only";
import type { AgentId, QueueItem, Source } from "./data";
import { linkedinEnv } from "./linkedin";
import { session } from "./supabase/server";

export type Workspace = { userId: string; email: string; queue: QueueItem[]; sources: Source[]; agents: Record<AgentId, boolean>; sheet: string | null; linkedin: LinkedIn };
/** `available`: the app's LinkedIn keys are in place. The token itself never leaves the server. */
export type LinkedIn = { available: boolean; account: { name: string; until: number } | null };

type Me = NonNullable<Awaited<ReturnType<typeof session>>>;

export async function loadQueue(me: Me): Promise<QueueItem[]> {
  const { data, error } = await me.db.from("queue_items").select("id, sheet_row, topic, body, expert, publish_at, status, sending_at, problem, file").order("publish_at", { nullsFirst: false }).limit(500);
  if (error) throw error;
  return data.map((q) => ({ id: q.id, row: q.sheet_row, topic: q.topic, body: q.body, expert: q.expert, at: q.publish_at ? Date.parse(q.publish_at) : null, status: q.status, sending: q.sending_at !== null, problem: q.problem, file: q.file }));
}

/** Everything the dashboard saves, for the signed-in person. Null when signed out. */
export async function loadWorkspace(): Promise<Workspace | null> {
  const me = await session();
  if (!me) return null;
  const [queue, sources, settings, linkedin] = await Promise.all([
    loadQueue(me).then((data) => ({ data, error: null }), (error: { code?: string; message: string }) => ({ data: null, error })),
    me.db.from("sources").select("id, host, enabled, last_checked_at").order("created_at").limit(200),
    me.db.from("settings").select("sheet_url, poster_on, timer_on, scout_on, matcher_on").maybeSingle(),
    me.db.from("linkedin_accounts").select("name, expires_at").maybeSingle(),
  ]);
  const error = queue.error ?? sources.error ?? settings.error ?? linkedin.error;
  if (error) { console.error("Loading the workspace failed:", error.code, error.message); throw new Error("Could not load the workspace"); }
  const s = settings.data;
  return {
    userId: me.userId, email: me.email, sheet: s?.sheet_url ?? null,
    linkedin: { available: !!linkedinEnv(), account: linkedin.data ? { name: linkedin.data.name, until: Date.parse(linkedin.data.expires_at) } : null },
    agents: { poster: s?.poster_on ?? false, timer: s?.timer_on ?? true, scout: s?.scout_on ?? true, matcher: s?.matcher_on ?? true },
    queue: queue.data!,
    sources: sources.data!.map((x) => ({ id: x.id, url: x.host, on: x.enabled, checked: x.last_checked_at ? new Date(x.last_checked_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "" })),
  };
}

export type MyPost = { id: string; url: string; body: string; at: number };

/** Every imported post, newest first. Null when not signed in. */
export async function loadPosts(): Promise<MyPost[] | null> {
  const me = await session();
  if (!me) return null;
  const all: MyPost[] = [];
  // Supabase returns at most 1000 rows per request.
  for (let from = 0; from < 10_000; from += 1000) {
    const { data, error } = await me.db.from("posts").select("id, url, body, posted_at").order("posted_at", { ascending: false }).order("id").range(from, from + 999);
    if (error) { console.error("Loading posts failed:", error.code, error.message); throw new Error("Could not load posts"); }
    all.push(...data.map((p) => ({ id: p.id, url: p.url, body: p.body, at: Date.parse(p.posted_at) })));
    if (data.length < 1000) break;
  }
  return all;
}
