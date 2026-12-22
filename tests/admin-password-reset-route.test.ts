import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), hash: vi.fn() }));
vi.mock("@/lib/authorize", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/authorize")>();
  return { ...actual, requireRole: mocks.requireRole };
});
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.findUnique, updateMany: mocks.updateMany } } }));
vi.mock("bcryptjs", () => ({ hash: mocks.hash }));
import { POST } from "../src/app/api/admin/users/reset-password/route";

const testOrigin = ["https:", "", "example.test"].join("/");
const request = (userId = "target") => new Request(new URL("/api/admin/users/reset-password", testOrigin), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId }) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireRole.mockResolvedValue({ user: { id: "admin", role: "ADMIN" } });
  mocks.findUnique.mockResolvedValueOnce({ role: "ADMIN" }).mockResolvedValueOnce({ id: "target", passwordHash: "previous-hash" });
  mocks.hash.mockResolvedValue("bcrypt-derived-hash");
  mocks.updateMany.mockResolvedValue({ count: 1 });
});

describe("admin-only password recovery", () => {
  for (const [role, status] of [["anonymous", 401], ["RETAILER", 403], ["DRIVER", 403], ["ACCOUNTANT", 403]] as const) {
    it(`rejects ${role} without touching the database`, async () => {
      const { HttpError } = await import("@/lib/authorize");
      mocks.requireRole.mockRejectedValue(new HttpError(status, status === 401 ? "UNAUTHORIZED" : "FORBIDDEN"));
      const response = await POST(request());
      expect(response.status).toBe(status);
      expect(mocks.findUnique).not.toHaveBeenCalled();
      expect(mocks.updateMany).not.toHaveBeenCalled();
    });
  }
  it("rejects stale admin sessions whose live database role was revoked", async () => {
    mocks.findUnique.mockReset().mockResolvedValue({ role: "DRIVER" });
    expect((await POST(request())).status).toBe(403);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
  it("rejects self reset", async () => {
    expect((await POST(request("admin"))).status).toBe(403);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
  it("rejects unknown targets", async () => {
    mocks.findUnique.mockReset().mockResolvedValueOnce({ role: "ADMIN" }).mockResolvedValueOnce(null);
    expect((await POST(request())).status).toBe(404);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
  it("issues one temporary credential, hashes it, and requires password change", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(JSON.stringify(result)).not.toContain("bcrypt-derived-hash");
    expect(mocks.hash).toHaveBeenCalledWith(expect.any(String), 12);
    expect(mocks.updateMany).toHaveBeenCalledWith({ where: { id: "target", passwordHash: "previous-hash" }, data: { passwordHash: "bcrypt-derived-hash", passwordChangeRequired: true } });
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
  it("rejects a concurrent credential change instead of overwriting it or returning an unusable password", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    const response = await POST(request());
    expect(response.status).toBe(409);
    expect(JSON.stringify(await response.json())).not.toContain("bcrypt-derived-hash");
  });
});
