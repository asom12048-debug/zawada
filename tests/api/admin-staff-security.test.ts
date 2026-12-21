import { beforeEach, describe, expect, it, vi } from "vitest";
import { compare } from "bcryptjs";
import { testRequest } from "../helpers/test-request";

const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), findMany: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/authorize", async importOriginal => ({ ...(await importOriginal<typeof import("@/lib/authorize")>()), requireRole: mocks.requireRole }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findMany: mocks.findMany, create: mocks.create } } }));
import { GET, POST } from "@/app/api/admin/staff/route";

const endpoint = () => testRequest("/api/admin/staff").url;
const request = (data: unknown, contentType = "application/json") => new Request(endpoint(), { method: "POST", headers: { "content-type": contentType }, body: JSON.stringify(data) });
const valid = { email: "ACCOUNTANT@EXAMPLE.COM", name: "Test Accountant", role: "ACCOUNTANT", temporaryPassword: "temporary-password-1234" };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireRole.mockResolvedValue({ user: { id: "admin-1", role: "ADMIN" } });
  mocks.findMany.mockResolvedValue([]);
  mocks.create.mockResolvedValue({ id: "staff-1", email: "accountant@example.com", name: "Test Accountant", role: "ACCOUNTANT", passwordChangeRequired: true });
});

describe("admin staff authorization and provisioning", () => {
  it("checks ADMIN before listing or creating staff", async () => {
    await GET(new Request(endpoint()));
    await POST(request(valid));
    expect(mocks.requireRole).toHaveBeenCalledTimes(2);
    expect(mocks.requireRole).toHaveBeenNthCalledWith(1, ["ADMIN"]);
    expect(mocks.requireRole).toHaveBeenNthCalledWith(2, ["ADMIN"]);
  });
  it("does not query or write staff when authorization fails", async () => {
    mocks.requireRole.mockRejectedValue(new Error("FORBIDDEN"));
    expect((await GET(new Request(endpoint()))).status).not.toBe(200);
    expect((await POST(request(valid))).status).not.toBe(201);
    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejects admin role escalation and extra input fields", async () => {
    for (const payload of [{ ...valid, role: "ADMIN" }, { ...valid, isAdmin: true }]) {
      expect((await POST(request(payload))).status).not.toBe(201);
    }
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejects non-JSON and short temporary passwords before database writes", async () => {
    expect((await POST(request(valid, "text/plain"))).status).toBe(415);
    expect((await POST(request({ ...valid, temporaryPassword: "short" }))).status).not.toBe(201);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("stores only a hash and requires rotation, without exposing the temporary password", async () => {
    const response = await POST(request(valid));
    expect(response.status).toBe(201);
    const args = mocks.create.mock.calls[0][0];
    expect(args.data.email).toBe("accountant@example.com");
    expect(args.data.passwordChangeRequired).toBe(true);
    expect(args.data.passwordHash).not.toBe(valid.temporaryPassword);
    expect(await compare(valid.temporaryPassword, args.data.passwordHash)).toBe(true);
    expect(JSON.stringify(await response.json())).not.toContain(valid.temporaryPassword);
    expect(args.select).not.toHaveProperty("passwordHash");
  });
  it("lists only staff roles and never selects password hashes", async () => {
    expect((await GET(new Request(endpoint()))).status).toBe(200);
    expect(mocks.findMany.mock.calls[0][0].where.role.in).toEqual(["ACCOUNTANT", "DRIVER"]);
    expect(mocks.findMany.mock.calls[0][0].select).not.toHaveProperty("passwordHash");
  });
});
