import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { testRequest } from "./helpers/test-request";

const mocks = vi.hoisted(() => ({ getToken: vi.fn(), fetch: vi.fn() }));
vi.mock("next-auth/jwt", () => ({ getToken: mocks.getToken }));
import middleware from "../src/middleware";
type Role = "ADMIN" | "ACCOUNTANT" | "DRIVER" | "RETAILER";
const roles: Role[] = ["ADMIN", "ACCOUNTANT", "DRIVER", "RETAILER"];
async function request(path: string, jwtRole: Role | null, databaseRole: Role = "ADMIN") {
  mocks.getToken.mockResolvedValueOnce(jwtRole ? { id: "actor-1", role: jwtRole, credentialVersion: "stamp" } : null);
  if (jwtRole) mocks.fetch.mockResolvedValueOnce(Response.json({ role: databaseRole, passwordChangeRequired: false }));
  return middleware(new NextRequest(testRequest(path).url));
}
beforeEach(() => {
  vi.stubEnv("NEXTAUTH_SECRET", "test-only-secret");
  mocks.getToken.mockReset(); mocks.fetch.mockReset();
  vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("middleware behavioral authorization", () => {
  it("allows retailer APIs only for the current retailer role", async () => {
    for (const role of roles) {
      const response = await request("/api/retailer/orders", role, role);
      expect(response.status).toBe(role === "RETAILER" ? 200 : 403);
    }
  });
  it("allows unauthenticated infrastructure health probes", async () => {
    for (const path of ["/api/health", "/api/health?mode=live"]) {
      const response = await request(path, null);
      expect(response.status).toBe(200);
    }
    expect(mocks.getToken).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("never exposes E2E-only pages or APIs when NODE_ENV is production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PLAYWRIGHT_E2E", "1");

    const api = await request("/api/products", null);
    expect(api.status).toBe(401);

    const catalog = await request("/catalog-e2e", null);
    expect(catalog.status).toBe(307);
    expect(catalog.headers.get("location")).toContain("/login");
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("rejects unauthenticated retailer API access before contacting verifier", async () => {
    const response = await request("/api/retailer/orders", null);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it.each([
    ["/api/admin", ["ADMIN"]],
    ["/api/admin/products", ["ADMIN"]],
    ["/api/admin/kpis", ["ADMIN", "ACCOUNTANT"]],
    ["/api/admin/morning-procurement", ["ADMIN", "ACCOUNTANT"]],
    ["/api/admin/warehouse/receipts", ["ADMIN", "ACCOUNTANT"]],
    ["/api/admin/warehouse/orders/ck1234567890123456789012/reserve", ["ADMIN", "ACCOUNTANT"]],
    ["/api/admin/warehouse/orders/ck1234567890123456789012/pick", ["ADMIN", "ACCOUNTANT"]],
    ["/api/admin/warehouse/reports/delivery-proofs/export", ["ADMIN", "ACCOUNTANT"]],
    ["/api/admin/warehouse/reports/delivery-proofs/export-range", ["ADMIN", "ACCOUNTANT"]],
    ["/api/admin/warehouse/orders/ck1234567890123456789012/load", ["ADMIN"]],
    ["/api/accountant/sales-export", ["ADMIN", "ACCOUNTANT"]],
    ["/api/driver/stops", ["DRIVER"]],
    ["/api/driver/assign-shift", ["ADMIN", "ACCOUNTANT"]],
    ["/api/retailer/orders", ["RETAILER"]],
    ["/api/orders", ["ADMIN", "RETAILER"]],
  ])("enforces live role matrix on %s", async (path, allowed) => {
    for (const role of roles) {
      const response = await request(path, role, role);
      expect(response.status).toBe(allowed.includes(role) ? 200 : 403);
    }
  });
  it("denies unregistered API namespaces, including similar prefixes", async () => {
    for (const path of ["/api/administrator", "/api/administrator/users", "/api/retailers", "/api/internal/other", "/api/new-sensitive-endpoint", "/api"]) {
      expect((await request(path, "RETAILER", "RETAILER")).status).toBe(403);
    }
  });
  it("preserves registered legacy API namespaces for authenticated sessions", async () => {
    for (const path of ["/api/catalog-gallery/example", "/api/catalog-media/example", "/api/field-shops/summary", "/api/field-shop-photo/example", "/api/health", "/api/products"]) {
      expect((await request(path, "ADMIN", "ADMIN")).status).toBe(200);
    }
  });
  it("uses the current database role instead of stale JWT claims", async () => {
    expect((await request("/api/admin/products", "ADMIN", "RETAILER")).status).toBe(403);
    expect((await request("/api/retailer/orders", "ADMIN", "RETAILER")).status).toBe(200);
    expect((await request("/api/admin/products", "ADMIN", "ACCOUNTANT")).status).toBe(403);
    expect((await request("/api/accountant/sales-export", "ADMIN", "ACCOUNTANT")).status).toBe(200);
    expect((await request("/api/driver/stops", "DRIVER", "RETAILER")).status).toBe(403);
  });
  it("fails closed when the live account verifier rejects or fails", async () => {
    mocks.getToken.mockResolvedValueOnce({ id: "actor-1", role: "ADMIN", credentialVersion: "stamp" });
    mocks.fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect((await middleware(new NextRequest(testRequest("/api/admin/products").url))).status).toBe(401);
    mocks.getToken.mockResolvedValueOnce({ id: "actor-1", role: "ADMIN", credentialVersion: "stamp" });
    mocks.fetch.mockRejectedValueOnce(new Error("database offline"));
    expect((await middleware(new NextRequest(testRequest("/api/admin/products").url))).status).toBe(503);
  });
});
