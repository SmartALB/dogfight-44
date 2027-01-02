# Multiplayer

[Dogfight '44](../README.md) · [Pilot sign-in](PILOTS.md#sign-in) · [Squadrons](SQUADRONS.md)

Use the same game version on HTTPS or localhost. Guest play is the default. Signing in with Nostr is optional, even when playing over a Nostr relay.

## Join or host

In the hangar, select **Multiplayer → Online Arena (2–6 pilots)**.

### Join a match

- **Public match:** Choose an arena in the lobby. Each listing shows the connection type and relay.
- **Private match:** Open the host's invitation link and select **Join arena**. The game selects preset relays automatically. For a custom relay, enter the address the host sends separately.

### Host a match

1. Select **Create arena**. Choose a [connection](#choose-a-connection), mode and pilot limit.
2. For a private match, select **Create invitation → Copy link** and send it to your friends before launch. For a public match, enable **List publicly in the lobby** instead. Public listings support WebRTC and preset Nostr relays.
3. If you want opponents while you wait for friends, enable **Fill empty slots with AI pilots** before launch.

Bots are off by default. Each arriving pilot replaces a bot, and a bot returns when someone leaves. The lobby counts only humans. Shooting down an `[AI]` aircraft counts toward the match score, not ranked kills.

### Take off and respawn

You start on the runway at idle. Increase throttle with `R` or `Shift` to take off. After being shot down, you can switch aircraft and press `Enter` to respawn.

## Choose a connection

| Game connection | What other pilots can see | Requirements |
| --- | --- | --- |
| Direct WebRTC (default) | Your IP address may be visible. Cloudflare STUN also sees connection details. | WebRTC enabled. A VPN alone doesn't reliably hide your IP. |
| WebRTC · Your TURN server only | Traffic goes through your TURN server, with no fallback to direct connections. | WebRTC enabled, a `turns:…` address, username and temporary password. No server is included. |
| Nostr relay (experimental) | The relay sees your IP, not the other pilots. | Everyone uses the same relay. No WebRTC or personal game server required. |

Lobby relays see your IP when you browse, regardless of the connection you select. If your browser or VPN blocks WebRTC, use **Nostr relay (experimental)**.

## Troubleshooting

- **WebRTC:** Use **Test WebRTC connection** to inspect local ICE candidates (`host`, `srflx`, `relay`) without joining. In Direct mode, **Run IP leak test** compares STUN addresses against [ipify](https://www.ipify.org/) in memory. The in-flight radar shows the active route and round-trip time (RTT).
- **Nostr:** Under **Create arena → Game connection**, select **Nostr relay (experimental)**. Use a preset for public games. For a private custom `wss://` relay, share its address separately. **Test Nostr relay** checks NIP-42 authentication, encrypted round-trip delivery and RTT with temporary keys.
- **Missing callsign or squadron:** See [Pilot profiles](PILOTS.md) and [roster troubleshooting](SQUADRONS.md#if-a-change-doesnt-appear). Your arena connection does not sign you in.

## Nostr relay diagnostics

If you're reporting a connection problem, press `N` in flight to inspect the connection. Press `Shift` + `N` **before reloading** to save a report. For developer tests, skip to [Local testing](#local-testing).

<details>
<summary>Relay traffic, shot counters and rate limits</summary>

The shared `kind: 30078` lobby accepts only known preset relay IDs for public Nostr arenas, validates announcements and removes expired or closed rooms. Gameplay uses a separate data relay. Each host/guest pair exchanges signed, NIP-44 encrypted ephemeral `kind: 24446` events, with NIP-42 authentication when required. Game traffic is not broadcast to the lobby.

| In flight | Diagnostics |
| --- | --- |
| Radar | RTT, incoming rate (Hz), jitter and adaptive playback buffer (`Buf`) |
| `N` | Event rates, payload kB/s, accepted/rejected/pending writes, target motion Hz and motion/combat/join rate limits |
| `Shift` + `N` | Download the current or last relay session as JSON before reloading. The report keeps 600 recent samples and 100 diagnostic events in memory, not keys, messages or raw relay text. |

Relay acceptance is not proof of delivery. In the **Shots** counters, ↑ and ↓ count outgoing and incoming shot copies. ✗ counts local queue, packet and backpressure drops. A host may send one shot to several guests. Compare each pilot's JSON `shots` section: relay acknowledgements, deliveries and shots actually simulated (`applied`, not hits) are separate. Shots share motion packets; older clients retain their original 16/24-shot limits.

**Rate limits:** Motion backs off from 10 → 8 → 5 → 3 → 2 Hz and recovers one step per 15 quiet seconds. Stale motion is dropped. A refused combat packet is retried once only if still last in sequence. Later combat waits for confirmation. Unsafe gaps or repeated refusal end the connection rather than silently desyncing.

**OpenAgents only:** The HUD shows this pilot's publish attempts over the last 60 seconds against the advertised 3,000/key budget. At 2,100 / 2,400 / 2,700 / 2,850 attempts, motion is capped at 8 / 5 / 3 / 2 Hz. Each cap lifts 100 events below its threshold. Combat is not throttled by this policy, so this is not a hard limit or a guarantee against relay rejection.

</details>

## Local testing

With dependencies from `tools/nostr/package-lock.json` installed, run `node server/local.cjs` and `node tools/nostr/local-relay.cjs` in separate terminals. Open [localhost:8045](http://127.0.0.1:8045/) with relay `ws://127.0.0.1:8046`.

Stop manual servers before running automated tests from the project root:

```sh
node tests/nostr-lobby.cjs
node tests/nostr-limits.cjs
node tests/squadrons.cjs
node tests/book-sync.cjs
node tests/hangar.cjs --nostr-data --identity
```

The browser multiplayer test requires hardware WebGL. Use `node tools/nostr/transport-test.cjs` for a synthetic transport benchmark. `node tests/hangar.cjs --nostr-data --shots=4` or `--shots=6` runs sustained parallel fire in Chromium against the local relay. `node tests/shot-budget.cjs` checks fairness under overload without a browser.
