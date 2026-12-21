import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ query: vi.fn(), write: vi.fn(), transaction: vi.fn(), create: vi.fn(), hash: vi.fn(), check: vi.fn(), send: vi.fn(), ready: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query, $transaction: mocks.transaction, $executeRaw: mocks.write } }));
vi.mock("bcryptjs", () => ({ hash: mocks.hash }));
vi.mock("@/lib/retailer-sms-verify", () => ({ retailerSmsReady: mocks.ready, startRetailerSms: mocks.send, verifyRetailerSms: mocks.check }));
import { registerRetailer, requestRetailerCode } from "../src/app/(auth)/retailer-account-actions";
const phone = "0590000000";
const normalized = "+970590000000";
const token = "a".repeat(64);
const sid = `VE${"b".repeat(32)}`;
const payload = { name: "اسم أول ثاني رابع", shopName: "محل تجريبي", city: "مدينة", zone: "منطقة", address: "وصف المكان", latitude: 31.9, longitude: 35.2, password: "synthetic-password-1" };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.transaction.mockImplementation(fn => fn({ $queryRaw: mocks.query, $executeRaw: mocks.write, user: { create: mocks.create } }));
  mocks.write.mockResolvedValue(1);
  mocks.query.mockResolvedValue([]);
  mocks.create.mockResolvedValue({ id: "u1" });
  mocks.hash.mockResolvedValue("derived-test-hash");
  mocks.ready.mockReturnValue(true);
  mocks.send.mockResolvedValue(sid);
  mocks.check.mockResolvedValue(true);
});
describe("retailer registration integration boundaries (mocked database)", () => {
  it("rejects invalid registration before checking SMS or writing", async () => {
    expect((await registerRetailer({ ...payload, latitude: 999 }, phone, token, "123456")).ok).toBe(false);
    expect(mocks.check).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("rejects an expired or exhausted challenge without creating an account", async () => {
    mocks.query.mockResolvedValueOnce([]);
    expect((await registerRetailer(payload, phone, token, "123456")).ok).toBe(false);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("does not create an account when challenge consumption loses a race", async () => {
    mocks.query.mockResolvedValueOnce([{ verificationSid: sid }]);
    mocks.write.mockResolvedValueOnce(0);
    expect((await registerRetailer(payload, phone, token, "123456")).ok).toBe(false);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("reports failure when inserting location fails inside transaction", async () => {
    mocks.query.mockResolvedValueOnce([{ verificationSid: sid }]).mockResolvedValueOnce([]);
    mocks.write.mockResolvedValueOnce(1).mockRejectedValueOnce(new Error("database write failed"));
    expect((await registerRetailer(payload, phone, token, "123456")).ok).toBe(false);
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
  });
  it("applies SMS rate limits before contacting provider", async () => {
    mocks.write.mockResolvedValueOnce(1).mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    expect((await requestRetailerCode("register", phone)).ok).toBe(false);
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("does not send SMS for an existing registration phone", async () => {
    mocks.query.mockResolvedValueOnce([{ userId: "existing" }]);
    const result = await requestRetailerCode("register", phone);
    expect(result.ok).toBe(true);
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("stores the provider SID only when the challenge token still matches", async () => {
    expect((await requestRetailerCode("register", phone)).ok).toBe(true);
    expect(mocks.send).toHaveBeenCalledWith("register", normalized);
    const lastWrite = mocks.write.mock.calls.at(-1)!;
    expect(lastWrite[0].join("")).toContain('"tokenHash" = ');
    expect(lastWrite.slice(1)).toContain(sid);
  });
});
