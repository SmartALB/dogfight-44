'use strict';

// Executed inside the Chromium fixture in hangar.cjs. One private room, no
// external relay. Parallel flight lanes keep deaths out of the delivery count.
module.exports = async function run(size, port) {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const endpoint = `ws://127.0.0.1:${port}`;
  const id = name => document.getElementById(name);
  const pilots = [window];
  function instrument() {
    const open = nostrData;
    nostrData = (...args) => {
      const transport = open(...args);
      window.testStats = transport.stats;
      return transport;
    };
  }
  instrument();
  id('opt-mode').value = 'arena';
  syncModeOptionVisibility();
  id('arena-host').click();
  id('arena-max').value = String(size);
  id('arena-connection').value = 'nostr';
  id('arena-connection').dispatchEvent(new Event('change'));
  id('arena-preset').value = '';
  id('arena-preset').dispatchEvent(new Event('change'));
  id('arena-endpoint').value = endpoint;
  id('arena-create').click();
  const invite = id('arena-link').value;
  if (!invite.includes('#arena=dn1.')) throw Error('Missing private invite');
  id('btn-launch').click();
  for (let i = 1; i < size; i++) {
    const frame = document.createElement('iframe');
    frame.style = `position:fixed;top:${Math.floor(i / 3) * 325}px;left:${(i % 3) * 430}px;opacity:.5`;
    frame.width = 420;
    frame.height = 320;
    const loaded = new Promise(resolve => frame.onload = resolve);
    frame.src = invite;
    document.body.appendChild(frame);
    await loaded;
    const w = frame.contentWindow;
    pilots.push(w);
    w.eval(`(${instrument.toString()})()`);
    w.document.getElementById('arena-endpoint').value = endpoint;
    w.document.getElementById('btn-launch').click();
    const end = performance.now() + 8000;
    while (!pilots.every(p => p.eval('arenaFlight.ready && planes.length') === i + 1)) {
      if (performance.now() > end) throw Error(`Slot ${i} failed to join`);
      await wait(50);
    }
  }
  function lane(x) {
    playerPlane.spawn(new THREE.Vector3(x, 850, 0), 0);
    window.volley = n => {
      playerPlane.pos.set(x, 850, 0);
      playerPlane.vel.set(0, 0, -100);
      playerPlane.quat.identity();
      if (n < 0) return;
      fireProjectile(playerPlane, false);
      if (n % 2 === 0) fireProjectile(playerPlane, true);
    };
  }
  pilots.forEach((w, i) => w.eval(`(${lane.toString()})(${i * 550})`));
  // Allow the interpolation buffers to settle before the first volley.
  for (let n = -25; n < 200; n++) {
    for (const w of pilots) w.volley(n);
    await wait(80);
  }
  await wait(1500);
  return pilots.map(w => {
    if (w.eval('arenaFlight.ready && planes.length') !== size) throw Error('Pilot disconnected');
    return w.testStats.shots;
  });
};
