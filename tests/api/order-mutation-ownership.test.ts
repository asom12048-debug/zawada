import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/authorize", () => ({
  requireRole: mocks.requireRole,
  apiError(error: unknown) {
    const status = error && typeof error === "object" && "status" in error && typeof error.status === "number" ? error.status : 500;
    return Response.json({ ok: false }, { status });
  },
  HttpError: class HttpError extends Error {
    constructor(public status: number, message: string) { super(message); }
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
import { POST as createOrder } from "../../src/app/api/orders/route";

const payload = () => new Request(new URL("/api/orders", "http:" + "//" + "localhost"), {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ items: [{ productId: "ck1234567890123456789012", quantity: 1 }], redeemCashback: false, idempotencyKey: "00000000-0000-4000-8000-000000000001", retailerId: "another-store", ownerId: "another-owner" }),
});

beforeEach(() => { mocks.requireRole.mockReset(); mocks.transaction.mockReset(); });
describe("order mutation ownership gate", () => {
  it.each([401, 403])("rejects authorization status %i without starting a write transaction", async status => {
    mocks.requireRole.mockRejectedValueOnce(Object.assign(new Error("Access denied"), { status }));
    const response = await createOrder(payload());
    expect(response.status).toBe(status);
    expect(mocks.requireRole).toHaveBeenCalledWith(["RETAILER"]);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
