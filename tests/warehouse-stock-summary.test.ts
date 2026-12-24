import { describe, expect, it } from "vitest";
import { summarizeStock } from "@/lib/warehouse-stock-summary";

const row = (productId: string, bucket: string, quantity: number) => ({ productId, bucket, _sum: { quantity } });

describe("warehouse stock summary", () => {
  it("counts every active product, not only the first 100", () => {
    const ids = Array.from({ length: 150 }, (_, i) => `p${i}`);
    const summary = summarizeStock(ids, ids.flatMap(id => [row(id, "AVAILABLE", 20), row(id, "RESERVED", 2)]));
    expect(summary).toEqual({ totalAvailable: 3000, totalReserved: 300, lowStock: [] });
  });

  it("preserves negative quantities and sums bucket rows without clamping", () => {
    const summary = summarizeStock(["p"], [row("p", "AVAILABLE", -3), row("p", "AVAILABLE", 5), row("p", "RESERVED", -2)]);
    expect(summary.totalAvailable).toBe(2);
    expect(summary.totalReserved).toBe(-2);
    expect(summary.lowStock).toEqual([{ productId: "p", available: 2, reserved: -2 }]);
  });

  it("flags products without balances and ignores inactive products and other buckets", () => {
    const summary = summarizeStock(["a", "b", "c"], [row("a", "AVAILABLE", 11), row("b", "AVAILABLE", 10), row("b", "DAMAGED", 99), row("inactive", "AVAILABLE", 500), row("b", "RESERVED", 4)]);
    expect(summary.totalAvailable).toBe(21);
    expect(summary.lowStock).toEqual([{ productId: "c", available: 0, reserved: 0 }, { productId: "b", available: 10, reserved: 4 }]);
  });
});
