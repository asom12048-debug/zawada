# Reservation idempotency: implementation and rollout status

## Current implementation

Persisted replay identity is now wired into the Orders reserve route:

1. ReservationIdempotency stores a unique idempotency key and order identity, warehouse, actor, SHA-256 fingerprint, and fulfillment link.
2. The Prisma adapter snapshots immutable order lines and compares the fingerprint on replay.
3. The identity claim, fulfillment, stock balance changes, allocations, paired movement records, and identity completion execute inside the same Serializable transaction.
4. The unique key and unique order constraints prevent cross-order key reuse and duplicate reservation identity.
5. Legacy fulfillments without a persisted identity are rejected rather than accepted as an unverified replay.

## Verified tests in the repository

- Domain fingerprint tests cover deterministic item ordering and identity changes.
- PostgreSQL identity-store concurrency tests cover identical replay, key/payload conflicts, and rollback of a failed claim.
- The opt-in Prisma integration test verifies reserve-once, replay-without-writes, changed-key conflict, and balance/movement snapshots.
- The opt-in legacy audit checks missing identities, orphan identities, and order/warehouse mismatches without changing data.

A green CI run with skipped opt-in database tests or a fresh database does not prove the historical production dataset is reconciled.

## Required before production

1. Restore a production-like backup into an isolated PostgreSQL database.
2. Run the opt-in Prisma identity integration test and the read-only legacy audit against the isolated copy.
3. Reconcile every legacy fulfillment and movement identity with warehouse/data-owner approval. Never invent historical keys.
4. Exercise concurrent requests through the actual API route, including changed actor, warehouse, order lines, and request key.
5. Verify PICK/LOAD/delivery and accounting snapshots, then rehearse rollback with the release artifact and database compatibility plan.

**Status:** implemented in the draft code path; production cutover remains blocked pending historical data reconciliation and staging evidence.
