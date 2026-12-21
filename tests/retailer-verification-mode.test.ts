import { afterEach, describe, expect, it, vi } from "vitest";
import { fieldEnrollmentVerificationMode, retailerSmsReady, retailerVerificationMode, verifyAgentPresence, verifyRetailerSms } from "@/lib/retailer-sms-verify";

afterEach(() => { vi.unstubAllEnvs(); });

describe("explicit retailer verification modes", () => {
 it("fails closed for missing or unknown mode", async () => {
  vi.stubEnv("RETAILER_VERIFICATION_MODE", "");
  expect(retailerVerificationMode()).toBeNull();
  expect(fieldEnrollmentVerificationMode()).toBeNull();
  expect(await verifyRetailerSms("register", "+970590000000", "sid", "1234")).toBe(false);
  vi.stubEnv("RETAILER_VERIFICATION_MODE", "unknown");
  expect(retailerVerificationMode()).toBeNull();
 });
 it("rejects pilot in production without exact explicit confirmation", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("RETAILER_VERIFICATION_MODE", "agent_presence");
  vi.stubEnv("RETAILER_AGENT_PRESENCE_PRODUCTION_CONFIRMED", "false");
  expect(retailerVerificationMode()).toBeNull();
  expect(verifyAgentPresence("agent-a", "+970590000000", "+970590000000", true)).toBe(false);
  vi.stubEnv("RETAILER_AGENT_PRESENCE_PRODUCTION_CONFIRMED", "TRUE");
  expect(retailerVerificationMode()).toBeNull();
  vi.stubEnv("RETAILER_AGENT_PRESENCE_PRODUCTION_CONFIRMED", "true");
  expect(retailerVerificationMode()).toBe("agent_presence");
 });
 it("requires enabled agent identity, owner consent, and exact normalized phone match", () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("RETAILER_VERIFICATION_MODE", "agent_presence");
  expect(fieldEnrollmentVerificationMode()).toBe("agent_presence");
  expect(verifyAgentPresence("agent-a", "+970590000000", "+970590000000", true)).toBe(true);
  expect(verifyAgentPresence(null, "+970590000000", "+970590000000", true)).toBe(false);
  expect(verifyAgentPresence("agent-a", "+970590000000", "+970590000001", true)).toBe(false);
  expect(verifyAgentPresence("agent-a", "+970590000000", "+970590000000", false)).toBe(false);
  expect(retailerSmsReady("reset")).toBe(false);
 });
});
