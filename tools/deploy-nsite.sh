#!/usr/bin/env bash
set -euo pipefail

cd "${1:?Expected staged site directory}"
nsyte=${2:?Expected absolute path to nsyte}
key=${NSITE_SECKEY:?Missing NSITE_SECKEY}
unset NSITE_SECKEY
IFS=, read -ra servers <<< "${BLOSSOM_SERVERS:?Missing BLOSSOM_SERVERS}"
[[ ${#servers[@]} -ge 2 && ${servers[0]} != "${servers[1]}" ]] ||
  { echo "::error::Expected two distinct Blossom servers"; exit 1; }

for file in index.html air-attack/index.html de/air-attack/index.html air-attack/{history.css,directory.js} screenshots/duel-telemetry.webp; do
  test -s "$file" || { echo "::error::Missing $file"; exit 1; }
done
checksums=$(find . -type f -print0 | xargs -0 sha256sum | sort -u -k1,1)

# nsyte may report success when only one replica exists. Verify actual GETs,
# not just the HEAD responses used during upload preflight.
verify() {
  local server=$1
  echo "Checking $server"
  xargs -d '\n' -P 2 -n 1 bash -c '
    set -eo pipefail
    hash=${2%% *}
    curl -fsSL --max-time 30 --retry 2 "$1/$hash" |
      sha256sum --check --status <(echo "$hash  -") ||
      { echo "Failed verification on $1: ${2#*  }"; exit 1; }
  ' verify "$server" <<< "$checksums"
}

# Keep the full site and both server tags in every manifest. --sync checks
# unchanged files too and skips blobs already present on each server.
for attempt in 1 2 3; do
  echo "Blossom sync $attempt/3"
  "$nsyte" deploy . --no-config --non-interactive --skip-secrets-scan \
    --servers "$BLOSSOM_SERVERS" --sync --concurrency 1 \
    --relays wss://nos.lol,wss://relay.primal.net --sec "$key"

  failed=()
  for server in "${servers[@]}"; do
    verify "$server" || failed+=("$server")
  done
  if (( ${#failed[@]} == 0 )); then
    echo "All replicas verified"
    exit 0
  fi
  if (( attempt < 3 )); then
    echo "::warning::Incomplete replicas: ${failed[*]}. Retrying sync."
    sleep "$((60 * attempt))"
  fi
done
echo "::error::Incomplete replicas after three syncs: ${failed[*]}"
exit 1
