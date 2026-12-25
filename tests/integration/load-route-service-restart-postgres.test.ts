import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterAll, describe, expect, it, vi } from "vitest";
import { PrismaClient, type Prisma } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const authState = vi.hoisted(() => ({ userId: "" }));
const loadState = vi.hoisted(() => ({
  routeDatabase: undefined as unknown,
  pause: false,
  onPaused: undefined as (() => void) | undefined,
  release: undefined as (() => void) | undefined,
}));

vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: authState.userId, role: "ADMIN" } }) }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: (work: (tx: Prisma.TransactionClient) => Promise<unknown>, options?: { isolationLevel?: Prisma.TransactionIsolationLevel }) => {
      const client = loadState.routeDatabase as PrismaClient | undefined;
      if (!client) throw new Error("LOAD route test database is not initialized");
      return client.$transaction(async (tx: Prisma.TransactionClient) => {
      if (!loadState.pause) return work(tx);
      const pausedTx = new Proxy(tx, {
        get(target, key, receiver) {
          const delegate = Reflect.get(target, key, receiver);
          if (key !== "stockMovement") return delegate;
          return new Proxy(delegate, {
            get(model, operation, modelReceiver) {
              const original = Reflect.get(model, operation, modelReceiver);
              if (operation !== "createMany") return original;
              return async (...args: unknown[]) => {
                await Reflect.apply(original as (...values: unknown[]) => unknown, model, args);
                await new Promise<void>(resolve => {
                  loadState.release = resolve;
                  loadState.onPaused?.();
                });
                throw new Error("injected PostgreSQL restart after production LOAD movement write");
              };
            },
          });
        },
      });
      return work(pausedTx);
      }, options);
    },
  },
}));

import { POST as reserve } from "@/app/api/admin/warehouse/orders/[orderId]/reserve/route";
import { POST as pick } from "@/app/api/admin/warehouse/orders/[orderId]/pick/route";
import { POST as load } from "@/app/api/admin/warehouse/orders/[orderId]/load/route";

const execFileAsync = promisify(execFile);
const enabled = process.env.RUN_DB_SERVICE_RESTART_TESTS === "true";

function databaseTarget() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) {
    throw new Error("Dedicated local PostgreSQL _test database required");
  }
  return { connectionString: url.href, databaseName: url.pathname.slice(1) };
}

const target = enabled ? databaseTarget() : undefined;
const makeClient = () => new PrismaClient({ adapter: new PrismaPg({ connectionString: target!.connectionString, max: 10 }) });
let database = enabled ? makeClient() : undefined;
let routeDatabase: PrismaClient | undefined;
const db = () => database!;

function releaseLoadTransaction() {
  const release = loadState.release as (() => void) | undefined;
  release?.();
}

function handleExpectedPostgresRestartError(error: Error) {
  const code = (error as Error & { code?: string }).code;
  if (code === "57P01" || error.message.includes("terminating connection due to administrator command")) return;
  throw error;
}
if (enabled) process.on("uncaughtException", handleExpectedPostgresRestartError);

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
  database = makeClient();
  await db().$connect();
  const [after] = await db().$queryRaw<{ startedAt: Date }[]>`SELECT pg_postmaster_start_time() AS "startedAt"`;
  expect(after.startedAt.getTime()).toBeGreaterThan(before.startedAt.getTime());
}

function call(handler: typeof reserve, orderId: string, body: object) {
  return handler(new Request("http://localhost/api/admin/warehouse/orders/" + orderId + "/action", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }), { params: Promise.resolve({ orderId }) });
}

(enabled ? describe : describe.skip)("Production LOAD route transaction interrupted by PostgreSQL service restart", () => {
  afterAll(async () => {
    if (enabled) process.off("uncaughtException", handleExpectedPostgresRestartError);
    await routeDatabase?.$disconnect().catch(() => undefined);
    await database?.$disconnect();
  });

  it("rolls back a real LOAD route, then retries the same idempotency key exactly once", async () => {
    const oldFlag = process.env.ORDERS_UNIFIED_RESERVATION_ENABLED;
    process.env.ORDERS_UNIFIED_RESERVATION_ENABLED = "true";
    const tag = randomUUID();
    const admin = await db().user.create({ data: { role: "ADMIN", name: "Restart load admin", email: `restart-load-admin-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const driver = await db().user.create({ data: { role: "DRIVER", name: "Restart load driver", email: `restart-load-driver-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const retailer = await db().user.create({ data: { role: "RETAILER", name: "Restart load retailer", email: `restart-load-retailer-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const store = await db().retailerStore.create({ data: { ownerId: retailer.id, shopName: "Restart load fixture", city: "Test", zone: "Test" } });
    const supplier = await db().supplier.create({ data: { name: tag } });
    const product = await db().product.create({ data: { sku: tag, name: "Restart load product", category: "Test", unitSize: "Unit", supplierId: supplier.id, wholesalePrice: 1 } });
    const warehouse = await db().warehouse.create({ data: { code: tag, name: "Restart load warehouse", city: "Test" } });
    const location = await db().warehouseLocation.create({ data: { warehouseId: warehouse.id, code: "PICK", name: "Pick", type: "PICKING" } });
    await db().stockBalance.create({ data: { warehouseId: warehouse.id, locationId: location.id, productId: product.id, bucket: "AVAILABLE", quantity: 5 } });
    const order = await db().order.create({ data: {
      idempotencyKey: randomUUID(), retailerId: store.id, subtotalAmount: 4, totalDiscountSaved: 0,
      totalCashbackEarned: 0, redeemedCashback: 0, finalPayableCod: 4,
      items: { create: { productId: product.id, quantity: 4, unitWholesalePrice: 1, appliedDiscountPct: 0, unitNetPrice: 1, cashbackPct: 0, earnedCashbackAmount: 0 } },
    } });
    const keys = { reserve: randomUUID(), pick: randomUUID(), load: randomUUID() };
    authState.userId = admin.id;
    routeDatabase = makeClient();
    loadState.routeDatabase = routeDatabase;
    try {
      expect((await call(reserve, order.id, { warehouseId: warehouse.id, idempotencyKey: keys.reserve })).status).toBe(200);
      expect((await call(pick, order.id, { warehouseId: warehouse.id, idempotencyKey: keys.pick })).status).toBe(200);
      expect((await db().orderFulfillment.findUniqueOrThrow({ where: { orderId: order.id } })).status).toBe("PICKED");

      let signalPrepared!: () => void;
      const prepared = new Promise<void>(resolve => { signalPrepared = resolve; });
      loadState.pause = true;
      loadState.onPaused = signalPrepared;
      loadState.release = undefined;
      const interrupted = call(load, order.id, { warehouseId: warehouse.id, driverId: driver.id, idempotencyKey: keys.load });
      await prepared;
      await restartPostgresAndReconnect();
      loadState.pause = false;
      releaseLoadTransaction();
      let responseTimer: NodeJS.Timeout;
      const failedResponse = await Promise.race([
        interrupted,
        new Promise<never>((_, reject) => { responseTimer = setTimeout(() => reject(new Error("Interrupted LOAD request did not settle after PostgreSQL restart")), 20000); }),
      ]);
      clearTimeout(responseTimer!);
      expect(failedResponse.status).not.toBe(200);
      loadState.onPaused = undefined;
      loadState.release = undefined;
      await routeDatabase?.$disconnect().catch(() => undefined);
      routeDatabase = makeClient();
      loadState.routeDatabase = routeDatabase;

      const [rolledBackFulfillment, runsAfterRollback, stopsAfterRollback, movementsAfterRollback, balancesAfterRollback] = await Promise.all([
        db().orderFulfillment.findUniqueOrThrow({ where: { orderId: order.id } }),
        db().deliveryRun.count({ where: { warehouseId: warehouse.id } }),
        db().deliveryStop.count({ where: { orderId: order.id } }),
        db().stockMovement.count({ where: { warehouseId: warehouse.id, type: "LOAD" } }),
        db().stockBalance.findMany({ where: { warehouseId: warehouse.id }, select: { bucket: true, quantity: true } }),
      ]);
      expect(rolledBackFulfillment.status).toBe("PICKED");
      expect(runsAfterRollback).toBe(0);
      expect(stopsAfterRollback).toBe(0);
      expect(movementsAfterRollback).toBe(0);
      expect(balancesAfterRollback.find(row => row.bucket === "AVAILABLE")?.quantity).toBe(1);
      expect(balancesAfterRollback.find(row => row.bucket === "RESERVED")?.quantity ?? 0).toBe(0);
      expect(balancesAfterRollback.find(row => row.bucket === "PICKED")?.quantity).toBe(4);
      expect(balancesAfterRollback.find(row => row.bucket === "LOADED")?.quantity ?? 0).toBe(0);

      // The LOAD transaction commits, but deliberately discard its HTTP response
      // to model a transport/worker response loss after the durable commit.
      await call(load, order.id, { warehouseId: warehouse.id, driverId: driver.id, idempotencyKey: keys.load });
      expect((await db().orderFulfillment.findUniqueOrThrow({ where: { orderId: order.id } })).status).toBe("LOADED");
      expect(await db().deliveryRun.count({ where: { warehouseId: warehouse.id } })).toBe(1);

      const replay = await call(load, order.id, { warehouseId: warehouse.id, driverId: driver.id, idempotencyKey: keys.load });
      expect(replay.status).toBe(200);
      const replayBody = await replay.json() as { data?: { replayed?: boolean } };
      expect(replayBody.data?.replayed).toBe(true);
      const [loadedFulfillment, runs, stops, items, movements, balances] = await Promise.all([
        db().orderFulfillment.findUniqueOrThrow({ where: { orderId: order.id } }),
        db().deliveryRun.count({ where: { warehouseId: warehouse.id } }),
        db().deliveryStop.count({ where: { orderId: order.id } }),
        db().deliveryItem.count({ where: { stop: { orderId: order.id } } }),
        db().stockMovement.findMany({ where: { warehouseId: warehouse.id, type: "LOAD" } }),
        db().stockBalance.findMany({ where: { warehouseId: warehouse.id }, select: { bucket: true, quantity: true } }),
      ]);
      expect(loadedFulfillment.status).toBe("LOADED");
      expect(runs).toBe(1);
      expect(stops).toBe(1);
      expect(items).toBe(1);
      expect(movements).toHaveLength(2);
      expect(movements.reduce((sum, row) => sum + row.quantity, 0)).toBe(0);
      expect(balances.find(row => row.bucket === "AVAILABLE")?.quantity).toBe(1);
      expect(balances.find(row => row.bucket === "RESERVED")?.quantity ?? 0).toBe(0);
      expect(balances.find(row => row.bucket === "PICKED")?.quantity ?? 0).toBe(0);
      expect(balances.find(row => row.bucket === "LOADED")?.quantity).toBe(4);
    } finally {
      loadState.pause = false;
      loadState.onPaused = undefined;
      releaseLoadTransaction();
      loadState.release = undefined;
      await routeDatabase?.$disconnect().catch(() => undefined);
      await db().$executeRaw`DELETE FROM "ReservationIdempotency" WHERE "orderId" = ${order.id}`;
      await db().stockMovement.deleteMany({ where: { warehouseId: warehouse.id } });
      await db().deliveryItem.deleteMany({ where: { stop: { orderId: order.id } } });
      await db().deliveryStop.deleteMany({ where: { orderId: order.id } });
      await db().deliveryRun.deleteMany({ where: { warehouseId: warehouse.id } });
      await db().fulfillmentAllocation.deleteMany({ where: { fulfillment: { orderId: order.id } } });
      await db().orderFulfillment.deleteMany({ where: { orderId: order.id } });
      await db().orderItem.deleteMany({ where: { orderId: order.id } });
      await db().order.delete({ where: { id: order.id } });
      await db().stockBalance.deleteMany({ where: { warehouseId: warehouse.id } });
      await db().warehouseLocation.deleteMany({ where: { warehouseId: warehouse.id } });
      await db().warehouse.delete({ where: { id: warehouse.id } });
      await db().product.delete({ where: { id: product.id } });
      await db().supplier.delete({ where: { id: supplier.id } });
      await db().retailerStore.delete({ where: { id: store.id } });
      await db().user.deleteMany({ where: { id: { in: [admin.id, driver.id, retailer.id] } } });
      authState.userId = "";
      if (oldFlag === undefined) delete process.env.ORDERS_UNIFIED_RESERVATION_ENABLED; else process.env.ORDERS_UNIFIED_RESERVATION_ENABLED = oldFlag;
    }
  }, 120000);
});
