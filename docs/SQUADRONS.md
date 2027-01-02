# Squadrons

[Dogfight '44](../README.md) · [Pilot sign-in](PILOTS.md#sign-in) · [Multiplayer](MULTIPLAYER.md)

Sign in and select your callsign in the hangar to open **Pilot profile**. You can fly for one squadron at a time. You don't need to join one to play online.

> **Public on Nostr:** Applications, invitations, membership decisions and departures can be archived permanently. Withdrawing an application doesn't erase copies. Your [personal logbook](PILOTS.md#sync-a-personal-logbook) is separate.

**Pilots:** [Apply to join](#apply-to-join) · [Accept an invitation or leave](#invitations-and-departures) · [Missing tag?](#if-a-change-doesnt-appear)

**Commanders:** [Create a squadron](#create-a-squadron) · [Manage members](#manage-a-squadron) · [Reopen an Air Attack squadron](#reopen-a-historical-squadron)

## Apply to join

1. Open **Find squadrons**. Search by name, tag or the commander's public key (`npub`). Check the full key with the commander if two names look alike.
2. Select **Apply to join**. Review the squadron and key, confirm and sign. Your status changes to **Application pending**. You can still **Withdraw application**.
3. The commander opens **Pilot profile → Reload roster**, checks the applicant's `npub` and signs **Approve** or **Decline**.
4. Select **Reload roster** on your device. Approval activates your tag without another signature. If the application was declined, choose **Reset squadron choice** before applying again.

| Pilot: Kestrel applies | Commander: Merlin reviews |
| :---: | :---: |
| ![Kestrel finds Night Owls and can apply to join](../screenshots/squad-apply.webp) | ![Merlin sees the applicant’s public key and Approve and Decline buttons](../screenshots/squad-review.webp) |

These screenshots use test pilots and simulated relays. After approval, `Kestrel` flies as `OWL_Kestrel`. The tag also appears in the pilot's [logbook](PILOTS.md#your-logbook).

### Invitations and departures

- **Invited by a commander?** Open **Find squadrons** and choose **Accept invitation**. You don't need to apply separately.
- **Leaving a squadron?** Choose **Leave squadron** and sign. If the commander already removed you, use **Reset squadron choice** instead.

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
| Historical | An *Air Attack* squadron. Its name and documented tag are reserved. Only an authorized commander can reopen it. |

### Reopen a historical squadron

New to Nostr? See [how to get your public key and send a direct message](NOSTR.md#english) · [Anleitung auf Deutsch](NOSTR.md#deutsch).

1. **Former commander:** Open **Pilot profile → Reopen a historical squadron**. Copy Ometi's public key and send him a private message in your Nostr client with the squadron name, your former callsign and your `npub`. Never share a private key. The game does not send a message for you.
2. **Ometi:** After verifying the request personally, use **Authorize historical commanders**, select the squadron and sign the public authorization for the commander's `npub`.
3. **Commander:** Sign in with the approved key and choose **Reload roster**. Leave any other squadron and clear any pending choice first. Select **Reopen squadron** and sign. The original name and documented prefix or suffix are fixed. Squadrons without a documented tag use the historical name without adding a tag.
4. **Pilots:** Apply to the active squadron as usual. Its commander decides who joins. You do not need individual approval from Ometi.

Guest selections do not confer membership. Authorization is separate from the roster and remains valid until revoked. Revoking it disables that roster and its callsigns on the next successful refresh. A new authorization requires a fresh reopening. Cached clients may be out of date.

### If a change doesn't appear

Use **Reload roster** on both devices. A new record requires a response from both `relay.primal.net` and `nos.lol` before signing. After publishing, the game reports how many relays acknowledged the event. An acknowledgement doesn't guarantee delivery to every client. Offline caches can be stale.

The directory is a limited view of those relays, not a global registry. Names and tags are checked against known listings. A conflict can disable a tag; the founder's key distinguishes the rosters.

<details>
<summary>How clients check membership</summary>

Each commander signs a replaceable NIP-51 roster (`kind: 30000`, `d: dogfight44-squad`). RedClu retains `d: dogfight44-squad-redclu`. A pilot signs a separate, replaceable choice (`kind: 30078`, `d: dogfight44-squad-choice`). Clients check both signatures and match the invitation or application to the roster before displaying a member's tag. A local RedClu trial list is only a draft.

</details>
