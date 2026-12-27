'use strict';

// Drive the actual transport with a deterministic clock and a scripted relay.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = ['nostr-vendor', 'nostr-data'].map(name =>
  fs.readFileSync(path.join(__dirname, '../js', name + '.js'), 'utf8')).join('\n');

function fixture(dataUrl = 'ws://localhost') {
  let now = 0, socket, transport;
  const timers = new Map(), writes = [], errors = [];
  class Socket {
    static OPEN = 1;
    readyState = 1;
    bufferedAmount = 0;
    constructor(url) { socket = this; this.url = url; }
    send(frame) {
      const [op, event] = JSON.parse(frame);
      if (op === 'AUTH') this.authId = event.id;
      if (op === 'EVENT') writes.push(event);
    }
    close() {}
  }
  const { DuelCrypto: api, nostrData } = vm.runInNewContext(source + '\n;({ DuelCrypto, nostrData })', {
    crypto, TextEncoder, TextDecoder, URL, WebSocket: Socket, performance: { now: () => now },
    setInterval() {}, clearInterval() {},
    setTimeout(fn, delay) { timers.set(fn, now + delay); return fn; },
    clearTimeout(fn) { timers.delete(fn); }
  });
  const key = api.generateSecretKey(), host = api.getPublicKey(api.generateSecretKey());
  const shared = api.nip44.utils.getConversationKey(key, host);
  transport = nostrData({
    key, host, secret: 'private-test-secret', pub: api.getPublicKey(key),
    dataUrl, expires: Math.floor(Date.now() / 1000) + 600
  }, reason => { errors.push(reason); transport.close(reason); });
  const emit = frame => socket.onmessage({ data: JSON.stringify(frame) });
  const ack = (ok, reason = '', event = writes.at(-1)) => emit(['OK', event.id, ok, reason]);
  socket.onopen();
  if (dataUrl === 'wss://relay.openagents.com/') {
    emit(['AUTH', 'test-challenge']);
    emit(['OK', socket.authId, true, '']);
  }
  emit(['EOSE', 'flight']);
  ack(true);
  return {
    transport, writes, errors, socket, ack, ...transport.hostLink,
    packet: event => JSON.parse(api.nip44.decrypt(event.content, shared)),
    advance(ms) {
      now += ms;
      for (const [fn, time] of timers) if (time <= now) { timers.delete(fn); fn(); }
    }
  };
}

{
  const { transport: t, flight, advance, ack, errors } = fixture();
  assert.equal(t.stats.perKeyLimit, null);
  assert.equal(t.motionHz(4), 5);
  for (const hz of [8, 5, 3, 2, 2]) {
    for (let i = 0; i < 2; i++) {
      flight.send('[1]');
      ack(false, 'Rate limit exceeded');
      assert.equal(t.motionHz(1), hz);
    }
    advance(1000);
  }
  assert.equal(t.stats.limits.motion, 10);
  assert.equal(t.sample(1).pending, 0);
  assert.ok(t.stats.txBytes > 0);
  advance(13999);
  assert.equal(t.motionHz(1), 2);
  advance(1);
  for (const hz of [3, 5, 8, 10]) {
    assert.equal(t.motionHz(1), hz);
    advance(15000);
  }
  assert.deepEqual(errors, []);
}
{
  const { combat, ack, writes, advance, packet, errors, transport } = fixture();
  assert.equal(combat.send('first'), true);
  ack(false, 'rate-limited: busy');
  assert.equal(combat.send('second'), true, 'accepted into ordered retry queue');
  assert.equal(writes.length, 2); // join + refused
  advance(1000);
  assert.equal(writes.length, 3);
  assert.deepEqual(packet(writes[2]), packet(writes[1]));
  ack(true);
  assert.deepEqual(packet(writes[3]).slice(1), [2, 2, 'second']);
  assert.equal(transport.stats.limits.combat, 1);
  ack(false, 'too many events');
  advance(1000);
  ack(false, 'rate-limited: busy');
  assert.deepEqual(errors, ['dataWrite']);
}
{
  const { combat, ack, advance, errors, transport } = fixture();
  combat.send('first');
  ack(false, 'rate-limited: busy');
  advance(1000);
  advance(5000);
  assert.deepEqual(errors, ['dataWrite']);
  assert.ok(transport.stats.events.some(e => e.event === 'combat-retry-timeout'));
}
{
  const { combat, ack, writes, errors } = fixture();
  combat.send('first');
  combat.send('second');
  ack(false, 'rate-limited: busy', writes[1]);
  assert.deepEqual(errors, ['dataWrite']); // unsafe to replay out of order
}
{
  const { transport, socket, errors } = fixture();
  socket.onclose({ code: 1008, reason: 'restricted: private-test-secret', wasClean: true });
  assert.deepEqual(errors, ['relay']);
  assert.equal(transport.stats.events[0].detail.code, 1008);
  assert.ok(!JSON.stringify(transport.stats).includes('private-test-secret'));
}
{
  const { transport: t, flight, combat, ack, writes, advance, errors } = fixture('wss://relay.openagents.com/');
  assert.equal(writes.length, 1); // Join counts, NIP-42 authentication does not.
  function publishUntil(total) {
    while (writes.length < total) {
      flight.send('[1]');
      ack(true);
    }
  }
  publishUntil(100);
  advance(1000);
  for (const [threshold, before, after] of [[2100,10,8], [2400,8,5], [2700,5,3], [2850,3,2]]) {
    publishUntil(threshold - 1);
    assert.equal(t.motionHz(1), before);
    combat.send('hit');
    assert.equal(writes.length, threshold);
    ack(true);
    assert.equal(t.motionHz(1), after);
  }
  combat.send('spawn');
  ack(true);
  assert.equal(t.sample(1).eventsLastMinute, 2851);
  advance(59000);
  assert.equal(t.sample(1).eventsLastMinute, 2751);
  assert.equal(t.motionHz(1), 2); // 99 below threshold: keep the current cap.
  advance(1000);
  assert.equal(t.motionHz(1), 10);
  assert.equal(t.sample(1).eventsLastMinute, 0);
  assert.deepEqual(errors, []);
}
console.log('Nostr quota, rate limits, ordered retry and disconnect diagnostics passed');
