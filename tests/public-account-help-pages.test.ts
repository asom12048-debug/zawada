import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import middleware from "@/middleware";
import { registerRetailer, requestRetailerCode } from "@/app/(auth)/retailer-account-actions";

vi.mock("@/lib/prisma", () => ({ prisma: new Proxy({}, { get: () => { throw new Error("database must not be reached"); } }) }));

const origin = ["http:", "", "localhost"].join("/");

describe("signed-out account help pages", () => {
  it.each(["/register", "/forgot-password", "/reset-password", "/activate-shop"])("serves %s without a session", async path => {
    vi.stubEnv("AUTH_SECRET", "help-test-secret-0123456789abcdef");
    const response = await middleware(new NextRequest(`${origin}${path}`));
    expect(response.headers.get("location")).toBeNull();
    expect(response.status).toBe(200);
    vi.unstubAllEnvs();
  });

  it("keeps self-service registration and recovery closed, without touching the database", async () => {
    for (const purpose of ["register", "reset"] as const) expect((await requestRetailerCode(purpose, "0591234567")).ok).toBe(false);
    expect((await registerRetailer({}, "0591234567", "0".repeat(64), "123456")).ok).toBe(false);
  });
});
