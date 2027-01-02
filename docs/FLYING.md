# Flying and controls

[Dogfight '44](../README.md) · [Multiplayer](MULTIPLAYER.md) · [Logbook](PILOTS.md#your-logbook)

## First flight

1. Pick a fighter in the hangar and select **Practice**. You'll start in the air against unarmed drones.
2. Roll with `A` and `D`, then use `W` and `S` to change pitch. Try a gentle turn and watch your airspeed. Adjust the throttle with `R` and `F`.
3. Press `H` to show target markers. Put a drone near the crosshair and press `T` to lock on.
4. Aim at the lead indicator rather than the drone itself. It shows where to fire so your rounds meet the moving target. Fire a short burst with `Space`.

[Controls](#controls) · [Damage and repair](#damage-and-repair) · [Horten Ho 229](#horten-ho-229) · [Local AI setup](#local-llm-opponent)

## Combat

Try a duel, enter a free-for-all or join a team battle with up to 40 pilots. Adjust AI difficulty and flying style separately.

| External orbit · Me 262 A-1a | D-Day stripes · Mosquito FB Mk.VI |
| :---: | :---: |
| ![Me 262 A-1a in external orbit view](../screenshots/me262-orbit.webp) | ![Mosquito FB Mk.VI banking over lakes](../screenshots/mosquito-bank.webp) |
| **Airfield · Bf 109 G-6** | **Cloud patrol · Me 262 A-1a** |
| ![Bf 109 G-6 on the runway](../screenshots/bf109-runway.webp) | ![Me 262 A-1a against clouds](../screenshots/me262-clouds.webp) |

### Damage and repair

- **In a fight:** Watch your airspeed in tight turns and engine temperature at full power. You can attack enemy flak positions to clear an approach.
- **With a damaged wing:** Expect less lift. At 25% wing health or below, exceeding the displayed G limit causes further damage. At 0% the wing breaks off regardless of fuselage health.
- **Returning to base:** Lower the landing gear with `L`, land on a friendly runway and come to a complete stop to repair and reload.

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

## Horten Ho 229

The experimental **Horten Ho 229 V3** never appears on radar, even when firing. This is a gameplay rule, not a historical claim. Listen for the twin jets and watch for the flying wing silhouette. Get within 800 m to lock on visually, then keep it in view and within 1,000 m to retain the lock.

Guests can preview the Horten and encounter AI Hortens. To fly one yourself, [sign in with Nostr](PILOTS.md#sign-in), even in Practice. Online arenas require a signed identity for that room, including when switching to the Horten after a kill. Private LAN duels don't support that proof.

<details>
<summary>How AI pilots spot and track the Horten</summary>

- **Visibility:** AI pilots can spot it out to 1,500 m in a 120° forward cone. Elsewhere in the forward hemisphere, they need 0.65 seconds of continuous observation. Low clouds cut sight range to 450 m and high clouds to 900 m.
- **Close encounters:** Within 100 m, pilots notice it in any direction unless terrain blocks the view. Experienced pilots check behind more often. Jet noise prompts an earlier glance without revealing a position. A rear gunner watches its own firing arc.
- **Lost contact:** Pilots can search along the last observed flight path for two seconds but cannot aim or fire at an unseen aircraft.

</details>

## Local LLM opponent

In **1v1 Duel**, you can fly against a model on your machine using an OpenAI-compatible endpoint. The model picks tactics and maneuvers; the built-in AI takes over when a response arrives late.

1. Enable CORS for your game origin in LM Studio (`http://127.0.0.1:1234/v1`) or Ollama (`http://127.0.0.1:11434/v1`).
2. Expand **Local AI pilot** in the hangar, configure the endpoint and select a model.
3. Run the hangar benchmark to compare response latency, valid command rate and reference maneuver matches.

| Hangar setup and benchmark | In-flight telemetry |
| :---: | :---: |
| ![Local LLM pilot configuration](../screenshots/llm-pilot-hangar.webp) | ![LLM tactical maneuver telemetry](../screenshots/llm-pilot-live.webp) |
