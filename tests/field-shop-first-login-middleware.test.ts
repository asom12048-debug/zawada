import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { testRequest } from "./helpers/test-request";

const mocks = vi.hoisted(() => ({ getToken: vi.fn(), fetch: vi.fn() }));
vi.mock("next-auth/jwt", () => ({ getToken: mocks.getToken }));
import middleware from "../src/middleware";

beforeEach(() => {
  vi.stubEnv("NEXTAUTH_SECRET", "test-only-secret");
  mocks.getToken.mockReset();
  mocks.fetch.mockReset();
  vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function pending(path: string) {
  mocks.getToken.mockResolvedValueOnce({ id: "retailer-fixture", credentialVersion: "test-stamp", role: "RETAILER" });
  mocks.fetch.mockResolvedValueOnce(Response.json({ role: "RETAILER", passwordChangeRequired: true }));
  return middleware(new NextRequest(testRequest(path).url));
}

describe("field shop forced password change", () => {
  it("redirects a retailer to change-password before showing a protected page", async () => {
    const response = await pending("/retailer/orders");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/change-password");
  });
  it("returns API 403 before password change", async () => {
    const response = await pending("/api/retailer/orders");
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
  });
  it("allows the change-password endpoint while rotation is pending", async () => {
    expect((await pending("/api/account/change-password")).status).toBe(200);
  });
});
