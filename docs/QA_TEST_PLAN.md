# Zawada — QA Test Plan & Verification Status

**Base Commit:** `5495502cf06a5aa8f7f5fd4063a9f2b59f6a204b` (`main`)

## 1. Verified Automated CI Gates on `main` (`5495502`)
All 15+ GitHub Actions checks passed after merging PR #161:
- **Unit & API / Build:** `build-and-api-tests`, `verify`, `eslint`, `eslint-windows`, `premerge-script-smoke`
- **PostgreSQL Integration & Concurrency:**
  - `Financial idempotency PostgreSQL`
  - `PostgreSQL concurrency repeatability`
  - `Concurrent shift settlement PostgreSQL`
  - `Full cash order journey PostgreSQL`
  - `Two real orders full journey PostgreSQL`
  - `Multiple collections settlement PostgreSQL`
  - `Independent financial concurrency PostgreSQL`
  - `Inventory PostgreSQL reservation regression`
  - `Migration regression`
- **Browser E2E & Responsive:** Playwright E2E shards 1–4, `PostgreSQL E2E browser test`, `Responsive visual smoke matrix`
- **Security & Architecture:** `CodeQL`, `Gitleaks secret scan`, `Orders architecture boundaries`, `All module architecture boundaries`

## 2. Priority Test Gaps to Add Next
1. **NULL `lotId` Concurrency Test (PostgreSQL):** Concurrent `incrementStockBalance` calls with `lotId: null` before/after applying the `NULLS NOT DISTINCT` unique indexes.
2. **Partial Delivery / Returns / Damaged Matrix:** Once business rules are approved, test full, partial, healthy return, damaged return, underpayment, replay, and mid-transaction failure.
3. **RBAC Negative Sweep:** Verify every `/api/*` endpoint rejects unauthorized roles and cross-tenant IDs (IDOR).
