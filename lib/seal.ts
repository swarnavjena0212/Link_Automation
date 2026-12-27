import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Encrypts the LinkedIn token before it is stored, so a copy of the database is not enough
 * to post as someone. The key comes from the app's LinkedIn secret: change that secret and
 * people simply connect again. `owner` ties a token to one account.
 */
const keyFrom = (secret: string) => Buffer.from(hkdfSync("sha256", secret, "", "sundial linkedin token v1", 32));

export function seal(text: string, secret: string, owner: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keyFrom(secret), iv).setAAD(Buffer.from(owner));
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url")}`;
}

/** Null when it was changed, belongs to someone else, or was made with another secret. */
export function open(sealed: string, secret: string, owner: string) {
  try {
    const raw = Buffer.from(sealed.replace(/^v1\./, ""), "base64url");
    const d = createDecipheriv("aes-256-gcm", keyFrom(secret), raw.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(owner)).setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
  } catch { return null; }
}
