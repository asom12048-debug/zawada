# Zawada integration inventory — clean baseline

This document is the source of truth for external runtime connections. No production credentials, account identifiers, or provider endpoints are committed to this repository.

## Required platform services

| Capability | Current implementation | New-environment requirement |
| --- | --- | --- |
| Primary data | PostgreSQL through Prisma/pg | Provision a new database, new runtime role and separate migration role. Set ZAWADA_DATABASE_URL and ZAWADA_MIGRATION_DATABASE_URL only in the new secret manager. Use TLS and least privilege. |
| Authentication | NextAuth credentials, application-owned password hashes and sessions | Generate a new AUTH_SECRET; legacy NEXTAUTH_SECRET is ignored and no external identity provider is connected. |
| Trusted ingress | Application reads the verified x-real-ip header | Configure a new TLS reverse proxy that overwrites forwarding headers and blocks direct-origin access. |
| Distributed rate limiting | Provider-neutral Redis-compatible REST contract | Provision a new shared backend and set DISTRIBUTED_RATE_LIMIT_REST_URL, DISTRIBUTED_RATE_LIMIT_REST_TOKEN, DISTRIBUTED_RATE_LIMIT_ENABLED=true, and RATE_LIMIT_TRUSTED_PROXY=true. Production fails closed without it. |

## Intentionally disconnected capabilities

| Capability | State | Safe behavior until a new provider is installed |
| --- | --- | --- |
| SMS verification | No provider adapter or credentials bundled | Retailer SMS registration and SMS recovery are unavailable; no outbound SMS request is made. |
| Email delivery | No email provider connected | Self-service password recovery remains disabled; protected administrator reset remains available. |
| Object storage | No external bucket/account connected | Current catalog image storage remains in PostgreSQL. Do not run the unmerged object-storage migration proposal. |
| Payment gateway | No payment gateway integration found | Existing cash/credit and ledger workflows remain internal application records; no card payment is initiated. |
| Maps | User-initiated external navigation links only | No API key, account, background lookup, or server-side map integration is used. |
| Analytics / error reporting / SIEM | No runtime vendor account bundled | Use application logs and add a separately reviewed destination later if required. |

## Removed legacy connection surfaces

- Removed the direct Twilio Verify HTTP adapter and all Twilio runtime environment settings.
- Removed Upstash-specific names and account configuration. The rate-limit adapter now uses a provider-neutral contract; a newly provisioned compatible backend is required for production.
- Removed the stale private Prisma engine mirror sample and its mirror-only scripts. Standard Prisma generation uses the project's locked packages and normal Prisma engine resolution.
- Removed stale Resend configuration from local environment examples and documented that self-service email recovery is disabled.
- No Docker or Compose runtime was added; the repository remains on its native Node.js/systemd deployment model.

## Legacy hosting reference

GitHub repository metadata still advertises a Vercel-hosted URL, while the repository's approved deployment model is native Node.js/systemd and the platform-dependency audit forbids Vercel runtime dependencies. Treat that URL as a legacy deployment reference, not as the new production target. After the new host passes staging acceptance and rollback is verified, disconnect the old Vercel project/GitHub integration, remove its environment variables and deployment hooks, and clear the repository homepage field. Do not shut it down before the new deployment is accepted.

## Operator decommission checklist

The application cannot revoke credentials held by a hosting account or third-party provider. After deploying the clean baseline to a new environment:

1. Remove retired variables from the old hosting project's runtime and build environments, including old database URLs, `NEXTAUTH_SECRET`, Twilio, Upstash, Resend, and Prisma mirror settings.
2. Provision a new PostgreSQL database and separate runtime/migration roles. Verify the new application against the new database before revoking the old database user's access.
3. Generate a new `AUTH_SECRET`; do not copy the old secret. This intentionally invalidates sessions signed by the old secret.
4. Revoke old SMS, rate-limit, email and private mirror tokens from their provider consoles. Remove old GitHub Actions secrets and deployment variables after confirming no active workflow requires them.
5. Remove the old deployment's public ingress/DNS and hosting integration only after the new environment passes staging acceptance and rollback is verified.
6. Keep encrypted backups and audit exports under the data-retention policy. Do not delete database history as part of credential rotation.

The production environment validator rejects retired variable names if they remain present. This is deliberate: it prevents a fresh deployment from silently carrying forward an old connection.

## Reconnecting a provider safely

1. Select a provider and provision a brand-new account/project. Do not reuse old account tokens.
2. Store credentials only in the new environment's secret manager.
3. Implement a small adapter behind an application-owned interface; keep provider-specific URLs and payloads inside that adapter.
4. Add unit tests for success, malformed responses, timeouts, rate limits, retries, replay and provider outages.
5. Add isolated staging integration tests using test credentials.
6. Confirm failure behavior is safe when credentials are absent or the provider is down.
7. Update this inventory and deployment evidence before enabling the feature in production.

## Data preservation boundary

This cleanup changes source code, example configuration, tests and documentation only. It does not drop tables, delete rows, alter production credentials, revoke external accounts, or run migrations against any database. Existing data and audit history remain untouched.
