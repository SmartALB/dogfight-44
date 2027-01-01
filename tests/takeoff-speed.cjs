'use strict';

const assert = require('node:assert/strict');
const { Aircraft, specs, THREE, ctx, noop } = require('./aircraft-fixture.cjs');
ctx.AIRFIELDS = [{ x: 0, z: 0 }];
ctx.getAirfieldAt = () => ctx.AIRFIELDS[0];
ctx.airfieldEvent = noop;

const dt = 1 / 60;
const distances = {};
for (const spec of Object.values(specs)) {
  const a = new Aircraft(1, spec, false, 'Test');
  a.spawn(new THREE.Vector3(), 0.8, true);
  const tricycle = ['p38', 'me262', 'he162', 'meteor', 'p39', 'ho229'].includes(spec.id);
  assert.ok(tricycle ? a.pitchAngle === 0 : a.pitchAngle > 0.15 && a.pitchAngle < 0.30, spec.id);
  assert.equal(a.gearGroup.children.length, 3);
  for (const leg of a.gearGroup.children) {
    const tire = leg.children.at(-1);
    const bottom = tire.getWorldPosition(new THREE.Vector3()).y - tire.geometry.parameters.radiusTop;
    assert.ok(Math.abs(bottom - 1.2) < 0.001, `${spec.id} tire at ${bottom}`);
  }
  const parked = a.pitchAngle;
  for (const [speed, pitch] of [[0.1, parked], [0.8, 0], [0.1, parked]]) {
    a.speed = spec.stallSpeed * speed;
    a.stepPhysics(dt);
    assert.equal(a.pitchAngle, pitch, spec.id);
  }
  for (const flaps of [false, true]) {
    a.spawn(new THREE.Vector3(), 0, true);
    a.throttle = 1;
    a.flaps = flaps;
    a.inPitch = 0.3;
    let frames = 0;
    while (a.onGround && frames < 50 * 60) {
      a.stepPhysics(dt);
      frames++;
    }
    const distance = -a.pos.z;
    assert.ok(a.alive && !a.onGround && distance > 100 && distance < 1290, `${spec.id}: ${distance}`);
    assert.ok(Math.abs(a.speed - a.rotationSpeed) < 0.15, spec.id);
    if (!flaps) {
      const baselineSeconds = { spitfire: 15.5, yak3: 16.2, p47: 28.9, me262: 37.3 }[spec.id];
      if (baselineSeconds) assert.ok(Math.abs(frames * dt - baselineSeconds * 2 / 3) < 0.15, spec.id);
      distances[spec.id] = distance;
      console.log(`${spec.id}: ${Math.round(distance)} m, ${(frames * dt).toFixed(1)} s, ${Math.round(a.speed * 3.6)} km/h`);
    }
  }
  for (const wep of [false, true]) {
    a.spawn(new THREE.Vector3(), 0, true);
    a.engineRunning = true;
    a.throttle = 1;
    a.wep = wep;
    a.inPitch = 0.2;
    a.speed = a.rotationSpeed;
    a.effThrottle = wep ? spec.wepMult : 1;
    a.stepPhysics(dt);
    assert.ok(!a.onGround, spec.id);
    const launch = a.vel.length();
    const roll = (launch - a.rotationSpeed) / dt;
    a.inPitch = 0;
    a.stepPhysics(dt);
    const airborne = (a.vel.length() - launch) / dt;
    for (let i = 1; i < 60; i++) a.stepPhysics(dt);
    const gain = a.vel.length() - launch;
    const label = `${spec.id} WEP=${wep}: roll=${roll}, airborne=${airborne}, gain=${gain}`;
    assert.ok(Math.abs(airborne - roll) < 3, label);
    assert.ok(gain > 0 && gain < roll + 3, label);
    assert.ok(!a.onGround && a.pos.y > 3, label);
  }
}
// Two thirds of the uncompressed model's full-power ground rolls.
assert.ok(Math.abs(distances.yak3 - 275 * 2 / 3) < 3);
assert.ok(Math.abs(distances.me262 - 990 * 2 / 3) < 5);
assert.ok(distances.yak3 < distances.p51 && distances.p51 < distances.p47 && distances.p47 < distances.me262);
console.log(`PASS: takeoff acceleration on ${Object.keys(specs).length} aircraft with and without WEP`);
