'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const board = require('../js/aces.js');
const tools = vm.runInThisContext(fs.readFileSync(require.resolve('../js/nostr-vendor.js'), 'utf8') + '\nDuelCrypto');
const a = tools.generateSecretKey(), b = tools.generateSecretKey();
const alice = tools.getPublicKey(a), bob = tools.getPublicKey(b);
const fleet = { spitfire: {}, mustang: {} };
const history = [];
class SimplePool {
  publish(urls, event) { history.push(event); return [Promise.resolve('ok')]; }
  async querySync(urls, filter) {
    assert.deepEqual(filter.kinds, [30078]);
    assert.equal(filter.authors, undefined);
    return history;
  }
  destroy() {}
}
const api = { SimplePool, verifyEvent: tools.verifyEvent };
const report = { match: 'a'.repeat(64), mode: 'flight', aircraft: 'spitfire', kills: 1,
  deaths: 0, name: 'Alice', time: Math.floor(Date.now() / 1000) - 30, opponent: bob };
const publish = (r, key = a, owner = alice, active = true) => board.publish(r, owner,
  { signEvent: e => tools.finalizeEvent(e, key) }, () => active, fleet, api);
const rank = events => board.rank(events, null, fleet, api);
(async () => {
  await assert.rejects(publish(report, b));
  await assert.rejects(publish(report, a, alice, false));
  assert.equal(history.length, 0);
  await publish(report);
  const first = history[0];
  assert.equal(rank([first])[0].mutual, 0);
  await publish({ ...report, name: 'Bob', opponent: alice, kills: 0, deaths: 1 }, b, bob);
  history.push(first);
  assert.equal(rank(history).length, 2);
  const [pilot] = await board.load(new Set([alice]), fleet, api);
  assert.equal(pilot.mutual, 1);
  assert.equal(pilot.kills, 1);
  assert.deepEqual(await board.load(new Set(), fleet, api), []);
  const signed = changes => tools.finalizeEvent({ kind: first.kind, tags: first.tags,
    created_at: first.created_at - 1, content: JSON.stringify({ ...report, ...changes }) }, a);
  assert.equal(rank([first, signed({ kills: 0 })])[0].kills, 1);
  assert.equal(rank([signed({ kills: 0 }), history[1]])[0].mutual, 0);
  for (const bad of [{ kills: -1 }, { kills: 1.5 }, { kills: 101 }, { deaths: 2 },
    { match: 'b'.repeat(64) }, { aircraft: '__proto__' }, { name: '✓ Alice' },
    { mode: 'invalid' }, { opponent: alice }, { time: report.time + 100 }]) {
    assert.deepEqual(rank([signed(bad)]), []);
  }
  assert.deepEqual(rank([{ ...first, sig: '0'.repeat(128) }, null, {}]), []);
  for (const c of ['c', 'd']) await publish({ ...report, match: c.repeat(64), aircraft: 'mustang',
    mode: 'ffa', kills: 3, opponent: undefined });
  const rows = await board.load(new Set([alice]), fleet, api);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].favorite, 'mustang');
  assert.equal(rows[0].kills, 7);
  console.log('Ace reports, signatures, deduplication, follows and reciprocal results OK');
})().catch(err => { console.error(err); process.exitCode = 1; });
