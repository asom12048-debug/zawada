import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import middleware from "@/middleware";

const origin = ["http:", "", "localhost"].join("/");
const call = (path: string, ip: string, method = "GET") => middleware(new NextRequest(`${origin}${path}`, { method, headers: { "x-forwarded-for": ip } }));
const lookup = "/api/admin/users/password-recovery-lookup?q=abc";

describe("account lookup rate limit", () => {
  beforeEach(() => { vi.stubEnv("DISTRIBUTED_RATE_LIMIT_ENABLED", "false"); vi.stubEnv("AUTH_SECRET", "lookup-test-secret-0123456789abcdef"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("allows 30 searches a minute, then answers 429 with Retry-After", async () => {
    for (let i = 0; i < 30; i++) expect((await call(lookup, "203.0.113.1")).status).toBe(401);
    const blocked = await call(lookup, "203.0.113.1");
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("does not spend other users' or other routes' budgets", async () => {
    for (let i = 0; i < 31; i++) await call(lookup, "203.0.113.2");
    expect((await call(lookup, "203.0.113.3")).status).toBe(401);
    expect((await call("/api/admin/staff", "203.0.113.2")).status).toBe(401);
    expect((await call("/api/admin/staff", "203.0.113.2", "PATCH")).status).toBe(401);
  });
});
