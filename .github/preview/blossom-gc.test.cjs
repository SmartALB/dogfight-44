'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {manifests, references, plan, sweep, remove} = require('./blossom-gc.cjs');
const shared = 'a'.repeat(64), unique = 'b'.repeat(64), extra = 'c'.repeat(64);
const dashboard = `<script type="application/json" id="previews">{"feat/25-smooth-free-look":"${'1'.repeat(40)}"}</script>
<script type="application/json" id="pending">{}</script>`;
const files = hash => [['path', '/index.html', hash]];
const named = (name, hash) => ({kind: 35128, tags: [['d', name], ...files(hash)]});
const events = new Map([
  ['1', {kind: 15128, tags: files(shared)}], ['2', named('beta', shared)],
  ['3', named('feature', shared)], ['4', named('df13c49a7463', unique)]
]);
const empty = {active: new Set(), eligible: new Set()};

test('only signed inventory entries for known previews can become candidates', () => {
  const refs = references(manifests([events, events]), dashboard);
  assert.deepEqual([...refs.eligible], [unique]);
  assert.deepEqual(plan({}, refs, 1).inventory, {[unique]: null});
  for (const other of [named('other', unique), {kind: 5128, id: 'snapshot', tags: files(unique)}]) {
    const more = new Map(events).set('5', other);
    const protectedRefs = references(manifests([more, more]), dashboard);
    assert.deepEqual(plan({[unique]: 1}, protectedRefs, 2000000).inventory, {});
  }
});

test('reject inconsistent or missing manifests and pending previews', () => {
  const missing = new Map(events);
  missing.delete('1');
  assert.throws(() => manifests([events, missing]), /disagree/);
  assert.throws(() => manifests([missing, missing]), /Missing root/);
  const sites = manifests([events, events]);
  assert.throws(() => references(sites, dashboard.replace('{}', '{"fix/12":"x"}')), /Unfinished/);
  sites.delete('df13c49a7463');
  assert.throws(() => references(sites, dashboard), /Missing or ambiguous/);
});

test('14 full days after first absence; reappearance resets the clock', () => {
  const first = plan({[unique]: null}, empty, 100);
  const cutoff = 100 + 14 * 86400;
  assert.deepEqual(plan(first.inventory, empty, cutoff - 1).due, []);
  assert.deepEqual(plan(first.inventory, empty, cutoff).due, [unique]);
  const refs = references(manifests([events, events]), dashboard);
  const revived = plan(first.inventory, refs, cutoff);
  assert.deepEqual(revived.due, []);
  assert.deepEqual(plan(revived.inventory, empty, cutoff + 1).inventory, {[unique]: cutoff + 1});
  assert.throws(() => plan({[extra]: -1}, empty, cutoff));
  assert.throws(() => plan({'../': 1}, empty, cutoff));
});

test('changed references prevent all writes and both servers must confirm', async () => {
  const refs = {...empty, ids: ['1']}, inventory = {[unique]: 1};
  const calls = [];
  const erase = (server, hash) => calls.push([server, hash]);
  await assert.rejects(sweep(refs, inventory, [unique], () => ({ids: ['2']}), erase));
  assert.deepEqual(calls, []);
  await assert.rejects(sweep(refs, inventory, [unique], () => refs, async server => {
    if (server === 'nsite.run') throw Error('unavailable');
  }));
  assert.equal(inventory[unique], 1);
  await sweep(refs, inventory, [unique], () => refs, erase);
  assert.deepEqual(calls, [['blossom.primal.net', unique], ['nsite.run', unique]]);
  assert.deepEqual(inventory, {});
});

test('mock DELETE authorization is bound to one mirror and one hash', async t => {
  const nostr = require('node:module').createRequire(require.resolve('../../tools/nostr/package.json'))('nostr-tools');
  const secret = nostr.generateSecretKey();
  const request = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, `https://nsite.run/${unique}`);
    assert.equal(options.method, 'DELETE');
    assert.equal(options.redirect, 'error');
    const [scheme, token] = options.headers.Authorization.split(' ');
    assert.equal(scheme, 'Nostr');
    const event = JSON.parse(Buffer.from(token, 'base64url'));
    assert.ok(nostr.verifyEvent(event));
    assert.equal(event.kind, 24242);
    assert.deepEqual(event.tags, [['t', 'delete'], ['x', unique], ['server', 'nsite.run'],
      ['expiration', String(event.created_at + 60)]]);
    return {status: 204};
  });
  await assert.rejects(remove('unknown.invalid', unique, secret));
  await remove('nsite.run', unique, secret);
  assert.equal(request.mock.callCount(), 1);
});
