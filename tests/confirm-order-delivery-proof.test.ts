import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { D } from "@/lib/money";
import { confirmOrderDelivery } from "@/lib/confirm-order-delivery";

const m = vi.hoisted(() => ({ order: vi.fn(), stop: vi.fn(), prior: vi.fn(), saveStop: vi.fn(), saveOrder: vi.fn(), saveCash: vi.fn(), saveStock: vi.fn() }));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: (fn: (tx: unknown) => unknown) => fn({
  order: { findUnique: m.order, updateMany: m.saveOrder },
  orderFulfillment: { findUnique: async () => ({ id: "f", warehouseId: "w", status: "LOADED", allocations: [{ orderItemId: "i", productId: "p", pickedQuantity: 1, locationId: "l", lotId: "lot" }] }), update: vi.fn() },
  deliveryStop: { findUnique: m.stop, update: m.saveStop, count: async () => 0 },
  deliveryItem: { update: vi.fn() }, deliveryRun: { update: vi.fn() },
  stockBalance: { findFirst: async () => ({ id: "b", version: 1, quantity: 1 }), updateMany: m.saveStock },
  stockMovement: { create: vi.fn() }, driverShift: { updateMany: async () => ({ count: 1 }) },
  cashTransaction: { findUnique: m.prior, create: m.saveCash },
}) } }));

const evidence = { recipientName: "Test recipient", signatureData: "test fixture already validated by route" };
const input = () => ({ orderId: "o", actorId: "d", driverOnly: true, paymentMethod: "CASH" as const, amount: 25, idempotencyKey: randomUUID() });

beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv("REQUIRE_DRIVER_DELIVERY_PROOF", "true");
  m.order.mockResolvedValue({ id: "o", shiftId: "s", shift: { driverId: "d", status: "OPEN" }, status: "LOADED_ON_VEHICLE", finalPayableCod: D(25), totalCashbackEarned: D(0), items: [{ id: "i", productId: "p", quantity: 1 }] });
  m.stop.mockResolvedValue({ id: "stop", runId: "run", status: "LOADED", run: { driverId: "d", warehouseId: "w", status: "LOADED" }, deliveredItems: [{ id: "di", orderItemId: "i", productId: "p", loadedQuantity: 1 }] });
  m.prior.mockResolvedValue(null);
  m.saveOrder.mockResolvedValue({ count: 1 }); m.saveStock.mockResolvedValue({ count: 1 });
});
afterEach(() => vi.unstubAllEnvs());

describe("proof policy in shared delivery transaction", () => {
  it.each(["CREDIT", "BANK_TRANSFER"] as const)("rejects unsupported %s payment before opening a delivery transaction", async paymentMethod => {
    await expect(confirmOrderDelivery({ ...input(), paymentMethod: paymentMethod as unknown as "CASH" })).rejects.toMatchObject({ status: 400, message: "CASH_ONLY_DELIVERY" });
    expect(m.order).not.toHaveBeenCalled();
    expect(m.saveStock).not.toHaveBeenCalled();
    expect(m.saveOrder).not.toHaveBeenCalled();
    expect(m.saveStop).not.toHaveBeenCalled();
    expect(m.saveCash).not.toHaveBeenCalled();
  });
  it("rejects a linked delivery without proof before touching stock or cash", async () => {
    await expect(confirmOrderDelivery(input())).rejects.toMatchObject({ status: 422, message: "DELIVERY_PROOF_REQUIRED" });
    expect(m.saveStop).not.toHaveBeenCalled(); expect(m.saveStock).not.toHaveBeenCalled(); expect(m.saveCash).not.toHaveBeenCalled();
  });
  it("posts the evidence with the same timestamp as the order and records cash once", async () => {
    const request = input();
    await expect(confirmOrderDelivery({ ...request, driverProof: evidence })).resolves.toMatchObject({ replayed: false });
    const deliveredAt = m.saveOrder.mock.calls[0][0].data.deliveredAt;
    expect(m.saveStop).toHaveBeenCalledWith({ where: { id: "stop" }, data: expect.objectContaining({ ...evidence, deliveredAt, status: "DELIVERED" }) });
    expect(m.saveCash).toHaveBeenCalledTimes(1);
    expect(m.saveCash).toHaveBeenCalledWith({ data: expect.objectContaining({ idempotencyKey: `delivery:${request.idempotencyKey}`, notes: "order:o" }) });
  });
  it("does not write again when an existing cash key is submitted with different evidence", async () => {
    // The existing collection must belong to this order even before proof replay is evaluated.
    m.prior.mockResolvedValue({ shiftId: "s", type: "DELIVERY_COLLECTION", notes: "order:another", amount: D(25) });
    await expect(confirmOrderDelivery({ ...input(), driverProof: evidence })).rejects.toMatchObject({ status: 409, message: "IDEMPOTENCY_KEY_CONFLICT" });
    expect(m.saveStop).not.toHaveBeenCalled(); expect(m.saveCash).not.toHaveBeenCalled();
  });

  it.each([
    ["returned units", { deliveredQuantity: 0, returnedQuantity: 1, damagedQuantity: 0 }],
    ["damaged units", { deliveredQuantity: 0, returnedQuantity: 0, damagedQuantity: 1 }],
    ["unaccounted partial quantity", { deliveredQuantity: 0, returnedQuantity: 0, damagedQuantity: 0 }],
  ])("rejects %s before any inventory, order, proof or cash write", async (_label, quantities) => {
    const request = input();
    const proof = {
      warehouseId: "w",
      recipientName: evidence.recipientName,
      signatureData: evidence.signatureData,
      proofImageData: "data:image/png;base64,AA==",
      items: [{ orderItemId: "i", ...quantities }],
    };

    await expect(confirmOrderDelivery({ ...request, driverOnly: false, proof })).rejects.toMatchObject({
      status: 409,
      message: "FULL_DELIVERY_REQUIRED",
    });

    expect(m.saveStock).not.toHaveBeenCalled();
    expect(m.saveStop).not.toHaveBeenCalled();
    expect(m.saveOrder).not.toHaveBeenCalled();
    expect(m.saveCash).not.toHaveBeenCalled();
  });

});
