import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { D } from "@/lib/money";
import { POST as deliver } from "../src/app/api/admin/warehouse/orders/[orderId]/deliver/route";
import { testRequest } from "./helpers/test-request";

const ids = { order: "ck1234567890123456789012", line: "ck2234567890123456789012", line2: "ck3234567890123456789012", warehouse: "ck4234567890123456789012", warehouse2: "ck5234567890123456789012", shift: "ck6234567890123456789012", driver: "ck7234567890123456789012", store: "ck8234567890123456789012" };
const db = vi.hoisted(() => ({ order: vi.fn(), fulfillment: vi.fn(), stop: vi.fn(), cash: vi.fn(), query: vi.fn(), update: vi.fn() }));
vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: "admin", role: "ADMIN" } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: (fn: (tx: unknown) => unknown) => fn({ order: { findUnique: db.order, updateMany: db.update }, orderFulfillment: { findUnique: db.fulfillment }, deliveryStop: { findUnique: db.stop }, cashTransaction: { findUnique: db.cash }, $queryRaw: db.query }) } }));
const source = (path: string) => readFileSync(path, "utf8");
const line = { orderItemId: ids.line, deliveredQuantity: 1, returnedQuantity: 0, damagedQuantity: 0 };
const proof = { warehouseId: ids.warehouse, recipientName: "Test recipient", paymentMethod: "CASH" as const, amountCollected: 50, signatureData: "data:image/png;base64,AA==", proofImageData: "data:image/png;base64,AA==", items: [line] };
async function responseFor(overrides: Record<string, unknown>) { return deliver(new Request(testRequest(`/api/admin/warehouse/orders/${ids.order}/deliver`), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...proof, ...overrides, idempotencyKey: randomUUID() }) }), { params: Promise.resolve({ orderId: ids.order }) }); }
async function rejectDelivery(overrides: Record<string, unknown>, status: number, code: string) { const response = await responseFor(overrides); expect(response.status).toBe(status); expect(await response.json()).toMatchObject({ ok: false, error: { code } }); expect(db.update).not.toHaveBeenCalled(); }
beforeEach(() => { vi.resetAllMocks(); db.order.mockResolvedValue({ id: ids.order, shiftId: ids.shift, shift: { driverId: ids.driver, status: "OPEN" }, status: "LOADED_ON_VEHICLE", retailerId: ids.store, finalPayableCod: D(50), retailer: { creditLimit: D(100) } }); db.fulfillment.mockResolvedValue({ warehouseId: ids.warehouse, status: "LOADED" }); db.stop.mockResolvedValue({ run: { warehouseId: ids.warehouse, driverId: ids.driver }, deliveredItems: [{ orderItemId: ids.line, loadedQuantity: 1 }] }); db.cash.mockResolvedValue(null); db.query.mockResolvedValue([{ outstanding: D(60) }]); });

describe("API security regressions", () => {
  it("scopes order idempotency replay to the authenticated retailer and original cashback intent", () => {
    const route = source("src/app/api/orders/route.ts");
    const service = source("src/modules/orders/application/order-service.ts");
    const coordinator = source("src/modules/orders/application/order-creation-policy.ts");
    const policy = source("src/modules/orders/domain/order-idempotency.ts");
    const repository = source("src/modules/orders/infrastructure/order-repository.ts");
    expect(route).toContain('requireRole(["RETAILER"])');
    expect(route).toContain("session.user.id");
    expect(service).toContain("assertReplayIntent(");
    expect(service).toContain("retailerId: intent.retailerId");
    expect(service).toContain("redeemCashback: intent.redeemCashbackRequested");
    expect(service).toContain("redeemCashbackRequested: input.redeemCashback");
    expect(coordinator).toContain("sameOrderIntent(");
    expect(coordinator).toContain("IDEMPOTENCY_KEY_CONFLICT");
    expect(policy).toContain("original.retailerId !== requested.retailerId");
    expect(policy).toContain("original.redeemCashback !== requested.redeemCashback");
    expect(repository).toContain("createOrderService({ list: listOrdersInRepository }, prismaOrderTransactionRunner, orderPricingArithmetic)");
  });
  it("uses explicit order DTO allowlists and excludes internal fields", () => {
    const route = source("src/app/api/orders/route.ts");
    const record = source("src/modules/orders/infrastructure/order-record.ts");
    const repository = source("src/modules/orders/infrastructure/order-repository.ts");
    const transaction = source("src/modules/orders/infrastructure/prisma-order-transaction.ts");
    const response = source("src/modules/orders/presentation/order-response.ts");
    expect(record).toContain("satisfies Prisma.OrderSelect");
    expect(repository).toContain("select: orderSelect");
    expect(transaction).toContain("select: orderSelect");
    expect(route).toContain("serializeOrder");
    expect(response).toContain("items: order.items.map");
    for (const code of [route, record, repository, transaction, response]) { expect(code).not.toContain("include: { retailer: true"); expect(code).not.toContain("return { ...order"); }
    expect(route).not.toContain('requireRole(["RETAILER", "ADMIN", "ACCOUNTANT"])');
  });
  it("rejects non-cash delivery before financial processing", async () => { await rejectDelivery({ paymentMethod: "CREDIT", amountCollected: 0 }, 400, "VALIDATION_ERROR"); });
  it("rejects a mismatched warehouse before delivery and retains the load guard", async () => { expect(source("src/app/api/admin/warehouse/orders/[orderId]/load/route.ts")).toContain("warehouseId: input.warehouseId"); await rejectDelivery({ warehouseId: ids.warehouse2 }, 409, "DELIVERY_LINK_MISMATCH"); });
  it("validates payment and rejects duplicate or extra delivery lines", async () => { await rejectDelivery({ amountCollected: 1 }, 400, "INVALID_COLLECTED_AMOUNT"); await rejectDelivery({ items: [line, line] }, 400, "DUPLICATE_ORDER_ITEM"); await rejectDelivery({ items: [line, { ...line, orderItemId: ids.line2 }] }, 409, "FULL_DELIVERY_REQUIRED"); await rejectDelivery({ items: [{ ...line, orderItemId: ids.line2 }] }, 409, "FULL_DELIVERY_REQUIRED"); });
  it("protects retailer APIs in active middleware", () => {
    const middleware = source("src/middleware.ts");
    expect(middleware).toContain('"/api/retailer"');
    expect(middleware).toContain('role === "RETAILER"');
    expect(middleware).toContain('allowedRole(pathname, role)');
  });
  it("uses strict bounded schemas for high-risk mutations", () => { for (const path of ["src/app/api/driver/assign-shift/route.ts", "src/app/api/driver/atm-deposit/route.ts", "src/app/api/accountant/zero-out-shift/route.ts"]) expect(source(path)).toContain(".strict()"); expect(source("src/app/api/driver/assign-shift/route.ts")).toContain(".max(100)"); expect(source("src/app/api/driver/atm-deposit/route.ts")).toContain(".max(1_000_000)"); });
});
