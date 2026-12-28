// Reads made-up sheets, then syncs them into a real Postgres. `npm test`
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { before, beforeEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { fetchPhotos, photosId, uploadPhotos } from "../../lib/photos.ts";
import { fetchSheet } from "../../lib/sheet-fetch.ts";
import { readRows, sheetRef, toUtc } from "../../lib/sheet.ts";

const HEAD = "Topic,Expert,Post text,Date,Time\n", INDIA = "Asia/Kolkata", NOW = Date.UTC(2026, 11, 28);
const read = (lines, now = NOW) => readRows(HEAD + lines, INDIA, now);
const wall = (date, time = "") => read(`T,,B,"${date}","${time}"`).rows[0].wall;

test("reads a row, in the owner's timezone", () => {
  const { rows, notes } = read(`AI agents,Ana,"Hello, ""you""\nline two","5 Jan 2027",9:30 PM\n,,,,\n`);
  assert.equal(rows.length, 1); assert.deepEqual(notes, []);
  assert.deepEqual([rows[0].topic, rows[0].body, rows[0].row, rows[0].at], ["AI agents", 'Hello, "you"\nline two', 2, "2027-01-05T16:00:00.000Z"]);
});
test("understands the ways Google Sheets writes dates and times", () => {
  for (const d of ["5 Jan 2027", "5 January 2027", "05-Jan-2027", "5-Jan-27", "Jan 5, 2027", "January 5th 2027", "Tue, 5 Jan 2027", "2027-01-05"]) assert.equal(wall(d), "2027-01-05T09:00", d);
  assert.equal(wall("15/01/2027"), "2027-01-15T09:00"); assert.equal(wall("1/15/2027"), "2027-01-15T09:00");
  for (const [t, w] of [["9:00 AM", "09:00"], ["9 pm", "21:00"], ["21:05", "21:05"], ["9.30 p.m.", "21:30"], ["12:00 AM", "00:00"], ["12 pm", "12:00"], ["9:00:00\u202fAM", "09:00"]]) assert.equal(wall("5 Jan 2027", t), `2027-01-05T${w}`, t);
});
test("never guesses an unclear date or time", () => {
  for (const [d, t, why] of [["05/01/2027", "", /two different days/], ["5 Jan", "", /no year/], ["31 Feb 2027", "", /isn't clear/], ["soon", "", /isn't clear/], ["5 Jan 2027", "9", /time "9"/], ["5 Jan 2027", "25:00", /isn't clear/], ["5 Jan 2027", "13:00 PM", /isn't clear/], ["", "9:00", /no date/]]) {
    const { rows, notes } = read(`T,,B,${d},${t}`);
    assert.match(notes[0] ?? "", why, d); assert.deepEqual([rows[0].at, rows[0].keep_at], [null, true], d);
  }
});
test("clock changes are handled", () => {
  assert.equal(new Date(toUtc("2027-03-28T09:00", "Europe/London")).toISOString(), "2027-03-28T08:00:00.000Z");
  assert.equal(new Date(toUtc("2027-11-07T09:00", "America/New_York")).toISOString(), "2027-11-07T14:00:00.000Z");
});
test("explains missing headings, repeats and long text", () => {
  assert.throws(() => readRows("a,b\n1,2", INDIA), /headings weren't found/);
  assert.match(readRows("Topic,Post text\nA,B", INDIA).notes[0], /Expert or Date or Time/);
  const { rows, notes } = read(`A,Ana,x,,\na , ana,y,,\nA,Ben,z,,\nLong,,${"x".repeat(3001)},,\n,,Only text here,,`);
  assert.deepEqual(rows.map((r) => r.topic), ["A", "A", "Long", "Only text here"]);
  assert.match(notes[0], /Row 3 has the same topic and expert as row 2/); assert.match(notes[1], /Row 5: the post text is over/);
});
const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz";
test("accepts Google Sheets links and nothing else", () => {
  for (const l of [`https://docs.google.com/spreadsheets/d/${ID}/edit?gid=7#gid=7`, ` https://docs.google.com/spreadsheets/u/1/d/${ID}/edit#gid=7 `]) assert.equal(sheetRef(l).url, `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=7`);
  assert.equal(sheetRef(`https://docs.google.com/spreadsheets/d/${ID}`).gid, null);
  for (const l of ["", "x", `http://docs.google.com/spreadsheets/d/${ID}`, `https://docs.google.com.evil.example/spreadsheets/d/${ID}`, `https://evil.example/spreadsheets/d/${ID}`, "https://docs.google.com/spreadsheets/d/e/2PACX-abc/pubhtml"]) assert.equal(sheetRef(l), null, l);
});
test("follows only Google, and explains what went wrong", async () => {
  const go = (...replies) => { const seen = []; return fetchSheet({ id: ID, gid: "7" }, async (u) => { seen.push(String(u)); return replies[seen.length - 1](); }).then((text) => ({ text, seen }), (e) => ({ error: e.message, seen })); };
  const to = (l) => () => new Response(null, { status: 307, headers: { location: l } }), is = (status, type = "text/html", body = "x") => () => new Response(body, { status, headers: { "content-type": type } });
  const good = await go(to("https://doc-0.googleusercontent.com/x"), is(200, "text/csv; charset=utf-8", "a,b"));
  assert.equal(good.text, "a,b"); assert.match(good.seen[0], /export\?format=csv&gid=7$/);
  for (const l of ["http://169.254.169.254/latest", "https://evil.example/", "https://googleusercontent.com.evil.example/", "http://doc-0.googleusercontent.com/", "https://doc-0.googleusercontent.com:8443/"]) { const r = await go(to(l)); assert.equal(r.seen.length, 1, l); assert.match(r.error, /didn't answer/); }
  assert.match((await go(to("https://accounts.google.com/x"))).error, /private/); assert.match((await go(is(200))).error, /private/);
  assert.match((await go(is(404))).error, /can't find that sheet/); assert.match((await go(is(400))).error, /that tab/);
  assert.match((await go(is(200, "text/csv", "x".repeat(2 ** 21 + 1)))).error, /too big/);
  assert.match((await go(() => { throw new TypeError("offline"); })).error, /didn't answer/);
});

/* ---------- Syncing ---------- */
const ANA = "00000000-0000-4000-8000-00000000000a", BEN = "00000000-0000-4000-8000-00000000000b";
const db = new PGlite();
const as = (role, user, sql, args = []) => db.transaction(async (t) => {
  await t.query("select set_config('test.uid', $1, true)", [user ?? ""]); await t.exec(`set local role ${role}`);
  return (await t.query(sql, args)).rows;
});
const sync = async (lines, { user = ANA, sheet = "s#0", tz = INDIA, now = NOW } = {}) => (await as("authenticated", user, "select * from sync_sheet($1, $2::jsonb)", [sheet, JSON.stringify(readRows(HEAD + lines, tz, now).rows)]))[0];
const plan = () => as("authenticated", ANA, "select sheet_row as row, topic, body, status, publish_at as at from queue_items order by sheet_row, topic");
const run = (sql) => db.exec(sql);

before(async () => {
  await run(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users (id uuid primary key); insert into auth.users values ('${ANA}'), ('${BEN}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    alter default privileges in schema public grant execute on functions to anon, authenticated;`);
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) await run(readFileSync(new URL(f, dir), "utf8"));
});
beforeEach(() => run("delete from queue_items; delete from sheet_rows"));

const A = "A,Ana,Text A,5 Jan 2027,9:00 AM\n", B = "B,Ana,Text B,6 Jan 2027,9:00 AM\n";
test("adds rows once, waiting for approval, and never a date that has passed", async () => {
  assert.deepEqual(await sync(`${A}Idea,,,,\nOld,,Text,1 Dec 2026,\n`), { added: 2, changed: 0, past: 1 });
  assert.deepEqual((await plan()).map((p) => [p.row, p.topic, p.status]), [[2, "A", "review"], [3, "Idea", "draft"]]);
  assert.deepEqual(await sync(`${A}Idea,,,,\n`), { added: 0, changed: 0, past: 0 });
});
test("moving rows changes only their numbers", async () => {
  await sync(A + B); await run("update queue_items set status = 'ready'");
  assert.deepEqual(await sync(`New,,,,\n${B}${A}`), { added: 1, changed: 0, past: 0 });
  assert.deepEqual((await plan()).map((p) => [p.row, p.topic, p.status]), [[2, "New", "draft"], [3, "B", "ready"], [4, "A", "ready"]]);
});
test("a change in the sheet needs approval again", async () => {
  await sync(A + B); await run("update queue_items set status = 'ready'");
  assert.equal((await sync(A.replace("Text A", "Better") + B)).changed, 1);
  assert.deepEqual((await plan()).map((p) => [p.body, p.status]), [["Better", "review"], ["Text B", "ready"]]);
  await sync(A.replace("Text A", "Better") + B.replace("6 Jan", "7 Jan"));
  assert.deepEqual((await plan())[1].at, new Date("2027-01-07T03:30:00Z")); assert.equal((await plan())[1].status, "review");
});
test("an edit made in the dashboard wins", async () => {
  await sync(A); await run("update queue_items set body = 'Mine', status = 'ready'");
  assert.equal((await sync(A.replace("Text A", "Sheet's"))).changed, 0);
  assert.deepEqual((await plan()).map((p) => [p.body, p.status]), [["Mine", "ready"]]);
});
test("posted and deleted rows don't come back", async () => {
  await sync(A + B); await run("delete from queue_items where topic = 'A'");
  assert.deepEqual(await sync(A.replace("Text A", "Again") + B), { added: 0, changed: 0, past: 0 });
  assert.equal((await sync(`Fresh,,Text A,9 Jan 2027,\n${B}`)).added, 1); // the old line reused for a new post
});
test("rewording a topic keeps the same post, a different post in its place is new", async () => {
  await sync(A + B);
  assert.deepEqual(await sync(A.replace("A,", "A better title,") + B), { added: 0, changed: 1, past: 0 });
  assert.equal((await sync(`C,Ana,Text C,8 Jan 2027,\n${B}`)).added, 1);
  assert.deepEqual((await plan()).map((p) => p.topic).sort(), ["A better title", "B", "C"]);
});
test("an unreadable cell, or travelling, changes nothing", async () => {
  await sync(A); await run("update queue_items set status = 'ready'"); const was = await plan();
  assert.equal((await sync(A.replace("5 Jan 2027", "05/01/2027"))).changed, 0);
  assert.equal((await sync(A.replace("Text A", "x".repeat(3001)))).changed, 0);
  assert.equal((await sync(A, { tz: "America/New_York" })).changed, 0);
  assert.deepEqual(await plan(), was);
});
test("a post on its way to LinkedIn is left alone, then caught up", async () => {
  await sync(A); await run("update queue_items set status = 'ready', sending_at = now()");
  assert.equal((await sync(A.replace("Text A", "New"))).changed, 0); assert.equal((await plan())[0].body, "Text A");
  await run("update queue_items set sending_at = null");
  assert.equal((await sync(A.replace("Text A", "New"))).changed, 1);
});
test("each person's sheet stays their own", async () => {
  await sync(A); assert.equal((await sync(A, { user: BEN })).added, 1);
  assert.equal((await as("authenticated", BEN, "select * from sheet_rows")).length, 1); assert.equal((await plan()).length, 1);
  await assert.rejects(as("anon", null, "select * from sync_sheet('s', '[]')"), /permission denied/);
  await assert.rejects(as("anon", null, "select * from sheet_rows"), /permission denied/);
  await assert.rejects(as("authenticated", BEN, `insert into sheet_rows (user_id, key, sheet, row_number, item_id, topic, expert, body) values ('${ANA}', 'k', 's', 1, gen_random_uuid(), '', '', '')`), /row-level security/);
});

/* ---------- Photos ---------- */
const PDF = "1PhotosPhotosPhotosPhotos", PDF2 = "1OtherOtherOtherOtherOther", link = (id) => `https://drive.google.com/file/d/${id}/view?usp=sharing`;
const photo = (file, body = "Text A") => ({ rows: readRows(`Topic,Expert,Post text,Date,Time,Photos\nA,Ana,${body},5 Jan 2027,9:00 AM,${file}\n`, INDIA, NOW).rows });
const put = async ({ rows }) => (await as("authenticated", ANA, "select * from sync_sheet('s#0', $1::jsonb)", [JSON.stringify(rows)]))[0];
const saved = async () => (await as("authenticated", ANA, "select file, status from queue_items"))[0];
test("photos accept Google Drive links and nothing else", () => {
  for (const l of [link(PDF), `https://drive.google.com/open?id=${PDF}`, `https://drive.google.com/uc?export=download&id=${PDF}`]) assert.equal(photosId(l), PDF);
  for (const l of ["", "photo.pdf", `http://drive.google.com/file/d/${PDF}/view`, `https://drive.google.com.evil.example/file/d/${PDF}/view`, "https://drive.google.com/file/d/a/view", `https://drive.google.com/drive/folders/${PDF}`]) assert.equal(photosId(l), null, l);
  assert.match(readRows("Topic,Post text,Photos\nA,B,my.pdf", INDIA).notes[1], /Row 2: Photos needs a Google Drive link/);
});
test("photos follow the sheet, and changing them needs approval again", async () => {
  await put(photo(link(PDF))); assert.deepEqual(await saved(), { file: PDF, status: "review" });
  await run("update queue_items set status = 'ready'");
  assert.equal((await put(photo(link(PDF)))).changed, 0); assert.equal((await put(photo("oops"))).changed, 0);
  const old = photo(link(PDF)); for (const r of old.rows) { delete r.file; delete r.keep_file; } // a page from before photos existed
  assert.equal((await put(old)).changed, 0); assert.deepEqual(await saved(), { file: PDF, status: "ready" });
  assert.equal((await put(photo(link(PDF2)))).changed, 1); assert.deepEqual(await saved(), { file: PDF2, status: "review" });
  await put(photo("")); assert.equal((await saved()).file, "");
});
test("downloads a PDF from Google only, and explains what went wrong", async () => {
  const go = (...replies) => { const seen = []; return fetchPhotos(PDF, { get: async (u) => { seen.push(String(u)); return replies[seen.length - 1](); } }).then((b) => ({ text: Buffer.from(b).toString(), seen }), (e) => ({ error: e.message, seen })); };
  const to = (l) => () => new Response(null, { status: 303, headers: { location: l } }), is = (status, body = "%PDF-1.7 x", type = "application/pdf") => () => new Response(body, { status, headers: { "content-type": type } });
  assert.equal((await go(to("https://doc-0.googleusercontent.com/x"), is(200))).text, "%PDF-1.7 x");
  for (const l of ["http://169.254.169.254/", "https://evil.example/", "https://googleusercontent.com.evil.example/"]) { const r = await go(to(l)); assert.equal(r.seen.length, 1, l); assert.match(r.error, /didn't answer/); }
  assert.match((await go(to("https://accounts.google.com/x"))).error, /private/); assert.match((await go(is(200, "<html>", "text/html"))).error, /private/);
  assert.match((await go(is(200, "GIF89a"))).error, /isn't a PDF/); assert.match((await go(is(404))).error, /can't find/);
  assert.match((await go(is(200, "%PDF-" + "x".repeat(20 * 2 ** 20)))).error, /over 20 MB/);
});
test("hands photos to LinkedIn, and never sends the token elsewhere", async () => {
  const go = async ({ uploadUrl = "https://www.linkedin.com/dms-uploads/x", start = 200, put = 201, states = ["PROCESSING", "AVAILABLE"] } = {}) => {
    const seen = [];
    const get = async (u, o) => {
      seen.push([o.method ?? "GET", String(u), o]);
      if (String(u).includes("initializeUpload")) return Response.json({ value: { uploadUrl, document: "urn:li:document:D5" } }, { status: start });
      if (o.method === "PUT") return new Response(null, { status: put });
      const s = states.shift(); return s ? Response.json({ status: s }) : new Response(null, { status: 403 });
    };
    return uploadPhotos(new Uint8Array([1, 2]), "urn:li:person:me", "tok", "202611", { get, pause: 0 }).then((id) => ({ id, seen }), (e) => ({ error: e, seen }));
  };
  const ok = await go();
  assert.equal(ok.id, "urn:li:document:D5"); assert.deepEqual(ok.seen.map((s) => s[0]), ["POST", "PUT", "GET", "GET"]);
  assert.deepEqual(JSON.parse(ok.seen[0][2].body), { initializeUploadRequest: { owner: "urn:li:person:me" } }); assert.equal(ok.seen[1][2].body.length, 2);
  assert.equal((await go({ states: [] })).id, "urn:li:document:D5"); // not allowed to ask how it's going
  for (const uploadUrl of ["https://evil.example/", "http://www.linkedin.com/x", "https://linkedin.com.evil.example/"]) { const r = await go({ uploadUrl }); assert.equal(r.seen.length, 1); assert.ok(r.error); }
  assert.equal((await go({ start: 401 })).error.status, 401); assert.equal((await go({ put: 500 })).error.status, 500);
  assert.match((await go({ states: ["PROCESSING_FAILED"] })).error.message, /couldn't read/);
});
