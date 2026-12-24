# Accountant store-access policy

## Authorization policy

- ADMIN can view and manage all retailer-store records.
- ACCOUNTANT is denied retailer-store data by default.
- An ACCOUNTANT can view only stores explicitly assigned through `AccountantStoreAccess`.
- Removing an assignment immediately removes that store from subsequent list, report, detail, statement, and payment operations.
- The same scope is enforced in server-side query/service code. Navigation visibility is not an authorization boundary.
- An accountant with no assignments can still access organization-wide shift settlement and shift movement workflows. Those are operational cash-custody functions assigned to the accounting role, and are not retailer-owned financial records.
- New orders are operational retailer-store data and are restricted to assigned stores. Delivered sales, receivables, receipts, balances, audit entries for receivable payments, and statement exports use the same restriction.

## Administrative management

Use **إدارة > صلاحيات متاجر المحاسبين**. Selecting the stores and saving replaces the accountant's complete assignment set in one serializable transaction. Only active ACCOUNTANT users can be changed. A zero-store assignment is valid and means no retailer-store access.

## Migration and rollout

Apply migration `20261224153000_accountant_store_access` before deploying code that references the new table. Existing accountant users receive no automatic store grants. An administrator must explicitly assign the correct stores after the business owner confirms the intended scope. This is a fail-closed rollout; do not infer or bulk-grant access from current activity.

## Evidence requirements

The disposable PostgreSQL integration test covers two accountants, two stores, allowed and denied reports, statements, payment paths, new-order visibility, and ADMIN global access. Live staging verification, operational backup/restore, rollback and load evidence remain separate release gates.
