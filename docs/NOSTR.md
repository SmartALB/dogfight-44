# Nostr · Dogfight '44

[Deutsch](#deutsch) · [English](#english) · [Dogfight '44](../README.md)

## Deutsch

**Du kannst sofort als Gast fliegen**, auch im Multiplayer. Dein Flugbuch kannst du lokal speichern. Nostr brauchst du für ein bestätigtes Rufzeichen, eine Staffel oder den Abgleich deines Flugbuchs zwischen Geräten.

Auch wenn du über ein Nostr-Relay spielst, kannst du Gast bleiben. Das Relay überträgt die Spieldaten. Erst mit **Anmelden** bestätigst du deine Identität.

Mit Nostr kannst du dieselbe Identität in verschiedenen Apps nutzen. Statt eines Spielpassworts hast du zwei Schlüssel:

| Schlüssel | Wofür ist er da? |
| --- | --- |
| `npub…` | Deine öffentliche Adresse. Du kannst sie zum Beispiel für eine Staffeleinladung weitergeben. |
| `nsec…` | Dein privater Schlüssel. Wer ihn hat, kann sich als du ausgeben. **Nie ins Spiel eingeben oder verschicken**, auch nicht an Ometi. |

### Erste Anmeldung

1. **Signer wählen.** Ein Signer verwahrt deinen privaten Schlüssel und lässt dich Anfragen bestätigen. Beispiele: [Amber für Android](https://github.com/greenart7c3/Amber) oder [nos2x für Chrome](https://github.com/fiatjaf/nos2x). Nutze die Installationslinks des jeweiligen Projekts.
2. **Identität einrichten.** Erstelle sie im Signer oder nutze eine vorhandene. Sichere deinen Zugang nach Anleitung des Signers an einem geschützten Ort. Das Spiel kann ihn nicht wiederherstellen.
3. **[Spiel öffnen](https://smartalb.github.io/dogfight-44/) → Anmelden.** Wähle **Browser-Erweiterung** oder **Mit Amber anmelden**. Am PC scannst du den QR-Code mit Amber auf dem Handy. Auf demselben Android-Gerät wählst du **In Amber öffnen** oder kopierst die Nostr-Connect-URL in Amber. Code und Link sind zwei Minuten gültig. Nicht weitergeben!
4. **Anfrage prüfen und bestätigen.** Im Hangar erscheint dein Rufzeichen oder ein gekürzter `npub`. Das ist normal, wenn du noch keinen öffentlichen Profilnamen hast.

### Nach der Anmeldung

- **[Staffel beitreten](SQUADRONS.md#apply-to-join):** Rufzeichen → **Staffeln suchen** → **Aufnahme beantragen**. Dein Antrag ist öffentlich.
- **[Flugbuch abgleichen](PILOTS.md#sync-a-personal-logbook):** Melde dich auf jedem Gerät vor dem Flug mit derselben Identität an. Für den verschlüsselten Abgleich brauchst du einen Signer mit NIP-44-Unterstützung. Warte vor dem Gerätewechsel auf die Bestätigung.

**Ehemaliger Staffelkommandant?** Öffne im Pilotenprofil **Historische Staffel wiedereröffnen** und kopiere **Ometis** `npub`. Öffne eine Nostr-App mit Direktnachrichten, suche damit Ometis Profil und schreibe ihm privat. Nenne Staffel, damaliges Rufzeichen und **deinen eigenen** `npub` aus deinem Signer oder Profil. Der Kopierbutton im Spiel sendet keine Nachricht.

## English

**You can fly as a guest**, including multiplayer, and save a local logbook. Use Nostr for a verified callsign, squadron membership or logbook sync across devices.

You can stay a guest even when playing over a Nostr relay. The relay carries game traffic. **Sign in** is a separate step that verifies your identity.

Nostr lets you use the same identity across apps. Instead of a game password, you have two keys:

| Key | What is it for? |
| --- | --- |
| `npub…` | Your public address. Share it to receive a squadron invitation. |
| `nsec…` | Your private key. Anyone who has it can act as you. **Never enter it in the game or send it to anyone**, including Ometi. |

### First sign-in

1. **Choose a signer.** A signer holds your private key and lets you approve requests. Examples: [Amber for Android](https://github.com/greenart7c3/Amber) or [nos2x for Chrome](https://github.com/fiatjaf/nos2x). Use the installation links from the project.
2. **Set up your identity.** Create one in the signer or use an existing one. Follow the signer's backup instructions and store your backup securely. The game cannot recover your access.
3. **[Open the game](https://smartalb.github.io/dogfight-44/) → Sign in.** Choose **Browser extension** or **Sign in with Amber**. On a computer, scan the QR code with Amber on your phone. On the same Android device, select **Open in Amber** or paste the Nostr Connect URL into Amber. Both code and link expire after two minutes. Keep them private.
4. **Review and approve the request.** The hangar shows your callsign or a shortened `npub`. The latter is normal if you haven't published a profile name.

### After signing in

- **[Join a squadron](SQUADRONS.md#apply-to-join):** Select your callsign → **Find squadrons** → **Apply to join**. Applications are public.
- **[Sync your logbook](PILOTS.md#sync-a-personal-logbook):** Sign in with the same identity on each device before flying. Encrypted sync requires a signer with NIP-44 support. Wait for confirmation before switching devices.

**Former squadron commander?** In your pilot profile, open **Reopen a historical squadron** and copy **Ometi's** `npub`. In a Nostr app with direct messages, search for that key and message Ometi privately. Include the squadron, your former callsign and **your own** `npub` from your signer or profile. The copy button doesn't send a message.
