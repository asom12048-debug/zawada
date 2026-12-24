import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ query: vi.fn(), write: vi.fn(), transaction: vi.fn(), create: vi.fn(), hash: vi.fn(), check: vi.fn(), send: vi.fn(), ready: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query, $transaction: mocks.transaction, $executeRaw: mocks.write } }));
vi.mock("bcryptjs", () => ({ hash: mocks.hash }));
vi.mock("@/lib/retailer-sms-verify", () => ({ retailerSmsReady: mocks.ready, startRetailerSms: mocks.send, verifyRetailerSms: mocks.check }));
import { registerRetailer, requestRetailerCode, resetRetailerPassword } from "../src/app/(auth)/retailer-account-actions";

const token = "a".repeat(64);
const phone = "0590000000";
const normalized = "+970590000000";
const payload = { name: "اسم أول ثاني رابع", shopName: "محل تجريبي", city: "مدينة", zone: "منطقة", address: "وصف المكان", latitude: 31.9, longitude: 35.2, password: "synthetic-password-1" };
const sid = `VE${"b".repeat(32)}`;
beforeEach(() => {
  vi.stubEnv("RETAILER_SELF_REGISTRATION_ENABLED", "true");
  vi.resetAllMocks();
  mocks.transaction.mockImplementation(fn => fn({ $queryRaw: mocks.query, $executeRaw: mocks.write, user: { create: mocks.create } }));
  mocks.write.mockResolvedValue(1);
  mocks.create.mockResolvedValue({ id: "u1" });
  mocks.hash.mockResolvedValue("derived-test-hash");
  mocks.ready.mockReturnValue(true);
});
afterEach(() => vi.unstubAllEnvs());
describe("retailer phone verification and recovery", () => {
  it("never sends or changes data when registration SMS is unavailable", async () => {
    mocks.ready.mockReturnValue(false);
    expect((await requestRetailerCode("register", phone)).ok).toBe(false);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("does not create an account with a bad code", async () => {
    mocks.query.mockResolvedValue([{ verificationSid: sid }]);
    mocks.check.mockResolvedValue(false);
    expect((await registerRetailer(payload, phone, token, "123456")).ok).toBe(false);
    expect(mocks.check).toHaveBeenCalledWith("register", normalized, sid, "123456");
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("persists the verified account and store together", async () => {
    mocks.query.mockResolvedValueOnce([{ verificationSid: sid }]).mockResolvedValueOnce([]);
    mocks.check.mockResolvedValue(true);
    expect(await registerRetailer(payload, phone, token, "123456")).toEqual({ ok: true });
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ phone: normalized, role: "RETAILER", passwordHash: "derived-test-hash", retailerStore: { create: { shopName: payload.shopName, city: payload.city, zone: payload.zone, address: payload.address } } }) }));
    expect(mocks.write.mock.calls[1].slice(1)).toEqual([normalized, "u1", payload.latitude, payload.longitude]);
  });
  it("does not create a duplicate of a legacy phone number", async () => {
    mocks.query.mockResolvedValueOnce([{ verificationSid: sid }]).mockResolvedValueOnce([{ id: "legacy" }]);
    mocks.check.mockResolvedValue(true);
    expect((await registerRetailer(payload, phone, token, "123456")).ok).toBe(false);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("denies SMS password reset even with a previously valid token", async () => {
    expect((await requestRetailerCode("reset", phone)).ok).toBe(false);
    expect((await resetRetailerPassword(phone, token, "123456", payload.password)).ok).toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.check).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
