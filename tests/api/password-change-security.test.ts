import { beforeEach, describe, expect, it, vi } from "vitest";
import { testRequest } from "../helpers/test-request";
const mocks = vi.hoisted(() => ({ session: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), compare: vi.fn(), hash: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: mocks.session }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.findUnique, updateMany: mocks.updateMany } } }));
vi.mock("bcryptjs", () => ({ compare: mocks.compare, hash: mocks.hash }));
import { POST } from "@/app/api/account/change-password/route";
const input = { currentPassword: "old-password-1234", newPassword: "New-Password-123456!", confirmPassword: "New-Password-123456!" };
const request = (body: unknown = input, type = "application/json") => new Request(testRequest("/api/account/change-password").url, { method: "POST", headers: { "content-type": type }, body: JSON.stringify(body) });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ user: { id: "user-1" } });
  mocks.findUnique.mockResolvedValue({ passwordHash: "stored-old-hash", passwordChangeRequired: true });
  mocks.compare.mockImplementation(async (password: string) => password === input.currentPassword);
  mocks.hash.mockResolvedValue("new-hash");
  mocks.updateMany.mockResolvedValue({ count: 1 });
});
describe("mandatory password rotation", () => {
  it("rejects unauthenticated changes before accessing the database", async () => {
    mocks.session.mockResolvedValue(null);
    expect((await POST(request())).status).toBe(401);
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
  it("rejects wrong current password without modifying credentials", async () => {
    mocks.compare.mockResolvedValue(false);
    expect((await POST(request())).status).toBe(403);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
  it("rejects reused password, mismatch, weak passwords and extra fields", async () => {
    expect((await POST(request({ ...input, newPassword: input.currentPassword, confirmPassword: input.currentPassword }))).status).toBe(400);
    expect((await POST(request({ ...input, confirmPassword: "different" }))).status).toBe(400);
    expect((await POST(request({ ...input, newPassword: "alllowercase123456", confirmPassword: "alllowercase123456" }))).status).toBe(400);
    expect((await POST(request({ ...input, extra: true }))).status).not.toBe(200);
    expect((await POST(request(input, "text/plain"))).status).toBe(415);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
  for (const role of ["RETAILER", "DRIVER", "ACCOUNTANT", "ADMIN"] as const) {
    it(`rotates atomically for ${role}`, async () => {
      mocks.session.mockResolvedValue({ user: { id: "user-1", role } });
      const response = await POST(request());
      expect(response.status).toBe(200);
      expect(mocks.hash).toHaveBeenCalledWith(input.newPassword, 12);
      expect(mocks.updateMany).toHaveBeenCalledWith({ where: { id: "user-1", passwordHash: "stored-old-hash" }, data: { passwordHash: "new-hash", passwordChangeRequired: false } });
      expect(JSON.stringify(await response.json())).not.toContain(input.newPassword);
    });
  }
  it("rejects a concurrent credential update instead of overwriting it", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    expect((await POST(request())).status).toBe(409);
  });
});
