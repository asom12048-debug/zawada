# NULL-lot rehearsal and release gate

The dedicated `null-lot-rehearsal-postgres.yml` workflow provisions disposable PostgreSQL 16, runs the repository migration runner (including the proposed `20261224090000_null_lot_unique_not_distinct` migration), verifies all three `NULLS NOT DISTINCT` indexes are valid, then runs raw PostgreSQL uniqueness/rollback regressions and Prisma-backed concurrent `incrementStockBalance` tests (2, 10 and 20 writers). The migration itself fails closed on PostgreSQL versions below 15 or any duplicate NULL-lot identity. CI uses a fresh disposable database; it does not inspect or certify production data.

The migration and atomic `incrementStockBalance` implementation are merged on `main` in commit `57fd05d33a958b8bfceece8843d90bcf6e85a690` (PR #165). The merge commit's GitHub checks completed **27/27 successfully** on 2026-12-24. This confirms clean-database CI behavior only; it does not authorize or perform a production migration.

## Required before production deployment

1. Run the read-only duplicate queries from `NULL_LOT_UNIQUENESS_MIGRATION.md` against the intended target database under a read-only role. Capture counts and affected identity keys without exposing customer data in CI logs.
2. If duplicates exist, reconcile balances and allocations against movement ledger entries, quantities, versions, picked units and order history with warehouse/data-owner signoff. Never silently merge or delete.
3. Restore a verified backup into a disposable PostgreSQL >=15 database and rehearse the exact migration, locking behavior, rollback/restore and concurrent writes.
4. Obtain explicit warehouse/data-owner approval before deploying the migration. The migration is intentionally fail-closed: unresolved duplicates stop deployment rather than being modified automatically.

The CI rehearsal uses a freshly migrated disposable database, **not** a restored production-like dataset. A green run proves the code and migration behavior on clean fixtures; it cannot certify absence of duplicates in production.
