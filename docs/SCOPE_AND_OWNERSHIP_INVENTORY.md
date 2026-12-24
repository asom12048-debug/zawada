# Scope and ownership inventory

## Release decision

**NO-GO remains in force.** This inventory documents repository-visible scope at commit `d6364bb9377402bdb03884b222afd8814eff5a32`. It does not prove that staging or production controls are deployed.

## Authentication flows

The application uses Auth.js credentials authentication from `src/auth.ts`.

- Accepted identifiers include a validated email address, a normalized retailer phone identifier, and an activated retailer alias.
- Password verification uses bcrypt.
- Unknown or ineligible accounts are checked against a fixed dummy bcrypt digest to reduce account-enumeration timing differences.
- JWT processing reloads the account role from PostgreSQL.
- A credential version derived from the stored password hash and authentication secret invalidates the session when the password hash changes.
- Authentication secrets are read from `AUTH_SECRET`, with `AUTH_SECRET` as a compatibility fallback.

## Application roles and authorization boundaries

The Prisma schema defines four application roles:

| Role | Repository-visible boundary |
| --- | --- |
| `RETAILER` | Catalog access, retailer insights, and order creation for the authenticated retailer account. |
| `DRIVER` | Assigned-shift and delivery operations, including delivery confirmation and ATM deposit recording. |
| `ACCOUNTANT` | Accounting reports, receivable payments, shift settlement, selected warehouse operations, and operational reporting. |
| `ADMIN` | Catalog administration, pricing, warehouse administration, delivery evidence, enrollment administration, assignment, and reporting. |

Authorization must remain server-side through `requireRole`; navigation visibility is not an authorization control.

## Sensitive endpoint families

The following repository-visible endpoint families require explicit authorization review:

- `/api/orders`: creates retailer orders and changes financial and inventory demand.
- `/api/products` and catalog media endpoints: expose catalog data or media; authenticated and public media behavior must remain deliberately separated.
- `/api/retailer/*`: exposes retailer-specific limits, balances, and insights.
- `/api/driver/*`: assigns shifts, confirms deliveries, records cash collection, and records ATM deposits.
- `/api/accountant/*`: exports financial data, records receivable payments, reviews control/audit views, and settles shifts.
- `/api/admin/*`: changes catalog/pricing, procurement, warehouse receipts, reservations, picking, loading, delivery, and evidence exports.
- `/api/field-shops/*`: handles enrollment and report/photo access.
- `/api/health`: reports liveness/readiness and must not expose secrets or sensitive diagnostics.
- Auth.js handler routes: login, logout, session issuance, and callback handling.

This is a security inventory, not a claim that every route has completed independent review.

## Financial and inventory state transitions

Repository-visible high-impact transitions include:

- Order creation and cashback redemption request.
- Order progression through `PENDING_PROCUREMENT`, `LOADED_ON_VEHICLE`, `DELIVERED_PAID`, `DELIVERED_CREDIT`, `POSTPONED_CLOSED`, and the distinct terminal `CANCELLED` state.
- Cashback ledger entries for `EARNED` and `REDEEMED`.
- Driver shift progression from `OPEN` to `ZEROED_OUT`.
- Cash movements for `SHIFT_OPENING`, `ATM_DEPOSIT`, `CASH_TO_ACCOUNTANT`, `VARIANCE`, and `DELIVERY_COLLECTION`.
- Receivable payment recording.
- Warehouse receiving, reservation, picking, loading, delivery, damaged/returned quantity handling, and delivery-proof retrieval.
- Product wholesale price, discount, cashback, and availability changes.

Each transition requires server-side role checks, validation, idempotency where supported, auditability, and regression coverage before GO.

## Required environments

| Environment | Purpose | Deployment owner | Security owner | Product owner | Status |
| --- | --- | --- | --- | --- | --- |
| Local development | Developer-only execution with non-production data | Unassigned | Unassigned | Unassigned | Repository procedures exist |
| CI | Automated checks with ephemeral PostgreSQL and test-only values | Repository maintainer | Unassigned | Not applicable | Repository workflow exists |
| Staging | Native Node.js/systemd validation using a verified release artifact checksum | **Unassigned blocker** | **Unassigned blocker** | **Unassigned blocker** | External evidence required |
| Production | Customer workload after a recorded GO decision | **Unassigned blocker** | **Unassigned blocker** | **Unassigned blocker** | NO-GO |

Named owners must be recorded before issue #27 can close. Do not insert private contact details into this file; use accountable GitHub handles, team names, or approved organizational role names.

## PostgreSQL roles

- Runtime role: supplied only through `ZAWADA_DATABASE_URL`; must be least privilege and must not perform schema migrations or administrative DDL.
- Migration role: supplied only through `ZAWADA_MIGRATION_DATABASE_URL`; must be available to deployment/migration jobs and must not be injected into the running application.
- The two connection URLs must use different database usernames.
- Staging and production database roles, grants, TLS verification, and provider identities require external sanitized evidence.

## Required secret and configuration names

Values must never be committed or copied into evidence.

| Name | Consumer | Expected owner | Status |
| --- | --- | --- | --- |
| `AUTH_SECRET` | Running application authentication | Security/platform owner | Owner unassigned |
| `ZAWADA_DATABASE_URL` | Running application database access | Database/platform owner | Owner unassigned |
| `ZAWADA_MIGRATION_DATABASE_URL` | Deployment migration job only | Database/platform owner | Owner unassigned |
| `AUTH_TRUST_HOST` | Running application host validation behavior | Platform owner | Owner unassigned |
| `RECEIPT_IMAGE_HOSTS` | Receipt image allowlist | Security/application owner | Owner unassigned |
| `REQUIRE_DRIVER_DELIVERY_PROOF` | Delivery-proof policy | Product/security owner | Owner unassigned |
| `DELIVERY_SIGNATURE_WAREHOUSE_GRANTS` | Warehouse signature access policy | Security/operations owner | Owner unassigned |

Additional provider-specific credentials must be inventoried in the secret manager without recording their values here.

## Evidence links

- Phase plan and release blocker: issue #23.
- Main CI baseline: `docs/MAIN_BASELINE_EVIDENCE.md`.
- Infrastructure evidence template: `docs/INFRASTRUCTURE_EVIDENCE_TEMPLATE.md`.
- Production readiness requirements: `docs/PRODUCTION_READINESS.md`.
- Staging and release procedure: `docs/STAGING_AND_RELEASE_PROCEDURE.md`.

## Remaining closure blockers for issue #27

- [x] Repository-visible sensitive endpoint families inventoried.
- [x] Authentication flows inventoried.
- [x] Application roles and authorization boundaries inventoried.
- [x] Financial and inventory transitions inventoried.
- [x] Required environment classes documented.
- [x] Required database roles documented without connection strings.
- [x] Required secret/configuration names documented without values.
- [x] NO-GO decision preserved.
- [ ] Deployment owner assigned for staging and production.
- [ ] Security owner assigned for staging and production.
- [ ] Product owner assigned for staging and production acceptance.
- [ ] Database/platform owner assigned for runtime, migration, TLS, backup, and restore controls.
- [ ] Independent reviewer confirms the inventory against the deployed environment.
