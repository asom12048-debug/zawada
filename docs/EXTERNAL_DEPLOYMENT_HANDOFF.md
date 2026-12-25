# ZAWADA — External Deployment & Technical Handover

**Document status:** handover brief; not a production approval.  
**Repository:** `asom12048-debug/zawada`  
**Current delivery branch:** `deploy/cloudflare`  
**Current PR:** [#212 — Deploy to Cloudflare (free plan)](https://github.com/asom12048-debug/zawada/pull/212)  
**Handover baseline checked:** 2026-12-25  
**Current PR head at handover preparation:** `68e646b0041f220de42a933469793ceaa9b2fc94`

## 1. Assignment

Take the existing ZAWADA application from its current repository state, complete a professional technical review, provision and configure the required infrastructure, deploy it to a publicly reachable HTTPS URL, and hand the owner a working application with documented access and operational ownership.

This is an existing application. Do not rebuild it from scratch, remove existing product features, replace working business logic without evidence, or silently introduce legacy third-party accounts and credentials.

The required final deliverables are:

1. Public HTTPS production URL and, if requested, custom domain.
2. Separate staging URL/environment where practical.
3. Production database provisioned, secured, backed up, and migrated.
4. Secure administrator bootstrap and owner access handover.
5. Working integrations actually required by enabled application features.
6. CI/CD and rollback procedure tested.
7. Evidence pack, architecture diagram, environment-variable inventory, runbook, and monthly recurring-cost estimate.
8. A written list of any disabled or unconfigured integrations and their effect on functionality.

## 2. Repository and release state — do not assume deployment readiness

At the handover baseline:
- PR #212 is open and not merged.
- PR head is the commit shown above; verify the live branch head before starting.
- GitHub Actions previously passed for an earlier PR commit, but that does not establish that the latest Cloudflare preview builds.
- Cloudflare's PR preview for the handover baseline reported **Failed / Not deployed**. Obtain and inspect the exact Cloudflare build logs before deciding the cause.
- The PR itself states that real-account Cloudflare CPU behavior, Hyperdrive, Upstash, and the production deployment workflow have not been verified.
- A local Workers-runtime test report is recorded in the PR description; treat it as developer-reported evidence, not independent production acceptance.
- Do not merge PR #212 or deploy production until review and acceptance gates below pass.

The repository also contains a conventional Node.js deployment guide at [DEPLOYMENT.md](DEPLOYMENT.md), a Cloudflare guide at [CLOUDFLARE.md](CLOUDFLARE.md), an infrastructure evidence template, backup/restore guidance, and an administrator bootstrap procedure. Read these before changing the deployment architecture.

## 3. Deployment architecture decision

Evaluate both paths before provisioning:

### Path A — conventional Node.js deployment
The existing documented path is Next.js standalone on Linux/systemd with PostgreSQL, TLS reverse proxy, a secrets manager, and a shared distributed rate-limit service. This is the baseline documented in [DEPLOYMENT.md](DEPLOYMENT.md).

### Path B — Cloudflare Workers
PR #212 adds a Cloudflare-specific OpenNext/Worker/Durable Objects/Hyperdrive path with external PostgreSQL and Redis-compatible REST rate limiting. It is not production-verified yet. Resolve the current preview failure and prove compatibility on a real non-production Cloudflare environment before recommending it.

Choose based on measured compatibility, security, reliability, operational burden, and total monthly cost—not on the word “free”. Present the owner with the trade-offs and obtain approval for any paid infrastructure or recurring subscription before incurring charges.

Do not disconnect existing Cloudflare Git integration merely because a document suggests doing so. First inspect the actual account configuration and decide on one authoritative deployment pipeline.

## 4. Required technical work

### A. Source and release audit
- Verify repository permissions, branch protection, latest commits, open PRs, required checks, and dependency lockfile integrity.
- Review the full diff of PR #212 against `main`.
- Identify duplicate or conflicting deployment paths and stale provider integrations.
- Preserve the normal Node.js deployment path.
- Do not rewrite history or force-push.
- Keep secrets, customer data, and production connection strings out of Git and logs.

### B. Build and runtime verification
- Reproduce the clean install and production build from a clean checkout.
- Run the repository's current lint, typecheck, unit, integration, and relevant end-to-end suites.
- Resolve every release-blocking failure; document justified skips and known limitations.
- Verify startup, graceful shutdown, health/readiness, static assets, uploads, and background work in the selected hosting runtime.
- For Cloudflare, capture the exact failed preview log and verify the OpenNext handler/context lifecycle, Durable Object behavior, Prisma 7 runtime/WASM generation, Hyperdrive connectivity, CPU limits, concurrency, and overload handling.

### C. Database and data safety
- Provision a new production PostgreSQL database under the owner's control.
- Use separate least-privilege runtime and migration credentials.
- Configure TLS with certificate and hostname verification.
- Verify schema migrations against a disposable staging database first.
- Take and verify a backup before production migrations.
- Perform a restore drill and record measured RPO/RTO.
- Never use a developer's personal database as the production system of record.

### D. Authentication, authorization, and tenant isolation
- Verify login, password hashing, session lifecycle/revocation, role boundaries, tenant/store isolation, and administrative actions.
- Verify client IP trust only at the trusted edge/proxy; reject spoofable forwarded headers.
- Verify distributed rate limiting across multiple application instances and fail-closed behavior.
- Test concurrent financial and inventory operations, retries/idempotency, and partial failures.
- Do not weaken controls to make a deployment pass.

### E. Integrations and secrets
- Inventory every integration used by enabled features.
- Configure only integrations approved by the owner.
- Test both successful and unavailable-provider behavior.
- Store secrets in the hosting provider's secret manager or GitHub environment secrets as appropriate.
- Provide an inventory of secret *names* and purpose, never secret values.
- Rotate any credential that may have been exposed during development.
- Explicitly identify features that remain disabled because an integration is not configured.

### F. Production operations
- Configure custom domain and HTTPS, DNS, security headers, backups, monitoring, error reporting, alerts, log retention, and access control.
- Establish a tested rollback plan that accounts for database migrations.
- Configure staging and production separately.
- Ensure the owner controls the domain, hosting, database, GitHub repository, billing, and recovery methods.
- Do not make the contractor the sole owner of any critical account.

## 5. Required acceptance tests before handover

All must be evidenced on the deployed staging environment, then a safe production smoke test:

- [ ] Clean production build from the exact release commit.
- [ ] Database migrations complete and schema version recorded.
- [ ] Health and readiness endpoints return expected results.
- [ ] Owner/admin login and logout work.
- [ ] Password change and session revocation work.
- [ ] Role-based access is enforced server-side.
- [ ] Cross-tenant/store access attempts are denied.
- [ ] Core retailer/order workflow completes end-to-end.
- [ ] Inventory and financial workflows preserve atomicity and idempotency.
- [ ] Driver/delivery workflow and proof handling work where enabled.
- [ ] Arabic/RTL and mobile layouts are checked.
- [ ] Rate limits work across instances; outage behavior is verified.
- [ ] Database backup and restore drill are evidenced.
- [ ] Rollback rehearsal is completed.
- [ ] Load test reports throughput, p95/p99 latency, error rate, CPU/memory, and database saturation.
- [ ] No critical/high unresolved security finding without explicit written risk acceptance.
- [ ] No production secrets appear in repository, build output, browser bundle, or logs.
- [ ] Final URL, owner access, billing ownership, and recovery procedures are handed over.

A green CI pipeline alone is not acceptance. Attach evidence for every checked item using the repository's infrastructure evidence template.

## 6. Account ownership and access rules

The owner should create or own the Cloudflare/hosting, domain/DNS, database, email/SMS, and billing accounts. Invite the specialist using the minimum required role and revoke temporary access after handover. Enable MFA for owner and privileged accounts.

Never send passwords, API tokens, database URLs, recovery codes, or private keys through GitHub issues, source files, public chat, or screenshots. Use the provider's secure invitation and secret-sharing mechanisms. The specialist must not transfer the application into an account they personally own.

## 7. Completion report required from the specialist

Return a concise signed-off report containing:
- Selected hosting architecture and reasons.
- Production URL and staging URL.
- Exact deployed Git commit and deployment ID.
- Hosting, database, domain, and integration ownership.
- Migration and backup/restore evidence.
- Acceptance test results and links to sanitized evidence.
- Security findings and accepted residual risks.
- Monthly cost estimate and usage limits.
- Rollback and incident contact procedure.
- Remaining limitations and disabled features.

## 8. Stop conditions

Do not call the application production-ready, hand it to customers, or claim successful deployment if:
- The latest production build has not passed.
- The live app cannot connect reliably to its database.
- Tenant isolation, authorization, or financial/inventory integrity is unverified.
- Backups cannot be restored.
- The owner does not control the critical accounts.
- Critical secrets are exposed.
- The deployment relies on an unverified assumption about free-tier CPU, connection pooling, or service quotas.

**Owner's desired outcome:** receive a working, secure ZAWADA website at a real HTTPS URL, with administrator access and control of all underlying accounts—not merely a successful build or a preview link.
