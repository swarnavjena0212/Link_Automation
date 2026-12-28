// Runs the real migration in an in-memory Postgres and tries to break its rules. `npm test`
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const ANA = "00000000-0000-4000-8000-00000000000a", BEN = "00000000-0000-4000-8000-00000000000b";
const db = new PGlite();
const as = (role, user, sql, args = []) => db.transaction(async (t) => {
  await t.query("select set_config('test.uid', $1, true)", [user ?? ""]);
  await t.exec(`set local role ${role}`);
  return (await t.query(sql, args)).rows;
});
const ana = (sql, args) => as("authenticated", ANA, sql, args);
const ben = (sql, args) => as("authenticated", BEN, sql, args);

before(async () => {
  // The small part of Supabase that the migration relies on.
  await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key); insert into auth.users values ('${ANA}'), ('${BEN}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;`);
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), "utf8"));
  await ana("insert into queue_items (topic) values ('Ana''s post')");
  await ana("insert into sources (host) values ('example.com')");
  await ana("insert into settings (sheet_url) values (null)");
  await ana("insert into posts (url, posted_at) values ('https://www.linkedin.com/feed/update/1', now())");
  await ana("insert into linkedin_accounts (person_id, name, token_sealed, expires_at) values ('abc', 'Ana', 'v1.x', now())");
  await ana("insert into sheet_rows (key, sheet, row_number, item_id, topic, expert, body) values ('t|', 's#', 2, gen_random_uuid(), 't', '', '')");
});

test("the owner sees their rows, nobody else does", async () => {
  for (const t of ["queue_items", "sources", "settings", "posts", "linkedin_accounts", "sheet_rows"]) {
    assert.equal((await ana(`select * from ${t}`)).length, 1, t);
    assert.equal((await ben(`select * from ${t}`)).length, 0, t);
    await assert.rejects(as("anon", null, `select * from ${t}`), /permission denied/, t);
  }
});
test("another person cannot change or delete them", async () => {
  assert.equal((await ben("update queue_items set topic = 'hacked' returning id")).length, 0);
  assert.equal((await ben("delete from queue_items returning id")).length, 0);
  assert.equal((await ana("select topic from queue_items"))[0].topic, "Ana's post");
});
test("rows cannot be planted in, or given to, someone else's account", async () => {
  await assert.rejects(ben("insert into queue_items (user_id, topic) values ($1, 'x')", [ANA]), /row-level security/);
  await assert.rejects(ben("insert into posts (user_id, url, posted_at) values ($1, 'https://www.linkedin.com/x', now())", [ANA]), /row-level security/);
  await assert.rejects(ana("update queue_items set user_id = $1", [BEN]), /row-level security/);
});
test("a post is only ready when it has text and a time", async () => {
  await assert.rejects(ana("insert into queue_items (topic, status) values ('x', 'ready')"), /ready_is_complete/);
  await assert.rejects(ana("insert into queue_items (topic, status, publish_at) values ('x', 'ready', now())"), /ready_is_complete/);
  await ana("insert into queue_items (topic, status, publish_at, body) values ('x', 'ready', now(), 'text')");
});
test("a post can be claimed for sending once, and only when ready", async () => {
  const claim = () => ana("update queue_items set sending_at = now() where status = 'ready' and sending_at is null returning id");
  assert.equal((await claim()).length, 1);
  assert.equal((await claim()).length, 0);
  await assert.rejects(ana("update queue_items set sending_at = now() where status = 'draft'"), /only_ready_is_sent/);
  await assert.rejects(ana("update linkedin_accounts set token_sealed = 'raw-token'"), /check constraint/);
});
const secret = async () => (await db.query("select secret from private.scheduler")).rows[0].secret;
const clock = (sql, args) => as("anon", null, sql, args);
const claim = async () => clock("select * from scheduler_claim($1)", [await secret()]);
const stage = async (at, on = true) => {
  await db.exec("delete from queue_items; delete from settings");
  await db.query("insert into settings (user_id, poster_on) values ($1, $2)", [ANA, on]);
  await db.query("update linkedin_accounts set expires_at = now() + interval '30 days'");
  return (await db.query(`insert into queue_items (user_id, topic, body, publish_at, status) values ($1, 't', 'hello', now() + $2::interval, 'ready') returning id`, [ANA, at])).rows[0].id;
};
test("only the clock can claim posts", async () => {
  await stage("-1 minute");
  await assert.rejects(clock("select * from scheduler_claim('wrong')"), /not allowed/);
  await assert.rejects(clock("select * from scheduler_claim(null)"), /not allowed/);
  await assert.rejects(ana("select * from scheduler_claim('wrong')"), /permission denied/);
  await assert.rejects(ana("select * from private.scheduler"), /permission denied/);
  await assert.rejects(clock("select * from private.due_posts"), /permission denied/);
});
test("only approved, due, switched-on posts go out, and only once", async () => {
  await stage("-1 minute");
  assert.equal((await claim()).length, 1);
  assert.equal((await claim()).length, 0);
  for (const at of ["5 minutes", "-20 minutes"]) { await stage(at); assert.equal((await claim()).length, 0, at); }
  await stage("-1 minute", false); assert.equal((await claim()).length, 0);
  await stage("-1 minute"); await db.exec("update queue_items set status = 'review'"); assert.equal((await claim()).length, 0);
  await stage("-1 minute"); await db.exec("update linkedin_accounts set expires_at = now()"); assert.equal((await claim()).length, 0);
  await stage("-1 minute"); await db.exec("delete from settings"); assert.equal((await claim()).length, 0);
});
test("a published post moves to posts, a refused one goes back for review", async () => {
  const s = await secret(), url = "https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A9";
  let id = await stage("-1 minute");
  await clock("select scheduler_finish($1, $2, 'posted', $3)", [s, id, url]);
  assert.equal((await ana("select * from queue_items")).length, 1); // never claimed, so untouched
  await claim(); await clock("select scheduler_finish($1, $2, 'posted', $3)", [s, id, url]);
  assert.equal((await ana("select * from queue_items")).length, 0);
  assert.equal((await ana("select body from posts where url = $1", [url]))[0].body, "hello");
  id = await stage("-1 minute"); await claim(); await clock("select scheduler_finish($1, $2, 'refused')", [s, id]);
  assert.deepEqual((await ana("select status, sending_at, problem from queue_items"))[0], { status: "review", sending_at: null, problem: "refused" });
});
test("the clock hands over the photos, and unsent photos bring the post back", async () => {
  const id = await stage("-1 minute"), file = "1PhotosPhotosPhotosPhotos";
  await db.query("update queue_items set file = $1", [file]);
  const [due] = await claim(); assert.deepEqual([due.topic, due.body, due.file], ["t", "hello", file]);
  await clock("select scheduler_finish($1, $2, 'file')", [await secret(), id]);
  assert.deepEqual((await ana("select status, sending_at, problem from queue_items"))[0], { status: "review", sending_at: null, problem: "file" });
  await assert.rejects(ana("update queue_items set file = 'https://evil.example'"), /check constraint/);
});
test("bad values are refused", async () => {
  await assert.rejects(ana("insert into queue_items (topic) values ('   ')"), /check constraint/);
  await assert.rejects(ana("insert into queue_items (topic, body) values ('x', $1)", ["a".repeat(3001)]), /check constraint/);
  await assert.rejects(ana("insert into sources (host) values ('http://x.com/a')"), /check constraint/);
  await assert.rejects(ana("insert into sources (host) values ('example.com')"), /duplicate key/);
  await assert.rejects(ana("insert into posts (url, posted_at) values ('https://evil.example/linkedin.com/', now())"), /check constraint/);
  await assert.rejects(ana("insert into posts (url, posted_at) values ('https://www.linkedin.com/feed/update/1', now())"), /duplicate key/);
  await assert.rejects(ana("update settings set sheet_url = 'https://evil.example'"), /check constraint/);
});
