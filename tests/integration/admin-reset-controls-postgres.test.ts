import { randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { describe, expect, it } from "vitest";

const describeDb = process.env.RUN_DB_TESTS === "true" ? describe : describe.skip;

describeDb("admin reset PostgreSQL security primitives", () => {
  it("rolls back a credential update if audit insertion fails", async () => {
    const { prisma } = await import("@/lib/prisma");
    const oldHash = await hash(randomUUID(), 4);
    const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.test`, name: "Audit rollback fixture", role: "RETAILER", passwordHash: oldHash } });
    const requestId = randomUUID();
    try {
      await expect(prisma.$transaction(async tx => {
        await tx.user.update({ where: { id: user.id }, data: { passwordHash: "never-committed", passwordChangeRequired: true } });
        // The audit table requires a non-null actorId. A rejected insert must abort the whole transaction.
        await tx.$executeRaw`INSERT INTO "AdminPasswordResetAudit" ("id", "actorId", "targetId", "operation", "outcome", "requestId") VALUES (${randomUUID()}, ${null}, ${user.id}, 'ADMIN_PASSWORD_RESET', 'SUCCESS', ${requestId})`;
      })).rejects.toThrow();
      const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(stored.passwordHash).toBe(oldHash);
      expect(stored.passwordChangeRequired).toBe(false);
      const rows = await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "AdminPasswordResetAudit" WHERE "requestId" = ${requestId}`;
      expect(rows).toHaveLength(0);
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  }, 20_000);

  it("enforces a durable per-subject cap across concurrent transactions", async () => {
    const { prisma } = await import("@/lib/prisma");
    const subject = randomUUID();
    const scope = "TARGET";
    try {
      const attempt = () => prisma.$transaction(async tx => {
        const count = await tx.$executeRaw`
          INSERT INTO "AdminPasswordResetLimit" AS l ("scope", "subjectId", "windowStart", "count")
          VALUES (${scope}, ${subject}, NOW(), 1)
          ON CONFLICT ("scope", "subjectId") DO UPDATE SET
            "count" = CASE WHEN l."windowStart" <= NOW() - INTERVAL '1 hour' THEN 1 ELSE l."count" + 1 END,
            "windowStart" = CASE WHEN l."windowStart" <= NOW() - INTERVAL '1 hour' THEN NOW() ELSE l."windowStart" END
          WHERE l."windowStart" <= NOW() - INTERVAL '1 hour' OR l."count" < ${3}
        `;
        return count === 1;
      });
      const outcomes = await Promise.all(Array.from({ length: 6 }, attempt));
      expect(outcomes.filter(Boolean)).toHaveLength(3);
      const stored = await prisma.$queryRaw<{ count: number }[]>`SELECT "count" FROM "AdminPasswordResetLimit" WHERE "scope" = ${scope} AND "subjectId" = ${subject}`;
      expect(stored[0]?.count).toBe(3);
    } finally {
      await prisma.$executeRaw`DELETE FROM "AdminPasswordResetLimit" WHERE "scope" = ${scope} AND "subjectId" = ${subject}`;
    }
  }, 30_000);
});
