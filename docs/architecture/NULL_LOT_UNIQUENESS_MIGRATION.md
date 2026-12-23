# Nullable lot uniqueness: gated migration proposal

Do NOT apply to production automatically. PostgreSQL ordinary UNIQUE constraints permit multiple NULL values. Current `StockBalance(locationId, productId, lotId, bucket)`, `FulfillmentAllocation(fulfillmentId, orderItemId, locationId, lotId)`, and `CycleCountLine(cycleCountId, locationId, productId, lotId)` therefore need a reviewed strategy for `lotId IS NULL`.

## Mandatory read-only preflight
Run on a read-only database session and investigate every returned row:

```sql
SELECT "locationId", "productId", bucket, count(*) AS duplicates
FROM "StockBalance" WHERE "lotId" IS NULL
GROUP BY "locationId", "productId", bucket HAVING count(*) > 1;

SELECT "fulfillmentId", "orderItemId", "locationId", count(*) AS duplicates
FROM "FulfillmentAllocation" WHERE "lotId" IS NULL
GROUP BY "fulfillmentId", "orderItemId", "locationId" HAVING count(*) > 1;

SELECT "cycleCountId", "locationId", "productId", count(*) AS duplicates
FROM "CycleCountLine" WHERE "lotId" IS NULL
GROUP BY "cycleCountId", "locationId", "productId" HAVING count(*) > 1;
```

For a fuller read-only report including row IDs and quantities, use
`prisma/audits/null_lot_duplicate_preflight.sql`.

## Migration option
After resolving duplicates and verifying PostgreSQL version compatibility, use a migration-reviewed unique index with `NULLS NOT DISTINCT` for all three composite keys, or equivalent partial unique indexes for the NULL-lot subset. Do not silently merge rows: reconcile quantities, versions, movements, picked units and fulfillment history first. Build and verify indexes in a disposable copy, document locking/rollback, and only then schedule a production migration with the warehouse owner.

## Acceptance
- All three preflight queries return zero rows after reconciliation.
- Concurrent inserts with NULL lots cannot create duplicate logical balances, allocations, or cycle-count lines.
- Existing non-NULL lot behavior is preserved.
- Orders reserve/PICK/load tests and fresh migrations remain green.
- No changes to production schema are included in PR #107.
