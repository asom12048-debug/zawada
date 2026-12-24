import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "@/generated/prisma/client";
import { testRequest } from "../helpers/test-request";

const actor = vi.hoisted(() => ({ id: "", role: "RETAILER" }));
let tx: Prisma.TransactionClient | undefined;
vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: actor }) }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  retailerStore: { findUniqueOrThrow: (args: Parameters<Prisma.TransactionClient["retailerStore"]["findUniqueOrThrow"]>[0]) => {
    if (!tx) throw new Error("Missing isolated transaction");
    return tx.retailerStore.findUniqueOrThrow(args);
  } },
  order: {
    findMany: (args: Parameters<Prisma.TransactionClient["order"]["findMany"]>[0]) => {
      if (!tx) throw new Error("Missing isolated transaction");
      return tx.order.findMany(args);
    },
    aggregate: (args: Parameters<Prisma.TransactionClient["order"]["aggregate"]>[0]) => {
      if (!tx) throw new Error("Missing isolated transaction");
      return tx.order.aggregate(args);
    },
  },
  $queryRaw: (...args: Parameters<Prisma.TransactionClient["$queryRaw"]>) => {
    if (!tx) throw new Error("Missing isolated transaction");
    return tx.$queryRaw(...args);
  },
} }));
import { GET as insights } from "../../src/app/api/retailer/insights/route";

const enabled = process.env.RUN_DB_TESTS === "true";
function isolatedDatabaseUrl() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) {
    throw new Error("Only isolated local PostgreSQL _test databases are permitted");
  }
  return url.href;
}
const db = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: isolatedDatabaseUrl(), max: 4 }) }) : undefined;

(enabled ? describe : describe.skip)("retailer insights ownership / PostgreSQL", () => {
  afterAll(async () => { tx = undefined; actor.id = ""; await db?.$disconnect(); });
  it("returns the authenticated store's last order, never the other store's", async () => {
    const rollback = new Error("ROLLBACK_INSIGHTS_FIXTURE");
    try {
      await db!.$transaction(async fixture => {
        tx = fixture;
        const tag = randomUUID();
        const a = await fixture.user.create({ data: { email: `insights-a-${tag}@test.invalid`, name: "A", role: "RETAILER", passwordHash: "fixture" } });
        const b = await fixture.user.create({ data: { email: `insights-b-${tag}@test.invalid`, name: "B", role: "RETAILER", passwordHash: "fixture" } });
        const sa = await fixture.retailerStore.create({ data: { ownerId: a.id, shopName: "A", city: "Test", zone: "Test" } });
        const sb = await fixture.retailerStore.create({ data: { ownerId: b.id, shopName: "B", city: "Test", zone: "Test" } });
        const order = (retailerId: string, status: "PENDING_PROCUREMENT" | "CANCELLED" | "POSTPONED_CLOSED" = "PENDING_PROCUREMENT") =>
          fixture.order.create({ data: { retailerId, status, subtotalAmount: 10, totalDiscountSaved: 0, totalCashbackEarned: 0, redeemedCashback: 0, finalPayableCod: 10 } });
        const oa = await order(sa.id);
        await order(sa.id, "CANCELLED");
        await order(sa.id, "POSTPONED_CLOSED");
        const ob = await order(sb.id);
        const insightsFor = async (id: string) => {
          actor.id = id;
          const response = await insights(new Request(testRequest("/api/retailer/insights")));
          expect(response.status).toBe(200);
          const body = await response.json();
          expect(body.ok).toBe(true);
          return body.data as { lastOrderId: string | null; todayOrders: number; todaySpend: string };
        };
        expect(await insightsFor(a.id)).toMatchObject({ lastOrderId: oa.id, todayOrders: 1, todaySpend: "10" });
        expect(await insightsFor(b.id)).toMatchObject({ lastOrderId: ob.id, todayOrders: 1, todaySpend: "10" });
        throw rollback;
      }, { timeout: 20000 });
    } catch (error) {
      if (error !== rollback) throw error;
    } finally { tx = undefined; actor.id = ""; }
  }, 30000);
});
