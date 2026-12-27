'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const RadioCore = require(path.join(root, 'js/radio.js'));

// Load bundled DuelCrypto (secp256k1 + NIP-44) in a VM context.
const cryptoCtx = { crypto: globalThis.crypto, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView, atob, btoa };
vm.runInNewContext(fs.readFileSync(path.join(root, 'js/nostr-vendor.js'), 'utf8'), cryptoCtx);
const DuelCrypto = cryptoCtx.DuelCrypto;
assert.ok(DuelCrypto && DuelCrypto.nip44, 'DuelCrypto.nip44 must be available');

// 1. Sanitization, control-char stripping, length cap
assert.equal(RadioCore.sanitizeText('  Check\x00\x07\nsix!\u202e  '), 'Check six!');
assert.equal(RadioCore.sanitizeText('   \t\r\n  '), '');
assert.equal(Array.from(RadioCore.sanitizeText('ä'.repeat(200))).length, RadioCore.MAX_LENGTH);
assert.equal(RadioCore.sanitizeText('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>'); // rendered strictly via textContent

// 2. Scope & audience availability
const ffaGuest = { arenaId: 'a1', mode: 'ffa', team: 'ffa', accountPub: '', squadPub: '' };
assert.deepEqual(RadioCore.availableScopes(ffaGuest), ['arena']);
assert.deepEqual(RadioCore.availableAudiences(ffaGuest), ['everyone']);

const teamRedClu = { arenaId: 'a1', mode: 'team', team: 'allied', accountPub: 'accA', squadPub: 'redclu', squadName: 'RedClu' };
assert.deepEqual(RadioCore.availableScopes(teamRedClu), ['arena', 'team']);
assert.deepEqual(RadioCore.availableAudiences(teamRedClu), ['everyone', 'nostr', 'squadron']);

const teamNostrOnly = { arenaId: 'a1', mode: 'team', team: 'allied', accountPub: 'accC', squadPub: '' };
assert.deepEqual(RadioCore.availableAudiences(teamNostrOnly), ['everyone', 'nostr']);

// 3. Draft isolation, rate-limit, duplicate suppression, and safe reset on revocation/team change/sign-out
let fakeNow = 10000;
const ctrl = RadioCore.createController(() => fakeNow);
ctrl.syncContext(teamRedClu);
assert.equal(ctrl.scope, 'arena');
assert.equal(ctrl.audience, 'everyone');
assert.equal(ctrl.draft, '');

ctrl.setDraft('Public hello');
ctrl.setDestination('team', 'squadron');
assert.equal(ctrl.draft, '', 'Switching to Team · Squadron must not carry over public draft');
ctrl.setDraft('Secret flank left');
ctrl.setDestination('arena', 'everyone');
assert.equal(ctrl.draft, 'Public hello', 'Public draft stays isolated');
ctrl.setDestination('team', 'squadron');
assert.equal(ctrl.draft, 'Secret flank left', 'Squadron draft restored on switch back');

// Revocation: squadPub disappears -> resets to Arena · Everyone with EMPTY draft (never leaks secret draft!)
const revoked = ctrl.syncContext({ ...teamRedClu, squadPub: '', squadName: '' });
assert.equal(revoked.reset, true);
assert.equal(ctrl.scope, 'arena');
assert.equal(ctrl.audience, 'everyone');
assert.equal(ctrl.draft, '', 'Revocation must clear composer and never transfer protected text publicly');

// Team change clears team drafts and resets if currently on Team
ctrl.syncContext(teamRedClu);
ctrl.setDestination('team', 'nostr');
ctrl.setDraft('Allied plan');
const teamChanged = ctrl.syncContext({ ...teamRedClu, team: 'axis' });
assert.equal(teamChanged.reset, true);
assert.equal(ctrl.scope, 'arena');
assert.equal(ctrl.draft, '', 'Team change must not leak team draft');

// Sign-out clears protected drafts
ctrl.syncContext(teamRedClu);
ctrl.setDestination('arena', 'nostr');
ctrl.setDraft('Nostr only draft');
const signedOut = ctrl.syncContext({ ...teamRedClu, accountPub: '', squadPub: '', squadName: '' });
assert.equal(signedOut.reset, true);
assert.equal(ctrl.audience, 'everyone');
assert.equal(ctrl.draft, '', 'Sign-out must not leak protected draft');

// Rate limit + duplicate suppression + mute
ctrl.syncContext(teamRedClu);
const first = ctrl.prepareSend('Bogey high');
assert.equal(first.ok, true);
const tooFast = ctrl.prepareSend('Another line');
assert.equal(tooFast.ok, false);
assert.equal(tooFast.error, 'rateLimit');
fakeNow += 1200;
const dup = ctrl.prepareSend('bogey high');
assert.equal(dup.ok, false);
assert.equal(dup.error, 'duplicate');
fakeNow += 5000;
const afterWindow = ctrl.prepareSend('Bogey high');
assert.equal(afterWindow.ok, true);

// Quick radio presets
fakeNow += 1200;
const quick = ctrl.prepareSend('', 1);
assert.equal(quick.ok, true);
assert.equal(quick.envelope.preset, 1);
assert.equal(quick.envelope.text, '');

// Mute hides existing and blocks future messages from that sender
const recv1 = ctrl.receive({
  id: 'm1', arena: 'a1', senderId: 5, senderKey: 'peer:5', callsign: 'Troll',
  side: 'allied', scope: 'arena', audience: 'everyone', text: 'spam'
});
assert.ok(recv1);
assert.equal(ctrl.visibleMessages().length, 1);
ctrl.mute('peer:5');
assert.equal(ctrl.visibleMessages().length, 0);
fakeNow += 1500;
assert.equal(ctrl.receive({
  id: 'm2', arena: 'a1', senderId: 5, senderKey: 'peer:5', callsign: 'Troll',
  side: 'allied', scope: 'arena', audience: 'everyone', text: 'more spam'
}), null);

ctrl.mute('account-key', 'Pilot');
ctrl.syncContext(null);
ctrl.syncContext({ ...teamRedClu, arenaId: 'other' });
assert.equal(ctrl.isMuted('peer:5'), false, 'guest slots are arena-local');
assert.equal(ctrl.isMuted('account-key'), true);
ctrl.unmute('account-key');
assert.equal(ctrl.mutedPilots.length, 0);

// Exercise the actual arena send path with isolated channel doubles.
{
  const peer = { plane: {}, team: 'allied', combat: { readyState: 'open', bufferedAmount: 65537 } };
  const room = { ready: true, isHost: true, host: 'other', mode: 'team', team: 'allied', peers: new Map([[1, peer]]) };
  const echoes = [];
  const source = fs.readFileSync(path.join(root, 'js/arena.js'), 'utf8');
  const dispatch = vm.runInNewContext(source.replace('let session = null;', 'let session = room;') + ';arenaFlight.sendChat', {
    document: { getElementById() {} }, window: { addEventListener() {} }, playerPlane: { callsign: 'Test' },
    room, RadioCore, arenaRadio: { receive: msg => echoes.push(msg) }
  });
  ctrl.setDraft('Try again');
  const send = () => ctrl.prepareSend(ctrl.draft, null, dispatch);
  room.peers.clear();
  assert.equal(send().error, 'noRecipients');
  room.peers.set(1, peer);
  assert.equal(send().error, 'offline', 'buffer full');
  peer.combat.bufferedAmount = 0;
  peer.combat.readyState = 'closed';
  assert.equal(send().error, 'offline');
  peer.combat.readyState = 'open';
  peer.combat.send = () => false;
  assert.equal(send().error, 'offline', 'relay rejected handoff');
  peer.combat.send = () => { throw Error('closed'); };
  assert.equal(send().error, 'offline', 'RTC send threw');
  assert.equal(ctrl.draft, 'Try again');
  assert.equal(echoes.length, 0);
  room.peers.set(2, { plane: {}, combat: { readyState: 'open', send() {} } });
  assert.equal(send().partial, true, 'one successful RTC handoff');
  assert.equal(ctrl.draft, '');
  assert.equal(echoes.length, 1);
}

// 4. End-to-end mixed-identity arena simulation over BOTH WebRTC-style and Nostr-data-style combat channels
function makePilot(id, name, team, verified, squad) {
  const secretKey = DuelCrypto.generateSecretKey();
  const pub = DuelCrypto.getPublicKey(secretKey);
  const accountPub = verified ? DuelCrypto.getPublicKey(DuelCrypto.generateSecretKey()) : '';
  return { id, name, team, verified, pub, secretKey, accountPub, squad };
}

for (const transport of ['webrtc', 'nostr-data']) {
  const host = makePilot(0, 'GuestHost', 'allied', false, '');       // Unauthorized guest host!
  const redA = makePilot(1, 'RedClu_A', 'allied', true, 'redclu');   // Signed-in RedClu (Allied)
  const redB = makePilot(2, 'RedClu_B', 'allied', true, 'redclu');   // Signed-in RedClu (Allied)
  const nostrC = makePilot(3, 'Ace_C', 'allied', true, '');          // Signed-in non-RedClu (Allied)
  const redD = makePilot(4, 'RedClu_D', 'axis', true, 'redclu');     // Signed-in RedClu (OPPOSING Axis!)
  const guestE = makePilot(5, 'Guest_E', 'allied', false, '');       // Unverified guest (Allied)

  const pilots = [host, redA, redB, nostrC, redD, guestE];
  const arenaId = host.pub;
  const squadMap = new Map(pilots.filter(p => p.accountPub).map(p => [p.accountPub, p.squad]));
  const getSquad = acc => squadMap.get(acc) || '';

  const inbox = new Map(pilots.map(p => [p.id, []]));
  const hostSeenRaw = [];

  // Simulate host-star combat channel routing (identical semantics on WebRTC and Nostr data plane)
  function hostRelay(fromId, pkt) {
    hostSeenRaw.push({ transport, fromId, pkt });
    const [type] = pkt;
    const sender = pilots[fromId];
    if (type === 'chat') {
      const [, scope, text] = pkt;
      for (const p of pilots) {
        if (p.id === fromId) continue;
        if (scope === 'team' && p.team !== sender.team) continue;
        inbox.get(p.id).push({ from: fromId, scope, audience: 'everyone', text });
      }
      return;
    }
    if (type === 'chatx') {
      const [, targetId, cipher] = pkt;
      // Guest host tries to decrypt every relayed ciphertext — must ALWAYS fail!
      const leaked = RadioCore.decryptProtected(DuelCrypto.nip44, host.secretKey, sender.pub, cipher);
      assert.equal(leaked, null, `Guest host must NEVER decrypt protected plaintext (${transport})`);
      if (targetId === 0) return; // unauthorized guest host drops
      const target = pilots[targetId];
      if (!target || !target.verified) return;
      const inner = RadioCore.decryptProtected(DuelCrypto.nip44, target.secretKey, sender.pub, cipher);
      if (!inner || inner.arena !== arenaId) return;
      if (inner.scope === 'team' && (inner.team !== target.team || sender.team !== target.team)) return;
      if (inner.audience === 'squadron') {
        const mySq = getSquad(target.accountPub);
        const sSq = getSquad(sender.accountPub);
        if (!mySq || !sSq || mySq !== inner.squad || sSq !== inner.squad) return;
      }
      inbox.get(target.id).push({ from: fromId, scope: inner.scope, audience: inner.audience, text: inner.text });
    }
  }

  function sendProtected(sender, scope, audience, text) {
    const ctx = { arenaId, mode: 'team', team: sender.team, accountPub: sender.accountPub, squadPub: getSquad(sender.accountPub) };
    const peerList = pilots.filter(p => p.id !== sender.id).map(p => ({
      id: p.id, active: true, team: p.team, verified: p.verified, pub: p.pub, accountPub: p.accountPub
    }));
    const targets = RadioCore.eligiblePeers(ctx, peerList, scope, audience, getSquad);
    const inner = {
      v: 1, arena: arenaId, scope, audience,
      team: scope === 'team' ? sender.team : 'ffa',
      squad: audience === 'squadron' ? ctx.squadPub : '',
      id: `${transport}-${scope}-${audience}-${Math.random()}`,
      text, preset: null
    };
    for (const t of targets) {
      const cipher = RadioCore.encryptProtected(DuelCrypto.nip44, sender.secretKey, t.pub, inner);
      hostRelay(sender.id, ['chatx', t.id, cipher]);
    }
  }

  // Case A: Guest E greets in Arena · Everyone, signed-in RedClu A replies in Arena · Everyone
  hostRelay(guestE.id, ['chat', 'arena', 'GL HF!']);
  assert.ok(inbox.get(redA.id).some(m => m.from === guestE.id && m.text === 'GL HF!'));
  hostRelay(redA.id, ['chat', 'arena', 'Welcome aboard!']);
  assert.ok(inbox.get(guestE.id).some(m => m.from === redA.id && m.text === 'Welcome aboard!'));

  // Case B: RedClu A sends Team · Nostr -> reaches ONLY signed-in Allied teammates (redB, nostrC)
  sendProtected(redA, 'team', 'nostr', 'Climb to 3000m');
  assert.ok(inbox.get(redB.id).some(m => m.audience === 'nostr' && m.text === 'Climb to 3000m'));
  assert.ok(inbox.get(nostrC.id).some(m => m.audience === 'nostr' && m.text === 'Climb to 3000m'));
  assert.equal(inbox.get(host.id).some(m => m.text === 'Climb to 3000m'), false, 'Guest host must not receive Team · Nostr');
  assert.equal(inbox.get(guestE.id).some(m => m.text === 'Climb to 3000m'), false, 'Guest teammate must not receive Team · Nostr');
  assert.equal(inbox.get(redD.id).some(m => m.text === 'Climb to 3000m'), false, 'Opposing Axis pilot must not receive Allied Team · Nostr');

  // Case C: RedClu A sends Team · Squadron -> reaches ONLY confirmed RedClu Allied teammate (redB), NEVER opposing RedClu D or non-squad C
  sendProtected(redA, 'team', 'squadron', 'RedClu scissors now');
  assert.ok(inbox.get(redB.id).some(m => m.audience === 'squadron' && m.text === 'RedClu scissors now'));
  assert.equal(inbox.get(nostrC.id).some(m => m.text === 'RedClu scissors now'), false, 'Non-RedClu teammate must not receive Team · Squadron');
  assert.equal(inbox.get(redD.id).some(m => m.text === 'RedClu scissors now'), false, 'Opposing RedClu pilot must NEVER receive Allied Team · Squadron');
  assert.equal(inbox.get(host.id).some(m => m.text === 'RedClu scissors now'), false, 'Guest host must not receive Team · Squadron');
  assert.equal(inbox.get(guestE.id).some(m => m.text === 'RedClu scissors now'), false, 'Guest must not receive Team · Squadron');

  // Verify raw frames seen by host NEVER contained protected plaintext strings
  const rawBlob = JSON.stringify(hostSeenRaw);
  assert.equal(rawBlob.includes('Climb to 3000m'), false, 'Host wire traffic must not contain Team · Nostr plaintext');
  assert.equal(rawBlob.includes('RedClu scissors now'), false, 'Host wire traffic must not contain Team · Squadron plaintext');

  // Case D: Revocation stops future delivery to redB immediately
  squadMap.set(redB.accountPub, '');
  sendProtected(redA, 'team', 'squadron', 'After revocation');
  assert.equal(inbox.get(redB.id).some(m => m.text === 'After revocation'), false, 'Revoked member must not receive Squadron messages');
}

console.log('PASS: arena radio rules, draft isolation, rate limits, mute, presets, and E2E protected delivery (WebRTC & Nostr)');
