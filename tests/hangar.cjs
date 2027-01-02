// Real Chromium smoke/layout checks without npm dependencies (Node >= 22).
// Isolated browser profile. Default: block HTTP(S); --flight: use local signaling.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { flags, software, logRenderer } = require('./chromium-renderer.cjs')();

(async () => {
  const tmpRoot = process.env.TEST_TMPDIR || os.tmpdir();
  const profile = fs.mkdtempSync(path.join(tmpRoot, 'dogfight-hangar-'));
  const dataTest = process.argv.includes('--nostr-data');
  const browser = spawn(process.env.CHROMIUM || '/usr/bin/chromium', [
    '--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check',
    ...(process.env.CI ? ['--no-sandbox'] : []),
    ...flags,
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let diagnose;
  let socket, server, relay;
  const timeout = setTimeout(() => { console.error('Chromium test timeout'); browser.kill(); }, 120000);
  try {
    const url = await new Promise((resolve, reject) => {
      let stderr = '';
      browser.stderr.on('data', chunk => {
        stderr += chunk;
        const match = stderr.match(/DevTools listening on (ws:\/\/\S+)/);
        if (match) resolve(match[1]);
      });
      browser.once('error', reject);
      browser.once('exit', code => reject(new Error(`Chromium exited (${code}): ${stderr.slice(-1500)}`)));
    });
    socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    let id = 0, session;
    const pending = new Map(), exceptions = [];
    socket.addEventListener('message', event => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        exceptions.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
      }
    });
    socket.addEventListener('close', () => {
      for (const task of pending.values()) task.reject(new Error('Browser connection closed'));
      pending.clear();
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
    });
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    session = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    const flightTest = dataTest || process.argv.includes('--flight');
    if (dataTest) {
      relay = require('../tools/nostr/local-relay.cjs')(0, true);
      await require('node:events').once(relay, 'listening');
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        // Host has no API, guest has a blocked API and must honor the invite.
        window.RTCPeerConnection = window === top ? undefined : class {
          constructor() { throw Error('Unexpected WebRTC attempt'); }
        };
        window.WebSocket = class extends WebSocket {
          constructor(url) {
            if (window.mockSignerSocket && ['relay.primal.net', 'signer.invalid'].includes(new URL(url).hostname))
              return window.mockSignerSocket(url);
            if (url !== 'ws://127.0.0.1:${relay.address().port}/') throw Error('Unexpected relay');
            super(url);
          }
        };
      ` });
    }
    if (flightTest && !(dataTest && process.argv.includes('--existing-local'))) {
      server = require('../server/local.cjs');
      server.logDirectory = path.join(profile, 'telemetry');
      await new Promise((resolve, reject) => {
        server.once('error', reject).listen(8045, '127.0.0.1', resolve);
      });
    } else if (!flightTest) await send('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] });
    const evaluate = async expression => {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'Evaluation failed');
      return result.result.value;
    };
    diagnose = error => require('./browser-failure.cjs')(send, evaluate, exceptions, error);
    const viewport = async (width, height) => {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    };
    await viewport(1440, 1080);
    const loaded = new Promise(resolve => {
      const handler = event => {
        if (JSON.parse(event.data).method === 'Page.loadEventFired') {
          socket.removeEventListener('message', handler); resolve();
        }
      };
      socket.addEventListener('message', handler);
    });
    await send('Page.navigate', { url: flightTest ? 'http://127.0.0.1:8045/' : pathToFileURL(path.resolve(__dirname, '../index.html')).href });
    await loaded;
    assert.deepEqual(exceptions, [], 'initial runtime errors');
    const shots = process.argv.find(arg => arg.startsWith('--shots='));
    const bots = process.argv.includes('--bots');
    await logRenderer(evaluate, !software || (dataTest && !shots && !bots));
    // Roster transport is covered with isolated relays in tests/squadrons.cjs.
    await evaluate('squadrons.refresh = async () => 0; void 0');
    if (bots) {
      assert.ok(flightTest, 'Use --flight --bots or --nostr-data --bots');
      const run = require('./arena-bots.cjs');
      await evaluate(`(${run.toString()})(${relay?.address().port || 0})`);
      assert.deepEqual(exceptions, []);
      console.log('PASS: arena bots, motion, combat, respawn and slot replacement', dataTest ? 'Nostr' : 'WebRTC');
      return;
    }
    if (shots) {
      const size = Number(shots.split('=')[1]);
      assert.ok(dataTest && [4, 6].includes(size), 'Use --nostr-data --shots=4 or --shots=6');
      const run = require('./nostr-shots.cjs');
      const reports = await evaluate(`(${run.toString()})(${size}, ${relay.address().port})`);
      assert.deepEqual(exceptions, []);
      assert.equal(relay.clients.size, size);
      const expected = reports.reduce((n, r) => n + r.fired, 0);
      for (const [slot, r] of reports.entries()) {
        console.log('Slot', slot, 'fired', r.fired, 'received', r.received, 'applied', r.applied, r.skipped);
        assert.ok(r.fired > 0);
        assert.equal(r.received, expected - r.fired);
        for (const [source, other] of reports.entries()) {
          if (source !== slot) assert.equal(r.receivedFrom[source], other.fired);
        }
        assert.equal(r.received, r.applied);
        assert.equal(r.sent, r.relayAccepted);
        assert.equal(r.queueDrops + r.forwardDrops + r.packetDrops + r.pressureDrops + r.relayRejected, 0);
      }
      console.log('PASS: all', expected * (size - 1), 'shot deliveries over loopback');
      return;
    }
    if (dataTest) {
      await evaluate(`(async () => {
        const id = name => document.getElementById(name);
        id('pilot-open').click();
        await pilotID.checking;
        if (!id('pilot-id').open || id('pilot-connect').hidden || !id('arena-panel').hidden)
          throw Error('Global guest login unavailable');
        id('pilot-extension').click();
        if (!window.nostr && id('pilot-state').textContent !== L().hangar.pilotMissing)
          throw Error('No guidance for missing extension');
        id('pilot-done').click();
        if (id('pilot-id').open || pilotID.selected) throw Error('Guest exit failed');
        id('mode-tab-multi').click();
        if (id('arena-panel').hidden || !id('arena-connection').offsetWidth || !id('opt-mode').closest('label').hidden)
          throw Error('Multiplayer connection not directly accessible');
        id('arena-pilot-open').click();
        if (!id('pilot-id').open) throw Error('Missing arena login');
        id('pilot-close').click();
      })()`);
      console.log('PASS: hangar and arena login, guest exit, visible connection selector');
      const motion = await evaluate(`(() => {
        const buf = new ArenaMotion();
        const pose = () => ({pos: new THREE.Vector3(), vel: new THREE.Vector3(140,0,0), quat: new THREE.Quaternion()});
        const peer = pose(), plane = pose();
        let next = 0, maxBuffer = 0, backwards = 0, maxStep = 0;
        const delays = [0,80,5,85,0,10,75,5];
        for (let now = 0; now <= 12000; now += 10) {
          while (next * 100 + (next < 50 ? delays[next % delays.length] : 0) <= now) {
            peer.time = now;
            peer.pos.x = next * 14;
            buf.push(peer, next, next * 100);
            maxBuffer = Math.max(maxBuffer, buf.buffer);
            next++;
          }
          const x = plane.pos.x;
          buf.render(plane, now, .01);
          if (plane.pos.x < x - .001) backwards++;
          maxStep = Math.max(maxStep, plane.pos.x - x);
        }
        const settled = buf.buffer;
        for (let now = 12010; now <= 15000; now += 10) buf.render(plane, now, .01);
        if (Math.abs(plane.pos.x - (peer.pos.x + 21)) > .01 || buf.rate(15000) !== 0) throw Error('Unbounded extrapolation');
        if (buf.samples.length > 16) throw Error('Unbounded snapshot queue');
        for (let i=0; i<30; i++) {
          peer.time = 16000 + 200*i;
          buf.push(peer, next++, peer.time);
        }
        if (buf.rate(peer.time) !== 5 || buf.buffer < 140) throw Error('5 Hz cadence not detected');
        return { backwards, maxStep, maxBuffer, settled };
      })()`);
      console.log('Nostr synthetic 140 m/s, 10 ms frames:', motion);
      assert.equal(motion.backwards, 0);
      assert.ok(motion.maxStep < 1.7 && motion.maxStep > 1);
      assert.ok(motion.maxBuffer > 130 && motion.maxBuffer <= 260 && motion.settled < 90);
      let events = 0;
      relay.on('connection', client => client.on('message', raw => {
        if (JSON.parse(raw)[0] === 'EVENT') events++;
      }));
      relay.rejectAuth = true;
      await evaluate(`(async () => {
        const id = name => document.getElementById(name);
        id('opt-mode').value = 'arena';
        syncModeOptionVisibility();
        id('arena-endpoint').value = 'ws://127.0.0.1:${relay.address().port}';
        await id('arena-data-test').onclick();
        if (id('arena-data-result').textContent !== L().networkStatus.dataAuth) throw Error('Missing AUTH error');
      })()`);
      assert.equal(events, 0);
      relay.rejectAuth = false;
      await evaluate(`(async () => {
        await document.getElementById('arena-data-test').onclick();
        const result = document.getElementById('arena-data-result').textContent;
        if (!result.includes('NIP-42: 2/2') || !result.includes('RTT')) throw Error(result);
      })()`);
      assert.equal(events, 2);
      console.log('PASS: rejected AUTH blocks publishing, accepted NIP-42 probe sends exactly two events');
      if (process.argv.includes('--identity')) {
        await evaluate(`(async () => {
          // Run the real NIP-46 subscription over simulated relay sockets.
          const id = name => document.getElementById('pilot-' + name);
          const { SimplePool, BunkerSigner, generateSecretKey, getPublicKey, finalizeEvent, nip44 } = DuelCrypto;
          const remote = generateSecretKey(), user = generateSecretKey();
          const pub = getPublicKey(user);
          const fromURI = BunkerSigner.fromURI;
          let secret, listener, client, pairingUri;
          window.signatures = 0;
          BunkerSigner.fromURI = function(key, uri, ...args) {
            pairingUri = uri;
            const u = new URL(uri);
            if (u.searchParams.get('perms') !== 'get_public_key,sign_event:24445,sign_event:42,sign_event:13,nip44_encrypt' ||
                u.hostname !== getPublicKey(key) || !id('qr').src.startsWith('data:image/')) throw Error('QR');
            secret = u.searchParams.get('secret');
            return fromURI.call(this, key, uri, ...args);
          };
          function reply(id, result) {
            const key = nip44.utils.getConversationKey(remote, client);
            const content = nip44.encrypt(JSON.stringify({id, result}), key);
            const event = finalizeEvent({kind:24133, tags:[['p',client]], created_at:Math.floor(Date.now()/1000), content}, remote);
            // Socket delivery is a task, after the new subscription has opened.
            setTimeout(() => listener(event), 15);
          }
          let offline = true, respond = false;
          window.mockSignerSocket = url => {
            const socket = {
              readyState: 1, close() { this.readyState = 3; },
              send(raw) {
                const [op, sub, filter] = JSON.parse(raw);
                if (op !== 'REQ' || !filter['#p']) return;
                client = filter['#p'][0];
                listener = event => socket.onmessage({data:JSON.stringify(['EVENT',sub,event])});
                if (!filter.authors) reply('connect',respond ? secret : 'wrong');
              }
            };
            queueMicrotask(() => offline ? socket.onerror() : socket.onopen());
            return socket;
          };
          let bunkerConnected = false;
          SimplePool.prototype.publish = (urls, event) => {
            client = event.pubkey;
            const key = nip44.utils.getConversationKey(remote, client);
            const req = JSON.parse(nip44.decrypt(event.content,key));
            if (req.method === 'connect') {
              if (req.params[0] !== getPublicKey(remote) || req.params[1] !== 'test-only' ||
                  urls[0] !== 'wss://signer.invalid/') throw Error('Wrong bunker parameters');
              bunkerConnected = true;
              reply(req.id,'ack');
            } else if (req.method === 'get_public_key') reply(req.id,pub);
            else if (req.method === 'sign_event') {
              const template = JSON.parse(req.params[0]);
              if (template.kind !== 24445) throw Error('Unexpected permission');
              signatures++;
              reply(req.id, JSON.stringify(finalizeEvent(template,user)));
            } else throw Error('Unknown signer method');
            return [Promise.resolve('')];
          };
          let queriedRelays = [];
          SimplePool.prototype.get = async (urls) => {
            queriedRelays = urls;
            return finalizeEvent({ kind:0, tags:[], created_at:Math.floor(Date.now()/1000),
              content: JSON.stringify({display_name:'AmberTest'}) },user);
          };
          const run = button => Promise.race([id(button).onclick(), new Promise((_,reject) =>
            setTimeout(() => reject(Error('Signer timeout: '+button+' '+id('state').textContent)),4000))]);
          await run('amber');
          if (!id('qr').hidden || id('state').textContent !== L().hangar.pilotOffline) throw Error('Offline QR shown');
          offline = false;
          id('open').click();
          Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (Linux; Android 14)' });
          const pending = id('amber').onclick();
          await new Promise(resolve => setTimeout(resolve,1300));
          delete navigator.userAgent;
          const amberLink = id('open-amber');
          if (amberLink.hidden || amberLink.getAttribute('href') !== pairingUri ||
              amberLink.textContent !== L().hangar.pilotOpenAmber) throw Error('Missing Android Amber link');
          if (id('qr').hidden || !id('diagnosis').textContent.includes('relay.primal.net: ✓') ||
              !id('diagnosis').textContent.includes(L().hangar.pilotUnmatched)) throw Error('Missing pairing diagnostics');
          const field = id('uri');
          if (id('pairing').hidden || !field.readOnly || field.value !== pairingUri ||
              !field.value.startsWith('nostrconnect://')) throw Error('Missing pairing URL');
          let copied;
          Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
            writeText: async value => { copied = value; }
          }});
          try {
            await run('copy');
            if (copied !== pairingUri || id('copy-status').textContent !== L().hangar.pilotCopied)
              throw Error('Pairing copy failed');
            navigator.clipboard.writeText = async () => { throw Error('Denied'); };
            await run('copy');
            if (field.selectionStart !== 0 || field.selectionEnd !== pairingUri.length ||
                id('copy-status').textContent !== L().hangar.pilotManual) throw Error('Manual copy failed');
          } finally { delete navigator.clipboard; }
          id('close').click();
          await Promise.race([pending,new Promise((_,reject) => setTimeout(() => reject(Error('Cancellation timeout')),2000))]);
          if (!amberLink.hidden || amberLink.hasAttribute('href')) throw Error('Amber link retained after cancellation');
          if (pilotID.selected || !id('qr').hidden || field.value || !id('pairing').hidden ||
              id('copy-status').textContent) throw Error('Closing dialog left pairing active');
          respond = true;
          await run('amber');
          if (field.value || !id('pairing').hidden) throw Error('Pairing URL retained after sign-in');
          if (!queriedRelays.includes('wss://purplepag.es') || !queriedRelays.includes('wss://nos.lol'))
            throw Error('Missing extra profile relays');
          if (!id('state').textContent.includes('AmberTest') || !id('qr').hidden) throw Error('Amber pairing failed: '+id('state').textContent);
          const record = () => new Promise((resolve,reject) => {
            const open = indexedDB.open('dogfight44-amber');
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const db = open.result;
              const req = db.transaction('pairings').objectStore('pairings').get('amber');
              req.onsuccess = () => { resolve(req.result); db.close(); };
              req.onerror = () => reject(req.error);
            };
          });
          window.readPairing = record;
          if (id('password') || id('remember').checked || await record()) throw Error('Storage not opt-in');
          id('remember').checked = true;
          await id('remember').onchange();
          const stored = await record();
          if (!stored || stored.key.extractable || stored.key.algorithm.name !== 'AES-GCM' ||
              !(stored.cipher instanceof ArrayBuffer) || stored.iv.length !== 12) throw Error('Unprotected pairing');
          window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted:true}));
          if (pilotID.selected) throw Error('Session not closed on pagehide');
          window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true}));
          await pilotID.checking;
          if (!id('state').textContent.includes('AmberTest') || !id('remember').checked) throw Error('Amber restore failed');
          const getKey = BunkerSigner.prototype.getPublicKey;
          let release, started;
          const blocked = new Promise(resolve => { started = resolve; });
          BunkerSigner.prototype.getPublicKey = () => new Promise(resolve => { release = resolve; started(); });
          window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted:true}));
          id('open').click();
          await blocked;
          const restoring = pilotID.checking;
          if (!id('stop').offsetWidth) throw Error('Restore cannot be cancelled');
          id('stop').click();
          if (id('connect').hidden || pilotID.selected || pilotID.checking) throw Error('Restore still blocking login');
          BunkerSigner.prototype.getPublicKey = getKey;
          respond = false;
          const previous = pairingUri;
          const fresh = id('amber').onclick();
          await new Promise(resolve => setTimeout(resolve,150));
          release(pub);
          await restoring;
          if (!id('qr').offsetWidth || !field.value || field.value === previous) throw Error('Missing fresh QR');
          id('close').click();
          await fresh;
          await run('forget');
          id('open').click();
          id('bunker').open = true;
          const bunker = id('bunker-url');
          const error = id('bunker-error');
          bunker.value = 'nostrconnect://invalid';
          id('bunker-submit').click();
          if (!error.offsetWidth || !bunker.value || error.textContent !== L().hangar.pilotBunkerScheme)
            throw Error('Missing inline URL guidance');
          bunker.value = 'bunker://' + getPublicKey(remote) + '?relay=http://invalid.test';
          await run('bunker-submit');
          if (pilotID.selected || !bunker.value || error.textContent !== L().hangar.pilotBunkerRelays)
            throw Error('Unsafe bunker URL accepted');
          bunker.value = 'bunker://' + getPublicKey(remote) + '?relay=wss%3A%2F%2Fsigner.invalid&secret=test-only';
          bunker.dispatchEvent(new Event('input'));
          offline = true;
          await run('bunker-submit');
          if (!bunker.value || !error.offsetWidth || error.textContent !== L().hangar.pilotBunkerOffline || bunkerConnected)
            throw Error('Missing offline feedback or retry');
          offline = false;
          await run('bunker-submit');
          if (bunker.value || error.textContent || !bunkerConnected || !pilotID.label) throw Error('Bunker connection failed');
          id('close').click();
          id('remember').checked = true;
          await id('remember').onchange();
          window.dispatchEvent(new PageTransitionEvent('pagehide', {persisted:true}));
          window.dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true}));
          await pilotID.checking;
          if (!pilotID.label || !id('remember').checked) throw Error('Bunker restore failed');
          id('remember').checked = false;
          await id('remember').onchange();
          if (await record() || !pilotID.selected) throw Error('Opt-out should retain only this session');
          const host = getPublicKey(generateSecretKey()), expires = Math.floor(Date.now()/1000)+7200;
          const proof = await pilotID.sign({host,expires,pub:client});
          if (pilotID.verified(proof,host,expires,client) !== '✓ AmberTest' || pilotID.verified(proof,client,expires,client) ||
              pilotID.verified(proof,host,expires,host)) throw Error('Invalid host or session binding');
          const nameless = finalizeEvent({ kind:24445, content:'Dogfight 44: pilot identity',
            created_at:Math.floor(Date.now()/1000),
            tags:[['arena',host],['p',client],['expiration',String(expires)],['name','']] },user);
          if (pilotID.verified(nameless,host,expires,client) !== '✓ ' + DuelCrypto.npubEncode(pub).slice(0,14) + '…')
            throw Error('Missing npub fallback for nameless profile');
          const fake = JSON.parse(JSON.stringify(proof));
          fake.tags[3][1] = 'FakeName';
          if (pilotID.verified(fake,host,expires,client)) throw Error('Accepted tampered name');
          signatures = 0;
        })()`);
        console.log('PASS: simulated Amber, blocked restore cancellation, fresh QR, bunker login, encrypted restore, opt-out and tamper rejection');
      }
      await evaluate(`(async () => {
        const id = (name, w = window) => w.document.getElementById(name);
        const endpoint = 'ws://127.0.0.1:${relay.address().port}';
        id('opt-mode').value = 'arena';
        syncModeOptionVisibility();
        id('arena-host').click();
        const select = (value, w = window) => {
          const el = id('arena-preset', w);
          el.value = value;
          el.dispatchEvent(new w.Event('change'));
        };
        select('oa');
        if (id('arena-data-result').textContent || id('arena-endpoint').value !== 'wss://relay.openagents.com') throw Error('Stale preset');
        id('arena-create').click();
        const listed = id('arena-link').value;
        if (!listed.endsWith('.oa') || listed.includes('openagents')) throw Error('Preset ID missing');
        const check = document.createElement('iframe');
        const ready = new Promise(resolve => check.onload = resolve);
        check.src = listed;
        document.body.appendChild(check);
        await ready;
        const invited = check.contentWindow;
        if (id('arena-preset', invited).value !== 'oa' || !id('arena-endpoint', invited).readOnly) throw Error('Preset not applied');
        if (id('arena-invite', invited).hidden || !id('arena-roles', invited).hidden ||
            !id('arena-transport', invited).hidden || !id('arena-preset-label', invited).hidden ||
            !id('arena-summary', invited).textContent.includes('relay.openagents.com') ||
            id('btn-launch', invited).textContent !== invited.eval('L().hangar.arenaJoin'))
          throw Error('Preset invitation not simplified');
        select('ditto', invited);
        if (!id('btn-launch', invited).disabled || !id('arena-message', invited).textContent.includes('openagents')) throw Error('Mismatch not blocked');
        select('oa', invited);
        if (id('btn-launch', invited).disabled) throw Error('Matching relay blocked');
        id('arena-back', invited).click();
        if (!id('arena-invite', invited).hidden || id('arena-roles', invited).hidden ||
            !id('btn-launch', invited).disabled) throw Error('Invitation not dismissed');
        check.remove();
        select('');
        if (id('arena-link').value || id('arena-endpoint').value !== endpoint) throw Error('Stale invite or lost custom address');
        id('arena-create').click();
        const invite = id('arena-link').value;
        if (!invite.includes('#arena=dn1.') || invite.includes(endpoint)) throw Error('Invalid invitation');
        id('arena-endpoint').value = 'wss://nos.lol';
        id('btn-launch').click();
        if (arenaFlight.active || id('arena-message').textContent !== L().arena.dataInvalid) throw Error('Public relay accepted');
        id('arena-endpoint').value = endpoint;
        id('liveries').querySelector('button:last-of-type').click();
        id('btn-launch').click();
        const frame = document.createElement('iframe');
        const loaded = new Promise(resolve => frame.onload = resolve);
        frame.src = invite;
        document.body.appendChild(frame);
        await loaded;
        const guest = frame.contentWindow;
        if (id('arena-connection', guest).value !== 'nostr') throw Error('Guest mode mismatch');
        if (id('arena-address', guest).hidden) throw Error('Missing custom relay address');
        id('arena-endpoint', guest).value = endpoint;
        await guest.eval('pilotID.checking');
        await guest.eval("selectedSpecId = 'ho229'; updateHangarBrief(); startArena()");
        if (guest.eval('arenaFlight.active') || !id('pilot-id', guest).open ||
            !id('arena-aircraft', guest).textContent.includes(guest.eval('L().arena.aircraftLogin')))
          throw Error('Guest Horten launch not blocked');
        id('pilot-done', guest).click();
        if (window.signatures !== undefined) {
          await guest.eval(\`(async () => {
            const key = DuelCrypto.generateSecretKey();
            let deny = true;
            window.nostr = {
              getPublicKey: async () => DuelCrypto.getPublicKey(key),
              signEvent: async event => {
                if (deny) { deny = false; throw Error('Denied'); }
                return DuelCrypto.finalizeEvent(event,key);
              }
            };
            DuelCrypto.SimplePool.prototype.get = async () => DuelCrypto.finalizeEvent({
              kind:0,tags:[],created_at:Math.floor(Date.now()/1000),content:JSON.stringify({name:'GuestTest',picture:'https://example.invalid/pilot.png'})
            },key);
            document.getElementById('pilot-open').click();
            if (document.getElementById('pilot-connect').firstElementChild.id !== 'pilot-extension')
              throw Error('Browser signer not preferred');
            await document.getElementById('pilot-extension').onclick();
            if (!document.getElementById('pilot-label-top').textContent.includes('GuestTest') ||
                document.getElementById('pilot-avatar-choice').hidden || document.getElementById('pilot-photo').hasAttribute('src'))
              throw Error('Profile display or image consent failed');
            document.getElementById('pilot-done').click();
            await startArena();
            if (arenaFlight.active || !document.getElementById('pilot-state').textContent.includes(L().hangar.pilotDenied))
              throw Error('Denied login did not block launch');
          })()\`);
        }
        guest.eval("selectedSpecId = 'fw190d9'; updateAircraftPreview()");
        id('liveries', guest).children[guest.eval("aircraftLiveries('fw190d9').indexOf('jv44')")].click();
        id('btn-launch', guest).click();
        const wait = async fn => {
          const end = performance.now() + 10000;
          while (!fn()) {
            if (performance.now() > end) throw Error('Nostr timeout: ' + fn + ' ' + id('hud-score-right').textContent + ' / ' + id('hud-score-right', guest).textContent);
            await new Promise(resolve => setTimeout(resolve, 50));
          }
        };
        await wait(() => arenaFlight.isHostWithGuests && guest.eval('arenaFlight.ready && planes.length === 2'));
        if (!playerPlane.markings.liveryId || guest.eval('planes[1].markings.liveryId') !== playerPlane.markings.liveryId ||
            !planes[1].markings.liveryId || guest.eval('playerPlane.markings.liveryId') !== planes[1].markings.liveryId)
          throw Error('Arena livery mismatch');
        if (planes[1].spec.id !== 'fw190d9' || planes[1].markings.liveryId !== 'jv44')
          throw Error('Missing JV 44 guest');
        playerPlane.pos.x = 130;
        guest.eval('playerPlane.pos.x = -145');
        await wait(() => planes[1].pos.x < -100 && guest.eval('planes[1].pos.x') > 100);
        if (!id('arena-route').textContent.startsWith('NOSTR')) throw Error('Wrong route');
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyN' }));
        await wait(() => id('arena-route').textContent.includes('kB/s'));
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyN' }));
        const click = HTMLAnchorElement.prototype.click;
        let download;
        try {
          HTMLAnchorElement.prototype.click = function () { download = this.href; };
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyN', shiftKey: true }));
        } finally { HTMLAnchorElement.prototype.click = click; }
        if (!download?.startsWith('blob:')) throw Error('Missing relay export');
        const report = await (await fetch(download)).json();
        if (report.role !== 'host' || !report.samples.length || !report.accepted || !report.received)
          throw Error('Missing relay statistics');
        await wait(() => [window, guest].every(w => /RTT \\d+ ms .* Hz\\s+Jitter \\d+ .* Buf \\d+ ms/.test(id('arena-route', w).textContent)));
        playerPlane.spawn(new THREE.Vector3(0, 700, 100), 0);
        guest.eval('playerPlane.spawn(new THREE.Vector3(0, 700, -100), Math.PI); playerPlane.hp = 1');
        await wait(() => Math.abs(guest.eval('planes[1].pos.x')) < 10 && planes[1].hp === 1);
        fireProjectile(playerPlane, false, 2);
        await wait(() => playerPlane.kills === 1 && !planes[1].alive);
        const respawnPicker = id('respawn-plane', guest);
        if (!respawnPicker.options.length || [...respawnPicker.options].some(o => o.textContent.includes('undefined')))
          throw Error('Malformed respawn aircraft option');
        const signed = window.signatures !== undefined;
        for (const spec of ['ho229', 'meteor', 'spitfire', 'me410']) {
          if ([...respawnPicker.options].some(o => o.value === spec) !== signed)
            throw Error('Picker does not match pilot proof: ' + spec);
          if (!signed && guest.eval('flight').respawn(spec)) throw Error('Unsigned respawn: ' + spec);
        }
        if (signed) guest.eval("localLiveries.set('ho229', 'gothaV3')");
        respawnPicker.value = signed ? 'ho229' : 'fw190d9';
        id('btn-respawn', guest).click();
        await wait(() => planes[1].alive && planes[1].spec.id === (signed ? 'ho229' : 'fw190d9'));
        const paint = signed ? 'gothaV3' : 'jv44';
        if (planes[1].markings.liveryId !== paint || guest.eval('playerPlane.markings.liveryId') !== paint ||
            !!planes[1].spec.radarStealth !== signed) throw Error('Respawn paint or stealth mismatch');
        if (window.signatures !== undefined) {
          if (signatures !== 1 || planes[1].callsign !== '✓ GuestTest' ||
              guest.eval('planes[1].callsign') !== '✓ AmberTest' ||
              guest.eval('playerPlane.callsign') !== '✓ GuestTest') throw Error('Identity mismatch after respawn');
          const prevCam = inputOpts.cameraMode;
          inputOpts.cameraMode = 'chase';
          updateMarkers();
          const selfLabel = document.querySelector('#markers-layer .tgt-marker.self .tgt-pill')?.textContent;
          inputOpts.cameraMode = 'cockpit';
          updateMarkers();
          const cockpitSelf = document.querySelector('#markers-layer .tgt-marker.self');
          inputOpts.cameraMode = prevCam;
          if (selfLabel !== '✓ AmberTest' || cockpitSelf) throw Error('Chase self label mismatch: ' + selfLabel);
          id('pilot-remember').checked = true;
          await id('pilot-remember').onchange();
          if (!await readPairing()) throw Error('Pairing not stored');
          await id('pilot-logout').onclick();
          if (await readPairing() || pilotID.selected) throw Error('Pairing not forgotten');
        }
      })()`);
      assert.equal(relay.clients.size, 2);
      for (const client of relay.clients) client.terminate();
      await evaluate(`new Promise(resolve => setTimeout(resolve, 300))`);
      assert.equal(await evaluate(`arenaFlight.active || document.querySelector('iframe').contentWindow.eval('arenaFlight.active')`), false);
      assert.deepEqual(exceptions, []);
      console.log('PASS: private Nostr invite, motion, kill, respawn, relay shutdown without WebRTC');
      return;
    }
    if (flightTest) {
      // Exercise the real hangar controls without contacting a public STUN/TURN service.
      await evaluate(`(async () => {
        const byId = id => document.getElementById(id);
        const mode = byId('arena-connection'), button = byId('arena-test');
        const result = () => byId('arena-test-result').textContent;
        const original = window.RTCPeerConnection;
        const originalFetch = window.fetch, originalConfirm = window.confirm;
        const ipButton = byId('arena-ip-test'), ipOutput = byId('arena-ip-result');
        const tr = L().hangar;
        const requests = [];
        let ips = ['192.0.2.1', '2001:db8::1'];
        let answers = ['192.0.2.1', '2001:0db8:0:0:0:0:0:1'];
        window.fetch = async (url, opts) => {
          requests.push({url, opts});
          return new Response(answers[url.includes('api6.') ? 1 : 0]);
        };
        async function compare() {
          ipButton.click();
          await new Promise(resolve => {
            if (!ipButton.disabled) return resolve();
            const observer = new MutationObserver(() => {
              if (!ipButton.disabled) { observer.disconnect(); resolve(); }
            });
            observer.observe(ipButton, { attributes: true, attributeFilter: ['disabled'] });
          });
          if (/192[.]0[.]2|2001:/.test(ipOutput.textContent)) throw Error('IP disclosure');
          return ipOutput.textContent;
        }
        const created = [];
        let types = ['host', 'srflx'];
        window.RTCPeerConnection = class {
          constructor(config) { this.config = config; created.push(this); }
          getConfiguration() { return this.config; }
          createDataChannel() {}
          close() { this.closed = true; }
          async setLocalDescription() {
            if (!types) return;
            for (const [i, type] of types.entries()) this.onicecandidate({ candidate: {
              type, candidate: 'fixture', address: ips[i], protocol: 'udp',
              relayProtocol: type === 'relay' ? 'tls' : undefined
            } });
            this.onicecandidate({ candidate: null });
          }
        };
        try {
          button.click();
          if (!result().includes(L().hangar.testPublic) || result().includes('192.0.2.1')) throw Error('STUN result');
          types = [];
          button.click();
          if (!result().includes(L().hangar.testNone)) throw Error('No candidates');
          if (!(await compare()).includes(tr.ipNoStun) || requests.length) throw Error('Unexpected HTTPS request');
          types = ['srflx', 'srflx'];
          const match = await compare();
          if (!match.includes('IPv4: ' + tr.ipMatch) || !match.includes('IPv6: ' + tr.ipMatch) ||
              requests.length !== 2 || requests.some(({url,opts}) =>
                !['https://api.ipify.org/', 'https://api6.ipify.org/'].includes(url) ||
                opts.credentials !== 'omit' || opts.referrerPolicy !== 'no-referrer' ||
                opts.cache !== 'no-store' || opts.redirect !== 'error')) throw Error('Dual stack IP check');
          answers = ['192.0.2.1', 'not an IP'];
          ips.push('192.0.2.2');
          types.push('srflx');
          const mismatch = await compare();
          if (!mismatch.includes('IPv4: ' + tr.ipDifferent) || !mismatch.includes('IPv6: ' + tr.ipNoHttps) ||
              !mismatch.includes(tr.ipWarning)) throw Error('Missing IP warning');
          let prompts = 0;
          window.confirm = () => { prompts++; return false; };
          const invite = nostrArena.createHostRoom();
          if (nostrArena.take() || prompts !== 1) throw Error('Bypassed IP warning');
          window.confirm = () => true;
          if (nostrArena.take() !== invite) throw Error('IP test consumed the invitation');
          invite.key.fill(0);
          let signal;
          window.fetch = (_, opts) => new Promise((resolve, reject) => {
            signal = opts.signal;
            signal.addEventListener('abort', () => reject(Error('cancelled')));
          });
          ipButton.click();
          mode.value = 'relay';
          mode.onchange();
          if (!signal?.aborted || ipOutput.textContent || !byId('arena-ip-check').hidden) throw Error('IP test cancellation');
          const before = created.length;
          ipButton.click();
          button.click();
          if (created.length !== before || result() !== L().arena.turnInvalid) throw Error('Invalid TURN');
          byId('turn-url').value = 'turns:example.invalid:443?transport=tcp';
          byId('turn-user').value = 'fixture';
          byId('turn-password').value = 'fixture-password';
          types = ['relay'];
          button.click();
          if (!result().includes(L().hangar.testRelay) || !result().includes('TLS') ||
              result().includes('fixture')) throw Error('Relay diagnostics');
          types = ['relay', 'host'];
          button.click();
          if (result() !== L().hangar.testNoRelay) throw Error('Mixed candidates');
          types = null;
          button.click();
          if (!button.disabled) throw Error('Probe not running');
          mode.value = 'direct';
          mode.onchange();
          if (result() || button.disabled || created.some(pc => !pc.closed) ||
              created.slice(before).some(pc => pc.config.iceTransportPolicy !== 'relay')) throw Error('Cleanup or direct fallback');
        } finally {
          window.RTCPeerConnection = original;
          window.fetch = originalFetch;
          window.confirm = originalConfirm;
        }
      })()`);
      console.log('PASS: WebRTC diagnostics, IPv4/IPv6 comparisons, mismatch prompt, relay isolation, redaction and cancellation');
      const logging = process.argv.includes('--telemetry');
      await evaluate(`(async () => {
        const second = document.createElement('iframe');
        second.width = 480;
        second.height = 320;
        const loaded = new Promise(resolve => second.onload = resolve);
        second.src = location.href;
        document.body.appendChild(second);
        await loaded;
        const wing = second.contentWindow;
        const wait = async fn => {
          const end = performance.now() + 18000;
          while (!fn()) {
            if (performance.now() > end) throw Error('Flight timeout: ' + fn + ' ' +
              document.getElementById('hud-score-right').textContent + ' / ' +
              wing.document.getElementById('hud-score-right').textContent);
            await new Promise(resolve => setTimeout(resolve, 100));
          }
        };
        const launch = w => {
          w.document.getElementById('opt-mode').value = 'flight';
          w.syncModeOptionVisibility();
          w.document.getElementById('opt-flight-log').checked = ${logging};
          w.document.getElementById('btn-launch').click();
        };
        document.getElementById('liveries').querySelector('button:last-of-type').click();
        launch(window);
        await wait(() => gameActive && planes.length === 1);
        wing.document.getElementById('plane-next').click();
        wing.document.getElementById('liveries').children[1].click();
        launch(wing);
        await wait(() => flight.ready && wing.eval('flight.ready'));
        if (!playerPlane.markings.liveryId || wing.eval('planes[1].markings.liveryId') !== playerPlane.markings.liveryId ||
            !planes[1].markings.liveryId || wing.eval('playerPlane.markings.liveryId') !== planes[1].markings.liveryId)
          throw Error('Remote livery mismatch');
        // Separate the head-on spawn lanes before waiting for telemetry samples.
        playerPlane.pos.x = 130;
        wing.eval('playerPlane.pos.x = -145');
        if (${logging}) await new Promise(resolve => setTimeout(resolve, 5200));
        const third = new EventSource('/api/flight');
        const response = await new Promise((resolve, reject) => {
          third.onmessage = event => resolve(JSON.parse(event.data));
          third.onerror = () => reject(Error('Third seat request failed'));
        });
        third.close();
        if (response.type !== 'full') throw Error('Arena capacity exceeded');
        if (planes.length !== 2 || planes[1].spec.id !== wing.eval('playerPlane.spec.id') ||
            wing.eval('planes[1].spec.id') !== playerPlane.spec.id) throw Error('Aircraft mismatch');
        await wait(() => planes[1].pos.x < -100 && wing.eval('planes[1].pos.x') > 100);
        if (matchEnded || projectiles.length) throw Error('Unexpected combat');
        // Put both aircraft on a short head-on pass. Use the real weapon,
        // channel and swept hit test, not a synthetic network kill message.
        playerPlane.spawn(new THREE.Vector3(0, 700, 100), 0);
        wing.eval('playerPlane.spawn(new THREE.Vector3(0, 700, -100), Math.PI); playerPlane.hp = 1');
        await wait(() => Math.abs(wing.eval('planes[1].pos.x')) < 10 && planes[1].hp === 1);
        fireProjectile(playerPlane, false, 2);
        await wait(() => playerPlane.kills === 1 && !planes[1].alive);
        if (!wing.eval('!gameActive && !matchEnded && planes[1].kills === 1 && !playerPlane.alive')) {
          throw Error('Kill not mirrored');
        }
        if (wing.document.querySelector('#respawn-plane option[value="ho229"]') ||
            wing.eval("flight.respawn('ho229')")) throw Error('LAN Horten respawn');
        if (wing.eval("flight.respawn('me262')")) throw Error('LAN jet respawn');
        wing.document.getElementById('respawn-plane').value = 'p38';
        wing.document.getElementById('btn-respawn').click();
        await wait(() => planes[1].alive && planes[1].hp === planes[1].spec.hp);
        if (planes[1].spec.id !== 'p38' || planes[1].spec.radarStealth ||
            wing.document.getElementById('hud-plane-name').textContent !== planes[1].spec.name.toUpperCase() ||
            wing.eval('playerPlane.callsign') !== wing.eval('L().you') + ' (' + planes[1].spec.name + ')') {
          throw Error('Respawn aircraft, HUD or callsign mismatch');
        }
        if (!wing.eval('gameActive && playerPlane.alive && planes[1].kills === 1') ||
            playerPlane.kills !== 1 || !flight.ready) throw Error('Respawn lost score or session');
        if (!${logging}) {
          wing.eval("playerPlane.takeDamage(40, planes[1], true, 'wingL')");
          await wait(() => planes[1].wingMarks > 0);
          wing.eval("playerPlane.parts.wingL = 10; playerPlane.takeDamage(80, planes[1], true, 'wingL')");
          await wait(() => planes[1].brokenWing === 'wingL' && playerPlane.kills === 2);
          if (planes[1].parts.engineL || !planes[1].parts.engineR) throw Error('Detached engine mismatch');
          wing.respawnPlayer();
          await wait(() => planes[1].alive && !planes[1].wingMarks && !planes[1].brokenWing);
        }
        wing.openHangar();
        await wait(() => planes.length === 1 && !flight.ready);
        openHangar();
        document.getElementById('opt-mode').value = 'duel';
        syncModeOptionVisibility();
        startArena();
        if (planes.length !== 2 || gameMode !== 'duel') throw Error('Duel failed');
        openHangar();

        // Use real WebRTC between the two frames, with in-memory signaling only.
        const room = { arena: true, mode: 'ffa', max: 2, name: 'Local',
          rtcConfig: { iceTransportPolicy: 'all', iceServers: [] } };
        let host, receiveOffer;
        nostrArena.take = () => ({ ...room, slot: 0 });
        nostrArena.host = (_, callbacks) => {
          host = callbacks;
          return { close() {}, clearPending() {}, setPlayers() {},
            sendOffer: (_, sdp) => receiveOffer({ type: 'offer', sdp }) };
        };
        const guest = wing.eval('nostrArena');
        guest.take = () => ({ ...room, slot: 1 });
        guest.join = (_, receive) => {
          receiveOffer = receive;
          return { close() {}, publish: (type, sdp) => host.onAnswer('guest', { type, sdp }) };
        };
        for (const w of [window, wing]) {
          w.document.getElementById('opt-mode').value = 'arena';
          w.startArena();
        }
        await host.onHello('guest');
        const route = w => w.document.getElementById('arena-route');
        await wait(() => [window, wing].every(w => !route(w).hidden && route(w).textContent.startsWith('HOST ')));
        await wait(() => planes.length === 2 && wing.eval('planes.length === 2'));
        if (planes[1].spec.id !== 'p38' || planes[1].spec.radarStealth) throw Error('Guest arena aircraft mismatch');
        for (const [victim, shooter, key] of [[wing, window, 'wingR'], [window, wing, 'wingL']]) {
          victim.eval('playerPlane.spawn(new THREE.Vector3(0, 1300, 0), 0)');
          await wait(() => shooter.eval('planes[1].pos.y > 1000'));
          victim.eval("playerPlane.takeDamage(40, planes[1], true, '" + key + "')");
          await wait(() => shooter.eval('planes[1].wingMarks') > 0);
          if (key === 'wingL') {
            // A later fuselage hit must not steal credit for an overload break.
            victim.eval("playerPlane.parts.wingL = 1; playerPlane.takeDamage(1, null); playerPlane.gForce = 8; playerPlane.stressWings(0.25)");
          } else {
            victim.eval("playerPlane.parts.wingR = 10; playerPlane.takeDamage(80, planes[1], true, 'wingR')");
          }
          await wait(() => shooter.eval('planes[1].brokenWing') === key && shooter.eval('planes[1].dyingTimer') > 0);
          if (!victim.eval("!playerPlane.alive && playerPlane.hp > 0 && planes[1].kills === 1") ||
              shooter.eval('playerPlane.kills') !== 1) throw Error('Arena wing kill credit');
          if (victim.eval("flight.respawn('ho229')")) throw Error('Guest WebRTC Horten respawn');
          const next = key === 'wingR' ? 'fw190' : 'p38';
          victim.document.getElementById('respawn-plane').value = next;
          victim.respawnPlayer();
          await wait(() => shooter.eval('planes[1].alive && !planes[1].wingMarks && !planes[1].brokenWing'));
          if (shooter.eval('planes[1].spec.id') !== next ||
              shooter.eval('planes[1].spec.radarStealth')) throw Error('Arena stealth mismatch');
        }
        for (const w of [wing, window]) {
          w.document.getElementById('opt-mode').value = 'duel';
          w.openHangar();
          if (!route(w).hidden || route(w).textContent) throw Error('Stale network route');
        }
      })()`);
      assert.deepEqual(exceptions, []);
      if (logging) {
        const files = fs.readdirSync(server.logDirectory);
        assert.equal(files.length, 1);
        const file = path.join(server.logDirectory, files[0]);
        const read = () => fs.readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line));
        const final = () => read().filter(r => r.reason !== 'sample');
        for (let n = 0; n < 50 && final().length < 2; n++) await new Promise(resolve => setTimeout(resolve, 50));
        assert.equal(final().length, 2);
        assert.ok(read().some(r => r.reason === 'sample'));
        const shooter = final().find(r => r.kills === 1);
        const target = final().find(r => r.deaths === 1);
        assert.equal(target.reason, 'hangar');
        assert.equal(shooter.reason, 'left');
        assert.ok(shooter.shots > 0 && shooter.hits === 1);
        assert.equal(target.respawns, 1);
        assert.equal(target.damage, 1);
        assert.equal(Object.keys(target.causes).length, 1);
        assert.equal(Object.keys(target.zones).length, 1);
        assert.ok(final().every(r => r.pings && r.updates && r.sentBytes && r.receivedBytes && r.jitterMs !== null));
        const { summarize } = require('../server/report.cjs');
        assert.match(summarize(read()), /counts agree/);
        assert.match(summarize([target]), /Incomplete/);
        assert.match(summarize([target, { ...shooter, kills: 2 }]), /score mismatch/);
        console.log('PASS: local telemetry', final());
      } else assert.equal(fs.existsSync(server.logDirectory), false);
      console.log('PASS: WebRTC pairing, capacity, movement, wing damage, overload credit, kill, respawn, disconnect, single player');
      return;
    }
    assert.equal(await evaluate('document.querySelectorAll(".plane-card").length'), 37);
    await evaluate(`(() => {
      const locked = ['beaufighter','he162','ho229','il2','ki45','ki51','me262','me410','meteor','spitfire'];
      const cards = () => [...document.querySelectorAll('.plane-card:disabled')];
      if (cards().map(c => c.value).sort().join() !== locked.join()) throw Error('Guest aircraft list');
      const initial = selectedSpecId;
      const panel = document.getElementById('markings-panel');
      const summary = panel.querySelector('summary');
      const emblem = document.getElementById('marking-emblem');
      summary.click();
      if (panel.open || document.getElementById('pilot-id').open || !emblem.matches(':disabled') ||
          document.getElementById('markings-active-tag').textContent !== '🔒 Nostr')
        throw Error('Guest markings must stay locked without opening login');
      savePlayerMarkings({ emblem: 'shamrock' });
      if (playerMarkings(initial).emblem !== 'none') throw Error('Guest markings applied');
      for (const card of cards()) {
        card.click();
        if (selectedSpecId !== initial || !card.querySelector('.plane-lock') || !card.title)
          throw Error('Guest lock: ' + card.value);
      }
      const pub = Object.getOwnPropertyDescriptor(pilotID, 'pub');
      Object.defineProperty(pilotID, 'pub', { value: 'a'.repeat(64), configurable: true });
      pilotID.render();
      if (cards().length) throw Error('Signed-in locks');
      summary.click();
      if (!panel.open || emblem.matches(':disabled')) throw Error('Markings editor locked after login');
      emblem.value = 'shamrock';
      emblem.dispatchEvent(new Event('change'));
      if (playerMarkings(initial).emblem !== 'shamrock') throw Error('Local pilot emblem not saved');
      document.querySelector('.plane-card[value="spitfire"]').click();
      if (selectedSpecId !== 'spitfire') throw Error('Signed-in selection');
      Object.defineProperty(pilotID, 'pub', pub);
      pilotID.render();
      if (!canFlyAircraft(selectedSpecId) || cards().length !== locked.length) throw Error('Logout fallback');
      if (panel.open || !emblem.matches(':disabled') || playerMarkings(initial).emblem !== 'none')
        throw Error('Markings not locked on logout');
      document.querySelector('.plane-card[value="' + initial + '"]').click();
    })()`);
    // Trace from below in aircraft coordinates, including when the plane is banked.
    const checkDora = root => {
      root.updateWorldMatrix(true, true);
      const up = new THREE.Vector3(0, 1, 0).transformDirection(root.matrixWorld);
      for (const [part, x, z] of [['body', 0.03, 2.3], ['bottom', 2.76, -0.5], ['tailBottom', 0.96, 5.2]]) {
        const origin = root.localToWorld(new THREE.Vector3(x, -5, z));
        const hit = new THREE.Raycaster(origin, up).intersectObject(root, true)[0];
        const map = _airSkinCache['fw190d9:jv44:' + part];
        if (!map || hit?.object.material.map !== map) throw Error('JV 44 not visible from below: ' + part);
      }
    };
    assert.equal(await evaluate(`(() => {
      const bar = document.getElementById('liveries');
      const id = selectedSpecId;
      const choice = aircraftLiveries(id)[1];
      bar.children[1].click();
      localLiveries.clear();
      if (playerMarkings(id).liveryId !== choice || !_airSkinCache[id + ':' + choice]) return false;
      document.getElementById('plane-next').click();
      if (playerMarkings(selectedSpecId).liveryId) return false;
      document.getElementById('plane-prev').click();
      if (bar.children[1].getAttribute('aria-pressed') !== 'true') return false;
      bar.children[0].click();
      return !playerMarkings(id).liveryId;
    })()`), true, 'live livery preview and per-aircraft storage');
    await evaluate(`(() => {
      const bar = document.getElementById('liveries');
      const original = selectedSpecId;
      for (const [key, paint] of Object.entries(LIVERIES)) {
        if (!paint.type) continue;
        selectedSpecId = paint.type;
        updateAircraftPreview();
        bar.children[aircraftLiveries(paint.type).indexOf(key)].click();
        if (key === 'jv44') {
          localLiveries.clear();
          const built = buildAircraftMesh(AIRCRAFT_SPECS[paint.type], playerMarkings(paint.type));
          (${checkDora})(built.root);
          const stations = built.gunMuzzles.map(m => [m.x, m.y, m.z, m.isCannon]);
          if (built.halfSpan !== 5.23 || JSON.stringify(stations) !== JSON.stringify([
            [-0.28, 0.71, -3.2, false], [0.28, 0.71, -3.2, false],
            [-1.12, -0.29, -1.95, true], [1.12, -0.29, -1.95, true]
          ])) throw Error('Dora geometry');
          disposeAircraftModel(built.root);
        }
        if (!/^https?:/.test(bar.querySelector('small a')?.getAttribute('href'))) throw Error('Missing source: ' + key);
        if (!bar.querySelector('small')?.textContent.includes(L().hangar.liveries.notes[key]) ||
            !_airSkinCache[paint.type + ':' + key + ':body']) throw Error('Missing historical paint: ' + key);
        bar.children[0].click();
      }
      selectedSpecId = original;
      updateAircraftPreview();
      const pixel = (key, x, y) => Array.from(_airSkinCache[key].image.getContext('2d').getImageData(x,y,1,1).data).slice(0,3).join();
      if (pixel('ta152:green9:body', 407, 64) !== '245,191,33' ||
          pixel('ta152:green9:body', 425, 64) !== '206,41,36') throw Error('JG 301 band order');
      if (pixel('fw190:jg300:body', 415, 128) !== '250,250,250') throw Error('JG 300 centre band');
      for (const [part, x] of [['body', 18], ['bottom', 9], ['tailBottom', 25]]) {
        const key = 'fw190d9:jv44:' + part;
        if (pixel(key, x, 12) !== '255,255,255' || pixel(key, 2, 12) !== '203,36,36' ||
            _airSkinCache['fw190d9:jv44:top']) throw Error('JV 44 underside: ' + part);
      }
      if (pixel('p51:blueNose:body', 42, 128) !== '19,73,171') throw Error('352nd FG nose');
      if (pixel('hellcat:essex:fin', 68, 28) !== '255,255,255') throw Error('Essex tail');
      if (pixel('typhoon:recognition:bottom', 26, 64) !== '25,27,29' ||
          _airSkinCache['typhoon:recognition:top']) throw Error('Typhoon underside stripes');
    })()`);
    assert.equal(await evaluate(`document.querySelector('.handling-tip').textContent.endsWith(
      L().flapTips[AIRCRAFT_SPECS[selectedSpecId].flaps.type])`), true, 'selected aircraft flap tip');
    assert.deepEqual(await evaluate('nationalFleets.raf.map(s => s.id).sort()'),
      ['beaufighter','hurricane','meteor','mosquito','spitfire','tempest','typhoon']);
    assert.equal(await evaluate(`Object.values(nationalFleets).every(fleet => {
      const roster = teamRoster(fleet, 3);
      return roster.every(s => fleet.includes(s)) && roster.filter(s => s.groundAttack).length === 1;
    })`), true, 'national teams include their own strike aircraft');
    await evaluate(`document.getElementById('compare-plane').value=selectedSpecId;
      document.getElementById('compare-plane').dispatchEvent(new Event('change'));
      document.getElementById('plane-next').click()`);
    assert.equal(await evaluate(`selectedSpecId !== comparison.value && [...document.querySelectorAll('.stat-delta')].every((el,i) => {
      const key = ['speed','turn','climb','fire','armor'][i];
      return Number(el.textContent) === AIRCRAFT_SPECS[selectedSpecId].stats[key] - AIRCRAFT_SPECS[comparison.value].stats[key];
    })`), true);
    assert.equal(await evaluate(`document.querySelectorAll('.stat-delta').length`), 5);
    await evaluate(`document.getElementById('plane-prev').click()`);
    assert.equal(await evaluate(`selectedSpecId === comparison.value`), true);
    for (let i = 0; i < 37; i++) {
      await evaluate(`document.getElementById('plane-next').click()`);
      assert.equal(await evaluate(`!document.querySelector('.flight-specs').textContent.match(/NaN|undefined/)`), true);
    }
    const terrainStats = await evaluate(`(${require('./terrain.cjs')})()`);
    console.log('PASS: shoreline geometry, foundations, bridges, flags and airfields', terrainStats);
    const graphics = await evaluate(`(${require('./graphics.cjs')})(${software})`);
    console.log('PASS: graphics diagnostics, adaptive and fixed resolution:', graphics);
    assert.equal(await evaluate(`new Set([...document.querySelectorAll('[id]')].map(e=>e.id)).size === document.querySelectorAll('[id]').length`), true, 'unique IDs');
    for (const lang of ['de', 'en']) {
      await evaluate(`applyLanguage('${lang}')`);
      assert.equal(await evaluate(`document.getElementById('opt-graphics').options[0].textContent === L().hangar.graphicsAuto`), true);
      assert.equal(await evaluate(`document.querySelector('[data-hangar-text="eyebrow"]').textContent === L().hangar.eyebrow`), true);
      await evaluate(`document.getElementById('ftab-allied').click()`);
      assert.equal(await evaluate('document.querySelectorAll(".plane-card").length'), 21);
      await evaluate(`document.getElementById('ftab-axis').click(); document.querySelectorAll('.plane-card')[1].click()`);
      assert.equal(await evaluate(`document.getElementById('launch-aircraft').textContent === AIRCRAFT_SPECS[selectedSpecId].name`), true);
      assert.equal(await evaluate('document.querySelectorAll(".plane-card").length'), 16);
      for (const mode of ['team', 'nations', 'duel', 'ffa', 'practice']) {
        await evaluate(`document.getElementById('opt-mode').value='${mode}'; document.getElementById('opt-mode').dispatchEvent(new Event('change'))`);
        const expectedBrief = mode === 'duel'
          ? `L().hangar.briefs.duel + ' ' + (aiDifficulty === 'legend' ? L().duelRankedActive : L().duelRankedHint)`
          : `L().hangar.briefs['${mode}']`;
        assert.equal(await evaluate(`document.getElementById('mission-brief').textContent === (${expectedBrief})`), true);
        if (mode === 'duel') {
          assert.equal(await evaluate(`document.getElementById('opt-ai-diff').options[3].textContent === L().aiLegendRanked`), true);
        }
        assert.equal(await evaluate(`document.getElementById('llm-panel').hidden`), mode !== 'duel');
        assert.equal(await evaluate(`document.getElementById('wrap-duel-rival').style.display !== 'none'`), mode === 'duel');
        assert.equal(await evaluate(`document.getElementById('wrap-nations').style.display !== 'none'`), mode === 'nations');
      }
      await evaluate(`document.getElementById('ftab-all').click()`);
    }
    await evaluate(`applyLanguage('de'); document.getElementById('opt-mode').value='duel'; syncModeOptionVisibility();
      document.getElementById('llm-panel').open=true; killMiner.available=true; updateKillMinerUI();
      document.getElementById('mining-panel').open=true; document.getElementById('opt-runway-start').click()`);
    assert.equal(await evaluate(`document.getElementById('launch-mission').textContent.includes(L().hangar.runwayStart)`), true);
    assert.equal(await evaluate(`document.getElementById('mining-panel').hidden`), false);
    await evaluate(`killMiner.available=false; updateKillMinerUI()`);
    assert.equal(await evaluate(`document.getElementById('mining-panel').hidden`), true);
    await evaluate(`document.getElementById('graphics-panel').open = true`);
    for (const [width, height] of [[1440, 1080], [1024, 768], [768, 1024], [390, 844], [320, 640], [844, 390]]) {
      await viewport(width, height);
      const layout = await evaluate(`(() => {
        const root=document.getElementById('menu-overlay');
        root.scrollTop=root.scrollHeight;
        const button=document.getElementById('btn-launch').getBoundingClientRect();
        return {overflow:root.scrollWidth-root.clientWidth, buttonVisible:button.left>=0 && button.right<=innerWidth && button.top>=0 && button.bottom<=innerHeight};
      })()`);
      assert.ok(layout.overflow <= 1, `horizontal overflow at ${width}: ${JSON.stringify(layout)}`);
      assert.ok(layout.buttonVisible, `launch button clipped at ${width}`);
      assert.ok(await evaluate(`(async () => {
        const dialog = document.getElementById('pilot-id');
        document.getElementById('pilot-open').click();
        await pilotID.checking;
        const guide = document.getElementById('pilot-guide');
        if (guide.hidden || guide.open || guide.querySelector('summary').textContent !== L().hangar.guideTitle)
          throw Error('Guest Nostr guide unavailable');
        guide.open = true;
        if (!guide.innerText.includes('npub') || !guide.innerText.includes('nsec') ||
            guide.querySelectorAll('li').length !== 3) throw Error('Incomplete Nostr guide');
        const rect = dialog.getBoundingClientRect();
        const fits = dialog.open && rect.left >= 0 && rect.right <= innerWidth &&
          rect.top >= 0 && rect.bottom <= innerHeight && dialog.scrollWidth <= dialog.clientWidth + 1;
        guide.open = false;
        document.getElementById('pilot-close').click();
        return fits;
      })()`), `login dialog clipped at ${width}`);
      assert.ok(await evaluate(`(() => {
        const dialog = document.getElementById('book');
        document.getElementById('book-open').click();
        const fits = dialog.open && dialog.scrollWidth <= dialog.clientWidth + 1 &&
          document.getElementById('book-rank').textContent === L().hangar.bookRanks[logbook.summary().rank];
        dialog.close();
        return fits;
      })()`), `logbook clipped at ${width}`);
      if (process.env.SCREENSHOT && width === 390) {
        await evaluate(`document.getElementById('menu-overlay').scrollTop=0`);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(process.env.SCREENSHOT.replace(/\.png$/, '-mobile.png'), Buffer.from(shot.data, 'base64'));
      }
    }
    await evaluate(`(async () => {
      const el = key => document.getElementById('arena-chat-' + key);
      const hud = document.getElementById('hud');
      const display = hud.style.display, send = arenaFlight.sendChat;
      const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      const ctx = {arenaId:'test', team:'allied', mode:'team', accountPub:'pilot', squadPub:'unit'};
      try {
        hud.style.display = 'block';
        arenaRadio.syncContext(ctx);
        arenaRadio.open();
        arenaRadio.receive({senderKey:'peer:1', callsign:'Test', scope:'team', team:'allied',
          audience:'squadron', squad:'unit', text:'Private message'});
        el('history').querySelector('.chat-hist-actions button:last-child').click();
        Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{
          writeText: async () => { throw Error('denied'); }
        }});
        await el('report').querySelector('button').onclick();
        if (el('report').hidden || el('note').textContent !== L().radio.reportFailed)
          throw Error('Clipboard failure must leave manual copy available');
        arenaRadio.syncContext({...ctx, squadPub:''});
        if (!el('report').hidden || el('report').textContent || el('history').textContent)
          throw Error('Private report retained after revocation');
        arenaRadio.receive({senderKey:'peer:2', callsign:'Guest', scope:'arena', audience:'everyone', text:'Test'});
        el('history').querySelector('.chat-hist-actions button:nth-child(2)').click();
        if (!arenaRadio.core.isMuted('peer:2')) throw Error('Guest mute failed');
        el('history').querySelector('button').click();
        if (arenaRadio.core.isMuted('peer:2')) throw Error('Guest unmute failed');
        el('audience').value = 'nostr';
        el('audience').dispatchEvent(new Event('change'));
        el('input').value = 'Retry privately';
        el('input').dispatchEvent(new Event('input'));
        for (const error of ['noRecipients','offline']) {
          arenaFlight.sendChat = () => ({ok:false, error});
          el('send').click();
          if (!el('note').getClientRects().length || el('note').textContent !== L().radio[error] ||
              el('input').value !== 'Retry privately' || arenaRadio.core.draft !== 'Retry privately')
            throw Error('Failed handoff must preserve draft and show ' + error);
        }
        arenaFlight.sendChat = msg => ({ok:msg.audience === 'nostr' && msg.text === 'Retry privately', recipients:1});
        el('send').click();
        if (arenaRadio.isOpen || arenaRadio.core.draft) throw Error('Retry did not complete');
      } finally {
        arenaFlight.sendChat = send;
        if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
        else delete navigator.clipboard;
        arenaRadio.syncContext(null);
        hud.style.display = display;
      }
    })()`);
    console.log('PASS: radio report revocation, clipboard failure, visible warnings and private retry');
    assert.ok(await evaluate(`(() => {
      const original = window.confirm;
      const toggle = document.getElementById('book-persist');
      const key = 'dogfight44_logbook_v1';
      document.getElementById('book-open').click();
      try {
        if (toggle.checked || localStorage.getItem(key)) return false;
        toggle.click();
        if (!toggle.checked || !localStorage.getItem(key)) return false;
        window.confirm = () => false;
        toggle.click();
        if (!toggle.checked || !localStorage.getItem(key)) return false;
        window.confirm = () => true;
        toggle.click();
        if (toggle.checked || localStorage.getItem(key)) return false;
        toggle.click();
        document.getElementById('book-delete').click();
        return !toggle.checked && !localStorage.getItem(key) && logbook.summary().rank === 0;
      } finally {
        window.confirm = original;
        document.getElementById('book').close();
      }
    })()`), 'logbook opt-in, cancellation, revocation and deletion');
    await evaluate(`(async () => {
      const { SimplePool, generateSecretKey, getPublicKey, nip44, finalizeEvent } = DuelCrypto;
      const secret = generateSecretKey(), pub = getPublicKey(secret);
      const key = nip44.utils.getConversationKey(secret, pub);
      const original = window.confirm, socket = window.WebSocket, proto = SimplePool.prototype;
      const { get, querySync, publish } = proto;
      const id = name => document.getElementById(name);
      const login = async (choice = '') => {
        id('pilot-open').click();
        await pilotID.checking;
        await id('pilot-extension').onclick();
        const prompt = id('career-offer');
        if (prompt.open !== !!choice) throw Error('Unexpected career offer state: ' + choice);
        if (choice) {
          if (!prompt.offsetWidth || id('career-import').checked || logbook.owner || syncingBook)
            throw Error('Career offer not visible or consent assumed');
          id('career-' + choice).click();
          if (prompt.open) throw Error('Career offer stayed open');
        }
        if (!id('book').open) id('book-open').click();
      };
      const history = [];
      try {
        window.nostr = {
          getPublicKey: async () => pub, signEvent: async e => finalizeEvent(e, secret),
          nip44: { encrypt: (p,t) => nip44.encrypt(t,key), decrypt: (p,t) => nip44.decrypt(t,key) }
        };
        proto.get = async () => null;
        proto.querySync = async () => history.slice();
        proto.publish = (urls, event) => { history.push(event); return [Promise.resolve('ok')]; };
        const marks = id('marking-kills');
        const previousMarks = marks.value;
        const chooseMarks = value => {
          marks.value = value;
          marks.dispatchEvent(new Event('change'));
        };
        if ([...marks.options].map(o => o.value).join(',') !== 'auto,none') throw Error('Unearned marks available');
        chooseMarks('none');
        await login('local');
        if (logbook.owner || history.length || syncingBook) throw Error('Local-only choice triggered sync');
        id('book').close();
        id('pilot-logout').click();
        await login();
        if (marks.value !== 'auto' || playerMarkings(selectedSpecId).kills !== 'auto')
          throw Error('Nostr login did not select career marks');
        chooseMarks('none');
        if (playerMarkings(selectedSpecId).kills !== 'none') throw Error('Hide marks ignored');
        if (id('book-account').hidden || id('book-private').checked || logbook.owner) throw Error('Unexpected opt-in');
        id('book-private').click();
        if (logbook.owner !== pub || id('book-sync').hidden) throw Error('Cannot enable personal book');
        const paintId = selectedSpecId;
        const guestPaint = JSON.stringify(loadAircraftMarkings(paintId));
        const personalLivery = aircraftLiveries(paintId)[1];
        id('liveries').children[1].click();
        id('marking-emblem').value = 'shamrock';
        id('marking-emblem').dispatchEvent(new Event('change'));
        id('marking-name').value = 'Lola';
        id('marking-name').dispatchEvent(new Event('input'));
        if (JSON.stringify(loadAircraftMarkings(paintId)) !== guestPaint) throw Error('Guest paint overwritten');
        if (logbook.paintFor(paintId)?.liveryId !== personalLivery) throw Error('Marking edit lost livery');
        const plane = { spec: { id: 'spitfire' }, kills: 0, alive: true, onGround: false };
        const previousPlane = playerPlane;
        try {
          playerPlane = plane;
          beginSortie(true);
          plane.kills++;
          finishSortie();
        } finally { playerPlane = previousPlane; }
        if (history.length) throw Error('Automatic upload');
        showLogbook();
        if (id('book-aces').hidden || id('book-publish').disabled) throw Error('No signed-in report');
        window.confirm = () => false;
        await id('book-publish').onclick();
        if (history.length) throw Error('Published without consent');
        window.confirm = () => true;
        await id('book-publish').onclick();
        window.confirm = original;
        await id('book-global').onclick();
        if (history.length !== 1 || history[0].kind !== 30078 || !id('book-publish').disabled ||
            !id('book-board').textContent.includes('✓')) throw Error('Public report missing');
        await id('book-follows').onclick();
        if (id('book-board').children.length) throw Error('Empty follows showed global results');
        history.length = 0;
        await id('book-sync').onclick();
        if (history.length !== 1 || history[0].kind !== 30078) throw Error('Sync failed');
        id('book').close();
        id('pilot-logout').click();
        if (marks.value !== 'none') throw Error('Guest marks overwritten');
        if (!id('book-aces').hidden || id('book-report').children.length) throw Error('Guest inherited reports');
        if (playerLivery(paintId) !== 'standard') throw Error('Private livery leaked to guest');
        chooseMarks(previousMarks);
        if (logbook.owner || logbook.summary().totals.sorties) throw Error('Logout leaked personal data');
        await login();
        if (marks.value !== 'auto') throw Error('Career marks not restored on login');
        if (logbook.owner !== pub || logbook.summary().totals.sorties !== 1) throw Error('Personal book not restored');
        window.confirm = () => true;
        id('book-private').click();
        if (logbook.owner) throw Error('Opt-out failed');
        id('book').close();
        id('pilot-logout').click();
        // Simulate fresh site storage with an existing encrypted relay backup.
        localStorage.removeItem(localChoiceKey(pub));
        await login('enable');
        const settle = async () => {
          for (let n = 0; n < 30 && syncingBook; n++) await Promise.resolve();
          if (syncingBook || bookResult !== 'bookDone') throw Error('Automatic sync did not finish: ' + bookResult);
        };
        await settle();
        if (!id('book-private').checked || !id('book-auto').checked || logbook.owner !== pub)
          throw Error('One-click career activation failed');
        if (logbook.summary().totals.rankKills !== 1 || history.length !== 1) throw Error('Relay restore failed');
        if (playerMarkings(paintId).liveryId !== personalLivery ||
            id('liveries').children[1].getAttribute('aria-pressed') !== 'true') throw Error('Livery restore failed');
        if (id('marking-emblem').value !== 'shamrock' || id('marking-name').value !== 'Lola')
          throw Error('Personal paint not restored in hangar');
        logbook.begin(plane, { ranked: true });
        plane.kills++;
        window.dispatchEvent(new Event('online'));
        if (syncingBook) throw Error('Sync started in flight');
        logbook.finish(plane, true);
        id('book').close();
        openHangar();
        await settle();
        if (history.length !== 2 || id('book').open) throw Error('Hangar sync failed or opened dialog');
        id('pilot-logout').click();
        await login();
        await settle();
        if (!id('book-auto').checked || history.length !== 2) throw Error('Login auto sync repeated upload');
        const model = { isPlayer: true, markings: {kills:'auto'}, kills: 0, _setVictoryCount(n) { this.count = n; } };
        Aircraft.prototype.syncVictoryMarks.call(model);
        if (model.count !== 2 || logbook.summary().rankScore !== 1) throw Error('Career marks are not gross ranked kills');
        if (!id('marking-kills').querySelector('[value="auto"]').textContent.endsWith(': 2'))
          throw Error('Wrong hangar tally');
        const inspect = id('aircraft-marks');
        if (inspect.hidden || inspect.textContent !== '★ 2') throw Error('Missing victory close-up');
        inspect.click();
        if (inspect.getAttribute('aria-pressed') !== 'true') throw Error('Cannot inspect marks');
        id('aircraft-orbit-reset').click();
        if (inspect.getAttribute('aria-pressed') !== 'false') throw Error('Cannot reset marks view');
        const counter = {};
        const material = getVictoryMarksMaterial(21, counter);
        const version = material.map.version;
        if (material !== getVictoryMarksMaterial(501, counter) ||
            counter.count !== 501 || material.map.version <= version) throw Error('Large tally texture not refreshed');
        model.isPlayer = false;
        Aircraft.prototype.syncVictoryMarks.call(model);
        if (model.count !== 0) throw Error('Local career leaked onto other planes');
        id('book').close();
        id('plane-next').click();
        if (selectedSpecId === paintId) throw Error('Aircraft switch failed');
        id('marking-code').value = 'J9';
        id('marking-code').dispatchEvent(new Event('input'));
        id('plane-prev').click();
        if (selectedSpecId !== paintId || id('marking-name').value !== 'Lola') throw Error('Aircraft paint mixed');
        await new Promise(resolve => setTimeout(resolve, 1450));
        await settle();
        if (history.length !== 3 || logbook.pending) throw Error('Paint change not synced');
        id('book-open').click();
        id('book-auto').click();
        window.dispatchEvent(new Event('online'));
        if (syncingBook || logbook.autoSync) throw Error('Reconnect ignored opt-out');
        id('book-private').click();
        id('book').close();
        window.WebSocket = class {
          constructor() { queueMicrotask(() => this.onopen()); }
          send(message) {
            const [type, sub] = JSON.parse(message);
            if (type !== 'REQ' || sub !== 'squads') throw Error('Unexpected request');
            this.onmessage({data:JSON.stringify(['EOSE',sub])});
          }
          close() {}
        };
        id('pilot-open').click();
        const unit = key => id('pilot-unit-' + key);
        if (!unit('grants').hidden || unit('key').textContent !== DuelCrypto.npubEncode(squadrons.admin))
          throw Error('Wrong historical commander controls');
        unit('directory').open = true;
        unit('search').value = 'Flying Cobras';
        unit('search').oninput();
        const contact = unit('list').querySelector('button');
        if (contact?.textContent !== L().hangar.historyContact) throw Error('Reserved squadron not protected');
        contact.click();
        if (!unit('contact').open) throw Error('Contact not shown');
        unit('contact').open = false;
        unit('search').value = 'RedClu';
        unit('search').oninput();
        const apply = unit('list').querySelector('button');
        if (!apply || apply.textContent !== L().hangar.unitRequest) throw Error('No application action');
        const beforeApplication = history.length;
        window.confirm = () => false;
        await apply.onclick();
        if (history.length !== beforeApplication) throw Error('Application sent without consent');
        window.confirm = () => true;
        await apply.onclick();
        if (!unit('role').textContent.includes(L().hangar.unitPending) || pilotID.squad ||
            history.at(-1).tags[0][1] !== 'dogfight44-squad-choice') throw Error('Application status');
        await unit('leave').onclick();
        if (unit('create').hidden || unit('role').textContent !== L().hangar.unitFree) throw Error('Withdrawal failed');
        unit('create').open = true;
        unit('name').value = 'Flying Tigers';
        unit('tag').value = 'FT';
        unit('position').value = 'suffix';
        await unit('found').onclick();
        if (pilotID.squad !== 'Flying Tigers' || !pilotID.label.endsWith('_FT')) throw Error('Founding failed');
        await unit('close').onclick();
        if (pilotID.squad || unit('create').hidden) throw Error('Disband failed');
        id('pilot-close').click();
      } finally {
        window.WebSocket = socket;
        id('book').close();
        id('pilot-logout').click();
        Object.assign(proto, { get, querySync, publish });
        window.confirm = original;
        delete window.nostr;
      }
    })()`);
    console.log('PASS: personal logbook opt-in, manual and automatic sync, career marks, sign-out and restore');
    console.log('PASS: squad search, application consent, withdrawal, founding and disbanding');
    await evaluate(`document.getElementById('opt-mode').value='team'; syncModeOptionVisibility(); document.getElementById('menu-overlay').scrollTop=0`);
    await viewport(1440, 1080);
    if (process.env.SCREENSHOT) {
      if (process.env.PREVIEW_PLANE) {
        await evaluate(`[...document.querySelectorAll('.plane-card')].find(card =>
          card.querySelector('.plane-name').textContent === AIRCRAFT_SPECS[${JSON.stringify(process.env.PREVIEW_PLANE)}].name).click()`);
      }
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(process.env.SCREENSHOT, Buffer.from(shot.data, 'base64'));
    }
    await evaluate(`document.getElementById('btn-launch').click()`);
    assert.equal(await evaluate('gameActive && playerPlane.alive'), true, 'launch still works');
    assert.ok(await evaluate('logbook.active && logbook.summary().totals.sorties > 0'), 'logbook records launch');
    assert.ok(await evaluate(`(() => {
      const old = aiDifficulty;
      try {
        aiDifficulty = 'legend';
        addKillFeed('HUD test', 'allied');
        updateRankHud(playerPlane);
        const el = document.getElementById('rank-hud');
        const rect = el.getBoundingClientRect();
        if (!rect.width || rect.left > 20 || rect.top > 20 ||
            rect.bottom > document.getElementById('killfeed').getBoundingClientRect().top ||
            !el.textContent.includes(L().hangar.bookRanks[logbook.summary().rank]) ||
            !el.textContent.includes(L().hangar.bookStats[2])) return false;
        document.getElementById('killfeed').replaceChildren();
        updateRankHud(playerPlane);
        if (!el.offsetWidth) return false;
        aiDifficulty = 'ace';
        updateRankHud(playerPlane);
        return el.hidden;
      } finally { aiDifficulty = old; updateRankHud(playerPlane); }
    })()`), 'rank HUD above killfeed for Legend only');
    assert.equal(await evaluate(`(() => {
      const nick = document.getElementById('pilot-nick');
      function choose(name) {
        nick.value = name;
        nick.oninput();
        return pilotID.nickname;
      }
      const long = 'abcdefghijklmnopqrst';
      return !document.getElementById('pilot-squad') && pilotID.squad === '' &&
        choose('Cobras_Ometi') === 'Ometi' && choose('Ometi_BT') === 'Ometi' &&
        choose('334th_Air_Max') === 'Air_Max' && choose(long) === long && choose('') === '';
    })()`), true, 'guest callsigns cannot claim historical tags');
    assert.equal(await evaluate(`['allied','axis'].every(side =>
      planes.some(p => p.side === side && !p.isPlayer && p.spec.groundAttack))`), true);
    assert.equal(await evaluate(`(async () => {
      const clip = sound.wilhelm;
      if (!clip.readyState) await new Promise((resolve, reject) => {
        clip.onloadedmetadata = resolve;
        clip.onerror = () => reject(Error('Wilhelm sample failed to load'));
      });
      return clip.duration > 1 && clip.duration < 2;
    })()`), true, 'local Wilhelm audio loads');
    assert.equal(await evaluate(`(() => {
      let plays = 0;
      sound.wilhelm.play = () => { plays++; return Promise.resolve(); };
      planes[1].playCrashScream();
      sound.setMuted(true);
      playerPlane.playCrashScream();
      sound.setMuted(false);
      if (plays) return false;
      playerPlane.kill(null, L().causes.ground, true);
      if (plays) return false;
      startArena();
      playerPlane.takeDamage(5000, planes[1], true, 'fuselage');
      playerPlane.playCrashScream();
      return plays === 1;
    })()`), true, 'no scream on ground impact, one on explosive damage, player-only and mute');
    const contact = await evaluate(`(() => {
      let screams = 0, bursts = 0;
      sound.wilhelm.play = () => { screams++; return Promise.resolve(); };
      triggerKillMine = () => { bursts++; };
      const setup = (npc = false, friendly = false) => {
        startArena();
        inputOpts.flakEnabled = true;
        const p = npc ? planes[1] : playerPlane;
        const gun = flakBatteries.find(f => (f.side === p.side) === friendly);
        p.spawn(gun.pos.clone(), 0, false);
        return [p, gun];
      };
      let [p, gun] = setup();
      if (gun.hp !== 640 || gun.maxHp !== gun.hp) throw Error('Flak durability at spawn');
      damageFlakBattery(gun, 320, p);
      if (!gun.alive || gun.hp !== 320) throw Error('Flak must survive 320 damage');
      resetFlakBatteries();
      if (gun.hp !== gun.maxHp) throw Error('Flak repair on reset');
      p.pos.x += 4.5;
      checkFlakContact(p, 0);
      const left = p.parts.wingL < 100 && p.parts.wingR === 100 && gun.hp < gun.maxHp;
      const hp = p.hp;
      checkFlakContact(p, 0);
      const once = p.hp === hp && screams === 0;
      p.pos.x -= 4.5;
      p.stepPhysics(1/60);
      const fatal = !p.alive && !gun.alive && screams === 1 && bursts === 1;
      p.spawn(gun.pos.clone(), 0, false);
      checkFlakContact(p, 0);
      const crater = p.alive && bursts === 1;
      [p, gun] = setup(true);
      p.pos.x -= 4.5;
      checkFlakContact(p, 0);
      const right = p.parts.wingR < 100 && p.parts.wingL === 100;
      p.pos.copy(gun.pos); p.pos.z -= 7; p.vel.set(0,0,-280);
      checkFlakContact(p, 0.05);
      const sweep = !p.alive && !gun.alive && screams === 1 && bursts === 1;
      [p, gun] = setup(false, true);
      inputOpts.flakEnabled = false;
      checkFlakContact(p, 0);
      const disabled = p.alive && gun.alive;
      inputOpts.flakEnabled = true;
      checkFlakContact(p, 0);
      const friendly = !p.alive && !gun.alive && screams === 2 && bursts === 1;
      return {left, right, once, fatal, crater, sweep, disabled, friendly};
    })()`);
    assert.ok(Object.values(contact).every(Boolean), JSON.stringify(contact));
    console.log('PASS: flak contacts', contact);
    await evaluate(`(() => {
      const start = new THREE.Vector3(0, 1300, 0);
      for (const spec of Object.values(AIRCRAFT_SPECS)) {
        const p = new Aircraft(900, spec, false, 'Wing test');
        // Cast from below each hinge against the airframe alone. An empty
        // ray or a first hit above the pivot means the leg hangs in mid-air.
        p.gearProgress = 1;
        p.syncGearVisual();
        p.mesh.updateMatrixWorld(true);
        const airframe = p.mesh.children.filter(c => c !== p.gearGroup);
        for (const leg of p.gearGroup.children) {
          const origin = leg.position.clone().setY(-1.5);
          const ray = new THREE.Raycaster(origin, new THREE.Vector3(0, 1, 0), 0, leg.position.y - origin.y);
          if (!ray.intersectObjects(airframe).length) throw Error(spec.id + ' detached landing gear');
          const wheel = leg.children[leg.children.length - 1];
          const wheelY = wheel.getWorldPosition(new THREE.Vector3()).y;
          const expected = leg === p.gearGroup.userData.noseLeg ? (spec.flyingWing ? -1.77 : -1.95)
            : leg === p.gearGroup.userData.tailLeg ? -0.65 : -1.85;
          if (Math.abs(wheelY - expected) > 0.001) throw Error(spec.id + ' axle height');
        }
        for (const key of ['wingL', 'wingR']) {
          p.spawn(start, 0);
          const panel = p.wingSides[key], right = key === 'wingR';
          for (const [hp, stage] of [[85, 1], [49, 2], [12, 3]]) {
            p.parts[key] = hp;
            p.updateWingDamage(key);
            if (panel.stage !== stage || !panel.scars.every(m => m.visible)) throw Error('Damage stage');
          }
          p.parts[key] = 0.5;
          p.hp = spec.hp * 0.04 + 2;
          p.takeDamage(2 / (0.65 * (1 - spec.armor)), null, false, key);
          if (p.alive || p.brokenWing !== key || p.dyingMode !== 'wing_loss' ||
              Math.round(100 * p.hp / spec.hp) !== 4 || p.dyingSpinDir !== (right ? 1 : -1) ||
              panel.parent !== scene || panel.leg.parent !== (spec.id === 'he162' ? p.gearGroup : panel) ||
              p.wings.children.length !== 1 ||
              (p.isTwin && p.parts[right ? 'engineR' : 'engineL'] !== 0)) throw Error(spec.id + ' ' + key);
          p.stepDying(0.05);
          if (panel.position.distanceTo(p.pos) < 0.1 || !panel.quaternion.angleTo(p.quat)) throw Error('Debris motion');
          p.spawn(start, 0);
          if (p.brokenWing || !p.alive || p.wingMarks || panel.parent !== p.wings ||
              panel.leg.parent !== p.gearGroup || p.parts[key] !== 100 || p.enginePower !== 1 ||
              panel.scars.some(m => m.visible)) throw Error('Respawn: ' + spec.id);
        }
        p.parts.wingR = 1;
        p.gForce = 1;
        p.stressWings(1);
        if (!p.alive) throw Error('Failed in level flight');
        p.gForce = 8;
        p.stressWings(0.25);
        if (p.brokenWing !== 'wingR') throw Error('Overload failure');
        scene.remove(p.mesh);
        if (p.wingSides.wingR.parent === scene) throw Error('Leaked debris');
      }
    })()`);
    console.log('PASS: both wings, damage stages, 4% hull, debris, overload and respawn for all aircraft');
    assert.equal(await evaluate(`(() => {
      const previous = planes;
      planes = [];
      try {
        resetFlakBatteries();
        const [a, b, c] = flakBatteries;
        damageFlakBattery(a, a.hp, null);
        damageFlakBattery(c, 50, null);
        updateFlak(60);
        damageFlakBattery(b, b.hp, null);
        updateFlak(179.5);
        if (a.alive || !a.craterMesh.visible || a.turretGroup.visible) return false;
        updateFlak(0.5);
        if (!a.alive || a.hp !== a.maxHp || a.craterMesh.visible || !a.turretGroup.visible ||
            b.alive || b.respawnTimer !== 60 || c.hp !== c.maxHp - 50) return false;
        updateFlak(60);
        return b.alive && b.hp === b.maxHp && c.hp === c.maxHp - 50;
      } finally {
        planes = previous;
        resetFlakBatteries();
      }
    })()`), true, 'independent 240-second flak respawns');
    await require('./touch-controls.cjs')(send, evaluate, viewport);
    // The remaining flight scenarios exercise the full fleet, including crewed aircraft.
    await evaluate(`Object.defineProperty(pilotID, 'pub', { value: 'a'.repeat(64), configurable: true }); true`);
    await require('./touch-team-intercept.cjs')(evaluate);

    const salvos = await evaluate(`(() => {
      document.getElementById('opt-inf-ammo').checked = false;
      document.getElementById('opt-mode').value = 'duel';
      return ['yak9t','yak9u','ki61','n1k1','ki44','la5fn','tempest','typhoon','mosquito',
        'beaufighter','a36','il2','hs129','ki51','fw190d9','ho229'].map(id => {
        selectedSpecId = id;
        if (id === 'fw190d9') {
          updateAircraftPreview();
          document.getElementById('liveries').children[aircraftLiveries(id).indexOf('jv44')].click();
        }
        startArena();
        const p = playerPlane;
        if (id === 'fw190d9') {
          (${checkDora})(p.mesh);
          const previous = inputOpts.cameraMode;
          for (const mode of ['cockpit', 'chase']) {
            inputOpts.cameraMode = mode;
            updateCameraVisibility();
            if (p.cockpit.group.visible !== (mode === 'cockpit') || p.canopyMesh.visible === (mode === 'cockpit'))
              throw Error('Dora camera: ' + mode);
            const before = particles.length;
            fireProjectile(p, false, 2);
            const shots = projectiles.slice(-2);
            const flashes = particles.slice(before);
            const cockpit = mode === 'cockpit';
            const local = pos => pos.clone().sub(p.pos).applyQuaternion(p.quat.clone().invert());
            if (shots.length !== 2 || flashes.length !== 2) throw Error('Dora MG pair');
            shots.forEach((b, i) => {
              const muzzle = new THREE.Vector3(p.spec.mgOffsets[i], 0.71, -3.2);
              const flash = cockpit ? new THREE.Vector3(muzzle.x, 0, -3.6) : muzzle;
              if (local(b.pos).distanceTo(muzzle) > 1e-6 || !b.mesh.visible ||
                  !(b.mesh.scale.z > 0) || (b.mesh.scale.z < 1) !== cockpit ||
                  flashes[i].mesh.material !== partMats.muzzle ||
                  local(flashes[i].mesh.position).distanceTo(flash) > 1e-6)
                throw Error('Dora MG effects: ' + mode);
            });
            updateProjectiles(1/60);
            if (shots.some(b => b.mesh.scale.z !== 1)) throw Error('Dora short tracer');
            for (const shot of shots) scene.remove(shot.mesh);
            projectiles.splice(-2);
          }
          inputOpts.cameraMode = previous;
          updateCameraVisibility();
        }
        p.spawn(new THREE.Vector3(0, 1500, 0), 0);
        p.fireMG = p.fireCannon = true;
        p.stepPhysics(1/60);
        const salvo = [id, p.spec.mgAmmo - p.mgAmmo, p.spec.cannonAmmo - p.cannonAmmo,
          projectiles.filter(b => b.owner === p).length];
        p.fireMG = p.fireCannon = false;
        if (id === 'mosquito') {
          p.damageEngine('engineL', 100);
          if (p.enginePower !== 0.5 || p.parts.engineR !== 100) throw Error('independent Merlin engines');
        }
        if (id === 'yak9t' && p.vel.length() > p.spec.cruiseSpeed - 2) throw Error('missing recoil');
        if (id === 'yak9u') {
          p.throttle = 1; p.engineTemp = 116;
          p.stepPhysics(1/60);
          if (p.engineTemp <= 116) throw Error('full throttle heat');
          p.wep = true; p.throttle = 0.9;
          p.stepPhysics(1/60);
          if (p.wep || p.engineTemp >= 116) throw Error('WEP cut and cooling');
        }
        if (id === 'n1k1') {
          p.speed = 90; p.inPitch = 1; p.gearDown = false;
          if (!p.combatFlaps || p.flaps) throw Error('automatic flap extension');
          p.inPitch = 0;
          if (p.combatFlaps) throw Error('automatic flap retraction');
        }
        for (let i=0; i<120; i++) p.stepPhysics(1/60);
        if (!p.alive || !Number.isFinite(p.pos.length())) throw Error(id + ' flight');
        return salvo;
      });
    })()`);
    assert.deepEqual(salvos, [['yak9t',1,1,2], ['yak9u',2,1,3], ['ki61',2,2,4],
      ['n1k1',0,4,4], ['ki44',4,0,4], ['la5fn',0,2,2],
      ['tempest',0,4,4], ['typhoon',0,4,4], ['mosquito',4,4,8],
      ['beaufighter',0,4,4], ['a36',6,0,6], ['il2',2,2,4], ['hs129',2,2,4], ['ki51',2,0,2],
      ['fw190d9',2,2,4], ['ho229',0,2,2]]);
    console.log('PASS: flight, ammunition, gun stations and twin-engine damage');
    const defensive = await evaluate(`(() => {
      const equipped = Object.values(AIRCRAFT_SPECS).filter(s => s.rearGun);
      const results = [];
      for (const spec of equipped) {
        selectedSpecId = spec.id;
        startArena();
        const p = playerPlane, enemy = planes[1];
        const heading = spec.id === 'ki51' ? Math.PI / 2 : 0;
        p.spawn(new THREE.Vector3(0, 900, 0), heading);
        const relative = (x, z) => new THREE.Vector3(x,0,z).applyQuaternion(p.quat).add(p.pos);
        enemy.spawn(relative(0, -160), heading);
        enemy.vel.copy(p.vel);
        const wait = frames => {
          for (let i=0; i<frames; i++) updateRearGunner(p, 1/60);
        };
        wait(60);
        if (projectiles.length) throw Error('forward target');
        const twin = spec.id === 'me410';
        enemy.pos.copy(relative(0, 160));
        if (!twin) {
          wait(60);
          if (projectiles.length) throw Error('tail obstruction');
          enemy.pos.copy(relative(45, 160));
        }
        wait(12);
        if (projectiles.length) throw Error('no acquisition delay');
        for (let i=0; i<60 && !projectiles.length; i++) wait(1);
        const fired = projectiles.length;
        if (!fired || projectiles.some(b => b.owner !== p || b.vel.dot(p.vel) >= 0)) throw Error('rear direction');
        updateHUD(0);
        const rearStatusEl = document.getElementById('rear-status');
        if (rearStatusEl && (rearStatusEl.hidden ||
            !document.getElementById('fp-rear')?.textContent.includes(L().rearFire))) throw Error('rear HUD');
        results.push([spec.id, fired, spec.rearGun.ammo - p.rearAmmo]);
        if (p.mgAmmo !== spec.mgAmmo || p.cannonAmmo !== spec.cannonAmmo) throw Error('shared ammo');
        p.rearAmmo = 0;
        wait(60);
        if (projectiles.length !== fired) throw Error('empty magazine');
        p.onGround = true; p.speed = 0;
        p.serviceOnGround({side:p.side}, 12);
        wait(60);
        if (p.rearAmmo !== spec.rearGun.ammo || projectiles.length !== fired) throw Error('ground service');
        p.onGround = false;
        gameMode = 'practice';
        wait(60);
        if (projectiles.length !== fired) throw Error('practice fire');
        gameMode = 'duel';
        const hp = enemy.hp;
        for (let i=0; i<30; i++) {
          enemy.pos.addScaledVector(enemy.vel, 1/60);
          updateProjectiles(1/60);
        }
        if (enemy.hp >= hp || enemy.lastAttacker !== p) throw Error('rear gun hit attribution: ' + spec.id);
        if (twin) {
          gameMode = 'team';
          enemy.pos.set(0,900,200);
          enemy.side = p.side === 'axis' ? 'allied' : 'axis';
          const ally = new Aircraft(2, spec, false, 'Friendly');
          ally.spawn(new THREE.Vector3(0,900,100),0);
          ally.vel.copy(p.vel);
          planes.push(ally);
          wait(60);
          if (projectiles.length) throw Error('unsafe lane');
          ally.pos.x = 300;
          enemy.pos.x = 85;
          inputOpts.infiniteAmmo = true;
          for (let i=0; i<60 && !projectiles.length; i++) wait(1);
          if (projectiles.length !== 1 || p.rearAmmo !== spec.rearGun.ammo) throw Error('side mount');
          ally.pos.set(0,900,0);
          enemy.pos.set(0,900,250);
          p.pos.x = 300;
          for (let i=0; i<60; i++) updateRearGunner(ally, 1/60);
          if (!projectiles.some(b => b.owner === ally)) throw Error('NPC rear gunner');
        }
      }
      return results;
    })()`);
    assert.deepEqual(defensive, [['me410',2,2], ['beaufighter',1,1], ['il2',1,1], ['ki51',1,1], ['ki45',1,1]]);
    console.log('PASS: automatic rear guns, arcs, friendly clearance, ammo, rearming, HUD and NPCs');
    await viewport(844, 390);
    const cockpit410 = await evaluate(`(async () => {
      openHangar();
      selectedSpecId = 'me410';
      document.getElementById('opt-control').value = 'touch';
      startArena();
      inputOpts.cameraMode = 'cockpit';
      inputOpts.clearView = false;
      updateCameraVisibility();
      const p = playerPlane;
      p.spawn(new THREE.Vector3(0, 900, 0), 0);
      await new Promise(requestAnimationFrame);
      paused = true;
      const frame = p.cockpit.group.getObjectByName('Me410-Kanzel');
      const outside = p.canopyMesh.getObjectByName('Me410-Kanzel');
      const eye = camera.position.clone().sub(p.pos).applyQuaternion(p.quat.clone().invert());
      return !frame && !!outside && !p.canopyMesh.visible && p.cockpit.group.visible &&
        eye.distanceTo(new THREE.Vector3(0, 1.20, -1.64)) < .05;
    })()`);
    assert.ok(cockpit410, 'Me 410 forward pilot station and custom exterior canopy');
    if (process.env.COCKPIT_SCREENSHOT) {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(process.env.COCKPIT_SCREENSHOT, Buffer.from(shot.data, 'base64'));
    }
    if (process.env.HORNET_SCREENSHOT) {
      await viewport(844, 390);
      const chase = await evaluate(`(async () => {
        openHangar();
        selectedSpecId = 'me410';
        document.getElementById('opt-mode').value = 'duel';
        document.getElementById('opt-rival').value = 'spitfire';
        document.getElementById('opt-control').value = 'touch';
        document.getElementById('opt-inf-ammo').checked = false;
        inputOpts.cameraMode = 'chase';
        startArena();
        const p = playerPlane, rival = planes[1];
        p.spawn(new THREE.Vector3(0, 900, 0), 0);
        rival.spawn(new THREE.Vector3(0, 900, 230), 0);
        camera.position.copy(p.pos).add(new THREE.Vector3(0, 3.2, 14.5));
        const hp = rival.hp;
        for (let frame=0; frame<160 && p.alive && rival.alive; frame++) {
          await new Promise(requestAnimationFrame);
          if (p.rearFlash && rival.hp < hp) break;
        }
        paused = true;
        return { camera:inputOpts.cameraMode, rival:rival.spec.name, damage:hp-rival.hp,
          rearShots:p.spec.rearGun.ammo-p.rearAmmo, hud:document.getElementById('fp-rear')?.textContent || '' };
      })()`);
      console.log('Hornisse chase', chase);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(process.env.HORNET_SCREENSHOT, Buffer.from(shot.data, 'base64'));
      assert.ok(chase.camera === 'chase' && chase.damage > 0 && chase.rearShots >= 2);
    }
    const runs = await evaluate(`(() => {
      openHangar();
      gameMode = 'team';
      inputOpts.flakEnabled = true;
      for (const b of projectiles) scene.remove(b.mesh);
      projectiles.length = 0;
      const previous = planes;
      const results = [];
      const random = Math.random;
      let seed = 44;
      Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
      for (const spec of Object.values(AIRCRAFT_SPECS).filter(s => s.groundAttack || s.multirole)) {
        const ai = new Aircraft(1, spec, false, 'Strike');
        setPilotProfile(ai, 'adaptive');
        planes = [ai];
        resetFlakBatteries();
        const gun = flakBatteries.find(f => f.side !== ai.side);
        for (const fb of flakBatteries) fb.alive = fb === gun;
        const sign = Math.sign(gun.pos.x);
        ai.spawn(new THREE.Vector3(gun.pos.x - sign * 4100, 750, gun.pos.z), -sign * Math.PI / 2);
        let fired = false, strafed = false;
        for (let frame=0; frame<60*60 && ai.alive; frame++) {
          updateAI(ai, 1/60);
          ai.stepPhysics(1/60);
          updateProjectiles(1/60);
          strafed ||= ai.flakAttack?.phase === 'strafe';
          fired ||= ai.fireMG || ai.fireCannon;
          if (strafed && !ai.flakAttack) break;
        }
        // The terrain guard can pull a fast aircraft out before its rounds arrive.
        for (let frame=0; frame<150 && projectiles.length; frame++) updateProjectiles(1/60);
        results.push({id:spec.id, fired, alive:ai.alive, hp:gun.hp, maxHp:gun.maxHp});
        scene.remove(ai.mesh);
        for (const b of projectiles) scene.remove(b.mesh);
        projectiles.length = 0;
      }
      planes = previous;
      Math.random = random;
      resetFlakBatteries();
      return results;
    })()`);
    console.log('Strike passes', runs);
    assert.equal(runs.length, 22);
    assert.ok(runs.every(r => r.fired && r.alive && r.hp < r.maxHp));
    assert.equal(await evaluate(`document.getElementById('menu-overlay').style.display !== 'none'`), true);
    assert.deepEqual(exceptions, [], 'runtime errors during interactions');
    console.log('PASS: hangar DE/EN, filters, modes, integrations, six viewports, launch and return');
  } catch (error) {
    try { await diagnose?.(error); } catch (e) { console.warn('Diagnostics unavailable:', e); }
    throw error;
  } finally {
    if (relay) {
      for (const client of relay.clients) client.terminate();
      relay.close();
    }
    socket?.close();
    server?.close();
    server?.closeAllConnections();
    const exited = new Promise(resolve => browser.once('exit', resolve));
    if (browser.exitCode === null) { browser.kill(); await exited; }
    clearTimeout(timeout);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
