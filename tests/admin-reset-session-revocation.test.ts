import { beforeEach, describe, expect, it, vi } from "vitest";
import { credentialVersion, matchesCredentialVersion } from "@/lib/auth-credential-version";
const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn(), hash: vi.fn(), executeRaw: vi.fn(), transaction: vi.fn() }));
vi.mock("@/lib/authorize", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/authorize")>();
  return { ...actual, requireRole: mocks.requireRole };
});
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.findUnique }, $transaction: mocks.transaction } }));
vi.mock("bcryptjs", () => ({ hash: mocks.hash }));
import { POST } from "../src/app/api/admin/users/reset-password/route";
const origin = ["https:", "", "example.test"].join("/");
const request = () => new Request(new URL("/api/admin/users/reset-password", origin), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: "target" }) });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireRole.mockResolvedValue({ user: { id: "admin", role: "ADMIN" } });
  mocks.findUnique.mockResolvedValueOnce({ role: "ADMIN" }).mockResolvedValueOnce({ id: "target", passwordHash: "old-hash-before-admin-reset" });
  mocks.hash.mockResolvedValue("new-hash-after-admin-reset");
  mocks.updateMany.mockResolvedValue({ count: 1 });
  mocks.executeRaw.mockResolvedValue(1);
  mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback({ user: { updateMany: mocks.updateMany }, $executeRaw: mocks.executeRaw }));
});
describe("admin reset credential revocation contract", () => {
  it("replaces credential stamp and marks mandatory rotation", async () => {
    const secret = "isolated-test-signing-key";
    const oldStamp = credentialVersion("old-hash-before-admin-reset", secret);
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    const update = mocks.updateMany.mock.calls[0]?.[0];
    expect(update).toEqual({ where: { id: "target", passwordHash: "old-hash-before-admin-reset" }, data: { passwordHash: "new-hash-after-admin-reset", passwordChangeRequired: true } });
    expect(matchesCredentialVersion(oldStamp, update.data.passwordHash, secret)).toBe(false);
    expect(matchesCredentialVersion(credentialVersion(update.data.passwordHash, secret), update.data.passwordHash, secret)).toBe(true);
    expect(JSON.stringify(await response.json())).not.toContain(update.data.passwordHash);
  });
});
