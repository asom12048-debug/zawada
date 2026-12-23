# Removing container tooling safely

The application itself runs as a Node.js/Next.js process; container tooling is not required by the runtime. This branch removes the repository's Dockerfile, offline Dockerfile, ignore files, bake config, and Compose definitions. **This is not yet a complete removal of Docker from development or CI.**

## Remaining dependencies to replace before merging

- `package.json` still includes `local:start-db`, `local:stop`, `docker:build`, and `docker:offline:prepare`. Update scripts and developer instructions together with tested non-container equivalents.
- `scripts/docker-build.sh`, `scripts/local-demo.mjs`, PostgreSQL test scripts, and other deployment scripts may invoke Docker; inspect and replace their usage.
- GitHub Actions PostgreSQL/Redis service-container jobs and any Docker-based browser jobs require replacement with an isolated, non-container PostgreSQL/Redis test service. **Do not remove or skip security, migration, concurrency, or integration tests to make this migration pass.**
- Local database alternative: install PostgreSQL directly as a managed OS service or use a dedicated hosted test database. Keep separate test credentials and databases; never point tests at production.
- Redis alternative: run a dedicated non-container Redis test service or compatible managed Redis REST test endpoint, preserving atomic EVAL integration checks.

## Deployment without containers

1. Provision a dedicated Linux host with a supported Node.js runtime, PostgreSQL, TLS reverse proxy, and secrets manager.
2. Use `npm ci`, `npm run db:generate`, `npm run lint`, `npm run typecheck`, `npm run test:run`, and `npm run build` on a clean build worker.
3. Back up and verify restore of the database; review migrations before applying `npm run db:deploy`.
4. Run `npm run start` under a supervised, unprivileged service account. Configure a reverse proxy and restrict direct access.
5. Configure and verify Redis REST and trusted ingress; production auth/mutation routes fail closed if rate limiting is unavailable.
6. Run complete CI and end-to-end smoke tests against isolated resources before cutover.

## Rollback and safety

No live containers, Docker volumes, images, deployments or databases are removed by repository changes. Do not delete running services or volumes before identifying any persistent data. Existing CI is expected to need changes before this branch can be merged safely.
