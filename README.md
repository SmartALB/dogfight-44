# Dogfight '44

Inspired by the classic **Air Attack** online game, Dogfight '44 brings WWII dogfights to your browser. Challenge an AI or local LLM pilot to a duel,
join a large team battle, or fly in public or private WebRTC and Nostr multiplayer arenas.

**[Play Dogfight '44](https://smartalb.github.io/dogfight-44/)** · [Play on itch.io](https://ometi.itch.io/dogfight-44) · No installation or account required. Switch between English and German in the hangar.

![Cockpit view of a Spitfire pursuit with the lead indicator enabled](screenshots/duel-telemetry.webp)

## Flying solo

Pick one of **35 aircraft** (7 per nation) in the hangar, inspect each 3D model
from all 360° angles, or start in the air in **Practice** mode against unarmed
drones. Press `H` to toggle target markers and the ballistic lead indicator.

- **Combat:** Fly a duel, enter a free-for-all, or join a team battle with up to 40 pilots. Adjust AI difficulty and flying style separately.
- **Flight and damage:** Each aircraft handles differently. Watch your airspeed in tight turns and your engine temperature at full power. Damaged wings lose lift. At 25% wing health or below, exceeding the displayed G limit causes additional damage. At 0% the wing breaks off, even if the fuselage still has health left.
- **Airfields:** Attack enemy flak positions or stop on a friendly runway to repair and reload.

| Hangar | Chase camera |
| :---: | :---: |
| ![Aircraft selection in the hangar](screenshots/hangar.webp) | ![Fighter descending over a river](screenshots/chase-view.webp) |
| **360° external orbit (Me 262 A-1a)** | **Mosquito FB Mk.VI (D-Day stripes)** |
| ![Me 262 A-1a in 360-degree external orbit view](screenshots/me262-orbit.webp) | ![Mosquito FB Mk.VI banking over lakes](screenshots/mosquito-bank.webp) |
| **Airfield runway (Bf 109 G-6)** | **Cloud patrol (Me 262 A-1a)** |
| ![Bf 109 G-6 on the airfield runway](screenshots/bf109-runway.webp) | ![Me 262 A-1a side profile against clouds](screenshots/me262-clouds.webp) |

### Local LLM opponent (LM Studio & Ollama)

In **1v1 Duel** mode, you can pit yourself against a **local LLM** running on your
own machine via any OpenAI-compatible endpoint (such as **LM Studio** or **Ollama**):

| Hangar setup & benchmark | Live LLM tactical telemetry |
| :---: | :---: |
| ![Local LLM pilot configuration in the hangar](screenshots/llm-pilot-hangar.webp) | ![In-flight LLM tactical maneuver telemetry](screenshots/llm-pilot-live.webp) |

- **Setup:** Expand **Local AI pilot** in the hangar, enable CORS in LM Studio (`http://127.0.0.1:1234/v1`) or Ollama (`http://127.0.0.1:11434/v1`), and select your model.
- **How it flies:** The LLM chooses tactical flight plans and maneuvers in real time based on the combat situation; the built-in AI takes over seamlessly whenever a response arrives late.
- **Benchmark:** Run the built-in hangar benchmark to measure response latency, valid command rate, and reference maneuver matches across models.

## Multiplayer

Use the same game version on HTTPS or localhost. No account is required — guest mode is the default.

1. Switch to **Multiplayer** in the hangar (**Online Arena (2–6 pilots)** is selected by default).
2. **Join arena:** Pick a public WebRTC or Nostr arena from the shared lobby (each entry is labeled with its connection type and relay), or open a private invitation and select **Join arena**. Preset Nostr relays are selected automatically. For a private custom relay, enter the address supplied by the host.
3. **Create arena:** Choose the connection type (WebRTC or Nostr relay), mode, and pilot limit. Select **Create invitation**, then **Copy link** and share it privately before launching — or enable **List publicly in the lobby** (available for WebRTC and preset Nostr relays) so anyone can join. Public Nostr arenas let you play with unknown pilots worldwide without exposing your IP address to other players or running your own game server (the Nostr relays themselves still see your IP).

You start on the runway at idle. Increase throttle with `R` or `Shift` to take off.
After being shot down, you can switch aircraft and press `Enter` to respawn.

### Pilot sign-in (Nostr · Amber & NIP-07)

Select **Nostr login** in the hangar header or the multiplayer panel. Guest play is the default. Your pilot identity is independent of the connection: you can sign in over WebRTC or play as a guest over a Nostr relay. Select your callsign to manage the session or sign out.

![Verified Nostr callsign above the aircraft in chase view](screenshots/nostr-chase-callsign.webp)

- **Amber (Android, NIP-46) or Browser Signer (NIP-07):** On the same device, choose **Copy Nostr Connect URL** and paste it into Amber. On another device, scan the QR code. Both contain the same private pairing URL and expire after 2 minutes. Do not share it. Alternatively, connect via a NIP-07 browser extension. Dogfight '44 only requests `get_public_key` and `sign_event:24445` — **never enter your `nsec`**.
- **Avatar:** The hangar shows an initial by default. Loading your HTTPS profile picture is optional for the current session and reveals your IP to the image host. If the host blocks cross-origin images, the initial remains.
- **Display name & fallback:** Your signed public `kind: 0` profile name is loaded from public Nostr relays (`relay.primal.net`, `purplepag.es`, `nos.lol`) and shown as `✓ <Name>` in the scoreboard, HUD markers, kill feed, and above your plane in **chase view** (`C`). If no public `kind: 0` profile exists yet (Amber's local account label is not published), the game falls back to a shortened `npub` (`✓ npub1…`).
- **One signature per arena:** At launch, you approve a single `kind: 24445` proof binding your callsign and temporary session key to the arena. Respawns and gameplay need no further signatures, and proofs are never shared in the public lobby.
- **Bunker URL:** Select **Enter bunker URL**, paste the private `bunker://` URL from your signer and confirm. The game contacts the listed `wss://` relays. The initial pairing secret is not saved.
- **Stay signed in (optional):** Amber and bunker pairings stay in the current tab by default. **Stay signed in on this device** stores the delegated credential and relay list encrypted in IndexedDB (non-exportable Web Crypto `AES-GCM` key). If your signer no longer responds, cancel restoration immediately or wait 12 seconds. Choose **Forget saved pairing** to prevent future retries, or start a fresh sign-in.

<details>
<summary><strong>Connection privacy, VPNs, TURN &amp; WebRTC diagnostics</strong></summary>

- **Direct WebRTC (default) &amp; VPNs:** Uses Cloudflare STUN and may expose your real IP to other pilots. Nostr relays also see your IP when browsing the lobby. **A VPN alone cannot reliably hide your IP** from WebRTC — and if your VPN or browser **blocks WebRTC / WebRTC leaks**, WebRTC multiplayer games will not connect. In that case, use **Nostr relay (experimental)** mode instead (which does not use WebRTC).
- **TURN-only mode:** Select **Game connection → WebRTC · Your TURN server only** and enter your TURN server (`turns:…`), username, and temporary password in the expanded settings. No server is included, and there is no fallback to direct connections. (Requires WebRTC to remain enabled in the browser.)
- **Diagnostics:** Use **Test WebRTC connection** to inspect local ICE candidates (`host`, `srflx`, `relay`) without joining a match, or **Run IP leak test** (Direct mode) to compare STUN addresses against [ipify](https://www.ipify.org/) in memory. In flight, the radar shows the active route and RTT.

</details>

<details>
<summary><strong>Experimental Nostr-relay gameplay (no WebRTC) &amp; local testing</strong></summary>

Select **Create arena → Game connection → Nostr relay (experimental)** to host either a **public** arena (using a preset relay) or a **private** invite (preset or custom `wss://` relay). **All pilots use the same relay** — for public arenas and preset invites, the host's relay is selected automatically; share custom `wss://` addresses separately. High-rate gameplay traffic is signed and NIP-44 encrypted per host/guest pair over ephemeral `kind: 24446` events (with NIP-42 auth when required) on the data relay only, never on the lobby relays. Public Nostr arenas appear alongside WebRTC arenas in the shared `kind: 30078` lobby with connection badges, strict validation against manipulated announcements and spam (only whitelisted preset relay IDs are accepted), automatic removal of expired or closed arenas, and full support for guest play or Amber/NIP-07 sign-in.

- **Test Nostr relay:** Explicitly checks NIP-42 authentication, encrypted round-trip delivery, and RTT using temporary keys.
- **In-flight diagnostics:** The radar displays live RTT, incoming rate (Hz), jitter, and adaptive playback buffer (`Buf`).
- **N** toggles relay event rates and payload kB/s (out/in), accepted/rejected/pending writes, target motion Hz and rate-limit counts (motion/combat/join). **Shift+N** downloads the current or last relay session as JSON before reloading the page. The in-memory report retains 600 recent samples and 100 recent diagnostic events, not keys, messages or raw relay text. Relay acceptance is not proof of delivery.
- Motion backs off from 10 → 8 → 5 → 3 → 2 Hz on rate limits, recovering one step per 15 quiet seconds. Stale motion is dropped. A refused combat packet is retried once only if still last in sequence; later combat waits for confirmation. Unsafe gaps or repeated refusal end the connection rather than silently desyncing.
- **OpenAgents only:** The HUD shows this pilot's publish attempts over the last 60 seconds against the advertised 3,000/key budget. At 2,100 / 2,400 / 2,700 / 2,850 attempts, motion is capped at 8 / 5 / 3 / 2 Hz. Each cap lifts 100 events below its threshold. Combat is not throttled by this policy, so this is not a hard limit or a guarantee against relay rejection.
- **Shots:** ↑ and ↓ count outgoing and incoming shot copies, ✗ counts local queue, packet and backpressure drops. A host may send one shot to several guests. The JSON `shots` section separates relay acknowledgements, deliveries by shooter and shots actually simulated (`applied`, not hits). Compare reports from all pilots to check delivery. Shots share motion packets; older clients retain their original 16/24-shot limits.
- **Local test:** With dependencies from `tools/nostr/package-lock.json` installed, run `node server/local.cjs` and `node tools/nostr/local-relay.cjs`, then open `http://127.0.0.1:8045/` with relay `ws://127.0.0.1:8046`.
- **Automated tests:** Stop manual servers and run `node tests/nostr-lobby.cjs`, `node tests/nostr-limits.cjs`, `node tests/hangar.cjs --nostr-data --identity` (or `node tools/nostr/transport-test.cjs` for the synthetic transport benchmark).
- **Shot delivery:** `node tests/hangar.cjs --nostr-data --shots=4` or `--shots=6` runs sustained parallel fire in Chromium against the local relay. `node tests/shot-budget.cjs` checks fairness under overload without a browser.

</details>

## Controls

Press `M` to switch between keyboard, mouse stick, mouse aim, touch, tilt, and gamepad.

| Action | Keyboard / mouse |
| --- | --- |
| Pitch / roll | `W` `S` / `A` `D` or arrow keys |
| Rudder | `Q` `E` |
| Throttle | `R` `F`, `Shift` `Ctrl`, or scroll wheel |
| Emergency power (WEP) | `Tab` |
| Combat flaps / landing gear | `G` / `L` |
| Machine guns | `Space` or left click |
| Cannons | `X`, `B`, or right click |
| Lock target near crosshair | `T` or middle click |
| Cockpit / chase camera | `C` |
| Target markers and lead indicator | `H` |
| Mute | `U` |
| Pause / hangar | `P` or `Esc` |

On mobile, use the on-screen controls or tilt your phone to steer. Tilt requires HTTPS.
Install the game from your browser to play solo offline.

## Running locally

Open `index.html` in a modern browser for solo play. No build step is required.

For multiplayer, run `node server/local.cjs` from the project root with Node.js 22+
and open [localhost:8045](http://127.0.0.1:8045/). To try the experimental local
duel, open two windows on the same computer and select **Multiplayer → Local Duel** in both.

Optional self-hosted features include a local LLM opponent and Bitcoin kill-mining.
Mining is disabled in multiplayer. Keep the mining bridge on a trusted network:
it has no authentication and must not be exposed to the public internet.

See [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md) for project guidelines.

## Tribute

Dogfight '44 is independent, not an official Air Attack successor. See [Privacy and licenses](privacy.html) for browser storage and network connections. Mining requires activation each session.

The logbook starts in memory. Enable **Save logbook on this device** to import older entries and keep progress across reloads. Turning it off deletes the saved copy after confirmation; **Delete logbook** also resets the current session.

Choose a historical squadron in the guest pilot profile. A documented tag such as `Cobras_` or `_BT` appears in the callsign preview and travels with your guest nickname in online matches. Other selections stay local. The choice is a tribute, not proof of membership. Signed identities stay unchanged.

**Public squadrons:** In **Pilot ID**, a signed-in pilot can create a squadron with a name, prefix or suffix and optional description. One signing key controls one active roster. RedClu retains its verified founder and original address. Historical names and known tags are reserved. Community names and tags are checked against known listings, not a global registry; compare the founder's full `npub` when in doubt. The directory is a bounded view of two relays, not a complete list of all Nostr events.

- **Find squadrons → Apply to join** publishes a signed request. The commander reloads the list in Pilot ID and approves or declines. The pilot can withdraw a pending application or leave an active squadron, then apply elsewhere.
- **Manage members** lets a commander invite up to 64 additional pilots by `npub`. Invited pilots accept through the directory. A listed key alone is not proof of active membership. Removing a line revokes authorization. The commander can disband the squadron.
- Roster events use kind 30000 with `d: dogfight44-squad` (RedClu founder: `dogfight44-squad-redclu`). A pilot's single replaceable kind 30078 choice uses `d: dogfight44-squad-choice`. Clients check both signatures and the matching invitation or application. Local RedClu test data is only a draft. Both relays must respond to the first lookup before publishing a new record. Offline caches may be stale.
- **Applications and decisions are public**, even after withdrawal. Only publish keys with permission. The encrypted personal logbook is separate.

Open **Logbook** in the hangar to see totals, your most flown aircraft by sortie count and the last eight sorties. Each launch or respawn counts once, including practice. Only airborne simulation time earns promotions (5, 15, 30, 60, 120, 240, 480 and 960 minutes). These are game ranks, not historical records. By default the book is shared within this browser profile on this site.

**Optional private Nostr logbook:** Sign in, open **Logbook** and enable a separate local book for your Nostr ID. Copy shared history only once, on its original device. Choose Cancel on other devices to avoid counting the same flights twice. Use **Sync now** after flying and on each other device to fetch updates. Flights work offline; there is no background upload. Sign in before flying to use the personal book. Signing out switches back to the shared book without erasing either.

Sync needs a signer with NIP-44 support. Each browser installation publishes only its own encrypted totals and last eight sorties as a signed kind 30078 event. Other installations are merged by device, not added repeatedly. Relay retention and availability vary. Local copies are unencrypted; disabling the personal book deletes its local copy, not relay events. See [Privacy](privacy.html) for public metadata. Export JSON before clearing site data.

Dedicated to the **Air Attack** communities of the early 2000s and their famous squadrons including **Bloody Tomatoes**, **Flying Cobras**, **Flying Mustangs**, **Infernal Agony**, and all the other squadrons that filled those virtual skies. *Salute! Check six!*

Read Ometi’s account of flying with the Cobras and Bloody Tomatoes, including links to original match reports and the Game Channel AIRBASE: [English](https://smartalb.github.io/dogfight-44/air-attack/) · [Deutsch](https://smartalb.github.io/dogfight-44/de/air-attack/).

## Support

[Support Dogfight '44 with a Nostr Zap](https://njump.me/npub1lg7fsn24xm47yx7yr7xl2wgwjw2wcn06daxtverq068dtgwkd98sf6ge63)

## License & third-party notices

- Project source code: [MIT License](LICENSE).
- Bundles `three.min.js` (Three.js, MIT License, Copyright © Three.js Authors).
- `wilhelm.mp3`: MP3 conversion of [Wilhelm Scream.ogg](https://commons.wikimedia.org/wiki/File:Wilhelm_Scream.ogg) (22 May 2023 revision), excerpted from the [Sunset Editorial sound effects collection, USC](https://archive.org/details/SSE_Library_VOICES). Both sources list [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- `tire-screech.mp3`: [Distant car tire screetch](https://freesound.org/people/Sadiquecat/sounds/737192/) by Sadiquecat, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- Landing gear cues in `audio/gear/` are edited [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) Freesound recordings, not recordings of the historical aircraft. The clips are trimmed, level-adjusted and converted to mono MP3; the three drive loops have crossfaded seams.
  - Unlock: [Metallic latch release](https://freesound.org/people/Crinkem/sounds/481789/) by Crinkem.
  - Hydraulic: [hydraulics](https://freesound.org/people/nuckan/sounds/212941/) by nuckan (forklift).
  - Electric: [Electric Screwdriver](https://freesound.org/people/Tim_Verberne/sounds/504962/) by Tim_Verberne.
  - Pneumatic: [Pressure Hiss](https://freesound.org/people/unfa/sounds/211096/) by unfa (compressor).
  - Lock and short down-lock (Me 262 and He 162): [Metallic clunk](https://freesound.org/people/michael_grinnell/sounds/512475/) by michael_grinnell.
