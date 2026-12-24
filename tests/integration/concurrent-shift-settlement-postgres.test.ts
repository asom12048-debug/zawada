import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { Prisma, PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { testRequest } from "../helpers/test-request";

const session = vi.hoisted(() => ({ id: "", role: "ACCOUNTANT" as const }));
vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: session }) }));
vi.mock("@/lib/security-audit", () => ({ securityAudit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>, options?: { isolationLevel?: Prisma.TransactionIsolationLevel }) => database!.$transaction(fn, options) } }));
import { POST as settle } from "../../src/app/api/accountant/zero-out-shift/route";

const enabled = process.env.RUN_DB_TESTS === "true";
function testDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) throw new Error("Dedicated local PostgreSQL _test database required");
  return url.href;
}
const database = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabase(), max: 8 }) }) : undefined;

(enabled ? describe : describe.skip)("actual concurrent shift settlement API / PostgreSQL", () => {
  afterAll(async () => { await database?.$disconnect(); });
  it("settles exactly once, replays the same key and rejects a financial variance", async () => {
    const db = database!;
    const tag = randomUUID();
    const accountant = await db.user.create({ data: { role: "ACCOUNTANT", name: "Test accountant", email: `accountant-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const driver = await db.user.create({ data: { role: "DRIVER", name: "Test driver", email: `driver-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    session.id = accountant.id;
    const shift = await db.driverShift.create({ data: { driverId: driver.id, currentCashInHand: 75, totalCollectedCash: 75 } });
    const key = randomUUID();
    const invoke = (amount: number, idempotencyKey = key) => settle(new Request(testRequest("/api/accountant/zero-out-shift"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ shiftId: shift.id, cashHandedToAccountant: amount, idempotencyKey }) }));
    try {
      const variance = await invoke(74, randomUUID());
      expect(variance.status).toBe(409);
      expect((await db.driverShift.findUniqueOrThrow({ where: { id: shift.id } })).status).toBe("OPEN");
      const responses = await Promise.all([invoke(75), invoke(75)]);
      expect(responses.map(response => response.status)).toEqual([200, 200]);
      const payloads = await Promise.all(responses.map(response => response.json()));
      expect(payloads.every(payload => payload.ok && payload.data.status === "ZEROED_OUT")).toBe(true);
      expect(payloads.filter(payload => payload.data.replayed === false)).toHaveLength(1);
      expect(payloads.filter(payload => payload.data.replayed === true)).toHaveLength(1);
      const final = await db.driverShift.findUniqueOrThrow({ where: { id: shift.id } });
      expect(final.status).toBe("ZEROED_OUT");
      expect(final.currentCashInHand.toString()).toBe("0");
      expect(final.cashHandedToAccountant.toString()).toBe("75");
      expect(await db.cashTransaction.count({ where: { shiftId: shift.id, type: "CASH_TO_ACCOUNTANT" } })).toBe(1);
      const audits = await db.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*)::bigint AS count FROM "AccountingAudit" WHERE "action" = 'SHIFT_SETTLED' AND "resourceId" = ${shift.id}`;
      expect(Number(audits[0]?.count)).toBe(1);
      expect((await invoke(75)).status).toBe(200);
      expect((await invoke(76)).status).toBe(409);
      expect(await db.cashTransaction.count({ where: { shiftId: shift.id, type: "CASH_TO_ACCOUNTANT" } })).toBe(1);
    } finally {
      // AccountingAudit is intentionally immutable. Never delete or disable its guard.
      // Keep the entire synthetic fixture in the disposable, local _test database;
      // GitHub Actions destroys its PostgreSQL service after the job completes.
      session.id = "";
    }
  }, 30000);

  it("settles two independent shifts concurrently without cross-shift cash or audit contamination", async () => {
    const db = database!;
    const tag = randomUUID();
    const accountant = await db.user.create({ data: { role: "ACCOUNTANT", name: "Concurrent accountant", email: `multi-accountant-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const drivers = await Promise.all([1, 2].map(index => db.user.create({ data: { role: "DRIVER", name: `Concurrent driver ${index}`, email: `multi-driver-${index}-${tag}@test.invalid`, passwordHash: "fixture-only" } })));
    session.id = accountant.id;
    const amounts = [41, 93];
    const shifts = await Promise.all(drivers.map((driver, index) => db.driverShift.create({ data: { driverId: driver.id, currentCashInHand: amounts[index], totalCollectedCash: amounts[index] } })));
    const keys = [randomUUID(), randomUUID()];
    const invoke = (index: number) => settle(new Request(testRequest("/api/accountant/zero-out-shift"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shiftId: shifts[index].id, cashHandedToAccountant: amounts[index], idempotencyKey: keys[index] }),
    }));
    try {
      const responses = await Promise.all([invoke(0), invoke(1), invoke(0), invoke(1)]);
      expect(responses.map(response => response.status)).toEqual([200, 200, 200, 200]);
      const bodies = await Promise.all(responses.map(response => response.json()));
      for (const index of [0, 1]) {
        const pair = [bodies[index], bodies[index + 2]];
        expect(pair.filter(body => body.ok && body.data.replayed === false)).toHaveLength(1);
        expect(pair.filter(body => body.ok && body.data.replayed === true)).toHaveLength(1);
        const final = await db.driverShift.findUniqueOrThrow({ where: { id: shifts[index].id } });
        expect(final.status).toBe("ZEROED_OUT");
        expect(final.currentCashInHand.toString()).toBe("0");
        expect(final.cashHandedToAccountant.toString()).toBe(String(amounts[index]));
        expect(await db.cashTransaction.count({ where: { shiftId: shifts[index].id, type: "CASH_TO_ACCOUNTANT" } })).toBe(1);
        const audit = await db.$queryRaw<{ count: bigint }[]>\`SELECT COUNT(*)::bigint AS count FROM "AccountingAudit" WHERE "action" = 'SHIFT_SETTLED' AND "resourceId" = ${shifts[index].id}\`;
        expect(Number(audit[0]?.count)).toBe(1);
      }
      const allSettlements = await db.cashTransaction.findMany({ where: { shiftId: { in: shifts.map(shift => shift.id) }, type: "CASH_TO_ACCOUNTANT" } });
      expect(allSettlements.reduce((sum, entry) => sum + Number(entry.amount), 0)).toBe(134);
    } finally {
      session.id = "";
    }
  }, 30000);
});
