'use strict';

const assert = require('node:assert/strict');
const { Aircraft, specs, THREE, ctx, noop } = require('./aircraft-fixture.cjs');
ctx.AIRFIELDS = [{ x: 0, z: 0 }];
ctx.getAirfieldAt = () => ctx.AIRFIELDS[0];
ctx.airfieldEvent = noop;

const dt = 1 / 60;
for (const spec of Object.values(specs)) {
  const a = new Aircraft(1, spec, false, 'Test');
  a.spawn(new THREE.Vector3(), 0.8, true);
  const tricycle = ['p38', 'me262', 'he162', 'meteor', 'p39'].includes(spec.id);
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
console.log(`PASS: takeoff acceleration on ${Object.keys(specs).length} aircraft with and without WEP`);
