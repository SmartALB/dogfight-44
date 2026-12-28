'use strict';

const assert = require('node:assert/strict');
const { Aircraft, specs, THREE, ctx, noop } = require('./aircraft-fixture.cjs');
ctx.AIRFIELDS = [{ x: 0, z: 0 }];
ctx.getAirfieldAt = () => ctx.AIRFIELDS[0];
ctx.airfieldEvent = noop;

const dt = 1 / 60;
for (const spec of Object.values(specs)) {
  const a = new Aircraft(1, spec, false, 'Test');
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
