import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testRequest } from "../helpers/test-request";
import { GET, POST } from "../../src/app/api/driver/confirm-delivery/route";
import { GET as download } from "../../src/app/api/admin/warehouse/orders/[orderId]/delivery-signature/route";

const ids = { order: "ck1234567890123456789012", stop: "ck2234567890123456789012" };
const m = vi.hoisted(() => ({ role: "DRIVER", order: vi.fn(), stop: vi.fn(), scoped: vi.fn(), confirm: vi.fn(), audit: vi.fn(() => "audit-request") }));
vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: "driver-1", role: m.role } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { order: { findFirst: m.order }, deliveryStop: { findUnique: m.stop, findFirst: m.scoped } } }));
vi.mock("@/lib/confirm-order-delivery", () => ({ confirmOrderDelivery: m.confirm }));
vi.mock("@/lib/security-audit", () => ({ securityAudit: m.audit }));
const url = () => testRequest("/api/driver/confirm-delivery", `orderId=${ids.order}`);
const post = (body: string, contentType = "application/json") => POST(new Request(url(), { method: "POST", headers: { "content-type": contentType }, body }));
const signatureData = () => "data:image/png;base64," + Buffer.from(["89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c02", "0000000b4944415478da6364f80f00010501012718e3660000000049454e44ae426082"].join(""), "hex").toString("base64");
const getSignature = () => download(testRequest(`/api/admin/warehouse/orders/${ids.order}/delivery-signature`), { params: Promise.resolve({ orderId: ids.order }) });

beforeEach(() => {
  vi.resetAllMocks(); m.role = "DRIVER";
  vi.stubEnv("DELIVERY_SIGNATURE_WAREHOUSE_GRANTS", JSON.stringify([{ adminId: "driver-1", warehouseIds: ["w1"] }]));
  m.order.mockResolvedValue({ id: ids.order });
  m.stop.mockResolvedValue({ id: ids.stop });
  m.scoped.mockResolvedValue({ recipientName: "Test recipient", signatureData: signatureData(), run: { warehouseId: "w1" } });
  m.confirm.mockResolvedValue({ orderId: ids.order, status: "DELIVERED_PAID", replayed: false });
  m.audit.mockReturnValue("audit-request");
});
afterEach(() => vi.unstubAllEnvs());

describe("driver delivery proof API", () => {
  it("only discloses proof availability for the assigned open shift", async () => {
    expect(await (await GET(url())).json()).toMatchObject({ data: { supportsProof: true } });
    expect(m.order).toHaveBeenCalledWith(expect.objectContaining({ where: { id: ids.order, status: "LOADED_ON_VEHICLE", shift: { driverId: "driver-1", status: "OPEN" } } }));
    m.order.mockResolvedValueOnce(null);
    expect((await GET(url())).status).toBe(404);
    expect(m.stop).toHaveBeenCalledTimes(1);
  });
  it("passes normalized proof and the original retry identifier to the shared transaction", async () => {
    const idempotencyKey = randomUUID();
    expect((await post(JSON.stringify({ orderId: ids.order, cashCollected: 50, idempotencyKey, proof: { recipientName: " Test recipient ", signatureData: signatureData() } }))).status).toBe(200);
    expect(m.confirm).toHaveBeenCalledWith(expect.objectContaining({ actorId: "driver-1", idempotencyKey, driverProof: { recipientName: "Test recipient", signatureData: signatureData() } }));
  });
  it("rejects malformed, mislabeled and oversized payloads before posting", async () => {
    expect((await post("{")).status).toBe(400);
    expect((await post(JSON.stringify({ orderId: ids.order, cashCollected: 50, idempotencyKey: randomUUID(), proof: { recipientName: "Test recipient", signatureData: "data:image/png;base64,AA==" } }))).status).toBe(400);
    expect((await post("x".repeat(128_001))).status).toBe(413);
    expect((await post("{}", "text/plain")).status).toBe(415);
    expect(m.confirm).not.toHaveBeenCalled();
  });
  it("checks role and grants before reading proof, and returns a private attachment", async () => {
    expect((await getSignature()).status).toBe(403);
    expect(m.scoped).not.toHaveBeenCalled();
    m.role = "ADMIN";
    const response = await getSignature();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(m.scoped).toHaveBeenCalledWith(expect.objectContaining({ where: { orderId: ids.order, status: "DELIVERED", run: { warehouseId: { in: ["w1"] } } } }));
    m.scoped.mockResolvedValueOnce(null);
    expect((await getSignature()).status).toBe(404);
  });
  it.each([undefined, "{", "[]", '[{"adminId":"driver-1","warehouseIds":["*"]}]'])("denies absent or invalid grants (%s) before reading proof", async value => {
    m.role = "ADMIN";
    vi.stubEnv("DELIVERY_SIGNATURE_WAREHOUSE_GRANTS", value);
    expect((await getSignature()).status).toBe(404);
    expect(m.scoped).not.toHaveBeenCalled();
    expect(m.audit).not.toHaveBeenCalled();
  });
});



describe("driver delivery request framing", () => {
  it("rejects duplicate orderId parameters before querying the order", async () => {
    const request = testRequest("/api/driver/confirm-delivery", `orderId=${ids.order}&orderId=${ids.order}`);
    expect((await GET(request)).status).toBe(400);
    expect(m.order).not.toHaveBeenCalled();
    expect(m.stop).not.toHaveBeenCalled();
  });

  it.each([0xff, 0xc2])("rejects invalid or truncated UTF-8 byte %i before confirmation", async byte => {
    const request = new Request(testRequest("/api/driver/confirm-delivery"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: new Uint8Array([byte]),
    });
    expect((await POST(request)).status).toBe(400);
    expect(m.confirm).not.toHaveBeenCalled();
  });
});
