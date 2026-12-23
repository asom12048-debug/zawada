# NULL-lot rehearsal and release gate

The dedicated `null-lot-rehearsal-postgres.yml` workflow provisions disposable PostgreSQL 16, applies existing migrations, asserts no duplicate NULL-lot identities across `StockBalance`, `FulfillmentAllocation`, and `CycleCountLine`, applies the **review-only** `null_lot_unique_not_distinct.sql` proposal only to that disposable database, verifies all three indexes are valid and `indnullsnotdistinct`, then executes the opt-in concurrent insertion regression test. CI failures must block approval; a green run is not a production preflight.

## Required before production
1. Run read-only duplicate queries from `NULL_LOT_UNIQUENESS_MIGRATION.md` against the intended target database under a read-only role. Capture counts and affected identity keys, without exposing customer data in CI logs.
2. Reconcile duplicate balances and allocations against movement ledger, quantities, versions, picked units and order history with warehouse/data-owner signoff. Never silently merge or delete.
3. Restore a sanitized production-like backup into a disposable PostgreSQL >=15 database and rehearse index creation, locking, rollback, and concurrent inserts.
4. Submit a separate reviewed production migration PR and confirm deployment order. Do not auto-apply this proposal or enable Orders cutover here.

The current rehearsal uses a freshly migrated disposable database, **not** a restored production-like dataset. It cannot certify absence of duplicates in production.
