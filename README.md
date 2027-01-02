# Dogfight '44

**[Play in your browser](https://smartalb.github.io/dogfight-44/)** · [itch.io](https://ometi.itch.io/dogfight-44) · [nsite](https://npub15cupas5lvxmxznggp6pfp0mpkud0zm72v25w8yy7h89tha3fu9zs63qlf0.nsite.lol/) · [Latest release](https://github.com/SmartALB/dogfight-44/releases/latest)

Dogfight '44 is a free, open-source WWII air combat game inspired by **Air Attack**. Climb into a Spitfire for a one-on-one duel, join a **40-pilot battle against AI** or invite friends to a **2–6 pilot online arena**.

No install or account needed. Switch between **English** and **German** in the hangar.

![Cockpit view of a Spitfire pursuit with the lead indicator enabled](screenshots/duel-telemetry.webp)

## First flight

1. Pick a fighter in the hangar and select **Practice**. You'll start airborne with unarmed drones as targets.
2. Steer with `W` `A` `S` `D` and adjust throttle with `R` and `F`. Press `C` to switch between cockpit and chase view.
3. Press `H` to see where to aim ahead of a moving target. Line up the lead indicator with your gunsight and fire with `Space`.

Press `M` to switch between keyboard, mouse, touch, tilt and gamepad controls. [Full control list](docs/FLYING.md#controls)

| Choose your aircraft | Fly in chase view |
| :---: | :---: |
| ![Aircraft selection in the hangar](screenshots/hangar.webp) | ![Fighter descending over a river](screenshots/chase-view.webp) |

## Choose your fight

| Mode | What to expect |
| --- | --- |
| Solo combat | Duel an AI pilot, enter a free-for-all or join a team battle with up to 40 pilots. Set AI difficulty and flying style independently. |
| [Online arena](docs/MULTIPLAYER.md) | Join a public match or share a private invite for 2–6 pilots. Optional bots fill empty slots and give way as friends arrive. |
| [Local LLM duel](docs/FLYING.md#local-llm-opponent) | Connect a language model running on your own machine and see how it flies against you. |

**Hosting a match?** Select **Multiplayer → Online Arena → Create arena**. Choose direct WebRTC or a Nostr relay. Either way, guests can fly without signing in. You start on the runway at idle, so hold `R` to throttle up.

## Aircraft and survival

The hangar holds **37 aircraft**. One of them, the experimental **Horten Ho 229 V3**, stays off radar even while firing. Watch for its silhouette and listen for the twin jets. Guests can encounter AI Hortens, but flying one yourself requires Nostr sign-in. [How visual detection works](docs/FLYING.md#first-flight)

A damaged wing loses lift. At **25% wing health or less**, pulling past the displayed G limit can tear it off. Ease out of the turn and come to a stop on a friendly runway to repair and reload.

## Pilot guides

**New to Nostr?** [Quick start in English](docs/NOSTR.md#english) · [Kurzanleitung auf Deutsch](docs/NOSTR.md#deutsch). You can also open the guide under **Sign in** in the hangar.

| Guide | What you can do |
| --- | --- |
| [Flying and controls](docs/FLYING.md) | Learn the [controls](docs/FLYING.md#controls), repair at an airfield, fly a 40-pilot team battle or duel a [local LLM](docs/FLYING.md#local-llm-opponent). |
| [Multiplayer](docs/MULTIPLAYER.md) | Join or host a 2–6 pilot arena, choose WebRTC or Nostr, and troubleshoot connections. |
| [Pilot profiles and logbooks](docs/PILOTS.md) | Sign in with Amber or a browser signer, earn ranks and sync your logbook across devices. |
| [Squadrons](docs/SQUADRONS.md) | Find a squadron, apply to join, review requests or found your own. |

## Squadrons and logbooks

You can keep a local logbook as a guest. Sign in with Nostr to join a squadron or sync a personal logbook. **Squadron applications are public. Personal logbook contents are encrypted before sync.**

Your aircraft displays your lifetime ranked kills in Roman numerals below the cockpit, and losses never erase earned marks. Your personal logbook saves nose art, squadron emblems, fuselage codes and names separately for each aircraft type and syncs them across devices when you enable Nostr sync.

| [Apply to join](docs/SQUADRONS.md#apply-to-join) | [Review requests](docs/SQUADRONS.md#manage-a-squadron) | [Track your flights](docs/PILOTS.md#your-logbook) |
| :---: | :---: | :---: |
| [![Kestrel finds Night Owls in the squadron directory](screenshots/squad-apply.webp)](docs/SQUADRONS.md#apply-to-join) | [![Merlin reviews Kestrel’s application](screenshots/squad-review.webp)](docs/SQUADRONS.md#manage-a-squadron) | [![Kestrel’s logbook after joining Night Owls](screenshots/pilot-logbook.webp)](docs/PILOTS.md#your-logbook) |

*Example with test pilots:* Kestrel applies to Night Owls. Merlin approves the request. After a roster refresh, Kestrel flies as `OWL_Kestrel`.

**Former Air Attack commander?** [Contact Ometi to reopen a historical squadron](docs/SQUADRONS.md#reopen-a-historical-squadron). Once authorized, the commander decides who joins. Pilots apply directly to the active squadron.

## Development

**[Play the beta](https://45543rrr4hoe95os1mzce730mlbwx7kxcmwd1soo1rr4nngeo5beta.nsite.lol/)** to test changes merged into `develop`, or visit the **[Preview dashboard](https://45543rrr4hoe95os1mzce730mlbwx7kxcmwd1soo1rr4nngeo5feature.nsite.lol/)** to try individual features and bug fixes before they reach the beta.

### Running locally

Open `index.html` in a modern browser for solo play. No build step is required. For multiplayer or Nostr sign-in, run this from the project root with Node.js 22+:

```sh
node server/local.cjs
```

Open [localhost:8045](http://127.0.0.1:8045/). To try **Multiplayer → Local Duel**, open two windows on the same computer and select it in both.

Optional Bitcoin kill-mining requires activation each session and is disabled in multiplayer. Keep the mining bridge on a trusted network: it has no authentication and must not be exposed to the public internet.

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Privacy and licenses](privacy.html)

## Tribute

Dogfight '44 is independent, not an official Air Attack successor. Dedicated to the **Air Attack** communities of the early 2000s and their famous squadrons including **Bloody Tomatoes**, **Flying Cobras**, **Flying Mustangs**, **Infernal Agony**, and all the other squadrons that filled those virtual skies. *Salute! Check six!*

Read Ometi’s account of flying with the Cobras and Bloody Tomatoes, including links to original match reports and the Game Channel AIRBASE: [English](https://smartalb.github.io/dogfight-44/air-attack/) · [Deutsch](https://smartalb.github.io/dogfight-44/de/air-attack/).

## Support

[Support Dogfight '44 with a Nostr Zap](https://njump.me/npub1lg7fsn24xm47yx7yr7xl2wgwjw2wcn06daxtverq068dtgwkd98sf6ge63)

## License & third-party notices

- Project source code: [MIT License](LICENSE).
- Bundles `three.min.js` (Three.js, MIT License, Copyright © Three.js Authors).

<details>
<summary>Sound effects and credits</summary>

- `wilhelm.mp3`: MP3 conversion of [Wilhelm Scream.ogg](https://commons.wikimedia.org/wiki/File:Wilhelm_Scream.ogg) (22 May 2023 revision), excerpted from the [Sunset Editorial sound effects collection, USC](https://archive.org/details/SSE_Library_VOICES). Both sources list [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- `tire-screech.mp3`: [Distant car tire screetch](https://freesound.org/people/Sadiquecat/sounds/737192/) by Sadiquecat, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- Landing gear cues in `audio/gear/` are edited [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) Freesound recordings, not recordings of the historical aircraft. The clips are trimmed, level-adjusted and converted to mono MP3; the three drive loops have crossfaded seams.
  - Unlock: [Metallic latch release](https://freesound.org/people/Crinkem/sounds/481789/) by Crinkem.
  - Hydraulic: [hydraulics](https://freesound.org/people/nuckan/sounds/212941/) by nuckan (forklift).
  - Electric: [Electric Screwdriver](https://freesound.org/people/Tim_Verberne/sounds/504962/) by Tim_Verberne.
  - Pneumatic: [Pressure Hiss](https://freesound.org/people/unfa/sounds/211096/) by unfa (compressor).
  - Lock and short down-lock (Me 262 and He 162): [Metallic clunk](https://freesound.org/people/michael_grinnell/sounds/512475/) by michael_grinnell.

</details>
