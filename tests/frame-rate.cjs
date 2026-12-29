'use strict';

// Drive the shipped animation loop with synthetic display timestamps. Use
// real aircraft physics and weapon timers, but no GPU or wall-clock sleeps.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { Aircraft, specs, THREE, ctx, noop } = require('./aircraft-fixture.cjs');

let now = 0, ticks, aiTicks, mg, cannon;
const wingman = { alive: true, spec: {}, stepPhysics: noop };
Object.assign(ctx, {
  performance: { now: () => now }, requestAnimationFrame: noop, addEventListener: noop,
  gameActive: true, paused: false, pollGamepadGlobal: noop, spawnParticle: noop,
  flightGraphics: { frame: noop },
  logbook: { sample: noop }, checkAircraftCollisions: noop, updateRearGunner: noop,
  updateProjectiles: noop, updateParticles: noop, updateFlak: noop,
  radarDishes: [], updateEasterEggFlags: noop, AIRFIELDS: [], updateHUD: noop,
  camera: new THREE.PerspectiveCamera(), skyDome: new THREE.Object3D(),
  keys: {}, resetCockpitLook: noop, resetChaseLook: noop,
  chaseLookTargetYaw: 0, chaseLookTargetPitch: 0, chaseLookYaw: 0, chaseLookPitch: 0,
  readPlayerControls(p, dt) {
    assert.equal(dt, 1 / 60);
    ticks++;
    p.fireMG = p.fireCannon = true;
  },
  updateAI(p, dt) {
    assert.equal(p, wingman);
    assert.equal(dt, 1 / 60);
    aiTicks++;
  },
  fireProjectile(owner, isCannon, rounds) {
    if (isCannon) cannon += rounds;
    else mg += rounds;
  }
});
ctx.document.getElementById = () => null;
Object.assign(ctx.sound, {
  playDistantGun: noop, updateFlight: noop, updateNearbyPlanes: noop, updateAirfieldSirens: noop
});
vm.runInContext(fs.readFileSync('js/main.js', 'utf8'), ctx, { filename: 'js/main.js' });
ctx.renderView = noop;

function fly(p, fps, unlimited) {
  ticks = aiTicks = mg = cannon = 0;
  ctx.inputOpts.infiniteAmmo = unlimited;
  ctx.playerPlane = p;
  ctx.planes = [p, wingman];
  p.spawn(new THREE.Vector3(0, 2500, 0), 0);
  p.mgCooldown = p.cannonCooldown = 0;
  p.engineFire = 60;
  const start = now;
  for (let frame = 1; frame <= fps * 10; frame++) {
    now = start + frame * 1000 / fps;
    ctx.animate(now);
  }
  const label = `${p.spec.id} ${fps} FPS unlimited=${unlimited}`;
  assert.equal(ticks, 600, label);
  assert.equal(aiTicks, ticks, label);
  assert.ok(p.alive && Math.abs(p.hp / p.spec.hp - 0.7) < 1e-8, label);
  assert.equal(p.mgAmmo, p.spec.mgAmmo - (unlimited ? 0 : mg), label);
  assert.equal(p.cannonAmmo, p.spec.cannonAmmo - (unlimited ? 0 : cannon), label);
  assert.ok(mg + cannon > 0, label);
  const state = [mg, cannon, p.hp, ...p.pos.toArray(), ...p.vel.toArray(), ...p.quat.toArray()];
  assert.ok(state.every(Number.isFinite), label);
  return state;
}

for (const spec of Object.values(specs)) {
  const p = new Aircraft(1, spec, false, 'Frame rate');
  for (const unlimited of [false, true]) {
    const baseline = fly(p, 60, unlimited);
    for (const fps of [15, 30, 120]) {
      assert.deepEqual(fly(p, fps, unlimited), baseline, `${spec.id} at ${fps} FPS`);
    }
  }
  ctx.scene.remove(p.mesh);
}

ctx.paused = true;
ctx.animate(now += 5000);
assert.equal(ticks, 600);
ctx.paused = false;
now += 5000;
ctx.resetSoloClock();
ctx.animate(now - 5);
ctx.animate(now += 1000 / 60);
assert.equal(ticks, 601);
ctx.animate(now += 5000);
assert.equal(ticks, 616, 'catch-up must be limited to 15 steps');
console.log(`PASS: ${Object.keys(specs).length} aircraft at 15/30/60/120 FPS, both ammo modes, flight, fire damage and AI cadence`);
