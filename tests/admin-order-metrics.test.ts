import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ aggregate: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { order: { aggregate: mocks.aggregate } } }));

import { loadAdminOrderMetrics } from "@/lib/admin-order-metrics";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.aggregate.mockResolvedValue({ _count: 3, _sum: { finalPayableCod: "250.00" } });
});

describe("admin order metrics", () => {
  it("excludes postponed/closed and cancelled orders from GMV and order counts", async () => {
    await loadAdminOrderMetrics();
    expect(mocks.aggregate).toHaveBeenCalledWith({
      where: { status: { notIn: ["POSTPONED_CLOSED", "CANCELLED"] } },
      _sum: { finalPayableCod: true },
      _count: true,
    });
  });
});
