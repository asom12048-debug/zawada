import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma, type UserRole } from "@/generated/prisma/client";
import { testRequest } from "../helpers/test-request";

const session = vi.hoisted(() => ({ id: "", role: "ADMIN" as UserRole }));
vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: session }) }));
vi.mock("@/lib/security-audit", () => ({ securityAudit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: withSavepoint } }));
import { POST as receive } from "../../src/app/api/admin/warehouse/receipts/route";
import { POST as createOrder } from "../../src/app/api/orders/route";
import { POST as reserve } from "../../src/app/api/admin/warehouse/orders/[orderId]/reserve/route";
import { POST as pick } from "../../src/app/api/admin/warehouse/orders/[orderId]/pick/route";
import { POST as load } from "../../src/app/api/admin/warehouse/orders/[orderId]/load/route";
import { POST as assign } from "../../src/app/api/driver/assign-shift/route";
import { POST as deliver } from "../../src/app/api/driver/confirm-delivery/route";
import { POST as settle } from "../../src/app/api/accountant/zero-out-shift/route";

let fixture: Prisma.TransactionClient | undefined;
let savepointIndex = 0;
async function withSavepoint<T>(action: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  if (!fixture) throw new Error("Missing isolated PostgreSQL fixture");
  // Sequential API calls use independent savepoints within a disposable outer transaction.
  const name = `journey_${++savepointIndex}`;
  await fixture.$executeRawUnsafe(`SAVEPOINT ${name}`);
  try {
    const result = await action(fixture);
    await fixture.$executeRawUnsafe(`RELEASE SAVEPOINT ${name}`);
    return result;
  } catch (error) {
    await fixture.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT ${name}`);
    await fixture.$executeRawUnsafe(`RELEASE SAVEPOINT ${name}`);
    throw error;
  }
}
const enabled = process.env.RUN_DB_TESTS === "true";
function databaseUrl() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) throw new Error("Only isolated local PostgreSQL _test databases are permitted");
  return url.href;
}
const db = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl(), max: 8 }) }) : undefined;
const request = (path: string, body: unknown) => new Request(testRequest(path), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
async function success<T>(response: Response, status: number): Promise<T> {
  const json = await response.json();
  expect(response.status, JSON.stringify(json)).toBe(status);
  expect(json.ok).toBe(true);
  return json.data as T;
}

(enabled ? describe : describe.skip)("two real cash orders: PostgreSQL end-to-end API journey", () => {
  afterAll(async () => { await db?.$disconnect(); });
  it("TC01-TC10: receives, orders, reserves, picks, loads, assigns, delivers, collects and settles once", async () => {
    const discard = new Error("ROLLBACK_TEST_FIXTURE");
    try {
      await db!.$transaction(async tx => {
        fixture = tx;
        const tag = randomUUID();
        const user = (role: UserRole, label: string) => tx.user.create({ data: { role, name: label, email: `${label}-${tag}@test.invalid`, passwordHash: "fixture-only" } });
        const admin = await user("ADMIN", "admin"), accountant = await user("ACCOUNTANT", "accountant"), driver = await user("DRIVER", "driver"), outsider = await user("DRIVER", "outsider"), retailerA = await user("RETAILER", "retailer-a"), retailerB = await user("RETAILER", "retailer-b");
        const as = (actor: { id: string; role: UserRole }) => Object.assign(session, { id: actor.id, role: actor.role });
        await tx.retailerStore.create({ data: { ownerId: retailerA.id, shopName: "Store A", city: "Test", zone: "Test" } });
        await tx.retailerStore.create({ data: { ownerId: retailerB.id, shopName: "Store B", city: "Test", zone: "Test" } });
        const supplier = await tx.supplier.create({ data: { name: `Supplier-${tag}` } });
        const product = await tx.product.create({ data: { sku: tag, name: "Test water", category: "Test", unitSize: "Unit", supplierId: supplier.id, wholesalePrice: 10 } });
        const warehouse = await tx.warehouse.create({ data: { code: tag, name: "Test warehouse", city: "Test" } });
        const warehouseId = warehouse.id;
        const location = await tx.warehouseLocation.create({ data: { warehouseId, code: "REC", name: "Receiving", type: "RECEIVING" } });
        as(admin);
        for (const lot of ["A", "B"]) {
          await success(await receive(request("/api/admin/warehouse/receipts", { warehouseId, supplierId: supplier.id, receivingLocationId: location.id, supplierDocumentNumber: `${tag}-${lot}`, idempotencyKey: randomUUID(), lines: [{ productId: product.id, lotNumber: lot, acceptedQuantity: 4, rejectedQuantity: 0, unitCost: 5 }] })), 201);
        }
        const orders: { id: string; amount: number }[] = [];
        for (const [retailer, quantity] of [[retailerA, 2], [retailerB, 3]] as const) {
          as(retailer);
          const payload = { items: [{ productId: product.id, quantity }], redeemCashback: false, idempotencyKey: randomUUID() };
          const created = await success<{ order: { id: string } }>(await createOrder(request("/api/orders", payload)), 201);
          await success(await createOrder(request("/api/orders", payload)), 200);
          orders.push({ id: created.order.id, amount: quantity * 10 });
        }
        as(admin);
        for (const order of orders) {
          const context = { params: Promise.resolve({ orderId: order.id }) };
          const step = (name: string, extra: Record<string, string> = {}) => request(`/api/admin/warehouse/orders/${order.id}/${name}`, { warehouseId, idempotencyKey: randomUUID(), ...extra });
          await success(await reserve(step("reserve"), context), 200);
          await success(await pick(step("pick"), context), 200);
          await success(await load(step("load", { driverId: driver.id }), context), 200);
        }
        const orderIds = orders.map(order => order.id);
        const assignTo = (driverId: string, ids: string[]) => assign(request("/api/driver/assign-shift", { driverId, orderIds: ids }));
        expect((await assignTo(outsider.id, orderIds)).status).toBe(409);
        // Mirror the warehouse board: each order is loaded and linked from its
        // own card, so each assignment call must reuse the driver's open shift.
        const firstAssignment = await success<{ shiftId: string }>(await assignTo(driver.id, [orders[0].id]), 201);
        const firstReplay = await success<{ shiftId: string; replayed: boolean }>(await assignTo(driver.id, [orders[0].id]), 200);
        expect(firstReplay).toMatchObject({ shiftId: firstAssignment.shiftId, replayed: true });
        expect((await tx.driverShift.findUniqueOrThrow({ where: { id: firstAssignment.shiftId } })).totalLoadedValue.toString()).toBe("20");
        const secondAssignment = await success<{ shiftId: string }>(await assignTo(driver.id, [orders[1].id]), 201);
        expect(secondAssignment.shiftId).toBe(firstAssignment.shiftId);
        const { shiftId } = firstAssignment;
        expect((await tx.driverShift.findUniqueOrThrow({ where: { id: shiftId } })).totalLoadedValue.toString()).toBe("50");
        as(outsider);
        expect((await deliver(request("/api/driver/confirm-delivery", { orderId: orders[0].id, cashCollected: orders[0].amount, idempotencyKey: randomUUID() }))).status).toBe(404);
        as(driver);
        for (const order of orders) {
          const payload = { orderId: order.id, cashCollected: order.amount, idempotencyKey: randomUUID() };
          await success(await deliver(request("/api/driver/confirm-delivery", payload)), 200);
          expect((await success<{ replayed: boolean }>(await deliver(request("/api/driver/confirm-delivery", payload)), 200)).replayed).toBe(true);
        }
        expect(await tx.cashTransaction.count({ where: { shiftId, type: "DELIVERY_COLLECTION" } })).toBe(2);
        const cash = await tx.driverShift.findUniqueOrThrow({ where: { id: shiftId } });
        expect(cash.currentCashInHand.toString()).toBe("50");
        expect(cash.totalCollectedCash.toString()).toBe("50");
        expect(await tx.stockBalance.count({ where: { warehouseId, productId: product.id, quantity: { not: 0 }, bucket: { in: ["RESERVED", "PICKED", "LOADED"] } } })).toBe(0);
        as(accountant);
        const settlePayload = { shiftId, cashHandedToAccountant: 50, idempotencyKey: randomUUID() };
        const close = (amount: number, idempotencyKey = settlePayload.idempotencyKey) => settle(request("/api/accountant/zero-out-shift", { ...settlePayload, cashHandedToAccountant: amount, idempotencyKey }));
        expect((await close(49, randomUUID())).status).toBe(409);
        expect((await close(51, randomUUID())).status).toBe(409);
        expect((await tx.driverShift.findUniqueOrThrow({ where: { id: shiftId } })).status).toBe("OPEN");
        await success(await close(50), 200);
        expect((await success<{ replayed: boolean }>(await close(50), 200)).replayed).toBe(true);
        expect((await close(50, randomUUID())).status).toBe(409);
        const final = await tx.driverShift.findUniqueOrThrow({ where: { id: shiftId } });
        expect(final.status).toBe("ZEROED_OUT");
        expect(final.currentCashInHand.toString()).toBe("0");
        expect(final.cashHandedToAccountant.toString()).toBe("50");
        expect(await tx.cashTransaction.count({ where: { shiftId, type: "CASH_TO_ACCOUNTANT" } })).toBe(1);
        const audits = await tx.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*)::bigint AS count FROM "AccountingAudit" WHERE "action" = 'SHIFT_SETTLED' AND "resourceId" = ${shiftId}`;
        expect(Number(audits[0]?.count)).toBe(1);
        throw discard;
      }, { isolationLevel: "Serializable", timeout: 40000 });
    } catch (error) {
      if (error !== discard) throw error;
    } finally {
      fixture = undefined;
      session.id = "";
    }
  }, 50000);
});
