'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { Aircraft, specs, THREE, ctx, noop } = require('./aircraft-fixture.cjs');
Object.assign(ctx, {
  performance, spawnTrailSegment: noop, gameMode: 'ffa', AIRFIELDS: [],
  getAirfieldAt: () => null, needsAirfieldService: () => false,
  isHostile: (a, b) => a !== b, pilotPersonality: 'adaptive'
});
for (const file of ['js/ai.js', 'js/maneuvers.js', 'js/llm_pilot.js']) {
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
}
const dt = 1 / 60;
function start(a, pitch, bank, speed, height) {
  a.spawn(new THREE.Vector3(0, height, 0), 0, false);
  a.pitchAngle = pitch * Math.PI / 180;
  a.rollAngle = bank * Math.PI / 180;
  a.quat.setFromEuler(new THREE.Euler(a.pitchAngle, 0, a.rollAngle, 'YXZ'));
  a.vel.set(0, 0, -speed).applyQuaternion(a.quat);
  a.speed = speed;
}

const fleet = Object.values(specs).map((s, i) => new Aircraft(i + 1, s, false, 'Test'));
for (const a of fleet) {
  const s = a.spec;
  ctx.planes = [a];
  a.kill = () => assert.fail(`${s.id} hit terrain`);
  // Start just inside the old 3.2-second warning threshold. The pilot has
  // to roll upright before pulling out of a high-speed dive.
  const speed = 1.1 * s.maxSpeed;
  for (const bank of [-120, 120]) {
    start(a, -75, bank, speed, 184 + 3.2 * speed * Math.sin(75 * Math.PI / 180));
    for (let i = 0; i < 600 && a.vel.y < 0; i++) {
      ctx.updateAI(a, dt);
      a.stepPhysics(dt);
      assert.ok(a.pos.y > 100, `${s.id} clearance ${a.pos.y}`);
    }
    assert.ok(a.vel.y >= 0, `${s.id} failed to level`);
  }
  // Catch a climbing turn while there is still enough airflow to recover.
  start(a, 70, 95, 1.85 * s.stallSpeed, 900);
  ctx.updateAI(a, dt);
  assert.equal(a.aiRecovery, 'unload', s.id);
  for (let i = 0; i < 480 && a.pitchAngle > 0.15; i++) {
    a.stepPhysics(dt);
    assert.ok(a.speed > s.stallSpeed, `${s.id} too slow: ${a.speed}`);
    ctx.updateAI(a, dt);
  }
  assert.ok(a.pitchAngle <= 0.15, `${s.id} stuck climbing`);
  start(a, 15, 0, s.cruiseSpeed, 900);
  ctx.updateAI(a, dt);
  assert.equal(a.aiRecovery, null, `${s.id} unnecessary intervention`);
}
console.log(`PASS: AI dive and climb recovery on ${Object.keys(specs).length} aircraft`);

// Verify the planner, not just the emergency controller. A fast jet needs
// more room than the original fixed six seconds of height for a Split-S.
const jet = fleet.find(a => a.spec.id === 'me262');
const rival = fleet.find(a => a.spec.id === 'zero');
start(jet, 0, 0, 225, 1400);
jet.duelState = { active: true, ahead: -1, closing: 0, side: 1, history: [] };
const options = height => ctx.pilotChoices(jet, rival, 400, height, true);
assert.ok(!options(1400).includes('SPLIT_S'));
assert.ok(options(5000).includes('SPLIT_S'));
start(jet, -75, 120, 255, 1500);
const healthy = ctx.pulloutHeight(jet, false);
jet.parts.tail = 50;
assert.ok(ctx.pulloutHeight(jet, false) > healthy);
start(jet, 45, 0, 110, 900);
vm.runInContext("aiDifficulty = 'rookie'", ctx);
assert.equal(ctx.climbReserveLow(jet), false);
vm.runInContext("aiDifficulty = 'ace'", ctx);
assert.equal(ctx.climbReserveLow(jet), true);
vm.runInContext("aiDifficulty = 'veteran'", ctx);

// Repeatable free-for-all: real pilots and physics, flat terrain, no weapons
// or collisions. Keep the RNG local to the fixture's VM.
let seed = 433;
ctx.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
vm.runInContext('Math.random = random', ctx);
ctx.performance = { now: () => 0 };
for (let round = 0; round < 6; round++) {
  ctx.planes = Array.from({ length: 12 }, (_, i) => fleet[(round * 12 + i) % fleet.length]);
  for (const [i, a] of ctx.planes.entries()) {
    const heading = i * Math.PI / 6;
    a.spawn(new THREE.Vector3(900 * Math.sin(heading), 500 + 100 * (i % 4),
      900 * Math.cos(heading)), heading, false);
  }
  for (let frame = 0; frame < 3600; frame++) {
    for (const a of ctx.planes) {
      ctx.updateAI(a, dt);
      a.fireMG = a.fireCannon = false;
      a.stepPhysics(dt);
      assert.ok(a.alive && a.speed > 10, `${a.spec.id} round ${round} frame ${frame}: ${a.speed} m/s`);
    }
  }
}
console.log('PASS: maneuver selection, damage, pilot skill and six 12-pilot recovery scenarios');

// Duel pilots never disengage for repairs or ammo, but still use runway starts.
ctx.planes = [jet, rival];
start(rival, 0, 0, 125, 1400);
rival.pos.z = -600;
let airfieldCalls = 0;
ctx.beginReturn = a => { airfieldCalls++; a.airfieldPlan = {}; };
ctx.updateAirfieldPilot = noop;
for (const mode of ['duel', 'team', 'ffa']) {
  ctx.gameMode = mode;
  for (const reason of ['damage', 'ammo', 'runway']) {
    start(jet, 0, 0, 200, 1400);
    if (reason === 'damage') jet.hp = 1;
    if (reason === 'ammo') jet.mgAmmo = jet.cannonAmmo = 0;
    jet.onGround = reason === 'runway';
    airfieldCalls = 0;
    ctx.updateAI(jet, dt);
    assert.equal(airfieldCalls, mode === 'duel' && !jet.onGround ? 0 : 1, `${mode}: ${reason}`);
  }
}
console.log('PASS: duel no-return policy, normal service and runway starts');
