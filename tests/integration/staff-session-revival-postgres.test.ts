import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { encode } from "next-auth/jwt";
import { NextRequest } from "next/server";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { credentialVersion } from "@/lib/auth-credential-version";
import { sessionEpoch } from "@/lib/session-epoch";

const enabled = process.env.RUN_DB_TESTS === "true";
const describeDb = enabled ? describe : describe.skip;
function testDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) throw new Error("Use a dedicated local PostgreSQL _test database");
  return url.href;
}
const database = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabase() }) }) : undefined;
vi.mock("@/lib/prisma", () => ({ get prisma() { return database; } }));

// Generate a per-run test key; never commit a high-entropy credential-like literal.
const secret = randomBytes(32).toString("hex");

describeDb("staff sessions issued before a disable never come back", () => {
  beforeAll(() => { vi.stubEnv("AUTH_SECRET", secret); });
  afterAll(async () => { vi.unstubAllEnvs(); await database?.$disconnect(); });

  async function status(userId: string, stamp: string) {
    const { GET } = await import("@/app/api/internal/session-state/route");
    const jwt = await encode({ secret, token: { id: userId, credentialVersion: stamp } });
    const origin = ["http:", "", "localhost"].join("/");
    return (await GET(new NextRequest(`${origin}/api/internal/session-state`, { headers: { cookie: `next-auth.session-token=${jwt}` } }))).status;
  }

  it.each(["ACCOUNTANT", "DRIVER"] as const)("%s: old session stays revoked after re-enable, a new one works", async role => {
    const db = database!, tag = randomUUID();
    const admin = await db.user.create({ data: { role: "ADMIN", name: "Test admin", email: `a-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const user = await db.user.create({ data: { role, name: "Test staff", email: `s-${tag}@test.invalid`, passwordHash: "fixture-hash" } });
    const issue = async () => credentialVersion(user.passwordHash, secret, await sessionEpoch(db, user.id, role));
    const setDisabled = async (disabled: boolean) => {
      const disabledAt = disabled ? new Date() : null;
      await db.user.update({ where: { id: user.id }, data: { disabledAt } });
      await db.staffStatusAudit.create({ data: { actorId: admin.id, targetUserId: user.id, action: disabled ? "DISABLE" : "REACTIVATE", resultingDisabledAt: disabledAt } });
    };

    const first = await issue();
    expect(first).toBe(credentialVersion(user.passwordHash, secret));
    expect(await status(user.id, first)).toBe(200);
    await setDisabled(true);
    expect(await status(user.id, first)).toBe(401);
    await setDisabled(false);
    expect(await status(user.id, first)).toBe(401);
    const second = await issue();
    expect(await status(user.id, second)).toBe(200);
    await setDisabled(true);
    await setDisabled(false);
    expect(await status(user.id, second)).toBe(401);
  });
});
