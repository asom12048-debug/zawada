import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ query: vi.fn(), write: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query, $executeRaw: mocks.write, $transaction: mocks.transaction } }));
import { requestRetailerCode, resetRetailerPassword } from "../src/app/(auth)/retailer-account-actions";

beforeEach(() => vi.resetAllMocks());
describe("SMS recovery disabled on server", () => {
  it("denies a reset-code request without DB access", async () => {
    expect((await requestRetailerCode("reset", "0590000000")).ok).toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it("denies direct reuse of an old reset token without mutation", async () => {
    expect((await resetRetailerPassword("0590000000", "a".repeat(64), "123456", "synthetic-password")).ok).toBe(false);
    expect(mocks.write).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
