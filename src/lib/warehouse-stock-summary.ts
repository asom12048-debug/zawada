export const LOW_STOCK_THRESHOLD = 10;

type BucketTotal = { productId: string; bucket: string; _sum: { quantity: number | null } };

/** Summarizes per-product bucket totals over every active product, including products with no balance rows. */
export function summarizeStock(activeProductIds: readonly string[], totals: readonly BucketTotal[]) {
  const available = new Map<string, number>(activeProductIds.map(id => [id, 0]));
  const reserved = new Map<string, number>();
  let totalAvailable = 0;
  let totalReserved = 0;
  for (const row of totals) {
    if (!available.has(row.productId)) continue;
    const quantity = row._sum.quantity ?? 0;
    if (row.bucket === "AVAILABLE") { totalAvailable += quantity; available.set(row.productId, (available.get(row.productId) ?? 0) + quantity); }
    else if (row.bucket === "RESERVED") { totalReserved += quantity; reserved.set(row.productId, (reserved.get(row.productId) ?? 0) + quantity); }
  }
  const lowStock = [...available]
    .filter(([, quantity]) => quantity <= LOW_STOCK_THRESHOLD)
    .map(([productId, quantity]) => ({ productId, available: quantity, reserved: reserved.get(productId) ?? 0 }))
    .sort((a, b) => a.available - b.available || a.productId.localeCompare(b.productId));
  return { totalAvailable, totalReserved, lowStock };
}
