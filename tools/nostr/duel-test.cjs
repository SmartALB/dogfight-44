'use strict';

// Two real browser processes, local-only relay, no STUN or mining requests.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { WebSocketServer } = require('ws');
const { verifyEvent, finalizeEvent, generateSecretKey, getPublicKey } = require('nostr-tools/pure');
const { v2 } = require('nostr-tools/nip44');
const { once } = require('node:events');
const origin = 'http://127.0.0.1:8045';
const relay = new WebSocketServer({ host: '127.0.0.1', port: 0 });
const browsers = [], errors = [], events = [];
let invite, injected = false, rejectSubscriptions = false;
const signerKey = generateSecretKey();
const signer = getPublicKey(signerKey);

relay.on('connection', socket => {
  socket.on('message', raw => {
    const [op, value, filter] = JSON.parse(raw);
    if (op === 'REQ') {
      if (rejectSubscriptions) {
        socket.send(JSON.stringify(['CLOSED', value, 'auth-required: local test']));
        return;
      }
      socket.target = filter['#p'][0];
      socket.sub = value;
      socket.send(JSON.stringify(['EOSE', value]));
      // Neither a forged signature nor a valid stranger with the wrong link
      // secret may claim the host's seat.
      if (!injected && socket.target === invite.host) {
        injected = true;
        const key = generateSecretKey();
        const content = v2.encrypt(JSON.stringify({
          type: 'hello', secret: 'wrong', expires: invite.expires, proof: null, sdp: ''
        }), v2.utils.getConversationKey(key, socket.target));
        const e = finalizeEvent({ kind: 24444, created_at: Math.floor(Date.now()/1000),
          tags: [['p', socket.target]], content }, key);
        socket.send(JSON.stringify(['EVENT', value, { ...e, sig: '0'.repeat(128) }]));
        socket.send(JSON.stringify(['EVENT', value, e]));
      }
    } else if (op === 'EVENT') {
      assert.equal(value.kind, 24444);
      assert.ok(verifyEvent(value));
      for (const text of [invite.secret, 'v=0', 'a=candidate:', signer]) {
        if (raw.toString().includes(text)) throw Error('Private data exposed to relay');
      }
      events.push(value);
      for (const client of relay.clients) {
        if (client.target !== value.tags[0][1]) continue;
        const frame = JSON.stringify(['EVENT', client.sub, value]);
        client.send(frame);
        client.send(frame); // duplicate relay deliveries
      }
    }
  });
});

async function pilot() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    headless: true, args: ['--enable-gpu', '--use-angle=vulkan', '--enable-features=Vulkan',
      '--use-cmd-decoder=passthrough', '--disable-software-rasterizer'] });
  browsers.push(browser);
  const p = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1100, height: 800 } });
  p.setDefaultTimeout(15000);
  p.on('pageerror', e => errors.push(e.message));
  await p.route('**/*', r => {
    const url = new URL(r.request().url());
    if (url.pathname === '/js/killminer.js') return r.fulfill({ contentType: 'application/javascript', body: '' });
    if (url.origin !== origin || url.pathname.startsWith('/api/')) {
      errors.push('Unexpected request: ' + url.pathname);
      return r.abort();
    }
    return r.continue();
  });
  await p.addInitScript(port => {
    window.WebSocket = class extends WebSocket {
      constructor() { super(`ws://127.0.0.1:${port}`); }
    };
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(options) {
        if (options.iceServers.length) throw Error('Unexpected STUN');
        super(options);
      }
    };
  }, relay.address().port);
  return p;
}

(async () => {
  if (!relay.address()) await once(relay, 'listening');
  const host = await pilot(), guest = await pilot();
  await host.goto(origin);
  await host.selectOption('#opt-mode', 'nostr');
  await host.click('#nostr-create');
  const url = await host.inputValue('#nostr-link');
  const [, pub, secret, expiry] = new URL(url).hash.split('.');
  invite = { host: pub, secret, expires: Number(expiry) };
  await guest.goto(origin + '/#invite=df1.' + pub + '.' + secret + '.1000000000');
  await guest.click('#btn-launch');
  assert.ok(await guest.evaluate(() => !gameActive && !location.hash));
  await guest.goto(url);
  await guest.waitForFunction(() => !location.hash && document.getElementById('nostr-message').textContent === L().invite.guest);
  await guest.click('#plane-next');
  await guest.check('#nostr-login');
  await guest.click('#btn-launch');
  assert.ok(await guest.evaluate(() => !gameActive && document.getElementById('nostr-message').textContent === L().invite.signer));
  await guest.exposeFunction('signTest', draft => finalizeEvent(draft, signerKey));
  await guest.evaluate(() => { window.nostr = { signEvent: window.signTest }; });
  assert.equal(relay.clients.size, 0);
  for (const p of [host, guest]) {
    await p.uncheck('#nostr-stun');
    await p.selectOption('#opt-control', 'keyboard');
    await p.click('#btn-launch');
  }
  for (const p of [host, guest]) await p.waitForFunction(() => flight.ready);
  assert.equal(await host.evaluate(() => planes[1].callsign), 'Nostr ' + signer.slice(0, 10));
  assert.ok(injected && events.length >= 3);
  await host.keyboard.down('Space');
  await host.keyboard.down('x');
  await host.waitForFunction(() => playerPlane.kills === 1);
  await host.keyboard.up('Space');
  await host.keyboard.up('x');
  assert.ok(await guest.evaluate(() => !playerPlane.alive && planes[1].kills === 1));
  assert.equal(await host.evaluate(() => flight.respawn('me262')), false);
  assert.equal(await guest.evaluate(() => document.getElementById('respawn-plane-wrap').hidden), false);
  await guest.selectOption('#respawn-plane', 'p51');
  await guest.keyboard.press('Enter');
  await host.waitForFunction(() => planes[1].alive && planes[1].spec.id === 'p51');
  assert.equal(await guest.evaluate(() => playerPlane.spec.id), 'p51');
  assert.equal(await host.evaluate(() => playerPlane.kills), 1);
  await Promise.all([
    host.evaluate(() => playerPlane.spawn(new THREE.Vector3(0, 700, 180), 0)),
    guest.evaluate(() => playerPlane.spawn(new THREE.Vector3(0, 700, -180), Math.PI))
  ]);
  for (const p of [host, guest]) {
    await p.waitForFunction(() => !playerPlane.alive && !planes[1].alive);
    assert.ok(await p.evaluate(() => document.getElementById('death-sub').textContent.includes(L().causes.midair)));
  }
  assert.equal(await host.evaluate(() => playerPlane.kills), 2);
  assert.equal(await guest.evaluate(() => playerPlane.kills), 1);
  await Promise.all([host.keyboard.press('Enter'), guest.keyboard.press('Enter')]);
  for (const p of [host, guest]) await p.waitForFunction(() => gameActive && playerPlane.alive && planes[1]?.alive);
  assert.equal(relay.clients.size, 0);
  await guest.evaluate(() => openHangar());
  await host.waitForFunction(() => !flight.ready);
  await host.evaluate(() => openHangar());
  await host.click('#btn-launch');
  assert.ok(await host.evaluate(() => !gameActive && !document.getElementById('nostr-link').value));
  rejectSubscriptions = true;
  await host.click('#nostr-create');
  await host.click('#btn-launch');
  await host.waitForFunction(() => document.getElementById('hud-score-right').textContent === L().networkStatus.relay);
  await host.evaluate(() => openHangar());
  assert.deepEqual(errors, []);
  console.log('PASS: private Nostr duel, expired link, invalid events, guest, NIP-07 proof, WebRTC kill, mid-air collision, respawn, cleanup, relay rejection');
})().catch(err => { console.error(err); process.exitCode = 1; })
  .finally(async () => {
    await Promise.all(browsers.map(b => b.close()));
    relay.close();
  });
