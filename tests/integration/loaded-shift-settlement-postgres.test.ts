import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { Prisma, PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { testRequest } from "../helpers/test-request";
import { confirmOrderDelivery } from "../../src/lib/confirm-order-delivery";
import { POST } from "../../src/app/api/accountant/zero-out-shift/route";

const session = vi.hoisted(() => ({ id: "", role: "ACCOUNTANT" as const }));
vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: session }) }));
vi.mock("@/lib/security-audit", () => ({ securityAudit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>, options?: { isolationLevel?: Prisma.TransactionIsolationLevel }) => database!.$transaction(fn, options) } }));

const enabled = process.env.RUN_DB_TESTS === "true";
function testDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) throw new Error("Dedicated local PostgreSQL _test database required");
  return url.href;
}
const database = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabase(), max: 4 }) }) : undefined;

(enabled ? describe : describe.skip)("settling a shift with loaded orders", () => {
  afterAll(async () => { await database?.$disconnect(); });

  it("blocks early closure, then settles collected cash once and safely replays", async () => {
    const db = database!;
    const tag = randomUUID();
    const createUser = (role: "ACCOUNTANT" | "DRIVER" | "RETAILER") => db.user.create({ data: { role, name: `${role} test`, email: `${role}-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const [accountant, driver, retailer] = await Promise.all([createUser("ACCOUNTANT"), createUser("DRIVER"), createUser("RETAILER")]);
    session.id = accountant.id;
    const store = await db.retailerStore.create({ data: { ownerId: retailer.id, shopName: "Settlement test", city: "Test", zone: "Test" } });
    const shift = await db.driverShift.create({ data: { driverId: driver.id } });
    const amounts = [80, 90];
    const orders = await Promise.all(amounts.map(amount => db.order.create({ data: { retailerId: store.id, shiftId: shift.id, status: "LOADED_ON_VEHICLE", subtotalAmount: amount, totalDiscountSaved: 0, totalCashbackEarned: 0, redeemedCashback: 0, finalPayableCod: amount } })));
    const settle = (amount: number, idempotencyKey = randomUUID()) => POST(new Request(testRequest("/api/accountant/zero-out-shift"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ shiftId: shift.id, cashHandedToAccountant: amount, idempotencyKey }) }));

    const early = await settle(0);
    expect(early.status).toBe(409);
    expect(await early.text()).toContain("SHIFT_HAS_LOADED_ORDERS");
    expect(await db.driverShift.findUniqueOrThrow({ where: { id: shift.id } })).toMatchObject({ status: "OPEN", closedAt: null });

    await Promise.all(orders.map((order, index) => confirmOrderDelivery({ orderId: order.id, actorId: driver.id, driverOnly: true, paymentMethod: "CASH", amount: amounts[index], idempotencyKey: randomUUID() })));
    expect((await settle(169)).status).toBe(409);

    const key = randomUUID();
    const first = await settle(170, key);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ data: { replayed: false } });
    const replay = await settle(170, key);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ data: { replayed: true } });

    expect(await db.cashTransaction.count({ where: { shiftId: shift.id, type: "DELIVERY_COLLECTION" } })).toBe(2);
    const movements = await db.cashTransaction.findMany({ where: { shiftId: shift.id, type: "CASH_TO_ACCOUNTANT" } });
    expect(movements).toHaveLength(1);
    expect(movements[0].amount.toString()).toBe("170");
    const [audit] = await db.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*)::bigint AS count FROM "AccountingAudit" WHERE "action" = 'SHIFT_SETTLED' AND "resourceId" = ${shift.id}`;
    expect(Number(audit.count)).toBe(1);
    const final = await db.driverShift.findUniqueOrThrow({ where: { id: shift.id } });
    expect(final.status).toBe("ZEROED_OUT");
    expect(final.currentCashInHand.toString()).toBe("0");
    expect(final.totalCollectedCash.toString()).toBe("170");
  }, 30000);
});
