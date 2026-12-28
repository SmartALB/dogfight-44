'use strict';

// Deterministic tests for Nostr Hangar Radio / "Ready Room" (#35):
// event validation, anti-spam caps, private-invite guard, guest read-only mode,
// mute/unmute, draft clearing on sign-out, and zero-network-in-solo lifecycle.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const ReadyRoomCore = require(path.join(root, 'js/ready-room.js'));

const DuelCrypto = vm.runInThisContext(
  `(() => {\n${fs.readFileSync(path.join(root, 'js/nostr-vendor.js'), 'utf8')}\nreturn DuelCrypto;\n})()`
);
assert.ok(DuelCrypto && DuelCrypto.finalizeEvent && DuelCrypto.verifyEvent, 'DuelCrypto must be available');

// 1. Sanitization & private-invite guard
assert.equal(ReadyRoomCore.sanitizeText('  Spitfire\x00\x07\n1v1?\u202e  '), 'Spitfire 1v1?');
assert.equal(Array.from(ReadyRoomCore.sanitizeText('ö'.repeat(200))).length, ReadyRoomCore.MAX_LENGTH);
assert.equal(ReadyRoomCore.sanitizeName('RedClu_Ace Pilot!'), 'Ace Pilot');
const privLink = `Join https://smartalb.github.io/dogfight-44/#arena=df2.${'a'.repeat(64)}.${'b'.repeat(32)}.1800007200.ffa.4`;
assert.equal(ReadyRoomCore.containsPrivateInvite(privLink), true);
assert.equal(ReadyRoomCore.containsPrivateInvite('Anyone up for a 1v1?'), false);

// 2. Signed kind: 42 event validation
const nowSec = 1_800_000_000;
const sk1 = DuelCrypto.generateSecretKey();
const pk1 = DuelCrypto.getPublicKey(sk1);
const arenaPub = 'c'.repeat(64);

const tpl = ReadyRoomCore.buildTemplate({
  text: 'Opening a 4-pilot Team Arena now!',
  name: 'SpitfireAce',
  arenaPub,
  nowSec
});
assert.equal(tpl.kind, 42);
const signed = DuelCrypto.finalizeEvent({ ...tpl, created_at: nowSec }, sk1);
const parsed = ReadyRoomCore.parseEvent(signed, DuelCrypto.verifyEvent, nowSec + 5);
assert.ok(parsed);
assert.equal(parsed.pubkey, pk1);
assert.equal(parsed.name, 'SpitfireAce');
assert.equal(parsed.arena, arenaPub);
assert.equal(parsed.text, 'Opening a 4-pilot Team Arena now!');

// Tampered signature rejected (JSON round-trip strips nostr-tools verifiedSymbol cache)
const tampered = { ...JSON.parse(JSON.stringify(signed)), content: 'Tampered text' };
assert.equal(ReadyRoomCore.parseEvent(tampered, DuelCrypto.verifyEvent, nowSec + 5), null);

// Expired (> 30 min) rejected
assert.equal(ReadyRoomCore.parseEvent(signed, DuelCrypto.verifyEvent, nowSec + 1801), null);

// Future-dated (> +60s) rejected
const futureEv = DuelCrypto.finalizeEvent({ ...tpl, created_at: nowSec + 120 }, sk1);
assert.equal(ReadyRoomCore.parseEvent(futureEv, DuelCrypto.verifyEvent, nowSec), null);

// Wrong kind or missing tag rejected
const wrongKind = DuelCrypto.finalizeEvent({ ...tpl, kind: 1, created_at: nowSec }, sk1);
assert.equal(ReadyRoomCore.parseEvent(wrongKind, DuelCrypto.verifyEvent, nowSec), null);
const noTag = DuelCrypto.finalizeEvent({ kind: 42, content: 'hello', tags: [], created_at: nowSec }, sk1);
assert.equal(ReadyRoomCore.parseEvent(noTag, DuelCrypto.verifyEvent, nowSec), null);

// Event containing private invite link rejected
const leakEv = DuelCrypto.finalizeEvent({
  kind: 42, content: privLink,
  tags: [['t', ReadyRoomCore.TAG], ['expiration', String(nowSec + 1800)]],
  created_at: nowSec
}, sk1);
assert.equal(ReadyRoomCore.parseEvent(leakEv, DuelCrypto.verifyEvent, nowSec), null);

// 3. Store: guest read-only, signed-in send rules, mute, spam cap, expiry prune
let fakeNowMs = nowSec * 1000;
const store = ReadyRoomCore.createStore(() => fakeNowMs);

// Guest cannot post
assert.deepEqual(store.prepareSend('Hello'), { ok: false, error: 'signInRequired' });
// Guest can still read
assert.equal(store.ingest(parsed, false), true);
assert.equal(store.visibleMessages().length, 1);

// Sign in
const sk2 = DuelCrypto.generateSecretKey();
const pk2 = DuelCrypto.getPublicKey(sk2);
assert.equal(store.syncAccount(pk2), true);
store.setDraft('Draft text');
assert.equal(store.draft, 'Draft text');

// Private invite blocked on send
assert.deepEqual(store.prepareSend(privLink), { ok: false, error: 'privateLink' });

// Valid send, cooldown, duplicate suppression
const prep = store.prepareSend('Ready for 1v1?', arenaPub);
assert.equal(prep.ok, true);
store.commitSend(prep.text, prep.arenaPub);
assert.equal(store.draft, '');
assert.deepEqual(store.prepareSend('Too fast'), { ok: false, error: 'rateLimit' });
fakeNowMs += ReadyRoomCore.SEND_COOLDOWN_MS + 100;
assert.deepEqual(store.prepareSend('ready for 1v1?', arenaPub), { ok: false, error: 'duplicate' });
fakeNowMs += ReadyRoomCore.DUPLICATE_WINDOW_MS;
assert.equal(store.prepareSend('Ready for 1v1?', arenaPub).ok, true);

// Sign-out clears draft
store.setDraft('Unsent secret');
assert.equal(store.syncAccount(''), true);
assert.equal(store.draft, '');

// Per-pubkey cap (MAX_PER_PUB = 6) prevents flooding all 30 slots
for (let i = 0; i < 10; i++) {
  const ev = DuelCrypto.finalizeEvent({
    ...ReadyRoomCore.buildTemplate({ text: `Msg ${i}`, nowSec: Math.floor(fakeNowMs / 1000) + i }),
    created_at: Math.floor(fakeNowMs / 1000) + i
  }, sk1);
  const p = ReadyRoomCore.parseEvent(ev, DuelCrypto.verifyEvent, Math.floor(fakeNowMs / 1000) + i);
  store.ingest(p, false);
}
assert.equal(store.visibleMessages().filter(m => m.pubkey === pk1).length, ReadyRoomCore.MAX_PER_PUB);

// Mute hides existing and blocks future messages from pk1
assert.equal(store.mute(pk1, 'SpitfireAce'), true);
assert.equal(store.visibleMessages().filter(m => m.pubkey === pk1).length, 0);
const blockedEv = DuelCrypto.finalizeEvent({
  ...ReadyRoomCore.buildTemplate({ text: 'Still talking', nowSec: Math.floor(fakeNowMs / 1000) + 20 }),
  created_at: Math.floor(fakeNowMs / 1000) + 20
}, sk1);
assert.equal(store.ingest(ReadyRoomCore.parseEvent(blockedEv, DuelCrypto.verifyEvent, Math.floor(fakeNowMs / 1000) + 20), false), false);
assert.equal(store.unmute(pk1), true);
assert.equal(store.mutedPilots.length, 0);

// 4. Browser lifecycle test: zero WebSockets in solo play or when collapsed
function runBrowserLifecycleTest() {
  const sockets = [];
  const elements = new Map();
  const listeners = new Map();

  function makeEl(id) {
    const el = {
      id, hidden: false, open: false, disabled: false, value: '', textContent: '',
      className: '', title: '', placeholder: '', scrollTop: 0, scrollHeight: 0,
      children: [], options: [], _listeners: new Map(),
      addEventListener(type, fn) {
        if (!this._listeners.has(type)) this._listeners.set(type, []);
        this._listeners.get(type).push(fn);
      },
      dispatch(type, ev = {}) {
        for (const fn of this._listeners.get(type) || []) fn(ev);
      },
      append(...nodes) { this.children.push(...nodes); },
      appendChild(n) { this.children.push(n); return n; },
      replaceChildren(...nodes) { this.children = [...nodes]; },
      add(opt) { this.options.push(opt); }
    };
    if (id) elements.set(id, el);
    return el;
  }

  for (const id of [
    'ready-room', 'ready-room-title', 'ready-room-status', 'ready-room-dest',
    'ready-room-public-hint', 'ready-room-list', 'ready-room-muted',
    'ready-room-guest', 'ready-room-guest-msg', 'ready-room-login',
    'ready-room-composer', 'ready-room-arena', 'ready-room-input',
    'ready-room-send', 'ready-room-note'
  ]) makeEl(id);

  class MockWS {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    constructor(url) {
      this.url = url;
      this.readyState = MockWS.OPEN;
      this.sent = [];
      sockets.push(this);
    }
    send(data) { this.sent.push(data); }
    close() { this.readyState = MockWS.CLOSED; }
  }

  let joinedPub = null;
  const ctx = {
    crypto, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView, atob, btoa, Date,
    Option: function(text, value) { return { text, value }; },
    WebSocket: MockWS,
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
    location: { protocol: 'https:' },
    window: {
      isSecureContext: true,
      WebSocket: MockWS,
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      }
    },
    document: {
      getElementById: id => elements.get(id) || null,
      createElement: () => makeEl('')
    },
    pilotID: { pub: '', rawName: '', shortNpub: p => p.slice(0, 10) },
    squadrons: { label: (_p, name) => name },
    nostrArena: {
      getLobbyRooms: () => [{ pub: arenaPub, name: 'Channel Clash', players: 2, max: 4 }],
      joinPublicRoom: pub => { joinedPub = pub; return true; }
    }
  };
  ctx.globalThis = ctx;

  const vendorSrc = fs.readFileSync(path.join(root, 'js/nostr-vendor.js'), 'utf8');
  const src = fs.readFileSync(path.join(root, 'js/ready-room.js'), 'utf8');
  vm.runInNewContext(vendorSrc + '\nwindow.DuelCrypto = DuelCrypto;\n' + src + '\nthis.__readyRoom = readyRoom;', ctx);
  const rr = ctx.__readyRoom;

  // Solo play -> 0 sockets
  rr.sync(false);
  assert.equal(sockets.length, 0, 'No WebSockets in solo play');

  // Multiplayer panel visible, Ready Room collapsed -> still 0 sockets
  rr.sync(true);
  assert.equal(sockets.length, 0, 'No WebSockets while Ready Room is collapsed');
  assert.equal(elements.get('ready-room-guest').hidden, false, 'Guest sees read-only notice');
  assert.equal(elements.get('ready-room-composer').hidden, true, 'Guest composer stays hidden');

  // Open Ready Room -> connects to relays
  const details = elements.get('ready-room');
  details.open = true;
  details.dispatch('toggle');
  assert.equal(sockets.length, 2, 'Connects to both lobby relays when opened');
  sockets[0].onopen();
  assert.ok(sockets[0].sent[0].includes('df44-lounge'), 'Sends REQ for dogfight44-lounge');

  // Receive signed event with live arena link
  const liveEv = DuelCrypto.finalizeEvent({
    ...ReadyRoomCore.buildTemplate({ text: 'Join my room!', name: 'Ace', arenaPub, nowSec: Math.floor(Date.now() / 1000) }),
    created_at: Math.floor(Date.now() / 1000)
  }, sk1);
  sockets[0].onmessage({ data: JSON.stringify(['EVENT', 'df44-lounge', liveEv]) });

  const listChildren = elements.get('ready-room-list').children;
  assert.equal(listChildren.length, 1, 'Rendered 1 message');
  const joinBtn = listChildren[0].children.find(c => c.className === 'rr-join-arena');
  assert.ok(joinBtn, 'Live public arena quick-link button rendered');
  joinBtn.onclick();
  assert.equal(joinedPub, arenaPub, 'Clicking quick-link joins the public arena');

  // Leaving multiplayer closes all sockets
  rr.sync(false);
  assert.ok(sockets.every(ws => ws.readyState === MockWS.CLOSED), 'All sockets closed on leaving multiplayer');
}

runBrowserLifecycleTest();
console.log('ready-room tests passed.');
