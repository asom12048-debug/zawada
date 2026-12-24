import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ requireRole: vi.fn(), findFirst: vi.fn(), update: vi.fn(), shifts: vi.fn(), runs: vi.fn() }));
vi.mock("@/lib/authorize", async original => ({ ...(await original<typeof import("@/lib/authorize")>()), requireRole: mocks.requireRole }));
vi.mock("@/lib/password-mutation-origin", () => ({ assertPasswordMutationOrigin: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: (run: (tx: unknown) => unknown) => run({ user: { findFirst: mocks.findFirst, update: mocks.update }, driverShift: { count: mocks.shifts }, deliveryRun: { count: mocks.runs } }) } }));
import { PATCH } from "@/app/api/admin/staff/route";

const userId = "clq0000000000000000000001";
const request = () => new Request(`${["https:", "", "example.test"].join("/")}/api/admin/staff`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId, disabled: true }) });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireRole.mockResolvedValue({ user: { id: "admin", role: "ADMIN" } });
  mocks.findFirst.mockResolvedValue({ role: "DRIVER" });
  mocks.shifts.mockResolvedValue(0);
  mocks.runs.mockResolvedValue(0);
});

describe("staff account disable", () => {
  it("disables a driver without custody", async () => {
    expect((await PATCH(request())).status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: userId }, data: { disabledAt: expect.any(Date) } });
  });
  it.each(["shifts", "runs"] as const)("refuses a driver with open %s", async key => {
    mocks[key].mockResolvedValue(1);
    expect((await PATCH(request())).status).toBe(409);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("only targets staff accounts", async () => {
    mocks.findFirst.mockResolvedValue(null);
    expect((await PATCH(request())).status).toBe(404);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
