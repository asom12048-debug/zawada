# Zawada — Financial Flow & Idempotency Audit (Phase 3)

**Audit Date:** 2026-12-23  
**Base Commit:** `5495502cf06a5aa8f7f5fd4063a9f2b59f6a204b` (`main`)

## 1. Key Findings

| Path | Mechanism Verified | Risk / Status |
|---|---|---|
| `src/app/api/accountant/zero-out-shift/route.ts` | `requireRole(["ACCOUNTANT", "ADMIN"])`, `Serializable` transaction + `withTransactionRetry`, `hasCentPrecision`, replay check for non-zero (`CashTransaction.idempotencyKey`) and zero-amount (`AccountingAudit`), atomic `updateMany` guarding `status: "OPEN"`, `currentCashInHand`, and `orders: { none: { status: "LOADED_ON_VEHICLE" } }` (PR #161). | **Verified — Strong** |
| `src/lib/confirm-order-delivery.ts` | `Serializable` transaction with retry (max 2 retries on `P2034`), `delivery:${idempotencyKey}` check on `CashTransaction`, credit limit SQL check against `AccountingReceivable`, atomic `driverShift.updateMany` guarding `status: "OPEN"`, atomic `order.updateMany` guarding `status: "LOADED_ON_VEHICLE"`. | **Verified — Strong for full delivery** |
| `src/lib/confirm-order-delivery.ts:24,28,54` | Explicitly rejects partial delivery, healthy returns, and damaged goods (`409 FULL_DELIVERY_REQUIRED`) and rejects any `amount != finalPayableCod`. | **High (P1) — Gap** (Phase 4) |

## 2. Partial Delivery & Returns Design Gap (Phase 4)
Even though `DeliveryItem` stores `deliveredQuantity`, `returnedQuantity`, and `damagedQuantity`, backend execution in `confirm-order-delivery.ts` is strictly full-delivery-only. Before enabling partial delivery, business rules must be approved for:
1. Prorated COD vs. invoiced amount vs. receivable balance.
2. Returning `returnedQuantity` to `AVAILABLE` or `QUARANTINE` bucket with `StockMovement`.
3. Moving `damagedQuantity` to `DAMAGED` bucket with `StockMovement`.
4. Keeping `Order` / `DeliveryStop` in a dedicated partial/return reconciliation state if not fully closed.
