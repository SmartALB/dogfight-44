# Dogfight '44

A lightweight **WWII cockpit flight-combat game** for the browser (Three.js / WebGL & procedural Web Audio), inspired by classic late-90s / early-2000s online WWII flight sims.

**Play directly in your browser (no download or install required):**
👉 **https://smartalb.github.io/dogfight-44/**

*(Built-in **English / German** UI with automatic browser language detection and in-hangar `DE | EN` toggle.)*

## Features

- **8 Historical WWII Fighters** with distinct flight models, rotational inertia, armor, dispersion, and weapon ballistics:
  - **Spitfire Mk.IX** – nimble turn-fighter, light armor, 4× .303 MG (wide spread) + 2× 20mm Hispano
  - **Bf 109 G-6** – strong climb rate, sharp stall behavior, medium armor, tight nose-mounted 2× 13mm MG + 1× 20mm MG151
  - **P-51D Mustang** – top piston speed & energy retention, medium armor, flat-shooting 6× .50 cal Browning M2
  - **Fw 190 A-8** – air-cooled radial engine, extreme roll rate, heavy armor, 2× 13mm MG + 4× 20mm MG151
  - **P-47D Thunderbolt** – heavy 6.5-ton dive monster, very heavy armor, 8× .50 cal wide-spread barrage
  - **Me 262 A-1a** – swept-wing jet fighter (~870 km/h), Boom & Zoom profile, nose-mounted 4× 30mm MK 108 (steep ballistic arc, devastating explosive shells)
  - **Yak-3** – ultra-light, razor-sharp Soviet low-altitude turn-fighter, light armor, tight nose-mounted 2× 12.7mm UBS + 1× 20mm ShVAK
  - **La-7** – fast, agile Soviet radial-engine brawler, heavy armor, rapid-fire nose-mounted 3× 20mm B-20 cannons
- **Simulation-Oriented Flight Physics:** Energy management (climb vs. dive), aerodynamic stalls & wing drop, G-force blackout/redout, engine temperature & WEP (110%), combat flaps, and mid-air collisions.
- **3D Cockpit:** WWII reflector gunsight with concentric 50/100-mil deflection rings, animated control stick, and live analog instruments (IAS, artificial horizon, altimeter, RPM, G-meter, engine temp, stall lamp).
- **Modular Hit-Zone Damage Model:** Engine, cockpit, left/right wings, tail, and fuselage with realistic flight consequences (thrust loss, overheating/oil smoke, asymmetric wing roll, sluggish controls) and varied crash behaviors (mid-air explosion, engine fire, wing-loss spin, control loss).
- **3 Game Modes:** Team Arena (Allies vs. Axis), Free-for-All (FFA), and Practice Mode (unarmed target drones with live hit accuracy).
- **3 Control Modes** (switchable anytime in flight with `M`): Keyboard-only, Mouse-Joystick (Sim-Stick), and Mouse-Aim, plus scroll-wheel throttle.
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
| `M` | Cycle controls (Keyboard / Mouse-Stick / Mouse-Aim) |
| `C` | Toggle camera (Cockpit / Chase) |
| `H` | Toggle HUD target markers & lead indicator |
| `U` | Mute / unmute audio |
| `P` / `Esc` | Pause / Hangar |

## Running Locally

No build step or dependencies required — simply open `index.html` in any modern browser.

## License & Third-Party Notices

- Project source code: **MIT License** (see [LICENSE](LICENSE)).
- Bundles `three.min.js` (Three.js, MIT License, Copyright © Three.js Authors).
