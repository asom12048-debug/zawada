import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const enabled = process.env.RUN_DB_TESTS === "true";
const describeDb = enabled ? describe : describe.skip;
function testDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) {
    throw new Error("Use a dedicated local PostgreSQL _test database");
  }
  return url.href;
}
const database = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabase(), max: 8 }) }) : undefined;

describeDb("staff status audit PostgreSQL guarantees", () => {
  afterAll(async () => { await database?.$disconnect(); });

  it("keeps disable/reactivate audit records append-only", async () => {
    const db = database!;
    const tag = randomUUID();
    const actor = await db.user.create({ data: { role: "ADMIN", name: "Audit admin", email: `audit-admin-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const target = await db.user.create({ data: { role: "DRIVER", name: "Audit driver", email: `audit-driver-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const entry = await db.staffStatusAudit.create({
      data: {
        actorId: actor.id,
        targetUserId: target.id,
        action: "DISABLE",
        previousDisabledAt: null,
        resultingDisabledAt: new Date(),
      },
    });

    await expect(db.staffStatusAudit.update({ where: { id: entry.id }, data: { action: "REACTIVATE" } })).rejects.toThrow(/append-only/i);
    await expect(db.staffStatusAudit.delete({ where: { id: entry.id } })).rejects.toThrow(/append-only/i);
    expect(await db.staffStatusAudit.count({ where: { targetUserId: target.id } })).toBe(1);
  });
});
