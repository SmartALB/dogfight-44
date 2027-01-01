# Flying and controls

[Dogfight '44](../README.md) · [Multiplayer](MULTIPLAYER.md) · [Logbook](PILOTS.md#your-logbook)

## First flight

Pick one of **37 aircraft**. Rotate the 3D model in the hangar to inspect it. Start in the air in **Practice** against unarmed drones. Press `H` to toggle target markers and the ballistic lead indicator.

The experimental **Horten Ho 229 V3** never appears on other pilots’ radar, even when firing. This is a gameplay rule, not a historical claim. Watch for its silhouette and listen for the twin jets. Get within 800 m to acquire it visually; keep it in view and within 1,000 m to retain the lock.

Sign in with Nostr to fly the Ho 229 in any mode, including solo practice. In multiplayer, both WebRTC and Nostr arenas require a signed pilot identity for that room, including when switching aircraft after a kill. Private LAN duels do not support identity proofs. Guests can still preview the aircraft and encounter AI Hortens.

AI pilots can spot the Horten out to 1,500 m in a 120° forward cone. The rest of the forward hemisphere requires 0.65 seconds of continuous observation. Inside 100 m they notice it in any direction unless terrain blocks the view. Low clouds cut sight range to 450 m and high clouds to 900 m. Experienced pilots check behind more often; nearby jet noise prompts an earlier glance without revealing a position. After losing sight, pilots can search along the last observed flight path for two seconds but cannot aim or fire at the unseen aircraft. A dedicated rear gunner watches its own firing arc.

Try a duel, enter a free-for-all or join a team battle with up to 40 pilots. Adjust AI difficulty and flying style separately.

| External orbit · Me 262 A-1a | D-Day stripes · Mosquito FB Mk.VI |
| :---: | :---: |
| ![Me 262 A-1a in external orbit view](../screenshots/me262-orbit.webp) | ![Mosquito FB Mk.VI banking over lakes](../screenshots/mosquito-bank.webp) |
| **Airfield · Bf 109 G-6** | **Cloud patrol · Me 262 A-1a** |
| ![Bf 109 G-6 on the runway](../screenshots/bf109-runway.webp) | ![Me 262 A-1a against clouds](../screenshots/me262-clouds.webp) |

**Damage and repair:** Watch your airspeed in tight turns and engine temperature at full power. Damaged wings lose lift. At 25% wing health or below, exceeding the displayed G limit causes additional damage. At 0% the wing breaks off even if the fuselage still has health left. Attack enemy flak positions or stop on a friendly runway to repair and reload.

## Controls

Press `M` to switch between keyboard, mouse stick, mouse aim, touch, tilt and gamepad.

| Action | Keyboard / mouse |
| --- | --- |
| Pitch / roll | `W` `S` / `A` `D` or arrow keys |
| Rudder | `Q` `E` |
| Throttle | `R` `F`, `Shift` `Ctrl`, or scroll wheel |
| Free look (cockpit or chase) | Hold `Alt` and move the mouse in Mouse-Aim or Mouse-Stick. Release `Alt` to recenter. |
| Emergency power (WEP) | `Tab` |
| Combat flaps / landing gear | `G` / `L` |
| Machine guns | `Space` or left click |
| Cannons | `X`, `B`, or right click |
| Lock target near crosshair | `T` or middle click |
| Cockpit / chase camera | `C` |
| Target markers and lead indicator | `H` |
| Mute | `U` |
| Pause / hangar | `P` or `Esc` |

On mobile, use the on-screen controls or tilt your phone to steer. Tilt requires HTTPS. Install the game from your browser to play solo offline.

## Local LLM opponent

In **1v1 Duel**, you can fly against a model on your machine using an OpenAI-compatible endpoint. The model picks tactics and maneuvers; the built-in AI takes over when a response arrives late.

1. Enable CORS for your game origin in LM Studio (`http://127.0.0.1:1234/v1`) or Ollama (`http://127.0.0.1:11434/v1`).
2. Expand **Local AI pilot** in the hangar, configure the endpoint and select a model.
3. Run the hangar benchmark to compare response latency, valid command rate and reference maneuver matches.

| Hangar setup and benchmark | In-flight telemetry |
| :---: | :---: |
| ![Local LLM pilot configuration](../screenshots/llm-pilot-hangar.webp) | ![LLM tactical maneuver telemetry](../screenshots/llm-pilot-live.webp) |
