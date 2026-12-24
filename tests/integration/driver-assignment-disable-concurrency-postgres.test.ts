import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { lockEnabledDriver, recordDriverAssignment } from "@/lib/driver-assignment-lock";
import { withTransactionRetry } from "@/lib/prisma-errors";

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

describeDb("driver assignment and disable serialization", () => {
  afterAll(async () => { await database?.$disconnect(); });

  it("does not disable a driver whose load transaction commits first", async () => {
    const db = database!;
    const tag = randomUUID();
    const driver = await db.user.create({ data: { role: "DRIVER", name: "Race driver", email: `race-driver-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const warehouse = await db.warehouse.create({ data: { code: `RACE-${tag}`, name: "Race warehouse", city: "Test" } });

    let signalLocked!: () => void;
    const locked = new Promise<void>(resolve => { signalLocked = resolve; });
    let releaseAssignment!: () => void;
    const release = new Promise<void>(resolve => { releaseAssignment = resolve; });

    const assignment = db.$transaction(async tx => {
      expect(await lockEnabledDriver(tx, driver.id)).toBe(true);
      await recordDriverAssignment(tx, driver.id);
      await tx.deliveryRun.create({ data: { number: `RUN-${tag}`, warehouseId: warehouse.id, driverId: driver.id, status: "LOADED" } });
      signalLocked();
      await release;
    }, { isolationLevel: "Serializable" });

    await locked;
    let signalDisableStarted!: () => void;
    const disableStarted = new Promise<void>(resolve => { signalDisableStarted = resolve; });
    const disabling = withTransactionRetry(() => db.$transaction(async tx => {
      signalDisableStarted();
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${driver.id} FOR UPDATE`;
      const activeRuns = await tx.deliveryRun.count({ where: { driverId: driver.id, status: { not: "CLOSED" } } });
      if (activeRuns > 0) return false;
      await tx.user.update({ where: { id: driver.id }, data: { disabledAt: new Date() } });
      return true;
    }, { isolationLevel: "Serializable" }), { maxAttempts: 3, baseDelayMs: 1, jitterMs: 0 });

    await disableStarted;
    await new Promise(resolve => setTimeout(resolve, 25));
    releaseAssignment();
    await assignment;
    expect(await disabling).toBe(false);
    expect((await db.user.findUniqueOrThrow({ where: { id: driver.id } })).disabledAt).toBeNull();
    expect(await db.deliveryRun.count({ where: { driverId: driver.id, status: { not: "CLOSED" } } })).toBe(1);
  });

  it("rejects assignment after a disable transaction has committed", async () => {
    const db = database!;
    const tag = randomUUID();
    const driver = await db.user.create({ data: { role: "DRIVER", name: "Disabled race driver", email: `disabled-race-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${driver.id} FOR UPDATE`;
      await tx.user.update({ where: { id: driver.id }, data: { disabledAt: new Date() } });
    }, { isolationLevel: "Serializable" });

    await db.$transaction(async tx => {
      expect(await lockEnabledDriver(tx, driver.id)).toBe(false);
    }, { isolationLevel: "Serializable" });
  });
});
