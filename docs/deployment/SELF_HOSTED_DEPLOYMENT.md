# Provider-neutral deployment of Zawada

This guide describes a self-managed Node.js deployment. It does not assume any hosting vendor. The existing `Dockerfile` and `docker-compose.yml` are development references, **not hardened production configurations**: the compose file includes a known database password, publishes the database port, and supplies a fallback authentication secret. Never deploy it unchanged.

## Infrastructure

- A Linux host or container platform able to run the Node.js version supported by `package.json` and the lockfile.
- PostgreSQL compatible with the Prisma schema and reviewed migrations, with encrypted backups, restricted network access, and restore tests.
- A TLS-terminating reverse proxy with an explicit trusted proxy boundary. Restrict direct access to the application origin.
- A reachable Redis-compatible REST EVAL service for production auth/mutation rate limiting. The current code expects `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`; these names reflect the existing protocol integration, not a hosting requirement. Verify the chosen provider's REST API compatibility before deployment.
- Secret management for `DATABASE_URL`, `AUTH_SECRET`/`NEXTAUTH_SECRET`, Redis credentials and any SMS provider keys. Never commit or expose secrets to the browser.

## Build and verify

1. On an isolated build worker, install locked dependencies: `npm ci`.
2. Validate the schema and generate Prisma client: `npm run db:generate`.
3. Run `npm run lint`, `npm run typecheck`, `npm run test:run`, and `npm run build`.
4. Run PostgreSQL, browser, and security CI suites against disposable resources. Treat external-network build failures as blockers until independently verified.
5. Back up the target database and test restoration. Review migrations and historical reservation reconciliation before applying `npm run db:deploy` to any populated environment.
6. Deploy the built application to the target host, configure secrets through its secret manager, and run `npm run start` behind the trusted TLS proxy. Do not publish the database port or expose the application origin directly.
7. Check `/api/health`, authentication, role checks, order reservation, images, and expected 429/503 behavior. Set up monitoring, alerts and a reversible release procedure.

## Security-critical cutover

Production auth and mutation routes intentionally fail closed with HTTP 503 when shared rate limiting is disabled or unavailable. **Do not deploy expecting those routes to work until the Redis REST endpoint, secrets, and trusted ingress are verified.** `RATE_LIMIT_TRUSTED_PROXY=true` is an operator assertion only. Test forged `X-Real-IP` and `X-Forwarded-For`, IPv4/IPv6, multiple proxy hops, and direct-origin bypass in a non-production environment. The edge must overwrite untrusted forwarding headers before the application receives them.

## Removing the old hosting integration

1. Disable automatic Git deployments in the old hosting account, disconnect its Git repository integration, and revoke its GitHub App access to this repository. These are **external account operations**, not achieved by deleting repository files.
2. Inventory DNS, custom domains, TLS certificates, environment variables, logs, image/object storage, and scheduled jobs before migration. Transfer or replace each dependency without exposing secrets.
3. Point DNS to the new host only after staging smoke tests and rollback readiness. Monitor failures and keep a verified rollback route.
4. Confirm old deployment endpoints are disabled only after successful cutover. Avoid deleting any live database or media objects as part of repository cleanup.

## Limitations

This document does not prove production readiness, verify actual hosting account settings, or authorize production migration. It deliberately avoids a provider-specific DNS, proxy or secret-management recipe because those depend on the selected infrastructure.
