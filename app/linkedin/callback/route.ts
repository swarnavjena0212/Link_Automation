import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { finishConnect, linkedinEnv } from "@/lib/linkedin";
import { seal } from "@/lib/seal";
import { session } from "@/lib/supabase/server";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** LinkedIn sends people back here after they press Allow or Cancel. */
export async function GET(request: NextRequest) {
  const back = (result: "connected" | "cancelled" | "failed") => NextResponse.redirect(new URL(`/?linkedin=${result}`, process.env.SITE_URL ?? request.url));
  const env = linkedinEnv(), me = await session(), jar = await cookies();
  const expected = jar.get("linkedin-state")?.value ?? "";
  jar.delete({ name: "linkedin-state", path: "/linkedin" });
  if (!env || !me) return back("failed");

  const q = request.nextUrl.searchParams;
  // Proves this person started the connection from this browser, so nobody can slip in their own account.
  if (!expected || !same(expected, `${me.userId}.${q.get("state") ?? ""}`)) return back("failed");
  if (q.get("error")) return back(q.get("error")!.startsWith("user_cancelled") ? "cancelled" : "failed");
  try {
    const a = await finishConnect(env, q.get("code") ?? "");
    const { error } = await me.db.from("linkedin_accounts").upsert({
      user_id: me.userId, person_id: a.personId, name: a.name, token_sealed: seal(a.token, env.secret, me.userId),
      expires_at: a.expiresAt.toISOString(), connected_at: new Date().toISOString(),
    });
    if (error) throw new Error(`saving failed: ${error.code}`);
    return back("connected");
  } catch (e) {
    console.error("Connecting LinkedIn failed:", e instanceof Error ? e.message : "unknown");
    return back("failed");
  }
}
