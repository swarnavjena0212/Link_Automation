import { createClient } from "@supabase/supabase-js";
import { linkedinEnv, postUrl, publish } from "@/lib/linkedin";
import { open } from "@/lib/seal";
import { supabaseEnv } from "@/lib/supabase/config";

export const maxDuration = 60;
type Due = { id: string; user_id: string; topic: string; body: string; file: string; person_id: string; token_sealed: string };

/** Called by the clock in the database (supabase/schedule.sql). The database checks the secret itself. */
export async function POST(request: Request) {
  const secret = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!secret) return new Response(null, { status: 401 });
  const env = linkedinEnv(), base = supabaseEnv();
  if (!env || !base) return new Response(null, { status: 503 });
  const db = createClient(base.url, base.key, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data, error } = await db.rpc("scheduler_claim", { secret });
  if (error) {
    if (error.code === "42501") return new Response(null, { status: 401 });
    console.error("Claiming due posts failed:", error.code);
    return new Response(null, { status: 500 });
  }
  const results = await Promise.all((data as Due[]).map(async (p) => {
    const finish = async (outcome: string, post_url: string | null = null) => {
      for (let i = 0; i < 2; i++) {
        const { error } = await db.rpc("scheduler_finish", { secret, item: p.id, outcome, post_url });
        if (!error) return outcome;
        console.error("Recording a scheduled post failed:", outcome, error.code);
      }
      return "unrecorded"; // stays marked as sending, so the owner is asked to check LinkedIn
    };
    const token = open(p.token_sealed, env.secret, p.user_id);
    if (!token) return finish("login");
    const sent = await publish(token, p.person_id, p);
    if (sent.state === "unknown") return "unknown";
    if (sent.state === "file") return finish("file");
    if (sent.state === "refused") return finish(sent.status === 401 ? "login" : sent.status === 429 ? "limit" : "refused");
    return finish("posted", postUrl(sent.urn));
  }));
  return Response.json({ results });
}
