'use strict';

// "Friends in the Air" (kind: 3 follow list, verified opt-in lobby host proof)
// and direct NIP-17 Gift Wrap (kind: 1059 / NIP-44) encrypted Arena invites (#34).
const FriendsInvite = (() => {
  const HEX64 = /^[a-f0-9]{64}$/;
  const MAX_FOLLOWS = 2000;
  const BECH32_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
  const BECH32_GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  const DEFAULT_DM_RELAYS = ['wss://nos.lol', 'wss://relay.primal.net'];

  function bech32Polymod(values) {
    let chk = 1;
    for (const v of values) {
      const top = chk >>> 25;
      chk = ((chk & 0x1ffffff) << 5) ^ v;
      for (let i = 0; i < 5; i++) {
        if ((top >>> i) & 1) chk ^= BECH32_GEN[i];
      }
    }
    return chk;
  }

  function hrpExpand(hrp) {
    const out = [];
    for (let i = 0; i < hrp.length; i++) out.push(hrp.charCodeAt(i) >>> 5);
    out.push(0);
    for (let i = 0; i < hrp.length; i++) out.push(hrp.charCodeAt(i) & 31);
    return out;
  }

  // Accepts an npub1… (with optional nostr: prefix) or a 64-char hex pubkey.
  function parseRecipientPubkey(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim().replace(/^nostr:/i, '');
    if (HEX64.test(trimmed.toLowerCase())) return trimmed.toLowerCase();
    const lower = trimmed.toLowerCase();
    if (!lower.startsWith('npub1') || lower.length !== 63) return '';
    const dataPart = lower.slice(5);
    const values = [];
    for (let i = 0; i < dataPart.length; i++) {
      const idx = BECH32_CHARSET.indexOf(dataPart[i]);
      if (idx === -1) return '';
      values.push(idx);
    }
    if (bech32Polymod([...hrpExpand('npub'), ...values]) !== 1) return '';
    const payload = values.slice(0, -6);
    let acc = 0, bits = 0;
    const bytes = [];
    for (const v of payload) {
      acc = (acc << 5) | v;
      bits += 5;
      while (bits >= 8) {
        bits -= 8;
        bytes.push((acc >>> bits) & 0xff);
      }
    }
    if (bits >= 5 || ((acc << (8 - bits)) & 0xff) !== 0 || bytes.length !== 32) return '';
    return bytes.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  function cleanName(value) {
    if (typeof value !== 'string') return '';
    return Array.from(value.normalize('NFKC')
      .replace(/[^\p{L}\p{N} ._@-]/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^(?:redclu_\s*)+/i, ''))
      .slice(0, 20)
      .join('');
  }

  function parseFollowList(event, expectedPub, verifyEventFn) {
    if (!event || typeof event !== 'object' || event.kind !== 3 ||
        event.pubkey !== expectedPub || !HEX64.test(expectedPub) ||
        !Array.isArray(event.tags)) return { follows: new Set(), entries: [] };
    if (typeof verifyEventFn === 'function' && !verifyEventFn(event)) {
      return { follows: new Set(), entries: [] };
    }
    const follows = new Set();
    const entries = [];
    for (const tag of event.tags) {
      if (!Array.isArray(tag) || tag[0] !== 'p' || typeof tag[1] !== 'string') continue;
      const pub = tag[1].toLowerCase();
      if (!HEX64.test(pub) || pub === expectedPub || follows.has(pub)) continue;
      follows.add(pub);
      const petname = typeof tag[3] === 'string' ? cleanName(tag[3]) : '';
      entries.push({ pub, petname });
      if (follows.size >= MAX_FOLLOWS) break;
    }
    return { follows, entries };
  }

  function parseFollowProfiles(events, allowedFollows, verifyEventFn) {
    const names = new Map();
    const latestTs = new Map();
    if (!Array.isArray(events)) return names;
    for (const ev of events) {
      if (!ev || typeof ev !== 'object' || ev.kind !== 0 || !HEX64.test(ev.pubkey) ||
          (allowedFollows && !allowedFollows.has(ev.pubkey)) ||
          typeof ev.content !== 'string' || ev.content.length > 32768 ||
          !Number.isInteger(ev.created_at)) continue;
      const prevTs = latestTs.get(ev.pubkey) ?? -1;
      if (ev.created_at <= prevTs) continue;
      if (typeof verifyEventFn === 'function' && !verifyEventFn(ev)) continue;
      try {
        const info = JSON.parse(ev.content);
        const name = cleanName(info.display_name) || cleanName(info.name);
        if (name) {
          names.set(ev.pubkey, name);
          latestTs.set(ev.pubkey, ev.created_at);
        }
      } catch { /* ignore malformed profile JSON */ }
    }
    return names;
  }

  function buildFollowOptions(entries, profileNames, npubEncodeFn) {
    if (!Array.isArray(entries)) return [];
    const out = [];
    for (const entry of entries) {
      if (!entry || !HEX64.test(entry.pub)) continue;
      const name = (profileNames && profileNames.get(entry.pub)) || entry.petname || '';
      if (!name) continue; // Do not clutter the picker with raw unnamed npubs.
      const npub = npubEncodeFn(entry.pub);
      out.push({
        pub: entry.pub,
        npub,
        name,
        label: `${name} (${npub.slice(0, 12)}…)`
      });
    }
    out.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    return out;
  }

  function filterFollowOptions(options, query, limit = 12) {
    if (!Array.isArray(options) || !options.length) return [];
    const q = typeof query === 'string' ? query.trim().toLowerCase() : '';
    if (!q) return options.slice(0, limit);
    const starts = [];
    const contains = [];
    for (const item of options) {
      const name = item.name.toLowerCase();
      const npub = item.npub.toLowerCase();
      if (name.startsWith(q)) starts.push(item);
      else if (name.includes(q) || npub.includes(q)) contains.push(item);
    }
    return [...starts, ...contains].slice(0, limit);
  }

  function parseDmRelays(event, expectedPub, verifyEventFn) {
    if (!event || typeof event !== 'object' || event.kind !== 10050 ||
        event.pubkey !== expectedPub || !Array.isArray(event.tags)) return [];
    if (typeof verifyEventFn === 'function' && !verifyEventFn(event)) return [];
    const urls = [];
    for (const tag of event.tags) {
      if (!Array.isArray(tag) || tag[0] !== 'relay' || typeof tag[1] !== 'string') continue;
      try {
        const u = new URL(tag[1].trim());
        if (u.protocol !== 'wss:' || u.username || u.password || u.hash) continue;
        if (!urls.includes(u.href)) urls.push(u.href);
        if (urls.length >= 6) break;
      } catch { /* ignore invalid relay URL */ }
    }
    return urls;
  }

  // Verifies an opt-in kind: 24445 pilot identity proof bound to a public lobby's ephemeral key.
  function verifyHostProof(proof, lobbyPub, expires, verifyEventFn, nowSec = Math.floor(Date.now() / 1000)) {
    try {
      if (!proof || typeof proof !== 'object' || proof.kind !== 24445 ||
          !HEX64.test(proof.pubkey) || !HEX64.test(lobbyPub) || !Number.isInteger(expires) ||
          proof.content !== 'Dogfight 44: pilot identity' ||
          !Number.isInteger(proof.created_at) || proof.created_at > nowSec + 60 ||
          proof.created_at < expires - 7260 || expires < nowSec ||
          !Array.isArray(proof.tags) || proof.tags.length !== 4) return null;
      const name = proof.tags[3]?.[1];
      if (typeof name !== 'string' || cleanName(name) !== name) return null;
      const expected = [
        ['arena', lobbyPub],
        ['p', lobbyPub],
        ['expiration', String(expires)],
        ['name', name]
      ];
      if (JSON.stringify(proof.tags) !== JSON.stringify(expected)) return null;
      if (typeof verifyEventFn === 'function' && !verifyEventFn(proof)) return null;
      return { pubkey: proof.pubkey, name };
    } catch {
      return null;
    }
  }

  function sortLobbyWithFollows(rooms, follows) {
    if (!Array.isArray(rooms)) return [];
    const set = follows instanceof Set ? follows : new Set();
    return rooms
      .map(r => ({ ...r, followed: !!(r.hostAccount && set.has(r.hostAccount)) }))
      .sort((a, b) => Number(b.followed) - Number(a.followed) || b.created_at - a.created_at);
  }

  function randomTimestamp(nowSec, randomByte = () => crypto.getRandomValues(new Uint32Array(1))[0]) {
    // NIP-59 randomized timestamp up to 48 hours in the past to reduce metadata correlation.
    const maxOffset = 2 * 24 * 60 * 60;
    const offset = Math.abs(randomByte()) % maxOffset;
    return Math.max(1, nowSec - offset);
  }

  function validNip44Cipher(s) {
    return typeof s === 'string' && s.length >= 132 && s.length <= 16384 &&
      /^[A-Za-z0-9+/]+={0,2}$/.test(s);
  }

  async function createNip17Invite({
    senderPub, recipientPub, inviteUrl, mode = 'ffa', max = 6,
    signer, api = DuelCrypto, nowSec = Math.floor(Date.now() / 1000)
  }) {
    if (!HEX64.test(senderPub) || !HEX64.test(recipientPub)) throw Error('recipient');
    if (typeof inviteUrl !== 'string' || !/#arena=(?:df2|dn1)\./.test(inviteUrl)) throw Error('invite');
    const nip = signer?.nip44;
    const encrypt = nip ? nip.encrypt?.bind(nip) : signer?.nip44Encrypt?.bind(signer);
    if (!encrypt || typeof signer?.signEvent !== 'function') throw Error('NIP-44');

    const modeLabel = mode === 'team' ? 'Team' : 'FFA';
    const content = `Dogfight '44 Arena Invite (${modeLabel} · ${max} pilots):\n${inviteUrl}`;
    const rumor = {
      kind: 14,
      pubkey: senderPub,
      created_at: nowSec,
      tags: [['p', recipientPub], ['subject', "Dogfight '44 Arena Invite"]],
      content
    };

    const sealedContent = await encrypt(recipientPub, JSON.stringify(rumor));
    if (!validNip44Cipher(sealedContent)) throw Error('NIP-44');

    const sealTemplate = {
      kind: 13,
      created_at: randomTimestamp(nowSec),
      tags: [],
      content: sealedContent
    };
    const signedSeal = await signer.signEvent(sealTemplate);
    const seal = JSON.parse(JSON.stringify(signedSeal));
    if (seal.pubkey !== senderPub || seal.kind !== 13 || !api.verifyEvent(seal)) {
      throw Error('seal');
    }

    const wrapKey = api.generateSecretKey();
    try {
      const convKey = api.nip44.utils.getConversationKey(wrapKey, recipientPub);
      const wrappedContent = api.nip44.encrypt(JSON.stringify(seal), convKey);
      return api.finalizeEvent({
        kind: 1059,
        created_at: randomTimestamp(nowSec),
        tags: [['p', recipientPub]],
        content: wrappedContent
      }, wrapKey);
    } finally {
      wrapKey.fill(0);
    }
  }

  async function sendNip17Invite({
    senderPub, recipientPub, inviteUrl, mode, max,
    signer, api = DuelCrypto, defaultRelays = DEFAULT_DM_RELAYS
  }) {
    const giftWrap = await createNip17Invite({
      senderPub, recipientPub, inviteUrl, mode, max, signer, api
    });
    const pool = new api.SimplePool();
    try {
      let targetRelays = defaultRelays;
      try {
        const relayEvent = await pool.get(defaultRelays, {
          kinds: [10050], authors: [recipientPub], limit: 1
        }, { maxWait: 2500 });
        const custom = parseDmRelays(relayEvent, recipientPub, api.verifyEvent);
        if (custom.length) targetRelays = custom;
      } catch { /* fall back to default relays */ }

      const results = await Promise.allSettled(pool.publish(targetRelays, giftWrap, { maxWait: 6000 }));
      if (!results.some(r => r.status === 'fulfilled')) throw Error('publish');
      return { event: giftWrap, relays: targetRelays };
    } finally {
      pool.destroy();
    }
  }

  return {
    DEFAULT_DM_RELAYS,
    parseRecipientPubkey,
    parseFollowList,
    parseFollowProfiles,
    buildFollowOptions,
    filterFollowOptions,
    parseDmRelays,
    verifyHostProof,
    sortLobbyWithFollows,
    createNip17Invite,
    sendNip17Invite
  };
})();

if (typeof module !== 'undefined') module.exports = FriendsInvite;
