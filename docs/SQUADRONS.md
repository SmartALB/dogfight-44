# Squadrons

[Dogfight '44](../README.md) · [Pilot sign-in](PILOTS.md#sign-in) · [Multiplayer](MULTIPLAYER.md)

Sign in and select your callsign in the hangar to open **Pilot profile**. You can fly for one squadron at a time. You don't need to join one to play online.

> **Public on Nostr:** Applications, invitations, membership decisions and departures can be archived permanently. Withdrawing an application doesn't erase copies. Your [personal logbook](PILOTS.md#sync-a-personal-logbook) is separate.

## Apply to join

1. Open **Find squadrons**. Search by name, tag or the commander's public key (`npub`). Check the full key with the commander if two names look alike.
2. Select **Apply to join**. Review the squadron and key, confirm and sign. Your status changes to **Application pending**. You can still **Withdraw application**.
3. The commander opens **Pilot profile → Reload roster**, checks the applicant's `npub` and signs **Approve** or **Decline**.
4. Select **Reload roster** on your device. Approval activates your tag without another signature. If the application was declined, choose **Reset squadron choice** before applying again.

| Pilot: Kestrel applies | Commander: Merlin reviews |
| :---: | :---: |
| ![Kestrel finds Night Owls and can apply to join](../screenshots/squad-apply.webp) | ![Merlin sees the applicant’s public key and Approve and Decline buttons](../screenshots/squad-review.webp) |

These screenshots use test pilots and simulated relays. After approval, `Kestrel` flies as `OWL_Kestrel`. The tag also appears in the pilot's [logbook](PILOTS.md#your-logbook).

**Already invited?** Open **Find squadrons** and choose **Accept invitation** instead. The commander's invitation and your acceptance are both required. To leave, choose **Leave squadron** and sign. If your commander has already removed you, use **Reset squadron choice**.

## Create a squadron

If you're a free pilot, select **Create a squadron**. Withdraw or reset any previous application first.

<img src="../screenshots/squad-create.webp" width="370" alt="Merlin previews the prefix OWL and the callsign OWL_Merlin before signing">

| Field | Example | Rule |
| --- | --- | --- |
| Squadron name | `Night Owls` | 3–40 characters with at least three letters or digits |
| Tag | `OWL` | 2–10 ASCII letters or digits, without the underscore |
| Position | Prefix | `OWL_Merlin` or `Merlin_OWL` |
| Description | Dusk patrols and friendly duels. | Optional, up to 160 characters |

Check the callsign preview. The game shortens the pilot name if needed to fit the 20-character limit. **Sign and create** publishes the roster and makes you its commander. You don't need to add your own key.

## Manage a squadron

- **Review applications:** Select **Reload roster**. Check the applicant's full `npub` before approving. Save any edits to the roster first.
- **Invite directly:** Open **Manage members**. With the pilot's permission, add their `npub` on a new line. Keep the existing lines and choose **Sign and publish**. The list allows 64 pilots in addition to the commander. An invitation alone does not count as active membership.
- **Remove a pilot:** Delete their line and publish the updated list. An empty list removes all other pilots but keeps the squadron.
- **Disband:** **Disband squadron** ends the squadron, including current invitations and memberships. This is different from clearing the list.

## Directory and verification

| Label | Meaning |
| --- | --- |
| Verified | The game recognizes the founder's key. RedClu keeps its original founder and `RedClu_` prefix. |
| Community | A Nostr pilot created the squadron. Verify the commander's key yourself. |
| Historical | An *Air Attack* tribute, not an active roster. Historical names and documented tags are reserved. |

Guests can choose a historical squadron as a tribute. Documented tags such as `Cobras_` or `_BT` appear in the callsign preview and travel with the guest nickname. Other selections stay local. Neither is proof of membership.

### If a change doesn't appear

Use **Reload roster** on both devices. A new record requires a response from both `relay.primal.net` and `nos.lol` before signing. After publishing, the game reports how many relays acknowledged the event. An acknowledgement doesn't guarantee delivery to every client. Offline caches can be stale.

The directory is a limited view of those relays, not a global registry. Names and tags are checked against known listings. A conflict can disable a tag; the founder's key distinguishes the rosters.

<details>
<summary>How clients check membership</summary>

Each commander signs a replaceable NIP-51 roster (`kind: 30000`, `d: dogfight44-squad`). RedClu retains `d: dogfight44-squad-redclu`. A pilot signs a separate, replaceable choice (`kind: 30078`, `d: dogfight44-squad-choice`). Clients check both signatures and match the invitation or application to the roster before displaying a member's tag. A local RedClu trial list is only a draft.

</details>
