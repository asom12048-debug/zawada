# Zawada — Known Issues & Open Decisions

**Updated:** 2026-12-24  
**Base Commit:** `713f961b600d52247ebaa742e46d90f48500d148` (`main`, verified 2026-12-24)  
**Main CI:** 16/16 check runs successful for this commit at the time of review.

| Priority | ID | Issue | Evidence | Status |
|---|---|---|---|---|
| **P0** | DB-01 | Production rollout of NULL-lot uniqueness and atomic stock-balance writes. | Migration `20261224090000_null_lot_unique_not_distinct`; `src/lib/stock-balance.ts`; PR #165, merge commit `57fd05d`. | **Code merged; production deployment blocked** pending read-only duplicate preflight, backup/restore rehearsal, PostgreSQL version check, and warehouse/data-owner approval. CI validates only clean disposable PostgreSQL fixtures. |
| **P0** | GOV-01 | The `main` branch is not protected against direct pushes or unreviewed merges. | GitHub branch metadata reports `protected: false`; repository rulesets endpoint returns an empty list. The connected GitHub integration cannot write repository administration settings. | **Open — manual GitHub owner action required.** Enable branch protection or a ruleset requiring pull requests, at least one approval, current required CI checks, and no force pushes/deletion. |
| **P0** | DB-02 | The earlier report that the NULL-lot proposal omitted `CycleCountLine` is stale; current proposal includes all three nullable-lot unique indexes. | `prisma/migration-proposals/null_lot_unique_not_distinct.sql` | **Corrected** — proposal remains review-only and unapplied. |
| **P0** | SEC-01 | JWT secret startup validation. | PR #110, merged as commit `516d6daa9271044ef12e9cd6ea1d1c8f8e354428`. | **Merged** — full authentication/authorization audit still pending. |
| **P1** | ORD-01 | The modular order-creation transaction used PostgreSQL SERIALIZABLE isolation without retrying serialization conflicts. | `src/modules/orders/infrastructure/prisma-order-transaction.ts`; remediation PR #174. | **Fix prepared in #174** — bounded full-transaction retry and HTTP 409 mapping added; final CI is still running and it is not merged. |
| **P1** | DEL-01 | Partial delivery, healthy returns, and damaged goods are blocked (`409 FULL_DELIVERY_REQUIRED`) in `confirm-order-delivery.ts`. | `src/lib/confirm-order-delivery.ts`; PRs #168–#169. | **Verified business-scope gap** — requires stock, accounting, and operations sign-off before implementation. Do not enable partial delivery by changing the rejection alone. |
| **P2** | CI-01 | Browser E2E jobs previously used an inline APT workaround that did not safely validate mixed repository definitions. | `.github/workflows/ci.yml`; remediation PR #173. | **Fix prepared in #173** — shared guarded installer applied to both browser jobs; final Playwright shard is still running. |
| **P2** | CI-02 | Several workflows used older checkout/setup-node major versions than the main CI workflow. | `.github/workflows/*.yml`; remediation PR #175. | **Fix prepared in #175** — workflow references standardized on v7; full PR checks are pending. |
| **P2** | GH-01 | Stale PRs #82, #101, #102, #134, #135, #70, and #71 duplicated or targeted changes already superseded by current main. | GitHub PR state and current main source. | **Closed as superseded**; current replacements are tracked in #173, #174, and #175 where applicable. |

## Release boundary

- Passing CI on GitHub does not prove the production environment is configured or safe.
- Do not deploy the NULL-lot migration until the read-only duplicate preflight, backup/restore rehearsal, PostgreSQL version check, and data-owner approval are complete.
- Do not implement partial delivery until quantity conservation, quarantine inspection, receivables, cashback, idempotency, and audit semantics are approved and covered by PostgreSQL tests.
- Do not treat #173, #174, or #175 as ready to merge until every required check on the latest PR head is complete and successful.
