import "server-only";
import { z } from "zod";
import { toLinkedInText } from "./linkedin-text";
import { fetchPhotos, PhotosError, uploadPhotos } from "./photos";

// LinkedIn supports each version for at least a year. Raise this before November 2027.
const VERSION = "202611";
const SCOPE = "openid profile w_member_social";

export function linkedinEnv() {
  const id = process.env.LINKEDIN_CLIENT_ID, secret = process.env.LINKEDIN_CLIENT_SECRET, site = process.env.SITE_URL;
  return id && secret && site ? { id, secret, redirect: new URL("/linkedin/callback", site).href } : null;
}
type Env = NonNullable<ReturnType<typeof linkedinEnv>>;

export function consentUrl(env: Env, state: string) {
  const u = new URL("https://www.linkedin.com/oauth/v2/authorization");
  u.search = new URLSearchParams({ response_type: "code", client_id: env.id, redirect_uri: env.redirect, state, scope: SCOPE }).toString();
  return u.href;
}

const call = (url: string, init: RequestInit) => fetch(url, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000) });

/** Swaps the one-time code for a token and finds out whose it is. Throws if anything is off. */
export async function finishConnect(env: Env, code: string) {
  const t = await call("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: env.id, client_secret: env.secret, redirect_uri: env.redirect }),
  });
  if (!t.ok) throw new Error(`token exchange returned ${t.status}`);
  const token = z.object({ access_token: z.string().min(1).max(4000), expires_in: z.number().positive() }).parse(await t.json());
  const w = await call("https://api.linkedin.com/v2/userinfo", { headers: { Authorization: `Bearer ${token.access_token}` } });
  if (!w.ok) throw new Error(`userinfo returned ${w.status}`);
  const who = z.object({ sub: z.string().regex(/^[\w-]{1,64}$/), name: z.string().default("your account") }).parse(await w.json());
  return { token: token.access_token, expiresAt: new Date(Date.now() + token.expires_in * 1000), personId: who.sub, name: who.name.slice(0, 200) };
}

export const postUrl = (urn: string) => (urn ? `https://www.linkedin.com/feed/update/${encodeURIComponent(urn)}` : null);

/** "unknown" means LinkedIn may or may not have published it, so it must not be retried blindly. */
export type Sent = { state: "posted"; urn: string } | { state: "refused"; status: number } | { state: "file"; why: string } | { state: "unknown" };

/** `file`: photos to show under the text. If they can't be sent, nothing is published. */
export async function publish(token: string, personId: string, { body, topic, file }: { body: string; topic: string; file: string }): Promise<Sent> {
  let photos: string | null = null;
  if (file) {
    try { photos = await uploadPhotos(await fetchPhotos(file), `urn:li:person:${personId}`, token, VERSION); }
    catch (e) {
      console.error("The photos couldn't be sent:", e instanceof Error ? e.message : e);
      const status = e instanceof PhotosError ? e.status : undefined;
      if (status === 401 || status === 429) return { state: "refused", status };
      return { state: "file", why: e instanceof PhotosError ? e.message : "The photos couldn't be sent." };
    }
  }
  try {
    const r = await call("https://api.linkedin.com/rest/posts", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "X-Restli-Protocol-Version": "2.0.0", "Linkedin-Version": VERSION },
      body: JSON.stringify({
        author: `urn:li:person:${personId}`, commentary: toLinkedInText(body), visibility: "PUBLIC",
        distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
        lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false,
        ...(photos ? { content: { media: { id: photos, title: topic.slice(0, 200) } } } : {}),
      }),
    });
    const urn = r.headers.get("x-restli-id") ?? "";
    if (r.status === 201) return { state: "posted", urn: /^urn:li:(share|ugcPost):\d+$/.test(urn) ? urn : "" };
    console.error("LinkedIn did not accept the post:", r.status, (await r.text().catch(() => "")).slice(0, 300));
    return r.status >= 400 && r.status < 500 ? { state: "refused", status: r.status } : { state: "unknown" };
  } catch (e) {
    console.error("No answer from LinkedIn:", e instanceof Error ? e.name : e);
    return { state: "unknown" };
  }
}
