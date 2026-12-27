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
    const [type, sub, filter, directory, choices, grants] = JSON.parse(message);
    assert.equal(type, 'REQ');
    assert.deepEqual(filter, { kinds: [30000], authors: [commander], '#d': [address], limit: 1 });
    assert.deepEqual(directory['#t'], ['dogfight44-squad']);
    assert.deepEqual(choices['#d'], ['dogfight44-squad-choice']);
    assert.deepEqual(grants.authors, [commander]);
    assert.equal(grants['#d'].length, 38);
    assert.ok(grants['#d'].includes('dogfight44-heritage-fc'));
    for (const event of remote) this.onmessage?.({ data: JSON.stringify(['EVENT', sub, event]) });
    this.onmessage?.({ data: JSON.stringify(['EOSE', sub]) });
  }
  close() {}
}
class Pool {
  publish(urls, event) {
    publishes++;
    assert.equal(urls.length, 2);
    if (event.tags[0][1].startsWith('dogfight44-heritage-')) {
      assert.equal(event.pubkey, commander);
      assert.equal(event.kind, 30078);
    } else assert.equal(event.tags[0][1], event.kind === 30078 ? 'dogfight44-squad-choice' :
      event.pubkey === commander ? address : 'dogfight44-squad');
    assert.ok(DuelCrypto.verifyEvent(event));
    if (acknowledgements) remote.push(event);
    return urls.map((_,i) => i < acknowledgements ? Promise.resolve('ok') : Promise.reject(Error('denied')));
  }
  destroy() {}
}
const make = () => vm.compileFunction(source('heritage') + '\n' +
  source('squadrons').replace(/const founder = '[0-9a-f]{64}'/, `const founder = '${commander}'`) +
  '\nreturn squadrons;', ['DuelCrypto', 'localStorage', 'WebSocket'])(
    { ...DuelCrypto, SimplePool: Pool }, localStorage, Socket);
const roster = make();
const sign = key => ({ signEvent: e => finalizeEvent(e, key) });
(async () => {
  const pub = npubEncode(pilot);
  assert.equal(roster.label(commander, 'Pilot'), 'RedClu_Pilot');
  assert.equal(roster.label(pilot, 'RedClu_Pilot'), 'Pilot');
  const live = () => true;
  const send = (key, action, input = {}, version = roster.version(getPublicKey(key))) =>
    roster.publish(sign(key), getPublicKey(key), action, input, version, live);
  const edit = {text:pub};
  await assert.rejects(roster.publish(sign(other), commander, 'save', edit, ':', live));
  await assert.rejects(send(secret, 'save', {text:pub.slice(0,-1) + '!'}));
  await assert.rejects(roster.publish(sign(secret), commander, 'save', edit, ':', () => false));
  online = false;
  await assert.rejects(send(secret, 'save', edit), /offline/);
  assert.equal(publishes, 0);
  online = true;
  acknowledgements = 0;
  await assert.rejects(send(secret, 'save', edit), /offline/);
  assert.equal(roster.active(pilot), null);
  acknowledgements = 1;
  assert.equal(await send(secret, 'save', edit), 1);
  data.clear();
  const second = make();
  assert.equal(await second.refresh(), 2);
  assert.equal(second.active(pilot), null);
  const token = second.invite(pilot, second.own(commander));
  assert.ok(token);
  await send(other, 'join', {owner:commander, token});
  assert.equal(roster.label(pilot, 'Pilot'), 'RedClu_Pilot');
  await assert.rejects(send(secret, 'save', {text:''}, ':'), /stale/);
  acknowledgements = 2;
  assert.equal(await send(secret, 'save', {text:''}), 2);
  remote.reverse();
  await roster.refresh();
  assert.equal(roster.active(pilot), null);
  const tampered = structuredClone(remote[0]);
  tampered.created_at++;
  tampered.tags.push(['p', pilot,'',token]);
  remote.push(tampered);
  await roster.refresh();
  assert.equal(roster.active(pilot), null);
  await send(other,'leave');
  const def = { name:'Flying Tigers', tag:'FT', description:'Test', position:'suffix' };
  for (const extra of [{name:'redclu'}, {tag:'BT'}, {name:'Flying Cobras'}, {tag:'RedClu'}])
    await assert.rejects(send(other,'create',{...def,...extra}), /reserved/);
  await send(other, 'create', def);
  assert.equal(roster.label(pilot, 'Pilot'), 'Pilot_FT');
  const applicant = generateSecretKey(), candidate = getPublicKey(applicant);
  await assert.rejects(send(applicant, 'create', def), /reserved/);
  const request = { owner:pilot, generation:roster.own(pilot).generation };
  await send(applicant,'request',request);
  const withdrawn = roster.application(candidate).row.id;
  await send(applicant,'leave');
  await assert.rejects(send(other,'approve',{id:withdrawn}), /stale/);
  await send(applicant,'request',request);
  assert.equal(roster.active(candidate), null);
  assert.equal(roster.applications(roster.own(pilot)).length, 1);
  const review = action => send(other, action, {id:roster.application(candidate).row.id});
  await review('decline');
  assert.ok(roster.application(candidate).reviewed);
  await send(applicant, 'leave');
  await send(applicant, 'request', request);
  await review('approve');
  assert.equal(roster.label(candidate,'Ace'), 'Ace_FT');
  assert.equal(make().label(candidate,'Ace'), 'Ace_FT');
  await assert.rejects(send(applicant,'create',{...def,name:'Another Unit',tag:'AU'}));
  await send(applicant,'leave');
  assert.equal(roster.active(candidate), null);
  await send(other,'close');
  await second.refresh();
  assert.equal(second.own(pilot), null);
  await assert.rejects(send(applicant,'request',request), /stale/);
  const trial = 'dogfight44-squad-redclu-local-v1';
  data.clear();
  data.set(trial, JSON.stringify(finalizeEvent({kind: 30000, created_at: 123, content: '',
    tags: [['d',trial],['title','RedClu'],['p',pilot]]},secret)));
  assert.deepEqual(roster.draft(), [pilot]);
  assert.equal(roster.active(pilot), null);
  console.log('PASS: RedClu, community founding, applications, invitation consent, departure, dissolution and signature checks');

  const approval = { unit:'fc', text:pub, previous:'' };
  assert.equal(roster.strip('Cobras_Test_BT'), 'Test');
  await assert.rejects(send(other, 'grant', approval), /reserved/);
  await assert.rejects(send(other, 'reopen', {unit:'fc',grant:'x'}), /reserved/);
  const forged = finalizeEvent({kind:30078, created_at:Math.floor(Date.now()/1000),content:'',
    tags:[['d','dogfight44-heritage-fc'],['p',pilot]]}, other);
  remote.push(forged);
  await roster.refresh();
  assert.equal(roster.approval('fc'), undefined);
  await send(secret,'grant',approval);
  const original = roster.approval('fc').id;
  assert.equal(roster.active(pilot), null, 'approval alone does not reopen');
  await assert.rejects(send(applicant,'reopen',{unit:'fc',grant:original}), /reserved/);
  await send(other,'reopen',{unit:'fc',grant:original});
  assert.equal(roster.label(pilot,'Leader'),'Cobras_Leader');
  await send(applicant,'request',{owner:pilot,generation:roster.own(pilot).generation});
  await review('approve');
  assert.equal(roster.label(candidate,'Ace'),'Cobras_Ace');
  assert.equal(roster.label(commander,'Leader'),'RedClu_Leader');
  await second.refresh();
  assert.equal(second.active(candidate).name,'Flying Cobras');
  await send(secret,'revoke',{unit:'fc',previous:original});
  remote.reverse();
  await second.refresh();
  assert.equal(second.active(candidate), null);
  assert.equal(second.own(pilot), null);
  assert.equal(make().label(pilot,'Leader'),'Leader');
  await assert.rejects(send(other,'save',{text:''}), /stale/);
  await send(secret,'grant',{...approval,previous:roster.approval('fc').id});
  assert.equal(roster.active(pilot), null, 'regrant cannot resurrect the old roster');
  await assert.rejects(send(other,'reopen',{unit:'fc',grant:original}), /reserved/);
  for (const [unit, name] of [['bt','Leader_BT'],['ba','Leader'],['vipers','Vipers_Leader']]) {
    await send(secret,'grant',{...approval,unit});
    await send(other,'reopen',{unit, grant:roster.approval(unit).id});
    assert.equal(roster.label(pilot,'Leader'), name);
    await send(other,'close');
  }
  console.log('PASS: signed historical grants, commander-only reopening, admissions, revocation and reauthorization');
})().catch(err => { console.error(err); process.exitCode = 1; });
