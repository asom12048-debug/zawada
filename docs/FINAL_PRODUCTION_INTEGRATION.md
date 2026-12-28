# ZAWADA Final Production Integration

## Purpose

This document is the controlled production-integration checklist for ZAWADA. It separates repository work from account-side provisioning and keeps production deployment manual.

## Current baseline

- Integration branch: `infra/final-production-integration`
- Base: `deploy/cloudflare` at `d2f60d82fb880cd76ca673a7ea2135a9873a7b15`
- Cloudflare Worker entry: `cloudflare/worker.mjs`
- PostgreSQL access on Cloudflare: Hyperdrive binding `HYPERDRIVE`
- Current authentication: NextAuth v4; do not introduce a second identity authority during this cutover.
- Distributed rate limiting: Upstash REST credentials are already expected by the deployment workflow.
- Object storage: no R2 binding or storage adapter is currently configured.
- Analytics: Umami is not currently wired into the application.

This branch is intentionally separate from `main` and from the existing Cloudflare deployment PR. No production deployment or database migration is authorized by this document.

## Production architecture decision

| Concern | Selected service | Boundary |
|---|---|---|
| Application runtime | Cloudflare Workers + OpenNext + Durable Objects | Runtime secrets and bindings live in Cloudflare |
| Relational data | Neon PostgreSQL | Hyperdrive connects the Worker; migrations use a separate direct connection |
| Connection management | Cloudflare Hyperdrive | Caching disabled for transactional application traffic |
| Object storage | Cloudflare R2 | Store binary objects; PostgreSQL stores object metadata and ownership |
| Distributed rate limits | Upstash Redis REST | Secrets only; fail-closed/fail-open behavior must match the security policy |
| Authentication | Existing NextAuth v4 | One identity authority for the initial production release |
| Product analytics | Umami | Anonymous/aggregated events only; no customer PII or credentials |

## Required account-side resources

Provision these in the provider dashboards before enabling production deployment:

1. Neon project and production database.
   - Create a dedicated runtime role with only the permissions required by the application.
   - Create a separate migration role for schema changes.
   - Keep the direct migration connection string private.
2. Cloudflare Hyperdrive configuration pointing to the Neon database.
   - Disable query caching.
   - Use the runtime database role, not the migration role.
3. Cloudflare R2 bucket for application media.
   - Keep private by default.
   - Do not expose private enrollment or proof documents through a public bucket domain.
4. Upstash Redis database with REST API enabled.
5. Umami Cloud site (or an explicitly approved self-hosted instance) after the privacy/CSP review.

Never paste connection strings, API tokens, passwords, or signing secrets into issues, pull requests, source files, or chat. Add them directly to the correct provider or GitHub Environment secret store.

## GitHub production environment contract

Environment: `production`

### Secrets

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`
- `ZAWADA_MIGRATION_DATABASE_URL` — direct Neon connection using the migration role
- `AUTH_SECRET` — high-entropy random value
- `DISTRIBUTED_RATE_LIMIT_REST_URL`
- `DISTRIBUTED_RATE_LIMIT_REST_TOKEN`

### Variables

- `HYPERDRIVE_ID`
- `APP_URL`

The application runtime database URL is provided by the Hyperdrive binding. Do not add a production `DATABASE_URL` that bypasses Hyperdrive.

## Object storage migration rules

Current media paths persist image bytes in PostgreSQL for:
- `StorefrontProduct`
- `StorefrontBrandMedia`
- `CatalogGalleryImage`
- `ShopFieldEnrollment`

The migration must be additive and reversible:

1. Introduce a storage interface and an R2 implementation behind a binding.
2. Preserve current database-backed reads while new writes are validated.
3. Add object-key and metadata fields with a migration that does not delete existing bytes.
4. Upload an object before committing its metadata; on database failure, remove the newly uploaded object.
5. Verify MIME type from file bytes, size limits, ownership, and access policy server-side.
6. Keep enrollment photos private and authorization-gated. Product/catalog images may be public only after an explicit publication check.
7. Backfill existing objects in batches with checksums and row-level outcome logs.
8. Compare counts and checksums before switching reads to R2.
9. Retain old bytes through a rollback window; only a separately reviewed migration may remove them.

Do not make a public bucket or return permanent public URLs for private media.

## Deployment gates

- [ ] Repository changes reviewed and all CI checks green on the integration PR.
- [ ] Neon runtime and migration roles verified independently.
- [ ] Hyperdrive connection tested from the actual Cloudflare runtime.
- [ ] R2 upload/read/delete tested in a non-production bucket, including private-object authorization.
- [ ] Upstash rate-limit integration tested against the real REST endpoint.
- [ ] NextAuth login, role boundaries, password changes, and session revocation tested on Cloudflare.
- [ ] Umami CSP, consent/privacy behavior, and event payload allowlist reviewed.
- [ ] Database backup/restore rehearsal completed.
- [ ] Staging smoke tests and rollback rehearsal completed.
- [ ] Production deploy manually approved and run from the protected `main` branch.

## Operational safeguards

- Keep production deployment manual.
- Do not run migrations automatically on every push or merge.
- Take and verify a database backup before production migrations.
- Do not use the migration role for normal application traffic.
- Do not log secrets, full connection strings, session tokens, customer phone numbers, or uploaded file contents.
- Health checks must verify database reachability without exposing internal connection details.
- Rollback of application code does not reverse database migrations; migrations must remain backward-compatible across the rollback window.
