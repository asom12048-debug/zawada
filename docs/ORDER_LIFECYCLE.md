# Zawada — Order Lifecycle & State Transitions

**Base Commit:** `5495502cf06a5aa8f7f5fd4063a9f2b59f6a204b` (`main`)

## 1. Verified State Transition Diagram

```mermaid
stateDiagram-v2
    [*] --> ORDER_CREATED : POST /api/orders
    ORDER_CREATED --> RESERVED : Warehouse reserves stock (AVAILABLE → RESERVED)
    RESERVED --> PICKED : Warehouse picks (RESERVED → PICKED)
    PICKED --> LOADED_ON_VEHICLE : Load onto driver shift/run (PICKED → LOADED)
    LOADED_ON_VEHICLE --> DELIVERED_PAID : Cash/Bank delivery (full delivery only)
    LOADED_ON_VEHICLE --> DELIVERED_CREDIT : Credit delivery (within creditLimit)
    DELIVERED_PAID --> SHIFT_ZEROED_OUT : Accountant settles shift (no LOADED orders)
    DELIVERED_CREDIT --> SHIFT_ZEROED_OUT : Accountant settles shift (no LOADED orders)
```

## 2. Verified Guardrails
- `confirm-order-delivery.ts` enforces `status === "LOADED_ON_VEHICLE"` atomically inside a `Serializable` transaction (`updateMany`).
- `zero-out-shift/route.ts` (PR #161) blocks closing a `DriverShift` while any order assigned to it has `status: "LOADED_ON_VEHICLE"`.
- Stock movements carry deterministic `idempotencyKey` (`delivery-stop:${stop.id}:${index}`).

## 3. Known Lifecycle Gaps
- Partial delivery, healthy returns, and damaged goods are currently rejected (`409 FULL_DELIVERY_REQUIRED`) in `src/lib/confirm-order-delivery.ts:28,54`.
