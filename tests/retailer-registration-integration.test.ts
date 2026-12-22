import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ query: vi.fn(), write: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query, $transaction: mocks.transaction, $executeRaw: mocks.write } }));
import { registerRetailer, requestRetailerCode } from "../src/app/(auth)/retailer-account-actions";

const phone = "0590000000";
const token = "a".repeat(64);
const payload = { name: "اسم أول ثاني رابع", shopName: "محل تجريبي", city: "مدينة", zone: "منطقة", address: "وصف المكان", latitude: 31.9, longitude: 35.2, password: "synthetic-password-1" };

beforeEach(() => {
  vi.resetAllMocks();
});

describe("retailer registration integration boundaries (SMS disabled)", () => {
  it("rejects SMS code requests without writing or querying", async () => {
    expect((await requestRetailerCode("register", phone)).ok).toBe(false);
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("rejects SMS registration attempts without writing or querying", async () => {
    expect((await registerRetailer(payload, phone, token, "123456")).ok).toBe(false);
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
