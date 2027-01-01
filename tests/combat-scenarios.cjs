'use strict';

// Dependency-free Chromium combat & edge-case regression suite (Node >= 22).
// Exercises engine fires, twin-engine failures, landings & touchdown audio,
// wing breakoff / G-overload, mid-air collisions, stall tip-over, WEP overheat,
// auto-combat flaps, Easter-egg flags, and a full fleet combat/HUD sweep.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { flags, logRenderer } = require('./chromium-renderer.cjs')();

(async () => {
  const tmpRoot = process.env.TEST_TMPDIR || os.tmpdir();
  const profile = fs.mkdtempSync(path.join(tmpRoot, 'dogfight-combat-'));
  const browser = spawn(process.env.CHROMIUM || '/usr/bin/chromium', [
    '--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check',
    ...(process.env.CI ? ['--no-sandbox'] : []),
    ...flags,
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  let diagnose;
  let socket, session;
  const timeout = setTimeout(() => { console.error('Chromium combat test timeout'); browser.kill(); }, 90000);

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

    let id = 0;
    const pending = new Map(), exceptions = [];
    socket.addEventListener('message', event => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        exceptions.push(d.exception?.description || d.text || 'Unknown Runtime.exceptionThrown');
      }
    });
    socket.addEventListener('close', () => {
      for (const task of pending.values()) task.reject(new Error('Browser connection closed'));
      pending.clear();
    });

    const send = (method, params = {}, sid = session) => new Promise((resolve, reject) => {
      const req = ++id;
      pending.set(req, { resolve, reject });
      socket.send(JSON.stringify(sid ? { id: req, method, params, sessionId: sid } : { id: req, method, params }));
    });
    const evaluate = async expression => {
      const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      }
      return res.result.value;
    };
    diagnose = error => require('./browser-failure.cjs')(send, evaluate, exceptions, error);

    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, null);
    session = (await send('Target.attachToTarget', { targetId, flatten: true }, null)).sessionId;
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Fetch.enable', { patterns: [{ urlPattern: 'http://*' }, { urlPattern: 'https://*' }] });
    socket.addEventListener('message', event => {
      const msg = JSON.parse(event.data);
      if (msg.method === 'Fetch.requestPaused') {
        send('Fetch.failRequest', { requestId: msg.params.requestId, errorReason: 'BlockedByClient' }).catch(() => {});
      }
    });

    const loaded = new Promise(resolve => {
      const onMsg = event => {
        if (JSON.parse(event.data).method === 'Page.loadEventFired') {
          socket.removeEventListener('message', onMsg);
          resolve();
        }
      };
      socket.addEventListener('message', onMsg);
    });
    await send('Page.navigate', { url: pathToFileURL(path.resolve(__dirname, '../index.html')).href });
    await loaded;
    await evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))');
    assert.deepEqual(exceptions, [], 'initial runtime errors');
    await logRenderer(evaluate);

    // Real browser capture: each transition runs with a fresh user gesture.
    const captureStep = async (action, expected) => {
      const state = await evaluate(`(async () => {
        const change = new Promise((resolve, reject) => {
          document.addEventListener('pointerlockchange', resolve, { once: true });
          document.addEventListener('pointerlockerror', () => reject(Error('Pointer lock denied')), { once: true });
          setTimeout(() => reject(Error('No pointerlockchange')), 4000);
        });
        ${action}
        await change;
        return [document.pointerLockElement === canvas,
          document.getElementById('mj-dot').classList.contains('captured')];
      })()`);
      assert.deepEqual(state, [expected, expected], action);
    };
    await captureStep(`
      const control = document.getElementById('opt-control');
      control.value = 'mouseaim';
      control.dispatchEvent(new Event('change'));
      if (!document.getElementById('opt-pointer-lock').checked) throw Error('Capture should default to on');
      document.getElementById('opt-mode').value = 'duel';
      await startArena();
    `, true);
    await captureStep('togglePause();', false);
    await captureStep('togglePause();', true);
    await captureStep('showDeathScreen("test");', false);
    await captureStep('await startArena();', true);
    await captureStep(`
      playerPlane.alive = false;
      playerPlane.dyingMode = 'spin';
      window.wreckTicks = 0;
      playerPlane.stepDying = () => window.wreckTicks++;
      showDeathScreen('test');
    `, false);
    const nextFrames = () => evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(window.wreckTicks))))');
    assert.ok(await nextFrames() > 0, 'Crash scene runs on the results screen');
    const onReturn = await evaluate('openHangar(); window.wreckTicks');
    assert.equal(await nextFrames(), onReturn, 'No delayed crash in the hangar');
    await captureStep('await startArena();', true);
    await captureStep('openHangar();', false);
    assert.equal(await evaluate(`(() => {
      document.getElementById('opt-pointer-lock').click();
      return !inputOpts.pointerLock && !document.getElementById('pause-pointer-lock').checked &&
        localStorage.getItem('dogfight44_pointer_lock') === '0';
    })()`), true, 'opt-out is saved and mirrored in pause settings');
    console.log('PASS: pointer lock on launch, pause, resume, death and hangar');

    // Measure the actual stereo graph without a microphone or audio device.
    const levels = await evaluate(`(async () => {
      async function render(id, parts, cockpit = false, power = 1) {
        const engine = new SoundEngine();
        const ctx = engine.ctx = new OfflineAudioContext(2, 48000, 48000);
        engine.master = ctx.destination;
        engine.noiseBuf = sound.noiseBuf;
        engine.turbines = [engine.createTurbine(0.31), engine.createTurbine(1.17)];
        engine.updateTurbines(SOUND_PROFILES[id].jet, 1, power, parts, cockpit, 0);
        const audio = await ctx.startRendering();
        return [0, 1].map(channel => {
          const samples = audio.getChannelData(channel).subarray(36000);
          return Math.sqrt(samples.reduce((sum, x) => sum + x*x, 0) / samples.length);
        });
      }
      return {
        outside: await render('ho229'), inside: await render('ho229', {}, true),
        leftOut: await render('ho229', {engineL: 0}), rightOut: await render('ho229', {engineR: 0}),
        single: await render('he162'), meteor: await render('meteor'), jumo: await render('me262'),
        off: await render('ho229', {}, false, 0), piston: await render('bf109')
      };
    })()`);
    for (const key of ['outside','inside','single','meteor','jumo']) {
      assert.ok(levels[key].every(x => x > 0.005 && x < 0.2), key);
    }
    assert.ok(levels.outside[0] > levels.inside[0]);
    assert.ok(levels.leftOut[1] > levels.leftOut[0] && levels.rightOut[0] > levels.rightOut[1]);
    assert.deepEqual(levels.off, [0, 0]);
    assert.deepEqual(levels.piston, [0, 0]);
    console.log('PASS: offline jet sound, cockpit, stereo engine failure and shutdown', levels);

    // Run all specialized combat & edge-case scenarios inside the live browser context
    const report = await evaluate(`(() => {
      const check = (ok, msg) => { if (!ok) throw new Error(msg); };
      const finiteVec = v => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
      const results = [];

      document.getElementById('opt-mode').value = 'duel';
      if (typeof llmPilot !== 'undefined') llmPilot.enabled = false;
      const runway = document.getElementById('opt-runway-start');
      const flak = document.getElementById('opt-flak');
      const mode = document.getElementById('opt-mode');
      syncModeOptionVisibility();
      check(!flak.checked, 'Duel flak should default to off');
      const rival = document.getElementById('opt-rival');
      const previousRival = rival.value;
      const prototype = AIRCRAFT_SPECS.ho229;
      const prevSpec = selectedSpecId, prevPlane = playerPlane;
      selectedSpecId = 'ho229';
      for (const solo of ['team', 'nations', 'practice', 'duel', 'ffa']) {
        mode.value = solo;
        updateHangarBrief();
        startArena();
        check(playerPlane === prevPlane && document.getElementById('pilot-id').open &&
          document.getElementById('btn-launch').textContent === L().arena.aircraftSignIn, 'guest blocked: ' + solo);
        document.getElementById('pilot-id').close();
      }
      mode.value = 'duel';
      selectedSpecId = prevSpec;
      updateHangarBrief();
      const launchAsPilot = () => {
        const pub = Object.getOwnPropertyDescriptor(pilotID, 'pub');
        Object.defineProperty(pilotID, 'pub', { value: 'a'.repeat(64), configurable: true });
        try { startArena(); } finally { Object.defineProperty(pilotID, 'pub', pub); }
        check(playerPlane.spec.id === selectedSpecId, 'pilot launch: ' + selectedSpecId);
      };
      const pool = [AIRCRAFT_SPECS.me262, prototype];
      check(aiPool(pool, () => 0).length === 2 && aiPool(pool, () => 0.1).length === 1,
        'rare random prototype');
      rival.value = 'ho229';
      runway.checked = false;
      startArena();
      check(planes[1].spec === prototype && lockedTargetId === null, 'explicit Horten duel without distant lock');
      rival.value = selectedSpecId;
      runway.checked = true;
      startArena();
      const home = AIRFIELDS[playerPlane.side === 'allied' ? 0 : 1];
      check(playerPlane.onGround && playerPlane.speed === 0 && playerPlane.gearDown &&
        getAirfieldAt(playerPlane.pos.x, playerPlane.pos.z) === home,
        'Duel runway start should place the player on the home runway');
      const bot = planes[1];
      check(!inputOpts.flakEnabled && bot.spec.id === playerPlane.spec.id, 'Mirror duel without flak');
      check(bot.onGround && bot.speed === 0 && bot.gearDown &&
        getAirfieldAt(bot.pos.x, bot.pos.z) === AIRFIELDS[home === AIRFIELDS[0] ? 1 : 0],
        'Duel rival should start on the opposite runway');
      for (let tick = 0; tick < 60 * 50 && bot.onGround; tick++) {
        updateAI(bot, 1 / 60);
        bot.stepPhysics(1 / 60);
      }
      check(bot.alive && !bot.onGround && bot.airfieldPlan?.phase === 'climb', 'Rival should take off autonomously');
      rival.value = previousRival;
      flak.click();
      runway.checked = false;
      startArena();
      check(inputOpts.flakEnabled, 'Duel flak can be enabled');
      flak.click();
      mode.value = 'team';
      syncModeOptionVisibility();
      check(flak.checked, 'Team flak should still be enabled');
      mode.value = 'duel';
      syncModeOptionVisibility();
      check(!flak.checked, 'Duel flak independent of team setting');
      check(!playerPlane.onGround && !planes[1].onGround && playerPlane.pos.distanceTo(planes[1].pos) === 3000,
        'Duel air start should retain the 3 km head-on setup');
      results.push('Duel runway and air starts');

      // ---------------------------------------------------------------------
      // 1. Engine fire -> recentAttacker() -> airborne & ground burn + repair
      //    (Regression for 5aaeae8: this.engineFire vs nonexistent this.engines)
      // ---------------------------------------------------------------------
      {
        const victim = planes[1];
        const attacker = playerPlane;
        victim.spawn(new THREE.Vector3(0, 1200, -400), 0, false);
        const origRand = Math.random;
        Math.random = () => 0.01; // force ignition when engine is knocked out
        victim.hp = 1e6;
        victim.takeDamage(900, attacker, false, 'engine', true);
        victim.hp = victim.spec.hp * 0.75; // above 50% so recentAttacker() relies on engineFire > 0
        Math.random = origRand;
        check(victim.engineFire > 0, 'engine fire should ignite when engine is destroyed');

        // Age lastAttackerTime past 30s recency window: recentAttacker() MUST still credit via engineFire
        victim.lastAttackerTime = performance.now() - 60000;
        check(victim.recentAttacker() === attacker, 'recentAttacker must credit attacker while engineFire > 0');

        // Let fire burn victim to death in midair (3% HP/s -> 25% HP burns out in ~8.5s)
        victim.hp = victim.spec.hp * 0.25;
        victim.engineFire = 15;
        for (let i = 0; i < 60 * 15 && victim.alive; i++) victim.stepPhysics(1 / 60);
        check(!victim.alive, 'sustained airborne engine fire should destroy aircraft');
        check(victim.lastAttacker === attacker, 'airborne fire kill should credit attacker');

        // Ground fire kill path (onGround = true on enemy runway so serviceOnGround doesn't extinguish it)
        const enemyAf = AIRFIELDS.find(a => a.side !== victim.side) || AIRFIELDS[0];
        victim.spawn(new THREE.Vector3(enemyAf.x, enemyAf.y + 2.2, enemyAf.z), enemyAf.angle, true);
        victim.lastAttacker = attacker;
        victim.engineFire = 12;
        victim.hp = 15;
        for (let i = 0; i < 60 * 10 && victim.alive; i++) victim.stepPhysics(1 / 60);
        check(!victim.alive, 'ground engine fire should destroy aircraft cleanly');

        // Friendly runway service extinguishes active engineFire
        const af = AIRFIELDS.find(a => a.side === victim.side) || AIRFIELDS[0];
        victim.spawn(new THREE.Vector3(af.x, af.y + 2.2, af.z), af.angle, true);
        victim.speed = 0;
        victim.engineFire = 8;
        victim.hp = victim.spec.hp * 0.5;
        victim.serviceOnGround(af, 5);
        check(victim.engineFire === 0, 'friendly runway service should extinguish engineFire');
        results.push('engineFire-air-ground-repair');
      }

      // ---------------------------------------------------------------------
      // 2. Twin-engine asymmetric failure & HUD rendering
      // ---------------------------------------------------------------------
      {
        const twins = ['p38', 'me410', 'me262', 'mosquito', 'meteor', 'ki45', 'ho229'];
        for (const id of twins) {
          selectedSpecId = id;
          launchAsPilot();
          const p = playerPlane;
          check(p.isTwin && p.parts.engineL === 100 && p.parts.engineR === 100, id + ' should be twin-engine');
          if (id === 'ho229') {
            const hit = x => classifyHitZone(p, new THREE.Vector3(x, 0.14, 0).applyQuaternion(p.quat).add(p.pos));
            check(hit(-1.12) === 'engineL' && hit(1.12) === 'engineR' && hit(2.4) === 'wingR',
              'integrated Horten engines');
          }
          p.hp = 1e6;
          p.takeDamage(900, null, false, 'engineL', true);
          p.hp = p.spec.hp;
          check(p.parts.engineL === 0 && p.parts.engineR === 100 && p.enginePower === 0.5, id + ' single-engine out');
          p.inPitch = p.inRoll = p.inYaw = 0;
          for (let i = 0; i < 20; i++) p.stepPhysics(1 / 60);
          check(p.angVelY > 0 && finiteVec(p.pos) && finiteVec(p.vel), id + ' asymmetric yaw & finite state');
          updateHUD(1 / 60);
          p.hp = 1e6;
          p.takeDamage(900, null, false, 'engineR', true);
          p.hp = p.spec.hp;
          check(p.enginePower === 0 && p.parts.engine === 0, id + ' both engines out');
          updateHUD(1 / 60);
        }
        results.push('twin-engine-asymmetric(' + twins.length + ')');
      }

      // ---------------------------------------------------------------------
      // 3. Touchdown audio (tire screech, hard gear collapse, belly landing, water crash)
      // ---------------------------------------------------------------------
      {
        let screeches = 0, scrapes = 0;
        const origScreech = sound.playTireScreech.bind(sound);
        const origScrape = sound.playBellyScrape.bind(sound);
        sound.playTireScreech = (...args) => { screeches++; return origScreech(...args); };
        sound.playBellyScrape = (...args) => { scrapes++; return origScrape(...args); };

        selectedSpecId = 'spitfire';
        launchAsPilot();
        const p = playerPlane;
        const af = AIRFIELDS.find(a => a.side === p.side) || AIRFIELDS[0];

        // 3a. Normal gear-down runway touchdown -> tire screech
        p.spawn(new THREE.Vector3(af.x, af.y + 2.0, af.z), af.angle, false);
        p.gearDown = true; p.gearProgress = 1;
        p.vel.set(0, -4, -p.spec.stallSpeed * 1.25);
        p.speed = p.vel.length();
        p.stepPhysics(1 / 60);
        check(p.alive && p.onGround && p.gearDown, 'normal runway touchdown should succeed');
        check(screeches === 1 && scrapes === 0, 'normal touchdown should trigger tire screech only');

        // 3b. Hard landing (sink > 18) -> collapses gear & triggers belly scrape
        screeches = scrapes = 0;
        p.spawn(new THREE.Vector3(af.x, af.y + 2.0, af.z), af.angle, false);
        p.gearDown = true; p.gearProgress = 1;
        p.vel.set(0, -19.5, -p.spec.stallSpeed * 1.2);
        p.speed = p.vel.length();
        p.stepPhysics(1 / 60);
        check(p.alive && p.onGround && !p.gearDown, 'hard landing should collapse gear into belly slide');
        check(scrapes === 1 && screeches === 0, 'gear-collapse landing should trigger belly scrape');

        // 3c. Gear-up emergency belly landing -> belly scrape
        screeches = scrapes = 0;
        p.spawn(new THREE.Vector3(af.x, af.y + 2.0, af.z), af.angle, false);
        p.gearDown = false; p.gearProgress = 0;
        p.vel.set(0, -4, -p.spec.stallSpeed * 1.2);
        p.speed = p.vel.length();
        p.stepPhysics(1 / 60);
        check(p.alive && p.onGround && !p.gearDown, 'belly landing should survive on runway');
        check(scrapes === 1 && screeches === 0, 'belly landing should trigger belly scrape only');

        // A down command is not a lock, even near the end of travel.
        screeches = scrapes = 0;
        p.spawn(new THREE.Vector3(af.x, af.y + 2.0, af.z), af.angle, false);
        p.gearDown = true; p.gearProgress = 0.95;
        p.vel.set(0, -4, -p.spec.stallSpeed * 1.2);
        p.speed = p.vel.length();
        p.stepPhysics(1 / 60);
        check(p.onGround && !p.gearDown && !p.gearProgress && scrapes === 1 && !screeches,
          'unlocked gear cannot support a normal landing');

        // 3d. Water crash over river
        const riverX = getRiverCenterX(0);
        p.spawn(new THREE.Vector3(riverX, 1.5, 0), 0, false);
        p.vel.set(0, -25, -80);
        p.stepPhysics(1 / 60);
        check(!p.alive, 'water impact should kill aircraft cleanly');

        sound.playTireScreech = origScreech;
        sound.playBellyScrape = origScrape;
        results.push('touchdown-audio-and-water-crash');
      }

      // ---------------------------------------------------------------------
      // 4. Wing G-overload breakoff & dying spin + twin wing loss kills engine
      // ---------------------------------------------------------------------
      {
        selectedSpecId = 'bf109';
        startArena();
        const victim = planes[1];
        const attacker = playerPlane;
        const killsBefore = attacker.kills;
        victim.spawn(new THREE.Vector3(0, 1400, -300), 0, false);
        victim.parts.wingL = 8;
        victim.wingAttackers.wingL = attacker;
        victim.gForce = 9.5;
        for (let i = 0; i < 120 && victim.alive; i++) victim.stressWings(1 / 60);
        check(!victim.alive && victim.brokenWing === 'wingL', 'damaged wing should break under G-overload');
        check(attacker.kills === killsBefore + 1, 'wing overload should credit kill to wing attacker');
        for (let i = 0; i < 60; i++) victim.stepDying(1 / 60);

        // Twin-engine wing break kills corresponding side engine
        selectedSpecId = 'p38';
        startArena();
        const twin = playerPlane;
        twin.breakWing('wingR', planes[1]);
        check(!twin.alive && twin.parts.engineR === 0 && twin.parts.engineL === 100, 'twin wingR loss kills engineR');
        results.push('wing-overload-and-twin-wing-loss');
      }

      // ---------------------------------------------------------------------
      // 5. Mid-air collision
      // ---------------------------------------------------------------------
      {
        selectedSpecId = 'p51';
        startArena();
        const a = playerPlane, b = planes[1];
        a.spawn(new THREE.Vector3(0, 1200, 0), 0, false);
        b.spawn(new THREE.Vector3(0, 1200, 1), Math.PI, false);
        checkAircraftCollisions();
        check(!a.alive && !b.alive, 'mid-air collision should destroy both aircraft cleanly');
        results.push('midair-collision');
      }

      // ---------------------------------------------------------------------
      // 6. Extreme flight envelopes: vertical stall tip-over, WEP overheat cut,
      //    and N1K1-J automatic combat flaps
      // ---------------------------------------------------------------------
      {
        // 6a. Steep vertical climb stall tip-over (no NaN)
        selectedSpecId = 'spitfire';
        launchAsPilot();
        const p = playerPlane;
        p.spawn(new THREE.Vector3(0, 1500, 0), 0, false);
        p.quat.setFromEuler(new THREE.Euler(Math.PI * 0.44, 0, 0, 'YXZ'));
        p.vel.set(0, 14, -2);
        p.speed = p.vel.length();
        p.throttle = 0.2;
        let tipped = false;
        for (let i = 0; i < 180 && p.alive; i++) {
          p.stepPhysics(1 / 60);
          if (p.stallTipOver > 0.05) tipped = true;
          check(finiteVec(p.pos) && finiteVec(p.vel), 'vertical stall must stay finite');
        }
        check(tipped, 'steep climb apex should trigger stallTipOver');

        // 6b. WEP auto-cut on overheat (> 116 C)
        p.spawn(new THREE.Vector3(0, 1500, 0), 0, false);
        p.wep = true;
        p.engineTemp = 118;
        p.stepPhysics(1 / 60);
        check(!p.wep, 'WEP should auto-cut when engineTemp > 116');

        // 6c. N1K1-J Shiden automatic combat flaps
        selectedSpecId = 'n1k1';
        startArena();
        const shiden = playerPlane;
        shiden.spawn(new THREE.Vector3(0, 1200, 0), 0, false);
        shiden.vel.set(0, 0, -shiden.spec.cruiseSpeed * 0.8);
        shiden.speed = shiden.vel.length();
        shiden.inPitch = 0.8;
        check(shiden.combatFlaps === true, 'N1K1-J should deploy autoCombatFlaps when pulling below cruise');
        shiden.inPitch = 0;
        check(shiden.combatFlaps === false, 'N1K1-J should retract autoCombatFlaps when stick neutral');
        results.push('stall-tipover-wep-overheat-autoflaps');
      }

      // ---------------------------------------------------------------------
      // 7. Easter-egg flags presence & wave animation
      // ---------------------------------------------------------------------
      {
        check(Array.isArray(easterEggFlags) && easterEggFlags.length === 3, 'three Easter-egg flags should exist');
        const ids = easterEggFlags.map(f => f.id).sort();
        check(ids.join(',') === 'bitcoin,madeira,nostr', 'flags should be bitcoin, madeira, nostr');
        updateEasterEggFlags(0);
        const waves = easterEggFlags.map(f => f.geo.attributes.position.array.slice());
        updateEasterEggFlags(2.5);
        easterEggFlags.forEach((f, index) => {
          const mesh = scene.children.flatMap(group => group.children).find(child => child.geometry === f.geo);
          check(mesh?.visible && mesh.parent.visible && mesh.material.visible, f.id + ' flag hidden');
          const pos = f.geo.attributes.position;
          let motion = 0;
          for (let i = 0; i < pos.count; i++) {
            const delta = Math.abs(pos.getZ(i) - waves[index][3 * i + 2]);
            if (pos.getX(i) <= 0.5) check(delta === 0, f.id + ' flag detached from mast');
            motion = Math.max(motion, delta);
          }
          check(motion > 0.1, f.id + ' flag frozen');
        });
        results.push('easter-egg-flags');
      }

      // ---------------------------------------------------------------------
      // Local file playback uses the native MP3 path. Observe the actual
      // elements, including interruption and resumption without a new latch.
      {
        selectedSpecId = 'fw190';
        startArena();
        const p = playerPlane;
        const clip = name => sound.gearClips.get(name).audio;
        const moving = name => !clip(name).paused && clip(name).loop;
        const quiet = () => [...sound.gearClips.values()].every(c => c.audio.paused);
        planes[1].gearDown = true;
        planes[1].stepGear(0.1);
        check(quiet(), 'AI gear should be silent');
        p.gearDown = true;
        p.stepGear(1);
        check(moving('electric') && !clip('unlock').paused, 'electric drive and unlock');
        sound.setMuted(true);
        check(quiet(), 'mute stops gear');
        sound.setMuted(false);
        p.stepGear(0.1);
        check(moving('electric') && clip('unlock').paused, 'resume without a second latch');
        p.gearDown = false;
        p.stepGear(0.1);
        check(sound.gearVoices.size === 1 && sound.gearDirection === false, 'reverse without overlap');
        sound.updateFlight(0, 0, 0, false);
        check(quiet(), 'pause stops gear');
        p.stepGear(2);
        check(!clip('lock').paused && !moving('electric'), 'stowed lock');
        p.spawn(new THREE.Vector3(0, 1200, 0), 0);
        check(quiet(), 'respawn stops lock');
        p.gearDown = true;
        p.stepGear(0.5);
        check(moving('electric'), 'drive restarted after respawn');
        p.kill(null, L().causes.ground);
        check(quiet() && !sound.gearVoices.size, 'crash clears all gear cues');
        results.push('recorded-gear-lifecycle');
      }

      // 8. Full fleet combat, weapon fire & HUD stress sweep
      // ---------------------------------------------------------------------
      {
        const allIds = Object.keys(AIRCRAFT_SPECS);
        check(allIds.length === 37, 'expected 37 aircraft specs, got ' + allIds.length);
        for (const id of allIds) {
          selectedSpecId = id;
          launchAsPilot();
          const p = playerPlane;
          if (p.spec.fixedGear) {
            p.stepGear(1);
            check(p.gearLocked && !p.spec.gearType, id + ' fixed gear');
            check(!sound.gearVoices.size, id + ' silent fixed gear');
          } else {
            const {gearExtendTime, gearRetractTime, gearType} = p.spec;
            check(gearExtendTime > 0 && gearRetractTime > 0 && gearType, id + ' gear profile');
            if (id === 'p39') check(Math.abs(gearRetractTime - 44 / 3) < 1e-8, 'P-39 timing scale');
            if (id === 'mosquito') check(Math.abs(gearRetractTime - 40 / 3) < 1e-8, 'Mosquito timing scale');
            p.gearDown = true;
            p.stepGear(gearExtendTime / 2);
            check(sound.gearClips.get(gearType).audio.loop && !sound.gearClips.get(gearType).audio.paused,
              id + ' active drive recording');
            updateHUD(1 / 60);
            check(!p.gearLocked && document.getElementById('light-gear').textContent === '↓50%', id + ' extending');
            p.gearDown = false;
            p.stepGear(gearRetractTime / 4);
            check(p.gearProgress === 0.25, id + ' reverse in place');
            p.gearDown = true;
            const shortLock = id === 'me262' || id === 'he162';
            p.stepGear(gearExtendTime * 0.72);
            check(sound.gearClips.get(gearType).audio.paused === shortLock, id + ' drive at 97%');
            check(sound.gearClips.get('lock-short').audio.paused, id + ' no premature down-lock');
            p.stepGear(gearExtendTime);
            check(p.gearLocked, id + ' down and locked');
            check(!sound.gearClips.get(shortLock ? 'lock-short' : 'lock').audio.paused, id + ' down-lock clip');
            p.gearDown = false;
            p.stepGear(gearRetractTime);
            check(!sound.gearClips.get('lock').audio.paused, id + ' normal up-lock');
            check(!p.gearLocked && p.gearProgress === 0, id + ' stowed');
          }
          p.fireMG = true;
          p.fireCannon = true;
          for (let i = 0; i < 4; i++) p.stepPhysics(1 / 60);
          p.fireMG = false;
          p.fireCannon = false;
          for (const zone of ['fuselage', 'wingL', 'wingR', 'tail', 'engine']) {
            if (p.alive) p.takeDamage(12, planes[1], false, zone, true);
          }
          updateHUD(1 / 60);
          updateRadar();
          check(finiteVec(p.pos) && finiteVec(p.vel), id + ' state must remain finite');
        }
        results.push('fleet-37-combat-hud-sweep');
      }

      return results;
    })()`);

    // Runway and resource checks fly the Spitfire.
    await evaluate(`Object.defineProperty(pilotID, 'pub', { value: 'a'.repeat(64), configurable: true }); true`);
    const arena = await evaluate(`(${require('./arena-regression.cjs')})()`);
    console.log('PASS: arena flight, practice, radar and impacts', arena);
    const traffic = await evaluate(`(${require('./runway-traffic.cjs')})()`);
    console.log('PASS: runway reservations, go-arounds and rejected takeoffs', traffic);
    const resources = await evaluate(`(${require('./aircraft-resources.cjs')})()`);
    console.log('PASS: 20 FFA restarts, private and shared aircraft resources', resources);
    assert.deepEqual(exceptions, [], 'uncaught browser runtime exceptions during combat scenarios');
    console.log('PASS: specialized browser combat scenarios:', report.join(', '));
  } catch (error) {
    try { await diagnose?.(error); } catch (e) { console.warn('Diagnostics unavailable:', e); }
    throw error;
  } finally {
    socket?.close();
    const exited = new Promise(resolve => browser.once('exit', resolve));
    if (browser.exitCode === null) { browser.kill(); await exited; }
    clearTimeout(timeout);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
