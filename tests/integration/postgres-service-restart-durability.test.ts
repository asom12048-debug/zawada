import { randomUUID } from "node:crypto";
import { execFile, fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const execFileAsync = promisify(execFile);
const enabled = process.env.RUN_DB_SERVICE_RESTART_TESTS === "true";

function testDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) {
    throw new Error("Dedicated local PostgreSQL _test database required");
  }
  return { connectionString: url.href, databaseName: url.pathname.slice(1) };
}

const target = enabled ? testDatabase() : undefined;
const makeDatabase = () => new PrismaClient({ adapter: new PrismaPg({ connectionString: target!.connectionString, max: 8 }) });
let database = enabled ? makeDatabase() : undefined;
const db = () => database!;
const stockWorker = fileURLToPath(new URL("./crash-recovery-worker.ts", import.meta.url));
const deliveryWorker = fileURLToPath(new URL("./delivery-crash-recovery-worker.ts", import.meta.url));

async function startWorker(workerPath: string, args: string[], expected: "prepared" | "committed", commitVariable: string): Promise<ChildProcess> {
  const child = fork(workerPath, args, {
    execArgv: ["--import", "tsx"],
    stdio: ["ignore", "ignore", "inherit", "ipc"],
    env: { ...process.env, [commitVariable]: expected === "committed" ? "true" : "false" },
  });
  let checkpointTimer: NodeJS.Timeout;
  let message: { type: string; message?: string };
  try {
    message = await Promise.race([
      new Promise<{ type: string; message?: string }>((resolve, reject) => {
        child.once("message", value => resolve(value as { type: string; message?: string }));
        child.once("error", reject);
        child.once("exit", (code, signal) => reject(new Error("Fault worker exited before checkpoint: " + code + "/" + signal)));
      }),
      new Promise<never>((_, reject) => { checkpointTimer = setTimeout(() => reject(new Error("Fault worker checkpoint timed out")), 15000); }),
    ]);
  } catch (error) {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    throw error;
  } finally {
    clearTimeout(checkpointTimer!);
  }
  if (message.type !== expected) {
    child.kill("SIGKILL");
    throw new Error("Fault worker checkpoint failed: " + (message.message ?? message.type));
  }
  return child;
}

async function stopWorker(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  let stopTimer: NodeJS.Timeout;
  child.kill("SIGKILL");
  await Promise.race([
    exited,
    new Promise<never>((_, reject) => { stopTimer = setTimeout(() => reject(new Error("Fault worker did not stop after PostgreSQL restart")), 5000); }),
  ]);
  clearTimeout(stopTimer!);
}

async function waitForPostgres() {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      await execFileAsync("pg_isready", ["-h", "127.0.0.1", "-p", "5432", "-U", "postgres", "-d", target!.databaseName], { timeout: 2000 });
      return;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  throw new Error("PostgreSQL did not become ready after service restart");
}

async function restartPostgresAndReconnect() {
  const [before] = await db().$queryRaw<{ startedAt: Date }[]>`SELECT pg_postmaster_start_time() AS "startedAt"`;
  await db().$disconnect();
  await execFileAsync("sudo", ["pg_ctlcluster", "16", "main", "restart"], { timeout: 45000 });
  await waitForPostgres();
  database = makeDatabase();
  await db().$connect();
  const [after] = await db().$queryRaw<{ startedAt: Date }[]>`SELECT pg_postmaster_start_time() AS "startedAt"`;
  expect(after.startedAt.getTime()).toBeGreaterThan(before.startedAt.getTime());
}

async function createDeliveryFixture(amount: number) {
  const tag = randomUUID();
  const driver = await db().user.create({ data: { role: "DRIVER", name: "Restart test driver", email: `restart-driver-${tag}@test.invalid`, passwordHash: "fixture-only" } });
  const retailer = await db().user.create({ data: { role: "RETAILER", name: "Restart test retailer", email: `restart-retailer-${tag}@test.invalid`, passwordHash: "fixture-only" } });
  const store = await db().retailerStore.create({ data: { ownerId: retailer.id, shopName: "Restart durability test", city: "Test", zone: "Test" } });
  const shift = await db().driverShift.create({ data: { driverId: driver.id } });
  const order = await db().order.create({ data: {
    retailerId: store.id, shiftId: shift.id, status: "LOADED_ON_VEHICLE",
    subtotalAmount: amount, totalDiscountSaved: 0, totalCashbackEarned: 0,
    redeemedCashback: 0, finalPayableCod: amount,
  } });
  return { driver, shift, order };
}

(enabled ? describe : describe.skip)("PostgreSQL service restart durability / isolated CI", () => {
  afterAll(async () => { await database?.$disconnect(); });

  it("rolls back an in-flight stock transaction across PostgreSQL service restart", async () => {
    const tag = randomUUID();
    const supplier = await db().supplier.create({ data: { name: tag } });
    const product = await db().product.create({ data: { sku: tag, name: "Restart stock fixture", category: "Test", unitSize: "Unit", supplierId: supplier.id, wholesalePrice: 1 } });
    const warehouse = await db().warehouse.create({ data: { code: tag, name: "Restart warehouse", city: "Test" } });
    const location = await db().warehouseLocation.create({ data: { warehouseId: warehouse.id, code: "RESTART", name: "Restart fixture", type: "STORAGE" } });
    const admin = await db().user.create({ data: { role: "ADMIN", name: "Restart test admin", email: `restart-admin-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const balance = await db().stockBalance.create({ data: { warehouseId: warehouse.id, locationId: location.id, productId: product.id, bucket: "AVAILABLE", quantity: 10 } });
    const key = randomUUID();
    const child = await startWorker(stockWorker, ["stock", balance.id, admin.id, "4", key], "prepared", "CRASH_WORKER_COMMIT");
    try {
      await restartPostgresAndReconnect();
    } finally {
      await stopWorker(child);
    }
    const final = await db().stockBalance.findUniqueOrThrow({ where: { id: balance.id } });
    expect(final.quantity).toBe(10);
    expect(final.version).toBe(balance.version);
    expect(await db().stockMovement.count({ where: { idempotencyKey: key } })).toBe(0);
  }, 60000);

  it("keeps a committed stock balance and its movement durable across PostgreSQL service restart", async () => {\n    const tag = randomUUID();\n    const supplier = await db().supplier.create({ data: { name: tag } });\n    const product = await db().product.create({ data: { sku: tag, name: "Committed restart stock fixture", category: "Test", unitSize: "Unit", supplierId: supplier.id, wholesalePrice: 1 } });\n    const warehouse = await db().warehouse.create({ data: { code: tag, name: "Committed restart warehouse", city: "Test" } });\n    const location = await db().warehouseLocation.create({ data: { warehouseId: warehouse.id, code: "COMMIT", name: "Committed fixture", type: "STORAGE" } });\n    const admin = await db().user.create({ data: { role: "ADMIN", name: "Committed restart admin", email: `committed-admin-${tag}@test.invalid`, passwordHash: "fixture-only" } });\n    const balance = await db().stockBalance.create({ data: { warehouseId: warehouse.id, locationId: location.id, productId: product.id, bucket: "AVAILABLE", quantity: 10 } });\n    const key = randomUUID();\n    const child = await startWorker(stockWorker, ["stock", balance.id, admin.id, "4", key], "committed", "CRASH_WORKER_COMMIT");\n    try {\n      await restartPostgresAndReconnect();\n    } finally {\n      await stopWorker(child);\n    }\n    const [final, movements] = await Promise.all([\n      db().stockBalance.findUniqueOrThrow({ where: { id: balance.id } }),\n      db().stockMovement.findMany({ where: { idempotencyKey: key } }),\n    ]);\n    expect(final.quantity).toBe(6);\n    expect(final.version).toBe(balance.version + 1);\n    expect(movements).toHaveLength(1);\n    expect(movements[0].quantity.toString()).toBe("-4");\n    expect(movements[0].balanceBefore.toString()).toBe("10");\n    expect(movements[0].balanceAfter.toString()).toBe("6");\n  }, 60000);\n\n  it("keeps a committed delivery and its cash ledger durable across PostgreSQL service restart", async () => {
    const amount = 91.25;
    const { driver, shift, order } = await createDeliveryFixture(amount);
    const key = randomUUID();
    const child = await startWorker(deliveryWorker, [order.id, driver.id, String(amount), key], "committed", "CRASH_DELIVERY_COMMIT");
    try {
      await restartPostgresAndReconnect();
    } finally {
      await stopWorker(child);
    }
    const [persistedOrder, persistedShift, cash] = await Promise.all([
      db().order.findUniqueOrThrow({ where: { id: order.id } }),
      db().driverShift.findUniqueOrThrow({ where: { id: shift.id } }),
      db().cashTransaction.findMany({ where: { shiftId: shift.id, type: "DELIVERY_COLLECTION", idempotencyKey: "delivery:" + key } }),
    ]);
    expect(persistedOrder.status).toBe("DELIVERED_PAID");
    expect(persistedOrder.deliveredAt).toBeInstanceOf(Date);
    expect(persistedShift.totalCollectedCash.toString()).toBe(String(amount));
    expect(persistedShift.currentCashInHand.toString()).toBe(String(amount));
    expect(cash).toHaveLength(1);
    expect(cash[0].amount.toString()).toBe(String(amount));
  }, 60000);

  it("keeps committed shift settlement, cash movement and immutable audit durable across PostgreSQL service restart", async () => {
    const tag = randomUUID();
    const accountant = await db().user.create({ data: { role: "ACCOUNTANT", name: "Restart accountant", email: `restart-accountant-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const driver = await db().user.create({ data: { role: "DRIVER", name: "Restart settlement driver", email: `restart-settlement-driver-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const shift = await db().driverShift.create({ data: { driverId: driver.id, currentCashInHand: 63, totalCollectedCash: 63 } });
    const key = randomUUID();
    const child = await startWorker(stockWorker, ["settlement", shift.id, accountant.id, "63", key], "committed", "CRASH_WORKER_COMMIT");
    try {
      await restartPostgresAndReconnect();
    } finally {
      await stopWorker(child);
    }
    const [persistedShift, movements, audit] = await Promise.all([
      db().driverShift.findUniqueOrThrow({ where: { id: shift.id } }),
      db().cashTransaction.findMany({ where: { shiftId: shift.id, idempotencyKey: key, type: "CASH_TO_ACCOUNTANT" } }),
      db().$queryRaw<{ count: bigint }[]>`SELECT COUNT(*)::bigint AS count FROM "AccountingAudit" WHERE "resourceId" = ${shift.id} AND "action" = 'SHIFT_SETTLED'`,
    ]);
    expect(persistedShift.status).toBe("ZEROED_OUT");
    expect(persistedShift.currentCashInHand.toString()).toBe("0");
    expect(persistedShift.cashHandedToAccountant.toString()).toBe("63");
    expect(movements).toHaveLength(1);
    expect(Number(audit[0]?.count ?? 0)).toBe(1);
  }, 60000);
});
