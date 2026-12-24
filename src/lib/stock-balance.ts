import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;
type Bucket = "AVAILABLE" | "RESERVED" | "PICKED" | "LOADED" | "QUARANTINE" | "DAMAGED";
type StockBalanceRow = {
  id: string;
  warehouseId: string;
  locationId: string;
  productId: string;
  lotId: string | null;
  bucket: Bucket;
  quantity: number;
  version: number;
  updatedAt: Date;
};

/**
 * Atomically adds stock to one logical balance.
 *
 * The matching NULLS NOT DISTINCT unique index is installed by the
 * 20261224090000_null_lot_unique_not_distinct migration. The SQL upsert is
 * intentional: a read-then-write sequence cannot protect a missing row.
 */
export async function incrementStockBalance(
  transaction: Tx,
  input: {
    warehouseId: string;
    locationId: string;
    productId: string;
    lotId: string | null;
    bucket: Bucket;
    quantity: number;
  },
) {
  if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0 || input.quantity > 2_147_483_647) {
    throw new RangeError("STOCK_BALANCE_INCREMENT_MUST_BE_POSITIVE_INT32");
  }

  const rows = await transaction.$queryRaw<StockBalanceRow[]>\`
    INSERT INTO "StockBalance" (
      "id", "warehouseId", "locationId", "productId", "lotId",
      "bucket", "quantity", "updatedAt"
    )
    SELECT
      ${randomUUID()}, location."warehouseId", location."id",
      ${input.productId}, ${input.lotId}, ${input.bucket},
      ${input.quantity}, NOW()
    FROM "WarehouseLocation" AS location
    WHERE location."id" = ${input.locationId}
      AND location."warehouseId" = ${input.warehouseId}
    ON CONFLICT ("locationId", "productId", "lotId", "bucket")
    DO UPDATE SET
      "quantity" = "StockBalance"."quantity" + EXCLUDED."quantity",
      "version" = "StockBalance"."version" + 1,
      "updatedAt" = NOW()
    WHERE "StockBalance"."warehouseId" = EXCLUDED."warehouseId"
    RETURNING
      "id", "warehouseId", "locationId", "productId", "lotId",
      "bucket", "quantity", "version", "updatedAt"
  \`;

  const balance = rows[0];
  if (!balance) throw new Error("STOCK_BALANCE_IDENTITY_CONFLICT");
  return { balance, previousQuantity: balance.quantity - input.quantity };
}
