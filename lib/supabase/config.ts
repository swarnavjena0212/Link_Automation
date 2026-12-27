/**
 * Supabase connection. Read on the server only: the browser never talks to Supabase.
 * With neither value set, the dashboard runs on sample data.
 */
export function supabaseEnv() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url && !key) return null;
  if (!url || !key) throw new Error("Set both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY, or neither.");
  if (key.startsWith("sb_secret_")) throw new Error("SUPABASE_PUBLISHABLE_KEY holds a secret key. Use the publishable one: a secret key skips the privacy rules.");
  return { url, key };
}
/** Hidden from page scripts, and only sent over HTTPS once deployed. */
export const cookieOptions = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" } as const;

/** Marks a browser that has already made an account or signed in. Holds no personal data. */
export const RETURNING = "sundial-returning";

/** Follows Supabase's "Allow new users to sign up" switch, so that one switch controls the page too. */
export async function signupsOpen() {
  const env = supabaseEnv();
  if (!env) return false;
  try {
    const r = await fetch(new URL("/auth/v1/settings", env.url), { headers: { apikey: env.key }, cache: "no-store", signal: AbortSignal.timeout(4000) });
    return r.ok && (await r.json()).disable_signup === false;
  } catch { return false; }
}
