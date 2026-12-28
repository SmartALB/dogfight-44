'use strict';

// Dependency-free Chromium live FFA soak test (Node >= 22).
// Runs a real 3:30 min (210 s default, override with --seconds=N) solo
// Free-for-All session with an active test pilot, camera switching,
// multi-aircraft respawns, NaN/leak checks, and zero-exception verification.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const secArg = process.argv.find(a => a.startsWith('--seconds='));
const durationSec = Math.max(5, Number(secArg ? secArg.split('=')[1] : 210) || 210);

(async () => {
  const tmpRoot = process.env.TEST_TMPDIR || os.tmpdir();
  const profile = fs.mkdtempSync(path.join(tmpRoot, 'dogfight-ffa-soak-'));
  const browser = spawn(process.env.CHROMIUM || '/usr/bin/chromium', [
    '--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check',
    ...(process.env.CI
      ? ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
      : ['--enable-gpu', '--disable-software-rasterizer']),
    '--enable-precise-memory-info', 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  let socket, session;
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

    console.log(`Starting live FFA soak test for ${durationSec}s (3:30 min default)...`);
    const summary = await evaluate(`new Promise((resolve, reject) => {
      const durationMs = ${durationSec * 1000};
      const roster = ['spitfire', 'bf109', 'meteor', 'p51', 'n1k1', 'p38', 'fw190'];
      let rosterIdx = 0;

      const stats = {
        startedAt: performance.now(),
        frames: 0,
        deaths: 0,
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
        errors: []
      };

      const onErr = e => stats.errors.push(e.message || String(e.error));
      const onRej = e => stats.errors.push('unhandledrejection: ' + String(e.reason));
      window.addEventListener('error', onErr);
      window.addEventListener('unhandledrejection', onRej);

      // Configure Solo -> Free-for-All (FFA) with 12 pilots
      document.getElementById('mode-tab-solo').click();
      const modeSel = document.getElementById('opt-mode');
      modeSel.value = 'ffa';
      modeSel.dispatchEvent(new Event('change'));
      document.getElementById('opt-control').value = 'keyboard';
      document.getElementById('opt-control').dispatchEvent(new Event('change'));
      if (typeof llmPilot !== 'undefined') llmPilot.enabled = false;
      selectedSpecId = roster[0];
      document.getElementById('btn-launch').click();

      const finiteVec = v => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
      let wasAlive = true;
      let lastCamSwitch = 0;
      let respawnScheduled = false;
      const samples = [];
      let sampleStart = 0, sampleFrames = 0;

      function finish(err) {
        window.removeEventListener('error', onErr);
        window.removeEventListener('unhandledrejection', onRej);
        keys['KeyW'] = keys['KeyS'] = keys['KeyA'] = keys['KeyD'] = keys['KeyQ'] = keys['KeyE'] = false;
        keys['Space'] = keys['KeyX'] = false;
        if (err) return reject(err);
        const elapsedSec = (performance.now() - stats.startedAt) / 1000;
        const totalKillsAll = planes.reduce((acc, p) => acc + (p.kills || 0), 0);
        resolve({
          elapsedSec: +elapsedSec.toFixed(1),
          frames: stats.frames,
          samples,
          avgFps: +(stats.frames / Math.max(1, elapsedSec)).toFixed(1),
          playerKills: playerPlane?.kills || 0,
          totalKillsAll,
          deaths: stats.deaths,
          respawns: stats.respawns,
          planesFlown: stats.planesFlown,
          cameraSwitches: stats.cameraSwitches,
          maxSpeedKmh: stats.maxSpeedKmh,
          maxG: +stats.maxG.toFixed(1),
          maxTempC: +stats.maxTempC.toFixed(1),
          maxProjectiles: stats.maxProjectiles,
          maxParticles: stats.maxParticles,
          sawFire: stats.sawFire,
          sawStall: stats.sawStall,
          errors: stats.errors
        });
      }

      function tick() {
        try {
          stats.frames++;
          const elapsedMs = performance.now() - stats.startedAt;
          if (elapsedMs - sampleStart >= 30000 || elapsedMs >= durationMs) {
            const { geometries, textures } = renderer.info.memory;
            samples.push({
              seconds: Math.round(elapsedMs / 1000),
              fps: +((stats.frames - sampleFrames) * 1000 / (elapsedMs - sampleStart)).toFixed(2),
              heapMiB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
              geometries, textures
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
            wasAlive = true;
            respawnScheduled = false;
            stats.maxSpeedKmh = Math.max(stats.maxSpeedKmh, Math.round(playerPlane.speed * 3.6));
            stats.maxG = Math.max(stats.maxG, Math.abs(playerPlane.gForce || 0));
            stats.maxTempC = Math.max(stats.maxTempC, playerPlane.engineTemp || 0);
            if (playerPlane.stallAmount > 0.4) stats.sawStall = true;

            let target = null, bestD = Infinity;
            for (const other of planes) {
              if (!other.alive || other === playerPlane) continue;
              const d = playerPlane.pos.distanceTo(other.pos);
              if (d < bestD) { bestD = d; target = other; }
            }

            keys['KeyW'] = keys['KeyS'] = keys['KeyA'] = keys['KeyD'] = keys['KeyQ'] = keys['KeyE'] = false;
            keys['Space'] = keys['KeyX'] = false;

            if (target) {
              const toT = target.pos.clone().sub(playerPlane.pos);
              const local = toT.applyQuaternion(playerPlane.quat.clone().invert());
              const horiz = Math.atan2(local.x, -local.z);
              const vert = Math.atan2(local.y, -local.z);
              const agl = playerPlane.pos.y - Math.max(0, getTerrainHeight(playerPlane.pos.x, playerPlane.pos.z));

              if (agl < 180) {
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
                if (bestD < 650 && cone < 0.16 && local.z < 0) {
                  keys['Space'] = true;
                  if (bestD < 450 && cone < 0.10) keys['KeyX'] = true;
                }
                playerPlane.flaps = bestD < 360 && playerPlane.speed < playerPlane.spec.cruiseSpeed * 0.85;
                playerPlane.throttle = playerPlane.engineTemp > 108 ? 0.78 : 1.0;
                playerPlane.wep = playerPlane.engineTemp < 98 && bestD > 500;
              }
            }

            // Alternate between Cockpit & Chase view every 25s
            if (elapsedMs - lastCamSwitch > 25000) {
              lastCamSwitch = elapsedMs;
              inputOpts.cameraMode = inputOpts.cameraMode === 'cockpit' ? 'chase' : 'cockpit';
              updateCameraVisibility();
              stats.cameraSwitches++;
            }
          } else if (playerPlane && !playerPlane.alive && !respawnScheduled) {
            if (wasAlive) { wasAlive = false; stats.deaths++; }
            respawnScheduled = true;
            setTimeout(() => {
              if (performance.now() - stats.startedAt >= durationMs) return;
              const overlay = document.getElementById('death-overlay');
              if (overlay && overlay.style.display === 'flex') {
                rosterIdx = (rosterIdx + 1) % roster.length;
                selectedSpecId = roster[rosterIdx];
                const sel = document.getElementById('respawn-plane');
                if (sel) sel.value = selectedSpecId;
                respawnPlayer();
                stats.respawns++;
                if (!stats.planesFlown.includes(selectedSpecId)) stats.planesFlown.push(selectedSpecId);
              }
              respawnScheduled = false;
            }, 1200);
          }

          requestAnimationFrame(tick);
        } catch (err) {
          finish(err);
        }
      }

      requestAnimationFrame(tick);
    })`);

    assert.deepEqual(exceptions, [], 'uncaught browser runtime exceptions during FFA soak');
    assert.deepEqual(summary.errors, [], 'window errors / unhandled rejections during FFA soak');
    assert.ok(summary.frames >= durationSec * 2, `too few frames rendered (${summary.frames} in ${summary.elapsedSec}s)`);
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
    console.log('PASS: live FFA soak test:', summary);
  } finally {
    socket?.close();
    const exited = new Promise(resolve => browser.once('exit', resolve));
    if (browser.exitCode === null) { browser.kill(); await exited; }
    clearTimeout(timeout);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
