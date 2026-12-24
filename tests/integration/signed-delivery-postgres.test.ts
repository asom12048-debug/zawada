import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma, type UserRole } from "@/generated/prisma/client";
import { testRequest } from "../helpers/test-request";
import { POST as receive } from "../../src/app/api/admin/warehouse/receipts/route";
import { POST as checkout } from "../../src/app/api/orders/route";
import { POST as reserve } from "../../src/app/api/admin/warehouse/orders/[orderId]/reserve/route";
import { POST as pick } from "../../src/app/api/admin/warehouse/orders/[orderId]/pick/route";
import { POST as load } from "../../src/app/api/admin/warehouse/orders/[orderId]/load/route";
import { POST as assign } from "../../src/app/api/driver/assign-shift/route";
import { POST as confirm } from "../../src/app/api/driver/confirm-delivery/route";
import { POST as adminDeliver } from "../../src/app/api/admin/warehouse/orders/[orderId]/deliver/route";
import { GET as download } from "../../src/app/api/admin/warehouse/orders/[orderId]/delivery-signature/route";

const identity = vi.hoisted(() => ({ user: null as { id: string; role: UserRole } | null, audit: vi.fn((request: Request, event: { action: string }) => { void request; void event; return "audit-request"; }) }));
vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => identity.user ? { user: identity.user } : null }));
vi.mock("@/lib/security-audit", () => ({ securityAudit: identity.audit }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: withSavepoint, deliveryStop: { findFirst: (args: Prisma.DeliveryStopFindFirstArgs) => active().deliveryStop.findFirst(args) } } }));
let fixture: Prisma.TransactionClient | undefined;
function active() {
  if (!fixture) throw new Error("Missing signed delivery fixture transaction");
  return fixture;
}
async function withSavepoint<T>(action: (tx: Prisma.TransactionClient) => Promise<T>) {
  const tx = active();
  await tx.$executeRaw`SAVEPOINT signed_delivery_request`;
  try {
    const value = await action(tx);
    await tx.$executeRaw`RELEASE SAVEPOINT signed_delivery_request`;
    return value;
  } catch (error) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT signed_delivery_request`;
    await tx.$executeRaw`RELEASE SAVEPOINT signed_delivery_request`;
    throw error;
  }
}
function post(path: string, body: unknown) {
  return new Request(testRequest(path), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}
async function result<T = unknown>(response: Response, status: number): Promise<T> {
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(status);
  expect(body.ok).toBe(true);
  return body.data as T;
}
async function rejected(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toMatchObject({ ok: false, error: { code } });
}
const enabled = process.env.RUN_DB_TESTS === "true";
const describeDb = enabled ? describe : describe.skip;
function testDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) throw new Error("Use only a dedicated local PostgreSQL _test database");
  return url.href;
}

describeDb("signed delivery from checkout to warehouse-scoped download", () => {
  const db = enabled ? new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabase() }) }) : undefined;
  afterAll(() => db?.$disconnect());
  afterEach(() => { vi.unstubAllEnvs(); identity.user = null; fixture = undefined; });
  it("requires proof, posts once, and restricts download to the granted warehouse", async () => {
    vi.stubEnv("REQUIRE_DRIVER_DELIVERY_PROOF", "true");
    const rollback = new Error("Discard signed delivery fixture");
    try {
      await db!.$transaction(async tx => {
        fixture = tx;
        const tag = randomUUID();
        const user = (role: UserRole, label: string = role) => tx.user.create({ data: { role, name: label, email: `${label}-${tag}@test.invalid`, passwordHash: "fixture-only" } });
        const admin = await user("ADMIN"), otherAdmin = await user("ADMIN", "other-admin"), unassignedAdmin = await user("ADMIN", "unassigned-admin");
        const driver = await user("DRIVER"), other = await user("DRIVER", "other"), retailer = await user("RETAILER"), accountant = await user("ACCOUNTANT");
        const store = await tx.retailerStore.create({ data: { ownerId: retailer.id, shopName: "Signature fixture", city: "Test", zone: "Test" } });
        const supplier = await tx.supplier.create({ data: { name: "Signature supplier" } });
        const product = await tx.product.create({ data: { sku: tag, name: "Signature product", category: "Test", unitSize: "Carton", supplierId: supplier.id, wholesalePrice: 25, cashbackPercentage: 4 } });
        const warehouse = await tx.warehouse.create({ data: { code: tag, name: "Signature warehouse", city: "Test" } });
        const otherWarehouse = await tx.warehouse.create({ data: { code: randomUUID(), name: "Other warehouse", city: "Test" } });
        const warehouseId = warehouse.id;
        const grant = { adminId: admin.id, warehouseIds: [warehouseId] };
        const otherGrant = { adminId: otherAdmin.id, warehouseIds: [otherWarehouse.id] };
        vi.stubEnv("DELIVERY_SIGNATURE_WAREHOUSE_GRANTS", JSON.stringify([grant, otherGrant]));
        const location = await tx.warehouseLocation.create({ data: { warehouseId, code: "RECV", name: "Receiving", type: "RECEIVING" } });
        identity.user = admin;
        await result(await receive(post("/api/admin/warehouse/receipts", { warehouseId, supplierId: supplier.id, receivingLocationId: location.id, supplierDocumentNumber: tag, idempotencyKey: randomUUID(), lines: [{ productId: product.id, lotNumber: "A", acceptedQuantity: 1, rejectedQuantity: 0, unitCost: 10 }] })), 201);
        identity.user = retailer;
        const created = await result<{ order: { id: string } }>(await checkout(post("/api/orders", { items: [{ productId: product.id, quantity: 1 }], redeemCashback: false, idempotencyKey: randomUUID() })), 201);
        const orderId = created.order.id;
        const context = { params: Promise.resolve({ orderId }) };
        const path = `/api/admin/warehouse/orders/${orderId}`;
        const getSignature = () => download(testRequest(`${path}/delivery-signature`), context);
        const warehouseRequest = (step: string, extra = {}) => post(`${path}/${step}`, { warehouseId, idempotencyKey: randomUUID(), ...extra });
        identity.user = admin;
        await result(await reserve(warehouseRequest("reserve"), context), 200);
        await result(await pick(warehouseRequest("pick"), context), 200);
        await result(await load(warehouseRequest("load", { driverId: driver.id }), context), 200);
        const { shiftId } = await result<{ shiftId: string }>(await assign(post("/api/driver/assign-shift", { driverId: driver.id, orderIds: [orderId] })), 201);
        await rejected(await getSignature(), 404, "DELIVERY_PROOF_NOT_FOUND");
        const png = Buffer.from(["89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c02", "0000000b4944415478da6364f80f00010501012718e3660000000049454e44ae426082"].join(""), "hex");
        const proof = { recipientName: "Test recipient", signatureData: `data:image/png;base64,${png.toString("base64")}` };
        const loadedStop = await tx.deliveryStop.findUniqueOrThrow({ where: { orderId }, include: { deliveredItems: true } });
        const beforeBalances = await tx.stockBalance.findMany({ where: { warehouseId, productId: product.id }, orderBy: { id: "asc" }, select: { id: true, bucket: true, quantity: true, version: true } });
        const partialProof = (item: { orderItemId: string; loadedQuantity: number }, deliveredQuantity: number, returnedQuantity: number, damagedQuantity: number) => ({
          warehouseId,
          recipientName: "Test recipient",
          signatureData: proof.signatureData,
          proofImageData: proof.signatureData,
          paymentMethod: "CASH" as const,
          amountCollected: 25,
          idempotencyKey: randomUUID(),
          items: [{ orderItemId: item.orderItemId, deliveredQuantity, returnedQuantity, damagedQuantity }],
        });
        identity.user = admin;
        for (const [label, quantities] of [
          ["returned units", [0, 1, 0]],
          ["damaged units", [0, 0, 1]],
          ["unaccounted partial quantity", [0, 0, 0]],
        ] as const) {
          const item = loadedStop.deliveredItems[0];
          const response = await adminDeliver(post(`${path}/deliver`, partialProof(item, quantities[0], quantities[1], quantities[2])), context);
          expect(response.status, label).toBe(409);
          expect(await response.json()).toMatchObject({ ok: false, error: { code: "FULL_DELIVERY_REQUIRED" } });
          expect(await tx.stockBalance.findMany({ where: { warehouseId, productId: product.id }, orderBy: { id: "asc" }, select: { id: true, bucket: true, quantity: true, version: true } })).toEqual(beforeBalances);
          expect(await tx.stockMovement.count({ where: { referenceId: loadedStop.id, type: "DELIVERY" } })).toBe(0);
          expect(await tx.cashTransaction.count({ where: { shiftId } })).toBe(0);
          expect((await tx.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("LOADED_ON_VEHICLE");
          expect((await tx.orderFulfillment.findUniqueOrThrow({ where: { orderId } })).status).toBe("LOADED");
          const unchangedStop = await tx.deliveryStop.findUniqueOrThrow({ where: { orderId }, include: { deliveredItems: true } });
          expect(unchangedStop.status).toBe("LOADED");
          expect(unchangedStop.deliveredItems[0]).toMatchObject({ deliveredQuantity: 0, returnedQuantity: 0, damagedQuantity: 0 });
        }
        const base = { orderId, cashCollected: 25, idempotencyKey: randomUUID() };
        const submit = (body: object) => confirm(post("/api/driver/confirm-delivery", body));
        identity.user = other;
        await rejected(await submit({ ...base, proof }), 404, "ORDER_NOT_ASSIGNED");
        identity.user = driver;
        await rejected(await submit(base), 422, "DELIVERY_PROOF_REQUIRED");
        expect(await tx.cashTransaction.count({ where: { shiftId } })).toBe(0);
        expect((await tx.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("LOADED_ON_VEHICLE");
        expect(await result(await submit({ ...base, proof }), 200)).toMatchObject({ replayed: false });
        expect(await result(await submit({ ...base, proof }), 200)).toMatchObject({ replayed: true });
        await rejected(await submit({ ...base, proof: { ...proof, recipientName: "Different recipient" } }), 409, "IDEMPOTENCY_KEY_CONFLICT");
        const stop = await tx.deliveryStop.findUniqueOrThrow({ where: { orderId } });
        const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
        expect(stop).toMatchObject({ ...proof, status: "DELIVERED", deliveredAt: order.deliveredAt, proofImageUrl: null });
        expect(order.deliveredAt).toBeInstanceOf(Date);
        expect(await tx.stockMovement.count({ where: { referenceId: stop.id, type: "DELIVERY" } })).toBe(1);
        expect(await tx.cashTransaction.count({ where: { shiftId, type: "DELIVERY_COLLECTION" } })).toBe(1);
        expect(await tx.cashbackLedger.count({ where: { orderId, type: "EARNED" } })).toBe(1);
        expect((await tx.retailerStore.findUniqueOrThrow({ where: { id: store.id } })).cashbackBalance.eq(1)).toBe(true);
        identity.user = null;
        await rejected(await getSignature(), 401, "UNAUTHORIZED");
        for (const actor of [driver, other, retailer, accountant]) {
          identity.user = actor;
          await rejected(await getSignature(), 403, "FORBIDDEN");
        }
        for (const actor of [otherAdmin, unassignedAdmin]) {
          identity.user = actor;
          await rejected(await getSignature(), 404, "DELIVERY_PROOF_NOT_FOUND");
        }
        identity.user = admin;
        await rejected(await download(testRequest("/api/admin/warehouse/orders/missing/delivery-signature"), { params: Promise.resolve({ orderId: "missing" }) }), 404, "DELIVERY_PROOF_NOT_FOUND");
        const file = await getSignature();
        expect(file.status).toBe(200);
        expect(file.headers.get("content-type")).toBe("image/png");
        expect(file.headers.get("content-disposition")).toBe("attachment; filename=delivery-signature.png");
        expect(file.headers.get("cache-control")).toBe("private, no-store");
        expect(file.headers.get("x-content-type-options")).toBe("nosniff");
        expect(file.headers.get("cross-origin-resource-policy")).toBe("same-origin");
        expect(Buffer.from(await file.arrayBuffer())).toEqual(png);
        vi.stubEnv("DELIVERY_SIGNATURE_WAREHOUSE_GRANTS", JSON.stringify([otherGrant]));
        await rejected(await getSignature(), 404, "DELIVERY_PROOF_NOT_FOUND");
        const events = identity.audit.mock.calls.filter(([, event]) => event.action === "DELIVERY_SIGNATURE_DOWNLOAD");
        expect(events).toEqual([[expect.any(Request), { action: "DELIVERY_SIGNATURE_DOWNLOAD", result: "SUCCESS", actorId: admin.id, actorRole: "ADMIN", resourceType: "Order", resourceId: orderId, metadata: { warehouseId } }]]);
        throw rollback;
      }, { isolationLevel: "Serializable", timeout: 25_000 });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  }, 30_000);
});
