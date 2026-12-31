# Contributing to Dogfight '44

Contributions, bug fixes, new WWII aircraft, AI improvements, and translations are very welcome!

## Branch Workflow

- **`main`** — Stable production branch (automatically deployed to GitHub Pages).
- **`develop`** — Integration branch for new features and pull requests.

See [CI and deployment operations](docs/CI.md) for the test inventory, manual
deployment inputs and the one-time Pages and branch protection migration.

Please branch off **`develop`** and open your Pull Request against **`develop`**:

```bash
git fetch origin develop
git switch --no-track -c feat/my-awesome-feature origin/develop
# After committing and testing:
git push -u origin feat/my-awesome-feature
gh pr create --base develop
```

## Preview readiness

The `main` workflow **Feature previews on nsite** publishes `feat/`, `fix/`
and `bugfix/` branches after green CI. Yellow means the build is not yet
verified; green links use the full commit ID to bypass previous browser caches.
The workflow compares the public game page and its linked scripts and styles
with the staged bytes before announcing the revision on the ticket. Preview
builds unregister the offline worker; beta and production keep theirs.

If publication fails, inspect the Actions log for the missing URL. Run the
workflow on `main` with the exact branch (for example `fix/146-ground-stance`)
to retry just that preview. Leaving the field empty reconciles all branches.

## Local Development (Zero Build Step)

Dogfight '44 uses classic `<script>` tags and bundled `three.min.js`, so no bundler or `npm install` is required:

- Open `index.html` directly in your browser, **or**
- Serve locally via `python3 -m http.server 8044` (or `python3 bridge/server.py` if testing Kill-Mining).

## Before Opening a Pull Request

Pushes to `feat/`, `feature/`, `fix/`, `bugfix/`, `hotfix/`, `refactor/` and `ci/`
branches run the quick checks: `tools/check.sh`, hangar and combat. If an open PR
to `develop` or `main` covers the same commit, its full suite replaces the quick tests.
Full CI also runs on pushes to `develop` and `main` and on manual runs. It adds
the FFA soak and both mass battles. All six full-suite checks must pass before
merging into either branch. Checks prefixed with `Quick -` do not count toward
this requirement.

Run the syntax, unit test, `i18n`, asset, and `fast_miner` checks locally with one command:

```bash
bash tools/check.sh
```

### Guidelines

The hangar smoke test uses Chromium and Node.js 22+ directly, with an isolated
temporary profile and HTTP(S) requests blocked (no LLM calls or mining):

```bash
node tests/hangar.cjs
```

Set `CHROMIUM` to override `/usr/bin/chromium`, `TEST_TMPDIR` to choose a temporary
directory, and `SCREENSHOT` to a `.png` path for desktop and mobile captures.
Hangar and combat use hardware locally. On Linux without `DISPLAY` they select
Vulkan; otherwise Chromium chooses the backend. CI and the FFA soak default to
SwiftShader. All three print the game's WebGL renderer and accept `--gpu`
(forces Vulkan on Linux) or `--software` (SwiftShader, local sandbox unchanged).

The hangar test also checks three seeded touch intercepts and the terrain mesh.
`tests/terrain.cjs` compares two fixed views (243 m and 1,400 m) against coarse
water masks. If the coastline changes intentionally, inspect both views before
updating the reference masks. Do not regenerate them automatically.

```bash
node tests/combat-scenarios.cjs   # Fleet, runway traffic, radar, impacts and FFA restarts
node tests/flight-telemetry.cjs   # Offline client/server snapshot and report checks
node tests/frame-rate.cjs         # Synthetic display timing, no GPU required
node tests/hangar.cjs --flight --telemetry  # Optional WebRTC test on 127.0.0.1:8045
node tests/ffa-soak.cjs --seconds=900
```

Regular CI runs 300 seconds of live FFA with 12 aircraft: normal combat, pursuit,
low flight, camera changes and weapons stress (60 seconds each). After a death,
the pilot cycles aircraft using the FFA new-battle button. For three cycles,
select **Actions → CI → Run workflow → long_soak**. The 15-minute run also
compares early and late median frame rates and JS heap samples.

```bash
node tests/ffa-soak.cjs --software              # SwiftShader as in CI
node tests/ffa-soak.cjs --gpu                   # local hardware benchmark
node tests/ffa-soak.cjs --software --seed=12345 # replay a random stream
node tests/ffa-soak.cjs --mass-battle --gpu --seed=441944
node tests/ffa-soak.cjs --mass-battle --gpu --seed=441944 --unlimited-ammo
```

CI runs two `--mass-battle` jobs alongside the regular FFA soak on SwiftShader,
with limited and unlimited ammunition. Both use seed `441944` unless a manual
seed is supplied for all runs. `long_soak` extends only the regular 12-pilot run.
Artifacts: `mass-battle-report-<attempt>` and `mass-battle-unlimited-report-<attempt>`.
In `report.json`, `summary.simulatedSec` counts active solo physics time;
`summary.battles[].pilots[]` records `start`, `fired` and `remaining` ammo
in the order [MG, cannon, rear gun]. These count ammunition units, not tracer meshes.

`tests/frame-rate.cjs` drives the solo loop at synthetic 15/30/60/120 FPS for
ten seconds per aircraft and ammo mode. It compares flight state, ammunition,
engine-fire damage and AI tick counts against 60 FPS. Catch-up is capped at
250 ms per frame. This tests simulation timing, not GPU performance.

`--mass-battle` runs a 40-pilot FFA for 120 seconds by default
(`--seconds=60` minimum). Each new battle must start with 40 distinct live
pilots. At least ten different AI pilots must fire in a single battle and
the run must record a combat kill. The report includes peak AI shooters per
battle, draw calls, triangles and the number of survivors at each sample.

CI keeps the `ffa-report` artifact for seven days. Locally the test prints the
report directory (`FFA_ARTIFACT_DIR` overrides it). `report.json` includes the
seed, revision, renderer, performance samples, phase counts and combat stats.
On failure the harness also tries to save a screenshot and the last ten seconds
of flight and inputs. A seed fixes the random stream, not frame timing or
asynchronous events; live runs are not exact replays. The 1% low is the inverse
of the mean of the slowest 1% of frame intervals. Geometry and texture counts
are diagnostic, not measurements of GPU memory.

- Keep `index.html` compatible with both **GitHub Pages** and offline `file://` (no ES module imports required).
- Keep all UI strings localized in both **German (`de`)** and **English (`en`)** in `js/i18n.js`.
- Never commit personal Bitcoin addresses, `bridge/config.json`, or `bridge/kill_shares.json`.
