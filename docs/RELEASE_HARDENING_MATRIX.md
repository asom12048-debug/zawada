# Zawada release hardening and verification matrix

**Status: NO-GO until real environment evidence is attached and signed off.** This file is a verification plan, not proof of production readiness. Do not copy production secrets, customer data or credentials into GitHub.

## P0: Distributed rate limiting

Current `src/middleware.ts` already supports `DISTRIBUTED_RATE_LIMIT_ENABLED=true` with `checkDistributedRateLimit` and requires `RATE_LIMIT_TRUSTED_PROXY=true` and a validated `x-real-ip`; if distributed rate-limit enforcement is enabled and fails, requests in protected classes return 503. Production also returns 503 for protected classes when distributed rate-limit enforcement is disabled. The in-memory Map fallback is for non-production only. **Do not enable trusted proxy mode until the ingress overwrites client-provided IP headers.**

- [ ] Configure a newly provisioned provider implementing the Redis-compatible REST contract, `DISTRIBUTED_RATE_LIMIT_REST_URL` and `DISTRIBUTED_RATE_LIMIT_REST_TOKEN` via the hosting secret manager, not repository files.
- [ ] Verify ingress strips/overwrites untrusted `x-real-ip` and `x-forwarded-for`; document actual proxy hops and test spoofed IP attempts.
- [ ] Set `RATE_LIMIT_TRUSTED_PROXY=true` only after verifying trusted ingress; set `DISTRIBUTED_RATE_LIMIT_ENABLED=true` and verify a valid client receives expected 429 and `Retry-After` at thresholds.
- [ ] Test concurrent traffic from two independent application instances using the same newly provisioned shared rate-limit backend, including auth and mutation routes.
- [ ] Simulate rate-limit provider outage and malformed client IP: verify fail-closed 503 for protected routes, without leaking secrets; ensure health checks and incident runbooks account for this.
- [ ] Attach redacted run logs, configuration owner, alert links, and rollback/disable policy. Do not weaken the fail-closed production behavior to make tests pass.

## P0: Access control and tenant isolation

- [ ] Verify ADMIN, ACCOUNTANT, DRIVER and RETAILER login, token expiry, password-change enforcement and server-side authorization.
- [ ] Test horizontal access: user A must not read or mutate user B's orders, financial records, deliveries or inventory.
- [ ] Test vertical access: unauthorized roles must receive 401/403 on protected API routes, including direct requests without the UI.
- [ ] Attach sanitized API test results and reviewer sign-off. Never use live customer data.

## P0: Staging transaction journey

- [ ] Deploy a pinned release commit to isolated staging with separate credentials and database.
- [ ] Execute retailer login -> cart -> order -> concurrent inventory reservation -> picking -> loading -> delivery -> collection -> settlement -> reporting.
- [ ] Include retry, duplicate submission, conflict, offline/timeout and permission-denied cases.
- [ ] Record evidence per step: test ID, commit, environment, expected/actual result, issue link and reviewer.

## P0: Restore, monitoring and rollback

- [ ] Run encrypted backup and isolated restore drill; verify row counts and critical financial/inventory invariants; record measured RPO/RTO.
- [ ] Configure application errors, database saturation, latency and security alerting; exercise alert delivery and escalation.
- [ ] Rehearse rollback to a previously built, immutable release artifact. Do not automatically reverse database migrations; record forward-fix/restore decisions.
- [ ] Capture sanitized evidence in `docs/LAUNCH_EVIDENCE_PACK.md` and obtain operations/security/product approvals.

## P1: UX acceptance matrix

Test each of ADMIN, ACCOUNTANT, DRIVER and RETAILER on desktop and a narrow mobile viewport, in Arabic RTL, with keyboard-only navigation where applicable.

- [ ] Current navigation item and breadcrumbs identify location.
- [ ] Logical focus order, visible focus, accessible labels, escape behavior and keyboard operation.
- [ ] Mobile layouts do not clip actions, financial totals or form validation messages.
- [ ] Loading, empty, error, retry, expired session and denied-access states are understandable.
- [ ] Financial confirmations show amounts, currency, consequences and errors clearly before irreversible actions.
- [ ] Attach Playwright/manual accessibility evidence and screenshots without personal data.

## P2: Technical debt and maintainability audit

These are **hypotheses to remeasure**, not confirmed current defects:

- [ ] Inventory and data-access paths: enumerate duplicate business logic, choose one authoritative transaction boundary, add regression tests before refactoring.
- [ ] Large source files: collect file sizes and complexity metrics, split only behind existing behavior tests.
- [ ] Session checks: profile repeated requests and avoid bypassing revocation or role checks when optimizing.
- [ ] Image storage: measure actual database/storage footprint, backups and access controls before proposing migration.
- [ ] CI complexity: map duplicated workflows and runtime, consolidate only if security and PostgreSQL/Playwright coverage remains equivalent.

## Evidence ledger

| Area | Environment / commit | Evidence link | Owner | Result | Reviewer |
| --- | --- | --- | --- | --- | --- |
| Rate limit and proxy trust | Pending | Pending | Unassigned | Not verified | Pending |
| Authorization and isolation | Pending | Pending | Unassigned | Not verified | Pending |
| End-to-end staging journey | Pending | Pending | Unassigned | Not verified | Pending |
| Backup and restore | Pending | Pending | Unassigned | Not verified | Pending |
| Monitoring and rollback | Pending | Pending | Unassigned | Not verified | Pending |
| UX and accessibility | Pending | Pending | Unassigned | Not verified | Pending |
| Technical debt metrics | Pending | Pending | Unassigned | Not verified | Pending |

**Release gate:** all P0 evidence must be real, recent for the pinned release, and reviewed. CI success alone is not a GO decision.
