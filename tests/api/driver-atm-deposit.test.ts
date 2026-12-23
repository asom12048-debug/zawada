import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { testRequest } from "../helpers/test-request";

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), audit: vi.fn(), role: vi.fn() }));
vi.mock("@/lib/authorize", () => ({
  HttpError: class HttpError extends Error { constructor(public status: number, message: string) { super(message); } },
  requireRole: mocks.role,
  apiError: (error: unknown) => {
    const status = error && typeof error === "object" && "status" in error && typeof error.status === "number"
      ? error.status
      : error && typeof error === "object" && "name" in error && error.name === "ZodError" ? 400 : 500;
    return Response.json({ ok: false, error: { code: status === 400 ? "VALIDATION_ERROR" : "INTERNAL_ERROR" } }, { status });
  },
}));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/security-audit", () => ({ securityAudit: mocks.audit }));
import { POST } from "../../src/app/api/driver/atm-deposit/route";

function post(amount: number) {
  return POST(new Request(testRequest("/api/driver/atm-deposit"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      shiftId: "ck1234567890123456789012",
      amount,
      receiptImageUrl: "https://receipts.example/deposit.png",
      idempotencyKey: randomUUID(),
    }),
  }));
}

describe("driver ATM deposit money precision", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.role.mockResolvedValue({ user: { id: "driver-1", role: "DRIVER" } });
  });

  it.each([0.001, 1.239, 12.345])("rejects fractional-cent deposits (%s) before opening a transaction", async amount => {
    const response = await post(amount);
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
