'use strict';

const assert = require('node:assert/strict');
const { Aircraft, specs, THREE, ctx, noop } = require('./aircraft-fixture.cjs');
ctx.spawnTrailSegment = noop;

// Constrain the flight path, not forward acceleration. Start at cruise speed.
function levelRun(a, altitude, throttle, wep) {
  a.spawn(new THREE.Vector3(0, altitude, 0), 0, false);
  a.throttle = throttle;
  a.wep = wep;
  a.effThrottle = wep ? a.spec.wepMult : throttle;
  let peak = 0;
  for (let frame = 1; frame <= 60 * 20; frame++) {
    a.quat.identity();
    a.vel.y = 0;
    a.pos.y = altitude;
    a.stepPhysics(1 / 60);
    const ratio = -a.vel.z / a.spec.maxSpeed;
    peak = Math.max(peak, ratio);
  }
  return peak;
}

const planes = Object.values(specs).map(s => new Aircraft(1, s, false, 'Test'));
for (const [altitude, throttle, wep] of [[1000, 0.82, false], [1000, 1, false],
  [null, 1, false], [null, 1, true]]) {
  for (const a of planes) {
    const height = altitude ?? a.spec.optAlt;
    const peak = levelRun(a, height, throttle, wep);
    const label = `${a.spec.id} at ${height} m, throttle ${throttle}, WEP ${wep}: ${peak}`;
    assert.ok(peak < 1.12, label);
    if (throttle === 1) assert.ok(peak > 0.97, label);
  }
}

// A steep dive must still be able to trigger the HUD warning.
const diver = planes.find(a => a.spec.id === 'p47');
diver.spawn(new THREE.Vector3(0, 6000, 0), 0, false);
diver.throttle = diver.effThrottle = 1;
diver.quat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 3);
diver.vel.set(0, 0, -diver.spec.maxSpeed).applyQuaternion(diver.quat);
for (let frame = 0; frame < 60 * 6; frame++) diver.stepPhysics(1 / 60);
assert.ok(diver.speed > diver.spec.maxSpeed * 1.12);
console.log(`PASS: level speed on ${planes.length} aircraft and P-47 dive overspeed`);
