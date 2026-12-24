import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { Prisma, PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { incrementStockBalance } from "@/lib/stock-balance";
import { withTransactionRetry } from "@/lib/prisma-errors";

const enabled = process.env.RUN_NULL_LOT_PG_TESTS === "true" && Boolean(process.env.DATABASE_URL);
const describeDb = enabled ? describe : describe.skip;

function testConnectionString() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/i.test(url.pathname)) {
    throw new Error("NULL-lot stock-balance test requires a dedicated local _test PostgreSQL database");
  }
  return url.href;
}

const db = enabled
  ? new PrismaClient({ adapter: new PrismaPg({ connectionString: testConnectionString(), max: 10 }) })
  : undefined;

describeDb("atomic stock balance increment with nullable lots / PostgreSQL", () => {
  afterAll(async () => { await db?.$disconnect(); });

  it("serializes 2, 10 and 20 concurrent increments into one NULL-lot balance", async () => {
    const tag = randomUUID();
    const supplier = await db!.supplier.create({ data: { name: `NULL lot ${tag}` } });
    const product = await db!.product.create({
      data: { sku: tag, name: "NULL lot concurrency", category: "Test", unitSize: "Unit", supplierId: supplier.id, wholesalePrice: 1 },
    });
    const warehouse = await db!.warehouse.create({ data: { code: tag, name: "NULL lot concurrency", city: "Test" } });
    const location = await db!.warehouseLocation.create({
      data: { warehouseId: warehouse.id, code: "REC", name: "Receiving", type: "RECEIVING" },
    });

    try {
      const run = async (lotId: string | null, count: number, bucket: "AVAILABLE" | "RESERVED" | "PICKED") => {
        const results = await Promise.all(Array.from({ length: count }, () =>
          withTransactionRetry(
            () => db!.$transaction(
              tx => incrementStockBalance(tx, {
                warehouseId: warehouse.id,
                locationId: location.id,
                productId: product.id,
                lotId,
                bucket,
                quantity: 1,
              }),
              { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 10_000, timeout: 15_000 },
            ),
            { maxAttempts: 12, baseDelayMs: 10, jitterMs: 20 },
          ),
        ));

        const balances = await db!.stockBalance.findMany({
          where: { warehouseId: warehouse.id, locationId: location.id, productId: product.id, lotId, bucket },
        });
        expect(balances).toHaveLength(1);
        expect(balances[0].quantity).toBe(count);
        expect(balances[0].version).toBe(count - 1);
        expect(results.map(result => result.previousQuantity).sort((a, b) => a - b)).toEqual(
          Array.from({ length: count }, (_, index) => index),
        );
      };

      await run(null, 2, "AVAILABLE");
      await run(null, 10, "RESERVED");
      await run(null, 20, "PICKED");
      const lot = await db!.inventoryLot.create({ data: { warehouseId: warehouse.id, productId: product.id, lotNumber: `LOT-${tag}`, unitCost: 1 } });
      await run(lot.id, 2, "AVAILABLE");
      await expect(withTransactionRetry(
        () => db!.$transaction(tx => incrementStockBalance(tx, {
          warehouseId: `wrong-${warehouse.id}`,
          locationId: location.id,
          productId: product.id,
          lotId: null,
          bucket: "AVAILABLE",
          quantity: 1,
        }), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }),
        { maxAttempts: 3, baseDelayMs: 1, jitterMs: 0 },
      )).rejects.toThrow("STOCK_BALANCE_IDENTITY_CONFLICT");
    } finally {
      await db!.stockBalance.deleteMany({ where: { warehouseId: warehouse.id } });
      await db!.inventoryLot.deleteMany({ where: { warehouseId: warehouse.id } });
      await db!.warehouseLocation.deleteMany({ where: { warehouseId: warehouse.id } });
      await db!.warehouse.delete({ where: { id: warehouse.id } });
      await db!.product.delete({ where: { id: product.id } });
      await db!.supplier.delete({ where: { id: supplier.id } });
    }
  }, 60_000);
});
