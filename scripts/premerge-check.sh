#!/usr/bin/env bash
set -Eeuo pipefail
EXPECTED_BRANCH="${EXPECTED_BRANCH:-feature/security-contract-hardening}"
RUN_E2E="${RUN_E2E:-1}"
REQUIRE_GITLEAKS="${REQUIRE_GITLEAKS:-0}"
PREMERGE_SMOKE="${PREMERGE_SMOKE:-0}"
APP_PORT="${PORT:-3000}"
BASE_URL="$(printf 'http:%s127.0.0.1:%s' '//' "$APP_PORT")"
APP_PID=''
TMP_DIR=''
VERIFIED_BRANCH=''
VERIFIED_SHA=''
log() { printf '\n[premerge] %s\n' "$*"; }
fail() { printf '\n[premerge] ERROR: %s\n' "$*" >&2; exit 1; }
cleanup() {
  local status=$?
  trap - EXIT INT TERM
  if [[ -n "$APP_PID" ]] && kill -0 "$APP_PID" 2>/dev/null; then
    kill "$APP_PID" 2>/dev/null || true
    wait "$APP_PID" 2>/dev/null || true
  fi
  if [[ $status -ne 0 && -n "$TMP_DIR" && -f "$TMP_DIR/app.log" ]]; then
    tail -n 200 "$TMP_DIR/app.log" >&2 || true
  fi
  [[ -z "$TMP_DIR" ]] || rm -rf "$TMP_DIR"
  exit "$status"
}
trap cleanup EXIT INT TERM
for tool in git node npm curl; do
  command -v "$tool" >/dev/null 2>&1 || fail "Required tool not found: $tool"
done
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || fail 'Run inside the repository.'
cd "$(git rev-parse --show-toplevel)"
VERIFIED_BRANCH="$(git branch --show-current)"
[[ -n "$VERIFIED_BRANCH" ]] || fail 'Detached HEAD is not supported.'
[[ "$VERIFIED_BRANCH" == "$EXPECTED_BRANCH" ]] || fail "Expected branch '$EXPECTED_BRANCH', found '$VERIFIED_BRANCH'."
[[ -z "$(git status --porcelain)" ]] || fail 'Working tree must be clean.'
VERIFIED_SHA="$(git rev-parse HEAD)"
git fetch origin --prune
git rev-parse --verify origin/main >/dev/null 2>&1 || fail 'origin/main is unavailable.'
BEHIND_COUNT="$(git rev-list --count HEAD..origin/main)"
[[ "$BEHIND_COUNT" == '0' ]] || fail "Branch is behind origin/main by $BEHIND_COUNT commits."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[[ "$NODE_MAJOR" == '22' ]] || fail 'Node.js 22 is required.'
if [[ "$PREMERGE_SMOKE" == '1' ]]; then
  log "Smoke mode verified tools, repository state, branch, origin/main freshness, and Node.js 22."
  log "SUCCESS: pre-merge smoke check passed."
  exit 0
fi
[[ -n "${DATABASE_URL:-}" ]] || fail 'DATABASE_URL for an existing local _test database is required.'
node --input-type=module -e '
const u = new URL(process.env.DATABASE_URL);
const name = decodeURIComponent(u.pathname.slice(1));
if (!["postgres:", "postgresql:"].includes(u.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) || !/^[a-z0-9_]+_test$/i.test(name)) process.exit(2);
' || fail 'Refusing database operations outside a local _test database.'
# Pin both application and migration processes to the already-validated local
# _test URL. Never inherit a stale remote ZAWADA_* value into this harness.
export ZAWADA_DATABASE_URL="$DATABASE_URL"
export ZAWADA_MIGRATION_DATABASE_URL="$DATABASE_URL"
export AUTH_SECRET="${AUTH_SECRET:-premerge-local-only-secret-change-me}"
export AUTH_TRUST_HOST="${AUTH_TRUST_HOST:-true}"
npm ci --prefer-offline --no-audit --no-fund
npm run db:generate
npm run db:check-client
npm run db:deploy
npm run typecheck
npx vitest run tests/api-contracts.test.ts tests/api-response.test.ts
npm run test:run
npm run test:coverage
npm run test:db
npm run build
if [[ "$RUN_E2E" == '1' ]]; then
  npm run test:e2e:install
  npm run test:e2e
fi
TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/jit-premerge.XXXXXX")"
PORT="$APP_PORT" npm run start >"$TMP_DIR/app.log" 2>&1 &
APP_PID=$!
for attempt in $(seq 1 60); do
  if curl --silent --show-error --fail --max-time 5 "$BASE_URL/api/health" >"$TMP_DIR/health.json"; then break; fi
  kill -0 "$APP_PID" 2>/dev/null || fail 'Production server exited before becoming healthy.'
  [[ "$attempt" -lt 60 ]] || fail 'Production server did not become healthy.'
  sleep 2
done
curl --silent --show-error --dump-header "$TMP_DIR/login.headers" --output /dev/null --max-time 10 "$BASE_URL/login"
for header in content-security-policy x-content-type-options referrer-policy permissions-policy x-frame-options cross-origin-opener-policy cross-origin-resource-policy; do
  grep -Eiq "^${header}:" "$TMP_DIR/login.headers" || fail "Missing security header: $header"
done
ORDERS_STATUS="$(curl --silent --show-error --max-time 10 --output "$TMP_DIR/orders.json" --write-out '%{http_code}' "$BASE_URL/api/orders")"
[[ "$ORDERS_STATUS" == '401' ]] || fail "Expected unauthenticated /api/orders 401, got $ORDERS_STATUS."
node - "$TMP_DIR/orders.json" <<'NODE'
const fs = require('node:fs');
const raw = fs.readFileSync(process.argv[2], 'utf8');
let value;
try { value = JSON.parse(raw); } catch { process.exit(1); }
if (value?.ok !== false) process.exit(1);
NODE
kill "$APP_PID"
wait "$APP_PID" 2>/dev/null || true
APP_PID=''
if command -v gitleaks >/dev/null 2>&1; then
  gitleaks detect --source . --no-banner --redact
  gitleaks git --log-opts="origin/main..HEAD" --redact
elif [[ "$REQUIRE_GITLEAKS" == '1' ]]; then
  fail 'Gitleaks is required but not installed.'
else
  log 'WARNING: local Gitleaks unavailable; CI still enforces secret scanning.'
fi
[[ -z "$(git status --porcelain --untracked-files=no)" ]] || fail 'Verification changed tracked files.'
[[ "$(git branch --show-current)" == "$VERIFIED_BRANCH" ]] || fail 'Branch changed.'
[[ "$(git rev-parse HEAD)" == "$VERIFIED_SHA" ]] || fail 'HEAD changed.'
log "SUCCESS: all enabled pre-merge checks passed for $VERIFIED_SHA."
