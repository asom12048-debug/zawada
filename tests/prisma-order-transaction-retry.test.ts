import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/modules/orders/infrastructure/prisma-order-transaction.ts", "utf8");

describe("Prisma order transaction retry", () => {
  it("wraps the complete transaction callback in bounded retry", () => {
    const start = source.indexOf("return withTransactionRetry(() => prisma.$transaction(async tx => {");
    const end = source.indexOf("}, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));");
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
  });

  it("keeps all transaction-scoped operations inside the retry boundary", () => {
    const start = source.indexOf("return withTransactionRetry(() => prisma.$transaction(async tx => {");
    const end = source.indexOf("}, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));");
    const transaction = source.slice(start, end);
    expect(transaction).toContain("return work(scoped)");
    expect(transaction).toContain("tx.order.create");
    expect(transaction).toContain("tx.cashbackLedger.create");
  });
});
