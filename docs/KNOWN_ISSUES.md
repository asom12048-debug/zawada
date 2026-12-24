# Zawada — Known Issues & Open Decisions

**Updated:** 2026-12-24  
**Base Commit:** `ad2a8c67fe86114a9d96e75c70e417df0988221d` (`main`, verified 2026-12-24)

## Current engineering baseline

The following changes are merged into `main` and passed their PR CI before merge:

- PR #175 — standardized GitHub Actions versions.
- PR #173 — guarded Playwright dependency installation.
- PR #174 — bounded retry for order-creation SERIALIZABLE conflicts.
- PR #179 — operational SERIALIZABLE retries and streamed bounded JSON request bodies.
- PR #180 — accounting navigation for new orders and role coverage.
- PR #181 — Decimal financial regression coverage.
- PR #184 — secure first-login flow and forced password rotation for field-enrolled retailers.

A green CI run does not establish production readiness. See `docs/LAUNCH_EVIDENCE_PACK.md`.

| Priority | ID | Issue | Evidence | Status |
|---|---|---|---|---|
| **P0** | GOV-01 | The `main` branch is not protected; direct pushes and deletion are not blocked by repository rulesets. | GitHub branch metadata reported `protected=false`; no repository rulesets were configured at the time of review. | **Owner action required:** require PRs, approvals, current required checks, conversation resolution, and block force-push/deletion. |
| **P0** | DB-01 | Production rollout of NULL-lot uniqueness and atomic stock-balance writes. | Migration `20261224090000_null_lot_unique_not_distinct`; PR #165. | **Code merged; production deployment blocked** pending read-only duplicate preflight, verified backup/restore rehearsal, PostgreSQL version check, and warehouse/data-owner approval. CI validates clean disposable fixtures only. |
| **P0** | REL-01 | No verified staging deployment evidence exists for the native Node.js/systemd path. | `docs/deployment/SELF_HOSTED_DEPLOYMENT.md`; `docs/LAUNCH_EVIDENCE_PACK.md` has no populated staging evidence. | **Operational verification pending.** Execute the documented native-service setup on isolated staging and record TLS, distributed rate limiting, trusted ingress, health, role journeys, backup/restore, and rollback evidence. Container deployment is intentionally out of scope under `docs/deployment/NO_CONTAINER_MIGRATION.md`. |
| **P1** | SEC-01 | Full authentication and authorization audit. | PR #110 merged JWT secret startup validation. | Startup validation is merged; broader role/session/credential review remains ongoing. |
| **P1** | SEC-02 | First-login password rotation for field-enrolled retailers. | PR #184 merged as `1b6b4c5`; PostgreSQL lifecycle tests cover expiry, rotation, digest consumption, and replay rejection. | **Merged.** Continue broader authentication/authorization audit and monitor real onboarding on staging. |
| **P1** | MEDIA-01 | Object-media migration proposal has unsafe operational gaps. | PR #144 Draft; `scripts/migrate-media-to-object-storage.ts` on that branch. | **Do not merge or run against production.** Migration is unbounded in memory, dry-run is incomplete, and key normalization can collide. |
| **P1** | INT-01 | External service adapters are intentionally disconnected for the clean baseline. | `docs/INTEGRATIONS.md`; SMS adapter has no outbound provider, email recovery is disabled, and rate limiting uses a vendor-neutral REST contract. | **Expected state.** Provision a new shared rate-limit backend and trusted ingress before production. Add fresh SMS/email providers only when required and after adapter review; old provider credentials are ignored. |
| **P1** | DEL-01 | Partial delivery, healthy returns, and damaged goods are not supported end-to-end. | `src/lib/confirm-order-delivery.ts` returns `409 FULL_DELIVERY_REQUIRED`. | **Intentionally blocked.** Requires signed-off quantity, quarantine, financial, ledger, RBAC, idempotency, and PostgreSQL E2E rules before implementation. |
| **P1** | DB-02 | NULL-lot uniqueness proposal coverage. | `prisma/migration-proposals/null_lot_unique_not_distinct.sql`. | Earlier report that `CycleCountLine` was omitted is stale; current proposal includes all three nullable-lot unique indexes. Proposal remains review-only and unapplied. |
| **P2** | DEP-01 | Major dependency upgrades remain unvalidated. | PR #72 (production dependency group) and PR #116 (development dependency group) are Draft and significantly behind current `main`. | **Do not merge as-is.** Rebuild upgrades incrementally on current `main` with migration, browser, PostgreSQL, and production-build coverage. |

## Production deployment restrictions

- Do not apply production migrations from CI or this review.
- Do not enable partial delivery by changing the rejection alone.
- Do not migrate media until bounded, collision-safe, read-only preflight and restore tests exist.
- Do not mark launch GO until every required item in `docs/LAUNCH_EVIDENCE_PACK.md` has real environment evidence and named approval.
