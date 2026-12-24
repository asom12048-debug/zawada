import { randomUUID } from "node:crypto";
import { fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { testRequest } from "../helpers/test-request";

const session = vi.hoisted(() => ({ id: "", role: "ACCOUNTANT" as const }));
vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: session }) }));
vi.mock("@/lib/security-audit", () => ({ securityAudit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: <T>(fn: (tx: import("@/generated/prisma/client").Prisma.TransactionClient) => Promise<T>, options?: { isolationLevel?: import("@/generated/prisma/client").Prisma.TransactionIsolationLevel }) => database!.$transaction(fn, options) } }));
import { POST as settle } from "../../src/app/api/accountant/zero-out-shift/route";

const enabled = process.env.RUN_DB_TESTS === "true";
function testDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) throw new Error("Dedicated local PostgreSQL _test database required");
  return url.href;
}
const database = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabase(), max: 8 }) }) : undefined;
const db = () => database!;
const workerPath = fileURLToPath(new URL("./crash-recovery-worker.ts", import.meta.url));

async function startInterruptedWorker(args: string[], expected: "prepared" | "committed") {
  const child: ChildProcess = fork(workerPath, args, { execArgv: ["--import", "tsx"], stdio: ["ignore", "ignore", "inherit", "ipc"], env: { ...process.env, CRASH_WORKER_COMMIT: expected === "committed" ? "true" : "false" } });
  const message = await new Promise<{ type: string; message?: string }>((resolve, reject) => {
    child.once("message", value => resolve(value as { type: string; message?: string }));
    child.once("error", reject);
    child.once("exit", (code, signal) => reject(new Error("Fault worker exited before checkpoint: " + code + "/" + signal)));
  });
  if (message.type !== expected) {
    child.kill("SIGKILL");
    throw new Error("Fault worker checkpoint failed: " + (message.message ?? message.type));
  }
  child.kill("SIGKILL");
  await once(child, "exit");
}

async function waitForRollback(check: () => Promise<boolean>) {
  for (let attempt = 0; attempt < 40; attempt++) {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error("PostgreSQL did not release the killed worker transaction within 2 seconds");
}

(enabled ? describe : describe.skip)("real worker-process crash recovery / PostgreSQL", () => {
  afterAll(async () => { await database?.$disconnect(); });

  it("rolls back inventory writes when the worker is SIGKILLed before COMMIT", async () => {
    const tag = randomUUID();
    const supplier = await db().supplier.create({ data: { name: tag } });
    const product = await db().product.create({ data: { sku: tag, name: "Crash recovery product", category: "Test", unitSize: "Unit", supplierId: supplier.id, wholesalePrice: 1 } });
    const warehouse = await db().warehouse.create({ data: { code: tag, name: "Crash recovery warehouse", city: "Test" } });
    const location = await db().warehouseLocation.create({ data: { warehouseId: warehouse.id, code: "CRASH", name: "Crash test", type: "STORAGE" } });
    const admin = await db().user.create({ data: { role: "ADMIN", name: "Crash test admin", email: "crash-admin-" + tag + "@test.invalid", passwordHash: "fixture-only" } });
    const balance = await db().stockBalance.create({ data: { warehouseId: warehouse.id, locationId: location.id, productId: product.id, bucket: "AVAILABLE", quantity: 10 } });
    const key = randomUUID();
    await startInterruptedWorker(["stock", balance.id, admin.id, "4", key], "prepared");
    await waitForRollback(async () => {
      const current = await db().stockBalance.findUniqueOrThrow({ where: { id: balance.id } });
      return current.quantity === 10 && await db().stockMovement.count({ where: { idempotencyKey: key } }) === 0;
    });
    const final = await db().stockBalance.findUniqueOrThrow({ where: { id: balance.id } });
    expect(final.quantity).toBe(10);
    expect(final.version).toBe(balance.version);
    expect(await db().stockMovement.count({ where: { idempotencyKey: key } })).toBe(0);
  }, 30000);

  it("rolls back shift, cash movement and immutable audit together when SIGKILLed before COMMIT", async () => {
    const tag = randomUUID();
    const accountant = await db().user.create({ data: { role: "ACCOUNTANT", name: "Crash accountant", email: "crash-accountant-" + tag + "@test.invalid", passwordHash: "fixture-only" } });
    const driver = await db().user.create({ data: { role: "DRIVER", name: "Crash driver", email: "crash-driver-" + tag + "@test.invalid", passwordHash: "fixture-only" } });
    const shift = await db().driverShift.create({ data: { driverId: driver.id, currentCashInHand: 42, totalCollectedCash: 42 } });
    const key = randomUUID();
    await startInterruptedWorker(["settlement", shift.id, accountant.id, "42", key], "prepared");
    await waitForRollback(async () => {
      const current = await db().driverShift.findUniqueOrThrow({ where: { id: shift.id } });
      const cashCount = await db().cashTransaction.count({ where: { idempotencyKey: key } });
      const audit = await db().$queryRawUnsafe<{ count: bigint }[]>('SELECT COUNT(*)::bigint AS count FROM "AccountingAudit" WHERE "resourceId" = $1', shift.id);
      return current.status === "OPEN" && current.currentCashInHand.toString() === "42" && cashCount === 0 && Number(audit[0]?.count ?? 0) === 0;
    });
    const final = await db().driverShift.findUniqueOrThrow({ where: { id: shift.id } });
    expect(final.status).toBe("OPEN");
    expect(final.currentCashInHand.toString()).toBe("42");
    expect(await db().cashTransaction.count({ where: { idempotencyKey: key } })).toBe(0);
    const audit = await db().$queryRawUnsafe<{ count: bigint }[]>('SELECT COUNT(*)::bigint AS count FROM "AccountingAudit" WHERE "resourceId" = $1', shift.id);
    expect(Number(audit[0]?.count)).toBe(0);
  }, 30000);

  it("preserves a committed settlement after worker death before response and replays exactly once", async () => {
    const tag = randomUUID();
    const accountant = await db().user.create({ data: { role: "ACCOUNTANT", name: "Replay accountant", email: "replay-accountant-" + tag + "@test.invalid", passwordHash: "fixture-only" } });
    const driver = await db().user.create({ data: { role: "DRIVER", name: "Replay driver", email: "replay-driver-" + tag + "@test.invalid", passwordHash: "fixture-only" } });
    const shift = await db().driverShift.create({ data: { driverId: driver.id, currentCashInHand: 55, totalCollectedCash: 55 } });
    const key = randomUUID();
    await startInterruptedWorker(["settlement", shift.id, accountant.id, "55", key], "committed");
    const durable = await db().driverShift.findUniqueOrThrow({ where: { id: shift.id } });
    expect(durable.status).toBe("ZEROED_OUT");
    expect(durable.currentCashInHand.toString()).toBe("0");
    expect(durable.cashHandedToAccountant.toString()).toBe("55");
    expect(await db().cashTransaction.count({ where: { idempotencyKey: key, type: "CASH_TO_ACCOUNTANT" } })).toBe(1);
    const auditBefore = await db().$queryRawUnsafe<{ count: bigint }[]>('SELECT COUNT(*)::bigint AS count FROM "AccountingAudit" WHERE "resourceId" = $1 AND "action" = \'SHIFT_SETTLED\'', shift.id);
    expect(Number(auditBefore[0]?.count)).toBe(1);

    session.id = accountant.id;
    try {
      const response = await settle(new Request(testRequest("/api/accountant/zero-out-shift"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ shiftId: shift.id, cashHandedToAccountant: 55, idempotencyKey: key }),
      }));
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ ok: true, data: { status: "ZEROED_OUT", replayed: true } });
    } finally {
      session.id = "";
    }
    expect(await db().cashTransaction.count({ where: { idempotencyKey: key, type: "CASH_TO_ACCOUNTANT" } })).toBe(1);
    const auditAfter = await db().$queryRawUnsafe<{ count: bigint }[]>('SELECT COUNT(*)::bigint AS count FROM "AccountingAudit" WHERE "resourceId" = $1 AND "action" = \'SHIFT_SETTLED\'', shift.id);
    expect(Number(auditAfter[0]?.count)).toBe(1);
  }, 30000);
});
