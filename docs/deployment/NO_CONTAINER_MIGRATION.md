# Container-free development and CI migration

Zawada runs as a native Node.js/Next.js process. Container image and Compose recipes have been removed from this branch. The migration is **in progress**: some independent GitHub Actions workflows and historical documentation may still mention container tooling. Do not merge until those jobs have equivalent native-service coverage and pass.

## Local prerequisites

- Install the Node.js version required by `package.json`, npm, PostgreSQL, and (for Redis integration) a locally installed Redis server or compatible isolated test endpoint.
- Create a dedicated PostgreSQL database with a name ending in `_test`, for example `jit_fmcg_test`, and a least-privileged test role. Never use a production URL for tests.
- Set `DATABASE_URL` to the isolated database and configure required test secrets locally without committing them.
- Install dependencies using `npm ci`, then run `npm run db:generate`.
- Start the OS-managed PostgreSQL service and verify connectivity. The test wrappers no longer create databases or launch containers.

## Tests without containers

- `npm run lint` and `npm run typecheck` for static checks.
- `npm run test:run` for the unit suite.
- `node scripts/test-with-postgres.mjs` for PostgreSQL-backed tests using an already running isolated `_test` database.
- `bash scripts/test-e2e-with-postgres.sh` for the PostgreSQL E2E wrapper against that test database.
- Start an isolated native Redis service when running Redis integration checks; never silently replace distributed security checks with in-memory behavior.
- For GitHub Actions, `scripts/ci-start-postgres.sh` provisions native PostgreSQL only on the hosted CI runner, with an explicitly named `_test` database. The main CI and selected integration workflows now use this instead of container services. Remaining workflows must be converted and validated individually.

## Native application deployment

1. Provision a dedicated Linux host, Node.js runtime, managed PostgreSQL, TLS reverse proxy, and secrets management.
2. Run `npm ci`, `npm run db:generate`, `npm run lint`, `npm run typecheck`, `npm run test:run`, and `npm run build` on a clean build worker.
3. Verify database backups and restore, then review migrations before `npm run db:deploy` on any populated database.
4. Run `npm run start` under an unprivileged supervised system service; restrict database access and direct access to the application origin.
5. Configure and verify the Redis REST endpoint, trusted proxy headers, IPv4/IPv6 behavior, and expected HTTP 429/503 responses before exposing production routes.
6. Perform browser, authentication, inventory and migration smoke tests in staging, and prepare rollback.

## Safety and remaining work

- Never delete existing databases, volumes or other persistent resources as part of repository cleanup.
- Review every workflow under `.github/workflows` for `services:`, container-based actions, and direct `docker` invocations; replace with native services while retaining the same tests and security gates.
- Review older docs and scripts for outdated commands. Do not treat a repository search on the default branch as proof that this feature branch is clean.
- No production environment has been migrated or validated by these documentation changes.
