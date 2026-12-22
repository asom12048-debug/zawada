import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "../../src/app/api/driver/confirm-delivery/route";
import { testRequest } from "../helpers/test-request";

const mocks = vi.hoisted(() => ({ order: vi.fn(), stop: vi.fn(), confirm: vi.fn() }));
vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: "driver-1", role: "DRIVER" } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { order: { findFirst: mocks.order }, deliveryStop: { findUnique: mocks.stop } } }));
vi.mock("@/lib/confirm-order-delivery", () => ({ confirmOrderDelivery: mocks.confirm }));
vi.mock("@/lib/security-audit", () => ({ securityAudit: vi.fn() }));

const route = "/api/driver/confirm-delivery";
const orderId = "ck1234567890123456789012";

beforeEach(() => vi.clearAllMocks());

describe("driver delivery request validation", () => {
  it("rejects repeated order IDs before reading data", async () => {
    const request = testRequest(route, `orderId=${orderId}&orderId=${orderId}`);
    expect((await GET(request)).status).toBe(400);
    expect(mocks.order).not.toHaveBeenCalled();
    expect(mocks.stop).not.toHaveBeenCalled();
  });

  it.each([0xff, 0xc2])("rejects invalid or truncated UTF-8 byte %i before confirmation", async byte => {
    const request = new Request(testRequest(route), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: new Uint8Array([byte]),
    });
    expect((await POST(request)).status).toBe(400);
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
});
