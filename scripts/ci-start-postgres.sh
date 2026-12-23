#!/usr/bin/env bash
set -euo pipefail
# Only for disposable GitHub-hosted Ubuntu runners. Never use on production hosts.
if [[ "${CI:-}" != 'true' || "${GITHUB_ACTIONS:-}" != 'true' ]]; then
  echo 'Refusing PostgreSQL provisioning outside GitHub Actions CI.' >&2
  exit 2
fi
name="${1:-jit_fmcg_test}"
if [[ ! "$name" =~ ^[a-z0-9_]+_test$ ]]; then
  echo 'Test database name must end in _test.' >&2
  exit 2
fi
sudo apt-get update
sudo apt-get install -y postgresql-16 postgresql-client-16
sudo pg_ctlcluster 16 main start
sudo -u postgres psql -v ON_ERROR_STOP=1 -c "ALTER USER postgres WITH PASSWORD 'postgres'"
if ! sudo -u postgres psql -Atqc "SELECT 1 FROM pg_database WHERE datname = '$name'" | grep -qx 1; then
  sudo -u postgres createdb "$name"
fi
for attempt in $(seq 1 30); do
  if PGPASSWORD=postgres pg_isready -h 127.0.0.1 -U postgres -d "$name" >/dev/null 2>&1; then
    echo 'Isolated PostgreSQL service ready.'
    exit 0
  fi
  sleep 2
done
echo 'PostgreSQL readiness check failed.' >&2
exit 1
