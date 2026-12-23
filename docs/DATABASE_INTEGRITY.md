# Zawada — Database Integrity & Inventory Audit (Phase 2)

**Audit Date:** 2026-12-23  
**Base Commit:** `516d6daa9271044ef12e9cd6ea1d1c8f8e354428` (`main`, verified 2026-12-23)  
**Status:** Investigation Complete — **Blocked** from production migration until real-data preflight & data-owner approval.

---

## 1. Confirmed Issue: Nullable `lotId` in `@@unique` Constraints (P0 — Critical)

### Evidence in Code
In `prisma/schema.prisma`, three models include a nullable `lotId String?` inside a standard PostgreSQL unique constraint:
1. **`StockBalance`** (`prisma/schema.prisma:362-379`):
   - `@@unique([locationId, productId, lotId, bucket])`
2. **`CycleCountLine`** (`prisma/schema.prisma:504-514`):
   - `@@unique([cycleCountId, locationId, productId, lotId])`
3. **`FulfillmentAllocation`** (`prisma/schema.prisma:554-561`):
   - `@@unique([fulfillmentId, orderItemId, locationId, lotId])`

### Concurrency Race in `src/lib/stock-balance.ts`
`incrementStockBalance` (`src/lib/stock-balance.ts:6-14`) performs a `findFirst` followed by either `update` or `create`:
```ts
const existing = await transaction.stockBalance.findFirst({
  where: { locationId: input.locationId, productId: input.productId, lotId: input.lotId, bucket: input.bucket },
});
if (existing) {
  const balance = await transaction.stockBalance.update({ ... });
  return { balance, previousQuantity: existing.quantity };
}
const balance = await transaction.stockBalance.create({ data: input });
```
When `lotId` is `null` and two concurrent transactions run:
1. Both execute `findFirst` and receive `null`.
2. Both execute `stockBalance.create(...)`.
3. PostgreSQL's default `UNIQUE` constraint evaluates `NULL != NULL`, allowing **both rows to be inserted** for the same logical `(locationId, productId, NULL, bucket)`.
4. Subsequent `findFirst` calls in `incrementStockBalance`, `confirm-order-delivery.ts`, `pick/route.ts`, and `load/route.ts` will read an arbitrary single row, causing silent inventory drift.

---

## 2. Duplicate Detection SQL (Read-Only Preflight)

Run these read-only queries against PostgreSQL **before** any migration:

```sql
-- 1. Check PostgreSQL version (must be >= 150000 for NULLS NOT DISTINCT)
SELECT current_setting('server_version_num')::int AS pg_version_num, version();

-- 2. Duplicate NULL-lot StockBalance rows
SELECT "locationId", "productId", bucket, count(*) AS row_count,
       sum(quantity) AS total_quantity, array_agg(id ORDER BY "updatedAt" ASC) AS balance_ids
FROM "StockBalance"
WHERE "lotId" IS NULL
GROUP BY "locationId", "productId", bucket
HAVING count(*) > 1;

-- 3. Duplicate NULL-lot FulfillmentAllocation rows
SELECT "fulfillmentId", "orderItemId", "locationId", count(*) AS row_count,
       array_agg(id) AS allocation_ids
FROM "FulfillmentAllocation"
WHERE "lotId" IS NULL
GROUP BY "fulfillmentId", "orderItemId", "locationId"
HAVING count(*) > 1;

-- 4. Duplicate NULL-lot CycleCountLine rows (missing from existing proposal!)
SELECT "cycleCountId", "locationId", "productId", count(*) AS row_count,
       array_agg(id) AS line_ids
FROM "CycleCountLine"
WHERE "lotId" IS NULL
GROUP BY "cycleCountId", "locationId", "productId"
HAVING count(*) > 1;
```

---

## 3. Existing Review-Only Migration Proposals

The repository already contains:
- `prisma/migration-proposals/null_lot_unique_not_distinct.sql`:
  - Verifies PostgreSQL >= 15 (`server_version_num >= 150000`).
  - Fails closed if duplicates exist in `StockBalance`, `FulfillmentAllocation`, or `CycleCountLine`.
  - Creates `UNIQUE INDEX ... NULLS NOT DISTINCT` on all three tables: `StockBalance`, `FulfillmentAllocation`, and `CycleCountLine`.
  - **Current main proposal includes:** `CycleCountLine` (`cycleCountId, locationId, productId, lotId`) as well as `StockBalance` and `FulfillmentAllocation`. The earlier statement that this table was omitted is stale and corrected by the current proposal.
- `prisma/migration-proposals/reservation_idempotency_identity.sql`:
  - Proposes `ReservationIdempotency` table with strict uniqueness and CHECK constraints.

---

## 4. Safe Remediation, Backup & Rollback Plan

1. **No Automatic Deletion:** Never auto-delete or merge duplicate `StockBalance` rows without reconciling against `StockMovement` ledger entries (`balanceBefore`, `balanceAfter`, `quantity`, `idempotencyKey`).
2. **Backup First:** Take a verified `pg_dump -Fc` snapshot before applying any migration and test restore in an isolated database.
3. **Manual Reconciliation (if duplicates exist):**
   - Freeze inventory writes for the affected warehouse/products.
   - Compare each duplicate group against `StockMovement` sums.
   - Preserve the canonical row, record an auditable reconciliation `StockMovement`, and archive/remove redundant rows only with data-owner sign-off.
4. **Apply Constraint Migration:** Promote `null_lot_unique_not_distinct.sql` (extended to include `CycleCountLine` if approved) to `prisma/migrations/`.
5. **Rollback Plan:**
   ```sql
   DROP INDEX IF EXISTS "StockBalance_null_lot_identity_guard";
   DROP INDEX IF EXISTS "FulfillmentAllocation_null_lot_identity_guard";
   DROP INDEX IF EXISTS "CycleCountLine_null_lot_identity_guard";
   ```
   (Restore from `pg_dump` if data reconciliation needs rollback.)

---

## 5. Follow-up correction on current main (2026-12-23)

The current `main` version of `prisma/migration-proposals/null_lot_unique_not_distinct.sql` was re-read at commit `516d6daa9271044ef12e9cd6ea1d1c8f8e354428`. It contains duplicate preflight checks and `NULLS NOT DISTINCT` unique indexes for all three nullable-lot identities: `StockBalance`, `FulfillmentAllocation`, and `CycleCountLine`. Therefore, the earlier gap statement in this report is obsolete. This remains a review-only proposal, not an applied migration. No production database was queried or changed.

The runtime helper `src/lib/stock-balance.ts` still performs `findFirst` followed by `update` or `create`. Existing Serializable transaction retry handles P2034, but does not by itself establish uniqueness for multiple NULL-lot rows. A complete fix must pair a database uniqueness guarantee with an atomic write path and a PostgreSQL concurrency regression test. Do not deploy the constraint until duplicate preflight and data-owner approval are complete.

## 6. Verification Status

| Check | Status |
|---|---|
| Schema & code paths inspected | **Verified** |
| Existing migration proposal audited (`CycleCountLine` gap found) | **Verified** |
| Production duplicate-row query execution | **Blocked** (requires access to target/production PostgreSQL) |
| Live migration applied | **Not Performed** (prohibited by safety constraints prior to preflight) |
