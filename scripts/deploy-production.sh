#!/usr/bin/env bash
set -Eeuo pipefail
export NODE_ENV=production

: "${ZAWADA_DATABASE_URL:?ZAWADA_DATABASE_URL is required for the new runtime database}"
: "${ZAWADA_MIGRATION_DATABASE_URL:?ZAWADA_MIGRATION_DATABASE_URL is required for the new migration database}"

node scripts/validate-production-env.mjs
node scripts/migration-preflight.mjs
npm run db:generate
npm run db:check-client
npm run db:deploy
node scripts/migration-preflight.mjs

printf '%s\n' "Production migration deployment completed. Start or promote the application only after readiness succeeds."
