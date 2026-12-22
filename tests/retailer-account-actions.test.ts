import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ query: vi.fn(), write: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query, $transaction: mocks.transaction, $executeRaw: mocks.write } }));
import { registerRetailer, requestRetailerCode, resetRetailerPassword } from "../src/app/(auth)/retailer-account-actions";

const token = "a".repeat(64);
const phone = "0590000000";
const payload = { name: "اسم أول ثاني رابع", shopName: "محل تجريبي", city: "مدينة", zone: "منطقة", address: "وصف المكان", latitude: 31.9, longitude: 35.2, password: "synthetic-password-1" };

beforeEach(() => {
  vi.resetAllMocks();
});

describe("retailer SMS actions disabled after Twilio removal", () => {
  it("denies registration code requests without touching the database", async () => {
    expect((await requestRetailerCode("register", phone)).ok).toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
  });
  it("denies SMS self-registration without touching the database", async () => {
    expect((await registerRetailer(payload, phone, token, "123456")).ok).toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
  });
  it("denies SMS password reset without touching the database", async () => {
    expect((await requestRetailerCode("reset", phone)).ok).toBe(false);
    expect((await resetRetailerPassword(phone, token, "123456", payload.password)).ok).toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
  });
});
