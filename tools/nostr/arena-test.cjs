'use strict';

// 3 real Chromium browsers (1 host + 2 guests), loopback-only Nostr relay
// supporting Kind 30078 lobby discovery + Kind 24444 NIP-44 signaling.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { WebSocketServer } = require('ws');
const { verifyEvent } = require('nostr-tools/pure');
const { once } = require('node:events');

const origin = 'http://127.0.0.1:8045';
const relay = new WebSocketServer({ host: '127.0.0.1', port: 0 });
const browsers = [], errors = [];
const storedLobby = new Map(); // pubkey -> latest Kind 30078 event

relay.on('connection', socket => {
  socket.subs = new Map();
  socket.on('message', raw => {
    const [op, a, b] = JSON.parse(raw);
    if (op === 'REQ') {
      socket.subs.set(a, b);
      if (b.kinds?.includes(30078)) {
        for (const ev of storedLobby.values()) {
          if (b['#t'] && !ev.tags.some(t => t[0] === 't' && b['#t'].includes(t[1]))) continue;
          socket.send(JSON.stringify(['EVENT', a, ev]));
        }
      }
      socket.send(JSON.stringify(['EOSE', a]));
    } else if (op === 'EVENT') {
      assert.ok(verifyEvent(a), 'Invalid Nostr event signature');
      if (a.kind === 30078) {
        storedLobby.set(a.pubkey, a);
        for (const client of relay.clients) {
          for (const [sub, filter] of client.subs || []) {
            if (!filter.kinds?.includes(30078)) continue;
            if (filter['#t'] && !a.tags.some(t => t[0] === 't' && filter['#t'].includes(t[1]))) continue;
            client.send(JSON.stringify(['EVENT', sub, a]));
          }
        }
      } else if (a.kind === 24444) {
        for (const text of ['v=0', 'a=candidate:']) {
          if (raw.toString().includes(text)) throw Error('Plaintext SDP/ICE exposed to relay');
        }
        const target = a.tags.find(t => t[0] === 'p')?.[1];
        for (const client of relay.clients) {
          for (const [sub, filter] of client.subs || []) {
            if (filter.kinds?.includes(24444) && filter['#p']?.includes(target)) {
              client.send(JSON.stringify(['EVENT', sub, a]));
            }
          }
        }
      }
      socket.send(JSON.stringify(['OK', a.id, true, '']));
    }
  });
});

async function pilot() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    headless: true,
    args: ['--enable-gpu', '--use-angle=vulkan', '--enable-features=Vulkan',
      '--use-cmd-decoder=passthrough', '--disable-software-rasterizer']
  });
  browsers.push(browser);
  const p = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1100, height: 800 } });
  p.setDefaultTimeout(20000);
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
    Object.defineProperty(window, 'nostr', { value: undefined, writable: false, configurable: false });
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
  const [host, g1, g2] = await Promise.all([pilot(), pilot(), pilot()]);
  await Promise.all([host, g1, g2].map(p => p.goto(origin)));

  // Host creates a public 4-player FFA arena
  await host.selectOption('#opt-mode', 'arena');
  assert.ok(await host.isVisible('#arena-lobby-list'));
  assert.ok(await host.isDisabled('#btn-launch'));
  assert.ok(await host.isHidden('#arena-stun'));
  await host.click('#arena-host');
  assert.ok(await host.isHidden('#arena-lobby-list'));
  await host.click('#arena-advanced summary');
  await host.fill('#arena-name', 'Test Arena 44');
  await host.selectOption('#arena-mode', 'ffa');
  await host.selectOption('#arena-max', '4');
  await host.check('#arena-public');
  await host.uncheck('#arena-stun');
  await host.selectOption('#opt-control', 'keyboard');
  await host.click('#btn-launch');
  await host.waitForFunction(() => flight.ready);

  // Guest 1 & Guest 2 discover the public arena in the lobby and join
  for (const g of [g1, g2]) {
    await g.selectOption('#opt-mode', 'arena');
    await g.click('#arena-advanced summary');
    await g.uncheck('#arena-stun');
    await g.selectOption('#opt-control', 'keyboard');
    await g.waitForFunction(() => document.getElementById('arena-lobby-list').textContent.includes('Test Arena 44'));
    await g.click('.arena-join-btn');
    await g.waitForFunction(() => flight.ready);
  }

  // All 3 pilots see each other (planes.length === 3)
  for (const p of [host, g1, g2]) {
    await p.waitForFunction(() => planes.length === 3);
  }

  const runway = p => p.evaluate(() => {
    const a = playerPlane;
    const field = getAirfieldAt(a.pos.x, a.pos.z);
    if (!a.onGround || !a.gearDown || a.speed !== 0 || a.throttle !== 0 || !field)
      throw Error('Expected stationary runway start with gear down');
    return field.id;
  });
  const starts = await Promise.all([host, g1, g2].map(runway));
  assert.equal(new Set(starts).size, 3);

  // Mutual mid-air collision between host and guest 1; guest 2 stays alive
  await Promise.all([
    host.evaluate(() => playerPlane.spawn(new THREE.Vector3(0, 700, 180), 0)),
    g1.evaluate(() => playerPlane.spawn(new THREE.Vector3(0, 700, -180), Math.PI)),
    g2.evaluate(() => playerPlane.spawn(new THREE.Vector3(600, 700, 0), 0))
  ]);
  await Promise.all([
    host.waitForFunction(() => !playerPlane.alive),
    g1.waitForFunction(() => !playerPlane.alive)
  ]);
  assert.equal(await g2.evaluate(() => playerPlane.alive), true);
  assert.ok(await host.evaluate(() => document.getElementById('death-sub').textContent.includes(L().causes.midair)));
  assert.ok(await g1.evaluate(() => document.getElementById('death-sub').textContent.includes(L().causes.midair)));
  assert.equal(await g1.evaluate(() => document.getElementById('arena-scoreboard').hidden), false);

  // Guest 1 switches aircraft to p51 on death screen and respawns; host & g2 see p51
  await g1.selectOption('#respawn-plane', 'p51');
  await g1.keyboard.press('Enter');
  await host.keyboard.press('Enter');
  await host.waitForFunction(() => playerPlane.alive && planes.some(pl => !pl.isPlayer && pl.alive && pl.spec.id === 'p51'));
  await g2.waitForFunction(() => planes.some(pl => !pl.isPlayer && pl.alive && pl.spec.id === 'p51'));
  assert.deepEqual(await Promise.all([host, g1].map(runway)), starts.slice(0, 2));

  // Guest 2 leaves -> host and guest 1 drop to 2 planes
  await g2.evaluate(() => openHangar());
  await host.waitForFunction(() => planes.length === 2);
  await g1.waitForFunction(() => planes.length === 2);

  // Host leaves -> publishes closed lobby event, guest 1 disconnects
  await host.evaluate(() => openHangar());
  await g1.waitForFunction(() => !flight.ready);
  await g1.evaluate(() => openHangar());
  const finalLobby = JSON.parse([...storedLobby.values()][0].content);
  assert.equal(finalLobby.open, false);
  assert.equal(finalLobby.players, 0);

  // Private 1v1 link test (#arena=df2... with max=2, not listed in public lobby)
  await host.selectOption('#opt-mode', 'arena');
  await host.uncheck('#arena-public');
  await host.click('#arena-create');
  await host.selectOption('#arena-max', '2');
  await host.selectOption('#arena-mode', 'team');
  assert.ok(await host.isHidden('#arena-link'));
  assert.ok(await host.isDisabled('#btn-launch'));
  await host.click('#arena-create');
  const privateUrl = await host.inputValue('#arena-link');
  assert.match(privateUrl, /#arena=df2\.[a-f0-9]{64}\.[a-f0-9]{32}\.\d{10}\.team\.2$/);
  await host.click('#btn-launch');
  await host.waitForFunction(() => flight.ready);
  await g1.goto(privateUrl);
  await g1.waitForFunction(() => !location.hash && document.getElementById('arena-message').textContent === L().arena.guestReady);
  assert.ok(await g1.isHidden('#arena-settings'));
  assert.ok(await g1.isHidden('#arena-lobby-list'));
  if (await g1.isHidden('#arena-stun')) await g1.click('#arena-advanced summary');
  await g1.uncheck('#arena-stun');
  await g1.click('#btn-launch');
  await g1.waitForFunction(() => flight.ready && planes.length === 2);
  await host.waitForFunction(() => planes.length === 2);
  assert.deepEqual(await Promise.all([host, g1].map(runway)), ['allied-main', 'axis-main']);
  await host.keyboard.down('r');
  await host.keyboard.down('s');
  await host.waitForFunction(() => playerPlane.alive && !playerPlane.onGround, null, { timeout: 35000 });
  await host.keyboard.up('s');
  await host.keyboard.up('r');
  await host.keyboard.press('l');
  await g1.waitForFunction(() => planes.some(p => !p.isPlayer && !p.onGround && !p.gearDown));
  await host.evaluate(() => openHangar());
  await g1.waitForFunction(() => !flight.ready);
  await g1.evaluate(() => openHangar());

  assert.deepEqual(errors, []);
  console.log('PASS: Nostr Arena (FFA runway starts, collision, runway respawn with aircraft switch, private team duel, takeoff & gear sync)');
})()
  .catch(err => { console.error(err); process.exitCode = 1; })
  .finally(async () => {
    await Promise.all(browsers.map(b => b.close().catch(() => {})));
    relay.close();
  });
