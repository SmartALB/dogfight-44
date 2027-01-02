'use strict';

const assert = require('node:assert/strict');
const { Aircraft, specs, THREE, ctx, noop } = require('./aircraft-fixture.cjs');
ctx.spawnTrailSegment = noop;
const V = THREE.Vector3;

function fly(a, input, hz) {
  a.spawn(new V(0, 2000, 0), 0, false);
  a.quat.setFromAxisAngle(new V(0, 0, 1), -Math.PI / 3);
  a.vel.set(0, 0, -a.spec.cornerSpeed);
  a.speed = a.spec.cornerSpeed;
  a.throttle = 0.8;
  a.inPitch = 0.5;
  for (let i = 0; i < hz; i++) a.stepPhysics(1 / hz);

  const heading = () => Math.atan2(a.vel.x, -a.vel.z) * 180 / Math.PI;
  const start = heading();
  let last = start, minG = 0, reversal = null;
  a.inPitch = input;
  for (let i = 1; i <= hz; i++) {
    const dv = a.vel.clone().negate();
    a.stepPhysics(1 / hz);
    // Measure the trajectory independently of the filtered cockpit reading.
    dv.add(a.vel).multiplyScalar(hz / 9.81);
    dv.y += 1;
    minG = Math.min(minG, dv.dot(new V(0, 1, 0).applyQuaternion(a.quat)));
    if (heading() < last && reversal === null) reversal = i / hz;
    last = heading();
  }
  return { turn: last - start, minG, reversal };
}

for (const s of Object.values(specs)) {
  const a = new Aircraft(1, s, true, 'Test');
  a.isPlayer = true;
  for (const hz of [60, 120]) {
    const runs = [1, 0, -0.25, -0.5, -1].map(input => fly(a, input, hz));
    const [pull, neutral, light, half, push] = runs;
    const label = `${s.id} ${hz} Hz`;
    if (process.env.FLIGHT_REPORT) console.log(label, JSON.stringify(runs));
    assert.ok(pull.turn > neutral.turn && neutral.turn > light.turn && light.turn > 0, label);
    assert.ok(half.turn < light.turn && push.turn <= half.turn && push.turn > -pull.turn / 2, label);
    assert.ok(push.reversal !== null && push.minG < 0, label);
    for (const run of runs) assert.ok(run.minG >= -3.00001, `${label}: ${run.minG} G`);
  }
}
console.log('PASS: banked pushovers and measured negative G at 60/120 Hz');
