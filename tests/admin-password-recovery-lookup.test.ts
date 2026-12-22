import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/authorize", async original => ({ ...(await original<typeof import("@/lib/authorize")>()), requireRole: mocks.requireRole }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.findUnique, findMany: mocks.findMany } } }));
import { GET } from "@/app/api/admin/users/password-recovery-lookup/route";
const origin = ["https:", "", "example.test"].join("/");
const request = (q: string) => new Request(`${origin}/api/admin/users/password-recovery-lookup?q=${encodeURIComponent(q)}`);
beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireRole.mockResolvedValue({ user: { id: "admin", role: "ADMIN" } });
  mocks.findUnique.mockResolvedValue({ role: "ADMIN" });
  mocks.findMany.mockResolvedValue([{ id: "target", name: "Test account", role: "DRIVER" }]);
});
describe("ADMIN recovery account lookup", () => {
  it("requires ADMIN before database access", async () => {
    const { HttpError } = await import("@/lib/authorize");
    mocks.requireRole.mockRejectedValue(new HttpError(403, "FORBIDDEN"));
    expect((await GET(request("target"))).status).toBe(403);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
  it("rechecks live ADMIN role", async () => {
    mocks.findUnique.mockResolvedValue({ role: "DRIVER" });
    expect((await GET(request("target"))).status).toBe(403);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
  it("returns limited non-sensitive fields", async () => {
    const response = await GET(request("target"));
    expect(response.status).toBe(200);
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 10, select: { id: true, name: true, role: true } }));
    expect(JSON.stringify(await response.json())).not.toContain("passwordHash");
  });
  it("rejects broad searches", async () => {
    expect((await GET(request("a"))).status).not.toBe(200);
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
});
