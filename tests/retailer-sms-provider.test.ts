import { afterEach, describe, expect, it, vi } from "vitest";
import { retailerSmsReady, startRetailerSms, verifyRetailerSms } from "../src/lib/retailer-sms-verify";

describe("clean baseline SMS adapter", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("keeps SMS unavailable until a replacement provider is deliberately installed", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("RETAILER_VERIFICATION_MODE", "sms");
    expect(retailerSmsReady("register")).toBe(false);
    expect(retailerSmsReady("reset")).toBe(false);
    expect(await startRetailerSms("register", "+970590000000")).toBeNull();
    expect(await verifyRetailerSms("register", "+970590000000", "sid", "123456")).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not activate a legacy provider when stale environment variables remain", () => {
    vi.stubEnv("RETAILER_VERIFICATION_MODE", "twilio");
    vi.stubEnv("TWILIO_VERIFY_REGISTER_SID", "VA" + "a".repeat(32));
    vi.stubEnv("TWILIO_VERIFY_RESET_SID", "VA" + "b".repeat(32));
    vi.stubEnv("TWILIO_VERIFY_API_KEY", "SK" + "c".repeat(32));
    vi.stubEnv("TWILIO_VERIFY_API_SECRET", "stale-secret");
    expect(retailerSmsReady("register")).toBe(false);
  });
});
