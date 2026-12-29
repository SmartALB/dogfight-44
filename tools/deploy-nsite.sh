#!/usr/bin/env bash
set -euo pipefail

cd "${1:?Expected staged site directory}"
nsyte=${2:?Expected absolute path to nsyte or --check}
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

verify_all() {
  local server
  failed=()
  for server in "${servers[@]}"; do
    verify "$server" || failed+=("$server")
  done
  if (( ${#failed[@]} )); then
    echo "::warning::Incomplete or unavailable replicas: ${failed[*]}"
    return 1
  fi
  echo "All replicas verified"
}

# Read-only health check. Reserve exit 2 for a failed replica verification;
# staging/configuration errors must not trigger a deployment.
if [[ $nsyte == --check ]]; then
  verify_all || exit 2
  exit 0
fi

# Only main may publish the root manifest. Never fall back to root on other refs.
case "${GITHUB_REF:-}" in
  refs/heads/main) site=() ;;
  refs/heads/develop) site=(--name beta) ;;
  *) echo "::error::Unsupported deployment ref"; exit 1 ;;
esac
key=${NSITE_SECKEY:?Missing NSITE_SECKEY}
unset NSITE_SECKEY
# Keep the full site and both server tags in every manifest. --sync checks
# unchanged files too and skips blobs already present on each server.
for attempt in 1 2 3; do
  echo "Blossom sync $attempt/3"
  "$nsyte" deploy . "${site[@]}" --no-config --non-interactive --skip-secrets-scan \
    --servers "$BLOSSOM_SERVERS" --sync --concurrency 1 \
    --relays wss://nos.lol,wss://relay.primal.net --sec "$key"

  verify_all && exit 0
  if (( attempt < 3 )); then
    sleep "$((60 * attempt))"
  fi
done
echo "::error::Incomplete replicas after three syncs: ${failed[*]}"
exit 1
