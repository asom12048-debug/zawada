import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { testRequest } from "./helpers/test-request";

const mocks = vi.hoisted(() => ({ getToken: vi.fn(), fetch: vi.fn() }));
vi.mock("next-auth/jwt", () => ({ getToken: mocks.getToken }));
import middleware from "../src/middleware";

type Role = "ADMIN" | "ACCOUNTANT" | "DRIVER" | "RETAILER";

async function request(path: string, jwtRole: Role | null, databaseRole: Role = "ADMIN") {
  mocks.getToken.mockResolvedValueOnce(jwtRole ? { id: "actor-1", role: jwtRole, credentialVersion: "stamp" } : null);
  mocks.fetch.mockResolvedValueOnce(Response.json({ role: databaseRole }));
  return middleware(new NextRequest(testRequest(path).url));
}

beforeEach(() => {
  vi.stubEnv("NEXTAUTH_SECRET", "test-only-secret");
  mocks.getToken.mockReset();
  mocks.fetch.mockReset();
  vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("middleware behavioral authorization", () => {
  it("allows an authenticated retailer to use retailer APIs", async () => {
    expect((await request("/api/retailer/orders", "RETAILER", "RETAILER")).status).toBe(200);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });

  it("rejects a driver attempting to access retailer APIs", async () => {
    const response = await request("/api/retailer/orders", "DRIVER", "DRIVER");
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });

  it("rejects unauthenticated retailer API access before checking the database", async () => {
    const response = await request("/api/retailer/orders", null);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("protects both the admin API root and nested admin routes", async () => {
    expect((await request("/api/admin", "RETAILER", "RETAILER")).status).toBe(403);
    expect((await request("/api/admin/products", "RETAILER", "RETAILER")).status).toBe(403);
    expect((await request("/api/admin", "ADMIN", "ADMIN")).status).toBe(200);
    expect((await request("/api/admin/products", "ADMIN", "ADMIN")).status).toBe(200);
  });

  it("does not confuse a similarly prefixed route with the admin namespace", async () => {
    // This path is not an admin route; it still requires a valid session.
    expect((await request("/api/administrator", "RETAILER", "RETAILER")).status).toBe(200);
    expect((await request("/api/administrator", null)).status).toBe(401);
  });

  it("authorizes using the current database role rather than a stale JWT role", async () => {
    expect((await request("/api/admin/products", "ADMIN", "RETAILER")).status).toBe(403);
    expect((await request("/api/retailer/orders", "ADMIN", "RETAILER")).status).toBe(200);
  });

  it("fails closed if live account verification is unavailable", async () => {
    mocks.getToken.mockResolvedValueOnce({ id: "actor-1", role: "ADMIN", credentialVersion: "stamp" });
    mocks.fetch.mockRejectedValueOnce(new Error("database offline"));
    expect((await middleware(new NextRequest(testRequest("/api/admin/products").url))).status).toBe(503);
  });
});
