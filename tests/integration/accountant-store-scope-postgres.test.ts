import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type UserRole } from "@/generated/prisma/client";

const identity = vi.hoisted(() => ({ id: "", role: "ACCOUNTANT" as UserRole }));
const dbState = vi.hoisted(() => ({ client: null as PrismaClient | null }));
vi.mock("@/lib/authorize", () => {
  class TestHttpError extends Error {
    constructor(public status: number, message: string) { super(message); }
  }
  return {
    HttpError: TestHttpError,
    requireRole: async (roles: UserRole[]) => {
      if (!identity.id || !roles.includes(identity.role)) throw new TestHttpError(403, "FORBIDDEN");
      return { user: { id: identity.id, role: identity.role } };
    },
  };
});
vi.mock("@/lib/prisma", () => ({
  prisma: new Proxy({}, {
    get(_target, key) {
      if (!dbState.client) throw new Error("Accountant scope PostgreSQL database is not initialized");
      const value = Reflect.get(dbState.client, key, dbState.client);
      return typeof value === "function" ? value.bind(dbState.client) : value;
    },
  }),
}));

import { loadAccountantNewOrders } from "@/lib/accountant-new-orders";
import { loadAccountingControl } from "@/lib/accounting-control";
import { listReceivables, receivableDetails, recordReceivablePayment } from "@/lib/accounting-receivables";
import { exportAccountStatement } from "@/lib/accounting-statement";
import { financialSales } from "@/lib/accounting-report";

const enabled = process.env.RUN_DB_TESTS === "true";
function testDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) {
    throw new Error("Dedicated local PostgreSQL _test database required");
  }
  return url.href;
}
const database = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabase(), max: 8 }) }) : null;
dbState.client = database;

(enabled ? describe : describe.skip)("accountant store-level authorization / PostgreSQL", () => {
  afterAll(async () => { identity.id = ""; await database?.$disconnect(); });

  it("isolates each accountant's reports, new orders, statements and payment writes; ADMIN remains global", async () => {
    const db = database!;
    const tag = randomUUID();
    const user = (role: UserRole, name: string) => db.user.create({
      data: { role, name, email: `${name}-${tag}@test.invalid`, passwordHash: "fixture-only" },
    });
    const [admin, accountantA, accountantB, retailerA, retailerB] = await Promise.all([
      user("ADMIN", "admin"),
      user("ACCOUNTANT", "accountant-a"),
      user("ACCOUNTANT", "accountant-b"),
      user("RETAILER", "retailer-a"),
      user("RETAILER", "retailer-b"),
    ]);
    const [storeA, storeB] = await Promise.all([
      db.retailerStore.create({ data: { ownerId: retailerA.id, shopName: `Scoped A ${tag}`, city: "Test", zone: "A" } }),
      db.retailerStore.create({ data: { ownerId: retailerB.id, shopName: `Scoped B ${tag}`, city: "Test", zone: "B" } }),
    ]);
    const deliveredAt = new Date();
    const order = (retailerId: string, status: "PENDING_PROCUREMENT" | "DELIVERED_CREDIT", amount: number) =>
      db.order.create({
        data: {
          retailerId, status, deliveredAt: status === "DELIVERED_CREDIT" ? deliveredAt : null,
          subtotalAmount: amount, totalDiscountSaved: 0, totalCashbackEarned: 0,
          redeemedCashback: 0, finalPayableCod: amount,
        },
      });
    const [pendingA, pendingB, creditA, creditB] = await Promise.all([
      order(storeA.id, "PENDING_PROCUREMENT", 11),
      order(storeB.id, "PENDING_PROCUREMENT", 12),
      order(storeA.id, "DELIVERED_CREDIT", 100),
      order(storeB.id, "DELIVERED_CREDIT", 200),
    ]);
    await db.accountantStoreAccess.createMany({ data: [
      { accountantId: accountantA.id, retailerStoreId: storeA.id },
      { accountantId: accountantB.id, retailerStoreId: storeB.id },
    ] });

    const as = (actor: { id: string; role: UserRole }) => { identity.id = actor.id; identity.role = actor.role; };
    const from = deliveredAt.toISOString().slice(0, 10);
    const to = from;

    try {
      as(accountantA);
      const newA = await loadAccountantNewOrders("1");
      expect(newA.rows.map(row => row.id)).toEqual([pendingA.id]);
      expect(newA.rows.some(row => row.id === pendingB.id)).toBe(false);

      const salesA = await financialSales("30", "1", "screen", deliveredAt);
      expect(salesA.rows.map(row => row.id)).toEqual([creditA.id]);
      expect(salesA.rows.some(row => row.id === creditB.id)).toBe(false);

      const balancesA = await loadAccountingControl({ view: "balances" });
      expect(balancesA.rows.map(row => row.id)).toEqual([storeA.id]);

      const receivablesA = await listReceivables("", "open", "1");
      expect(receivablesA.rows.map(row => row.id)).toEqual([creditA.id]);

      const statementA = await exportAccountStatement(storeA.id, from, to);
      expect(statementA).toContain(storeA.shopName);
      expect(statementA).not.toContain(storeB.shopName);
      await expect(exportAccountStatement(storeB.id, from, to)).rejects.toMatchObject({ status: 403, message: "STORE_ACCESS_DENIED" });
      expect(await receivableDetails(creditB.id, "1")).toBeNull();
      await expect(recordReceivablePayment({
        id: randomUUID(), orderId: creditB.id, amount: "10.00", method: "CASH", reference: "unauthorized",
      })).rejects.toMatchObject({ status: 404, message: "RECEIVABLE_NOT_FOUND" });
      expect(await db.receivablePayment.count({ where: { orderId: creditB.id } })).toBe(0);

      as(accountantB);
      expect((await loadAccountantNewOrders("1")).rows.map(row => row.id)).toEqual([pendingB.id]);
      expect((await financialSales("30", "1", "screen", deliveredAt)).rows.map(row => row.id)).toEqual([creditB.id]);
      expect((await loadAccountingControl({ view: "balances" })).rows.map(row => row.id)).toEqual([storeB.id]);
      expect((await exportAccountStatement(storeB.id, from, to))).toContain(storeB.shopName);
      await expect(exportAccountStatement(storeA.id, from, to)).rejects.toMatchObject({ status: 403, message: "STORE_ACCESS_DENIED" });

      as(admin);
      expect((await loadAccountantNewOrders("1")).rows.map(row => row.id).sort()).toEqual([pendingA.id, pendingB.id].sort());
      expect((await financialSales("30", "1", "screen", deliveredAt)).rows.map(row => row.id).sort()).toEqual([creditA.id, creditB.id].sort());
      expect((await loadAccountingControl({ view: "balances" })).rows.map(row => row.id).sort()).toEqual([storeA.id, storeB.id].sort());

      await db.accountantStoreAccess.deleteMany({ where: { accountantId: accountantA.id, retailerStoreId: storeA.id } });
      as(accountantA);
      expect((await loadAccountantNewOrders("1")).rows).toEqual([]);
      expect((await financialSales("30", "1", "screen", deliveredAt)).rows).toEqual([]);
      expect((await listReceivables("", "open", "1")).rows).toEqual([]);
      await expect(exportAccountStatement(storeA.id, from, to)).rejects.toMatchObject({ status: 403, message: "STORE_ACCESS_DENIED" });
    } finally {
      identity.id = "";
      await db.accountantStoreAccess.deleteMany({ where: { accountantId: { in: [accountantA.id, accountantB.id] } } });
      await db.order.deleteMany({ where: { id: { in: [pendingA.id, pendingB.id, creditA.id, creditB.id] } } });
      await db.retailerStore.deleteMany({ where: { id: { in: [storeA.id, storeB.id] } } });
      await db.user.deleteMany({ where: { id: { in: [admin.id, accountantA.id, accountantB.id, retailerA.id, retailerB.id] } } });
    }
  }, 45_000);
});
