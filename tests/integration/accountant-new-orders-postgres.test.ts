import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

let session: { user: { id: string; role: string } } | null = null;
vi.mock("next-auth", () => ({ getServerSession: async () => session }));
import { loadAccountantNewOrders } from "../../src/lib/accountant-new-orders";
import { financialSales } from "../../src/lib/accounting-report";

const enabled = process.env.RUN_ACCOUNTANT_NEW_ORDERS_DB_TESTS === "true";
const describeDb = enabled ? describe : describe.skip;
function isolatedDatabaseUrl() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) {
    throw new Error("Accountant new-orders tests require an isolated local PostgreSQL _test database");
  }
  return url.href;
}
const db = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: isolatedDatabaseUrl(), max: 8 }) }) : undefined;

describeDb("accountant new orders / real PostgreSQL", () => {
  afterAll(async () => {
    session = null;
    await db?.$disconnect();
  });

  it("shows concurrent new orders across stores with stable pagination, while delivered sales remain separate", async () => {
    const database = db!;
    const tag = randomUUID();
    const ownerA = await database.user.create({ data: { email: `new-orders-owner-a-${tag}@test.invalid`, name: "New orders owner A", role: "RETAILER", passwordHash: "fixture-only" } });
    const ownerB = await database.user.create({ data: { email: `new-orders-owner-b-${tag}@test.invalid`, name: "New orders owner B", role: "RETAILER", passwordHash: "fixture-only" } });
    const accountant = await database.user.create({ data: { email: `new-orders-accountant-${tag}@test.invalid`, name: "New orders accountant", role: "ACCOUNTANT", passwordHash: "fixture-only" } });
    const storeA = await database.retailerStore.create({ data: { ownerId: ownerA.id, shopName: `New Orders Store A ${tag}`, city: "Test", zone: "Test" } });
    const storeB = await database.retailerStore.create({ data: { ownerId: ownerB.id, shopName: `New Orders Store B ${tag}`, city: "Test", zone: "Test" } });
    const base = Date.now() - 60_000;
    const createOrder = (index: number, status: "PENDING_PROCUREMENT" | "LOADED_ON_VEHICLE" | "DELIVERED_CREDIT" | "DELIVERED_PAID" | "POSTPONED_CLOSED" | "CANCELLED") =>
      database.order.create({ data: {
        retailerId: index % 2 === 0 ? storeA.id : storeB.id,
        status,
        createdAt: new Date(base + index * 1_000),
        deliveredAt: status === "DELIVERED_CREDIT" || status === "DELIVERED_PAID" ? new Date(base + index * 1_000) : null,
        subtotalAmount: 100 + index, totalDiscountSaved: 0, totalCashbackEarned: 0, redeemedCashback: 0, finalPayableCod: 100 + index,
      } });
    const created: Array<{ id: string; status: string }> = [];
    try {
      const initial = await Promise.all(Array.from({ length: 29 }, (_, index) => createOrder(index, "PENDING_PROCUREMENT")));
      created.push(...initial);
      const loaded = await createOrder(29, "LOADED_ON_VEHICLE");
      created.push(loaded);
      const deliveredCredit = await createOrder(30, "DELIVERED_CREDIT");
      const deliveredPaid = await createOrder(31, "DELIVERED_PAID");
      const postponed = await createOrder(32, "POSTPONED_CLOSED");
      const cancelled = await createOrder(33, "CANCELLED");

      session = { user: { id: accountant.id, role: "ACCOUNTANT" } };
      const concurrent = await Promise.all(Array.from({ length: 8 }, (_, index) => createOrder(40 + index, "PENDING_PROCUREMENT")));
      created.push(...concurrent);

      const first = await loadAccountantNewOrders("1");
      const second = await loadAccountantNewOrders("2");
      expect(first.page).toBe(1);
      expect(first.rows).toHaveLength(25);
      expect(first.hasNext).toBe(true);
      expect(second.page).toBe(2);
      expect(second.rows).toHaveLength(13);
      expect(second.hasNext).toBe(false);

      const allRows = [...first.rows, ...second.rows];
      const expectedIds = new Set(created.map(order => order.id));
      expect(allRows.map(order => order.id).sort()).toEqual([...expectedIds].sort());
      expect(allRows.every(order => order.status === "PENDING_PROCUREMENT" || order.status === "LOADED_ON_VEHICLE")).toBe(true);
      expect(allRows.some(order => order.retailer.shopName === storeA.shopName)).toBe(true);
      expect(allRows.some(order => order.retailer.shopName === storeB.shopName)).toBe(true);
      for (const row of allRows) {
        expect(Object.keys(row).sort()).toEqual(["createdAt", "finalPayableCod", "id", "retailer", "status"]);
        expect(Object.keys(row.retailer)).toEqual(["shopName"]);
      }
      for (let index = 1; index < allRows.length; index += 1) {
        const previous = allRows[index - 1];
        const current = allRows[index];
        expect(previous.createdAt.getTime()).toBeGreaterThanOrEqual(current.createdAt.getTime());
        if (previous.createdAt.getTime() === current.createdAt.getTime()) expect(previous.id.localeCompare(current.id)).toBeGreaterThanOrEqual(0);
      }

      const delivered = await financialSales("30", "1", "screen", new Date());
      expect(delivered.rows.map(order => order.id).sort()).toEqual([deliveredCredit.id, deliveredPaid.id].sort());
      expect(delivered.rows.map(order => order.id)).not.toContain(loaded.id);
      expect(delivered.rows.map(order => order.id)).not.toContain(postponed.id);
      expect(delivered.rows.map(order => order.id)).not.toContain(cancelled.id);
    } finally {
      session = null;
      await database.order.deleteMany({ where: { retailerId: { in: [storeA.id, storeB.id] } } });
      await database.retailerStore.deleteMany({ where: { id: { in: [storeA.id, storeB.id] } } });
      await database.user.deleteMany({ where: { id: { in: [ownerA.id, ownerB.id, accountant.id] } } });
    }
  }, 30_000);

  it("rejects unauthenticated and retailer sessions before querying the new-orders service", async () => {
    session = null;
    await expect(loadAccountantNewOrders("1")).rejects.toMatchObject({ status: 401 });
    session = { user: { id: "nonexistent-retailer", role: "RETAILER" } };
    await expect(loadAccountantNewOrders("1")).rejects.toMatchObject({ status: 403 });
  });
});
