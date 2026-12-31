'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

module.exports = async function (send, evaluate, viewport) {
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
    // The camera and AI keep moving between CDP commands. Render and inspect
    // each HUD mode in one frame with the same in-view target geometry.
    const marker = condition => evaluate(`(() => {
      const enemy = planes.find(p => p.alive && p !== playerPlane && isHostile(playerPlane, p));
      if (!enemy) throw Error('No live hostile for marker test');
      enemy.pos.set(115, 36, -450).applyQuaternion(camera.quaternion).add(camera.position);
      lockedTargetId = enemy.id;
      updateMarkers();
      return lockedTargetId === enemy.id && (${condition});
    })()`);
    assert.equal(await marker(`document.querySelectorAll('.tgt-range').length === 1 &&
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
    assert.ok(await marker(`!!document.querySelector('.locked .tgt-pill')`), aircraft + ' detailed target marker');
    await tap('btn-touch-more');
    for (const view of ['cockpit', 'chase', 'clear']) {
      await tap('btn-touch-cam');
      assert.equal(await evaluate(`clearTouchView() ? 'clear' : inputOpts.cameraMode`), view);
    }
  }
  console.log('PASS: floating and fixed stick, simultaneous fire, cancellation and release');
};
