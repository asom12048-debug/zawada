import { randomUUID } from "node:crypto";
import { execFile, fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient, type Prisma } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { reserveOrderUnified } from "@/modules/inventory/application/unified-reservation";
import { createPrismaUnifiedTransactionRunner } from "@/modules/inventory/infrastructure/prisma-unified-transaction-runner";
import { PrismaIdempotentOrdersReservationAdapter } from "@/modules/inventory/infrastructure/prisma-idempotent-orders-reservation-adapter";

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
const reservationWorker = fileURLToPath(new URL("./unified-reservation-service-restart-worker.ts", import.meta.url));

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

async function waitForWorkerMessage(child: ChildProcess, expected: string) {
  let timer: NodeJS.Timeout;
  const message = await Promise.race([
    new Promise<{ type: string; message?: string }>((resolve, reject) => {
      child.once("message", value => resolve(value as { type: string; message?: string }));
      child.once("error", reject);
      child.once("exit", (code, signal) => reject(new Error("Reservation worker exited before " + expected + ": " + code + "/" + signal)));
    }),
    new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Reservation worker timed out waiting for " + expected)), 15000); }),
  ]);
  clearTimeout(timer!);
  expect(message.type).toBe(expected);
  return message;
}

async function continueWorkerAfterRestart(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null || !child.connected) return { type: "exited" as const };
  const exited = once(child, "exit").then(() => ({ type: "exited" as const }));
  child.send("continue");
  const failed = waitForWorkerMessage(child, "failed").then(() => ({ type: "failed" as const }));
  return await Promise.race([exited, failed]);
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

  async function createReservationFixture() {
    const tag = randomUUID();
    const actor = await db().user.create({ data: { role: "ADMIN", name: "Restart reservation admin", email: `restart-reserve-admin-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const retailer = await db().user.create({ data: { role: "RETAILER", name: "Restart reservation retailer", email: `restart-reserve-retailer-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const store = await db().retailerStore.create({ data: { ownerId: retailer.id, shopName: "Restart reservation fixture", city: "Test", zone: "Test" } });
    const supplier = await db().supplier.create({ data: { name: tag } });
    const product = await db().product.create({ data: { sku: tag, name: "Restart reservation product", category: "Test", unitSize: "Unit", supplierId: supplier.id, wholesalePrice: 1 } });
    const warehouse = await db().warehouse.create({ data: { code: tag, name: "Restart reservation warehouse", city: "Test" } });
    const location = await db().warehouseLocation.create({ data: { warehouseId: warehouse.id, code: "PICK", name: "Restart reservation pick", type: "PICKING" } });
    const balance = await db().stockBalance.create({ data: { warehouseId: warehouse.id, locationId: location.id, productId: product.id, bucket: "AVAILABLE", quantity: 5 } });
    const order = await db().order.create({ data: {
      idempotencyKey: randomUUID(), retailerId: store.id,
      subtotalAmount: 4, totalDiscountSaved: 0, totalCashbackEarned: 0, redeemedCashback: 0, finalPayableCod: 4,
      items: { create: { productId: product.id, quantity: 4, unitWholesalePrice: 1, appliedDiscountPct: 0, unitNetPrice: 1, cashbackPct: 0, earnedCashbackAmount: 0 } },
    } });
    return { actor, retailer, store, supplier, product, warehouse, location, balance, order };
  }

  async function cleanupReservationFixture(fixture: Awaited<ReturnType<typeof createReservationFixture>>) {
    await db().$executeRaw`DELETE FROM "ReservationIdempotency" WHERE "orderId" = ${fixture.order.id}`;
    await db().stockMovement.deleteMany({ where: { warehouseId: fixture.warehouse.id } });
    await db().fulfillmentAllocation.deleteMany({ where: { fulfillment: { orderId: fixture.order.id } } });
    await db().orderFulfillment.deleteMany({ where: { orderId: fixture.order.id } });
    await db().orderItem.deleteMany({ where: { orderId: fixture.order.id } });
    await db().order.delete({ where: { id: fixture.order.id } });
    await db().stockBalance.deleteMany({ where: { warehouseId: fixture.warehouse.id } });
    await db().warehouseLocation.deleteMany({ where: { warehouseId: fixture.warehouse.id } });
    await db().warehouse.delete({ where: { id: fixture.warehouse.id } });
    await db().product.delete({ where: { id: fixture.product.id } });
    await db().supplier.delete({ where: { id: fixture.supplier.id } });
    await db().retailerStore.delete({ where: { id: fixture.store.id } });
    await db().user.deleteMany({ where: { id: { in: [fixture.actor.id, fixture.retailer.id] } } });
  }

  it("rolls back the real unified reservation transaction when PostgreSQL restarts after its final movement write", async () => {
    const fixture = await createReservationFixture();
    const key = randomUUID();
    let child: ChildProcess | undefined;
    try {
      child = await startWorker(reservationWorker, [fixture.order.id, fixture.warehouse.id, fixture.actor.id, key], "prepared", "RESERVATION_CRASH_COMMIT");
      await restartPostgresAndReconnect();
      const outcome = await continueWorkerAfterRestart(child);
      expect(["failed", "exited"]).toContain(outcome.type);
      const [fulfillments, identities, allocations, movements, balances] = await Promise.all([
        db().orderFulfillment.count({ where: { orderId: fixture.order.id } }),
        db().$queryRaw<{ count: bigint }[]>`SELECT COUNT(*)::bigint AS count FROM "ReservationIdempotency" WHERE "orderId" = ${fixture.order.id}`,
        db().fulfillmentAllocation.count({ where: { fulfillment: { orderId: fixture.order.id } } }),
        db().stockMovement.count({ where: { warehouseId: fixture.warehouse.id } }),
        db().stockBalance.findMany({ where: { warehouseId: fixture.warehouse.id }, select: { bucket: true, quantity: true, version: true } }),
      ]);
      expect(fulfillments).toBe(0);
      expect(Number(identities[0]?.count ?? 0)).toBe(0);
      expect(allocations).toBe(0);
      expect(movements).toBe(0);
      expect(balances).toEqual([{ bucket: "AVAILABLE", quantity: 5, version: 0 }]);
    } finally {
      if (child) await stopWorker(child);
      await cleanupReservationFixture(fixture);
    }
  }, 90000);

  it("preserves the real unified reservation identity, allocations, balances and movements after PostgreSQL restart", async () => {
    const fixture = await createReservationFixture();
    const key = randomUUID();
    let child: ChildProcess | undefined;
    try {
      child = await startWorker(reservationWorker, [fixture.order.id, fixture.warehouse.id, fixture.actor.id, key], "committed", "RESERVATION_CRASH_COMMIT");
      await restartPostgresAndReconnect();
      await stopWorker(child);
      child = undefined;
      const runner = createPrismaUnifiedTransactionRunner<Prisma.TransactionClient>(db(), tx => new PrismaIdempotentOrdersReservationAdapter(tx));
      const replay = await reserveOrderUnified({ orderId: fixture.order.id, warehouseId: fixture.warehouse.id, actorId: fixture.actor.id, idempotencyKey: key }, runner);
      expect(replay.status).toBe("already_reserved");
      const [identity, fulfillment, allocations, movements, balances] = await Promise.all([
        db().$queryRaw<{ count: bigint; fulfillmentId: string }[]>`SELECT COUNT(*)::bigint AS count, MIN("fulfillmentId") AS "fulfillmentId" FROM "ReservationIdempotency" WHERE "orderId" = ${fixture.order.id}`,
        db().orderFulfillment.findUniqueOrThrow({ where: { orderId: fixture.order.id } }),
        db().fulfillmentAllocation.findMany({ where: { fulfillment: { orderId: fixture.order.id } } }),
        db().stockMovement.findMany({ where: { warehouseId: fixture.warehouse.id, type: "RESERVATION" } }),
        db().stockBalance.findMany({ where: { warehouseId: fixture.warehouse.id }, select: { bucket: true, quantity: true } }),
      ]);
      expect(Number(identity[0]?.count ?? 0)).toBe(1);
      expect(identity[0].fulfillmentId).toBe(fulfillment.id);
      expect(fulfillment.status).toBe("RESERVED");
      expect(allocations).toHaveLength(1);
      expect(movements).toHaveLength(2);
      expect(movements.reduce((sum, row) => sum + row.quantity, 0)).toBe(0);
      expect(balances.find(row => row.bucket === "AVAILABLE")?.quantity).toBe(1);
      expect(balances.find(row => row.bucket === "RESERVED")?.quantity).toBe(4);
    } finally {
      if (child) await stopWorker(child);
      await cleanupReservationFixture(fixture);
    }
  }, 90000);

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

  it("keeps a committed stock balance and its movement durable across PostgreSQL service restart", async () => {
    const tag = randomUUID();
    const supplier = await db().supplier.create({ data: { name: tag } });
    const product = await db().product.create({ data: { sku: tag, name: "Committed restart stock fixture", category: "Test", unitSize: "Unit", supplierId: supplier.id, wholesalePrice: 1 } });
    const warehouse = await db().warehouse.create({ data: { code: tag, name: "Committed restart warehouse", city: "Test" } });
    const location = await db().warehouseLocation.create({ data: { warehouseId: warehouse.id, code: "COMMIT", name: "Committed fixture", type: "STORAGE" } });
    const admin = await db().user.create({ data: { role: "ADMIN", name: "Committed restart admin", email: `committed-admin-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const balance = await db().stockBalance.create({ data: { warehouseId: warehouse.id, locationId: location.id, productId: product.id, bucket: "AVAILABLE", quantity: 10 } });
    const key = randomUUID();
    const child = await startWorker(stockWorker, ["stock", balance.id, admin.id, "4", key], "committed", "CRASH_WORKER_COMMIT");
    try {
      await restartPostgresAndReconnect();
    } finally {
      await stopWorker(child);
    }
    const [final, movements] = await Promise.all([
      db().stockBalance.findUniqueOrThrow({ where: { id: balance.id } }),
      db().stockMovement.findMany({ where: { idempotencyKey: key } }),
    ]);
    expect(final.quantity).toBe(6);
    expect(final.version).toBe(balance.version + 1);
    expect(movements).toHaveLength(1);
    expect(movements[0].quantity.toString()).toBe("-4");
    expect(movements[0].balanceBefore.toString()).toBe("10");
    expect(movements[0].balanceAfter.toString()).toBe("6");
  }, 60000);

  it("keeps a committed delivery and its cash ledger durable across PostgreSQL service restart", async () => {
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
