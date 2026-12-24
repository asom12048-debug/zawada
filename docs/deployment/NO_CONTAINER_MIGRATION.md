# Container-free development and CI

Zawada uses native Node.js/Next.js and PostgreSQL. The repository's former container image and Compose recipes were removed, and the PostgreSQL integration workflows were migrated to native PostgreSQL on disposable GitHub-hosted runners in PR #146. This document describes the intended setup; it does **not** certify any production migration.

## Local prerequisites

- Install the Node.js version required by the project, npm, and PostgreSQL. Distributed rate-limit integration tests require an isolated Redis-compatible test service or compatible test endpoint; no production vendor account is bundled.
- Create a dedicated PostgreSQL database ending in `_test`, for example `jit_fmcg_test`, with test-only credentials. Never use a production URL for tests.
- Configure `DATABASE_URL` for that isolated database, keep secrets out of Git, and run `npm ci` and `npm run db:generate`.
- Start PostgreSQL using the operating system's service manager and verify it with `pg_isready`. Local test wrappers expect a running database; they do not provision one.

## Tests without containers

- `npm run lint` and `npm run typecheck` for static checks.
- `npm run test:run` for unit tests.
- `node scripts/test-with-postgres.mjs` for database-backed tests using an already running `_test` database.
- `bash scripts/test-e2e-with-postgres.sh` for PostgreSQL browser E2E tests.
- Keep Redis integration tests and distributed rate-limiting security gates enabled; do not replace shared limiting with in-memory behavior.
- GitHub Actions uses `scripts/ci-start-postgres.sh` to provision native PostgreSQL 16 on temporary CI runners, with an explicitly named `_test` database. The independent PostgreSQL workflows were converted in PR #146 and passed its checks. Review new workflows individually to avoid reintroducing container services.

## Native application deployment

1. Provision a dedicated Linux host, Node.js runtime, PostgreSQL, TLS reverse proxy and secrets management.
2. On a clean build worker run `npm ci`, `npm run db:generate`, `npm run lint`, `npm run typecheck`, `npm run test:run` and `npm run build`.
3. Verify backups and restore procedures, and review migrations before running `npm run db:deploy` on populated databases.
4. Run `npm run start` as an unprivileged supervised system service, with restricted network and database access.
5. Configure and verify Redis-backed distributed rate limiting, trusted proxy headers, IPv4/IPv6 behavior and expected HTTP 429/503 responses.
6. Test authentication, browser flows, inventory, migrations and rollback in staging before production deployment.

## Safety and verification

- Never delete production databases, persistent data or backups as part of repository cleanup.
- When adding or editing `.github/workflows` files, inspect for `services:`, container-based actions and direct container runtime commands. Retain equivalent native-service tests and all security gates.
- The historical term `docker` may remain in negative regression assertions or production-secret placeholder detection. Those references are safeguards, not runtime dependencies; do not weaken them merely to eliminate a keyword.
- GitHub code search may show older indexed revisions. Check the target branch's file contents directly before declaring a dependency present or absent.
- No production environment has been migrated or validated by these documentation changes.
