# Reservation cutover: delivery, returns and legacy migration review

Status: code review and new test gate, not a verified database rehearsal. No production data was read or modified.

## Migration

- The proposed migration is `prisma/migration-proposals/reservation_idempotency_identity.sql`, marked review-only and explicitly does **not** backfill old fulfillments.
- `PrismaIdempotentOrdersReservationAdapter.findExisting` rejects an existing `OrderFulfillment` without a trusted identity. This protects against forged replay but means a live cutover needs reconciliation of historical rows first.
- New read-only opt-in test: `tests/integration/legacy-reservation-migration-audit-postgres.test.ts`. On a dedicated `_test` database it fails for missing schema, unmatched legacy fulfillments, orphan/incomplete identities and mismatched order/warehouse. It intentionally does not generate keys or change rows. A test database with no legacy records does **not** prove a real historical migration is safe.
- Before migration: take a restorable backup, classify RESERVED/PICKED/LOADED/DELIVERED rows, verify stock movement pairs and original request identity availability. Never fabricate idempotency keys. Review any historical rows that cannot be reconciled and document a controlled compatibility plan.

## Delivery and returns review

- `src/lib/confirm-order-delivery.ts` requires full delivery for proof-based completion (`returnedQuantity` and `damagedQuantity` must be zero). It decrements LOADED stock using optimistic version checks, writes DELIVERY movements, updates delivered items and fulfillment, then updates order/cash in a Serializable transaction with bounded P2034 retries.
- This is **not** a partial-return implementation. Do not mark partial deliveries supported merely because the API accepts return fields. The path rejects nonzero returned/damaged quantities for proof-based delivery.
- `src/app/api/admin/warehouse/orders/[orderId]/pick/route.ts` and `/load/route.ts` remain separate stages and require end-to-end verification against the new reservation identity.
- Required regression matrix: full delivery and exact replay; simultaneous delivery attempts; failed stock decrement rolls back order/cash; partial return rejected without movement; damaged units rejected without movement; delivery after closed shift rejected; return/reconciliation path must have explicit ledger and inventory rules before implementation.

## Verification status

Existing suites include `tests/integration/reservation-idempotency-concurrency-postgres.test.ts` for independent Serializable identity claims and `tests/integration/unified-pick-load-journey-postgres.test.ts` for reserve/pick/load. The new audit is opt-in under `RUN_IDEMPOTENT_RESERVATION_DB_TESTS=true`. All require an isolated local PostgreSQL `_test` database. No green execution claim is made for this PR. Full concurrent API reservation and delivery/return PostgreSQL regression coverage remains a release blocker.
