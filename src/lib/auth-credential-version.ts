import { createHmac, timingSafeEqual } from "node:crypto";

/** Stable security stamp shared by the current auth provider and any v4 migration. */
export function credentialVersion(storedBcrypt: string, secret = process.env.AUTH_SECRET) {
  if (!secret) throw new Error("Missing authentication secret");
  return createHmac("sha256", secret).update("hasad:credential-version:v1\0").update(storedBcrypt).digest("hex");
}

/** Reject malformed stamps and compare valid ones without an early byte mismatch. */
export function matchesCredentialVersion(stamp: unknown, storedBcrypt: string, secret?: string) {
  if (typeof stamp !== "string" || !/^[a-f0-9]{64}$/.test(stamp)) return false;
  const actual = Buffer.from(stamp, "hex");
  const expected = Buffer.from(credentialVersion(storedBcrypt, secret), "hex");
  return timingSafeEqual(actual, expected);
}
