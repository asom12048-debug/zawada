# Zawada — Database Integrity & Inventory Audit

**Audit Date:** 2026-12-24  
**Status:** Runtime fix and fail-closed migration prepared on a draft PR; production deployment remains blocked on read-only target preflight and data-owner approval.

## 1. Confirmed issue: nullable lot identity

The schema declares nullable `lotId` in the unique identities of:

- `StockBalance(locationId, productId, lotId, bucket)`
- `FulfillmentAllocation(fulfillmentId, orderItemId, locationId, lotId)`
- `CycleCountLine(cycleCountId, locationId, productId, lotId)`

PostgreSQL's default unique semantics allow multiple rows when a constrained value is NULL. In `src/lib/stock-balance.ts`, the former read-then-write sequence could observe no row in two concurrent transactions and create duplicate logical balances. Later `findFirst` reads could then select an arbitrary duplicate and produce incorrect balance/movement arithmetic.

## 2. Remediation prepared on the review branch

The draft change includes:

1. A migration that checks PostgreSQL >=15 and fails closed if any duplicate NULL-lot identity exists across the three tables.
2. Three SQL-managed `UNIQUE ... NULLS NOT DISTINCT` indexes, created in the custom migration runner's transaction.
3. An atomic `INSERT ... ON CONFLICT DO UPDATE RETURNING` implementation for `incrementStockBalance`, including quantity/version increments and the exact previous quantity for movement records.
4. A PostgreSQL integration test exercising 2, 10 and 20 concurrent NULL-lot increments, verifying a single row, the final quantity/version, and unique previous quantities.
5. A rehearsal workflow that applies the migration to a disposable PostgreSQL 16 database before testing the helper and migration rollback behavior.

The ordinary Prisma `@@unique` declarations remain for generated selectors and non-NULL identity behavior; the additional NULLS NOT DISTINCT indexes are SQL-managed because Prisma 7 does not expose this option in the schema.

## 3. Mandatory production release gate

- Run `prisma/audits/null_lot_duplicate_preflight.sql` read-only against the intended target database.
- Reconcile any duplicates against `StockMovement` history and fulfillment/cycle-count records with warehouse/data-owner approval. Never auto-merge or delete.
- Restore a verified backup to a disposable PostgreSQL >=15 database and rehearse migration, rollback/restore, and concurrent writes.
- Only then approve deployment. The migration intentionally aborts on unresolved duplicates.

## 4. Verification boundaries

| Check | Status |
|---|---|
| Schema and runtime call sites inspected | Verified by repository review |
| Atomic helper and migration | Implemented on draft PR; CI pending |
| PostgreSQL concurrency regression | Added; CI pending |
| Production duplicate-row query | Not run; no production DB access |
| Production migration | Not run; requires data-owner approval |
