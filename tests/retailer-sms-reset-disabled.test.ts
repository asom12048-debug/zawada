import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ query: vi.fn(), write: vi.fn(), transaction: vi.fn(), send: vi.fn(), check: vi.fn(), ready: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query, $executeRaw: mocks.write, $transaction: mocks.transaction } }));
vi.mock("@/lib/retailer-sms-verify", () => ({ retailerSmsReady: mocks.ready, startRetailerSms: mocks.send, verifyRetailerSms: mocks.check }));
import { requestRetailerCode, resetRetailerPassword } from "../src/app/(auth)/retailer-account-actions";

beforeEach(() => vi.resetAllMocks());
describe("SMS recovery disabled on server", () => {
  it("denies a reset-code request without DB or SMS access", async () => {
    expect((await requestRetailerCode("reset", "0590000000")).ok).toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it("denies direct reuse of an old reset token without mutation", async () => {
    expect((await resetRetailerPassword("0590000000", "a".repeat(64), "123456", "synthetic-password")).ok).toBe(false);
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.check).not.toHaveBeenCalled();
  });
});
