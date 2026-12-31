#!/usr/bin/env bash
# Only invoked after the full test matrix, never on a PR or feature push.
set -euo pipefail
case "$GITHUB_EVENT_NAME" in
  schedule) echo nsite=true ;;
  workflow_dispatch)
    case "$TARGET" in
      itch|nsite|pages) echo "$TARGET=true" ;;
      none) ;;
      *) exit 1 ;;
    esac ;;
  push)
    if [[ "$GITHUB_REF_TYPE" == tag ]]; then
      echo release=true
      exit 0
    fi
    # Include removals and both sides of renames. A new branch needs a full sync.
    if [[ "$BEFORE" == 0000000000000000000000000000000000000000 ]]; then
      changed=$(git ls-files)
    else
      changed=$(git diff --no-renames --name-only "$BEFORE" HEAD)
    fi
    shared='index\.html$|privacy\.html$|LICENSE$|three\.min\.js$|wilhelm\.mp3$|tire-screech\.mp3$|audio/|css/|js/|icons/'
    if [[ "$GITHUB_REF_NAME" == develop ]] && grep -Fxq '.github/preview/beta.py' <<< "$changed"; then
      echo nsite=true
      exit 0
    fi
    if grep -Eq "^($shared|manifest\.webmanifest$|sitemap\.xml$|sw\.js$|screenshots/|air-attack/|de/|\.github/workflows/deploy-nsite\.yml$|tools/deploy-nsite\.sh$)" <<< "$changed"; then
      echo nsite=true
    fi
    if [[ "$GITHUB_REF_NAME" == main ]]; then
      echo pages=true
      if grep -Eq "^($shared|tools/build-itch\.sh$|\.github/workflows/deploy-itch\.yml$)" <<< "$changed"; then
        echo itch=true
      fi
      if grep -Evq '^(\.github/|tests/|docs/|CONTRIBUTING\.md$|tools/(check\.sh|test-inventory\.cjs)$)' <<< "$changed"; then
        echo release=true
      fi
    fi ;;
  *) exit 1 ;;
esac
