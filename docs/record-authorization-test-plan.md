# Record-level authorization test plan

Status: accountant store-scope policy approved on 2026-12-24; global-store regression coverage is being added. Staging/runtime verification remains separate. Use isolated local PostgreSQL `_test` databases only; never production records.

## Approved business policy

- Every active `ACCOUNTANT` may read and perform the accounting workflows permitted to that role across **all retailer stores**. There is no per-accountant store assignment boundary.
- This includes sales and collection reports, open receivables and their payments, store balance/control reports, selected-store account statements (any existing store may be selected), new orders, and shift cash movements.
- The UI may offer a store filter for narrowing results, but it is not an authorization boundary. Backend queries must not silently scope an accountant to a store assignment.
- `ADMIN` retains the same cross-store accounting visibility plus its separate administrative permissions.
- Retailers remain isolated to their own store; drivers remain limited to their assigned shifts and permitted delivery operations. Global accountant access does not weaken either role's isolation.
- **Audit-trail distinction:** accountant visibility of audit records remains actor-scoped (an accountant sees their own audit events; ADMIN can review all actors). This is an audit accountability rule, not a retailer-store restriction. Financial reports and store records remain global to the accountant.

## Scope

- Accounting exports: audit, control, sales, shift movements, statement.
- Receivable details and payments; zero-out shift.
- Warehouse delivery-proof exports and store/driver records as follow-up.

## Fixture matrix

Create two retailers/stores A/B, two accountants C/D, an admin, a driver, and an unauthenticated client. Create separate orders, receivables, payments, shifts, and audit events with distinct IDs and references. Wrap fixtures in rollback transactions or use a disposable test DB.

## Cases

1. No session: every protected record endpoint returns 401, with no CSV or sensitive payload.
2. Wrong role: retailer/driver denied accounting endpoints with 403; accountant denied admin-only operations.
3. Stale or revoked session: deny even if JWT carries a previously privileged role.
4. Object ownership: retailer A cannot retrieve, export or mutate B's records by substituting orderId, retailerId, shiftId, paymentId, or query filters.
5. Accountant global visibility: both accountant C and accountant D can read cross-store sales, receivables, balances, receipt history, open orders, shift movements, and export statements for either store. Verify the actual returned rows and CSV content with two stores in PostgreSQL; direct handler calls must behave the same as UI requests.
6. Audit trail: accountant C sees C's audit events, not D's; ADMIN sees both. This actor-based audit visibility is intentionally separate from global store visibility.
7. Duplicate identifiers and repeated query parameters: fail closed or apply documented validation consistently.
8. CSV: formula-like cell values are escaped; no sensitive data in error responses; Cache-Control private/no-store and nosniff on all sensitive exports.
9. Pagination and export limits: verify no silent truncation, no bypass via huge offsets or malformed dates.
10. Financial writes: concurrent same-key requests commit once, mismatched replay returns 409, unauthorized calls make no ledger changes, rollback leaves no partial movement.
11. Direct handler invocation (bypassing middleware): verify authorization in the handler or called service, not only middleware.
12. Audit logging: authorized mutations record actor and target, unauthorized requests do not create financial movements.

## CI acceptance

- Add Vitest handler tests for 401/403 and malformed filters.
- Add PostgreSQL integration tests with two real stores and two accountants, running with `RUN_DB_TESTS=true` on a disposable database.
- Run TypeScript, ESLint, Vitest coverage, PostgreSQL integration, Playwright, build, CodeQL and Gitleaks.
- Any failed or skipped mandatory test blocks merge. Record run URL and SHA for evidence.

## Observed code review

- `financialSales`, `loadAccountingOverview`, `loadAccountingControl`, `listReceivables`, `receivableDetails`, `loadAccountantNewOrders`, and `loadShiftMovements` authorize `ADMIN`/`ACCOUNTANT` and currently query globally rather than applying a per-accountant store assignment filter.
- `exportAccountStatement` accepts a selected existing store after role authorization; under the approved policy this is valid for any accountant and any store.
- `loadAccountingAudit` intentionally scopes accountants by actor ID and actor role; ADMIN can review all actors.
- These code observations do not certify runtime staging controls or the required two-store PostgreSQL evidence.
