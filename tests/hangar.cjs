// Real Chromium smoke/layout checks without npm dependencies (Node >= 22).
// Uses an isolated temporary browser profile; blocks HTTP(S), including LLM/mining.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

(async () => {
  const tmpRoot = process.env.TEST_TMPDIR || os.tmpdir();
  const profile = fs.mkdtempSync(path.join(tmpRoot, 'dogfight-hangar-'));
  const browser = spawn(process.env.CHROMIUM || '/usr/bin/chromium', [
    '--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--enable-unsafe-swiftshader', 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let socket;
  const timeout = setTimeout(() => { console.error('Chromium test timeout'); browser.kill(); }, 60000);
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
    await send('Network.setBlockedURLs', { urls: ['http://*', 'https://*'] });
    const evaluate = async expression => {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'Evaluation failed');
      return result.result.value;
    };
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
    await send('Page.navigate', { url: pathToFileURL(path.resolve(__dirname, '../index.html')).href });
    await loaded;
    assert.deepEqual(exceptions, [], 'initial runtime errors');
    assert.equal(await evaluate('document.querySelectorAll(".plane-card").length'), 25);
    assert.deepEqual(await evaluate('nationalFleets.raf.map(s => s.id).sort()'),
      ['hurricane','mosquito','spitfire','tempest','typhoon']);
    assert.equal(await evaluate('nationalFleets.vvs.length === 5 && nationalFleets.jp.length === 5'), true);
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
    for (let i = 0; i < 25; i++) {
      await evaluate(`document.getElementById('plane-next').click()`);
      assert.equal(await evaluate(`!document.querySelector('.flight-specs').textContent.match(/NaN|undefined/)`), true);
    }
    assert.equal(await evaluate(`new Set([...document.querySelectorAll('[id]')].map(e=>e.id)).size === document.querySelectorAll('[id]').length`), true, 'unique IDs');
    for (const lang of ['de', 'en']) {
      await evaluate(`applyLanguage('${lang}')`);
      assert.equal(await evaluate(`document.querySelector('[data-hangar-text="eyebrow"]').textContent === L().hangar.eyebrow`), true);
      await evaluate(`document.getElementById('ftab-allied').click()`);
      assert.equal(await evaluate('document.querySelectorAll(".plane-card").length'), 14);
      await evaluate(`document.getElementById('ftab-axis').click(); document.querySelectorAll('.plane-card')[1].click()`);
      assert.equal(await evaluate(`document.getElementById('launch-aircraft').textContent === AIRCRAFT_SPECS[selectedSpecId].name`), true);
      assert.equal(await evaluate('document.querySelectorAll(".plane-card").length'), 11);
      for (const mode of ['team', 'nations', 'duel', 'ffa', 'practice']) {
        await evaluate(`document.getElementById('opt-mode').value='${mode}'; document.getElementById('opt-mode').dispatchEvent(new Event('change'))`);
        assert.equal(await evaluate(`document.getElementById('mission-brief').textContent === L().hangar.briefs['${mode}']`), true);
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
      if (process.env.SCREENSHOT && width === 390) {
        await evaluate(`document.getElementById('menu-overlay').scrollTop=0`);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(process.env.SCREENSHOT.replace(/\.png$/, '-mobile.png'), Buffer.from(shot.data, 'base64'));
      }
    }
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
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const touch = (type, ...touchPoints) => send('Input.dispatchTouchEvent', { type, touchPoints });
    for (const [width, height, comfort, aircraft] of [
      [844, 390, true, 'la5fn'], [844, 390, true, 'mosquito'], [667, 375, false, 'fw190']
    ]) {
      await viewport(width, height);
      const [stick, fire] = await evaluate(`(() => {
        openHangar();
        const byId = id => document.getElementById(id);
        byId('opt-control').value = 'touch';
        selectedSpecId = '${aircraft}';
        byId('opt-inf-ammo').checked = false;
        byId('opt-runway-start').checked = ${!comfort};
        byId('opt-control').dispatchEvent(new Event('change'));
        for (const name of ['floating', 'combined']) {
          const option = byId('opt-' + name);
          if (!option.offsetWidth) throw Error('Hidden touch option');
          if (option.checked !== ${comfort}) option.click();
        }
        startArena();
        const bounds = id => byId(id).getBoundingClientRect();
        const throttle = bounds('touch-throttle');
        const button = bounds(${comfort} ? 'btn-fire-all' : 'btn-fire-mg');
        if (bounds('touch-stick-base').width < 155 || throttle.left <= button.right ||
            throttle.right > innerWidth || throttle.bottom > innerHeight) throw Error('Touch layout');
        return ['touch-stick-zone', '${comfort ? 'btn-fire-all' : 'btn-fire-mg'}'].map((name, id) => {
          const r = byId(name).getBoundingClientRect();
          if (!r.width || r.right > innerWidth || r.bottom > innerHeight) throw Error(name);
          return {id, x: Math.round(r.left + r.width / 2) + (id ? 0 : 24), y: Math.round(r.top + r.height / 2)};
        });
      })()`);
      await touch('touchStart', stick);
      assert.equal(await evaluate('touchStickPtrId !== null && touchStickX === 0'), comfort);
      await touch('touchStart', stick, fire);
      await touch('touchMove', { ...stick, x: stick.x + 32 }, fire);
      assert.deepEqual(await evaluate('[touchStickX > 0, touchFireMG, touchFireCannon]'), [true, true, comfort]);
      if (comfort) {
        assert.equal(await evaluate(`new Promise(resolve => {
          const check = () => {
            const p = playerPlane;
            if (p.cannonAmmo < p.spec.cannonAmmo) {
              const guns = p.spec.cannonOffsets.length;
              return resolve(p.spec.id === '${aircraft}' && p.cannonAmmo % guns === 0 &&
                p.shotsCannon >= guns && (!p.spec.mgAmmo || p.shotsMG >= 4));
            }
            requestAnimationFrame(check);
          };
          check();
          setTimeout(() => resolve(false), 2000);
        })`), true, aircraft + ' combined touch fire');
      }
      await touch(comfort ? 'touchCancel' : 'touchEnd');
      assert.equal(await evaluate('!touchFireMG && !touchFireCannon && touchStickPtrId === null && touchStickX === 0'), true);
      assert.equal(await evaluate(`clearTouchView() && !document.getElementById('touch-sight').hidden
        && !document.getElementById('btn-touch-gear').offsetWidth`), true);
      await evaluate(`(() => {
        const enemy = planes.find(p => p !== playerPlane && isHostile(playerPlane, p));
        enemy.pos.set(115, 36, -450).applyQuaternion(camera.quaternion).add(camera.position);
        lockedTargetId = enemy.id;
        updateMarkers();
      })()`);
      assert.equal(await evaluate(`document.querySelectorAll('.tgt-range').length === 1 &&
        !document.querySelector('.tgt-pill') && document.getElementById('flight-panel').offsetWidth <= 126`), true);
      if (process.env.TOUCH_SCREENSHOT && comfort) {
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(process.env.TOUCH_SCREENSHOT, Buffer.from(shot.data, 'base64'));
      }
      const tap = async id => {
        const point = await evaluate(`(() => {
          const r = document.getElementById('${id}').getBoundingClientRect();
          return {x:r.left+r.width/2, y:r.top+r.height/2};
        })()`);
        await touch('touchStart', point);
        await touch('touchEnd');
      };
      await tap('btn-touch-more');
      assert.ok(await evaluate(`document.getElementById('btn-touch-gear').offsetWidth`));
      assert.ok(await evaluate(`updateMarkers(); !!document.querySelector('.locked .tgt-pill')`));
      await tap('btn-touch-more');
      for (const view of ['cockpit', 'chase', 'clear']) {
        await tap('btn-touch-cam');
        assert.equal(await evaluate(`clearTouchView() ? 'clear' : inputOpts.cameraMode`), view);
      }
    }
    console.log('PASS: floating and fixed stick, simultaneous fire, cancellation and release');

    const salvos = await evaluate(`(() => {
      document.getElementById('opt-inf-ammo').checked = false;
      document.getElementById('opt-mode').value = 'duel';
      return ['yak9t','yak9u','ki61','n1k1','ki44','la5fn','tempest','typhoon','mosquito'].map(id => {
        selectedSpecId = id;
        startArena();
        const p = playerPlane;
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
      ['tempest',0,4,4], ['typhoon',0,4,4], ['mosquito',4,4,8]]);
    console.log('PASS: nine aircraft, flight, ammunition, gun stations and twin-engine damage');
    await evaluate('openHangar()');
    assert.equal(await evaluate(`document.getElementById('menu-overlay').style.display !== 'none'`), true);
    assert.deepEqual(exceptions, [], 'runtime errors during interactions');
    console.log('PASS: hangar DE/EN, filters, modes, integrations, six viewports, launch and return');
  } finally {
    socket?.close();
    const exited = new Promise(resolve => browser.once('exit', resolve));
    if (browser.exitCode === null) { browser.kill(); await exited; }
    clearTimeout(timeout);
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
