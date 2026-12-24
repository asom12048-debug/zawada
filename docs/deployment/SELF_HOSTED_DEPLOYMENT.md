# Provider-neutral, container-free deployment of Zawada

Deploy Zawada as a native Node.js/Next.js process on a dedicated Linux host. No container runtime is required for the application. This document is a deployment checklist, not evidence that a production environment has been migrated.

## Infrastructure

- A Linux host with a supported Node.js runtime and npm.
- PostgreSQL managed as an OS service or dedicated managed database, with network restrictions, encrypted backups and tested restoration. Production uses only `ZAWADA_DATABASE_URL` and `ZAWADA_MIGRATION_DATABASE_URL`; legacy `DATABASE_URL` and `MIGRATION_DATABASE_URL` are ignored by production runtime/migration commands.
- A TLS reverse proxy with a trusted ingress boundary. Block direct public access to the application origin.
- A newly provisioned shared rate-limit service implementing the Redis-compatible REST EVAL contract. Configure `DISTRIBUTED_RATE_LIMIT_REST_URL` and `DISTRIBUTED_RATE_LIMIT_REST_TOKEN` from the new secret manager; no legacy vendor account is bundled.
- Secret management for `ZAWADA_DATABASE_URL`, `ZAWADA_MIGRATION_DATABASE_URL`, a newly generated `AUTH_SECRET`, and the newly provisioned rate-limit backend credentials. Legacy `NEXTAUTH_SECRET` is ignored. SMS remains disabled until a replacement adapter is added. Do not store production secrets in source control.

## Build and run

1. On a clean Linux build worker, run `npm ci` and `npm run db:generate`.
2. Run `npm run lint`, `npm run typecheck`, `npm run test:run`, and `npm run build`.
3. Run PostgreSQL integration, distributed rate-limit, security and browser suites against isolated non-production services. A failed or unrun check is not a pass.
4. Back up the target database and verify a restore. Review migrations and inventory reconciliation before `npm run db:deploy` on populated data.
5. Configure secrets in the host's secret manager and run `npm run start` as an unprivileged supervised system service. Configure automatic restart, health monitoring, TLS, logging and rollback.
6. Verify `/api/health`, login, role enforcement, inventory reservation, media delivery and HTTP 429/503 responses in staging.

## Security-critical cutover

Protected production routes intentionally fail closed with HTTP 503 when distributed rate limiting is unavailable. Validate the configured rate-limit REST adapter, proxy trust, forwarding-header overwrite, IPv4/IPv6, and direct-origin bypass before switching DNS. `RATE_LIMIT_TRUSTED_PROXY=true` is not a substitute for verifying the ingress configuration.

## Retire old hosting integrations

Disable old automatic deployments and Git repository integrations in the hosting account; revoke unnecessary GitHub App permissions separately. Inventory DNS, domains, certificates, environment variables, logs, media and scheduled tasks before cutover. These external operations are not performed by repository commits.

## Limitations

Native-service CI migration is still being verified across the repository. Do not interpret these instructions as approval to deploy, delete persistent resources, or disable existing security checks.
