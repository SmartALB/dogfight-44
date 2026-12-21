'use strict';

// Local experiment only. No public relays, game session or WebRTC required.
// All pilots and the minimal NIP-01 relay share one Node event loop.
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { WebSocket, WebSocketServer } = require('ws');
const { generateSecretKey, getPublicKey, finalizeEvent, verifyEvent } = require('nostr-tools/pure');
const { v2: nip44 } = require('nostr-tools/nip44');

const kind = 24446, period = 50, ticks = 100;
const now = () => performance.now();
const seconds = () => Math.floor(Date.now() / 1000);
const percentile = (samples, p) => {
  const sorted = [...samples].sort((a, b) => a - b);
  return +sorted[Math.ceil(p * sorted.length) - 1].toFixed(1);
};

async function trial(size) {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0, maxPayload: 16384 });
  const pilots = Array.from({ length: size }, (_, id) => {
    const key = generateSecretKey();
    return { id, key, pub: getPublicKey(key), peers: new Map(), sent: 0, received: 0 };
  });
  const subscribers = new Map(), deliveries = [], journey = [], deadlines = [];
  let published = 0, acknowledged = 0;
  server.on('connection', socket => socket.on('message', raw => {
    const [op, event, filter] = JSON.parse(raw);
    if (op === 'REQ') {
      assert.deepEqual(filter.kinds, [kind]);
      subscribers.set(filter['#p'][0], socket);
      socket.send(JSON.stringify(['EOSE', event]));
      return;
    }
    assert.equal(op, 'EVENT');
    assert.equal(event.kind, kind);
    assert.ok(verifyEvent(event));
    const target = subscribers.get(event.tags[0][1]);
    assert.ok(target);
    target.send(JSON.stringify(['EVENT', 'flight', event]));
    socket.send(JSON.stringify(['OK', event.id, true, '']));
  }));
  try {
    await once(server, 'listening');
    const url = `ws://127.0.0.1:${server.address().port}`;
    await Promise.all(pilots.map(async p => {
      for (const q of pilots) {
        if (p === q || (p.id && q.id)) continue;
        p.peers.set(q.pub, { id: q.id, key: nip44.utils.getConversationKey(p.key, q.pub), last: -1 });
      }
      const ws = p.ws = new WebSocket(url);
      await once(ws, 'open');
      const ready = once(ws, 'message');
      ws.send(JSON.stringify(['REQ', 'flight', { kinds: [kind], '#p': [p.pub], limit: 0 }]));
      assert.equal(JSON.parse((await ready)[0])[0], 'EOSE');
      ws.on('message', raw => {
        p.received += raw.length;
        const [op, sub, event] = JSON.parse(raw);
        if (op === 'OK') { assert.equal(event, true); acknowledged++; return; }
        assert.equal(op, 'EVENT');
        assert.equal(sub, 'flight');
        const peer = p.peers.get(event.pubkey);
        assert.ok(peer && event.kind === kind && event.tags[0][1] === p.pub && verifyEvent(event));
        const [tick, sent, payload] = JSON.parse(nip44.decrypt(event.content, peer.key));
        assert.equal(tick, ++peer.last);
        assert.equal(payload.length, p.id ? size - 1 : 14);
        deliveries.push(now() - sent);
        journey.push(now() - (start + tick * period));
      });
    }));

    // Same star topology and motion fields as js/arena.js. The host sends
    // each guest a snapshot excluding that guest, not a public broadcast.
    const start = now();
    for (let tick = 0; tick < ticks; tick++) {
      const due = start + tick * period;
      if (due > now()) await delay(due - now());
      deadlines.push(Math.max(0, now() - due));
      const rows = pilots.map(({ id }) => {
        const a = tick / 40 + id;
        return [id, 0, 230, 1200 * Math.cos(a), 700 + 10 * Math.sin(a), 1200 * Math.sin(a),
          -150 * Math.sin(a), Math.cos(a), 150 * Math.cos(a), 0, Math.sin(a / 2), 0, Math.cos(a / 2), 0, 0];
      });
      for (const p of pilots) {
        for (const [pub, peer] of p.peers) {
          const payload = p.id ? rows[p.id].slice(1) : rows.filter(row => row[0] !== peer.id);
          const content = nip44.encrypt(JSON.stringify([tick, now(), payload]), peer.key);
          const event = finalizeEvent({ kind, created_at: seconds(), tags: [['p', pub]], content }, p.key);
          const frame = JSON.stringify(['EVENT', event]);
          p.sent += Buffer.byteLength(frame);
          p.ws.send(frame);
          published++;
        }
      }
    }
    const deadline = now() + 5000;
    while ((acknowledged < published || deliveries.length < published) && now() < deadline) await delay(5);
    assert.equal(published, ticks * 2 * (size - 1));
    assert.equal(acknowledged, published);
    assert.equal(deliveries.length, published);
    const duration = Math.max(ticks * period, now() - start);
    const rate = p => +((p.sent + p.received) / (ticks * period)).toFixed(1);
    console.log({ pilots: size, events: published, targetEventsPerSec: published * 1000 / (ticks * period),
      achievedHz: +(ticks * 1000 / duration).toFixed(1),
      deliveryP50ms: percentile(deliveries, .5), deliveryP95ms: percentile(deliveries, .95),
      tickStartLagP95ms: percentile(deadlines, .95), fromPlannedTickP95ms: percentile(journey, .95),
      over50ms: journey.filter(ms => ms > period).length,
      targetHostKBps: rate(pilots[0]), targetGuestKBps: rate(pilots[1]) });
  } finally {
    for (const p of pilots) {
      p.ws?.terminate();
      p.key.fill(0);
      for (const peer of p.peers.values()) peer.key.fill(0);
    }
    for (const client of server.clients) client.terminate();
    server.close();
  }
}

(async () => {
  for (const size of [2, 3, 6]) await trial(size);
})().catch(err => { console.error(err); process.exitCode = 1; });
