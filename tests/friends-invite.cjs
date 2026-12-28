'use strict';

// Deterministic tests for "Friends in the Air" (kind: 3 follows, verified opt-in
// lobby host proofs, lobby sorting) and direct NIP-17 encrypted Arena invites (#34).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const FriendsInvite = require(path.join(root, 'js/friends-invite.js'));

const DuelCrypto = vm.runInThisContext(
  `(() => {\n${fs.readFileSync(path.join(root, 'js/nostr-vendor.js'), 'utf8')}\nreturn DuelCrypto;\n})()`
);
assert.ok(DuelCrypto && DuelCrypto.nip44 && DuelCrypto.npubEncode, 'DuelCrypto must be available');

const senderSk = DuelCrypto.generateSecretKey();
const senderPk = DuelCrypto.getPublicKey(senderSk);
const friendSk = DuelCrypto.generateSecretKey();
const friendPk = DuelCrypto.getPublicKey(friendSk);
const strangerSk = DuelCrypto.generateSecretKey();
const strangerPk = DuelCrypto.getPublicKey(strangerSk);

// 1. npub / hex recipient parsing with Bech32 checksum verification
const friendNpub = DuelCrypto.npubEncode(friendPk);
assert.equal(FriendsInvite.parseRecipientPubkey(friendNpub), friendPk);
assert.equal(FriendsInvite.parseRecipientPubkey(`nostr:${friendNpub}`), friendPk);
assert.equal(FriendsInvite.parseRecipientPubkey(friendPk.toUpperCase()), friendPk);
// Corrupt last character -> checksum must fail
const badChar = friendNpub.endsWith('q') ? 'p' : 'q';
assert.equal(FriendsInvite.parseRecipientPubkey(friendNpub.slice(0, -1) + badChar), '');
assert.equal(FriendsInvite.parseRecipientPubkey('nsec1' + friendNpub.slice(5)), '');
assert.equal(FriendsInvite.parseRecipientPubkey('not-a-key'), '');

// 2. kind: 3 follow list parsing & verification
const nowSec = 1_800_000_000;
const followEv = DuelCrypto.finalizeEvent({
  kind: 3,
  created_at: nowSec,
  content: '',
  tags: [
    ['p', friendPk, 'wss://nos.lol', 'Wingman'],
    ['p', friendPk, '', 'Duplicate'],
    ['p', senderPk, '', 'SelfIgnored'],
    ['p', 'invalid-hex', '', 'Bad']
  ]
}, senderSk);
const parsedFollows = FriendsInvite.parseFollowList(
  JSON.parse(JSON.stringify(followEv)), senderPk, DuelCrypto.verifyEvent
);
assert.equal(parsedFollows.follows.size, 1);
assert.equal(parsedFollows.follows.has(friendPk), true);
assert.equal(parsedFollows.follows.has(senderPk), false);
assert.deepEqual(parsedFollows.entries, [{ pub: friendPk, petname: 'Wingman' }]);

// Tampered kind: 3 rejected
const badFollow = { ...JSON.parse(JSON.stringify(followEv)), tags: [['p', strangerPk]] };
assert.equal(FriendsInvite.parseFollowList(badFollow, senderPk, DuelCrypto.verifyEvent).follows.size, 0);

// 2b. kind: 0 follow profile resolution & named-only datalist options (no raw unnamed npub flood)
const profFriend = JSON.parse(JSON.stringify(DuelCrypto.finalizeEvent({
  kind: 0,
  created_at: nowSec,
  content: JSON.stringify({ display_name: 'Red Baron', name: 'baron' }),
  tags: []
}, friendSk)));
const profStranger = JSON.parse(JSON.stringify(DuelCrypto.finalizeEvent({
  kind: 0,
  created_at: nowSec,
  content: JSON.stringify({ name: 'NotFollowed' }),
  tags: []
}, strangerSk)));
const profileMap = FriendsInvite.parseFollowProfiles(
  [profFriend, profStranger], parsedFollows.follows, DuelCrypto.verifyEvent
);
assert.equal(profileMap.get(friendPk), 'Red Baron');
assert.equal(profileMap.has(strangerPk), false, 'Unfollowed profiles ignored');

const unnamedPk = DuelCrypto.getPublicKey(DuelCrypto.generateSecretKey());
const followOpts = FriendsInvite.buildFollowOptions(
  [{ pub: unnamedPk, petname: '' }, { pub: friendPk, petname: 'Wingman' }],
  profileMap,
  DuelCrypto.npubEncode
);
assert.equal(followOpts.length, 1, 'Unnamed follows do not flood the datalist with raw npubs');
assert.equal(followOpts[0].name, 'Red Baron');
assert.equal(followOpts[0].npub, friendNpub);
assert.equal(FriendsInvite.filterFollowOptions(followOpts, 'red').length, 1);
assert.equal(FriendsInvite.filterFollowOptions(followOpts, 'nomatch').length, 0);

// 3. kind: 10050 DM relay list parsing
const dmRelaysEv = DuelCrypto.finalizeEvent({
  kind: 10050,
  created_at: nowSec,
  content: '',
  tags: [
    ['relay', 'wss://relay.damus.io'],
    ['relay', 'ws://insecure.example'],
    ['relay', 'wss://user:pass@bad.example'],
    ['relay', 'wss://nos.lol']
  ]
}, friendSk);
const dmRelays = FriendsInvite.parseDmRelays(
  JSON.parse(JSON.stringify(dmRelaysEv)), friendPk, DuelCrypto.verifyEvent
);
assert.deepEqual(dmRelays, ['wss://relay.damus.io/', 'wss://nos.lol/']);

// 4. Opt-in lobby host proof verification (anti-spoofing)
const lobbySk = DuelCrypto.generateSecretKey();
const lobbyPk = DuelCrypto.getPublicKey(lobbySk);
const otherLobbyPk = DuelCrypto.getPublicKey(DuelCrypto.generateSecretKey());
const expires = nowSec + 7200;

const hostProof = JSON.parse(JSON.stringify(DuelCrypto.finalizeEvent({
  kind: 24445,
  created_at: nowSec,
  content: 'Dogfight 44: pilot identity',
  tags: [['arena', lobbyPk], ['p', lobbyPk], ['expiration', String(expires)], ['name', 'Wingman']]
}, friendSk)));

const okProof = FriendsInvite.verifyHostProof(hostProof, lobbyPk, expires, DuelCrypto.verifyEvent, nowSec + 10);
assert.deepEqual(okProof, { pubkey: friendPk, name: 'Wingman' });

// Replaying proof onto a different lobby pubkey must fail
assert.equal(FriendsInvite.verifyHostProof(hostProof, otherLobbyPk, expires, DuelCrypto.verifyEvent, nowSec + 10), null);
// Expired proof must fail
assert.equal(FriendsInvite.verifyHostProof(hostProof, lobbyPk, expires, DuelCrypto.verifyEvent, expires + 1), null);

// 5. Lobby sorting: followed hosts at top, newest first within each group
const sorted = FriendsInvite.sortLobbyWithFollows([
  { pub: 'a', created_at: 300, hostAccount: '' },
  { pub: 'b', created_at: 100, hostAccount: friendPk },
  { pub: 'c', created_at: 200, hostAccount: strangerPk },
  { pub: 'd', created_at: 250, hostAccount: friendPk }
], parsedFollows.follows);
assert.deepEqual(sorted.map(r => [r.pub, r.followed]), [
  ['d', true],
  ['b', true],
  ['a', false],
  ['c', false]
]);

// 6. Direct NIP-17 Gift Wrap (kind: 1059 -> kind: 13 seal -> kind: 14 rumor)
async function testNip17() {
  const inviteUrl = `https://smartalb.github.io/dogfight-44/#arena=df2.${lobbyPk}.${'a'.repeat(32)}.${expires}.team.4`;
  const mockNip07Signer = {
    nip44: {
      async encrypt(recipientPub, plaintext) {
        const conv = DuelCrypto.nip44.utils.getConversationKey(senderSk, recipientPub);
        return DuelCrypto.nip44.encrypt(plaintext, conv);
      }
    },
    async signEvent(template) {
      return DuelCrypto.finalizeEvent(template, senderSk);
    }
  };

  const wrap = await FriendsInvite.createNip17Invite({
    senderPub: senderPk,
    recipientPub: friendPk,
    inviteUrl,
    mode: 'team',
    max: 4,
    signer: mockNip07Signer,
    api: DuelCrypto,
    nowSec
  });

  // Outer gift wrap uses ephemeral pubkey, kind 1059, tagged with recipient
  assert.equal(wrap.kind, 1059);
  assert.notEqual(wrap.pubkey, senderPk);
  assert.deepEqual(wrap.tags, [['p', friendPk]]);
  assert.equal(DuelCrypto.verifyEvent(JSON.parse(JSON.stringify(wrap))), true);

  // Friend unwraps outer gift wrap (kind: 1059) -> inner seal (kind: 13)
  const outerConv = DuelCrypto.nip44.utils.getConversationKey(friendSk, wrap.pubkey);
  const seal = JSON.parse(DuelCrypto.nip44.decrypt(wrap.content, outerConv));
  assert.equal(seal.kind, 13);
  assert.equal(seal.pubkey, senderPk);
  assert.equal(DuelCrypto.verifyEvent(seal), true);

  // Friend decrypts seal (kind: 13) -> rumor (kind: 14) with exact invite link
  const innerConv = DuelCrypto.nip44.utils.getConversationKey(friendSk, seal.pubkey);
  const rumor = JSON.parse(DuelCrypto.nip44.decrypt(seal.content, innerConv));
  assert.equal(rumor.kind, 14);
  assert.equal(rumor.pubkey, senderPk);
  assert.ok(rumor.content.includes(inviteUrl), 'Rumor contains exact private Arena invite URL');

  // Signer without NIP-44 fails cleanly with Error('NIP-44')
  await assert.rejects(
    FriendsInvite.createNip17Invite({
      senderPub: senderPk,
      recipientPub: friendPk,
      inviteUrl,
      signer: { signEvent: async () => ({}) },
      api: DuelCrypto,
      nowSec
    }),
    /NIP-44/
  );
}

testNip17().then(() => {
  console.log('friends-invite tests passed.');
}).catch(err => {
  console.error(err);
  process.exit(1);
});
