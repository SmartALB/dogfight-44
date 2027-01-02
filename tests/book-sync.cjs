'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const createBook = require('../js/logbook.js');
const sync = require('../js/book-sync.js');
const tools = vm.runInThisContext(fs.readFileSync(require.resolve('../js/nostr-vendor.js'), 'utf8') + '\nDuelCrypto');
const secret = tools.generateSecretKey();
const owner = tools.getPublicKey(secret);
const key = tools.nip44.utils.getConversationKey(secret, owner);
const nip44 = {
  encrypt(pub, text) { assert.equal(pub, owner); return tools.nip44.encrypt(text, key); },
  decrypt(pub, text) { assert.equal(pub, owner); return tools.nip44.decrypt(text, key); }
};
const signer = { nip44, signEvent: e => tools.finalizeEvent(e, secret) };
const bunker = { nip44Encrypt: nip44.encrypt, nip44Decrypt: nip44.decrypt, signEvent: signer.signEvent };
let history = [], offline = false;
class SimplePool {
  async querySync(urls, filter) {
    assert.deepEqual(filter.authors, [owner]);
    return offline ? [] : structuredClone(history);
  }
  publish(urls, event) {
    assert.ok(tools.verifyEvent(event));
    assert.ok(!JSON.stringify(event).includes('spitfire'));
    if (offline) return [Promise.reject(Error('offline'))];
    history.push(structuredClone(event));
    return [Promise.resolve('ok'), Promise.reject(Error('relay unavailable'))];
  }
  destroy() {}
}
const run = (book, who = signer, live = () => true) =>
  sync(book, who, live, { SimplePool, verifyEvent: tools.verifyEvent });
function browser() {
  const store = new Map();
  return { crypto, localStorage: {
    getItem: k => store.get(k), setItem: (k,v) => store.set(k,v), removeItem: k => store.delete(k)
  } };
}
const fleet = { spitfire: {}, corsair: {} };
function fly(book, seconds, ranked = true, lost = false, teamKill = false) {
  const plane = { spec: { id: 'spitfire' }, alive: true, onGround: false, kills: 0 };
  book.begin(plane, { ranked });
  plane.kills++;
  book.sample(plane, seconds);
  if (teamKill) book.penalizeTeamKill();
  book.finish(plane, lost);
}
(async () => {
  const first = browser(), second = browser();
  const guest = createBook(first, fleet);
  fly(guest, 25);
  const a = createBook(first, fleet, owner), b = createBook(second, fleet, owner);
  await assert.rejects(run(guest));
  await assert.rejects(run(a));
  assert.ok(a.persist(true, guest.local()));
  assert.ok(b.persist(true));
  await assert.rejects(run(a, {}), /NIP-44/);
  await run(a);
  await run(b, bunker);
  assert.equal(b.summary().totals.seconds, 25);
  assert.equal(history.length, 1, 'restore must not upload imported totals');
  fly(a, 100, true, false);
  fly(b, 200, true, true);
  await run(b);
  await run(a);
  history.push(history[0], { ...history[1], created_at: history[1].created_at + 1, sig: '0'.repeat(128) });
  await run(b);
  await run(a);
  assert.deepEqual(a.summary().totals, b.summary().totals);
  assert.equal(a.summary().totals.seconds, 325);
  assert.equal(a.summary().totals.rankKills, 3);
  assert.equal(a.summary().totals.rankLosses, 1);
  assert.equal(a.summary().rankScore, 2);
  assert.equal(a.summary().rank, 1);
  assert.equal(a.snapshot().aircraft.spitfire, 3);
  assert.equal(a.snapshot().recent.length, 3);
  assert.equal(guest.summary().totals.seconds, 25);
  assert.equal(createBook(first, fleet, 'f'.repeat(64)).summary().totals.sorties, 0);
  fly(a, 0, true, false, true);
  await run(a);
  await run(b);
  assert.equal(b.summary().totals.rankTeamKills, 1);
  assert.equal(b.summary().balance, -2);
  assert.equal(b.summary().killsToNext, 3);
  const restored = createBook(second, fleet, owner);
  assert.equal(restored.snapshot().totals.seconds, 325);
  assert.equal(restored.summary().penalty, 5);
  offline = true;
  await assert.rejects(run(restored), /Publish/);
  assert.equal(restored.snapshot().totals.seconds, 325);
  offline = false;
  const before = history.length;
  await assert.rejects(run(a, { nip44, signEvent: e => signer.signEvent({ ...e, tags: [] }) }));
  let live = true;
  await assert.rejects(run(b, { nip44, signEvent(e) { live = false; return signer.signEvent(e); } }, () => live));
  const fresh = createBook(second, fleet, owner);
  fly(fresh, 10);
  assert.equal(restored.persist(false), false, 'a stale tab cannot erase a newer book');
  await assert.rejects(run(b));
  assert.ok(fresh.persist(false));
  await assert.rejects(run(b));
  assert.equal(history.length, before);
  history = [];
  const pi = browser(), itch = browser();
  const origin = createBook(pi, fleet, owner);
  const auto = book => sync(book, signer, () => true, { SimplePool, verifyEvent: tools.verifyEvent }, true);
  assert.ok(origin.persist(true));
  fly(origin, 12);
  await assert.rejects(auto(origin), /Inactive/);
  origin.setAutoSync(true);
  offline = true;
  await assert.rejects(auto(origin), /Publish/);
  offline = false;
  const retry = createBook(pi, fleet, owner);
  assert.ok(retry.autoSync && retry.pending && !retry.lastSync);
  await auto(retry);
  assert.ok(!retry.pending && retry.lastSync);
  await auto(retry);
  assert.equal(history.length, 1, 'no repeat signatures on unchanged logins');
  const target = createBook(itch, fleet, owner);
  assert.ok(target.persist(true));
  assert.equal(target.autoSync, false, 'consent is local to this origin');
  target.setAutoSync(true);
  await auto(target);
  assert.equal(target.summary().rank, 1);
  assert.equal(target.summary().totals.rankKills, 1);
  fly(target, 10, true, true, true);
  await auto(target);
  await auto(retry);
  assert.equal(retry.summary().rank, 0);
  assert.equal(retry.summary().totals.rankKills, 2, 'losses and penalties do not erase victory marks');
  assert.equal(retry.summary().totals.sorties, 2);
  target.setAutoSync(false);
  await assert.rejects(auto(target), /Inactive/);
  assert.equal(createBook(itch, fleet, owner).autoSync, false);
  assert.equal(history.length, 2);
  history = [];
  const home = browser(), away = browser();
  const paintA = createBook(home, fleet, owner), paintB = createBook(away, fleet, owner);
  for (const book of [paintA, paintB]) {
    assert.ok(book.persist(true));
    book.setAutoSync(true);
  }
  const livery = { noseArt: 'sharkmouth', emblem: 'shamrock', code: 'A7', name: 'Lola', kills: 'ace20' };
  paintA.setPaint('spitfire', { ...livery, liveryId: 'overlord' });
  assert.ok(createBook(home, fleet, owner).pending);
  assert.equal(createBook(home, fleet, 'f'.repeat(64)).paintFor('spitfire'), undefined);
  assert.equal(paintA.paintFor('spitfire').kills, undefined);
  await auto(paintA);
  assert.equal(history.length, 1, 'paint sync before first flight');
  assert.ok(!JSON.stringify(history).includes('Lola'));
  await auto(paintB);
  assert.equal(paintB.paintFor('spitfire').name, 'Lola');
  assert.equal(paintB.paintFor('spitfire').liveryId, 'overlord');
  paintB.setPaint('corsair', { ...livery, code: '44' });
  paintB.setPaint('spitfire', { ...livery, name: 'Betsy', liveryId: 'night' });
  await auto(paintB);
  await auto(paintA);
  assert.equal(paintA.paintFor('spitfire').name, 'Betsy');
  assert.equal(paintA.paintFor('spitfire').liveryId, 'night');
  assert.equal(paintA.paintFor('corsair').code, '44');
  assert.equal(paintA.summary().totals.sorties, 0);
  paintA.setPaint('spitfire', { noseArt: 'none', emblem: 'none', code: '', name: '' });
  await run(paintA, { ...signer, signEvent(event) {
    paintA.setPaint('corsair', { ...livery, code: 'B9' });
    return signer.signEvent(event);
  } });
  assert.ok(paintA.pending, 'edit while signing must stay pending');
  await auto(paintA);
  await auto(paintB);
  const restoredPaint = createBook(away, fleet, owner);
  assert.equal(restoredPaint.paintFor('spitfire').emblem, 'none');
  assert.equal(restoredPaint.paintFor('spitfire').liveryId, undefined);
  assert.equal(restoredPaint.paintFor('corsair').code, 'B9');
  history = [];
  const { specs } = require('./aircraft-fixture.cjs');
  const fleetBook = createBook(browser(), specs, owner);
  assert.ok(fleetBook.persist(true));
  for (const id of Object.keys(specs)) {
    fleetBook.setPaint(id, { noseArt: 'yellow_theater', emblem: 'checkered_shield',
      code: 'A77', name: '翼'.repeat(14), liveryId: 'winter' }, 'eastern_1943');
  }
  const paints = { fw190: 'jg300', fw190d9: 'jv44', ta152: 'green9' };
  for (const [id, liveryId] of Object.entries(paints))
    fleetBook.setPaint(id, { ...fleetBook.paintFor(id), liveryId });
  for (let i = 0; i < 8; i++) fly(fleetBook, 100);
  await run(fleetBook);
  const other = createBook(browser(), specs, owner);
  assert.ok(other.persist(true));
  await run(other);
  for (const id of Object.keys(specs)) assert.equal(other.paintFor(id).name, '翼'.repeat(14));
  assert.equal(other.summary().totals.rankKills, 8);
  for (const [id, paint] of Object.entries(paints)) assert.equal(other.paintFor(id).liveryId, paint);
  console.log('PASS: encrypted per-aircraft paint, identity isolation, edits while signing and selective reset');
  console.log('PASS: opt-in auto sync, offline retry, cross-origin rank and career marks');
  console.log('PASS: encrypted logbook, two devices, restore, opt-in, invalid signatures and revocation');
})().catch(err => { console.error(err); process.exitCode = 1; });
