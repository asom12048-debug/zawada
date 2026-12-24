import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const routes = [
  "src/app/api/driver/atm-deposit/route.ts",
  "src/app/api/driver/assign-shift/route.ts",
  "src/app/api/admin/warehouse/receipts/route.ts",
  "src/app/(retailer)/retailer/reward-actions.ts",
  "src/app/(admin)/admin/field-shops/[id]/orders/[orderId]/actions.ts",
] as const;

describe("Serializable operational transaction retry contract", () => {
  it.each(routes)("retries the complete Serializable transaction in %s", path => {
    const source = readFileSync(path, "utf8");
    expect(source).toContain("withTransactionRetry(() => prisma.$transaction");
    expect(source).toContain('isolationLevel: "Serializable"');
  });

  it.each([
    ["src/app/api/driver/atm-deposit/route.ts", "ATM_DEPOSIT_CONFLICT_RETRY"],
    ["src/app/api/driver/assign-shift/route.ts", "ORDER_ASSIGNMENT_CONFLICT_RETRY"],
    ["src/app/api/admin/warehouse/receipts/route.ts", "GOODS_RECEIPT_CONFLICT_RETRY"],
  ])("returns a controlled conflict after retries are exhausted in %s", (path, code) => {
    const source = readFileSync(path, "utf8");
    expect(source).toContain('isPrismaCode(error, "P2034")');
    expect(source).toContain(code);
  });
});
