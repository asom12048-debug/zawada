# Zawada — Known Issues & Open Decisions

**Updated:** 2026-12-24  
**Base Commit:** `57fd05d33a958b8bfceece8843d90bcf6e85a690` (`main`, verified 2026-12-24)

| Priority | ID | Issue | Evidence | Status |
|---|---|---|---|---|
| **P0** | DB-01 | Production rollout of NULL-lot uniqueness and atomic stock-balance writes. | Migration `20261224090000_null_lot_unique_not_distinct`; `src/lib/stock-balance.ts`; PR #165, merge commit `57fd05d`. | **Code merged; production deployment blocked** pending read-only duplicate preflight, backup/restore rehearsal, PostgreSQL version check, and warehouse/data-owner approval. CI validates only clean disposable PostgreSQL fixtures. |
| **P0** | DB-02 | The earlier report that the NULL-lot proposal omitted `CycleCountLine` is stale; current proposal includes all three nullable-lot unique indexes. | `prisma/migration-proposals/null_lot_unique_not_distinct.sql` | **Corrected** — proposal remains review-only and unapplied |
| **P0** | SEC-01 | JWT secret startup validation. | PR #110, merged as commit `516d6daa9271044ef12e9cd6ea1d1c8f8e354428` | **Merged** — full authentication/authorization audit still pending |
| **P1** | DEL-01 | Partial delivery, healthy returns, and damaged goods are blocked (`409 FULL_DELIVERY_REQUIRED`) in `confirm-order-delivery.ts`. | `src/lib/confirm-order-delivery.ts:28,54` | **Verified Gap** — requires business rule sign-off before implementation |
| **P2** | GH-01 | PR #136 (superseded by #161) and PR #137 (overlapping cleanup) are closed without merge. | GitHub PR state | **Closed** — no further action required unless unique changes are recovered |
