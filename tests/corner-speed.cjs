'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { Aircraft, specs, THREE, ctx, noop } = require('./aircraft-fixture.cjs');
Object.assign(ctx, { performance, spawnTrailSegment: noop, aiDifficulty: 'veteran', pilotPersonality: 'adaptive' });
for (const file of ['js/ai.js', 'js/maneuvers.js', 'js/llm_pilot.js']) {
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
}
const dt = 1 / 60;
const start = new THREE.Vector3(0, 1000, 0);
const target = new Aircraft(2, specs.zero, true, 'Target');
target.spawn(new THREE.Vector3(400, 1000, 0), 0, false);

// Hold airspeed constant to isolate the curve. Measure actual changes of
// flight direction, not elevator commands, after the first second of roll-in.
function turn(a, ratio) {
  a.spawn(start, 0, false);
  a.quat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  a.inPitch = 0.68;
  const prev = new THREE.Vector3();
  let angle = 0;
  for (let i = 0; i < 120; i++) {
    a.vel.setLength(a.spec.cornerSpeed * ratio);
    prev.copy(a.vel);
    a.stepPhysics(dt);
    if (i >= 60) angle += prev.angleTo(a.vel);
  }
  return angle;
}

function command(a, name, step, ratio) {
  a.spawn(start, 0, false);
  a.speed = a.spec.cornerSpeed * ratio;
  a.duelState = { active: false, ahead: 0, closing: 0, history: [] };
  const plan = { name, step, dir: 1, elapsed: 0, angle: 0 };
  ctx.flyPilotPhase(a, target, plan, new THREE.Vector3(), 400, 1000, dt,
    { maxPitch: 1, useFlaps: true }, a.quat);
  return { throttle: a.throttle, wep: a.wep, cornering: plan.cornering };
}

for (const s of Object.values(specs)) {
  assert.ok(s.stallSpeed * 1.75 < s.cornerMin && s.cornerMin < s.cornerSpeed &&
    s.cornerSpeed < s.cornerMax && s.cornerMax < s.maxSpeed, s.id);
  const a = new Aircraft(1, s, false, 'Test');
  for (const player of [false, true]) {
    a.isPlayer = player;
    const peak = turn(a, 1);
    for (const ratio of [0.75, 0.92, 1.08, 1.3]) {
      const rate = turn(a, ratio);
      assert.ok(rate < peak * (Math.abs(ratio - 1) > 0.2 ? 0.9 : 1),
        `${s.id} player=${player} ratio=${ratio}: ${rate} vs ${peak}`);
    }
  }
  a.isPlayer = false;
  for (const [name, step] of [['CIRCLE_FIGHT', 'tightCircle'], ['PURE_PURSUIT', 'direct']]) {
    const slow = command(a, name, step, 0.8);
    const hold = command(a, name, step, 1);
    const fast = command(a, name, step, 1.3);
    assert.ok(slow.cornering && slow.throttle > hold.throttle &&
      hold.throttle > fast.throttle && !fast.wep, s.id);
  }
  assert.equal(command(a, 'HIGH_SPEED_PASS', 'direct', 1.3).cornering, false);
  if (s.id === 'p51') {
    assert.equal(ctx.pilotChoices(a, target, 400, 1000, false)[0], 'HIGH_YOYO');
    const state = ctx.buildLlmTacticalState(a, target);
    assert.deepEqual([...state.myTurnBandKmh], [368, 432]);
    assert.deepEqual([...state.enemyTurnBandKmh], [244, 286]);
  }
}
console.log(`PASS: corner speed, AI power control, energy tactics and LLM telemetry (${Object.keys(specs).length} aircraft)`);
