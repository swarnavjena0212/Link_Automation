// Reads made-up LinkedIn downloads, tidy and messy. `npm test`
import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { parseShares, readExport, titleOf } from "../../lib/linkedin-import.ts";

const HEAD = "Date,ShareLink,ShareCommentary,SharedUrl,MediaUrl,Visibility\n";
const link = (n) => `https://www.linkedin.com/feed/update/urn%3Ali%3Ashare%3A${n}`;
const CSV = `${HEAD}2026-03-05 14:22:11,${link(1)},"Hello, ""world""",,,MEMBER_NETWORK\r\n2026-04-01 08:00:00,${link(2)},"One""\n""""\n""Two 🎉",,,MEMBER_NETWORK\n`;

function zip(files, method = 8) {
  const parts = [], dir = []; let at = 0;
  for (const [name, text] of files) {
    const n = Buffer.from(name), raw = Buffer.from(text), data = method ? deflateRawSync(raw) : raw;
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(method, 8); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(method, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    parts.push(l, n, data); dir.push(c, n); at += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  return new Blob([...parts, d, e]);
}

test("reads text, commas, quotes, line breaks and emoji", () => {
  const { posts, skipped } = parseShares(CSV);
  assert.equal(skipped, 0);
  assert.deepEqual(posts.map((p) => p.body), ["One\n\nTwo 🎉", 'Hello, "world"']); // newest first
  assert.equal(posts[1].at, Date.UTC(2026, 2, 5, 14, 22, 11));
});
test("reads the ZIP as downloaded, ignoring everything else in it", async () => {
  for (const method of [0, 8]) for (const name of ["Shares.csv", "Export/Shares.csv"])
    assert.equal((await readExport(zip([["messages.csv", "secret"], [name, CSV]], method))).posts.length, 2);
  assert.equal((await readExport(new Blob([CSV]))).posts.length, 2);
});
test("skips rows it can't trust and keeps one copy of each post", () => {
  const { posts, skipped } = parseShares(`Note\n\n\uFEFF${HEAD}2026-01-01 10:00:00,${link(1)},a,,,\n2026-01-01 10:00:00,${link(1)},b,,,\nsoon,${link(2)},c,,,\n2026-02-31 10:00:00,${link(3)},c,,,\n2026-01-01 10:00:00,https://evil.example/linkedin.com,d,,,\n2026-01-01 10:00:00,javascript:alert(1),e,,,\n`);
  assert.deepEqual([posts.length, skipped, posts[0].body], [1, 4, "b"]);
});
test("explains the wrong file in plain words", async () => {
  await assert.rejects(readExport(new Blob(["Name,Email\na,b"])), /doesn't look like/);
  await assert.rejects(readExport(zip([["Connections.csv", "x"]])), /no posts in that ZIP/);
  await assert.rejects(readExport(new Blob(["PK\x03\x04 broken"])), /couldn't be opened/);
});
test("titles stay short", () => {
  assert.equal(titleOf("\n\n First line \nSecond"), "First line");
  assert.equal(titleOf(""), "Repost, no text added");
  assert.ok(titleOf("a".repeat(500)).length <= 90);
});
