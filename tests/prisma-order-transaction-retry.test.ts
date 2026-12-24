import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));

import { prismaOrderTransactionRunner } from "@/modules/orders/infrastructure/prisma-order-transaction";

function serializationConflict() {
  return Object.assign(new Error("Serialization conflict"), { code: "P2034" });
}

describe("Prisma order transaction retry", () => {
  beforeEach(() => mocks.transaction.mockReset());

  it("retries the complete serializable unit after a commit-time conflict", async () => {
    let transactionAttempts = 0;
    let workAttempts = 0;
    mocks.transaction.mockImplementation(async (work: (tx: object) => Promise<unknown>, options: unknown) => {
      transactionAttempts++;
      const result = await work({});
      if (transactionAttempts === 1) throw serializationConflict();
      return result;
    });

    const result = await prismaOrderTransactionRunner.withTransaction(async () => {
      workAttempts++;
      return "committed";
    });

    expect(result).toBe("committed");
    expect(transactionAttempts).toBe(2);
    expect(workAttempts).toBe(2);
    expect(mocks.transaction.mock.calls.every(call => call[1] && (call[1] as { isolationLevel?: string }).isolationLevel === "Serializable")).toBe(true);
  });

  it("does not retry non-serialization failures", async () => {
    const failure = new Error("database unavailable");
    let workAttempts = 0;
    mocks.transaction.mockImplementation(async (work: (tx: object) => Promise<unknown>) => {
      await work({});
      throw failure;
    });

    await expect(prismaOrderTransactionRunner.withTransaction(async () => {
      workAttempts++;
      return "not committed";
    })).rejects.toBe(failure);

    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(workAttempts).toBe(1);
  });
});
