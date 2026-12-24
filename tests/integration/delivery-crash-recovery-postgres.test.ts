import { randomUUID } from "node:crypto";
import { fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { confirmOrderDelivery } from "@/lib/confirm-order-delivery";

const enabled = process.env.RUN_DB_TESTS === "true";
function testDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) {
    throw new Error("Dedicated local PostgreSQL _test database required");
  }
  return url.href;
}
const database = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabase(), max: 8 }) }) : undefined;
const db = () => database!;
const workerPath = fileURLToPath(new URL("./delivery-crash-recovery-worker.ts", import.meta.url));

async function interruptDeliveryWorker(args: string[], committed: boolean) {
  const child: ChildProcess = fork(workerPath, args, {
    execArgv: ["--import", "tsx"],
    stdio: ["ignore", "ignore", "inherit", "ipc"],
    env: { ...process.env, CRASH_DELIVERY_COMMIT: committed ? "true" : "false" },
  });
  const expected = committed ? "committed" : "prepared";
  const message = await new Promise<{ type: string; message?: string }>((resolve, reject) => {
    child.once("message", value => resolve(value as { type: string; message?: string }));
    child.once("error", reject);
    child.once("exit", (code, signal) => reject(new Error("Delivery crash worker exited before checkpoint: " + code + "/" + signal)));
  });
  if (message.type !== expected) {
    child.kill("SIGKILL");
    throw new Error("Delivery worker checkpoint failed: " + (message.message ?? message.type));
  }
  child.kill("SIGKILL");
  await once(child, "exit");
}

async function waitForRollback(orderId: string, key: string) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const [order, cash] = await Promise.all([
      db().order.findUniqueOrThrow({ where: { id: orderId } }),
      db().cashTransaction.count({ where: { idempotencyKey: "delivery:" + key } }),
    ]);
    if (order.status === "LOADED_ON_VEHICLE" && order.deliveredAt === null && cash === 0) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error("PostgreSQL did not roll back the killed delivery transaction within 2 seconds");
}

async function fixture(amount: number) {
  const tag = randomUUID();
  const driver = await db().user.create({ data: { role: "DRIVER", name: "Crash delivery driver", email: "delivery-driver-" + tag + "@test.invalid", passwordHash: "fixture-only" } });
  const retailer = await db().user.create({ data: { role: "RETAILER", name: "Crash delivery retailer", email: "delivery-retailer-" + tag + "@test.invalid", passwordHash: "fixture-only" } });
  const store = await db().retailerStore.create({ data: { ownerId: retailer.id, shopName: "Crash delivery test", city: "Test", zone: "Test" } });
  const shift = await db().driverShift.create({ data: { driverId: driver.id } });
  const order = await db().order.create({ data: {
    retailerId: store.id, shiftId: shift.id, status: "LOADED_ON_VEHICLE",
    subtotalAmount: amount, totalDiscountSaved: 0, totalCashbackEarned: 0,
    redeemedCashback: 0, finalPayableCod: amount,
  } });
  return { driver, shift, order, store };
}

async function verifySingleDelivery(orderId: string, shiftId: string, key: string, amount: number) {
  const [order, shift, movements] = await Promise.all([
    db().order.findUniqueOrThrow({ where: { id: orderId } }),
    db().driverShift.findUniqueOrThrow({ where: { id: shiftId } }),
    db().cashTransaction.findMany({ where: { shiftId, type: "DELIVERY_COLLECTION", idempotencyKey: "delivery:" + key } }),
  ]);
  expect(order.status).toBe("DELIVERED_PAID");
  expect(order.deliveredAt).toBeInstanceOf(Date);
  expect(shift.status).toBe("OPEN");
  expect(shift.totalCollectedCash.toString()).toBe(String(amount));
  expect(shift.currentCashInHand.toString()).toBe(String(amount));
  expect(movements).toHaveLength(1);
  expect(movements[0].amount.toString()).toBe(String(amount));
  expect(movements[0].notes).toBe("order:" + orderId);
}

(enabled ? describe : describe.skip)("delivery collection process-crash recovery / PostgreSQL", () => {
  afterAll(async () => { await database?.$disconnect(); });

  it("rolls back order, shift cash and ledger together before COMMIT, then real delivery retry commits once", async () => {
    const amount = 125.5;
    const { driver, shift, order, store } = await fixture(amount);
    const key = randomUUID();
    await interruptDeliveryWorker([order.id, driver.id, String(amount), key], false);
    await waitForRollback(order.id, key);

    const result = await confirmOrderDelivery({
      orderId: order.id, actorId: driver.id, driverOnly: true,
      paymentMethod: "CASH", amount, idempotencyKey: key,
    });
    expect(result.replayed).toBe(false);
    await verifySingleDelivery(order.id, shift.id, key, amount);
    const conflictingOrder = await db().order.create({ data: { retailerId: store.id, shiftId: shift.id, status: "LOADED_ON_VEHICLE", subtotalAmount: amount, totalDiscountSaved: 0, totalCashbackEarned: 0, redeemedCashback: 0, finalPayableCod: amount } });
    await expect(confirmOrderDelivery({ orderId: conflictingOrder.id, actorId: driver.id, driverOnly: true, paymentMethod: "CASH", amount, idempotencyKey: key })).rejects.toMatchObject({ status: 409, message: "IDEMPOTENCY_KEY_CONFLICT" });
  }, 30000);

  it("preserves committed delivery after worker death before response and replays same key exactly once", async () => {
    const amount = 75;
    const { driver, shift, order } = await fixture(amount);
    const key = randomUUID();
    await interruptDeliveryWorker([order.id, driver.id, String(amount), key], true);
    await verifySingleDelivery(order.id, shift.id, key, amount);

    const replay = await confirmOrderDelivery({
      orderId: order.id, actorId: driver.id, driverOnly: true,
      paymentMethod: "CASH", amount, idempotencyKey: key,
    });
    expect(replay.replayed).toBe(true);
    await verifySingleDelivery(order.id, shift.id, key, amount);
    expect(await db().cashTransaction.count({ where: { shiftId: shift.id, type: "DELIVERY_COLLECTION" } })).toBe(1);
  }, 30000);
});
