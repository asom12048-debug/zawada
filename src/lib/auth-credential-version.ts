import { createHmac, timingSafeEqual } from "node:crypto";

/** Stable security stamp shared by the current auth provider and any v4 migration. */
export function credentialVersion(storedBcrypt: string, secret = process.env.AUTH_SECRET, epoch = "") {
  if (!secret) throw new Error("Missing authentication secret");
  const stamp = createHmac("sha256", secret).update("hasad:credential-version:v1\0").update(storedBcrypt);
  // An empty epoch keeps the original stamp format, so current sessions survive the upgrade.
  if (epoch) stamp.update("\0").update(epoch);
  return stamp.digest("hex");
}

/** Reject malformed stamps and compare valid ones without an early byte mismatch. */
export function matchesCredentialVersion(stamp: unknown, storedBcrypt: string, secret?: string, epoch = "") {
  if (typeof stamp !== "string" || !/^[a-f0-9]{64}$/.test(stamp)) return false;
  const actual = Buffer.from(stamp, "hex");
  const expected = Buffer.from(credentialVersion(storedBcrypt, secret, epoch), "hex");
  return timingSafeEqual(actual, expected);
}
