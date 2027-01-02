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

{
  const observer = new Aircraft(110, specs.spitfire, false, 'Observer');
  const wing = new Aircraft(111, specs.ho229, false, 'Horten');
  const origin = new THREE.Vector3(0, 1300, 0);
  observer.spawn(origin, 0);
  wing.spawn(origin, 0);
  ctx.planes = [observer, wing];
  const scan = z => {
    wing.pos.z = z;
    ctx.updateAI(observer, dt);
    return observer.pilotPlan?.target;
  };
  assert.equal(scan(600), undefined, 'rear approach');
  assert.equal(scan(-1501), undefined, 'outside visual range');
  assert.equal(scan(-1500), wing.id, 'forward sighting');
  const memory = observer.visualContacts.get(wing);
  const velocity = wing.vel.clone();
  wing.vel.x += 130;
  assert.equal(scan(600), undefined, 'no live planner target during search');
  assert.equal(memory.pos.z, -1500);
  assert.ok(memory.vel.equals(velocity));
  assert.ok(!observer.fireMG && !observer.fireCannon && !observer.duelState);
  observer.aiManeuverTimer += 2;
  observer.lastAttacker = wing;
  observer.aiHitTimer = 3;
  assert.equal(scan(600), undefined, 'lost contact, even with recent hit');
  assert.equal(scan(101), undefined, 'outside immediate rear detection');
  assert.equal(scan(100), wing.id, 'close reaction');
  wing.spawn(origin, 0);
  assert.equal(scan(600), undefined, 'no memory across respawns');
  assert.equal(scan(-700), wing.id, 'reacquisition');
  assert.ok(ctx.aiSeesAircraft(observer, fleet[0], 5000, 1), 'ordinary rear target');

  wing.pos.set(850, 1300, 0);
  observer.visualContacts = null;
  for (let i = 0; i < 38; i++) assert.equal(scan(0), undefined, 'peripheral delay');
  scan(500);
  for (let i = 0; i < 38; i++) assert.equal(scan(0), undefined, 'interrupted scan resets delay');
  for (let i = 0; i < 3; i++) scan(0);
  assert.equal(scan(0), wing.id, 'peripheral acquisition');
  wing.pos.x = 0;
  const terrain = ctx.getTerrainHeight;
  ctx.getTerrainHeight = (_, z) => Math.abs(z + 40) < 15 ? 310 : 0;
  assert.equal(ctx.clearAircraftSight(new THREE.Vector3(0, 300, 0), new THREE.Vector3(0, 300, -80), 80),
    false, 'ridge blocks even a close pass');
  ctx.getTerrainHeight = terrain;
  ctx.sightClouds = [{ centre: new THREE.Vector3(0, 1300, -300),
    radius: new THREE.Vector3(95, 40, 100), range: 450 }];
  assert.equal(scan(-700), undefined, 'intervening cloud');
  assert.equal(scan(-450), wing.id, 'reduced cloud range');
  ctx.sightClouds[0].centre.y += 60;
  assert.equal(scan(-700), wing.id, 'clear below cloud');
  delete ctx.sightClouds;

  observer.lookBackUntil = 0;
  observer.nextLookBack = observer.aiManeuverTimer + 6;
  wing.throttle = 1;
  assert.equal(scan(400), undefined, 'noise is not a sighting');
  assert.ok(observer.nextLookBack < observer.aiManeuverTimer + 1.2);
  observer.aiManeuverTimer = observer.nextLookBack;
  assert.equal(scan(400), wing.id, 'rear glance');
  observer.aiManeuverTimer = observer.lookBackUntil;
  assert.equal(scan(400), undefined, 'glance ended');
}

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
