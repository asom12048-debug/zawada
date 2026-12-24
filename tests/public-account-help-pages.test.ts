import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import middleware from "@/middleware";
import { registerRetailer, requestRetailerCode, resetRetailerPassword } from "@/app/(auth)/retailer-account-actions";

vi.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get: () => { throw new Error("database must not be reached"); } }) }));
vi.mock("@/lib/retailer-sms-verify", () => ({ retailerSmsReady: () => true, startRetailerSms: vi.fn(), verifyRetailerSms: vi.fn().mockResolvedValue(true) }));
afterEach(() => vi.unstubAllEnvs());

const origin = ["http:", "", "localhost"].join("/");

describe("signed-out account help pages", () => {
  it.each(["/register", "/forgot-password", "/reset-password", "/activate-shop"])("serves %s without a session", async path => {
    vi.stubEnv("AUTH_SECRET", "help-test-secret-0123456789abcdef");
    const response = await middleware(new NextRequest(`${origin}${path}`));
    expect(response.headers.get("location")).toBeNull();
    expect(response.status).toBe(200);
  });

  it.each(["/register/extra", "/activate-shop/extra"])("does not expose future subpaths such as %s", async path => {
    vi.stubEnv("AUTH_SECRET", "help-test-secret-0123456789abcdef");
    const response = await middleware(new NextRequest(`${origin}${path}`));
    expect(response.headers.get("location")).toContain("/login");
  });

  it("keeps self-service registration and recovery closed even when an SMS provider is configured", async () => {
    vi.stubEnv("RETAILER_SELF_REGISTRATION_ENABLED", "false");
    expect((await requestRetailerCode("register", "0591234567")).ok).toBe(false);
    expect((await requestRetailerCode("reset", "0591234567")).ok).toBe(false);
    expect((await registerRetailer({}, "0591234567", "0".repeat(64), "123456")).ok).toBe(false);
    expect((await resetRetailerPassword("0591234567", "0".repeat(64), "123456", {})).ok).toBe(false);
  });
});
