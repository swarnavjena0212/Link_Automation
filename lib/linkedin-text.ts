/**
 * LinkedIn reads some characters as formatting, and drops text when they aren't escaped.
 * Everything is escaped except real hashtags, which become clickable.
 */
export function toLinkedInText(text: string) {
  const escape = (s: string) => s.replace(/[\\|{}@[\]()<>#*_~]/g, "\\$&");
  let out = "", from = 0;
  for (const m of text.matchAll(/(?<![\p{L}\p{N}_&/#])#([\p{L}\p{M}\p{N}]*\p{L}[\p{L}\p{M}\p{N}]*)/gu)) {
    out += `${escape(text.slice(from, m.index))}{hashtag|\\#|${m[1]}}`;
    from = m.index + m[0].length;
  }
  return out + escape(text.slice(from));
}
