# Contributing to Dogfight '44

Contributions, bug fixes, new WWII aircraft, AI improvements, and translations are very welcome!

## Branch Workflow

- **`main`** — Stable production branch (automatically deployed to GitHub Pages).
- **`develop`** — Integration branch for new features and pull requests.

Please branch off **`develop`** and open your Pull Request against **`develop`**:

```bash
git checkout develop
git pull origin develop
git checkout -b feat/my-awesome-feature
```

## Local Development (Zero Build Step)

Dogfight '44 uses classic `<script>` tags and bundled `three.min.js`, so no bundler or `npm install` is required:

- Open `index.html` directly in your browser, **or**
- Serve locally via `python3 -m http.server 8044` (or `python3 bridge/server.py` if testing Kill-Mining).

## Before Opening a Pull Request

GitHub Actions automatically runs our CI workflow (`.github/workflows/ci.yml`) on every PR. Run the exact same syntax, unit test, `i18n`, asset, and `fast_miner` checks locally with one command:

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

The hangar test also checks three seeded touch intercepts and the terrain mesh.
`tests/terrain.cjs` compares two fixed views (243 m and 1,400 m) against coarse
water masks. If the coastline changes intentionally, inspect both views before
updating the reference masks. Do not regenerate them automatically.

```bash
node tests/combat-scenarios.cjs   # Includes the aircraft/airfield matrix, radar and impacts
node tests/ffa-soak.cjs --seconds=900
```

Regular CI runs 210 seconds of FFA. For the extended run, select **Actions → CI →
Run workflow → long_soak**. The 15-minute run compares early and late median
frame rates and JS heap samples. Three.js geometry and texture counts are
diagnostic, not measurements of GPU memory.

- Keep `index.html` compatible with both **GitHub Pages** and offline `file://` (no ES module imports required).
- Keep all UI strings localized in both **German (`de`)** and **English (`en`)** in `js/i18n.js`.
- Never commit personal Bitcoin addresses, `bridge/config.json`, or `bridge/kill_shares.json`.
