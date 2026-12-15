# Dogfight '44

A lightweight **WWII cockpit flight-combat game** for the browser (Three.js / WebGL & procedural Web Audio), inspired by classic late-90s / early-2000s online WWII flight sims.

**Play directly in your browser (no download or install required):**
👉 **https://smartalb.github.io/dogfight-44/**

*(Built-in **English / German** UI with automatic browser language detection and in-hangar `DE | EN` toggle.)*

## Features

- **14 Historical WWII Fighters (7 Allies vs. 7 Axis)** with distinct flight models, rotational inertia, armor, dispersion, and weapon ballistics:
  - **Allies (7):**
    - **Spitfire Mk.IX** (RAF) – nimble turn-fighter, light armor, 4× .303 MG (wide spread) + 2× 20mm Hispano
    - **Hurricane Mk.IIc** (RAF) – forgiving low-speed turner, medium armor, 4× 20mm Hispano wing cannons
    - **P-51D Mustang** (USAAF) – top piston speed & energy retention, medium armor, flat-shooting 6× .50 cal Browning M2
    - **P-47D Thunderbolt** (USAAF) – heavy 6.5-ton dive monster, very heavy armor, 8× .50 cal wide-spread barrage
    - **F4U-1D Corsair** (US Navy) – fast radial-engine naval fighter, heavy armor, 6× .50 cal Browning M2
    - **Yak-3** (USSR) – ultra-light, razor-sharp low-altitude turn-fighter, light armor, tight nose-mounted 2× 12.7mm UBS + 1× 20mm ShVAK
    - **La-7** (USSR) – fast, agile radial-engine brawler, heavy armor, rapid-fire nose-mounted 3× 20mm B-20 cannons
  - **Axis (7):**
    - **Bf 109 G-6** (Luftwaffe) – strong climb rate, sharp stall behavior, medium armor, tight nose-mounted 2× 13mm MG + 1× 20mm MG151
    - **Fw 190 A-8** (Luftwaffe) – air-cooled radial engine, extreme roll rate, heavy armor, 2× 13mm MG + 4× 20mm MG151
    - **Ta 152 H-1** (Luftwaffe) – long-wing high-altitude super-prop (fastest piston fighter), heavy armor, 2× 20mm MG151 + 1× 30mm MK 108
    - **Me 262 A-1a** (Luftwaffe Jet) – swept-wing twin-jet (~870 km/h), Boom & Zoom profile, nose-mounted 4× 30mm MK 108
    - **He 162 A-2** (Luftwaffe Jet) – ultra-compact dorsal-jet Volksjäger, snappy roll rate, light armor, nose-mounted 2× 20mm MG151
    - **A6M5 Zero** (IJN) – ultimate featherweight turn-fighter, very light armor, 2× 7.7mm MG + 2× 20mm Type 99
    - **Ki-84 Hayate** (IJA) – fast, agile radial-engine late-war fighter, medium armor, 2× 12.7mm MG + 2× 20mm Ho-5
- **Simulation-Oriented Flight Physics:** Energy management (climb vs. dive), aerodynamic stalls & wing drop, G-force blackout/redout, engine temperature & WEP (110%), combat flaps, and mid-air collisions.
- **3D Cockpit:** WWII reflector gunsight with concentric 50/100-mil deflection rings, animated control stick, and live analog instruments (IAS, artificial horizon, altimeter, RPM, G-meter, engine temp, stall lamp).
- **Modular Hit-Zone Damage Model:** Engine, cockpit, left/right wings, tail, and fuselage with realistic flight consequences (thrust loss, overheating/oil smoke, asymmetric wing roll, sluggish controls) and varied crash behaviors (mid-air explosion, engine fire, wing-loss spin, control loss).
- **4 Game Modes:** Team Arena (Allies vs. Axis), **1 vs 1 Duel**, Free-for-All (FFA), and Practice Mode (unarmed target drones with live hit accuracy).
- **6 Control Modes** (switchable anytime in flight with `M` or in the Hangar): **Keyboard**, **Mouse-Joystick (Sim-Stick)**, **Mouse-Aim**, **Touch-Joystick** (auto-selected on touch devices), **Touch + Tilt (Gyroscope)**, and **Gamepad / Controller** (Web Gamepad API, Xbox / PlayStation / Bluetooth).
- **Installable PWA & Offline Play:** Includes `manifest.webmanifest`, app icons, and a Service Worker (`sw.js`) so you can install Dogfight '44 to your phone's home screen and play offline in fullscreen landscape.
- **Optional Local Bitcoin Kill-Mining (`ckpool` / Stratum v1):** When self-hosted via the included Python Stratum bridge (`bridge/server.py`), each player kill seeds `extranonce2` and starting `nonce` from the kill's telemetry & fired shot count to compute real Bitcoin mainnet double-SHA256 block-header hashes and submit valid shares directly to your local pool (stays completely hidden on GitHub Pages).
- **Procedural 3D Audio:** Per-aircraft engine & gun signatures (V12, radial, jet turbine), stereo Doppler flybys of nearby aircraft, distant gunfire, and incoming bullet whizzes.

## Controls

| Key / Input | Action |
|---|---|
| `W / S` or `↑ / ↓` | Pitch (Elevator) |
| `A / D` or `← / →` | Roll (Ailerons) |
| `Q / E` | Rudder (Yaw) |
| `R / F`, `Shift / Ctrl`, or **Scroll Wheel** | Throttle (scroll past 100% for WEP) |
| `Tab` | Toggle WEP (110% War Emergency Power) |
| `G` | Toggle Combat Flaps |
| `Space` / `Left Click` | Machine Guns (MG) |
| `X` / `B` / `Right Click` | Cannons (20mm / 30mm) |
| `T` / `Middle Click` | Lock target closest to crosshair |
| `M` | Cycle controls (Keyboard / Mouse-Stick / Mouse-Aim / Touch / Gyro / Gamepad) |
| `C` | Toggle camera (Cockpit / Chase) |
| `H` | Toggle HUD target markers & lead indicator |
| `U` | Mute / unmute audio |
| `P` / `Esc` | Pause / Hangar |

### Smartphone & Gamepad Controls
- **Touch-Joystick (auto-selected on mobile):** Left virtual stick (Pitch/Roll), vertical Throttle/WEP slider, `< / >` rudder pedals, right-thumb **MG** & **Cannon** buttons, and compact top-left action buttons (**Pause**, **Cam**, **Flaps**, **Lock**, **Mute**).
- **Touch + Tilt (Gyroscope):** Tilt the phone to pitch & roll; tap **LEVEL / KALIBR.** to re-center your holding angle *(requires HTTPS on mobile browsers, e.g., GitHub Pages or Tailscale Serve)*.
- **Gamepad / Controller:** Plug-and-play via the browser Gamepad API — **Left Stick** Pitch/Roll, **Right Stick X / L1·R1** Rudder, **Right Stick Y / D-Pad ↑↓** Throttle/WEP, **R2 / A (✕)** MG, **L2 / B (○)** Cannon, **X (□)** Flaps, **Y (△)** Lock Target, **L3** WEP, **Select / R3** Camera, **Start** Pause.

## Project Structure

```text
dogfight-44/
├── index.html              # Main entry point (works via HTTP/GitHub Pages and offline file://)
├── manifest.webmanifest    # PWA manifest (fullscreen landscape home-screen install)
├── sw.js                   # Offline Service Worker (excludes /api/*)
├── three.min.js            # Bundled Three.js 0.180.0 (MIT)
├── icons/                  # PWA app icons (SVG, 192px & 512px PNG)
├── css/
│   └── style.css           # HUD, hangar menu, radar, touch & responsive styling
├── js/
│   ├── i18n.js             # German/English (DE/EN) localization & browser auto-detect
│   ├── specs.js            # 14 WWII aircraft specs, performance & ballistics
│   ├── audio.js            # Procedural Web Audio engine (engines, guns, Doppler flybys)
│   ├── world.js            # 3D terrain, patchwork fields, river, airfields, bridges & clouds
│   ├── models.js           # 3D aircraft models, 3D cockpit & live analog gauges
│   ├── aircraft.js         # Flight physics, inertia, stalls, hit-zone damage & shot tracking
│   ├── combat.js           # Tracer projectiles, hit-zone detection, particles & collisions
│   ├── ai.js               # AI pilots, predictive terrain avoidance & practice drones
│   ├── input.js            # Keyboard, Mouse-Stick, Mouse-Aim, Touch, Gyro & Gamepad API
│   ├── game.js             # Arena spawning, game modes, match victory/defeat & hangar UI
│   ├── hud.js              # Radar, target markers, lead connector & flight telemetry
│   ├── killminer.js        # Optional local Bitcoin Stratum kill-mining integration
│   └── main.js             # Main animation loop & camera management
└── bridge/
    ├── server.py           # Optional Python 3 Stratum v1 bridge (serves game + /api/kill-mine)
    └── config.example.json # Example configuration for local ckpool / Stratum v1
```

## Running Locally

No build step or dependencies required — simply open `index.html` in any modern browser.

## Optional: Local Bitcoin Kill-Mining (Stratum v1 / `ckpool`)

When you self-host Dogfight '44 with the optional Python bridge (`bridge/server.py`) next to your own Stratum v1 solo pool (e.g., local `ckpool` + `bitcoind`), every player kill generates real Bitcoin mainnet block-header hashes:

1. **How a Kill-Hash is calculated:**
   - On each player kill, `js/killminer.js` sends the kill telemetry — aircraft types, 3D crash coordinates, speed, altitude, G-force, **fired shots** (`shotsMG`, `shotsCannon`, `shotsTotal`, `shotsSinceLastKill`), timestamp, and client entropy — to `POST /api/kill-mine`.
   - `bridge/server.py` hashes this payload with `SHA-256` to derive **`extranonce2`** (8 bytes, embedded in the real coinbase transaction → unique `merkle_root`) and the starting **`nonce`** (4 bytes).
   - It then hashes the real 80-byte Bitcoin mainnet block header (`SHA256(SHA256(header))`) in either **Burst** mode (default `50,000` consecutive nonces) or **Single-Shot** mode (`1` hash).
   - Any hash meeting or exceeding the pool's `poolDifficulty` is submitted via `mining.submit` as a real share to your pool, and the best hash + difficulty appear live in the killfeed.
2. **Setup (Python 3, zero external dependencies):**
   ```bash
   cp bridge/config.example.json bridge/config.json
   # Edit bridge/config.json and set your Bitcoin address in "worker_user"
   python3 bridge/server.py
   ```
   Then open `http://<your-lan-ip>:8044` on any device in your LAN — or expose `http://127.0.0.1:8044` over HTTPS via `tailscale serve --bg --https=8443 http://127.0.0.1:8044` for mobile PWA & gyroscope support across your Tailnet.
3. **Note:** On GitHub Pages (without a local bridge), the kill-mining UI stays hidden and makes no background mining requests. `bridge/config.json` and `bridge/kill_shares.json` are git-ignored so your Bitcoin address is never committed.

## Support / Donate

If you enjoy **Dogfight '44**, you can support development via Nostr Zaps:
⚡ [Support on Nostr (`njump.me`)](https://njump.me/npub1lg7fsn24xm47yx7yr7xl2wgwjw2wcn06daxtverq068dtgwkd98sf6ge63)

## License & Third-Party Notices

- Project source code: **MIT License** (see [LICENSE](LICENSE)).
- Bundles `three.min.js` (Three.js, MIT License, Copyright © Three.js Authors).
