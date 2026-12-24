# Nullable lot uniqueness: migration and runtime write path

PostgreSQL ordinary UNIQUE constraints permit multiple NULL values. The schema's existing unique identities for `StockBalance(locationId, productId, lotId, bucket)`, `FulfillmentAllocation(fulfillmentId, orderItemId, locationId, lotId)`, and `CycleCountLine(cycleCountId, locationId, productId, lotId)` therefore do not by themselves guarantee one logical row when `lotId IS NULL`.

## Implemented on `main` — production rollout still gated

PR #165 merged the migration and atomic runtime helper into `main` in commit `57fd05d33a958b8bfceece8843d90bcf6e85a690` on 2026-12-24. All 27 GitHub checks on the merge commit passed. CI exercises a clean disposable PostgreSQL database; it does not inspect production data or authorize deployment.

The migration `20261224090000_null_lot_unique_not_distinct`:

- Requires PostgreSQL 15 or newer.
- Fails before creating indexes if duplicate NULL-lot identities exist in any of the three tables.
- Creates SQL-managed unique indexes with `NULLS NOT DISTINCT` for all three identities.
- Runs inside the repository's custom migration runner transaction, so a failed index creation rolls back the entire migration.

The runtime helper `src/lib/stock-balance.ts` is changed from read-then-write to a single PostgreSQL `INSERT ... ON CONFLICT ... DO UPDATE ... RETURNING`. The operation increments quantity and version atomically, updates `updatedAt`, returns the exact pre-increment quantity for the stock movement ledger, and rejects a conflicting warehouse identity. The NULL-lot arbiter index is a required dependency: do not deploy the helper without the migration.

The code is merged on `main`; it has **not** been applied to production. Do not deploy the migration until the mandatory read-only preflight, data reconciliation if needed, backup/restore rehearsal, and warehouse/data-owner approval below are complete.

## Mandatory read-only preflight

Run on a read-only database session and investigate every returned row:

```sql
SELECT "locationId", "productId", bucket, count(*) AS duplicates,
       sum(quantity) AS total_quantity, array_agg(id ORDER BY "updatedAt" ASC) AS balance_ids
FROM "StockBalance" WHERE "lotId" IS NULL
GROUP BY "locationId", "productId", bucket HAVING count(*) > 1;

SELECT "fulfillmentId", "orderItemId", "locationId", count(*) AS duplicates,
       array_agg(id) AS allocation_ids
FROM "FulfillmentAllocation" WHERE "lotId" IS NULL
GROUP BY "fulfillmentId", "orderItemId", "locationId" HAVING count(*) > 1;

SELECT "cycleCountId", "locationId", "productId", count(*) AS duplicates,
       array_agg(id) AS line_ids
FROM "CycleCountLine" WHERE "lotId" IS NULL
GROUP BY "cycleCountId", "locationId", "productId" HAVING count(*) > 1;
```

For a fuller read-only report including row IDs and quantities, use `prisma/audits/null_lot_duplicate_preflight.sql`.

## Prisma schema-management constraint

Prisma ORM 7 does not model PostgreSQL `NULLS NOT DISTINCT` as a schema-level `@@unique` option. The special indexes are therefore SQL-managed by the repository's custom migration runner; the ordinary `@@unique` declarations remain in the Prisma schema for the generated compound selectors and non-NULL identities. Do not assume Prisma schema introspection or a generated compound selector alone guarantees NULLS NOT DISTINCT behavior.

Before production deployment, verify schema validation/client generation against the exact lockfile, and rehearse the custom migration and subsequent schema merge/deploy on a restored sanitized database. Confirm no tooling drops or duplicates the custom indexes.

References: [Prisma ORM 7 schema reference](https://www.prisma.io/docs/orm/v7/reference/prisma-schema-reference) and [Prisma ORM 7 index configuration](https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/indexes).

## Acceptance

- All three read-only preflight queries return zero rows after reconciliation.
- The migration creates exactly three valid unique NULLS NOT DISTINCT indexes.
- Concurrent helper calls with NULL lot IDs produce exactly one balance row and correct previous quantities.
- Existing non-NULL lot behavior is preserved.
- Reservation, pick, load, delivery and cycle-count regression suites remain green.
- No production database is queried or modified by CI.
