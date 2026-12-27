import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { cookieOptions, supabaseEnv } from "./config";

export async function serverClient() {
  const env = supabaseEnv();
  if (!env) return null;
  const jar = await cookies();
  return createServerClient(env.url, env.key, {
    cookieOptions,
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        // Pages can't set cookies; proxy.ts has already refreshed the session for them.
        try { for (const { name, value, options } of list) jar.set(name, value, options); } catch {}
      },
    },
  });
}

/** The signed-in person and a database client acting as them, or null. Every read and write starts here. */
export async function session() {
  const db = await serverClient();
  if (!db) return null;
  const { data } = await db.auth.getClaims();
  if (!data?.claims?.sub) return null;
  return { db, userId: data.claims.sub, email: String(data.claims.email ?? "") };
}
