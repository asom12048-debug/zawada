import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { testRequest } from "./helpers/test-request";

const mocks = vi.hoisted(() => ({ getToken: vi.fn(), fetch: vi.fn() }));
vi.mock("next-auth/jwt", () => ({ getToken: mocks.getToken }));
import middleware from "../src/middleware";

const check = async (path: string, role?: string) => {
  mocks.getToken.mockResolvedValueOnce(role ? { id: "actor-1", role, credentialVersion: "valid-stamp" } : null);
  return middleware(new NextRequest(testRequest(path).url));
};
const liveRole = (role: string) => mocks.fetch.mockResolvedValueOnce(Response.json({ role, passwordChangeRequired: false }));
beforeEach(() => {
  vi.stubEnv("NEXTAUTH_SECRET", "test-only-nextauth-secret");
  mocks.getToken.mockReset(); mocks.fetch.mockReset();
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.fetch.mockImplementation(async () => Response.json({ role: "ADMIN", passwordChangeRequired: false }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("active middleware role authorization", () => {
  it("redirects accountants away from admin pages and forbids admin APIs", async () => {
    liveRole("ACCOUNTANT");
    expect((await check("/admin/products", "ACCOUNTANT")).headers.get("location")).toBe(testRequest("/accounting").url);
    liveRole("ACCOUNTANT");
    expect((await check("/api/admin/products", "ACCOUNTANT")).status).toBe(403);
    liveRole("ACCOUNTANT");
    expect((await check("/api/orders", "ACCOUNTANT")).status).toBe(403);
  });
  it("allows financial roles but rejects retailers from accounting", async () => {
    liveRole("ACCOUNTANT");
    expect((await check("/api/accountant/sales-export", "ACCOUNTANT")).status).toBe(200);
    expect((await check("/accounting/shifts", "ADMIN")).status).toBe(200);
    liveRole("RETAILER");
    expect((await check("/api/accountant/zero-out-shift", "RETAILER")).status).toBe(403);
    expect((await check("/api/accountant/sales-export")).status).toBe(401);
  });
  it("enforces driver and retailer isolation", async () => {
    liveRole("RETAILER");
    expect((await check("/api/driver/stops", "RETAILER")).status).toBe(403);
    liveRole("DRIVER");
    expect((await check("/api/retailer/orders", "DRIVER")).status).toBe(403);
    liveRole("DRIVER");
    expect((await check("/driver/stops", "DRIVER")).status).toBe(200);
  });
  it("rejects missing credential versions", async () => {
    mocks.getToken.mockResolvedValueOnce({ id: "actor-1", role: "ADMIN" });
    expect((await middleware(new NextRequest(testRequest("/api/admin/products").url))).status).toBe(401);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("rejects stale credentials and uses the current DB role instead of JWT role", async () => {
    mocks.fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect((await check("/api/admin/products", "ADMIN")).status).toBe(401);
    liveRole("RETAILER");
    expect((await check("/api/admin/products", "ADMIN")).status).toBe(403);
    liveRole("ACCOUNTANT");
    expect((await check("/api/accountant/sales-export", "ADMIN")).status).toBe(200);
  });
  it("fails closed when verifier fails or returns an unknown role", async () => {
    mocks.fetch.mockRejectedValueOnce(new Error("database down"));
    expect((await check("/api/admin/products", "ADMIN")).status).toBe(503);
    liveRole("SUPERUSER");
    expect((await check("/api/admin/products", "ADMIN")).status).toBe(503);
  });
});
