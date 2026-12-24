import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ query: vi.fn(), write: vi.fn(), transaction: vi.fn(), send: vi.fn(), check: vi.fn(), ready: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query, $transaction: mocks.transaction, $executeRaw: mocks.write } }));
vi.mock("@/lib/retailer-sms-verify", () => ({ retailerSmsReady: mocks.ready, startRetailerSms: mocks.send, verifyRetailerSms: mocks.check }));
import { registerRetailer, requestRetailerCode } from "../src/app/(auth)/retailer-account-actions";

const payload = { name: "اسم أول ثاني رابع", shopName: "محل تجريبي", city: "مدينة", zone: "منطقة", address: "وصف المكان", latitude: 31.9, longitude: 35.2, password: "synthetic-password-1" };

beforeEach(() => {
  vi.stubEnv("RETAILER_SELF_REGISTRATION_ENABLED", "false");
  vi.resetAllMocks();
  mocks.ready.mockReturnValue(false);
});
afterEach(() => vi.unstubAllEnvs());

describe("retailer registration stays disabled unless explicitly enabled", () => {
  it("refuses registration-code requests without database or network access", async () => {
    const result = await requestRetailerCode("register", "0590000000");
    expect(result.ok).toBe(false);
    expect(mocks.ready).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("refuses direct registration action calls before challenge queries or writes", async () => {
    const result = await registerRetailer(payload, "0590000000", "a".repeat(64), "123456");
    expect(result.ok).toBe(false);
    expect(mocks.ready).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.check).not.toHaveBeenCalled();
  });

  it("does not fall back to a different verification mode", async () => {
    mocks.ready.mockReturnValue(false);
    expect((await requestRetailerCode("reset", "0590000000")).ok).toBe(false);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
