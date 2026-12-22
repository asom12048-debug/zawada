import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), hash: vi.fn(), executeRaw: vi.fn(), auditRaw: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/authorize", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/authorize")>();
  return { ...actual, requireRole: mocks.requireRole };
});
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.findUnique }, $transaction: mocks.transaction, $executeRaw: mocks.auditRaw } }));
vi.mock("bcryptjs", () => ({ hash: mocks.hash }));
import { POST } from "../src/app/api/admin/users/reset-password/route";
const origin = ["https:", "", "example.test"].join("/");
const request = (userId = "target") => new Request(new URL("/api/admin/users/reset-password", origin), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId }) });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireRole.mockResolvedValue({ user: { id: "admin", role: "ADMIN" } });
  mocks.findUnique.mockResolvedValueOnce({ role: "ADMIN" }).mockResolvedValueOnce({ id: "target", passwordHash: "previous-hash" });
  mocks.hash.mockResolvedValue("bcrypt-derived-hash");
  mocks.updateMany.mockResolvedValue({ count: 1 });
  mocks.executeRaw.mockResolvedValue(1);
  mocks.auditRaw.mockResolvedValue(1);
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({ user: { updateMany: mocks.updateMany }, $executeRaw: mocks.executeRaw }));
});
describe("admin-only password recovery", () => {
  for (const [role, status] of [["anonymous", 401], ["RETAILER", 403], ["DRIVER", 403], ["ACCOUNTANT", 403]] as const) {
    it(`rejects ${role} before database access`, async () => {
      const { HttpError } = await import("@/lib/authorize");
      mocks.requireRole.mockRejectedValue(new HttpError(status, status === 401 ? "UNAUTHORIZED" : "FORBIDDEN"));
      expect((await POST(request())).status).toBe(status);
      expect(mocks.findUnique).not.toHaveBeenCalled();
      expect(mocks.transaction).not.toHaveBeenCalled();
      expect(mocks.auditRaw).not.toHaveBeenCalled();
    });
  }
  it("rejects revoked admin role and audits it", async () => {
    mocks.findUnique.mockReset().mockResolvedValue({ role: "DRIVER" });
    expect((await POST(request())).status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.auditRaw).toHaveBeenCalledTimes(1);
  });
  it("rejects self reset and audits it", async () => {
    expect((await POST(request("admin"))).status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.auditRaw).toHaveBeenCalledTimes(1);
  });
  it("rejects missing targets and audits it", async () => {
    mocks.findUnique.mockReset().mockResolvedValueOnce({ role: "ADMIN" }).mockResolvedValueOnce(null);
    expect((await POST(request())).status).toBe(404);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.auditRaw).toHaveBeenCalledTimes(1);
  });
  it("stores only the hash and writes audit in the same transaction", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.executeRaw).toHaveBeenCalledTimes(3);
    expect(mocks.auditRaw).not.toHaveBeenCalled();
    expect(mocks.updateMany).toHaveBeenCalledWith({ where: { id: "target", passwordHash: "previous-hash" }, data: { passwordHash: "bcrypt-derived-hash", passwordChangeRequired: true } });
    expect(mocks.hash).toHaveBeenCalledWith(expect.any(String), 12);
    expect(JSON.stringify(await response.json())).not.toContain("bcrypt-derived-hash");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
  it("rejects concurrent credential changes and audits it", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    expect((await POST(request())).status).toBe(409);
    expect(mocks.executeRaw).toHaveBeenCalledTimes(2);
    expect(mocks.auditRaw).toHaveBeenCalledTimes(1);
  });
  it("returns 429 when a database rate limit rejects a request and audits it", async () => {
    mocks.executeRaw.mockResolvedValueOnce(0);
    expect((await POST(request())).status).toBe(429);
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.auditRaw).toHaveBeenCalledTimes(1);
  });
  it("fails closed if success audit persistence fails", async () => {
    mocks.executeRaw.mockResolvedValueOnce(1).mockResolvedValueOnce(1).mockRejectedValueOnce(new Error("audit insert failed"));
    expect((await POST(request())).status).toBe(500);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.updateMany).toHaveBeenCalledTimes(1);
  });
  it("fails closed if denial audit persistence fails", async () => {
    mocks.auditRaw.mockRejectedValueOnce(new Error("denial audit insert failed"));
    expect((await POST(request("admin"))).status).toBe(500);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
