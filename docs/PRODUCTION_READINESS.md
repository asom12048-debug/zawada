# Production readiness runbook

This runbook separates controls enforced by the repository from controls that must be configured in the deployment platform.

## Release gates enforced by this repository

1. CI, CodeQL, Gitleaks, pre-merge smoke, production-readiness checks, and the production dependency audit must pass on the exact commit being released.
2. `.github/workflows/dependency-security-audit.yml` runs `npm audit --omit=dev` on dependency manifest/lockfile changes and pushes to `main`.
3. `node scripts/validate-production-env.mjs` validates required variable presence, rejects placeholder secrets and superuser-style application database users, requires separate runtime and migration roles, and requires PostgreSQL TLS unless explicitly overridden for disposable local CI.
4. `node scripts/migration-preflight.mjs` performs read-only database inspection, reports pending migrations with SHA-256 checksums, and fails if the database records a migration absent from the release.
5. `bash scripts/deploy-production.sh` validates both database roles, runs read-only preflight, deploys migrations with `ZAWADA_MIGRATION_DATABASE_URL`, then repeats preflight.
6. `/api/health?mode=live` is the liveness endpoint. `/api/health` is readiness and verifies database connectivity.
7. The demo seed refuses to run in production, requires explicit `ALLOW_DEMO_SEED=true`, accepts its password only through `DEMO_SEED_PASSWORD`, and is restricted to a local database.

## Required platform configuration

- Configure a ruleset for `main`: pull requests only, one approval, dismiss stale approvals, require conversation resolution, block force pushes and deletion, and require `verify`, `Gitleaks secret scan`, `CodeQL JavaScript/TypeScript`, `Pre-merge script smoke check`, and `Production readiness gates`.
- Store `AUTH_SECRET`, `ZAWADA_DATABASE_URL`, and `ZAWADA_MIGRATION_DATABASE_URL` in the platform secret manager. Do not store production values in repository variables or files.
- `ZAWADA_DATABASE_URL` must use a least-privilege runtime role with no schema migration privileges. `ZAWADA_MIGRATION_DATABASE_URL` must be available only to the deployment job.
- Require PostgreSQL TLS. Prefer `sslmode=verify-full` with a trusted CA.
- Production environment validation now requires `DISTRIBUTED_RATE_LIMIT_ENABLED=true`, `RATE_LIMIT_TRUSTED_PROXY=true`, a newly provisioned HTTPS `DISTRIBUTED_RATE_LIMIT_REST_URL` compatible with the adapter protocol, and `DISTRIBUTED_RATE_LIMIT_REST_TOKEN`. These values must be injected from the deployment secret manager; CI uses isolated dummy values only.
- Configure ingress to overwrite `x-real-ip` with the verified client address. Never trust a client-supplied forwarding header. If the configured rate-limit provider or trusted IP is unavailable, authentication and mutation requests fail closed with HTTP 503.
- Stream structured application and security audit logs to centralized storage/SIEM and alert on repeated authentication failures, authorization denials, financial conflicts, migration failures, and readiness failures.
- Require MFA for GitHub maintainers and production ADMIN/ACCOUNTANT identities through the identity platform.
- Encrypt backups and perform a documented restore drill before production launch and periodically thereafter.

## Deployment sequence

1. Select the immutable native release artifact checksum and matching Git commit.
2. Confirm all required checks passed on that commit.
3. Run the deployment job with secret-manager injected values.
4. Execute `bash scripts/deploy-production.sh` from the release artifact.
5. Promote the exact verified native release artifact without rebuilding it.
6. Wait for `/api/health` to return HTTP 200 before routing traffic.
7. Run smoke checks for login, authorization boundaries, order creation idempotency, and a non-destructive reporting query.
8. Record release commit, release artifact checksum, migration output, operator, and timestamps.

## Rollback

- Stop traffic promotion if readiness fails.
- Roll back the native application release artifact to the previous immutable digest when migrations are backward compatible.
- Do not automatically reverse database migrations. Use a reviewed forward-fix migration or a separately approved restore procedure.
- Preserve logs and migration output for incident review.

## Evidence boundary

The repository proves scripts, tests, CI gates, liveness/readiness behavior, deployment documentation, and that demo seed execution is blocked in production. It cannot prove that the platform secret manager, branch ruleset, TLS certificates, distributed rate limiter, MFA, backups, restore drills, SIEM, or alerting are configured in a real environment.
