"use server";
// Every function here can be called by anyone who finds it, so each one checks who is
// asking and what they sent. Row Level Security then limits it to their own rows.
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { hasLink, samePost } from "@/lib/linkedin-import";
import { PHOTOS_ID } from "@/lib/photos";
import { cookieOptions, RETURNING } from "@/lib/supabase/config";
import { serverClient, session } from "@/lib/supabase/server";
import { loadPosts } from "@/lib/workspace";

type Result = { ok: boolean };
const id = z.uuid();
const fields = z.strictObject({
  topic: z.string().trim().min(1).max(300),
  body: z.string().max(3000),
  expert: z.string().trim().max(100),
  at: z.number().int().min(0).max(8.64e15).nullable(),
  status: z.enum(["draft", "review", "ready"]),
  file: z.union([z.literal(""), z.string().regex(PHOTOS_ID)]).optional(),
});
type Fields = z.infer<typeof fields>;
const row = ({ at, ...rest }: Partial<Fields>) => ({ ...rest, ...(at === undefined ? {} : { publish_at: at === null ? null : new Date(at).toISOString() }) });

type Me = NonNullable<Awaited<ReturnType<typeof session>>>;
async function write(what: string, run: (me: Me) => PromiseLike<{ error: { code?: string; message: string } | null; data?: unknown }>, expectRow = false): Promise<Result> {
  const me = await session();
  if (!me) return { ok: false };
  const { error, data } = await run(me);
  if (error) console.error(`${what} failed:`, error.code, error.message);
  return { ok: !error && (!expectRow || (Array.isArray(data) && data.length === 1)) };
}

export async function createItem(itemId: string, input: Fields): Promise<Result> {
  const a = id.safeParse(itemId), b = fields.safeParse(input);
  if (!a.success || !b.success) return { ok: false };
  return write("createItem", ({ db }) => db.from("queue_items").insert({ id: a.data, ...row(b.data) }));
}
export async function updateItem(itemId: string, input: Partial<Fields>): Promise<Result> {
  const a = id.safeParse(itemId), b = fields.partial().safeParse(input);
  if (!a.success || !b.success || !Object.keys(b.data).length) return { ok: false };
  return write("updateItem", ({ db }) => db.from("queue_items").update({ ...row(b.data), problem: null }).eq("id", a.data).is("sending_at", null).select("id"), true);
}
export async function deleteItem(itemId: string): Promise<Result> {
  const a = id.safeParse(itemId);
  if (!a.success) return { ok: false };
  return write("deleteItem", ({ db }) => db.from("queue_items").delete().eq("id", a.data).select("id"), true);
}
export async function createSource(sourceId: string, host: string): Promise<Result> {
  const a = id.safeParse(sourceId), b = z.string().max(253).regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/).safeParse(host);
  if (!a.success || !b.success) return { ok: false };
  return write("createSource", ({ db }) => db.from("sources").insert({ id: a.data, host: b.data }));
}
export async function switchSource(sourceId: string, on: boolean): Promise<Result> {
  const a = id.safeParse(sourceId), b = z.boolean().safeParse(on);
  if (!a.success || !b.success) return { ok: false };
  return write("switchSource", ({ db }) => db.from("sources").update({ enabled: b.data }).eq("id", a.data).select("id"), true);
}
const imported = z.array(z.strictObject({
  url: z.url({ protocol: /^https$/, hostname: /^([a-z0-9-]+\.)*linkedin\.com$/ }).max(500),
  body: z.string().max(4000),
  at: z.number().int().min(0).max(8.64e15),
})).min(1).max(200);
/**
 * Adds posts from a LinkedIn download. One that is already here is refreshed, not doubled.
 * Posts from the smaller download have no link, so they are matched by words and date: they
 * never sit beside the full version, and give way to it when it arrives.
 */
export async function importPosts(input: z.infer<typeof imported>): Promise<Result> {
  const a = imported.safeParse(input);
  if (!a.success) return { ok: false };
  const here = await loadPosts();
  if (!here) return { ok: false };
  const full = [...here, ...a.data].filter(hasLink);
  const add = a.data.filter((p) => hasLink(p) || !full.some((f) => samePost(p, f)));
  const stale = here.filter((p) => !hasLink(p) && full.some((f) => samePost(p, f))).map((p) => p.id);
  const saved = !add.length ? { ok: true } : await write("importPosts", ({ db, userId }) => db.from("posts").upsert(
    add.map((p) => ({ user_id: userId, url: p.url, body: p.body.replaceAll("\0", ""), posted_at: new Date(p.at).toISOString() })), { onConflict: "user_id,url" }));
  if (!saved.ok || !stale.length) return saved;
  return write("importPosts (replace)", ({ db, userId }) => db.from("posts").delete().eq("user_id", userId).in("id", stale));
}
export async function removePosts(): Promise<Result> {
  return write("removePosts", ({ db, userId }) => db.from("posts").delete().eq("user_id", userId));
}
const setting = z.union([
  z.strictObject({ poster_on: z.boolean() }), z.strictObject({ timer_on: z.boolean() }),
  z.strictObject({ scout_on: z.boolean() }), z.strictObject({ matcher_on: z.boolean() }),
  z.strictObject({ sheet_url: z.null() }), // choosing a sheet goes through app/sheet/route.ts
]);
export async function saveSetting(input: z.infer<typeof setting>): Promise<Result> {
  const a = setting.safeParse(input);
  if (!a.success) return { ok: false };
  return write("saveSetting", ({ db, userId }) => db.from("settings").upsert({ user_id: userId, ...a.data }));
}

export type LoginState = { email?: string; error?: string; notice?: string };
const BUSY = "Too many tries. Wait a few minutes, then try again.";
const DOWN = "Couldn't reach the login service. Try again in a moment.";
const remember = async () => (await cookies()).set(RETURNING, "1", { ...cookieOptions, maxAge: 60 * 60 * 24 * 365 });

export async function createAccount(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().slice(0, 254);
  const password = String(form.get("password") ?? "");
  const db = await serverClient();
  if (!db) return { email, error: "Login isn't set up yet." };
  if (!z.email().safeParse(email).success) return { email, error: "Enter a valid email address." };
  if (password.length < 8) return { email, error: "Use at least 8 characters for your password." };
  // Supabase stores passwords with bcrypt, which reads 72 bytes at most.
  if (new TextEncoder().encode(password).length > 72) return { email, error: "That password is too long. Use a shorter one." };
  if (password !== form.get("confirm")) return { email, error: "The passwords don't match. Type them again." };

  const { data, error } = await db.auth.signUp({ email, password });
  if (error) {
    if (error.status === 429) return { email, error: BUSY };
    if (error.code === "weak_password") return { email, error: "That password is too easy to guess. Try a longer one." };
    if (error.code === "signup_disabled") return { email, error: "New accounts are switched off." };
    if (!error.status || error.status >= 500) return { email, error: DOWN };
    return { email, error: "Couldn't create that account. If you already have one, sign in." };
  }
  await remember();
  // Supabase may sign new people in straight away. Signing in is its own step here.
  if (data.session) {
    await db.auth.signOut({ scope: "local" });
    return { email, notice: "Account created. Now sign in." };
  }
  return { email, notice: "Check your email and open the link we sent, then sign in. No email? You may already have an account." };
}
export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().slice(0, 254);
  const db = await serverClient();
  const f = z.object({ email: z.email(), password: z.string().min(1).max(200) }).safeParse({ email, password: form.get("password") });
  if (!db) return { email, error: "Login isn't set up yet." };
  if (!f.success) return { email, error: "Enter your email and password." };
  const { error } = await db.auth.signInWithPassword(f.data);
  if (error) {
    if (error.status === 429) return { email, error: BUSY };
    if (error.code === "email_not_confirmed") return { email, error: "Open the link in the email we sent you, then sign in." };
    if (!error.status || error.status >= 500) return { email, error: DOWN };
    // Never reveal whether the email exists.
    return { email, error: "That email and password don't match." };
  }
  await remember();
  revalidatePath("/", "layout");
  redirect("/");
}
export async function signOut() {
  const db = await serverClient();
  await db?.auth.signOut({ scope: "local" });
  revalidatePath("/", "layout");
  redirect("/login");
}
