# Pilot profiles and logbooks

[Dogfight '44](../README.md) · [Squadrons](SQUADRONS.md) · [Multiplayer](MULTIPLAYER.md)

| I want to… | Where to start |
| --- | --- |
| Fly solo or join an arena | Play as a guest. Choosing a Nostr relay for multiplayer doesn't sign you in. |
| Keep my flights in this browser | Open [Logbook](#your-logbook) and enable **Save logbook on this device** before reloading. Everyone using this browser profile on this site shares that book. |
| Use a verified callsign or join a squadron | [Sign in](#sign-in) with Nostr, then select your callsign to open **Pilot profile**. |
| Continue my career on another device | [Set up a personal logbook](#sync-a-personal-logbook) with the same Nostr identity on both devices. |

## Sign in

No Nostr identity yet? Start with the [quick guide](NOSTR.md#english) · [Kurzanleitung auf Deutsch](NOSTR.md#deutsch).

Use **HTTPS** or **localhost**. An ordinary HTTP address on your LAN may load the hangar but block browser features needed for sign-in. Select **Sign in** in the hangar header or the multiplayer panel.

| Signer | What to do |
| --- | --- |
| Browser extension (NIP-07) | Select the browser signer and approve the public-key request. |
| Amber on another device (NIP-46) | Scan the QR code in Amber and approve the connection. |
| Amber on this device | Select **Copy Nostr Connect URL** and paste it into Amber. |
| Existing bunker | Select **Enter bunker URL**, paste the private `bunker://` URL and confirm. The game contacts the listed `wss://` relays. |

**Never enter your `nsec`.** Keep the QR code, pairing URL and bunker URL private. The QR code and Nostr Connect URL expire after two minutes. The initial bunker pairing secret is not saved.

### Your callsign

![Verified pilot callsign above the aircraft in chase view](../screenshots/nostr-chase-callsign.webp)

The game reads your public `kind: 0` profile from `relay.primal.net`, `purplepag.es` and `nos.lol`. Without a published name, it uses a shortened `npub`. Amber's local account label isn't a published profile. Loading a profile photo is optional for each session and reveals your IP to the image host.

At arena launch, approve one `kind: 24445` signature binding the callsign and temporary session key to that arena. The proof isn't published in the public lobby. Gameplay and respawns require no further signatures. The verified name appears on the scoreboard, HUD markers, kill feed and in chase view (`C`). [Squadron actions](SQUADRONS.md) and logbook sync request their own permissions.

### Manage the session

Select your callsign to open **Pilot profile**. Amber and bunker pairings last for the current tab by default. **Stay signed in on this device** stores the delegated credential and relay list encrypted in IndexedDB using a non-exportable Web Crypto AES-GCM key. If the signer is unavailable, cancel restoration or wait 12 seconds. **Forget saved pairing** stops future retries.

## Your logbook

Open **Logbook** in the hangar to see flight time, sorties, kills, losses, K/D, landings, your most flown aircraft and the eight most recent sorties.

<img src="../screenshots/pilot-logbook.webp" width="370" alt="Kestrel’s personal logbook: Night Owls, flight-time rank, three sorties and the Sync now button">

*Example with a test pilot and sample flights.*

### How flights and rank are counted

- **Sorties:** Each launch or respawn counts once, including practice. Your favorite aircraft is the one with the most sorties.
- **Rank points:** In Online Arena and Legend duels, earn one point per ranked kill. Lose one per loss and five per friendly kill. Squad-only training is unranked.
- **Promotions:** The thresholds are 1, 5, 15, 35, 75, 150, 300 and 500 points.

**Career (ranked kills)** is selected automatically at Nostr sign-in. Your earned victories appear in Roman numerals (e.g. **XII** for 12) on both sides below the cockpit. Click the **★** count in the hangar preview for a close-up; click again to return. Choose **None** to hide the markings. The number comes from your ranked victories, not the current match score. Losses and penalties do not remove earned marks. Your private career total is not sent to other pilots.

### Save flights in this browser

By default, guest flights stay in memory until reload. **Save logbook on this device** imports older local entries and saves progress for everyone using this browser profile on this site. Turning it off deletes the saved copy after confirmation. **Delete logbook** also resets the current session.

## Public ace leaderboard

After signing in, open **Logbook → Aces · Nostr leaderboard**. Global ranks the
latest available reports (up to 500 requested per relay) by kills, then fewer
deaths. **My follows** filters that sample locally using your signed `kind: 3`
list. Neither view is a complete lifetime ranking. K/D is shown as a dash
when no deaths were reported.

Select one of your last eight completed sorties this session and choose
**Sign and publish result**. Review the disclosure before signing. This sends a
**public** `kind: 30078` report to `relay.primal.net` and `nos.lol`, separate
from encrypted sync. Signing out or reloading discards unpublished reports,
not public copies. No personal book or automatic sync is required.

✓ authenticates the author's key, not the score. For the first sortie of a
two-pilot arena without bots, signed-in opponents can publish matching reports
referencing the guest's join proof ID and each other's public keys. ⇄ counts
duels where both signatures and reciprocal kill/death totals agree. Respawns
receive separate sortie IDs.

## Sync a personal logbook

Use a signer that supports NIP-44. Sign in **before flying** on each device.

> **Before switching devices:** Wait for sync confirmation on the device you just used. Import shared flights only once to avoid duplicate counts. Before clearing browser data, export a backup with **JSON ↓**.

On first sign-in, choose **Enable career & sync** to enable the personal book and automatic sync in one step. Leave guest import unchecked unless the flights are yours and haven't been synced. **Play locally only** remembers your choice for this Nostr ID on this site without uploading your flights. You can change it later in **Logbook**. A fresh private session will ask again.

To set this up manually instead:

1. **On your original device**, open **Logbook** and enable **Save a separate logbook locally for this Nostr ID**. Copy shared history only if those flights are yours and haven't already been synced.
2. Select **Sync now** or enable **Automatically sync on this site** and approve the signer prompts. Automatic sync runs when enabled, at sign-in, on hangar return and on reconnect in the hangar. Wait for confirmation before switching devices.
3. **On the second device**, sign in with the same key and enable the separate book. If asked to copy shared history, choose **Cancel** to start without a copy. Then select **Sync now** to retrieve the first device's flights.
4. Repeat the opt-in on each site and browser. After flying offline, sync the device you flew on first. Then sync your other device to fetch the update. Turning off automatic sync keeps the local book.

**Aircraft paint:** With a personal book active, editing the nose art, emblem, code, name or preset saves the scheme for that aircraft type and pilot. Until the first edit, the shared local scheme is the fallback; it isn't uploaded automatically. Reset clears just that type. Auto-sync runs shortly after edits, even before your first flight. Wait for sync confirmation before closing a private session. Changes on different types merge independently. For the same type the newest edit by device clock wins.

Each browser installation publishes **only its own** encrypted totals, last eight sorties and paint edits in a signed `kind: 30078` event. Repeated syncs replace that installation's contribution rather than adding it again. Manually copying the same shared history into multiple installations can still double-count it.

**Privacy and recovery:** The signer sees the contents. Relays see encrypted data and public metadata including your public key, installation identifier and timestamp. Local copies are unencrypted. Signing out switches to the shared book without deleting either. Disabling the personal book deletes the local copy, including unsynced flights, not relay events. Relay retention isn't guaranteed. Use **JSON ↓** before clearing site data. See [Privacy](../privacy.html).
