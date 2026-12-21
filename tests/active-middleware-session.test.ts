import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { testRequest } from "./helpers/test-request";

const mocks = vi.hoisted(() => ({ getToken: vi.fn(), fetch: vi.fn() }));
vi.mock("next-auth/jwt", () => ({ getToken: mocks.getToken }));
import middleware from "../src/middleware";

const check = (path: string, method = "GET") => middleware(new NextRequest(testRequest(path), { method, headers: { cookie: "next-auth.session-token=example" } }));

beforeEach(() => {
  vi.stubEnv("NEXTAUTH_SECRET", "test-only-secret");
  mocks.getToken.mockReset();
  mocks.fetch.mockReset();
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.getToken.mockResolvedValue({ id: "user-1", role: "ADMIN", credentialVersion: "stamp" });
  mocks.fetch.mockResolvedValue(Response.json({ role: "ADMIN", passwordChangeRequired: false }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("active src middleware session verification", () => {
  it("allows valid sessions after checking the live account", async () => {
    expect((await check("/admin/products")).status).toBe(200);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(String(mocks.fetch.mock.calls[0][0])).toContain("/api/internal/session-state");
  });
  it("denies a password-rotated session despite a stale valid JWT", async () => {
    mocks.fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect((await check("/api/admin/products")).status).toBe(401);
  });
  it("fails closed when live account validation is unavailable", async () => {
    mocks.fetch.mockRejectedValueOnce(new Error("database offline"));
    expect((await check("/api/admin/products")).status).toBe(503);
  });
  it("rejects missing JWT claims without calling the verifier", async () => {
    mocks.getToken.mockResolvedValueOnce({ role: "ADMIN" });
    expect((await check("/api/admin/products")).status).toBe(401);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("does not recursively revalidate the internal verification endpoint", async () => {
    expect((await check("/api/internal/session-state")).status).toBe(200);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.getToken).not.toHaveBeenCalled();
  });
  it("retains public authentication access without a session", async () => {
    mocks.getToken.mockResolvedValueOnce(null);
    expect((await check("/api/auth/session")).status).toBe(200);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("rejects malformed verifier responses rather than trusting a stale role", async () => {
    mocks.fetch.mockResolvedValueOnce(Response.json({ role: "SUPERUSER" }));
    expect((await check("/api/admin/products")).status).toBe(503);
  });
  it("forces password rotation before privileged access", async () => {
    mocks.fetch.mockResolvedValueOnce(Response.json({ role: "ADMIN", passwordChangeRequired: true }));
    const response = await check("/api/admin/products");
    expect(response.status).not.toBe(200);
  });
});
