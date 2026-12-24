import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { testRequest } from "../helpers/test-request";
import { GET, POST as driverPost } from "../../src/app/api/driver/confirm-delivery/route";
import { POST as adminPost } from "../../src/app/api/admin/warehouse/orders/[orderId]/deliver/route";

const orderId = "ck1234567890123456789012";
const m = vi.hoisted(() => ({ role: "DRIVER", confirm: vi.fn(), order: vi.fn(), stop: vi.fn(), audit: vi.fn() }));
vi.mock("@/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: "actor-1", role: m.role } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: { order: { findFirst: m.order }, deliveryStop: { findUnique: m.stop } } }));
vi.mock("@/lib/confirm-order-delivery", () => ({ confirmOrderDelivery: m.confirm }));
vi.mock("@/lib/security-audit", () => ({ securityAudit: m.audit }));
const driverUrl = () => testRequest("/api/driver/confirm-delivery", `orderId=${orderId}`);
const driver = (extra: Record<string, unknown> = {}) => driverPost(new Request(driverUrl(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderId, cashCollected: 19.99, idempotencyKey: randomUUID(), ...extra }) }));
const admin = (extra: Record<string, unknown> = {}) => adminPost(new Request(testRequest(`/api/admin/warehouse/orders/${orderId}/deliver`), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ warehouseId: orderId, recipientName: "Test recipient", paymentMethod: "CASH", amountCollected: 19.99, signatureData: "data:image/png;base64,AA==", proofImageData: "data:image/png;base64,AA==", idempotencyKey: randomUUID(), items: [{ orderItemId: orderId, deliveredQuantity: 1, returnedQuantity: 0, damagedQuantity: 0 }], ...extra }) }), { params: Promise.resolve({ orderId }) });
beforeEach(() => {
 vi.resetAllMocks(); m.role = "DRIVER";
 m.confirm.mockResolvedValue({ orderId, status: "DELIVERED_PAID", replayed: false });
 m.order.mockResolvedValue({ id: orderId }); m.stop.mockResolvedValue({ id: "stop" });
});
describe("cash-only delivery policy", () => {
 it("does not advertise credit even for linked warehouse deliveries", async () => {
  expect(await (await GET(driverUrl())).json()).toMatchObject({ data: { supportsProof: true, supportsCredit: false } });
 });
 it.each([{}, { paymentMethod: "CASH" }])("accepts cash, including legacy requests (%j)", async extra => {
  const idempotencyKey = randomUUID();
  expect((await driver({ ...extra, idempotencyKey })).status).toBe(200);
  expect(m.confirm).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ orderId, actorId: "actor-1", driverOnly: true, paymentMethod: "CASH", amount: 19.99, idempotencyKey }));
 });
 it.each(["CREDIT", "BANK_TRANSFER", "CHEQUE", "CARD", "PARTIAL", "cash", null])("rejects noncash method %s on both endpoints before posting", async paymentMethod => {
  expect((await driver({ paymentMethod })).status).toBe(400);
  m.role = "ADMIN";
  expect((await admin({ paymentMethod })).status).toBe(400);
  expect(m.confirm).not.toHaveBeenCalled();
 });
 it.each([-1, 1.001, 1000001, "50", null])("rejects invalid monetary input %s", async amount => {
  expect((await driver({ cashCollected: amount })).status).toBe(400);
  m.role = "ADMIN";
  expect((await admin({ amountCollected: amount })).status).toBe(400);
  expect(m.confirm).not.toHaveBeenCalled();
 });
 it("accepts admin cash and forwards the original key and amount", async () => {
  m.role = "ADMIN"; const idempotencyKey = randomUUID();
  expect((await admin({ idempotencyKey })).status).toBe(200);
  expect(m.confirm).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ orderId, actorId: "actor-1", driverOnly: false, paymentMethod: "CASH", amount: 19.99, idempotencyKey }));
 });
 it("rejects cross-role access without posting", async () => {
  expect((await admin()).status).toBe(403);
  m.role = "RETAILER";
  expect((await driver()).status).toBe(403);
  expect(m.confirm).not.toHaveBeenCalled();
 });
});


describe("admin delivery request body limits", () => {
 it("rejects oversized streamed bodies even when content-length is absent", async () => {
  m.role = "ADMIN";
  const request = new Request(testRequest(`/api/admin/warehouse/orders/${orderId}/deliver`), {
   method: "POST",
   headers: { "content-type": "application/json" },
   body: " ".repeat(3_300_001),
  });
  expect(request.headers.get("content-length")).toBeNull();
  expect((await adminPost(request, { params: Promise.resolve({ orderId }) })).status).toBe(413);
  expect(m.confirm).not.toHaveBeenCalled();
 });

 it("rejects invalid UTF-8 before parsing or posting", async () => {
  m.role = "ADMIN";
  const request = new Request(testRequest(`/api/admin/warehouse/orders/${orderId}/deliver`), {
   method: "POST",
   headers: { "content-type": "application/json" },
   body: new Uint8Array([0xff]),
  });
  expect((await adminPost(request, { params: Promise.resolve({ orderId }) })).status).toBe(400);
  expect(m.confirm).not.toHaveBeenCalled();
 });
});
