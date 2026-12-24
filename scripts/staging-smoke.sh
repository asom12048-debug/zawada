#!/usr/bin/env bash
set -Eeuo pipefail

: "${STAGING_URL:?Set STAGING_URL to the HTTPS staging origin}"
base="$(node scripts/validate-staging-url.mjs "$STAGING_URL")"

for path in '/api/health?mode=live' '/api/health'; do
  echo "Checking ${path}"
  body="$(mktemp)"
  trap 'rm -f "$body"' EXIT
  code="$(curl --proto '=https' --proto-redir '=https' --fail-with-body --silent --show-error --location --max-redirs 3 --max-time 10 --output "$body" --write-out '%{http_code}' "$base$path")"
  if [[ "$code" != 200 ]]; then
    echo "Unexpected HTTP status $code for $path" >&2
    exit 1
  fi
  node -e 'const fs=require("node:fs");const body=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));if(body.ok!==true||body.data?.status!=="ok")process.exit(1);if(process.argv[2]==="ready"&&body.data?.database!=="ok")process.exit(1)' "$body" "$( [[ "$path" == '/api/health' ]] && echo ready || echo live )"
  rm -f "$body"
  trap - EXIT
done

echo 'Staging liveness and database readiness passed.'
