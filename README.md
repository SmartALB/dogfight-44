# Dogfight '44

Fly WWII aircraft in your browser. Challenge an AI pilot to a duel, join a large
team battle, or invite friends to a private multiplayer arena.

**[Play Dogfight '44](https://smartalb.github.io/dogfight-44/)** · No installation or account required. Switch between English and German in the hangar.

![Cockpit view of a Spitfire pursuit with the lead indicator enabled](screenshots/duel-telemetry.webp)

## Flying solo

Pick one of **30 aircraft** in the hangar. For a first flight, start in the air
in **Practice** mode against unarmed drones. Press `H` to show target markers
and a lead indicator.

- **Combat:** Fly a duel, enter a free-for-all, or join a team battle with up to 40 pilots. Adjust AI difficulty and flying style separately.
- **Flight and damage:** Each aircraft handles differently. Watch your airspeed in tight turns and your engine temperature at full power. Damaged wings lose lift. At 25% wing health or below, exceeding the displayed G limit causes additional damage. At 0% the wing breaks off, even if the fuselage still has health left.
- **Airfields:** Attack enemy flak positions or stop on a friendly runway to repair and reload.

| Hangar | Chase camera |
| :---: | :---: |
| ![Aircraft selection in the hangar](screenshots/hangar.webp) | ![Fighter descending over a river](screenshots/chase-view.webp) |

## Multiplayer

Use the same game version on HTTPS or localhost. You can fly as a guest without a Nostr account.

1. Select **Nostr · Multiplayer** in the hangar.
2. **Join arena:** Pick a public arena from the lobby, or open a private invitation link and launch.
3. **Create arena:** Choose the mode and pilot limit. Select **Create invitation**, then **Copy link** and share it privately before launching. To let anyone join, select **List publicly in the lobby** instead.

You start on the runway with the engine at idle. Increase throttle with `R` or `Shift` to take off.
After being shot down, you can switch aircraft and press `Enter` to return to the runway.

### Pilot sign-in (Nostr · Amber & NIP-07)

Flying as a **guest** is the default — no Nostr account is required. When you select
**Nostr · Multiplayer** in the hangar, the **Pilot sign-in** card appears at the top
of the arena panel and works with both WebRTC and experimental Nostr-relay arenas.

| Pilot sign-in in the hangar | Verified callsign in chase view |
| :---: | :---: |
| ![Signed-in Nostr pilot card in the hangar mission panel](screenshots/nostr-pilot-signin.webp) | ![Verified Nostr callsign above the aircraft in chase view](screenshots/nostr-chase-callsign.webp) |

- **Connect with Amber (Android, NIP-46):** Click **Connect Amber** to generate a local
  QR code once at least one NIP-46 relay (`relay.primal.net`, `relay.damus.io`) is reachable.
  Scan and approve in Amber. Keep the QR code private; it expires after two minutes.
- **Connect with a browser signer (NIP-07):** Click **Browser signer (NIP-07)** to use
  an installed Nostr extension.
- **Minimal permissions:** Dogfight '44 only requests `get_public_key` and `sign_event:24445`.
  **Never enter your Nostr secret key (`nsec`).**
- **Display names & `npub` fallback:** After connecting, the game queries your signed
  public `kind: 0` profile (`display_name` or `name`) on `relay.primal.net`, `relay.damus.io`,
  `purplepag.es`, and `nos.lol` (no external images or links are loaded). Verified pilots
  appear as `✓ <Name>` in the scoreboard, HUD markers, kill feed, and above your own aircraft
  in **chase view** (`C`). If no public `kind: 0` profile name exists for the key (Amber's
  local account nickname stays inside Amber and is not published to relays), the game falls
  back to a shortened `npub` (`✓ npub1…`). Publishing a profile once in any Nostr client lets
  Dogfight '44 pick up your name automatically.
- **One signature per arena:** At launch, you approve a single `kind: 24445` proof that binds
  your display name and ephemeral session key to the arena host and invitation expiry. The
  proof is shared only inside the encrypted arena, never in the public lobby. Gameplay and
  respawns require no further signatures. A `✓` confirms the Nostr account signed the binding,
  not that a display name is unique or a real-world identity. The host still controls the roster.
- **Stay signed in on this device (optional):** By default, an Amber pairing lasts only for
  the open tab. Optionally check **Stay signed in on this device** to store the delegated
  client credential encrypted in IndexedDB with a non-exportable Web Crypto `AES-GCM` key
  (never your account secret). Opening the arena panel in the same browser profile reconnects
  automatically (never during solo play). Use on private devices only — this does not protect
  against scripts on the same origin or another person using the browser. Uncheck to forget
  the saved pairing while staying connected for the current tab, sign out to disconnect and
  delete it, or revoke access in Amber to invalidate the delegation. Earlier password-protected
  pairings require a new QR scan and can be cleared separately.

Run `node tests/hangar.cjs --nostr-data --identity` to test the full Amber QR, NIP-07,
signed callsign, chase-view label, tamper rejection, and respawn flow locally.

**Privacy:** Anyone with the invitation link can join. Nostr relays see your IP
when you browse the lobby. Direct play uses Cloudflare STUN and may expose your
public IP to other pilots. Consider a VPN that also routes WebRTC traffic.

To hide your IP from other pilots, select **Advanced → Your connection → Your TURN server only**.
Enter a trusted provider's TURN address (e.g. `turns:relay.example.org:5349`),
username and temporary password. No server is included. This setting protects
your own WebRTC connection, not the whole arena. The TURN provider sees your IP.
If TURN fails, the game won't switch to a direct connection. The browser remembers
your mode when local storage is available, but not your server or credentials.
Check the mode before joining from a different browser or device.

**WebRTC connection test:** In the arena's advanced settings, click **Test WebRTC
connection** before launching. The test only gathers ICE candidates for your
selected mode. It contacts Cloudflare STUN in Direct mode or your configured
TURN service in relay-only mode, without sending an offer to another player.
It does not display IP addresses, join a match or consume your invitation.
`host` means a local candidate; `srflx` means a mapped address found via STUN.
Neither tells you whether a VPN is routing all traffic. If UDP is blocked, try
a provider-supported `turns:` URL with `?transport=tcp`. A browser that disables
WebRTC entirely cannot use TURN either.

**Optional IP leak test (Direct only):** Click **Run IP leak test** to compare
the STUN addresses with HTTPS results from [ipify](https://www.ipify.org/).
For each family with a usable STUN address, the browser contacts `api.ipify.org`
(IPv4) or `api6.ipify.org` (IPv6). Each service sees your outgoing IP for that
request. The comparison runs in memory; the game neither displays nor stores
the addresses nor sends them to peers as part of this test. Any differing address
triggers a warning before direct launch. Missing results are inconclusive.
Multiple routes or VPN exits can cause differences; matching results do not prove
VPN protection. Re-run after changing networks. TURN-only mode disables this test.

During WebRTC play, the radar shows the selected local candidate type or TURN, transport
and round-trip time when available. Hosts see one entry per connection; guests
connect only to the host. A selected HOST route does not mean other candidates
were hidden. Only TURN-only mode restricts the WebRTC candidates signaled.

### Experimental Nostr gameplay (no WebRTC)

Select **Advanced → Your connection → Nostr relay (experimental)** before
creating a private invite. **All pilots must use the same relay.** Pick a
listed relay before creating the invitation. A `dn1` link can include a
short preset ID, never a URL. It preselects the relay without contacting it;
a different endpoint blocks launch. Create a fresh invitation after changing
presets. For a custom relay or older link, share the exact address separately.
The loopback preset is only available on the local test site. Listing a
relay is not an endorsement or a guarantee of VPN or gameplay compatibility.
There is no public listing, ICE gathering or WebRTC fallback. Opening
the normal lobby before selecting this mode can still contact public relays.

Use only a relay you operate or have permission to use for game traffic.
It must accept ephemeral kind 24446, `#p` subscriptions and EOSE. The game
signs and NIP-44 encrypts traffic per host/guest pair. The operator can see
source addresses, ephemeral public keys, timing and message sizes. Ephemeral
does not guarantee deletion. Motion runs at 10 Hz (5 Hz under backpressure
or with more than three remote planes). Missing combat sequence numbers or
relay failure can disconnect pilots. This is not a VPN routing test.

**In-flight Nostr diagnostics:** The radar shows the measured incoming update
rate (Hz), jitter (smoothed difference between send and arrival intervals),
and target playback buffer (Buf, 65–260 ms). The buffer adds display latency
in exchange for smoother motion. Each remote aircraft keeps up to 16 snapshots,
interpolates position and orientation, and coasts for at most 150 ms beyond
the latest snapshot. Respawning resets the history. WebRTC is unchanged.

RTT estimates a round trip to the other pilot through the relay, subtracting
the time spent waiting for the next outgoing snapshot. Guests measure the
host link; hosts see each guest separately. Timing is optional inside the
existing encrypted motion packets, with no extra events or larger padded
payloads. Older clients still work; missing or stale RTT is shown as a dash.
This is different from the two-connection relay test below.

**Test Nostr relay** opens two temporary connections on explicit click.
Each answers an initial [NIP-42](https://github.com/nostr-protocol/nips/blob/master/42.md)
challenge with a fresh pilot key, never a personal key. The test exchanges
two encrypted kind 24446 events and checks both delivery and acknowledgement.
RTT measures one encrypted round trip after setup, not sustained performance.
`NIP-42: 0/2` means neither connection authenticated (e.g. the local relay);
`2/2` means both did. Rejected authentication stops the connection. A successful
test is not permission to run sustained traffic.

**Local test:** With the dependencies from `tools/nostr/package-lock.json`
installed, run these from the repository root in separate terminals:

```sh
node server/local.cjs
node tools/nostr/local-relay.cjs
```

Open `http://127.0.0.1:8045/` and use `ws://127.0.0.1:8046` for the relay.
Launch the host first, then open its invite in another window. Both services
are loopback-only. For a second computer with existing SSH access, forward
both ports from that computer (replace `user@desktop`):

```sh
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:8045:127.0.0.1:8045 -L 127.0.0.1:8046:127.0.0.1:8046 user@desktop
```

The test relay accepts only the local game origin, not GitHub Pages.
Stop the manual servers before running `node tests/hangar.cjs --nostr-data`;
it launches its own servers and tests two game instances with WebRTC absent.
`node tools/nostr/transport-test.cjs` is a separate synthetic 20 Hz benchmark.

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
duel, open two windows on the same computer and select **Multiplayer · Duel (local)** in both.

Optional self-hosted features include a local LLM opponent and Bitcoin kill-mining.
Mining is disabled in multiplayer. Keep the mining bridge on a trusted network:
it has no authentication and must not be exposed to the public internet.

See [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md) for project guidelines.

## Tribute

Dedicated to the **Air Attack** community of the early 2000s, including **Bloody Tomatoes**, **Flying Cobras**, **Flying Mustangs**, **Infernal Agony**, and all the other squadrons that filled those virtual skies. *Salute! Check six!*

## Support

[Support Dogfight '44 with a Nostr Zap](https://njump.me/npub1lg7fsn24xm47yx7yr7xl2wgwjw2wcn06daxtverq068dtgwkd98sf6ge63)

## License & third-party notices

- Project source code: [MIT License](LICENSE).
- Bundles `three.min.js` (Three.js, MIT License, Copyright © Three.js Authors).
