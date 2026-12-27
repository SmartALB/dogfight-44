'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = name => fs.readFileSync(require.resolve('../js/' + name + '.js'), 'utf8');
const DuelCrypto = vm.runInThisContext(source('nostr-vendor') + '\nDuelCrypto');
const { generateSecretKey, getPublicKey, npubEncode, finalizeEvent } = DuelCrypto;
const secret = generateSecretKey(), commander = getPublicKey(secret);
const other = generateSecretKey(), pilot = getPublicKey(other);
const data = new Map();
const localStorage = { getItem: k => data.get(k), setItem: (k,v) => data.set(k,v) };
let remote = [], acknowledgements = 2, online = true, publishes = 0;
const address = 'dogfight44-squad-redclu';
class Socket {
  constructor() { queueMicrotask(() => online ? this.onopen() : this.onerror()); }
  send(message) {
    const [type, sub, filter] = JSON.parse(message);
    assert.equal(type, 'REQ');
    assert.deepEqual(filter, { kinds: [30000], authors: [commander], '#d': [address], limit: 1 });
    for (const event of remote) this.onmessage?.({ data: JSON.stringify(['EVENT', sub, event]) });
    this.onmessage?.({ data: JSON.stringify(['EOSE', sub]) });
  }
  close() {}
}
class Pool {
  publish(urls, event) {
    publishes++;
    assert.equal(urls.length, 2);
    assert.equal(event.tags[0][1], address);
    assert.ok(DuelCrypto.verifyEvent(event));
    if (acknowledgements) remote.push(event);
    return urls.map((_,i) => i < acknowledgements ? Promise.resolve('ok') : Promise.reject(Error('denied')));
  }
  destroy() {}
}
const roster = vm.compileFunction(source('redclu').replace(/const commander = '[0-9a-f]{64}'/,
  `const commander = '${commander}'`) + '\nreturn redClu;', ['DuelCrypto', 'localStorage', 'WebSocket'])(
    { ...DuelCrypto, SimplePool: Pool }, localStorage, Socket);
const sign = key => ({ signEvent: e => finalizeEvent(e, key) });
(async () => {
  const pub = npubEncode(pilot);
  assert.equal(roster.label(commander, 'Pilot'), 'RedClu_Pilot');
  assert.equal(roster.label(pilot, 'RedClu_Pilot'), 'Pilot');
  const live = () => true;
  await assert.rejects(roster.save(sign(other), pub, '', live));
  await assert.rejects(roster.save(sign(secret), pub.slice(0,-1) + '!', '', live));
  await assert.rejects(roster.save(sign(secret), pub, '', () => false));
  online = false;
  await assert.rejects(roster.save(sign(secret), pub, '', live), /offline/);
  assert.equal(publishes, 0);
  online = true;
  acknowledgements = 0;
  await assert.rejects(roster.save(sign(secret), pub, '', live), /offline/);
  assert.equal(roster.member(pilot), false);
  acknowledgements = 1;
  assert.equal(await roster.save(sign(secret), pub, '', live), 1);
  data.clear();
  assert.equal(await roster.refresh(), 2);
  assert.equal(roster.label(pilot, 'Pilot'), 'RedClu_Pilot');
  await assert.rejects(roster.save(sign(secret), '', '', live), /stale/);
  acknowledgements = 2;
  assert.equal(await roster.save(sign(secret), '', roster.read().id, live), 2);
  remote.reverse();
  await roster.refresh();
  assert.equal(roster.member(pilot), false);
  const tampered = JSON.parse(data.get(address));
  tampered.tags.push(['p', pilot]);
  remote = [tampered];
  assert.equal(await roster.refresh(), 0);
  assert.equal(roster.member(pilot), false);
  const trial = 'dogfight44-squad-redclu-local-v1';
  data.clear();
  data.set(trial, JSON.stringify(finalizeEvent({kind: 30000, created_at: 123, content: '',
    tags: [['d',trial],['title','RedClu'],['p',pilot]]},secret)));
  assert.deepEqual(roster.draft().members, [pilot]);
  assert.equal(roster.member(pilot), false);
  console.log('PASS: RedClu commander, membership, revocation, stale and forged rosters');
})().catch(err => { console.error(err); process.exitCode = 1; });
