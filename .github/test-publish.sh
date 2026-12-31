#!/usr/bin/env bash
set -euo pipefail
export GITHUB_EVENT_NAME=push GITHUB_REF_TYPE=branch GITHUB_REF_NAME=main BEFORE=abc
git() { printf '%s\n' "$files"; }
export -f git
export files
check() {
  local got
  got=$(bash .github/publish-targets.sh)
  [[ "$got" == "$1" ]] || { echo "Expected '$1', got '$got'"; exit 1; }
}
files=js/game.js
check $'nsite=true\npages=true\nitch=true\nrelease=true'
GITHUB_REF_NAME=develop check 'nsite=true'
files=.github/preview/preview.py
check 'pages=true'
files=.github/preview/beta.py
check 'pages=true'
GITHUB_REF_NAME=develop check 'nsite=true'
files=sw.js
check $'nsite=true\npages=true\nrelease=true'
GITHUB_REF_TYPE=tag check 'release=true'
GITHUB_EVENT_NAME=schedule check 'nsite=true'
GITHUB_EVENT_NAME=workflow_dispatch TARGET=none check ''
GITHUB_EVENT_NAME=workflow_dispatch TARGET=itch check 'itch=true'
if GITHUB_EVENT_NAME=pull_request bash .github/publish-targets.sh; then exit 1; fi
