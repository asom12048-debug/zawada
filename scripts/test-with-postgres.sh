#!/usr/bin/env sh
set -eu
# PostgreSQL must already be running; no service is started or deleted here.
if [ -z "${DATABASE_URL:-}" ]; then
  echo 'DATABASE_URL for a dedicated local _test PostgreSQL database is required.' >&2
  exit 2
fi
node scripts/test-with-postgres.mjs
