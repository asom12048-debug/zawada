# Record-level authorization test plan

Status: planned, not executed. Use isolated local PostgreSQL `_test` databases only; never production records.

## Scope
- Accounting exports: audit, control, sales, shift movements, statement.
- Receivable details and payments; zero-out shift.
- Warehouse delivery-proof exports and store/driver records as follow-up.

## Fixture matrix
Create two retailers A/B, two accountants C/D, an admin, a driver, and an unauthenticated client. Create separate orders, receivables, payments, shifts, and audit events with distinct IDs and references. Wrap fixtures in rollback transactions or use a disposable test DB.

## Cases
1. No session: every protected record endpoint returns 401, with no CSV or sensitive payload.
2. Wrong role: retailer/driver denied accounting endpoints with 403; accountant denied admin-only operations.
3. Stale or revoked session: deny even if JWT carries a previously privileged role.
4. Object ownership: user A cannot retrieve, export or mutate B's records by substituting orderId, retailerId, shiftId, paymentId, or query filters.
5. Accountant audit export: verify the intentional actor-based visibility rule (own audit entries only) and admin access to all; test filters, CSV content, and absence of cross-actor IDs.
6. Other financial exports: explicitly define whether accountants have global access or store-scoped access before asserting expected visibility. Never assume tenant isolation where business policy intentionally grants aggregate finance access.
7. Duplicate identifiers and repeated query parameters: fail closed or apply documented validation consistently.
8. CSV: formula-like cell values are escaped; no sensitive data in error responses; Cache-Control private/no-store and nosniff on all sensitive exports.
9. Pagination and export limits: verify no silent truncation, no bypass via huge offsets or malformed dates.
10. Financial writes: concurrent same-key requests commit once, mismatched replay returns 409, unauthorized calls make no ledger changes, rollback leaves no partial movement.
11. Direct handler invocation (bypassing middleware): verify authorization in the handler or called service, not only middleware.
12. Audit logging: authorized mutations record actor and target, unauthorized requests do not create financial movements.

## CI acceptance
- Add Vitest handler tests for 401/403 and malformed filters.
- Add PostgreSQL integration tests with two real retailers and two accountants, running with `RUN_DB_TESTS=true` on a disposable database.
- Run TypeScript, ESLint, Vitest coverage, PostgreSQL integration, Playwright, build, CodeQL and Gitleaks.
- Any failed or skipped mandatory test blocks merge. Record run URL and SHA for evidence.

## Observed code review
- `audit-export/route.ts` delegates authorization to `loadAccountingAudit`, which calls `requireRole([ADMIN, ACCOUNTANT])` and scopes non-admin rows to `actorId` and `actorRole=ACCOUNTANT`.
- The audit CSV route sets `private, no-store` and `nosniff` and refuses exports above its limit.
- These observations do not certify the other export endpoints; review their handlers and downstream queries separately.
