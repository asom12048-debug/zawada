# Orders reservation parity and cutover review

**Current code state:** The Orders reserve API route now uses the unified reservation application service and the persisted Prisma idempotency adapter through one Serializable transaction. The previous route-local reservation writer and feature-flag fallback are removed. PICK, LOAD, and delivery remain separate lifecycle operations.

## Verified in repository

- POST /api/admin/warehouse/orders/[orderId]/reserve calls reserveViaUnifiedOrdersRoute.
- reserveOrderUnified validates immutable order-line identity, allocation totals, warehouse ownership, lot eligibility, and planned stock before writes.
- The Prisma adapter claims a durable ReservationIdempotency row and writes fulfillment, stock balances, allocations, paired movements, and completion identity in the same transaction.
- Replays compare key, order, warehouse, actor, and the fingerprint of the order-line snapshot. Existing fulfillments without a trusted identity fail closed.
- The transaction runner applies bounded retries for serialization conflicts.

## Remaining acceptance gates

1. **Legacy reconciliation:** the migration intentionally does not backfill historical fulfillments. Run the read-only audit against a restored, production-like staging copy. Reconcile legacy rows without fabricating idempotency keys.
2. **PostgreSQL parity:** run the opt-in identity integration test and legacy audit against a dedicated restored test database, not an empty schema only.
3. **Concurrent route tests:** verify simultaneous identical requests, same key across different orders, changed actor/warehouse/items, failure injection between every write, and retry behavior through the HTTP route.
4. **Lifecycle parity:** verify PICK, LOAD, delivery, shift settlement, stock ledger and financial snapshots after reservation cutover.
5. **API compatibility:** confirm status codes and response shape for invalid state, inactive warehouse, missing order, insufficient stock, replay and identity conflicts.
6. **Release safety:** backup/restore rehearsal, staging HTTP/browser acceptance, owner approval, and a reviewed rollback procedure are mandatory before production.

**Decision:** code path consolidated; production rollout remains **NO-GO** until all gates above have evidence. Do not run old and new reservation writers concurrently against one database.
