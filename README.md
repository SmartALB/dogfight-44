# Dogfight '44

A lightweight **WWII cockpit flight-combat game** for the browser (Three.js / WebGL & procedural Web Audio), inspired by classic late-90s / early-2000s online WWII flight sims.

**Play directly in your browser (no download or install required):**
👉 **https://smartalb.github.io/dogfight-44/**

*(Built-in **English / German** UI with automatic browser language detection and in-hangar `DE | EN` toggle.)*

## Nostr multiplayer: Private duel & Arena (2–6 pilots)

Both (or all) browsers need the same version on HTTPS (e.g. GitHub Pages) or
localhost. No game server or Nostr account is required.

### Private 1v1 duel
1. Select **Nostr · Private duel**. Choose an aircraft. Leave the signer
   unchecked for a guest session, or enable NIP-07 to prove a Nostr identity.
2. Click **Create invitation**, then **Copy link** before launching. Share
   the link privately with one trusted pilot. Both pilots must launch within
   ten minutes. Keep both game windows visible.
3. The second pilot opens the link, selects an aircraft and launches. Opening
   the link alone does not connect to relays. After being shot down, you can
   switch aircraft directly on the death screen and press **Enter** to respawn
   without creating a new invitation. To play again after returning to the
   hangar, create a fresh invitation.

### Nostr Arena (2–6 pilots, FFA or Team)
1. Select **Nostr · Arena (2–6 pilots)**. Pick an arena name, mode (**FFA** or
   **Team**), and max pilot count (2, 4, or 6).
2. **Private by default:** Click **Prepare arena** and copy the `#arena=df2...`
   link to share privately. Or opt in to **List publicly in the Nostr lobby**
   to announce the arena via short-lived Kind `30078` events (`#t: dogfight44-arena`,
   ephemeral key, auto-closed on exit) so other pilots can join from the
   in-hangar **Public Nostr arenas** list.
3. The host relays WebRTC flight/combat channels in a Host-Star topology so
   each guest only needs one WebRTC connection. Mid-air collisions and
   death-screen aircraft switching work across all pilots in the arena.

### Privacy & signaling notes
Private invitations carry a bearer secret in the URL fragment, which the guest
browser strips on load. Signaling uses signed, ephemeral Kind `24444` Nostr
events with NIP-44 v2 encryption over `wss://nos.lol`, `wss://relay.primal.net`
and `wss://relay.damus.io`. The optional NIP-07 signer signs a session binding,
not a payment or relay login.

Relays see client IPs, timing and temporary public keys. STUN (Cloudflare,
optional) sees IPs too. Direct WebRTC can disclose your IP to connected peers.
Relay policies, restrictive NAT or a firewall can prevent pairing. There is no
TURN fallback. Kill-mining is disabled in multiplayer; never use this
client-trusted game for financial settlement.

Development only: the browser bundle is checked in. Rebuild with
`cd tools/nostr && npm ci --ignore-scripts && npm run build`. With the local
server running and Playwright resolvable, run `node tools/nostr/duel-test.cjs`
(1v1 duel) and `node tools/nostr/arena-test.cjs` (3-browser arena) from the
repository root. Both use a loopback-only test relay, disable STUN and mining,
and need no external Nostr account.

## Local multiplayer duel (experimental)

Run `node server/local.cjs` from the repository root (Node 22+, no npm install).
Open **http://127.0.0.1:8045/** in two side-by-side browser windows on the same
computer. In both hangars, select **Multiplayer · Duel (local)**, choose
an aircraft and launch. Keep both windows visible. The first pilot waits for
the second, then both start facing each other 1,500 m apart. Enable markers
to spot the other pilot.

Use Space for machine guns and X for cannons. After a loss, press Enter to
respawn without resetting the score. The loopback server pairs pilots and
optionally records diagnostics.
WebRTC carries movement and combat events; each target simulates incoming
rounds and confirms its own damage and death. For trusted testing only.
No flak, aircraft collisions, rear gunners, AI, mining or payments in this mode.
After a disconnect, both pilots return to the hangar with Esc and relaunch.

### Optional local diagnostics

Before launching, check **Save network and combat statistics locally (JSONL)**
in both windows for a two-sided comparison. Each pilot opts in independently.
The server writes cumulative snapshots every five seconds and at disconnect to
`server/telemetry/<duel-id>.jsonl`. Files are ignored by Git and not served over
HTTP. They persist until removed. No IP addresses, SDP, raw trajectories or
seat tokens are logged. Use `node server/report.cjs` to summarize local runs.

RTT includes browser scheduling. Jitter is the mean absolute change between
successive RTT samples. Sequence gaps are missed motion updates, **not** a
transport packet loss measurement. Delta measures the distance between the
displayed aircraft and each incoming position, not true simultaneous error.
Bytes count application payloads only. Hit zones and damage refer to incoming
fire. Compare final snapshots, never sum the periodic counters. A missing
final snapshot (e.g. after a crash) means the comparison is incomplete.

Test with `node tests/hangar.cjs --flight --telemetry` while the server is stopped.
The test uses temporary logs, not the player log directory.
Stop the server with Ctrl+C. This mode is not available on GitHub Pages.

Automated check (with the server stopped and Chromium installed):
`node tests/hangar.cjs --flight`.

### Optional GPU and latency checks

With `node server/local.cjs` running and **both seats empty**, run from a
shell where Node can resolve `playwright` (tested with 1.61.1). Playwright is
not required to play. On Linux the test uses `/usr/bin/chromium` or `$CHROMIUM`
with ANGLE/Vulkan and rejects a missing or software WebGL renderer.

```sh
node tests/flight-gpu.cjs          # five duels, one pair
node tests/flight-gpu.cjs --full   # five aircraft pairs per delay
node tests/flight-gpu.cjs --mixed  # render pilot 2 every fourth animation frame
```

The test launches two independent browsers, blocks mining and captures reports
in memory instead of writing player logs. It adds 0/30/50/100/200 ms of
round-trip delay to WebRTC message delivery (half per direction, no simulated
loss). `fps` counts game animation callbacks, `hz` counts physics steps.
Flight controls, aircraft and rounds use 60 Hz simulation steps in multiplayer;
catch-up is limited to 250 ms per frame. Motion is predicted for up to 150 ms
after each update. This smooths motion but does not compensate shot latency.

### Temporary Raspberry Pi sandbox

From a trusted checkout, use a dedicated, known SSH alias without other
forwards. Requires key authentication, an unprivileged Linux user with
systemd user services and CPU quotas, Bubblewrap, GNU tar, `/usr/bin/node`
(tested on Debian 12 ARM64, Node 22), and the Pi thermal sensor.

```sh
python3 server/ssh-sandbox.py YOUR_SSH_ALIAS
# Or run the optional Playwright GPU suite and stop automatically:
python3 server/ssh-sandbox.py YOUR_SSH_ALIAS --test
```

Open `http://127.0.0.1:18045/` on the **SSH client**. Use only on a trusted
client machine: loopback is not per-user authentication. The Pi serves the
game and signaling via a private Unix socket, not a TCP listener. Flight data
goes directly between browsers. No remote telemetry files or mining bridge.
Ctrl+C stops the session; systemd limits its lifetime to five minutes.
Limits include 25% of one CPU core and 256 MiB **virtual address space per
process**, not a service-wide RAM limit. Monitoring stops the test at 75 °C,
2 GiB or less available RAM, or 200 MiB summed process RSS high-water marks.

## Screenshots

![Cockpit pursuit of a smoking Spitfire with live pilot telemetry and a lead indicator](screenshots/duel-telemetry.webp)

The pilot panel on the left shows a counterattack in progress. The model suggests `PURE_PURSUIT`, while the flight controller is still flying `LEAD_PURSUIT`.

| Cockpit under negative G | Banked turn |
| :---: | :---: |
| ![Redout during a diving pursuit](screenshots/cockpit-redout.webp) | ![Banked cockpit view with the target above the gunsight](screenshots/banked-turn.webp) |
| **Diving pursuit** | **Chase camera** |
| ![Tracking an opponent through clouds above a lake](screenshots/diving-pursuit.webp) | ![External view of a fighter descending over the river](screenshots/chase-view.webp) |

<details>
<summary>More screenshots: hangar, combat and optional integrations</summary>

| Hangar & WWII Fighters | 3D Cockpit Close-Range Dogfight |
| :---: | :---: |
| ![Dogfight '44 Hangar](screenshots/hangar.webp) | ![Cockpit Dogfight](screenshots/cockpit-dogfight.webp) |
| **Mid-Air Explosion & Hit-Zone Feedback** | **Optional Live Bitcoin Kill-Mining (`Diff 282.7` Share)** |
| ![Mid-Air Explosion](screenshots/explosion-hitzone.webp) | ![Bitcoin Kill-Mining Share Accepted](screenshots/kill-mining-share.webp) |
| **1v1 Local LLM Pilot + Live LM Studio** | **Dynamic Model Picker (LM Studio / Ollama)** |
| ![1v1 LLM Pilot with LM Studio](screenshots/llm-pilot-live.webp) | ![LLM Pilot Model Selector](screenshots/llm-pilot-hangar.webp) |

</details>

## Features

- **30 Historical WWII Aircraft (17 Allies vs. 13 Axis)** with distinct flight models, rotational inertia, service ceilings, armor, dispersion, and weapon ballistics:
  - **Allies (17):**
    - **Beaufighter TF Mk.X** (RAF) – twin radial attacker with four forward-firing 20mm Hispano cannons
    - **A-36A Apache** (USAAF) – fast attack variant of the Mustang with six .50 cal Brownings
    - **Il-2 Sturmovik** (USSR) – heavily armored attacker with 2× 23mm VYa and 2× 7.62mm ShKAS
    - **Spitfire Mk.IX** (RAF) – nimble turn-fighter, light armor, 4× .303 MG (wide spread) + 2× 20mm Hispano
    - **Hurricane Mk.IIc** (RAF) – forgiving low-speed turner, medium armor, 4× 20mm Hispano wing cannons
    - **Tempest Mk.V** (RAF) – high-speed energy fighter with four short-barrel 20mm Hispano Mk.V cannons
    - **Typhoon Mk.IB** (RAF) – heavily protected low-level attacker with four 20mm Hispano Mk.II cannons
    - **Mosquito FB Mk.VI** (RAF) – twin Merlin fighter-bomber with 4× .303 Browning and 4× 20mm Hispano in the forward fuselage
    - **P-51D Mustang** (USAAF) – top piston speed & energy retention, medium armor, flat-shooting 6× .50 cal Browning M2
    - **P-47D Thunderbolt** (USAAF) – heavy 6.5-ton dive monster, very heavy armor, 8× .50 cal wide-spread barrage
    - **F4U-1D Corsair** (US Navy) – fast radial-engine naval fighter, heavy armor, 6× .50 cal Browning M2
    - **P-38L Lightning** (USAAF) – twin-engine, twin-boom high-altitude fighter (~713 km/h), heavy armor, concentrated nose-mounted 4× .50 cal M2 + 1× 20mm Hispano
    - **Yak-3** (USSR) – ultra-light, razor-sharp low-altitude turn-fighter, light armor, tight nose-mounted 2× 12.7mm UBS + 1× 20mm ShVAK
    - **La-5FN** (USSR) – strong low-speed acceleration near the ground, 2× 20mm ShVAK nose cannons with 170 rounds each
    - **La-7** (USSR) – fast, agile radial-engine brawler, heavy armor, rapid-fire nose-mounted 3× 20mm B-20 cannons
    - **Yak-9T** (USSR) – 1× 12.7mm UBS and a hard-recoiling 37mm NS-37 with 30 rounds
    - **Yak-9U** (USSR) – fast climbing fighter with 2× 12.7mm UBS and 1× 20mm ShVAK; reduce throttle to 90% to cool down after sustained full power
  - **Axis (13):**
    - **Hs 129 B-2** (Luftwaffe) – armored twin with 2× 20mm MG 151/20 and 2× 7.92mm MG 17
    - **Ki-51 Sonia** (IJA) – fixed-gear light attacker with two 12.7mm Ho-103 guns
    - **Bf 109 G-6** (Luftwaffe) – strong climb rate, sharp stall behavior, medium armor, tight nose-mounted 2× 13mm MG + 1× 20mm MG151
    - **Fw 190 A-8** (Luftwaffe) – air-cooled radial engine, extreme roll rate, heavy armor, 2× 13mm MG + 4× 20mm MG151
    - **Ta 152 H-1** (Luftwaffe) – long-wing high-altitude super-prop (fastest piston fighter), heavy armor, 2× 20mm MG151 + 1× 30mm MK 108
    - **Me 410 Hornisse** (Luftwaffe) – twin-engine heavy Zerstörer, very heavy armor, devastating nose battery of 2× 20mm MG151 + 2× 30mm MK 103
    - **Me 262 A-1a** (Luftwaffe Jet) – swept-wing twin-jet (~870 km/h), Boom & Zoom profile, nose-mounted 4× 30mm MK 108
    - **He 162 A-2** (Luftwaffe Jet) – ultra-compact dorsal-jet Volksjäger, snappy roll rate, light armor, nose-mounted 2× 20mm MG151
    - **A6M5 Zero** (IJN) – ultimate featherweight turn-fighter, very light armor, 2× 7.7mm MG + 2× 20mm Type 99
    - **Ki-84 Hayate** (IJA) – fast, agile radial-engine late-war fighter, medium armor, 2× 12.7mm MG + 2× 20mm Ho-5
    - **Ki-61 Hien** (IJA) – inline fighter with good high-speed control, 2× 12.7mm Ho-103 and 2× 20mm Ho-5
    - **N1K1-J Shiden** (IJN) – 4× 20mm Type 99; automatic combat flaps during hard pull-ups below cruise speed with gear up
    - **Ki-44 Shōki** (IJA) – fast-climbing interceptor with a high stall speed and 4× 12.7mm Ho-103
- **Simulation-Oriented Flight Physics:** Energy management (climb vs. dive), aerodynamic stalls & wing drop, historical per-aircraft service ceilings (up to 14.8 km in a 15.2 km arena), high-altitude contrails & high-G wingtip vortices, G-force blackout/redout, engine temperature & WEP (110%), combat flaps, and mid-air collisions.
- **3D Cockpit:** WWII reflector gunsight with concentric 50/100-mil deflection rings, animated control stick, and live analog instruments (IAS, artificial horizon, altimeter, RPM, G-meter, engine temp, stall lamp).
- **Modular Hit-Zone Damage Model:** Engine, cockpit, left/right wings, tail, and fuselage with realistic flight consequences (thrust loss, overheating/oil smoke, asymmetric wing roll, sluggish controls) and varied crash behaviors (mid-air explosion, engine fire, wing-loss spin, control loss).
- **Five modes:** Fly a Duel, join Team Arena or a nation-based team battle, enter Free-for-All, or practice against unarmed drones. Team battles support up to 40 pilots.
- **AI pilots:** Choose Rookie, Veteran, Ace or Legend and one of eight pilot profiles. The built-in AI and optional local LLM opponent share 31 multi-phase maneuvers. No model is required to play.
- **Cockpit navigation:** With markers enabled, pale chevrons at the screen edge point toward the tracked enemy, or the nearest enemy if there is no tracked contact. They disappear as soon as the target enters view.
- **Runway operations:** Start on the runway or in the air. Wing damage raises the speed needed for a safe approach and changes how the aircraft responds to roll input.
- **Ammunition and ground service:** The unlimited ammo switch applies to every combat pilot. With limited ammo, stop on a friendly runway to reload. Repairs and rearming happen in parallel while stationary. Rolling away preserves work already completed.
- **NPC landings:** Pilots return with less than 50% structural health, 60% engine health, 40% health on either wing or the tail, or 15% of combined ammunition. They can evade pursuers en route. They check for a clear path and no more than two other aircraft on the ground, then reserve the strip for approach, service and departure. If the strip becomes unavailable, they can go around or divert. In Free-for-All, other pilots remain hostile but your home flak will not fire on you.
- **NPC airfield traffic:** Enable this hangar option for live counts and landing, service and departure notifications. The end screen totals returns, landings, departures and losses on return for the current match. These are events, not unique aircraft. Practice is excluded.
- **Active & Destructible Airfield AA Flak:** 16 3D flak emplacements (4 per airfield) track hostile aircraft with heavy timed airburst shells (88mm/90mm shrapnel & shockwaves) and low-altitude rapid tracer fire — and can be strafed and destroyed by players and AI.
- **6 Control Modes** (switchable anytime in flight with `M` or in the Hangar): **Keyboard**, **Mouse-Joystick (Sim-Stick)**, **Mouse-Aim**, **Touch-Joystick** (auto-selected on touch devices), **Touch + Tilt (Gyroscope)**, and **Gamepad / Controller** (Web Gamepad API, Xbox / PlayStation / Bluetooth).
- **Installable PWA & Offline Play:** Includes `manifest.webmanifest`, app icons, and a Service Worker (`sw.js`) so you can install Dogfight '44 to your phone's home screen and play offline in fullscreen landscape.
- **Optional Local Bitcoin Kill-Mining (`ckpool` / Stratum v1):** When self-hosted via the included Python Stratum bridge (`bridge/server.py`), each player kill seeds `extranonce2` and starting `nonce` from the kill's telemetry & fired shot count to compute real Bitcoin mainnet double-SHA256 block-header hashes and submit valid shares directly to your local pool (stays completely hidden on GitHub Pages).
- **Procedural 3D Audio:** Per-aircraft engine & gun signatures (V12, radial, jet turbine), stereo Doppler flybys of nearby aircraft, distant gunfire, and incoming bullet whizzes.

## Airfield attacks and alarms

Each flak gun has 640 HP and respawns independently at full health four minutes of gameplay after destruction. Pausing stops the timer.
With flak enabled, a fuselage collision destroys both the aircraft and the gun.
Wing clips damage the wing and gun once per contact. Friendly guns are solid
but never trigger collision mining. Destroyed guns no longer obstruct aircraft.
Only fatal player contacts with a gun trigger the Wilhelm scream.

Player aircraft collisions and explosive shootdowns use the [Wilhelm Scream](https://commons.wikimedia.org/wiki/File:Wilhelm_Scream.ogg) from the USC Sunset Editorial collection (CC0 1.0, converted to MP3). Ground impacts do not trigger it.

- Destroying a flak battery as the player triggers the same optional mining burst as an aircraft kill, when the local bridge and mining are enabled. Training flak also qualifies in Practice. NPC kills and friendly batteries in combat do not mine. Flak destruction does not increase aircraft kills or team victory scores.
- **Team and Nations:** Each side reserves roughly one in five NPC slots (at least one) for ground attack, using the selected nation's own aircraft in Nations. No bombs or rockets.
- **Automatic rear defense:** The Me 410 gunner controls two remote 13 mm MG 131 side mounts. The two-seat Il-2 has a 12.7 mm UBT, the Ki-51 a 7.7 mm Te-4, and the modeled Beaufighter TF Mk.X a 7.7 mm Vickers K in the observer's cupola. The Mosquito FB Mk.VI has a navigator, not a gunner. Defensive guns engage airborne hostiles in short bursts within their own firing arcs. The HUD shows their separate ammunition, replenished during airfield service. They work for both players and NPCs, with no extra controls. Disabled in Practice and on the ground. Ranges, ammunition pools and arc limits are gameplay approximations.
- Ordinary fighters suspend flak runs for hostiles within 1,400 m. Specialists prioritize live enemy guns, spread out across batteries and can divert to closer hostiles on the runway, on final or below 250 m above terrain. After a gun pass they favor a nearby aircraft on the next run. They still defend against immediate threats, pull out, and return for service. Aircraft remain valid targets with flak off. Duels, FFA and practice do not use the specialist priority.
- **Multirole fighters** (Spitfire, Hurricane, Tempest, Typhoon, Mosquito, P-51, P-47, P-38, Corsair, Fw 190, Me 410, Yak-9T and Ki-84) keep their air combat styles and fighter slots. In Team and Nations they also attack nearby ground and low-level targets within 4.2 km, breaking off for interceptors within 850 m. They spend at least ten seconds between passes. Fighter selection rotates so small teams can field the entire roster across matches.
- Airfields sound spatialized, rising/falling air-raid sirens for live hostile airborne aircraft within 1,200 m horizontally and 1,800 m above field elevation. The alarm clears eight seconds after the last threat leaves. It remains independent of surviving guns, respects mute/pause/menu, and is inaudible beyond 2,600 m. Friendly home fields remain friendly in Free-for-All; Practice has no alarms.

Run the dependency-free logic regression checks (mocked audio and mining, no real hashes):

```bash
node tests/flak-sirens.cjs
```

## Pilot profiles and telemetry

Difficulty controls how quickly pilots respond. The profile changes which maneuvers they prefer: **Adaptive**, **Aggressive**, **Technician**, **Energy specialist**, **Turn fighter**, **Unpredictable**, **Veteran** or **Flying ace**. Try **Legend + Adaptive** to see how different aircraft handle a pursuit.

When pursued, pilots can stay in a turn after losing sight of the attacker, anticipate a crossing and switch to a counterattack. They remember recent results against that opponent and deprioritize unsuccessful moves. Low altitude, insufficient speed or damaged controls can interrupt a maneuver.

Enable **Show AI telemetry** in the hangar to follow the selected opponent. The panel shows the current maneuver, phase, intent and recent outcomes (`✓` reversal, `↗` improved position, `×` failed, `…` pending). **Position** measures relative angles, not the chance of winning. In an LLM duel, `LLM →` shows the latest suggestion separately from the maneuver in progress.

## Controls

| Key / Input | Action |
|---|---|
| `W / S` or `↑ / ↓` | Pitch (Elevator) |
| `A / D` or `← / →` | Roll (Ailerons) |
| `Q / E` | Rudder (Yaw) |
| `R / F`, `Shift / Ctrl`, or **Scroll Wheel** | Throttle (scroll past 100% for WEP) |
| `Tab` | Toggle WEP (110% War Emergency Power) |
| `G` | Toggle Combat Flaps |
| `L` | Raise or lower landing gear while airborne |
| `Space` / `Left Click` | Machine Guns (MG) |
| `X` / `B` / `Right Click` | Cannons (20mm / 30mm) |
| `T` / `Middle Click` | Lock target closest to crosshair |
| `M` | Cycle controls (Keyboard / Mouse-Stick / Mouse-Aim / Touch / Gyro / Gamepad) |
| `C` | Toggle camera (Cockpit / Chase) |
| `H` | Toggle target markers, lead indicator and off-screen cockpit arrows |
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
│   ├── specs.js            # WWII aircraft specs, performance, ceilings & ballistics
│   ├── audio.js            # Procedural Web Audio engine (engines, guns, Doppler flybys)
│   ├── world.js            # 3D terrain, airfields, destructible AA flak, bridges & clouds
│   ├── models.js           # 3D aircraft models, 3D cockpit & live analog gauges
│   ├── aircraft.js         # Flight physics, inertia, stalls, hit-zone damage & shot tracking
│   ├── combat.js           # Tracer projectiles, hit-zone detection, particles & collisions
│   ├── ai.js               # AI pilots, predictive terrain avoidance & practice drones
│   ├── airfield_ai.js      # Runway traffic, approaches, taxi and takeoff
│   ├── maneuvers.js        # Shared flight plans, defensive memory and reversals
│   ├── llm_pilot.js        # Optional model connection, tactical requests and benchmark
│   ├── input.js            # Keyboard, Mouse-Stick, Mouse-Aim, Touch, Gyro & Gamepad API
│   ├── game.js             # Arena spawning, game modes, match victory/defeat & hangar UI
│   ├── hud.js              # Radar, target markers, lead connector & flight telemetry
│   ├── killminer.js        # Optional local Bitcoin Stratum kill-mining integration
│   └── main.js             # Main animation loop & camera management
├── tests/
│   ├── defense.cjs         # Browser-based pursuit regression scenarios
│   └── airfield.cjs        # Approach, traffic and service regression scenarios
└── bridge/
    ├── server.py           # Optional Python 3 Stratum v1 bridge (serves game + /api/kill-mine)
    ├── fast_miner.c        # Optional multi-threaded C turbo (ARMv8 SHA2 hardware kernel + OpenSSL fallback)
    └── config.example.json # Example configuration for public solo pools or local ckpool
```

## Running Locally

No build step or dependencies required — simply open `index.html` in any modern browser.

### Optional regression tests

With Node.js, `playwright-core` and Chromium installed, run these from the repository root. Set `CHROMIUM` if the executable is not `/usr/bin/chromium`.

```sh
node tests/defense.cjs
node tests/defense.cjs --mock
```

Each run tests the fleet at three starting distances and two closing speeds. The scripted pursuer does not fire. The test counts escapes, sustained reversals and return fire, not victories. `--mock` repeats a fixed model reply with 300 ms of simulated latency; neither test needs a model server.

Run `node tests/airfield.cjs traffic` to check runway occupancy, go-arounds and interrupted repairs. Use `normal`, `rotated`, `arena`, `final` or `damage` instead of `traffic` to fly the fleet through a return, service stop and takeoff.

Run `node tests/traffic-battles.cjs` to simulate 14 seeded 40-pilot battles with flak and friendly fire. The test compares the game's counters against observations of aircraft state transitions.

## Optional: 1v1 Local LLM Tactical Pilot (LM Studio / Ollama / OpenAI-Compatible API)

In **1 vs 1 (Duel)**, a local model can suggest a maneuver, throttle setting and combat flaps. The browser handles steering, aiming, terrain avoidance and recovery. It keeps flying even when the model is unavailable.

1. **Start your local LLM server with CORS enabled:**
   - **LM Studio (recommended):** Start the Local Server on port `1234` and enable **CORS** (or via CLI: `lms server start --port 1234 --cors`).
   - **Ollama / llama.cpp / vLLM:** Point the Hangar URL field to your OpenAI-compatible `/v1` endpoint (e.g. `http://127.0.0.1:11434/v1`).
2. **Pick your opponent model right in the Hangar:**
   - Select **Mode → 1 vs 1 (Duel)**, enable **🧠 LLM Pilot (LM Studio)**, and click **Test**.
   - Dogfight '44 automatically queries `/api/v0/models` (or `/v1/models`) and lists all available models on your machine (`●` loaded, `○` available via JIT loading). Selecting a model pre-warms it right in the Hangar before takeoff.
3. **Compare models (optional):** Click **Benchmark** and confirm to send six fixed scenarios to the selected model. Compare response time, time to first token (if streamed), valid replies and agreement with reference moves. This measures responses, not combat performance.
4. **Fly:** The browser sends the configured endpoint a snapshot of the duel, recent outcomes and up to six eligible moves. Only one tactical request runs at a time. Minimum intervals are 180 ms on Legend or 250 ms on other levels within 1,100 m, and 650 ms farther out. Actual latency depends on your hardware and model. The controller discards late or invalid replies and can finish a maneuver before accepting a new one.

## Optional: Bitcoin Kill-Mining (Stratum v1 Solo Pools & Local `ckpool`)

Dogfight '44 includes an optional zero-dependency Python 3 bridge (`bridge/server.py`) that connects to **any Stratum v1 Bitcoin solo pool** — either a **public solo pool** (no own Bitcoin node required!) or your own local `ckpool` + `bitcoind`. Every player kill generates real Bitcoin mainnet block-header hashes:

1. **60-Second Quick Start (Python 3, zero external dependencies):**
   ```bash
   git clone https://github.com/SmartALB/dogfight-44.git
   cd dogfight-44
   python3 bridge/server.py
   ```
   On first run, an **interactive setup wizard** asks for your Bitcoin address, **auto-detects local Stratum v1 pools** (`ckpool`, Umbrel, Start9, RaspiBlitz, `public-pool`), and lets you pick a pool and CPU core count:
   - Local pool (if detected on `127.0.0.1:3333 / 2018 / 21496 / 3334`)
   - `solo.ckpool.org:3333` — Public solo pool (no local node needed)
   - `public-pool.io:21496` — Public open-source solo pool
   - Any custom Stratum v1 `host:port`

   Then open **`http://localhost:8044`** (or `http://<your-lan-ip>:8044` on any device in your LAN). For mobile PWA & gyroscope support over HTTPS, you can expose it via `tailscale serve --bg --https=8443 http://127.0.0.1:8044`.

2. **How a Kill-Hash works:**
   - On each player kill, `js/killminer.js` sends the kill telemetry — aircraft types, 3D crash coordinates, speed, altitude, G-force, **fired shots** (`shotsMG`, `shotsCannon`, `shotsTotal`, `shotsSinceLastKill`), timestamp, and client entropy — to `POST /api/kill-mine`.
   - `bridge/server.py` hashes this payload with `SHA-256` to derive **`extranonce2`** (8 bytes, embedded in the real coinbase transaction → unique `merkle_root`) and the starting **`nonce`** (4 bytes).
   - It then hashes the real 80-byte Bitcoin mainnet block header (`SHA256(SHA256(header))`) using either a hardware-adaptive **time budget** (`Auto · 0.5 s / 1.0 s / 2.0 s / 3.0 s / 5.0 s`, automatically capped by `max_burst_seconds`) or a fixed hash count (`100k – 5M` hashes).
   - **Optional Native C-Turbo (up to ~45 MH/s on Raspberry Pi 5):** Out of the box, `bridge/server.py` runs in pure Python with zero dependencies. On Linux/macOS with `gcc` and OpenSSL headers (`libssl-dev`), compile the optional multi-threaded C helper once and the bridge auto-detects it:
     ```bash
     gcc -O3 -march=native -Wno-deprecated-declarations bridge/fast_miner.c -lcrypto -lpthread -o bridge/fast_miner
     ```
     On ARM64 CPUs with SHA-2 crypto extensions (e.g. Raspberry Pi 5, Apple Silicon), `fast_miner.c` automatically compiles a direct **ARMv8 SHA-256 hardware-intrinsic midstate kernel**; on other CPUs (x86_64) it falls back to multi-core OpenSSL. Bursts run at low CPU priority (`nice 15`) so other services stay responsive. Configure `"worker_processes": "auto"` (`cores - 1`), `"all"` (all cores), or a fixed integer (`1..32`) and `"max_burst_seconds"` in `bridge/config.json`.
   - Each kill prints a live summary line in the terminal, shows the hash & difficulty in the in-game killfeed, and submits any qualifying share via `mining.submit`.

3. **Security, Privacy & GitHub Pages:**
   - On GitHub Pages (without a running bridge), the kill-mining UI stays completely hidden and makes no background mining requests. `bridge/config.json` and `bridge/kill_shares.json` are git-ignored so your Bitcoin address is never committed.
   - **Stratum v1 note:** Stratum v1 is unencrypted plaintext TCP. Only your public receive address is transmitted (never private keys), so funds cannot be stolen; for best privacy, use a dedicated receive address with public pools or connect to your own local pool on `127.0.0.1`.
   - **Network exposure:** Keep `bridge/server.py` on your local LAN or behind Tailscale/VPN — do not port-forward port `8044` directly to the public internet, as `POST /api/kill-mine` is unauthenticated.

## Tribute

Dedicated to the unforgettable **Air Attack** online community of the early 2000s — and all the legendary squadrons that filled those virtual skies, including **Bloody Tomatoes**, **Flying Cobras**, **Flying Mustangs**, **Infernal Agony**, and many more. *Salute! Check six!*

## Support / Donate

If you enjoy **Dogfight '44**, you can support development via Nostr Zaps:
⚡ [Support on Nostr (`njump.me`)](https://njump.me/npub1lg7fsn24xm47yx7yr7xl2wgwjw2wcn06daxtverq068dtgwkd98sf6ge63)

## License & Third-Party Notices

- Project source code: **MIT License** (see [LICENSE](LICENSE)).
- Bundles `three.min.js` (Three.js, MIT License, Copyright © Three.js Authors).
