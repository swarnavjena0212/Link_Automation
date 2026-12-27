import assert from "node:assert/strict";
import { test } from "node:test";
import { toLinkedInText } from "../../lib/linkedin-text.ts";
import { open, seal } from "../../lib/seal.ts";

test("a stored token opens only with the right secret, for the right person, unchanged", () => {
  const s = seal("token-123", "secret", "ana");
  assert.ok(s.startsWith("v1.") && !s.includes("token-123"));
  assert.notEqual(s, seal("token-123", "secret", "ana"));
  assert.equal(open(s, "secret", "ana"), "token-123");
  assert.equal(open(s, "other", "ana"), null);
  assert.equal(open(s, "secret", "ben"), null);
  assert.equal(open(s.slice(0, -2) + (s.endsWith("AA") ? "BB" : "AA"), "secret", "ana"), null);
  assert.equal(open("v1.", "secret", "ana"), null);
});
test("text survives LinkedIn's formatting rules and hashtags stay hashtags", () => {
  assert.equal(toLinkedInText("Hi (you) *now* a_b @me [x] {y} \\ ~"), "Hi \\(you\\) \\*now\\* a\\_b \\@me \\[x\\] \\{y\\} \\\\ \\~");
  assert.equal(toLinkedInText("Love #AI and #हिन्दी."), "Love {hashtag|\\#|AI} and {hashtag|\\#|हिन्दी}.");
  assert.equal(toLinkedInText("We're #1, C# rocks, x.com/#top"), "We're \\#1, C\\# rocks, x.com/\\#top");
  assert.equal(toLinkedInText("Line one\n\nLine two 🎉"), "Line one\n\nLine two 🎉");
});
