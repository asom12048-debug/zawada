# Zawada — Known Issues & Open Decisions

**Updated:** 2026-12-23  
**Base Commit:** `516d6daa9271044ef12e9cd6ea1d1c8f8e354428` (`main`, verified 2026-12-23)

| Priority | ID | Issue | Evidence | Status |
|---|---|---|---|---|
| **P0** | DB-01 | Nullable `lotId` in `@@unique` on `StockBalance`, `CycleCountLine`, and `FulfillmentAllocation`; `incrementStockBalance` uses non-atomic `findFirst` → `create`. | `prisma/schema.prisma:376,513,560`, `src/lib/stock-balance.ts:6-14` | **Blocked** — requires read-only preflight on target PostgreSQL & data-owner approval |
| **P0** | DB-02 | The earlier report that the NULL-lot proposal omitted `CycleCountLine` is stale; current proposal includes all three nullable-lot unique indexes. | `prisma/migration-proposals/null_lot_unique_not_distinct.sql` | **Corrected** — proposal remains review-only and unapplied |
| **P0** | SEC-01 | JWT secret startup validation. | PR #110, merged as commit `516d6daa9271044ef12e9cd6ea1d1c8f8e354428` | **Merged** — full authentication/authorization audit still pending |
| **P1** | DEL-01 | Partial delivery, healthy returns, and damaged goods are blocked (`409 FULL_DELIVERY_REQUIRED`) in `confirm-order-delivery.ts`. | `src/lib/confirm-order-delivery.ts:28,54` | **Verified Gap** — requires business rule sign-off before implementation |
| **P2** | GH-01 | PR #136 (superseded by #161) and PR #137 (overlapping cleanup) are closed without merge. | GitHub PR state | **Closed** — no further action required unless unique changes are recovered |
