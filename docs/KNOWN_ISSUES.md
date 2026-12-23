# Zawada — Known Issues & Open Decisions

**Updated:** 2026-12-23  
**Base Commit:** `5495502cf06a5aa8f7f5fd4063a9f2b59f6a204b` (`main`)

| Priority | ID | Issue | Evidence | Status |
|---|---|---|---|---|
| **P0** | DB-01 | Nullable `lotId` in `@@unique` on `StockBalance`, `CycleCountLine`, and `FulfillmentAllocation`; `incrementStockBalance` uses non-atomic `findFirst` → `create`. | `prisma/schema.prisma:376,513,560`, `src/lib/stock-balance.ts:6-14` | **Blocked** — requires read-only preflight on target PostgreSQL & data-owner approval |
| **P0** | DB-02 | `prisma/migration-proposals/null_lot_unique_not_distinct.sql` omits `CycleCountLine`. | `prisma/migration-proposals/null_lot_unique_not_distinct.sql` | **Verified** — documented in `docs/DATABASE_INTEGRITY.md` |
| **P0** | SEC-01 | Open PR #110 (`fix/auth-secret-startup-preflight`) still unmerged. | GitHub PR list | **Not Verified** |
| **P1** | DEL-01 | Partial delivery, healthy returns, and damaged goods are blocked (`409 FULL_DELIVERY_REQUIRED`) in `confirm-order-delivery.ts`. | `src/lib/confirm-order-delivery.ts:28,54` | **Verified Gap** — requires business rule sign-off before implementation |
| **P2** | GH-01 | Open PR #136 duplicates merged PR #161; PR #137 overlaps merged cleanup PRs (#147/#148/#153/#154). | GitHub PR list | **Verified** — owner should close superseded PRs |
