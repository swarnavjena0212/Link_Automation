// Checks that Supabase is connected and private. Run it with `npm run check`. Never prints your keys.
const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = process.env;
let bad = 0;
const say = (ok, good, fix) => { if (!ok) bad++; console.log(ok ? `OK    ${good}` : `FIX   ${fix}`); return ok; };
const get = (path) => fetch(new URL(path, url), { headers: { apikey: key }, signal: AbortSignal.timeout(10_000) });

if (say(url && key, "Both values are set", "Fill in SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in .env.local")
  && say(!key.startsWith("sb_secret_"), "The key is not the secret one", "That is the secret key. Use the publishable one")) {
  try {
    const auth = await get("/auth/v1/settings");
    if (say(auth.ok, "Supabase answers", "Supabase refused the connection. Check the URL and key")) {
      const s = await auth.json();
      console.log(s.disable_signup ? "OK    Nobody new can create an account" : "NOTE  Anyone who can open the login page can create an account. They never see your posts");
      for (const table of ["queue_items", "sources", "settings", "posts", "linkedin_accounts", "sheet_rows"]) {
        const r = await get(`/rest/v1/${table}?select=*&limit=1`);
        const code = (await r.json().catch(() => ({})))?.code;
        // 42501 is Postgres saying "permission denied", which is what a signed-out visitor should get.
        say(code === "42501", `${table} exists and is private`, r.ok ? `${table} can be read without signing in. Stop and tell Claude` : `${table} is missing. Run the SQL files from supabase/migrations`);
      }
    }
  } catch { say(false, "", "Couldn't reach Supabase. Check the URL and your internet connection"); }
}
console.log(bad ? `\n${bad} thing${bad > 1 ? "s" : ""} to fix.` : "\nAll set.");
process.exitCode = bad ? 1 : 0;
