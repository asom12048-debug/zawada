import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ agent: vi.fn(), sms: vi.fn(), query: vi.fn(), transaction: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/shop-field-agents", () => ({ currentFieldAgent: mocks.agent }));
vi.mock("@/app/(auth)/retailer-account-actions", () => ({ requestRetailerCode: mocks.sms }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: mocks.query, $transaction: mocks.transaction } }));
vi.mock("@/lib/security-audit", () => ({ securityAudit: mocks.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { enrollFieldShop, sendFieldShopCode } from "../src/app/(driver)/driver/shops/actions";

beforeEach(() => {
 vi.resetAllMocks();
 vi.stubEnv("NODE_ENV", "test");
 vi.stubEnv("RETAILER_VERIFICATION_MODE", "agent_presence");
 mocks.agent.mockResolvedValue("agent-fixture");
});
afterEach(() => { vi.unstubAllEnvs(); });

function form(confirmedPhone: string, ownerPresent: boolean) {
 const data = new FormData();
 data.set("name", "أحمد محمد خالد محمود");
 data.set("shopName", "محل تجريبي");
 data.set("city", "غزة");
 data.set("zone", "الرمال");
 data.set("address", "شارع تجريبي في المدينة");
 data.set("latitude", "31.5");
 data.set("longitude", "34.4");
 data.set("phone", "+970590000000");
 data.set("confirmedPhone", confirmedPhone);
 data.set("ownerPresent", ownerPresent ? "true" : "false");
 return data;
}

describe("field enrollment pilot action authorization and audit", () => {
 it("does not allow SMS request to silently fall back to pilot", async () => {
  expect((await sendFieldShopCode("+970590000000")).ok).toBe(false);
  expect(mocks.sms).not.toHaveBeenCalled();
 });
 it("rejects missing agent and records denied mode without DB writes", async () => {
  mocks.agent.mockResolvedValue(null);
  expect((await enrollFieldShop(form("+970590000000", true))).ok).toBe(false);
  expect(mocks.audit).toHaveBeenCalledWith(undefined, expect.objectContaining({ action: "FIELD_SHOP_ENROLLMENT", result: "DENIED", metadata: { verificationMode: "agent_presence" } }));
  expect(mocks.transaction).not.toHaveBeenCalled();
 });
 it("rejects unconfirmed or mismatched owner phone without DB writes and audits", async () => {
  expect((await enrollFieldShop(form("+970590000001", true))).ok).toBe(false);
  expect((await enrollFieldShop(form("+970590000000", false))).ok).toBe(false);
  expect(mocks.audit).toHaveBeenCalledTimes(2);
  expect(mocks.transaction).not.toHaveBeenCalled();
 });
 it("fails closed when mode is unset", async () => {
  vi.stubEnv("RETAILER_VERIFICATION_MODE", "");
  expect((await enrollFieldShop(form("+970590000000", true))).ok).toBe(false);
  expect(mocks.audit).toHaveBeenCalledWith(undefined, expect.objectContaining({ metadata: { verificationMode: "unconfigured" } }));
 });
});
