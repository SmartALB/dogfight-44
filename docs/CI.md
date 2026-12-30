# CI and deployment operations

## Test ownership

Register every `tests/**/*.cjs` file exactly once in `tools/test-inventory.cjs`.
`bash tools/check.sh` verifies the inventory and runs the unit group. Hangar
and combat load browser-only modules; they are not standalone Node tests.
`node tests/hangar.cjs --software` covers the touch controls and the three
fixed-step intercept seeds. `node tests/combat-scenarios.cjs --software` runs
the combat regressions. Failure artifacts include the assertion and, when CDP
is available, a screenshot and a small state snapshot. Retention: seven days.

Playwright fixtures require local dependencies. Arena bot and shot fixtures
use `node tests/hangar.cjs --nostr-data --bots` or `--nostr-data --shots=4`
with local relay dependencies. `flight-gpu` requires hardware and a local arena.
Do not treat these as covered by a green quick run.

Chrome for Testing is pinned in `.github/actions/browser/action.yml`. Review
this version for security updates separately from Dependabot's weekly GitHub
Actions updates. Compare nightly FPS and heap in the job summary; runner
variance means the trend is advisory, not a pass/fail threshold.

## Publishing

CI is the entry point. The six required test names are unchanged. Only a
successful full suite can select targets. PRs and feature pushes never reach
production. Main pushes use path filters for itch and nsite; develop can
publish beta only. Version tags run full CI before creating a release.
Publication failures are visible in the same CI run. Use **Re-run failed jobs**
to retry a failed publication on that revision; avoid replaying stale revisions.

Manual: **Actions → CI → Run workflow** on `main`, choose `publish` (`none`
by default, `itch`, `nsite`, or `pages`). For a forced nsite publish clear
`maintenance`; otherwise only missing replicas are repaired. On `develop`
choose `nsite` for beta. The daily main repair also runs full verification.
Run `bash .github/test-publish.sh` for offline routing tests.

Preview CI events reconcile only the triggering branch's site and issue
comment. The shared dashboard still includes all entries. Deletions,
develop runs, scheduled and manual reconciliations sweep all branches.
The shared writer uses GitHub's `queue: max` to avoid dropping pending updates.

## One-time rollout (repository administrator, after promotion to main)

1. Confirm all six required checks pass on a PR and a main push. Confirm that
   the static files staged by the `pages` job cover the public URLs you use.
   The job intentionally excludes repository internals, source docs and tools.
2. In Settings → Pages change Source from Deploy from a branch to GitHub
   Actions. Set the repository Actions variable `CI_PAGES` to `true`. Dispatch
   CI on main with `publish=pages`. Verify `/dogfight-44/`, the service worker,
   localized pages and assets. Until the source is switched, legacy Pages
   **still publishes independently**. Roll back by disabling the variable and
   restoring the `main` / root branch source.
3. The active **Dogfight full CI** ruleset covers both main and develop.
   Leave it intact. Add a separate active branch ruleset targeting **main only**,
   require the same six GitHub Actions checks and enable **Require branches to
   be up to date before merging**. Verify an outdated PR is blocked and develop
   is unaffected. Disable only the added ruleset to roll back.
