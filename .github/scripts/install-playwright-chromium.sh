#!/usr/bin/env bash
set -euo pipefail

# Keep the runner's unrelated APT repositories enabled.
disabled=()
restore_sources() {
  local status=$? source
  for source in "${disabled[@]}"; do
    sudo mv -- "${source}.playwright-disabled" "$source" || status=1
  done
  exit "$status"
}
trap restore_sources EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

for source in /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; do
  [[ -f "$source" ]] || continue
  grep -Fq 'packages.microsoft.com/ubuntu/24.04/prod' "$source" || continue
  if ! awk '
    function target(uri) {
      return uri ~ /^https:\/\/packages[.]microsoft[.]com\/ubuntu\/24[.]04\/prod\/?$/
    }
    /^[[:space:]]*(#|$)/ { next }
    FILENAME ~ /[.]list$/ {
      entry = $0
      sub(/^[[:space:]]*deb(-src)?[[:space:]]+/, "", entry) || (bad = 1)
      sub(/^\[[^]]*\][[:space:]]+/, "", entry)
      split(entry, parts, /[[:space:]]+/)
      if (target(parts[1])) found = 1; else bad = 1
      next
    }
    /^[[:space:]]/ { bad = 1; next }
    tolower($1) == "uris:" {
      if (NF < 2) bad = 1
      for (i = 2; i <= NF; i++) {
        if (target($i)) found = 1; else bad = 1
      }
      next
    }
    tolower($0) ~ /^uris:/ { bad = 1 }
    END { exit (bad || !found) }
  ' "$source"; then
    echo "Mixed or unsupported APT source file; refusing to disable: $source" >&2
    exit 1
  fi
  [[ ! -e "${source}.playwright-disabled" && ! -L "${source}.playwright-disabled" ]]
  sudo mv -- "$source" "${source}.playwright-disabled"
  disabled+=("$source")
done

npx --no-install playwright install --with-deps chromium
