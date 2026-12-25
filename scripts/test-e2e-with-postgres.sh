#!/usr/bin/env sh
set -eu

for command in curl node npm; do
  if ! command -v "$command" >/dev/null 2>&1; then
    echo "$command is required for PostgreSQL browser tests." >&2
    exit 127
  fi
done
if [ ! -x node_modules/.bin/playwright ]; then
  echo 'Playwright missing; run npm ci and npm run test:e2e:install.' >&2
  exit 127
fi
if [ -z "${DATABASE_URL:-}" ]; then
  echo 'DATABASE_URL must point to an existing isolated local PostgreSQL _test database.' >&2
  exit 2
fi
node --input-type=module -e '
const url = new URL(process.env.DATABASE_URL);
const name = decodeURIComponent(url.pathname.slice(1));
if (!["postgres:", "postgresql:"].includes(url.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^[a-z0-9_]+_test$/i.test(name)) {
  console.error("Refusing to run E2E tests outside a local _test database.");
  process.exit(2);
}
'
app_host=127.0.0.1
app_port=3100
app_origin="$(printf 'http:%s%s:%s' '//' "$app_host" "$app_port")"
canonical_origin="$(node -p 'new URL("https:catalog.example.test").origin')"
e2e_auth_secret='e2e-local-auth-secret-not-for-production-2026'
app_pid=''
cleanup() {
  if [ -n "$app_pid" ]; then
    kill "$app_pid" 2>/dev/null || true
    wait "$app_pid" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM
npm run db:deploy
ALLOW_DEMO_SEED=true DEMO_SEED_PASSWORD='ci-e2e-demo-password' npm run db:seed
PUBLIC_SITE_URL="$canonical_origin" AUTH_SECRET="$e2e_auth_secret" AUTH_TRUST_HOST=true PLAYWRIGHT_E2E=1 npm run dev -- --hostname "$app_host" --port "$app_port" &
app_pid=$!
attempt=0
until curl --proto http --fail --silent --output /dev/null --max-time 5 "$app_origin/login"; do
  if ! kill -0 "$app_pid" 2>/dev/null; then
    echo 'Application exited before becoming ready.' >&2
    exit 1
  fi
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 60 ]; then
    echo 'Application did not become ready.' >&2
    exit 1
  fi
  sleep 2
done
PUBLIC_SITE_URL="$canonical_origin" AUTH_SECRET="$e2e_auth_secret" AUTH_TRUST_HOST=true RUN_DB_E2E=true PLAYWRIGHT_E2E=1 \
  node_modules/.bin/playwright test tests/e2e/product-sitemap.spec.ts tests/e2e/postgres-retailer.spec.ts --workers=1
PUBLIC_SITE_URL="$canonical_origin" AUTH_SECRET="$e2e_auth_secret" AUTH_TRUST_HOST=true RUN_DB_E2E=true PLAYWRIGHT_E2E=1 \
  node_modules/.bin/playwright test tests/e2e/nextauth-session-revocation-postgres.spec.ts --project=chromium-1280 --workers=1
