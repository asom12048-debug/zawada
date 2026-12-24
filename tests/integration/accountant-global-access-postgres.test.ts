import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { credentialVersion } from "@/lib/auth-credential-version";
import { testRequest } from "../helpers/test-request";

let session: { user: { id: string; role: string } } | null = null;
vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => session }));
import { GET as controlExport } from "../../src/app/api/accountant/control-export/route";
import { GET as statementExport } from "../../src/app/api/accountant/statement-export/route";
import { authOptions } from "../../src/auth";

const enabled = process.env.RUN_DB_TESTS === "true";
const describeDb = enabled ? describe : describe.skip;
function isolatedDatabaseUrl() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) {
    throw new Error("Accountant global-access tests require an isolated local PostgreSQL _test database");
  }
  return url.href;
}
const db = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: isolatedDatabaseUrl(), max: 6 }) }) : undefined;

describeDb("accountant global store access through real PostgreSQL handlers", () => {
  afterAll(async () => {
    session = null;
    await db?.$disconnect();
  });

  it("allows two accountants to export cross-store control and statements, then applies a role downgrade on the next JWT refresh", async () => {
    const database = db!;
    const tag = randomUUID();
    const secret = "isolated-accountant-role-freshness-secret";
    vi.stubEnv("AUTH_SECRET", secret);
    const ownerA = await database.user.create({ data: { email: `accountant-store-a-owner-${tag}@test.invalid`, name: "Store A owner", role: "RETAILER", passwordHash: "fixture-only" } });
    const ownerB = await database.user.create({ data: { email: `accountant-store-b-owner-${tag}@test.invalid`, name: "Store B owner", role: "RETAILER", passwordHash: "fixture-only" } });
    const accountantA = await database.user.create({ data: { email: `accountant-a-${tag}@test.invalid`, name: "Accountant A", role: "ACCOUNTANT", passwordHash: "fixture-only" } });
    const accountantB = await database.user.create({ data: { email: `accountant-b-${tag}@test.invalid`, name: "Accountant B", role: "ACCOUNTANT", passwordHash: "fixture-only" } });
    const storeA = await database.retailerStore.create({ data: { ownerId: ownerA.id, shopName: `Global Store A ${tag}`, city: "Test", zone: "Test" } });
    const storeB = await database.retailerStore.create({ data: { ownerId: ownerB.id, shopName: `Global Store B ${tag}`, city: "Test", zone: "Test" } });
    const now = new Date();
    const orderA = await database.order.create({ data: {
      retailerId: storeA.id, status: "DELIVERED_CREDIT", deliveredAt: now,
      subtotalAmount: 111, totalDiscountSaved: 0, totalCashbackEarned: 0, redeemedCashback: 0, finalPayableCod: 111,
    } });
    const orderB = await database.order.create({ data: {
      retailerId: storeB.id, status: "DELIVERED_CREDIT", deliveredAt: now,
      subtotalAmount: 222, totalDiscountSaved: 0, totalCashbackEarned: 0, redeemedCashback: 0, finalPayableCod: 222,
    } });
    const date = now.toISOString().slice(0, 10);
    const statement = (store: string) => new Request(testRequest(`/api/accountant/statement-export?store=${store}&from=${date}&to=${date}`));
    try {
      for (const accountant of [accountantA, accountantB]) {
        session = { user: { id: accountant.id, role: "ACCOUNTANT" } };
        const control = await controlExport(new Request(testRequest("/api/accountant/control-export?view=balances&days=7")));
        expect(control.status).toBe(200);
        const controlCsv = await control.text();
        expect(controlCsv).toContain(storeA.shopName);
        expect(controlCsv).toContain(storeB.shopName);
        expect(controlCsv).toContain("111");
        expect(controlCsv).toContain("222");

        const statementA = await statementExport(statement(storeA.id));
        expect(statementA.status).toBe(200);
        const csvA = await statementA.text();
        expect(csvA).toContain(storeA.shopName);
        expect(csvA).toContain(orderA.id);
        expect(csvA).not.toContain(storeB.shopName);
        expect(csvA).not.toContain(orderB.id);

        const statementB = await statementExport(statement(storeB.id));
        expect(statementB.status).toBe(200);
        const csvB = await statementB.text();
        expect(csvB).toContain(storeB.shopName);
        expect(csvB).toContain(orderB.id);
        expect(csvB).not.toContain(storeA.shopName);
        expect(csvB).not.toContain(orderA.id);
      }

      const callbacks = authOptions.callbacks!;
      const jwt = callbacks.jwt as unknown as (args: { token: Record<string, unknown> }) => Promise<Record<string, unknown>>;
      const sessionCallback = callbacks.session as unknown as (args: { session: { user: { id: string; role: string } }; token: Record<string, unknown> }) => Promise<{ user: { id: string; role: string } }>;
      const oldToken = {
        id: accountantB.id,
        role: "ACCOUNTANT",
        credentialVersion: credentialVersion(accountantB.passwordHash, secret),
      };
      const beforeDowngrade = await jwt({ token: oldToken });
      expect(beforeDowngrade.role).toBe("ACCOUNTANT");

      await database.user.update({ where: { id: accountantB.id }, data: { role: "RETAILER" } });
      const refreshedToken = await jwt({ token: beforeDowngrade });
      expect(refreshedToken.role).toBe("RETAILER");
      session = await sessionCallback({
        session: { user: { id: accountantB.id, role: "ACCOUNTANT" } },
        token: refreshedToken,
      });

      const denied = await statementExport(statement(storeA.id));
      expect(denied.status).toBe(403);
      expect(denied.headers.get("content-disposition")).toBeNull();
      expect(await denied.text()).not.toContain(storeA.shopName);
    } finally {
      session = null;
      await database.order.deleteMany({ where: { id: { in: [orderA.id, orderB.id] } } });
      await database.retailerStore.deleteMany({ where: { id: { in: [storeA.id, storeB.id] } } });
      await database.user.deleteMany({ where: { id: { in: [ownerA.id, ownerB.id, accountantA.id, accountantB.id] } } });
      vi.unstubAllEnvs();
    }
  }, 30_000);
});
