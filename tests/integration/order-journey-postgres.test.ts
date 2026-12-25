import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type UserRole } from "@/generated/prisma/client";
import { testRequest } from "../helpers/test-request";

const state = vi.hoisted(() => ({ id: "", role: "ADMIN" as UserRole, client: null as PrismaClient | null }));
vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: state.id, role: state.role } }) }));
vi.mock("@/lib/security-audit", () => ({ securityAudit: vi.fn() }));
// Route handlers must execute their own real transactions; SAVEPOINT mocks
// cannot model PostgreSQL serialization retries correctly.
vi.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, {
  get(_target, key) {
    if (!state.client) throw new Error("Order journey test database not initialized");
    const value = Reflect.get(state.client, key, state.client);
    return typeof value === "function" ? value.bind(state.client) : value;
  },
}) }));
import { POST as receive } from "../../src/app/api/admin/warehouse/receipts/route";
import { POST as order } from "../../src/app/api/orders/route";
import { POST as reserve } from "../../src/app/api/admin/warehouse/orders/[orderId]/reserve/route";
import { POST as pick } from "../../src/app/api/admin/warehouse/orders/[orderId]/pick/route";
import { POST as load } from "../../src/app/api/admin/warehouse/orders/[orderId]/load/route";
import { POST as assign } from "../../src/app/api/driver/assign-shift/route";
import { POST as driverDeliver } from "../../src/app/api/driver/confirm-delivery/route";
import { POST as adminDeliver } from "../../src/app/api/admin/warehouse/orders/[orderId]/deliver/route";
import { POST as settle } from "../../src/app/api/accountant/zero-out-shift/route";

const enabled = process.env.RUN_DB_TESTS === "true";
const describeDb = enabled ? describe : describe.skip;
const schemaName = `journey_test_${randomUUID().replaceAll("-", "")}`;
let admin: PrismaClient | undefined;
let createdSchema = false;

function localDatabase() {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL required for PostgreSQL journey test");
  const url = new URL(value);
  if (!["postgresql:", "postgres:"].includes(url.protocol) || !["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname) || decodeURIComponent(url.pathname) !== "/jit_fmcg_test") throw new Error("Refusing to modify a non-local or non-test database");
  if (url.searchParams.get("schema") && url.searchParams.get("schema") !== "public") throw new Error("Unexpected base schema");
  if (url.searchParams.has("options")) throw new Error("Unexpected PostgreSQL connection options");
  if (url.searchParams.has("sslmode") && url.searchParams.get("sslmode") !== "disable") throw new Error("SSL connections not allowed in disposable test");
  if (!/^journey_test_[a-f0-9]{32}$/.test(schemaName)) throw new Error("Invalid disposable schema name");
  return url;
}
function request(path: string, body: unknown) {
  return new Request(testRequest(path), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}
async function data<T>(response: Response, status: number): Promise<T> {
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(status);
  expect(body.ok).toBe(true);
  return body.data as T;
}

describeDb("order journey: receiving to warehouse, driver and accounting", () => {
  beforeAll(async () => {
    const url = localDatabase();
    const isolated = new URL(url);
    isolated.searchParams.set("schema", schemaName);
    admin = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString() }, { schema: "public" }) });
    await admin.$executeRawUnsafe(`CREATE SCHEMA "${schemaName}"`);
    createdSchema = true;
    execFileSync("npm", ["run", "db:deploy"], { env: { ...process.env, DATABASE_URL: isolated.toString() }, stdio: "pipe", timeout: 120_000 });
    const runtime = new URL(isolated);
    runtime.searchParams.set("options", `-csearch_path=${schemaName}`);
    state.client = new PrismaClient({ adapter: new PrismaPg({ connectionString: runtime.toString() }, { schema: schemaName }) });
    await state.client.$connect();
    const [active] = await state.client.$queryRaw<Array<{ name: string | null }>>`SELECT current_schema() AS name`;
    expect(active?.name).toBe(schemaName);
    const tables = await state.client.$queryRaw<Array<{ name: string }>>`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ${schemaName} AND table_name IN ('Order', 'DeliveryRun', 'StockMovement', 'CashTransaction', '_AppMigration')`;
    expect(new Set(tables.map(row => row.name))).toEqual(new Set(["Order", "DeliveryRun", "StockMovement", "CashTransaction", "_AppMigration"]));
  }, 150_000);

  afterAll(async () => {
    state.id = "";
    try { await state.client?.$disconnect(); }
    finally {
      state.client = null;
      try { if (admin && createdSchema) await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`); }
      finally { await admin?.$disconnect(); }
    }
  }, 30_000);

  it("posts a full CASH order once across all ledgers and rejects CREDIT at delivery", async () => {
    const db = state.client;
    if (!db) throw new Error("Missing isolated journey database");
    const tag = randomUUID();
    const user = (role: UserRole, suffix: string = role) => db.user.create({ data: { role, name: suffix, email: `${suffix}-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const administrator = await user("ADMIN");
    const driver = await user("DRIVER");
    const other = await user("DRIVER", "DRIVER-other");
    const accountant = await user("ACCOUNTANT");
    const retailer = await user("RETAILER");
    const as = (actor: { id: string; role: UserRole }) => { state.id = actor.id; state.role = actor.role; };
    await db.retailerStore.create({ data: { ownerId: retailer.id, shopName: "Journey test", city: "Test", zone: "Test", creditLimit: 100 } });
    const supplier = await db.supplier.create({ data: { name: "Journey supplier" } });
    const product = await db.product.create({ data: { sku: tag, name: "Journey product", category: "Test", unitSize: "Carton", supplierId: supplier.id, wholesalePrice: 25, cashbackPercentage: 5 } });
    const warehouse = await db.warehouse.create({ data: { code: tag, name: "Journey warehouse", city: "Test" } });
    const warehouseId = warehouse.id;
    const location = await db.warehouseLocation.create({ data: { warehouseId, code: "RECV", name: "Receiving", type: "RECEIVING" } });
    as(administrator);
    for (const lot of ["A", "B"]) await data(await receive(request("/api/admin/warehouse/receipts", { warehouseId, supplierId: supplier.id, receivingLocationId: location.id, supplierDocumentNumber: `${tag}-${lot}`, idempotencyKey: randomUUID(), lines: [{ productId: product.id, lotNumber: lot, acceptedQuantity: 1, rejectedQuantity: 0, unitCost: 10 }] })), 201);

    const duplicateInvoice = await receive(request("/api/admin/warehouse/receipts", {
      warehouseId,
      supplierId: supplier.id,
      receivingLocationId: location.id,
      supplierDocumentNumber: `${tag}-A`,
      idempotencyKey: randomUUID(),
      lines: [{ productId: product.id, lotNumber: "C", acceptedQuantity: 1, rejectedQuantity: 0, unitCost: 10 }],
    }));
    expect(duplicateInvoice.status).toBe(409);
    const stockAfterDuplicateAttempt = await db.stockBalance.findMany({
      where: { warehouseId, productId: product.id, bucket: "AVAILABLE" },
      select: { quantity: true },
    });
    expect(stockAfterDuplicateAttempt.reduce((sum, balance) => sum + balance.quantity, 0)).toBe(2);

    // A newly-created catalog item stays unpublished until an admin explicitly
    // publishes it, but it must still be receivable into warehouse stock.
    const draftProduct = await db.product.create({ data: { sku: `DRAFT-${tag}`, name: "Draft journey product", category: "Test", unitSize: "Carton", supplierId: supplier.id, wholesalePrice: 12, isActive: false } });
    const draftReceipt = {
      warehouseId,
      supplierId: supplier.id,
      receivingLocationId: location.id,
      supplierDocumentNumber: `DRAFT-${tag}`,
      idempotencyKey: randomUUID(),
      lines: [{ productId: draftProduct.id, lotNumber: `DRAFT-LOT-${tag}`, expiresAt: "2099-12-31", acceptedQuantity: 4, rejectedQuantity: 0, unitCost: 10 }],
    };
    const postedDraft = await data<{ id: string; replayed: boolean }>(await receive(request("/api/admin/warehouse/receipts", draftReceipt)), 201);
    expect(postedDraft.replayed).toBe(false);
    const replayedDraft = await data<{ id: string; replayed: boolean }>(await receive(request("/api/admin/warehouse/receipts", draftReceipt)), 200);
    expect(replayedDraft).toMatchObject({ id: postedDraft.id, replayed: true });
    const draftBalance = await db.stockBalance.findFirst({ where: { warehouseId, productId: draftProduct.id, bucket: "AVAILABLE" } });
    expect(draftBalance?.quantity).toBe(4);
    const draftLot = await db.inventoryLot.findFirst({ where: { warehouseId, productId: draftProduct.id, lotNumber: `DRAFT-LOT-${tag}` } });
    expect(draftLot?.expiresAt).toBeInstanceOf(Date);
    const expiryParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Hebron",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(draftLot!.expiresAt!);
    const expiryDate = Object.fromEntries(expiryParts.map(part => [part.type, part.value]));
    expect(`${expiryDate.year}-${expiryDate.month}-${expiryDate.day}`).toBe("2099-12-31");
    as(retailer);
    const checkout = { items: [{ productId: product.id, quantity: 2 }], redeemCashback: false, idempotencyKey: randomUUID() };
    const created = await data<{ order: { id: string; items: { id: string }[]; finalPayableCod: string } }>(await order(request("/api/orders", checkout)), 201);
    await data(await order(request("/api/orders", checkout)), 200);
    expect(created.order.finalPayableCod).toBe("50");
    const orderId = created.order.id;
    const context = { params: Promise.resolve({ orderId }) };
    const step = (name: string, extra = {}) => request(`/api/admin/warehouse/orders/${orderId}/${name}`, { warehouseId, idempotencyKey: randomUUID(), ...extra });
    as(administrator);
    await data(await reserve(step("reserve"), context), 200);
    await data(await pick(step("pick"), context), 200);
    await data(await load(step("load", { driverId: driver.id }), context), 200);
    const assignTo = (driverId: string) => assign(request("/api/driver/assign-shift", { driverId, orderIds: [orderId] }));
    expect((await assignTo(other.id)).status).toBe(409);
    const { shiftId } = await data<{ shiftId: string }>(await assignTo(driver.id), 201);
    const key = randomUUID();
    const line = { orderItemId: created.order.items[0].id, deliveredQuantity: 2, returnedQuantity: 0, damagedQuantity: 0 };
    const proof = { warehouseId, recipientName: "Test recipient", paymentMethod: "CASH", amountCollected: 50, signatureData: "data:image/png;base64,AA==", proofImageData: "data:image/png;base64,AA==", idempotencyKey: key, items: [line] };
    const deliverWithProof = (body: unknown) => adminDeliver(request(`/api/admin/warehouse/orders/${orderId}/deliver`, body), context);
    const credit = await deliverWithProof({ ...proof, paymentMethod: "CREDIT", amountCollected: 0 });
    expect(credit.status).toBe(400);
    expect(await credit.json()).toMatchObject({ ok: false, error: { code: "VALIDATION_ERROR" } });
    expect((await db.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("LOADED_ON_VEHICLE");
    expect((await deliverWithProof({ ...proof, items: [{ ...line, deliveredQuantity: 1, returnedQuantity: 1 }] })).status).toBe(409);
    as(other);
    expect((await driverDeliver(request("/api/driver/confirm-delivery", { orderId, cashCollected: 50, idempotencyKey: key }))).status).toBe(404);
    as(driver);
    const confirmCash = (cashCollected: number) => driverDeliver(request("/api/driver/confirm-delivery", { orderId, cashCollected, idempotencyKey: key }));
    expect((await confirmCash(49)).status).toBe(400);
    expect(await data(await confirmCash(50), 200)).toMatchObject({ replayed: false });
    expect(await data(await confirmCash(50), 200)).toMatchObject({ replayed: true });
    const stop = await db.deliveryStop.findUniqueOrThrow({ where: { orderId }, include: { deliveredItems: true, run: true } });
    expect(stop).toMatchObject({ status: "DELIVERED", paymentMethod: "CASH", run: { status: "CLOSED" }, deliveredItems: [{ loadedQuantity: 2, deliveredQuantity: 2 }] });
    expect((await db.orderFulfillment.findUniqueOrThrow({ where: { orderId } })).status).toBe("DELIVERED");
    expect((await db.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("DELIVERED_PAID");
    expect(await db.stockBalance.count({ where: { warehouseId, productId: product.id, quantity: { not: 0 } } })).toBe(0);
    expect(await db.stockMovement.count({ where: { referenceId: stop.id, type: "DELIVERY" } })).toBe(2);
    expect(await db.cashTransaction.count({ where: { shiftId, type: "DELIVERY_COLLECTION" } })).toBe(1);
    expect((await db.driverShift.findUniqueOrThrow({ where: { id: shiftId } })).currentCashInHand.eq(50)).toBe(true);
    expect(await db.cashbackLedger.count({ where: { orderId, type: "EARNED" } })).toBe(1);
    as(accountant);
    const settlement = { shiftId, cashHandedToAccountant: 50, idempotencyKey: randomUUID() };
    const close = (amount: number) => settle(request("/api/accountant/zero-out-shift", { ...settlement, cashHandedToAccountant: amount }));
    expect((await close(51)).status).toBe(409);
    expect(await data(await close(50), 200)).toMatchObject({ replayed: false });
    expect(await data(await close(50), 200)).toMatchObject({ replayed: true });
    expect(await db.cashTransaction.count({ where: { shiftId, type: "CASH_TO_ACCOUNTANT" } })).toBe(1);
    expect((await db.driverShift.findUniqueOrThrow({ where: { id: shiftId } })).status).toBe("ZEROED_OUT");
  }, 45_000);

  it("enforces order creation idempotency, eligibility, spend limits and atomic cashback under PostgreSQL concurrency", async () => {
    const db = state.client;
    if (!db) throw new Error("Missing isolated order database");
    const tag = randomUUID();
    const retailer = await db.user.create({ data: { role: "RETAILER", name: "Order invariants retailer", email: `order-invariants-${tag}@test.invalid`, passwordHash: "fixture-only" } });
    const supplier = await db.supplier.create({ data: { name: `Order invariants supplier ${tag}` } });
    const product = await db.product.create({ data: { sku: `ORDER-${tag}`, name: "Order invariants product", category: "Test", unitSize: "Unit", supplierId: supplier.id, wholesalePrice: 25, cashbackPercentage: 5 } });
    const makeStore = async (suffix: string, settings: { dailyOrderLimit?: number; orderCooldownMinutes?: number; maxDailySpend?: number; isActive?: boolean; cashbackBalance?: number } = {}) => {
      const owner = await db.user.create({ data: { role: "RETAILER", name: suffix, email: `${suffix}-${tag}@test.invalid`, passwordHash: "fixture-only" } });
      const store = await db.retailerStore.create({ data: { ownerId: owner.id, shopName: suffix, city: "Test", zone: "Test", ...settings } });
      return { owner, store };
    };
    const post = (payload: unknown) => order(request("/api/orders", payload));
    const expectFailure = async (response: Response, status: number, code: string) => {
      const body = await response.json();
      expect(response.status, JSON.stringify(body)).toBe(status);
      expect(body).toMatchObject({ ok: false, error: { code } });
    };
    const checkout = (idempotencyKey: string, quantity = 1, redeemCashback = false) => ({
      idempotencyKey, items: [{ productId: product.id, quantity }], redeemCashback,
    });

    // Same-key replay is stable; changed intent and cross-retailer replay are rejected.
    const primary = await makeStore("Primary", { dailyOrderLimit: 5, orderCooldownMinutes: 10 });
    state.id = primary.owner.id;
    state.role = "RETAILER";
    const firstPayload = checkout(randomUUID());
    const first = await data<{ order: { id: string }; replayed: boolean }>(await post(firstPayload), 201);
    expect(first.replayed).toBe(false);
    const replay = await data<{ order: { id: string }; replayed: boolean }>(await post(firstPayload), 200);
    expect(replay).toMatchObject({ order: { id: first.order.id }, replayed: true });
    await expectFailure(await post(checkout(firstPayload.idempotencyKey, 2)), 409, "IDEMPOTENCY_KEY_CONFLICT");
    const other = await makeStore("Other retailer", { orderCooldownMinutes: 0 });
    state.id = other.owner.id;
    await expectFailure(await post(firstPayload), 409, "IDEMPOTENCY_KEY_CONFLICT");

    // Frequency policy and product validation are evaluated by the real route/use case.
    state.id = primary.owner.id;
    await expectFailure(await post(checkout(randomUUID())), 429, "ORDER_COOLDOWN_ACTIVE");
    await db.retailerStore.update({ where: { id: primary.store.id }, data: { orderCooldownMinutes: 0, dailyOrderLimit: 1 } });
    await expectFailure(await post(checkout(randomUUID())), 429, "DAILY_ORDER_LIMIT_REACHED");
    state.id = other.owner.id;
    await expectFailure(await post({ ...checkout(randomUUID()), items: [{ productId: "ck000000000000000000000000", quantity: 1 }] }), 400, "INVALID_PRODUCT");
    await expectFailure(await post({ idempotencyKey: randomUUID(), redeemCashback: false, items: [{ productId: product.id, quantity: 1 }, { productId: product.id, quantity: 1 }] }), 400, "DUPLICATE_PRODUCT");

    const inactive = await makeStore("Inactive", { isActive: false, orderCooldownMinutes: 0 });
    state.id = inactive.owner.id;
    await expectFailure(await post(checkout(randomUUID())), 403, "RETAILER_STORE_INACTIVE");

    const capped = await makeStore("Spend cap", { maxDailySpend: 20, orderCooldownMinutes: 0 });
    state.id = capped.owner.id;
    await expectFailure(await post(checkout(randomUUID())), 422, "DAILY_SPEND_LIMIT_EXCEEDED");

    // An unlocked reward is debited with the order and its immutable ledger row in one transaction.
    const reward = await makeStore("Reward", { cashbackBalance: 10, orderCooldownMinutes: 0 });
    await db.$executeRaw`INSERT INTO "RetailerRewardUnlock" ("retailerId", "amount") VALUES (${reward.store.id}, 10)`;
    state.id = reward.owner.id;
    const redeemed = await data<{ order: { id: string; redeemedCashback: string; finalPayableCod: string }; replayed: boolean }>(await post(checkout(randomUUID(), 1, true)), 201);
    expect(redeemed.replayed).toBe(false);
    expect(Number(redeemed.order.redeemedCashback)).toBe(10);
    expect(Number(redeemed.order.finalPayableCod)).toBe(15);
    expect(await db.cashbackLedger.count({ where: { orderId: redeemed.order.id, type: "REDEEMED" } })).toBe(1);
    const rewardState = await db.$queryRaw<{ amount: string }[]>`SELECT "amount"::text AS amount FROM "RetailerRewardUnlock" WHERE "retailerId" = ${reward.store.id}`;
    expect(Number(rewardState[0]?.amount)).toBe(0);
    expect(Number((await db.retailerStore.findUniqueOrThrow({ where: { id: reward.store.id } })).cashbackBalance)).toBe(0);

    // Two distinct orders racing for the same unlocked balance must never overspend it.
    const concurrent = await makeStore("Concurrent reward", { cashbackBalance: 10, orderCooldownMinutes: 0, dailyOrderLimit: 5 });
    await db.$executeRaw`INSERT INTO "RetailerRewardUnlock" ("retailerId", "amount") VALUES (${concurrent.store.id}, 10)`;
    state.id = concurrent.owner.id;
    const concurrentResponses = await Promise.all([
      post(checkout(randomUUID(), 1, true)),
      post(checkout(randomUUID(), 1, true)),
    ]);
    const concurrentStatuses = concurrentResponses.map(response => response.status).sort((a, b) => a - b);
    expect(concurrentStatuses[0]).toBe(201);
    expect([409, 422]).toContain(concurrentStatuses[1]);
    expect(await db.order.count({ where: { retailerId: concurrent.store.id } })).toBe(1);
    expect(await db.cashbackLedger.count({ where: { retailerId: concurrent.store.id, type: "REDEEMED" } })).toBe(1);
    const concurrentReward = await db.$queryRaw<{ amount: string }[]>`SELECT "amount"::text AS amount FROM "RetailerRewardUnlock" WHERE "retailerId" = ${concurrent.store.id}`;
    expect(Number(concurrentReward[0]?.amount)).toBe(0);

    // Simultaneous requests with the same idempotency key must resolve to one order.
    const sameKeyStore = await makeStore("Concurrent same key", { orderCooldownMinutes: 0, dailyOrderLimit: 5 });
    state.id = sameKeyStore.owner.id;
    const sameKeyPayload = checkout(randomUUID());
    const sameKeyResponses = await Promise.all([post(sameKeyPayload), post(sameKeyPayload)]);
    const sameKeyData = await Promise.all(sameKeyResponses.map(async response => {
      const body = await response.json();
      expect([200, 201]).toContain(response.status);
      expect(body.ok).toBe(true);
      return body.data as { order: { id: string }; replayed: boolean };
    }));
    expect(new Set(sameKeyData.map(result => result.order.id)).size).toBe(1);
    expect(await db.order.count({ where: { retailerId: sameKeyStore.store.id } })).toBe(1);
    expect(sameKeyData.filter(result => result.replayed).length).toBe(1);
  }, 60_000);

});