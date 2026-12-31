'use strict';

// Positive provenance only: never turn a server's account-wide /list into a
// deletion list. Learn hashes from signed, dashboard-listed preview manifests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {createRequire} = require('node:module');
const nostr = createRequire(require.resolve('../../tools/nostr/package.json'))('nostr-tools');
const OWNER = nostr.nip19.decode('npub15cupas5lvxmxznggp6pfp0mpkud0zm72v25w8yy7h89tha3fu9zs63qlf0').data;
const RELAYS = ['wss://nos.lol', 'wss://relay.primal.net'];
const SERVERS = ['blossom.primal.net', 'nsite.run'];
const HASH = /^[a-f0-9]{64}$/;
const DAY = 86400;
const digest = data => createHash('sha256').update(data).digest('hex');
const now = () => Math.floor(Date.now() / 1000);

function readRelay(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const events = new Map();
    const sub = crypto.randomUUID();
    const timer = setTimeout(() => finish(Error(`Missing EOSE from ${url}`)), 25000);
    let done = false;
    function finish(error) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.close();
      if (error) reject(error);
      else resolve(events);
    }
    socket.onerror = socket.onclose = () => finish(Error(`Incomplete response from ${url}`));
    socket.onopen = () => socket.send(JSON.stringify(['REQ', sub,
      {authors: [OWNER], kinds: [15128, 35128, 5128], limit: 500}]));
    socket.onmessage = ({data}) => {
      try {
        const [type, id, event] = JSON.parse(data);
        if (id !== sub) return;
        if (type === 'EOSE') return finish();
        assert.equal(type, 'EVENT');
        assert.ok(event.pubkey === OWNER && nostr.verifyEvent(event), 'Invalid manifest signature');
        events.set(event.id, event);
        assert.ok(events.size < 500, 'Relay result may be truncated');
      } catch (error) { finish(error); }
    };
  });
}

function manifests([first, second]) {
  assert.deepEqual([...first.keys()].sort(), [...second.keys()].sort(), 'Relays disagree');
  const sites = new Map();
  for (const event of first.values()) {
    const names = event.tags.filter(t => t[0] === 'd');
    let name;
    if (event.kind === 15128) {
      assert.equal(names.length, 0);
      name = 'root:';
    } else if (event.kind === 35128) {
      assert.equal(names.length, 1);
      name = names[0][1];
      assert.match(name, /^[a-z0-9-]{1,13}$/);
    } else {
      assert.equal(event.kind, 5128);
      name = `snapshot:${event.id}`;
    }
    assert.ok(!sites.has(name), 'Ambiguous site version');
    const files = new Map();
    for (const [tag, path, hash] of event.tags) {
      if (tag !== 'path') continue;
      assert.match(hash, HASH);
      assert.ok(path.startsWith('/') && !files.has(path), 'Invalid manifest path');
      files.set(path, hash);
    }
    assert.ok(files.size, 'Empty site');
    sites.set(name, files);
  }
  for (const name of ['root:', 'beta', 'feature']) {
    assert.ok(sites.get(name)?.has('/index.html'), `Missing ${name} manifest`);
  }
  return sites;
}

function references(sites, html) {
  const read = key => {
    const match = html.match(new RegExp(`<script type="application/json" id="${key}">(.*?)</script>`));
    assert.ok(match, `Missing dashboard ${key}`);
    const rows = JSON.parse(match[1]);
    assert.equal(Object.getPrototypeOf(rows), Object.prototype);
    return rows;
  };
  assert.equal(Object.keys(read('pending')).length, 0, 'Unfinished preview deployment');
  const previews = new Set();
  for (const [branch, sha] of Object.entries(read('previews'))) {
    assert.match(branch, /^(feat|fix|bugfix)\/.+$/);
    assert.match(sha, /^[a-f0-9]{40}$/);
    const name = 'df' + digest(branch).slice(0, 10);
    assert.ok(sites.get(name)?.has('/index.html') && !previews.has(name), 'Missing or ambiguous preview');
    previews.add(name);
  }
  const active = new Set(), eligible = new Set();
  for (const [name, files] of sites) {
    for (const hash of files.values()) {
      active.add(hash);
      if (previews.has(name)) eligible.add(hash);
    }
  }
  // Exclude production, beta, dashboard, snapshots and unrelated named sites.
  for (const [name, files] of sites) {
    if (!previews.has(name)) for (const hash of files.values()) eligible.delete(hash);
  }
  return {active, eligible};
}

async function scan() {
  const events = await Promise.all(RELAYS.map(readRelay));
  const sites = manifests(events);
  const hash = sites.get('feature').get('/index.html');
  const pages = await Promise.all(SERVERS.map(async host => {
    const r = await fetch(`https://${host}/${hash}`, {signal: AbortSignal.timeout(20000)});
    assert.ok(r.ok, `Dashboard unavailable on ${host}`);
    const bytes = Buffer.from(await r.arrayBuffer());
    assert.equal(digest(bytes), hash, 'Dashboard digest mismatch');
    return bytes.toString();
  }));
  return {...references(sites, pages[0]), ids: [...events[0].keys()].sort()};
}

function plan(previous, {active, eligible}, timestamp) {
  assert.equal(Object.getPrototypeOf(previous), Object.prototype);
  const inventory = Object.fromEntries([...eligible].map(hash => [hash, null]));
  const due = [];
  for (const [hash, since] of Object.entries(previous)) {
    assert.match(hash, HASH);
    assert.ok(since === null || (Number.isSafeInteger(since) && since > 0 && since <= timestamp));
    if (active.has(hash)) continue;
    inventory[hash] = since ?? timestamp;
    if (timestamp - inventory[hash] >= 14 * DAY) due.push(hash);
  }
  return {inventory, due};
}

async function remove(host, hash, secret) {
  assert.ok(SERVERS.includes(host));
  assert.match(hash, HASH);
  const created_at = now();
  const auth = nostr.finalizeEvent({
    kind: 24242, created_at, content: 'Delete expired Dogfight preview blob',
    tags: [['t', 'delete'], ['x', hash], ['server', host], ['expiration', String(created_at + 60)]]
  }, secret);
  const response = await fetch(`https://${host}/${hash}`, {
    method: 'DELETE', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: {Authorization: 'Nostr ' + Buffer.from(JSON.stringify(auth)).toString('base64url')}
  });
  console.log(`${host} ${hash} HTTP ${response.status}`);
  assert.ok([200, 204, 404].includes(response.status), `DELETE failed on ${host}`);
}

async function sweep(refs, inventory, due, recheck, erase) {
  // Bound a sweep and re-read both relays immediately before each batch.
  for (let i = 0; i < Math.min(50, due.length); i += 5) {
    const current = await recheck();
    assert.deepEqual(current.ids, refs.ids, 'Manifests changed during cleanup');
    for (const hash of due.slice(i, i + 5)) {
      assert.ok(!current.active.has(hash));
      await Promise.all(SERVERS.map(host => erase(host, hash)));
      delete inventory[hash];
    }
  }
}

async function main([input, output]) {
  const apply = process.env.GITHUB_EVENT_NAME === 'schedule' && process.env.GITHUB_REF === 'refs/heads/main';
  const timestamp = now();
  const previous = fs.existsSync(input) ? JSON.parse(fs.readFileSync(input)) : {checked: timestamp, inventory: {}};
  assert.ok(Number.isSafeInteger(previous.checked) && previous.checked <= timestamp);
  // A missed weekly scan breaks the observation period. Never count an
  // extended outage or a missing inventory towards the grace period.
  if (timestamp - previous.checked > 8 * DAY) {
    for (const hash of Object.keys(previous.inventory)) previous.inventory[hash] = null;
  }
  const refs = await scan();
  const {inventory, due} = plan(previous.inventory, refs, now());
  const report = `${apply ? 'Weekly cleanup' : 'Inventory only'}: ${refs.ids.length} signed manifests, ` +
    `${refs.active.size} active hashes, ${refs.eligible.size} preview-only, ` +
    `${Object.values(inventory).filter(v => v !== null).length} unreferenced, ${due.length} due.`;
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
  if (apply && due.length) {
    const key = process.env.NSITE_SECKEY;
    const secret = HASH.test(key) ? Buffer.from(key, 'hex') : nostr.nip19.decode(key).data;
    assert.equal(nostr.getPublicKey(secret), OWNER, 'Unexpected signing identity');
    await sweep(refs, inventory, due, scan, (host, hash) => remove(host, hash, secret));
  }
  fs.writeFileSync(output, JSON.stringify({checked: now(), inventory}, null, 2) + '\n');
}

module.exports = {manifests, references, plan, sweep, remove};
if (require.main === module) main(process.argv.slice(2)).catch(error => {
  console.error('Blossom inventory aborted:', error.name, error.code || 'check failed');
  process.exitCode = 1;
});
