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

// Free flight, full power already spooled, no WEP. Only the initial state
// is prescribed; after that the controller moves the stick, not the plane.
const clamp = x => Math.max(-1, Math.min(1, x));
function testPlane(spec, speed, pitch = 0, bank = 0) {
  const a = new Aircraft(1, spec, true, 'Energy');
  a.spawn(new THREE.Vector3(0, 1500, 0), 0, false);
  a.isPlayer = true;
  a.pitchAngle = pitch;
  a.rollAngle = -bank;
  a.quat.setFromEuler(new THREE.Euler(pitch, 0, -bank, 'YXZ'));
  a.speed = speed / 3.6;
  a.vel.set(0, 0, -a.speed).applyQuaternion(a.quat);
  a.throttle = a.effThrottle = 1;
  return a;
}

function measure(spec, hz) {
  const level = testPlane(spec, 300);
  let frames = 0;
  while (level.vel.length() < 400 / 3.6 && frames < 10 * hz) {
    level.inPitch = clamp(-3 * level.pitchAngle - 0.5 * level.angVelP);
    level.stepPhysics(1 / hz);
    frames++;
  }
  const seconds = frames / hz;
  assert.ok(seconds > 4 && seconds < 9.5 && Math.abs(level.pos.y - 1500) < 10,
    `${spec.id} 300–400 km/h: ${seconds} s`);

  const angle = 25 * Math.PI / 180;
  const climb = testPlane(spec, 400, angle);
  let height;
  for (let i = 0; i < 20 * hz; i++) {
    if (i === 10 * hz) height = climb.pos.y;
    climb.inPitch = clamp(3 * (angle - climb.pitchAngle) - 0.6 * climb.angVelP);
    climb.inRoll = clamp(3 * climb.rollAngle - 0.5 * climb.angVelR);
    climb.stepPhysics(1 / hz);
  }
  const vy = (climb.pos.y - height) / 10;
  assert.ok(vy > 15 && vy < 55, `${spec.id} 25° climb: ${vy} m/s`);

  const turn = testPlane(spec, 400, 0, 1.42);
  const heading = () => Math.atan2(turn.vel.x, -turn.vel.z);
  let arc = 0;
  for (let i = 0; i < 40 * hz && arc < 2 * Math.PI; i++) {
    const before = heading();
    turn.inPitch = 0.55;
    const bank = 1.54 + 0.041 * turn.vel.y + 0.009 * (turn.pos.y - 1500);
    turn.inRoll = clamp(4 * (turn.rollAngle + bank) - 0.65 * turn.angVelR);
    turn.stepPhysics(1 / hz);
    const delta = heading() - before;
    arc += Math.atan2(Math.sin(delta), Math.cos(delta));
    assert.ok(Math.abs(turn.pos.y - 1500) < 10 && turn.alive, spec.id);
  }
  assert.ok(arc >= 2 * Math.PI, `${spec.id} incomplete circle`);
  const exit = turn.vel.length() * 3.6;
  if (['spitfire', 'bf109', 'p51', 'yak3'].includes(spec.id)) {
    assert.ok(exit < 390, `${spec.id} failed to bleed speed: ${exit}`);
  }
  return { seconds, vy, exit };
}

for (const spec of Object.values(specs)) {
  const a = measure(spec, 60), b = measure(spec, 120);
  if (process.env.FLIGHT_REPORT) console.log(spec.id, a);
  assert.ok(Math.abs(a.seconds - b.seconds) < 0.04 && Math.abs(a.vy - b.vy) < 0.5 &&
    Math.abs(a.exit - b.exit) < 2, `${spec.id}: ${JSON.stringify({ a, b })}`);
}
assert.ok(ctx.cleanPitchRate(specs.he162, 300 / 3.6) < ctx.cleanPitchRate(specs.yak3, 300 / 3.6));
assert.ok(ctx.cleanPitchRate(specs.he162, 500 / 3.6) > ctx.cleanPitchRate(specs.yak3, 500 / 3.6));
console.log(`PASS: ${planes.length} energy profiles at 60/120 Hz and speed-dependent turn estimates`);
