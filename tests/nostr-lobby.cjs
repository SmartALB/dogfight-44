'use strict';

// Deterministic tests for public Nostr arenas, shared WebRTC/Nostr lobby,
// automatic relay selection, anti-spam / manipulated announcement rejection,
// automatic expiry pruning, and Amber/NIP-07 proof expiry alignment.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const nostrSrc = ['nostr-vendor', 'nostr', 'nostr-data'].map(name =>
  fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8')).join('\n');

function createHarness() {
  let nowMs = 1_800_000_000_000;
  const intervals = [];
  const sockets = [];
  const elements = new Map();

  function makeEl(id, extra = {}) {
    const el = {
      id, value: '', checked: false, disabled: false, hidden: false, readOnly: false,
      textContent: '', innerHTML: '', className: '', title: '', options: [], children: [],
      attrs: new Map(), parentNode: null,
      add(opt) { this.options.push(opt); },
      append(...nodes) { for (const n of nodes) { n.parentNode = this; this.children.push(n); } },
      appendChild(n) { n.parentNode = this; this.children.push(n); return n; },
      setAttribute(k, v) { this.attrs.set(k, String(v)); },
      getAttribute(k) { return this.attrs.get(k); },
      querySelector(sel) {
        if (sel === '.arena-lobby-empty') return this.children.find(c => c.className === 'arena-lobby-empty') || null;
        return null;
      },
      querySelectorAll(sel) {
        if (sel === '.arena-join-btn') {
          const out = [];
          for (const row of this.children) {
            for (const c of row.children || []) if (c.className?.includes('arena-join-btn')) out.push(c);
          }
          return out;
        }
        return [];
      },
      addEventListener() {},
      dispatchEvent() {},
      focus() {},
      select() {},
      click() { this.onclick?.(); },
      classList: { toggle() {}, remove() {} },
      ...extra
    };
    if (id) elements.set(id, el);
    return el;
  }

  for (const id of [
    'opt-mode', 'arena-panel', 'arena-link', 'arena-copy', 'arena-message',
    'arena-lobby-list', 'arena-public', 'arena-connection', 'arena-endpoint',
    'arena-preset', 'arena-address', 'arena-data-test', 'arena-data-result',
    'turn-password', 'arena-test', 'arena-test-result', 'arena-ip-test',
    'arena-ip-result', 'btn-launch', 'arena-invite', 'arena-data', 'arena-advanced',
    'arena-relay-test', 'arena-roles', 'arena-transport', 'arena-preset-label',
    'arena-data-hint', 'arena-unavailable', 'arena-data-wait', 'arena-public-option',
    'mission-brief', 'arena-summary', 'arena-host', 'arena-join', 'arena-settings',
    'arena-private', 'arena-public-hint', 'arena-guest', 'arena-diagnostics',
    'arena-ip-check', 'arena-turn', 'arena-direct-note', 'arena-relay-note',
    'arena-name', 'arena-mode', 'arena-max', 'arena-create', 'arena-refresh', 'arena-back',
    'turn-url', 'turn-user'
  ]) makeEl(id);

  elements.get('arena-connection').value = 'direct';
  elements.get('arena-connection').options = [
    { value: 'direct', disabled: false },
    { value: 'nostr', disabled: false },
    { value: 'relay', disabled: false }
  ];
  elements.get('arena-panel').hidden = true;
  elements.get('arena-name').value = 'Test Arena';
  elements.get('arena-mode').value = 'ffa';
  elements.get('arena-max').value = '4';

  const privacyNote = makeEl('');

  class MockWebSocket {
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    constructor(url) {
      this.url = url;
      this.readyState = 1;
      this.bufferedAmount = 0;
      this.sent = [];
      sockets.push(this);
    }
    send(data) { this.sent.push(data); }
    close() { this.readyState = 3; }
  }

  const realDate = Date;
  class FakeDate extends realDate {
    constructor(...args) { super(...(args.length ? args : [nowMs])); }
    static now() { return nowMs; }
  }

  const ctx = {
    crypto, TextEncoder, TextDecoder, URL, Date: FakeDate,
    Option: function(text, value) { return { text, value }; },
    Event: function(type) { this.type = type; },
    WebSocket: MockWebSocket,
    performance: { now: () => nowMs },
    setInterval(fn, ms) { const entry = { fn, ms, active: true }; intervals.push(entry); return entry; },
    clearInterval(entry) { if (entry) entry.active = false; },
    setTimeout() { return 1; },
    clearTimeout() {},
    requestAnimationFrame(fn) { fn(); },
    queueMicrotask,
    localStorage: { getItem() { return null; }, setItem() {} },
    history: { replaceState() {} },
    location: { protocol: 'https:', origin: 'https://example.test', pathname: '/', search: '', hash: '' },
    pilotID: { resume() {}, checking: null, selected: false, sign: async () => null },
    L: () => ({
      modeArena: 'Arena', modeFfa: 'FFA', btnLaunch: 'Launch',
      hangar: {
        inviteTeam: 'Team', arenaMax: 'Max', arenaJoin: 'Join',
        dataCustom: 'Custom', dataInviteHint: 'Hint', dataHint: 'Hint',
        noWebRTC: 'No WebRTC'
      },
      arena: { lobbyEmpty: 'Empty', join: 'Join', lobbySelected: 'Selected', invalid: 'Invalid' },
      invite: { invalid: 'Invalid' },
      networkStatus: {}
    }),
    document: {
      getElementById: id => elements.get(id) || null,
      querySelector: sel => sel === '[data-hangar-text="nostrPrivacy"]' ? privacyNote : null,
      createElement: () => makeEl('')
    }
  };
  ctx.window = {
    isSecureContext: true,
    WebSocket: MockWebSocket,
    RTCPeerConnection: function() {},
    addEventListener() {},
    confirm: () => true
  };
  ctx.window.DuelCrypto = null;

  const exported = vm.runInNewContext(
    `window.DuelCrypto = null;\n` +
    fs.readFileSync(path.join(__dirname, '../js/nostr-vendor.js'), 'utf8') +
    `\nwindow.DuelCrypto = DuelCrypto;\n` +
    fs.readFileSync(path.join(__dirname, '../js/nostr.js'), 'utf8') +
    `\n` +
    fs.readFileSync(path.join(__dirname, '../js/nostr-data.js'), 'utf8') +
    `\n;({ DuelCrypto, nostrArena, nostrData, parse: s => JSON.parse(s), signEvent: (tpl, key) => DuelCrypto.finalizeEvent(JSON.parse(JSON.stringify(tpl)), key) })`,
    ctx
  );

  return {
    ...exported, elements, sockets, intervals, ctx,
    nowSec: () => Math.floor(nowMs / 1000),
    advance(sec) { nowMs += sec * 1000; },
    runPrune() { for (const i of intervals) if (i.active) i.fn(); }
  };
}

// 1. Public Nostr announcement creation, validation, and shared lobby with WebRTC
{
  const h = createHarness();
  const { DuelCrypto, nostrArena, elements, sockets } = h;
  const hostKey = DuelCrypto.generateSecretKey();
  const hostPub = DuelCrypto.getPublicKey(hostKey);
  const expires = h.nowSec() + 3600;
  const room = {
    pub: hostPub, key: hostKey, host: hostPub, secret: '', expires,
    mode: 'team', max: 6, name: 'Public Nostr', isPublic: true, data: true, preset: 'oa'
  };

  const announcer = nostrArena.announce(room);
  assert.ok(announcer, 'announce should return controller for preset public Nostr room');
  assert.equal(sockets.length, 3, 'should connect to all 3 lobby relays');
  sockets[0].onopen();
  assert.equal(sockets[0].sent.length, 1);
  const [op, nostrEvent] = h.parse(sockets[0].sent[0]);
  assert.equal(op, 'EVENT');
  assert.equal(nostrEvent.kind, 30078);
  const parsedNostr = nostrArena.parseLobbyEvent(nostrEvent, h.nowSec());
  assert.ok(parsedNostr, 'valid Nostr lobby event must parse');
  assert.equal(parsedNostr.data, true);
  assert.equal(parsedNostr.relay, 'oa');
  assert.equal(parsedNostr.expires, expires);
  assert.equal(parsedNostr.mode, 'team');

  // Verify WebRTC room also appears alongside Nostr room in shared lobby
  const rtcKey = DuelCrypto.generateSecretKey();
  const rtcPub = DuelCrypto.getPublicKey(rtcKey);
  const rtcEvent = h.signEvent({
    kind: 30078,
    created_at: h.nowSec(),
    content: JSON.stringify({
      v: 1, transport: 'webrtc', name: 'WebRTC Room', mode: 'ffa',
      players: 1, max: 4, open: true, expires: h.nowSec() + 1800
    }),
    tags: [['d', rtcPub], ['t', 'dogfight44-arena'], ['expiration', String(h.nowSec() + 90)]]
  }, rtcKey);

  let latest = [];
  const beforeCount = sockets.length;
  const browser = nostrArena.browse(list => { latest = list; });
  const browseSock = sockets[beforeCount];
  browseSock.onmessage({ data: JSON.stringify(['EVENT', 'df44-lobby', nostrEvent]) });
  browseSock.onmessage({ data: JSON.stringify(['EVENT', 'df44-lobby', rtcEvent]) });
  assert.equal(latest.length, 2, 'shared lobby must list both WebRTC and Nostr rooms');
  assert.ok(latest.some(r => r.pub === hostPub && r.data === true && r.relay === 'oa'));
  assert.ok(latest.some(r => r.pub === rtcPub && r.data === false && r.relay === ''));

  // Automatic relay selection when joining the public Nostr room
  elements.get('arena-connection').value = 'direct';
  nostrArena.selectPublicRoom(parsedNostr);
  assert.equal(elements.get('arena-connection').value, 'nostr');
  assert.equal(elements.get('arena-preset').value, 'oa');
  assert.equal(elements.get('arena-endpoint').value, 'wss://relay.openagents.com');
  assert.equal(elements.get('arena-endpoint').readOnly, true);
  const taken = nostrArena.take();
  assert.ok(taken);
  assert.equal(taken.dataUrl, 'wss://relay.openagents.com/');
  assert.equal(taken.expires, expires, 'guest room must preserve host expires for Amber/NIP-07 proof verification');
  assert.equal(taken.secret, '');
  assert.equal(taken.isPublic, true);

  // Closing announcer sends open: false event and removes arena from lobby
  announcer.close();
  const [, closeEvent] = JSON.parse(sockets[0].sent.at(-1));
  browseSock.onmessage({ data: JSON.stringify(['EVENT', 'df44-lobby', closeEvent]) });
  assert.equal(latest.length, 1, 'closed Nostr arena must be removed from lobby');
  assert.equal(latest[0].pub, rtcPub);

  // Automatic expiration removes stale/expired arenas
  h.advance(125);
  h.runPrune();
  assert.equal(latest.length, 0, 'expired arenas must be automatically pruned');
  browser.close();
}

// 2. Protection against manipulated arena announcements and spam
{
  const h = createHarness();
  const { DuelCrypto, nostrArena, sockets } = h;
  const key = DuelCrypto.generateSecretKey();
  const pub = DuelCrypto.getPublicKey(key);
  const otherPub = DuelCrypto.getPublicKey(DuelCrypto.generateSecretKey());
  const now = h.nowSec();

  const sign = (content, tags = [['d', pub], ['t', 'dogfight44-arena'], ['expiration', String(now + 90)]], created_at = now) =>
    h.signEvent({ kind: 30078, created_at, content: JSON.stringify(content), tags }, key);

  // Arbitrary/unknown relay URL or preset ID must be rejected
  assert.equal(nostrArena.parseLobbyEvent(sign({
    v: 2, transport: 'nostr', relay: 'wss://evil.example', name: 'Bad', mode: 'ffa', players: 1, max: 4, open: true, expires: now + 600
  }), now), null, 'arbitrary relay URL must be rejected');
  assert.equal(nostrArena.parseLobbyEvent(sign({
    v: 2, transport: 'nostr', relay: 'unknown', name: 'Bad', mode: 'ffa', players: 1, max: 4, open: true, expires: now + 600
  }), now), null, 'unknown preset must be rejected');

  // Spoofed d-tag (trying to overwrite another host's room) must be rejected
  assert.equal(nostrArena.parseLobbyEvent(sign(
    { v: 2, transport: 'nostr', relay: 'oa', name: 'Spoof', mode: 'ffa', players: 1, max: 4, open: true, expires: now + 600 },
    [['d', otherPub], ['t', 'dogfight44-arena']]
  ), now), null, 'spoofed d-tag must be rejected');

  // Manipulated player count > max must be rejected
  assert.equal(nostrArena.parseLobbyEvent(sign({
    v: 2, transport: 'nostr', relay: 'oa', name: 'Over', mode: 'ffa', players: 5, max: 2, open: true, expires: now + 600
  }), now), null, 'players > max must be rejected');

  // Missing expires on v2 Nostr announcement must be rejected
  assert.equal(nostrArena.parseLobbyEvent(sign({
    v: 2, transport: 'nostr', relay: 'oa', name: 'NoExp', mode: 'ffa', players: 1, max: 4, open: true
  }), now), null, 'v2 without expires must be rejected');

  // Already expired open arena must be rejected
  assert.equal(nostrArena.parseLobbyEvent(sign({
    v: 2, transport: 'nostr', relay: 'oa', name: 'Old', mode: 'ffa', players: 1, max: 4, open: true, expires: now - 10
  }), now), null, 'expired open arena must be rejected');

  // Tampered signature must be rejected
  const valid = sign({
    v: 2, transport: 'nostr', relay: 'oa', name: 'Good', mode: 'ffa', players: 1, max: 4, open: true, expires: now + 600
  });
  const tampered = h.parse(JSON.stringify({ ...valid, content: valid.content.replace('Good', 'Evil') }));
  assert.equal(nostrArena.parseLobbyEvent(tampered, now), null, 'tampered event must be rejected');

  // Per-pubkey spam flooding is rate-limited in browse()
  let updates = 0;
  const idx = sockets.length;
  const browser = nostrArena.browse(() => { updates++; });
  const ws = sockets[idx];
  for (let i = 0; i < 10; i++) {
    const ev = sign(
      { v: 2, transport: 'nostr', relay: 'oa', name: `Spam ${i}`, mode: 'ffa', players: 1, max: 4, open: true, expires: now + 600 },
      [['d', pub], ['t', 'dogfight44-arena']],
      now - 10 + i
    );
    ws.onmessage({ data: JSON.stringify(['EVENT', 'df44-lobby', ev]) });
  }
  assert.ok(updates <= 4, `expected per-pubkey rate limit <= 4, got ${updates}`);
  browser.close();
}

// 3. Unknown-sender flood cannot starve connected peers in nostrData
{
  const h = createHarness();
  const { DuelCrypto, nostrData, sockets } = h;
  const hostKey = DuelCrypto.generateSecretKey();
  const hostPub = DuelCrypto.getPublicKey(hostKey);
  const guestKey = DuelCrypto.generateSecretKey();
  const guestPub = DuelCrypto.getPublicKey(guestKey);
  const shared = DuelCrypto.nip44.utils.getConversationKey(guestKey, hostPub);

  let acceptedLink = null;
  const received = [];
  const transport = nostrData(
    { key: hostKey, pub: hostPub, host: hostPub, secret: '', max: 4, dataUrl: 'ws://localhost', expires: h.nowSec() + 600 },
    () => {},
    (_, link) => {
      acceptedLink = link;
      link.combat.onmessage = ({ data }) => received.push(data);
    }
  );
  const ws = sockets.at(-1);
  ws.onopen();
  ws.onmessage({ data: JSON.stringify(['EOSE', 'flight']) });

  // Connect one legitimate guest
  const joinEvent = h.signEvent({
    kind: 24446, tags: [['p', hostPub]], created_at: h.nowSec(),
    content: DuelCrypto.nip44.encrypt(JSON.stringify(['', 0, 1, 'join']), shared)
  }, guestKey);
  ws.onmessage({ data: JSON.stringify(['EVENT', 'flight', joinEvent]) });
  assert.ok(acceptedLink, 'legitimate guest should connect to public Nostr arena');

  // Flood 50 invalid events from random unknown pubkeys
  for (let i = 0; i < 50; i++) {
    const k = DuelCrypto.generateSecretKey();
    const spam = h.signEvent({
      kind: 24446, tags: [['p', hostPub]], created_at: h.nowSec(), content: 'junk'
    }, k);
    ws.onmessage({ data: JSON.stringify(['EVENT', 'flight', spam]) });
  }

  // Connected guest's combat message must still be delivered (not starved by unknown flood)
  const combatEvent = h.signEvent({
    kind: 24446, tags: [['p', hostPub]], created_at: h.nowSec(),
    content: DuelCrypto.nip44.encrypt(JSON.stringify(['', 2, 1, '["hello","spitfire",null]']), shared)
  }, guestKey);
  ws.onmessage({ data: JSON.stringify(['EVENT', 'flight', combatEvent]) });
  assert.deepEqual(received, ['["hello","spitfire",null]']);
  transport.close();
}

console.log('PASS: public Nostr lobby, relay auto-selection, anti-spam, expiry, and flood isolation');
