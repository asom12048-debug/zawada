import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { credentialVersion } from "@/lib/auth-credential-version";
import { GET } from "../../src/app/api/internal/session-state/route";
import { testRequest } from "../helpers/test-request";

const mocks = vi.hoisted(() => ({ getToken: vi.fn(), findUnique: vi.fn() }));
vi.mock("next-auth/jwt", () => ({ getToken: mocks.getToken }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.findUnique } } }));

const secret = "test-only-secret-for-session-revalidation";
const request = () => new NextRequest(testRequest("/api/internal/session-state"));

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", secret);
  vi.stubEnv("AUTH_SECRET", secret);
  mocks.getToken.mockReset();
  mocks.findUnique.mockReset();
  mocks.getToken.mockResolvedValue({ id: "user-1", role: "ADMIN", credentialVersion: credentialVersion("old-hash", secret) });
  mocks.findUnique.mockResolvedValue({ passwordHash: "old-hash", role: "ADMIN", passwordChangeRequired: false });
});
afterEach(() => vi.unstubAllEnvs());

describe("live session-state verification", () => {
  it("accepts an unchanged password and role", async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ role: "ADMIN", passwordChangeRequired: false });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-request-id")).toBeTruthy();
    expect(mocks.findUnique).toHaveBeenCalledWith({ where: { id: "user-1" }, select: { passwordHash: true, role: true, passwordChangeRequired: true, disabledAt: true } });
  });
  it("revokes an existing token immediately after a password hash change", async () => {
    mocks.findUnique.mockResolvedValue({ passwordHash: "new-hash", role: "ADMIN", passwordChangeRequired: false });
    expect((await GET(request())).status).toBe(401);
  });
  it("returns the current role after demotion, not the stale JWT role", async () => {
    mocks.findUnique.mockResolvedValue({ passwordHash: "old-hash", role: "RETAILER", passwordChangeRequired: false });
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ role: "RETAILER", passwordChangeRequired: false });
  });
  it("reports mandatory password rotation", async () => {
    mocks.findUnique.mockResolvedValue({ passwordHash: "old-hash", role: "ADMIN", passwordChangeRequired: true });
    expect(await (await GET(request())).json()).toEqual({ role: "ADMIN", passwordChangeRequired: true });
  });
  it("rejects deleted accounts and malformed sessions", async () => {
    mocks.findUnique.mockResolvedValueOnce(null);
    expect((await GET(request())).status).toBe(401);
    mocks.getToken.mockResolvedValueOnce({ id: "user-1", role: "ADMIN" });
    expect((await GET(request())).status).toBe(401);
  });
  it("revokes an existing token once the account is disabled", async () => {
    mocks.findUnique.mockResolvedValue({ passwordHash: "old-hash", role: "ADMIN", passwordChangeRequired: false, disabledAt: new Date() });
    expect((await GET(request())).status).toBe(401);
  });
  it("fails closed on database errors", async () => {
    mocks.findUnique.mockRejectedValueOnce(new Error("database unavailable"));
    expect((await GET(request())).status).toBe(503);
  });
});
