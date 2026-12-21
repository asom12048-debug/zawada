import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma, type UserRole } from "@/generated/prisma/client";
import { testRequest } from "../helpers/test-request";

const actor = vi.hoisted(() => ({ id: "", role: "RETAILER" as UserRole }));
let transaction: Prisma.TransactionClient | undefined;
vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: actor }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { order: { findMany: (args: unknown) => {
  if (!transaction) throw new Error("Missing PostgreSQL test transaction");
  return transaction.order.findMany(args as Parameters<Prisma.TransactionClient["order"]["findMany"]>[0]);
} } } }));
import { GET as listOrders } from "../../src/app/api/orders/route";

const enabled = process.env.RUN_DB_TESTS === "true";
function isolatedDatabaseUrl() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) {
    throw new Error("Retailer isolation tests require an isolated local PostgreSQL _test database");
  }
  return url.href;
}
const db = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: isolatedDatabaseUrl(), max: 4 }) }) : undefined;

(enabled ? describe : describe.skip)("retailer ownership through real PostgreSQL order API", () => {
  afterAll(async () => { transaction = undefined; actor.id = ""; await db?.$disconnect(); });

  it("returns only the authenticated shop's orders and allows admin cross-shop listing", async () => {
    const rollback = new Error("ROLLBACK_OWNERSHIP_FIXTURE");
    try {
      await db!.$transaction(async tx => {
        transaction = tx;
        const tag = randomUUID();
        const userA = await tx.user.create({ data: { email: `owner-a-${tag}@test.invalid`, name: "Owner A", role: "RETAILER", passwordHash: "fixture-only" } });
        const userB = await tx.user.create({ data: { email: `owner-b-${tag}@test.invalid`, name: "Owner B", role: "RETAILER", passwordHash: "fixture-only" } });
        const storeA = await tx.retailerStore.create({ data: { ownerId: userA.id, shopName: "A", city: "Test", zone: "Test" } });
        const storeB = await tx.retailerStore.create({ data: { ownerId: userB.id, shopName: "B", city: "Test", zone: "Test" } });
        const supplier = await tx.supplier.create({ data: { name: `Supplier-${tag}` } });
        const product = await tx.product.create({ data: { sku: tag, name: "Fixture", category: "Test", unitSize: "Unit", supplierId: supplier.id, wholesalePrice: 10 } });
        const create = (retailerId: string) => tx.order.create({ data: {
          retailerId, subtotalAmount: 10, totalDiscountSaved: 0, totalCashbackEarned: 0, redeemedCashback: 0, finalPayableCod: 10,
          items: { create: { productId: product.id, quantity: 1, unitWholesalePrice: 10, appliedDiscountPct: 0, unitNetPrice: 10, cashbackPct: 0, earnedCashbackAmount: 0 } },
        } });
        const orderA = await create(storeA.id);
        const orderB = await create(storeB.id);
        const getIds = async () => {
          const response = await listOrders(new Request(testRequest("/api/orders")));
          expect(response.status).toBe(200);
          const body = await response.json();
          expect(body.ok).toBe(true);
          return (body.data as Array<{ id: string }>).map(row => row.id);
        };
        actor.role = "RETAILER";
        actor.id = userA.id;
        const visibleA = await getIds();
        expect(visibleA).toContain(orderA.id);
        expect(visibleA).not.toContain(orderB.id);
        actor.id = userB.id;
        const visibleB = await getIds();
        expect(visibleB).toContain(orderB.id);
        expect(visibleB).not.toContain(orderA.id);
        actor.role = "ADMIN";
        const adminIds = await getIds();
        expect(adminIds).toContain(orderA.id);
        expect(adminIds).toContain(orderB.id);
        throw rollback;
      }, { timeout: 20000 });
    } catch (error) {
      if (error !== rollback) throw error;
    } finally {
      transaction = undefined;
      actor.id = "";
      actor.role = "RETAILER";
    }
  }, 30000);
});
