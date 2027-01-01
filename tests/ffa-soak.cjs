'use strict';

// Dependency-free Chromium live FFA soak test (Node >= 22).
// Runs a real 5 min (300 s default, override with --seconds=N) solo
// Free-for-All session with an active test pilot, camera switching,
// multi-aircraft respawns, NaN/leak checks, and zero-exception verification.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { pathToFileURL } = require('node:url');

const massBattle = process.argv.includes('--mass-battle');
const unlimited = process.argv.includes('--unlimited-ammo');
const pilots = massBattle ? 40 : 12;
const secArg = process.argv.find(a => a.startsWith('--seconds='));
const durationSec = secArg ? Number(secArg.slice(10)) : (massBattle ? 120 : 300);
const seedArg = process.argv.find(a => a.startsWith('--seed='));
const seed = seedArg ? Number(seedArg.slice(7)) : randomBytes(4).readUInt32LE();
assert.ok(Number.isInteger(durationSec) && durationSec >= 5 && durationSec <= 3600, 'Invalid --seconds');
assert.ok(!massBattle || durationSec >= 60, 'Mass battle needs at least 60 seconds');
assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Invalid --seed');
const { flags, software, logRenderer } = require('./chromium-renderer.cjs')({ defaultSoftware: true });
const commit = process.env.GITHUB_SHA || spawnSync('git', ['rev-parse', 'HEAD'], {
  cwd: __dirname, encoding: 'utf8'
}).stdout?.trim() || 'unknown';

(async () => {
  const tmpRoot = process.env.TEST_TMPDIR || os.tmpdir();
  const artifacts = process.env.FFA_ARTIFACT_DIR || fs.mkdtempSync(path.join(tmpRoot, 'ffa-report-'));
  fs.mkdirSync(artifacts, { recursive: true });
  const report = { commit, seed, durationSec, pilots, unlimited, mode: software ? 'software' : 'gpu', exceptions: [], consoleErrors: [] };
  const save = () => fs.writeFileSync(path.join(artifacts, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`FFA: ${commit}, ${pilots} pilots, --seconds=${durationSec} --seed=${seed}, artifacts: ${artifacts}`);
  save();
  const profile = fs.mkdtempSync(path.join(tmpRoot, 'dogfight-ffa-soak-'));
  const browser = spawn(process.env.CHROMIUM || '/usr/bin/chromium', [
    '--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check',
    ...(process.env.CI ? ['--no-sandbox'] : []),
    ...flags,
    '--enable-precise-memory-info', 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  let socket, session, send, evaluate;
  const timeout = setTimeout(() => {
    console.error(`Chromium FFA soak test timeout after ${durationSec + 90}s`);
    browser.kill();
  }, (durationSec + 90) * 1000);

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
    const pending = new Map(), exceptions = report.exceptions;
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
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error' && report.consoleErrors.length < 30) {
        report.consoleErrors.push(msg.params.args.map(a => a.description ?? a.value).join(' ').slice(0, 1000));
      }
    });
    socket.addEventListener('close', () => {
      for (const task of pending.values()) task.reject(new Error('Browser connection closed'));
      pending.clear();
    });

    send = (method, params = {}, sid = session) => new Promise((resolve, reject) => {
      const req = ++id;
      pending.set(req, { resolve, reject });
      socket.send(JSON.stringify(sid ? { id: req, method, params, sessionId: sid } : { id: req, method, params }));
    });
    evaluate = async expression => {
      const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      }
      return res.result.value;
    };

    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, null);
    session = (await send('Target.attachToTarget', { targetId, flatten: true }, null)).sessionId;
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      let state = ${seed};
      Math.random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
    })()` });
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
    assert.deepEqual(exceptions, [], 'initial FFA runtime errors');

    report.renderer = await logRenderer(evaluate);
    const summary = await evaluate(`new Promise((resolve, reject) => {
      const durationMs = ${durationSec * 1000};
      const pilots = ${pilots};
      const unlimited = ${unlimited};
      const battles = [];
      let rounds, simulated = 0;
      const step = stepSolo;
      stepSolo = function (dt) {
        simulated += dt;
        return step(dt);
      };
      const ammo = p => [p.mgAmmo, p.cannonAmmo, p.rearAmmo ?? 0];
      function recordBattle() {
        const pilots = planes.map(p => {
          const row = rounds.get(p);
          const remaining = ammo(p);
          if (unlimited && remaining.some((n, i) => n !== row.start[i]))
            throw Error('Unlimited ammunition depleted: ' + p.id);
          return { ...row, remaining };
        });
        battles.push({ endSimSec: +simulated.toFixed(2), pilots });
      }
      const shooters = new Set();
      let peakShooters = 0, peakDrawCalls = 0, peakTriangles = 0;
      function checkFormation() {
        if (!gameActive || gameMode !== 'ffa' || planes.length !== pilots ||
            new Set(planes.map(p => p.id)).size !== pilots || !planes.every(p => p.alive))
          throw Error('Expected live FFA with ' + pilots + ' distinct pilots');
        shooters.clear();
        if (inputOpts.infiniteAmmo !== unlimited) throw Error('Wrong ammunition mode');
        rounds = new Map(planes.map(p => [p, {
          id: p.id, aircraft: p.spec.id, player: p.isPlayer, start: ammo(p), fired: [0, 0, 0]
        }]));
      }
      const roster = ['spitfire', 'bf109', 'meteor', 'p51', 'n1k1', 'p38', 'fw190'];
      let rosterIdx = 0;
      const phases = ['normal', 'pursuit', 'low-flight', 'camera', 'weapons'];
      const frameTimes = [];
      const trace = window.ffaTrace = [];
      let lastTrace = -500, lastFrame = 0, stalled = false, overloaded = false;

      const stats = {
        startedAt: performance.now(),
        frames: 0,
        deaths: 0, victories: 0,
        respawns: 0,
        planesFlown: ['spitfire'],
        maxSpeedKmh: 0,
        maxG: 0,
        maxTempC: 0,
        maxProjectiles: 0,
        maxParticles: 0,
        sawFire: false,
        sawStall: false,
        cameraSwitches: 0,
        phaseFrames: Object.fromEntries(phases.map(name => [name, 0])),
        playerKills: 0, totalKills: 0, deathCauses: {},
        hits: 0, mg: 0, cannon: 0, stalls: 0, overloads: 0,
        enemyShots: 0, closestEnemy: Infinity, firstContactSec: null, minAGL: Infinity,
        errors: []
      };

      const onErr = e => stats.errors.push(e.message || String(e.error));
      const onRej = e => stats.errors.push('unhandledrejection: ' + String(e.reason));
      window.addEventListener('error', onErr);
      window.addEventListener('unhandledrejection', onRej);
      renderer.domElement.addEventListener('webglcontextlost', () => stats.errors.push('WebGL context lost'));
      // Count actual projectile events across aircraft changes, not key presses.
      const fire = fireProjectile, damage = Aircraft.prototype.takeDamage, kill = Aircraft.prototype.kill;
      fireProjectile = function (owner, cannon, ...rest) {
        // Ammo units, not tracer meshes: some aircraft use multiple muzzle offsets.
        if (rounds.has(owner)) rounds.get(owner).fired[cannon ? 1 : 0] += rest[0];
        const before = projectiles.length;
        const result = fire(owner, cannon, ...rest);
        const added = projectiles.length - before;
        if (owner.isPlayer) stats[cannon ? 'cannon' : 'mg'] += added;
        else if (!owner.isFlak && added > 0) {
          stats.enemyShots += added;
          shooters.add(owner.id);
          peakShooters = Math.max(peakShooters, shooters.size);
        }
        return result;
      };
      const launch = launchRound;
      launchRound = function (owner, ...args) {
        if (args[6] === 'rear') rounds.get(owner).fired[2]++;
        return launch(owner, ...args);
      };
      Aircraft.prototype.takeDamage = function (amount, attacker, cannon, zone, weapon) {
        if (this.alive && weapon && attacker?.isPlayer && !this.isPlayer) stats.hits++;
        return damage.apply(this, arguments);
      };
      Aircraft.prototype.kill = function (attacker, cause) {
        if (this.alive) {
          if (this.isPlayer) stats.deathCauses[cause] = (stats.deathCauses[cause] || 0) + 1;
          if (attacker && attacker !== this && !attacker.isFlak) {
            stats.totalKills++;
            if (attacker.isPlayer) stats.playerKills++;
          }
        }
        return kill.apply(this, arguments);
      };

      // The hangar lists pilot counts as team sizes, even in FFA.
      document.getElementById('mode-tab-solo').click();
      // Keep benchmarks comparable instead of lowering resolution under load.
      const graphics = document.getElementById('opt-graphics');
      graphics.value = '100';
      graphics.dispatchEvent(new Event('change'));
      const modeSel = document.getElementById('opt-mode');
      modeSel.value = 'ffa';
      modeSel.dispatchEvent(new Event('change'));
      document.getElementById('opt-bots').value = String(pilots / 2);
      document.getElementById('opt-inf-ammo').checked = unlimited;
      document.getElementById('opt-runway-start').checked = false;
      document.getElementById('opt-control').value = 'keyboard';
      document.getElementById('opt-control').dispatchEvent(new Event('change'));
      if (typeof llmPilot !== 'undefined') llmPilot.enabled = false;
      Object.defineProperty(pilotID, 'pub', { value: 'a'.repeat(64), configurable: true });
      selectedSpecId = roster[0];
      document.getElementById('btn-launch').click();
      checkFormation();
      stats.startedAt = performance.now();

      const finiteVec = v => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
      let lastCamSwitch = 0;
      let inactiveSince = null;
      const samples = [];
      let sampleStart = 0, sampleFrames = 0;

      function finish(err) {
        window.removeEventListener('error', onErr);
        window.removeEventListener('unhandledrejection', onRej);
        keys['KeyW'] = keys['KeyS'] = keys['KeyA'] = keys['KeyD'] = keys['KeyQ'] = keys['KeyE'] = false;
        keys['Space'] = keys['KeyX'] = false;
        if (err) return reject(err);
        const elapsedSec = (performance.now() - stats.startedAt) / 1000;
        const slowest = frameTimes.sort((a,b) => b-a).slice(0, Math.ceil(frameTimes.length / 100));
        const shots = stats.mg + stats.cannon;
        recordBattle();
        resolve({
          simulatedSec: +simulated.toFixed(2),
          battles,
          elapsedSec: +elapsedSec.toFixed(1),
          frames: stats.frames,
          samples,
          avgFps: +(stats.frames / Math.max(1, elapsedSec)).toFixed(1),
          onePercentLowFps: +(1000 * slowest.length / slowest.reduce((a,b) => a+b, 0)).toFixed(2),
          worstFrameMs: Math.round(slowest[0]),
          phaseFrames: stats.phaseFrames,
          playerKills: stats.playerKills, totalKillsAll: stats.totalKills,
          mg: stats.mg, cannon: stats.cannon, hits: stats.hits,
          accuracyPct: shots ? +(100 * stats.hits / shots).toFixed(2) : null,
          deathCauses: stats.deathCauses, stalls: stats.stalls, overloads: stats.overloads,
          enemyShots: stats.enemyShots, closestEnemy: Math.round(stats.closestEnemy),
          firstContactSec: stats.firstContactSec, minAGL: Math.round(stats.minAGL),
          deaths: stats.deaths,
          victories: stats.victories,
          respawns: stats.respawns,
          planesFlown: stats.planesFlown,
          cameraSwitches: stats.cameraSwitches,
          maxSpeedKmh: stats.maxSpeedKmh,
          maxG: +stats.maxG.toFixed(1),
          maxTempC: +stats.maxTempC.toFixed(1),
          maxProjectiles: stats.maxProjectiles,
          maxParticles: stats.maxParticles,
          peakShooters, peakDrawCalls, peakTriangles,
          sawFire: stats.sawFire,
          sawStall: stats.sawStall,
          errors: stats.errors
        });
      }

      function tick() {
        try {
          stats.frames++;
          const elapsedMs = performance.now() - stats.startedAt;
          if (lastFrame) frameTimes.push(elapsedMs - lastFrame);
          lastFrame = elapsedMs;
          const phase = phases[Math.floor(elapsedMs / 60000) % phases.length];
          if (stats.errors.length) throw Error(stats.errors[0]);
          if (renderer.getContext().isContextLost()) throw Error('WebGL context lost');
          peakDrawCalls = Math.max(peakDrawCalls, renderer.info.render.calls);
          peakTriangles = Math.max(peakTriangles, renderer.info.render.triangles);
          if (elapsedMs - lastTrace >= 500 && playerPlane) {
            lastTrace = elapsedMs;
            trace.push({ ms: Math.round(elapsedMs), phase, aircraft: playerPlane.spec.id,
              pos: playerPlane.pos.toArray(), speedKmh: playerPlane.speed * 3.6, alive: playerPlane.alive,
              throttle: playerPlane.throttle, keys: Object.keys(keys).filter(k => keys[k]) });
            if (trace.length > 20) trace.shift();
          }
          if (elapsedMs - sampleStart >= 30000 || elapsedMs >= durationMs) {
            const { geometries, textures } = renderer.info.memory;
            samples.push({
              seconds: Math.round(elapsedMs / 1000),
              alive: planes.filter(p => p.alive).length,
              fps: +((stats.frames - sampleFrames) * 1000 / (elapsedMs - sampleStart)).toFixed(2),
              heapMiB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
              geometries, textures, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles
            });
            sampleStart = elapsedMs;
            sampleFrames = stats.frames;
          }
          if (elapsedMs >= durationMs) return finish(null);

          // Invariant checks across all aircraft & pools
          stats.maxProjectiles = Math.max(stats.maxProjectiles, projectiles.length);
          stats.maxParticles = Math.max(stats.maxParticles, particles.length);
          if (projectiles.length > 1500) return finish(new Error('projectile pool leak: ' + projectiles.length));
          if (particles.length > 2500) return finish(new Error('particle pool leak: ' + particles.length));
          for (const p of planes) {
            if (!finiteVec(p.pos) || !finiteVec(p.vel) || !Number.isFinite(p.hp) || !Number.isFinite(p.engineTemp)) {
              return finish(new Error('non-finite state on ' + p.spec.id));
            }
            if (p.engineFire > 0) stats.sawFire = true;
          }

          if (playerPlane && playerPlane.alive && gameActive && !paused) {
            stats.phaseFrames[phase]++;
            inactiveSince = null;
            stats.maxSpeedKmh = Math.max(stats.maxSpeedKmh, Math.round(playerPlane.speed * 3.6));
            stats.maxG = Math.max(stats.maxG, Math.abs(playerPlane.gForce || 0));
            stats.maxTempC = Math.max(stats.maxTempC, playerPlane.engineTemp || 0);
            if (!stalled && playerPlane.stallAmount > 0.4) stats.stalls++;
            stalled = playerPlane.stallAmount > 0.4;
            if (!overloaded && Math.abs(playerPlane.gForce) > 8) stats.overloads++;
            overloaded = Math.abs(playerPlane.gForce) > 8;
            stats.sawStall ||= stalled;

            let target = null, bestD = Infinity;
            for (const other of planes) {
              if (!other.alive || other === playerPlane) continue;
              const d = playerPlane.pos.distanceTo(other.pos);
              if (d < bestD) { bestD = d; target = other; }
            }

            keys['KeyW'] = keys['KeyS'] = keys['KeyA'] = keys['KeyD'] = keys['KeyQ'] = keys['KeyE'] = false;
            keys['Space'] = keys['KeyX'] = false;
            stats.closestEnemy = Math.min(stats.closestEnemy, bestD);
            if (bestD <= 1000 && stats.firstContactSec === null) stats.firstContactSec = +(elapsedMs / 1000).toFixed(2);

            if (target) {
              const toT = target.pos.clone().sub(playerPlane.pos);
              const local = toT.applyQuaternion(playerPlane.quat.clone().invert());
              const horiz = Math.atan2(local.x, -local.z);
              const vert = Math.atan2(local.y, -local.z);
              const agl = playerPlane.pos.y - Math.max(0, getTerrainHeight(playerPlane.pos.x, playerPlane.pos.z));
              stats.minAGL = Math.min(stats.minAGL, agl);
              const aggressive = phase === 'pursuit' || phase === 'weapons';
              const ahead = playerPlane.pos.clone().addScaledVector(playerPlane.vel, 2);
              const clearance = ahead.y - Math.max(0, getTerrainHeight(ahead.x, ahead.z));

              if (phase === 'low-flight') {
                // Fly the terrain rather than the target. Look two seconds ahead.
                if (Math.abs(playerPlane.rollAngle) > 0.15) keys[playerPlane.rollAngle > 0 ? 'KeyD' : 'KeyA'] = true;
                if (agl < 110 || clearance < 100) keys['KeyS'] = true;
                else if (clearance > 175 && playerPlane.pitchAngle > -0.22) keys['KeyW'] = true;
                else if (playerPlane.pitchAngle < -0.23) keys['KeyS'] = true;
                playerPlane.throttle = 0.84;
                playerPlane.wep = playerPlane.flaps = false;
              } else if (agl < 180) {
                keys['KeyS'] = true;
                playerPlane.throttle = 1.0;
                playerPlane.flaps = false;
              } else {
                if (horiz > 0.14) keys['KeyD'] = true;
                else if (horiz < -0.14) keys['KeyA'] = true;
                if (vert > 0.08 || Math.abs(horiz) > 0.5) keys['KeyS'] = true;
                else if (vert < -0.12) keys['KeyW'] = true;
                if (horiz > 0.04 && horiz < 0.25) keys['KeyE'] = true;
                else if (horiz < -0.04 && horiz > -0.25) keys['KeyQ'] = true;

                const cone = Math.hypot(horiz, vert);
                if (phase === 'weapons' || (bestD < (aggressive ? 900 : 650) && cone < (aggressive ? 0.24 : 0.16) && local.z < 0)) {
                  keys['Space'] = true;
                  if (aggressive || (bestD < 450 && cone < 0.10)) keys['KeyX'] = true;
                }
                playerPlane.flaps = bestD < 360 && playerPlane.speed < playerPlane.spec.cruiseSpeed * 0.85;
                playerPlane.throttle = playerPlane.engineTemp > 108 ? 0.78 : 1.0;
                playerPlane.wep = playerPlane.engineTemp < 98 && (aggressive || bestD > 500);
              }
            }

            if (elapsedMs - lastCamSwitch > (phase === 'camera' ? 5000 : 25000)) {
              lastCamSwitch = elapsedMs;
              inputOpts.cameraMode = inputOpts.cameraMode === 'cockpit' ? 'chase' : 'cockpit';
              updateCameraVisibility();
              stats.cameraSwitches++;
            }
          } else {
            if (inactiveSince === null) {
              inactiveSince = elapsedMs;
              if (!playerPlane?.alive) stats.deaths++;
            }
            const inactiveMs = elapsedMs - inactiveSince;
            if (inactiveMs > 45000) throw Error('FFA did not resume after 45 seconds');
            if (inactiveMs >= 1200 && document.getElementById('death-overlay').style.display === 'flex') {
              const victory = playerPlane.alive;
              rosterIdx = (rosterIdx + 1) % roster.length;
              const expected = roster[rosterIdx];
              selectedSpecId = expected;
              // FFA starts a new battle; respawnPlayer alone reuses the old model.
              recordBattle();
              document.getElementById('btn-respawn').click();
              checkFormation();
              if (!playerPlane.alive || playerPlane.spec.id !== expected)
                throw Error('FFA restart failed for ' + expected);
              if (victory) stats.victories++;
              else stats.respawns++;
              if (!stats.planesFlown.includes(expected)) stats.planesFlown.push(expected);
              stalled = overloaded = false;
              inactiveSince = null;
            }
          }

          requestAnimationFrame(tick);
        } catch (err) {
          finish(err);
        }
      }

      requestAnimationFrame(tick);
    })`);

    report.summary = summary;
    assert.deepEqual(exceptions, [], 'uncaught browser runtime exceptions during FFA soak');
    assert.deepEqual(report.consoleErrors.filter(s => /WebGL|shader error/i.test(s)), [], 'rendering errors');
    assert.deepEqual(summary.errors, [], 'window errors / unhandled rejections during FFA soak');
    assert.ok(summary.frames >= durationSec * 2, `too few frames rendered (${summary.frames} in ${summary.elapsedSec}s)`);
    if (massBattle) {
      assert.ok(summary.battles.every(b => b.pilots.length === pilots), 'missing pilot telemetry');
      assert.ok(summary.battles.some(b => b.pilots.some(p => p.fired.some(n => n > 0) &&
        (unlimited || p.remaining.some((n, i) => n < p.start[i])))), 'no ammunition activity');
      assert.ok(summary.peakShooters >= 10, 'fewer than ten AI pilots fired in any single battle');
      assert.ok(summary.totalKillsAll > 0, 'no combat kills in mass battle');
      assert.ok(summary.peakTriangles > 0 && summary.peakDrawCalls > 0, 'empty renderer statistics');
    }
    if (durationSec >= 300) {
      assert.ok(Object.values(summary.phaseFrames).every(n => n > 0), 'inactive FFA phase');
      assert.ok(summary.enemyShots > 0 && summary.firstContactSec !== null, 'no AI combat');
      assert.ok(summary.mg + summary.cannon > 0, 'player weapons never fired');
    }
    if (durationSec >= 900) {
      // Compare sustained usage after warm-up, not a single GC or shader compilation spike.
      const samples = summary.samples.filter(s => s.seconds >= 90);
      const early = samples.slice(0, 5), late = samples.slice(-6, -1);
      assert.equal(late.length, 5, 'missing long-run telemetry');
      const median = (rows, key) => rows.map(s => s[key]).sort((a, b) => a - b)[2];
      assert.ok(median(late, 'fps') >= median(early, 'fps') * 0.4, 'sustained FPS collapse');
      if (samples.every(s => s.heapMiB !== null)) {
        assert.ok(median(late, 'heapMiB') < median(early, 'heapMiB') + 256, 'sustained JS heap growth >256 MiB');
      }
    }
    save();
    console.log('PASS: live FFA soak test:', summary);
  } catch (error) {
    report.failure = error.stack;
    save();
    if (socket?.readyState === WebSocket.OPEN && session) {
      report.trace = await evaluate('window.ffaTrace || []').catch(() => []);
      save();
      const shot = await send('Page.captureScreenshot', { format: 'png' }).catch(() => null);
      if (shot) fs.writeFileSync(path.join(artifacts, 'failure.png'), Buffer.from(shot.data, 'base64'));
    }
    throw error;
  } finally {
    socket?.close();
    const exited = new Promise(resolve => browser.once('exit', resolve));
    if (browser.exitCode === null) { browser.kill(); await exited; }
    clearTimeout(timeout);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
