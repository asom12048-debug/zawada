import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { cancelOrder } from "@/lib/cancel-order";

const enabled = process.env.RUN_DB_TESTS === "true";
const describeDb = enabled ? describe : describe.skip;
function testDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) throw new Error("Use a dedicated local PostgreSQL _test database");
  return url.href;
}
const database = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabase(), max: 8 }) }) : undefined;

async function fixture(redeemed: number) {
  const db = database!, tag = randomUUID();
  const admin = await db.user.create({ data: { role: "ADMIN", name: "Test admin", email: `a-${tag}@test.invalid`, passwordHash: "fixture-only" } });
  const owner = await db.user.create({ data: { role: "RETAILER", name: "Test retailer", email: `r-${tag}@test.invalid`, passwordHash: "fixture-only" } });
  const store = await db.retailerStore.create({ data: { ownerId: owner.id, shopName: "Test", city: "Test", zone: "Test" } });
  await db.$executeRaw`INSERT INTO "RetailerRewardUnlock" ("retailerId", "amount") VALUES (${store.id}, 0) ON CONFLICT ("retailerId") DO NOTHING`;
  const order = await db.order.create({ data: { idempotencyKey: randomUUID(), retailerId: store.id, subtotalAmount: 10, totalDiscountSaved: 0, totalCashbackEarned: 0, redeemedCashback: redeemed, finalPayableCod: 10 - redeemed } });
  return { db, admin, store, order };
}

describeDb("order cancellation against PostgreSQL", () => {
  afterAll(async () => { await database?.$disconnect(); });

  it("cancels once, refunds reward credit once and records the reason", async () => {
    const { db, admin, store, order } = await fixture(3);
    const input = { orderId: order.id, actorId: admin.id, reason: "Shop asked to cancel" };
    const results = await Promise.all([cancelOrder(db, input), cancelOrder(db, input)]);
    expect(results.sort()).toEqual(["ALREADY_CANCELLED", "CANCELLED"]);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("CANCELLED");
    expect((await db.retailerStore.findUniqueOrThrow({ where: { id: store.id } })).cashbackBalance.toNumber()).toBe(3);
    expect(await db.cashbackLedger.count({ where: { orderId: order.id, type: "REFUNDED" } })).toBe(1);
    const [unlock] = await db.$queryRaw<{ amount: unknown }[]>`SELECT "amount" FROM "RetailerRewardUnlock" WHERE "retailerId" = ${store.id}`;
    expect(Number(unlock.amount)).toBe(3);
    const audit = await db.$queryRaw<{ reason: string }[]>`SELECT "reason" FROM "AdminOrderCorrection" WHERE "orderId" = ${order.id}`;
    expect(audit).toEqual([{ reason: input.reason }]);
  });

  it("does not reinterpret a postponed/closed order as cancelled", async () => {
    const { db, admin, store, order } = await fixture(2);
    await db.order.update({ where: { id: order.id }, data: { status: "POSTPONED_CLOSED" } });
    await expect(cancelOrder(db, { orderId: order.id, actorId: admin.id, reason: "Try to cancel later" })).resolves.toBe("NOT_CANCELLABLE");
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("POSTPONED_CLOSED");
    expect((await db.retailerStore.findUniqueOrThrow({ where: { id: store.id } })).cashbackBalance.toNumber()).toBe(0);
    expect(await db.cashbackLedger.count({ where: { orderId: order.id, type: "REFUNDED" } })).toBe(0);
  });

  it("refuses an order that already has fulfillment", async () => {
    const { db, admin, order } = await fixture(0);
    const warehouse = await db.warehouse.create({ data: { code: randomUUID(), name: "Test", city: "Test" } });
    await db.orderFulfillment.create({ data: { orderId: order.id, warehouseId: warehouse.id, status: "RESERVED" } });
    await expect(cancelOrder(db, { orderId: order.id, actorId: admin.id, reason: "Too late now" })).resolves.toBe("NOT_CANCELLABLE");
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PENDING_PROCUREMENT");
  });
});
