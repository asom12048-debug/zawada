import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

const describeDb = process.env.RUN_DB_TESTS === "true" ? describe : describe.skip;

describeDb("admin reset rate-limit adversarial PostgreSQL cases", () => {
  it("shares the TARGET cap across different ADMIN actors under concurrency", async () => {
    const { prisma } = await import("@/lib/prisma");
    const actors = [randomUUID(), randomUUID()];
    const target = randomUUID();
    const ids = [...actors, target];
    try {
      const attempt = (actor: string) => prisma.$transaction(async tx => {
        for (const [scope, subjectId, maximum] of [["ACTOR", actor, 5], ["TARGET", target, 3]] as const) {
          const changed = await tx.$executeRaw`
            INSERT INTO "AdminPasswordResetLimit" AS l ("scope", "subjectId", "windowStart", "count")
            VALUES (${scope}, ${subjectId}, NOW(), 1)
            ON CONFLICT ("scope", "subjectId") DO UPDATE SET
              "count" = CASE WHEN l."windowStart" <= NOW() - INTERVAL '1 hour' THEN 1 ELSE l."count" + 1 END,
              "windowStart" = CASE WHEN l."windowStart" <= NOW() - INTERVAL '1 hour' THEN NOW() ELSE l."windowStart" END
            WHERE l."windowStart" <= NOW() - INTERVAL '1 hour' OR l."count" < ${maximum}`;
          if (changed !== 1) throw new Error("LIMITED");
        }
      }).then(() => true, error => { if (error instanceof Error && error.message === "LIMITED") return false; throw error; });
      const results = await Promise.all(Array.from({ length: 8 }, (_, i) => attempt(actors[i % 2]!)));
      expect(results.filter(Boolean)).toHaveLength(3);
      const rows = await prisma.$queryRaw<{ count: number }[]>`SELECT "count" FROM "AdminPasswordResetLimit" WHERE "scope" = 'TARGET' AND "subjectId" = ${target}`;
      expect(rows[0]?.count).toBe(3);
    } finally {
      await prisma.$executeRaw`DELETE FROM "AdminPasswordResetLimit" WHERE "subjectId" IN (${ids[0]}, ${ids[1]}, ${ids[2]})`;
    }
  }, 30_000);

  it("enforces ACTOR cap across distinct targets and rolls back rejected target increments", async () => {
    const { prisma } = await import("@/lib/prisma");
    const actor = randomUUID();
    const targets = Array.from({ length: 7 }, () => randomUUID());
    try {
      const attempt = (target: string) => prisma.$transaction(async tx => {
        for (const [scope, subjectId, maximum] of [["ACTOR", actor, 5], ["TARGET", target, 3]] as const) {
          const changed = await tx.$executeRaw`
            INSERT INTO "AdminPasswordResetLimit" AS l ("scope", "subjectId", "windowStart", "count")
            VALUES (${scope}, ${subjectId}, NOW(), 1)
            ON CONFLICT ("scope", "subjectId") DO UPDATE SET
              "count" = CASE WHEN l."windowStart" <= NOW() - INTERVAL '1 hour' THEN 1 ELSE l."count" + 1 END,
              "windowStart" = CASE WHEN l."windowStart" <= NOW() - INTERVAL '1 hour' THEN NOW() ELSE l."windowStart" END
            WHERE l."windowStart" <= NOW() - INTERVAL '1 hour' OR l."count" < ${maximum}`;
          if (changed !== 1) throw new Error("LIMITED");
        }
      }).then(() => true, error => { if (error instanceof Error && error.message === "LIMITED") return false; throw error; });
      const outcomes = await Promise.all(targets.map(attempt));
      expect(outcomes.filter(Boolean)).toHaveLength(5);
      const rows = await prisma.$queryRaw<{ count: number }[]>`SELECT "count" FROM "AdminPasswordResetLimit" WHERE "scope" = 'ACTOR' AND "subjectId" = ${actor}`;
      expect(rows[0]?.count).toBe(5);
      const targetRows = await prisma.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*)::bigint AS count FROM "AdminPasswordResetLimit" WHERE "scope" = 'TARGET' AND "subjectId" = ANY(${targets}::text[])`;
      expect(Number(targetRows[0]?.count)).toBe(5);
    } finally {
      await prisma.$executeRaw`DELETE FROM "AdminPasswordResetLimit" WHERE "subjectId" = ${actor} OR "subjectId" = ANY(${targets}::text[])`;
    }
  }, 30_000);

  it("resets an expired window but not an active one", async () => {
    const { prisma } = await import("@/lib/prisma");
    const target = randomUUID();
    try {
      await prisma.$executeRaw`INSERT INTO "AdminPasswordResetLimit" ("scope", "subjectId", "windowStart", "count") VALUES ('TARGET', ${target}, NOW() - INTERVAL '2 hours', 3)`;
      const upsert = () => prisma.$executeRaw`
        INSERT INTO "AdminPasswordResetLimit" AS l ("scope", "subjectId", "windowStart", "count")
        VALUES ('TARGET', ${target}, NOW(), 1)
        ON CONFLICT ("scope", "subjectId") DO UPDATE SET
          "count" = CASE WHEN l."windowStart" <= NOW() - INTERVAL '1 hour' THEN 1 ELSE l."count" + 1 END,
          "windowStart" = CASE WHEN l."windowStart" <= NOW() - INTERVAL '1 hour' THEN NOW() ELSE l."windowStart" END
        WHERE l."windowStart" <= NOW() - INTERVAL '1 hour' OR l."count" < ${3}`;
      expect(await upsert()).toBe(1);
      expect(await upsert()).toBe(1);
      expect(await upsert()).toBe(1);
      expect(await upsert()).toBe(0);
      const rows = await prisma.$queryRaw<{ count: number }[]>`SELECT "count" FROM "AdminPasswordResetLimit" WHERE "scope" = 'TARGET' AND "subjectId" = ${target}`;
      expect(rows[0]?.count).toBe(3);
    } finally {
      await prisma.$executeRaw`DELETE FROM "AdminPasswordResetLimit" WHERE "scope" = 'TARGET' AND "subjectId" = ${target}`;
    }
  }, 20_000);
});
