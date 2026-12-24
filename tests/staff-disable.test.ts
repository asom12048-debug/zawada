import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireRole: vi.fn(),
  lock: vi.fn(),
  lockTarget: vi.fn(),
  update: vi.fn(),
  shifts: vi.fn(),
  runs: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("@/lib/authorize", async original => ({ ...(await original<typeof import("@/lib/authorize")>()), requireRole: mocks.requireRole }));
vi.mock("@/lib/password-mutation-origin", () => ({ assertPasswordMutationOrigin: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: (run: (tx: unknown) => unknown) => run({
      $queryRaw: mocks.lock,
      user: { findFirst: mocks.lockTarget, update: mocks.update },
      driverShift: { count: mocks.shifts },
      deliveryRun: { count: mocks.runs },
      staffStatusAudit: { create: mocks.audit },
    }),
  },
}));

import { PATCH } from "@/app/api/admin/staff/route";

const userId = "clq0000000000000000000001";
const oldDisabledAt = new Date("2026-12-01T10:00:00.000Z");
const request = (disabled = true) => new Request("https://example.test/api/admin/staff", {
  method: "PATCH",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ userId, disabled }),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireRole.mockResolvedValue({ user: { id: "admin", role: "ADMIN" } });
  mocks.lock.mockResolvedValue([{ id: userId }]);
  mocks.lockTarget.mockResolvedValue({ role: "DRIVER", disabledAt: null });
  mocks.shifts.mockResolvedValue(0);
  mocks.runs.mockResolvedValue(0);
  mocks.update.mockResolvedValue({});
  mocks.audit.mockResolvedValue({});
});

describe("staff account status changes", () => {
  it("locks the target and atomically records who disabled the driver", async () => {
    const response = await PATCH(request(true));
    expect(response.status).toBe(200);
    expect(mocks.lock).toHaveBeenCalledOnce();
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: userId }, data: { disabledAt: expect.any(Date) } });
    expect(mocks.audit).toHaveBeenCalledWith({
      data: {
        actorId: "admin",
        targetUserId: userId,
        action: "DISABLE",
        previousDisabledAt: null,
        resultingDisabledAt: expect.any(Date),
      },
    });
  });

  it("records reactivation with the previous and resulting status", async () => {
    mocks.lockTarget.mockResolvedValue({ role: "ACCOUNTANT", disabledAt: oldDisabledAt });
    const response = await PATCH(request(false));
    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({ where: { id: userId }, data: { disabledAt: null } });
    expect(mocks.audit).toHaveBeenCalledWith({
      data: {
        actorId: "admin",
        targetUserId: userId,
        action: "REACTIVATE",
        previousDisabledAt: oldDisabledAt,
        resultingDisabledAt: null,
      },
    });
  });

  it("does not create duplicate audit events for an unchanged state", async () => {
    mocks.lockTarget.mockResolvedValue({ role: "DRIVER", disabledAt: oldDisabledAt });
    const response = await PATCH(request(true));
    expect(response.status).toBe(200);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it.each(["shifts", "runs"] as const)("refuses to disable a driver with open %s", async key => {
    mocks[key].mockResolvedValue(1);
    expect((await PATCH(request(true))).status).toBe(409);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("only targets staff accounts", async () => {
    mocks.lockTarget.mockResolvedValue(null);
    expect((await PATCH(request(true))).status).toBe(404);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
