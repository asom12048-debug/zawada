# Orders unified reservation route cutover

## Code state (draft PR, not deployed)

The Orders reserve API route now calls only `reserveViaUnifiedOrdersRoute` backed by `reserveOrderUnified`, `PrismaIdempotentOrdersReservationAdapter`, and one Serializable transaction. The legacy route-local stock writer and `ORDERS_UNIFIED_RESERVATION_ENABLED` branch have been removed from this draft. No fallback to the old writer is allowed on failure.

**This is a code-path consolidation, not evidence of production readiness or completion of data migration. Do not merge/deploy until the gates below are met.** Existing legacy reservations without a persisted identity are rejected pending reconciliation; blindly switching on a live database would break replays.

## Mandatory pre-merge and cutover gates

1. Apply the reviewed `ReservationIdempotency` migration in a disposable PostgreSQL clone and verify schema and constraints.
2. Reconcile existing legacy `OrderFulfillment` records with reservation identity and movement ledger, preserving immutable historical facts. Define handling for incomplete, picked, loaded and delivered fulfillments. No fabricated idempotency keys or silent replay acceptance.
3. Verify exact API error/status parity for missing orders, invalid order state, inactive warehouses, stock shortages, and idempotency conflicts. Update handlers deliberately if parity differs.
4. Pass dedicated PostgreSQL concurrent reservation/replay and full-flow tests, plus PICK/LOAD, partial delivery, stock ledger, rollback, and financial reconciliation tests on the final commit SHA.
5. Run lint, typecheck, unit, build, security and relevant browser checks. Review failures; do not bypass CI gates.
6. Approve a single-writer deployment and rollback procedure. Never run old and new writers concurrently on the same database. Validate staging backup/restore before production.

The feature flag is no longer an application-level switch in this branch. Rollback requires a controlled release and database compatibility review, not toggling an environment variable.
