import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  aggregate: vi.fn(),
  findFirst: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/reward-unlock", () => ({ unlockedReward: vi.fn() }));

import { prismaOrderTransactionRunner } from "@/modules/orders/infrastructure/prisma-order-transaction";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.aggregate.mockResolvedValue({ _count: 2, _sum: { finalPayableCod: "125.50" } });
  mocks.findFirst.mockResolvedValue({ createdAt: new Date("2026-12-24T10:00:00.000Z") });
  const tx = { order: { aggregate: mocks.aggregate, findFirst: mocks.findFirst } };
  mocks.transaction.mockImplementation((work: (transaction: typeof tx) => Promise<unknown>) => work(tx));
});

describe("Prisma order activity limits", () => {
  it("excludes cancelled and postponed/closed orders from daily count and spend", async () => {
    const dayStart = new Date("2026-12-24T00:00:00.000Z");
    let result: unknown;
    await prismaOrderTransactionRunner.withTransaction(async transaction => {
      result = await transaction.getActivity("store-1", dayStart);
      return result;
    });

    expect(mocks.aggregate).toHaveBeenCalledWith({
      where: {
        retailerId: "store-1",
        status: { notIn: ["POSTPONED_CLOSED", "CANCELLED"] },
        createdAt: { gte: dayStart },
      },
      _count: true,
      _sum: { finalPayableCod: true },
    });
    expect(result).toEqual({
      dailyCount: 2,
      dailyPayable: "125.50",
      lastOrderAt: new Date("2026-12-24T10:00:00.000Z"),
    });
  });
});
