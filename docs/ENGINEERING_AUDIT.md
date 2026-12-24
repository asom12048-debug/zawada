# Zawada — Engineering Audit Report (Phase 1)

**Repository:** `https://github.com/asom12048-debug/zawada`  
**Audit Date:** 2026-12-23  
**Base Commit (`main`):** `5495502cf06a5aa8f7f5fd4063a9f2b59f6a204b` (`HEAD -> main, origin/main`)  
**Scope:** Phase 1 — GitHub state verification, PR #161 verification, and system architecture baseline.

> Status labels used in this report:
> - **Verified**: Confirmed directly via repository files, git history, or GitHub CLI output.
> - **Partially Verified**: Initial structural evidence found; deeper phase audit still required.
> - **Not Verified**: Deferred to later phases.
> - **Blocked**: Cannot proceed without external approval, production data, or environment access.

---

## 1. GitHub State & PR #161 Verification

### 1.1 PR #161 Status — **Verified (MERGED)**
- **Title:** `fix(accounting): prevent settlement with loaded driver orders`
- **State:** `MERGED`
- **Merged At:** `2026-12-23T17:06:30Z`
- **Merge Commit:** `5495502cf06a5aa8f7f5fd4063a9f2b59f6a204b` (current `HEAD` of `main`)
- **Files Changed:**
  - `src/app/api/accountant/zero-out-shift/route.ts`
  - `src/components/shift-settlement-form.tsx`
  - `tests/integration/loaded-shift-settlement-postgres.test.ts`
  - `tests/shift-settlement-retry.test.ts`
- **Post-Merge GitHub Actions on `main` (`5495502`):** All 15 checked workflows completed with `success`, including:
  - `build-and-api-tests`
  - `Financial idempotency PostgreSQL`
  - `All module architecture boundaries`
  - `PostgreSQL concurrency repeatability`
  - `production-readiness`
  - `Orders architecture boundaries`
  - `premerge-script-smoke`
  - `Concurrent shift settlement PostgreSQL`
  - `Full cash order journey PostgreSQL`
  - `Audit retired hosting and container dependencies`
  - `Migration regression`
  - `Two real orders full journey PostgreSQL`
  - `Multiple collections settlement PostgreSQL`
  - `CodeQL`
  - `Independent financial concurrency PostgreSQL`

> **Action Rule:** Do **not** re-implement PR #161's fix.

### 1.2 Recently Merged Pull Requests (Top 10)
| PR | Merged At | Title |
|---|---|---|
| #161 | 2026-12-23T17:06:30Z | `fix(accounting): prevent settlement with loaded driver orders` |
| #160 | 2026-12-23T16:51:37Z | `fix(accounting): require explicit review for cash alerts` |
| #159 | 2026-12-23T16:30:31Z | `fix(driver): keep unresolved cash alerts visible` |
| #158 | 2026-12-23T16:23:23Z | `fix(driver): support flexible multiword queue search` |
| #157 | 2026-12-23T16:19:31Z | `feat(retailer): paginate order history` |
| #156 | 2026-12-23T16:05:51Z | `fix(retailer): reflect catalog favorite changes immediately` |
| #155 | 2026-12-23T16:00:35Z | `feat(ux): make workspace navigation faster and easier` |
| #154 | 2026-12-23T16:30:49Z | `chore(cleanup): remove obsolete shell wrappers` |
| #153 | 2026-12-23T15:38:30Z | `chore(cleanup): remove unreferenced preview artifacts` |
| #152 | 2026-12-23T15:30:05Z | `fix(security): enforce production Redis rate-limit configuration` |

### 1.3 Open Pull Requests (22 total) — Conflicts & Overlap Risks
Notable open PRs requiring triage (no merges performed):
- **PR #136** (`copilot/prevent-closing-loaded-driver-shift`, ready): **Overlaps with merged PR #161** — should be reviewed and closed as superseded if no unique logic remains.
- **PR #137** (`chore/clean-environment`, ready): Likely overlaps with merged PRs #147, #148, #153, #154.
- **PR #138** (`fix/retailer-insights-missing-import`, ready): Claims missing import in insights route.
- **PR #110** (`fix/auth-secret-startup-preflight`, ready): Fail-fast auth secret check at startup.
- **PR #82** (`copilot/zawada-order-transaction-hardening`, ready): Order creation/preparation transaction hardening.
- **PR #101** (`fix/inventory-safe-stock-arithmetic`, draft): Stock validation & overflow prevention.
- **PR #102** (`fix/orders-duplicate-line-idempotency`, draft): Idempotency across duplicate-line permutations.
- **PR #76** (`copilot/zawada-partial-delivery-returns-tests`, draft): Partial delivery/returns/damaged/quarantine tests.
- **PR #144** (`remediation/object-media-readability`, draft): Object storage migration & readable accounting views.
- **Dependabot PRs:** #70, #71, #72, #116.

---

## 2. System Architecture Overview

| Layer | Technology / Structure | Status |
|---|---|---|
| **Framework** | Next.js `15.5.31` (App Router), React `19.1.1`, TypeScript `5.9.3` | Verified |
| **Styling & UI** | Tailwind CSS `3.4.18`, `sonner`, `src/components/{ui,warehouse}` | Verified |
| **Authentication** | `next-auth` `4.24.15`, `bcryptjs` `3.0.3`, `src/middleware.ts`, `src/lib/authorize.ts` | Verified |
| **Database & ORM** | PostgreSQL (`pg` `8.16.3`), Prisma `7` with `@prisma/adapter-pg` | Verified |
| **Schema Composition** | Merged via `npm run db:schema:merge` from `prisma/warehouse.prisma`, `delivery.prisma`, `fulfillment.prisma` → `prisma/schema.prisma` | Verified |
| **Validation** | `zod` `3.25.76` | Verified |
| **Rate Limiting** | Redis-backed limiter (`src/lib/redis-rate-limit.mjs`) | Partially Verified |
| **Domain Modules** | `src/modules/inventory/{application,contracts,domain,infrastructure}` and `src/modules/orders/{application,domain,infrastructure,presentation}` | Verified |
| **Workspaces / Portals** | `/admin`, `/accounting/{overview,new-orders,shifts,receivables,statements,control,audit}`, `/driver`, `/retailer`, `/products/[productId]` | Verified |
| **API Namespaces** | `/api/{account,accountant,admin,auth,driver,field-shops,health,internal,orders,products,retailer}` | Verified |
| **Testing** | Vitest `3.2.4`, Playwright `^1.66.0`, PostgreSQL integration & concurrency CI gates | Verified |

---

## 3. Initial Findings & Risk Register (Phase 1)

| ID | Area | Finding & Evidence | Severity | Status |
|---|---|---|---|---|
| **F-01** | Database / Inventory | `StockBalance` in `prisma/schema.prisma:362-376` defines nullable `lotId String?` inside `@@unique([locationId, productId, lotId, bucket])`. In PostgreSQL default unique constraints, `NULL != NULL`, allowing duplicate logical balances when `lotId IS NULL`. Same pattern appears in lines `513` (`cycleCountId, locationId, productId, lotId`) and `560` (`fulfillmentId, orderItemId, locationId, lotId`). | **Critical (P0)** | Partially Verified — full investigation in Phase 2 |
| **F-02** | GitHub Hygiene | Open PR #136 (`copilot/prevent-closing-loaded-driver-shift`) duplicates merged PR #161 (`5495502`). Open PR #137 overlaps with merged cleanup PRs (#147/#148/#153/#154). | **Medium** | Verified |
| **F-03** | Security / Auth | Open PR #110 (`fix/auth-secret-startup-preflight`) indicates auth secret startup preflight may still need review/merge; full Auth/Authorization audit pending. | **High (P0)** | Not Verified — Phase 5 |
| **F-04** | Orders / Financial | Open PRs #82, #101, #102, #76 indicate ongoing hardening around order transactions, stock arithmetic, duplicate-line idempotency, and partial delivery/returns. | **High (P0/P1)** | Not Verified — Phases 3 & 4 |
| **F-05** | Docs / Cleanliness | Large number of legacy docs exist in `docs/` (`hasad-*`, `PRISMA7.md`, multiple readiness plans). Consolidate rather than duplicate in later phases. | **Low (P3)** | Verified |

---

## 4. Next Steps (By Priority)

1. **Phase 2 (P0 — Critical):** Investigate `StockBalance` & nullable `lotId` across `prisma/schema.prisma`, `prisma/warehouse.prisma`, `src/lib/stock-balance.ts`, all migrations, and `src/modules/inventory/`. Write duplicate-detection SQL, test on PostgreSQL, and produce `docs/DATABASE_INTEGRITY.md` **without** modifying production data or running destructive migrations.
2. **Phase 3 (P0):** Audit full financial flow, idempotency, and concurrency (`docs/FINANCIAL_FLOW_AUDIT.md`).
3. **Phase 4 (P1):** Audit and design partial delivery, healthy returns, and damaged goods flow.
4. **Phase 5 (P0):** Audit Authentication, Authorization, and Security (`docs/SECURITY_AUDIT.md`).


## Update — 2026-12-24: clean external-provider baseline

The earlier audit's Redis-backed limiter path has since been detached from its former vendor-specific environment names. The runtime now uses `src/lib/distributed-rate-limit.mjs` with a provider-neutral Redis-compatible REST contract; production remains fail-closed until a newly provisioned backend and trusted ingress are configured. The direct SMS vendor adapter and private Prisma engine mirror integration were removed. SMS and self-service email recovery are disabled until replacement adapters are reviewed. See `docs/INTEGRATIONS.md` for the current connection inventory. This cleanup did not delete database tables, user records, inventory, orders, audit history, or backups.
