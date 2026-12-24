# Provider-neutral, container-free deployment of Zawada

Deploy Zawada as a native Node.js/Next.js process on a dedicated Linux host. No container runtime is required for the application. This document is a deployment checklist, not evidence that a production environment has been migrated.

## Infrastructure

- A Linux host with a supported Node.js runtime and npm.
- PostgreSQL managed as an OS service or dedicated managed database, with network restrictions, encrypted backups and tested restoration.
- A TLS reverse proxy with a trusted ingress boundary. Block direct public access to the application origin.
- A compatible Redis REST service supporting the application's atomic EVAL rate limiting. The existing integration reads `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`; validate API compatibility, not just connectivity.
- Secret management for `DATABASE_URL`, `AUTH_SECRET`/`NEXTAUTH_SECRET`, Redis and SMS credentials. Do not store production secrets in source control.

## Build and run

1. On a clean Linux build worker, run `npm ci` and `npm run db:generate`.
2. Run `npm run lint`, `npm run typecheck`, `npm run test:run`, and `npm run build`.
3. Run PostgreSQL integration, Redis, security and browser suites against isolated non-production services. A failed or unrun check is not a pass.
4. Back up the target database and verify a restore. Review migrations and inventory reconciliation before `npm run db:deploy` on populated data.
5. Configure secrets in `/etc/zawada/staging.env` with mode `0600`; never include `MIGRATION_DATABASE_URL` in the runtime file. Use `deploy/zawada.service.example` as a starting point for an unprivileged systemd unit, review its paths/user, then run `systemctl daemon-reload` and enable the service.
6. Keep the Next.js process bound to loopback behind the TLS reverse proxy. Set `STAGING_URL` to the HTTPS origin and run `bash scripts/staging-smoke.sh`; it validates liveness and database readiness and refuses non-HTTPS redirects.
7. Verify login, role enforcement, inventory reservation, media delivery and HTTP 429/503 responses in staging.

## Security-critical cutover

Protected production routes intentionally fail closed with HTTP 503 when distributed rate limiting is unavailable. Validate Redis REST, proxy trust, forwarding-header overwrite, IPv4/IPv6, and direct-origin bypass before switching DNS. `RATE_LIMIT_TRUSTED_PROXY=true` is not a substitute for verifying the ingress configuration.

## Retire old hosting integrations

Disable old automatic deployments and Git repository integrations in the hosting account; revoke unnecessary GitHub App permissions separately. Inventory DNS, domains, certificates, environment variables, logs, media and scheduled tasks before cutover. These external operations are not performed by repository commits.

## Limitations

Native-service CI migration is still being verified across the repository. Do not interpret these instructions as approval to deploy, delete persistent resources, or disable existing security checks.
