"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { consentUrl, linkedinEnv, postUrl, publish } from "@/lib/linkedin";
import { open } from "@/lib/seal";
import { cookieOptions } from "@/lib/supabase/config";
import { session } from "@/lib/supabase/server";

/** Where to send the browser to approve the connection, or null if it can't start. */
export async function startConnect(): Promise<string | null> {
  const env = linkedinEnv(), me = await session();
  if (!env || !me) return null;
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set("linkedin-state", `${me.userId}.${state}`, { ...cookieOptions, path: "/linkedin", maxAge: 600 });
  return consentUrl(env, state);
}
export async function disconnect(): Promise<{ ok: boolean }> {
  const me = await session();
  if (!me) return { ok: false };
  const { error } = await me.db.from("linkedin_accounts").delete().eq("user_id", me.userId);
  if (!error) revalidatePath("/", "layout");
  return { ok: !error };
}

export type PostResult = { state: "posted"; url: string | null } | { state: "check" } | { state: "failed"; why: string };

/** Publishes one approved post, publicly. `seen` and `file` are the text and photos the person confirmed. */
export async function postNow(itemId: string, seen: string, file: string): Promise<PostResult> {
  const f = z.object({ id: z.uuid(), seen: z.string().min(1).max(3000), file: z.string().max(100) }).safeParse({ id: itemId, seen, file });
  const env = linkedinEnv(), me = await session();
  if (!f.success || !env || !me) return { state: "failed", why: "That didn't work. Refresh the page and try again." };
  const { data: account } = await me.db.from("linkedin_accounts").select("person_id, token_sealed, expires_at").maybeSingle();
  const token = account && Date.parse(account.expires_at) > Date.now() ? open(account.token_sealed, env.secret, me.userId) : null;
  if (!account || !token) return { state: "failed", why: "Your LinkedIn connection has ended. Open You, at the top right, to connect again." };

  // Only one request can win this, so two clicks or two tabs never publish twice.
  const { data: won, error } = await me.db.from("queue_items").update({ sending_at: new Date().toISOString() })
    .eq("id", f.data.id).eq("status", "ready").is("sending_at", null).select("topic, body, file");
  if (error || won?.length !== 1) return { state: "failed", why: "This post isn't ready, or it's already being sent. Refresh to see where it is." };
  const release = () => me.db.from("queue_items").update({ sending_at: null }).eq("id", f.data.id);
  if (won[0].body !== f.data.seen || won[0].file !== f.data.file) { await release(); return { state: "failed", why: "The post changed since you opened it. Refresh, read it again, then post." }; }

  const sent = await publish(token, account.person_id, won[0]);
  if (sent.state === "unknown") return { state: "check" };
  if (sent.state === "file") { await release(); return { state: "failed", why: `${sent.why} Nothing was published.` }; }
  if (sent.state === "refused") {
    await release();
    return { state: "failed", why: sent.status === 401 ? "Your LinkedIn connection has ended. Open You, at the top right, to connect again." : sent.status === 429 ? "LinkedIn's daily limit is reached. Try again tomorrow." : "LinkedIn didn't accept this post. Nothing was published." };
  }
  // It is public now. A problem below must never look like a failed post.
  const url = postUrl(sent.urn);
  if (url) {
    const saved = await me.db.from("posts").upsert({ user_id: me.userId, url, body: won[0].body, posted_at: new Date().toISOString() }, { onConflict: "user_id,url" });
    if (saved.error) console.error("Saving a published post failed:", saved.error.code);
  }
  const gone = await me.db.from("queue_items").delete().eq("id", f.data.id);
  if (gone.error) console.error("Clearing a published post failed:", gone.error.code);
  return { state: "posted", url };
}

/** After an unclear send, the person looks at LinkedIn and tells us it isn't there. */
export async function sendAgain(itemId: string): Promise<{ ok: boolean }> {
  const id = z.uuid().safeParse(itemId), me = await session();
  if (!id.success || !me) return { ok: false };
  // A send can take 15 seconds, so a claim younger than a minute may still be in progress.
  await me.db.from("queue_items").update({ sending_at: null }).eq("id", id.data).lt("sending_at", new Date(Date.now() - 60_000).toISOString());
  const { data, error } = await me.db.from("queue_items").select("sending_at").eq("id", id.data).maybeSingle();
  return { ok: !error && data?.sending_at === null };
}
