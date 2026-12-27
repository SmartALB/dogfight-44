'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { Aircraft, specs, THREE, ctx } = require('./aircraft-fixture.cjs');
for (const file of ['js/ai.js', 'js/maneuvers.js']) {
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
}

const { fowler, plain, split } = vm.runInContext('FLAP_PROFILES', ctx);
for (const spec of Object.values(specs)) {
  assert.ok([fowler, plain, split].includes(spec.flaps), spec.id);
}
for (const id of ['p38', 'ki44', 'ki84', 'n1k1']) assert.equal(specs[id].flaps, fowler, id);
for (const id of ['bf109', 'p51', 'p47', 'hellcat', 'corsair', 'tempest',
  'mosquito', 'beaufighter']) assert.equal(specs[id].flaps, plain, id);
for (const id of ['spitfire', 'hurricane', 'fw190', 'yak3', 'yak9t', 'yak9u', 'zero',
  'typhoon', 'meteor']) assert.equal(specs[id].flaps, split, id);

// Hold the airframe, controls and starting velocity constant across profiles.
function flight(flaps, speed = 90, spec = specs.p51) {
  const a = new Aircraft(1, { ...spec, flaps }, false, 'Test');
  a.spawn(new THREE.Vector3(0, 1000, 0), 0, false);
  a.speed = speed;
  a.vel.set(0, 0, -speed);
  a.inPitch = 0.5;
  a.throttle = a.effThrottle = 0;
  return a;
}

function sample(profile, deployed, speed) {
  const a = flight(profile, speed);
  a.flaps = deployed;
  a.stepPhysics(1 / 60);
  return { pitch: a.angVelP, lift: a.vel.y, forward: -a.vel.z, stall: a.stallAmount,
    reference: a.stallReference, rotation: a.rotationSpeed };
}
const clean = sample(plain, false);
assert.deepEqual(sample(fowler, false), clean);
assert.deepEqual(sample(split, false), clean);
const [f, p, s] = [fowler, plain, split].map(profile => sample(profile, true));
for (const key of ['pitch', 'lift', 'forward']) assert.ok(f[key] > p[key] && p[key] > s[key], key);
for (const key of ['reference', 'rotation']) assert.ok(f[key] < p[key] && p[key] < s[key], key);
assert.ok(s.lift > clean.lift && f.forward < clean.forward);
const slow = (p.reference + s.reference) / 2;
assert.equal(sample(plain, true, slow).stall, 0);
assert.ok(sample(split, true, slow).stall > 0);

const shiden = flight(fowler, 90, specs.n1k1);
shiden.parts.wingL = 45;
const full = shiden.stallReferenceAt(1);
assert.ok(full > specs.n1k1.stallSpeed * (1 - fowler.stallReduction));
assert.equal(shiden.flapExtension, 0.6);
assert.ok(Math.abs(shiden.stallReference - (0.4 * shiden.stallReferenceAt(0) + 0.6 * full)) < 1e-8);
shiden.flaps = true;
assert.equal(shiden.stallReference, full);

for (const [profile, expected] of [[fowler, true], [plain, true], [split, false]]) {
  const ai = flight(profile);
  ai.duelState = { active: false };
  const plan = { name: 'BREAK', step: 'jink', dir: 1, elapsed: 0 };
  ctx.flyPilotPhase(ai, { pos: new THREE.Vector3() }, plan, new THREE.Vector3(),
    400, 1000, 1 / 60, { useFlaps: true, maxPitch: 1 }, ai.quat);
  assert.equal(ai.flaps, expected);
}
// In a planned reversal, only the braking phase benefits from split flaps.
const defender = flight(split, 90, specs.spitfire);
defender.duelState = { active: false };
for (const step of ['brakeTurn', 'reverse']) {
  const plan = { name: 'OVERSHOOT_REVERSAL', step, defensive: true, dir: 1, elapsed: 0 };
  ctx.flyPilotPhase(defender, { pos: new THREE.Vector3() }, plan, new THREE.Vector3(),
    250, 1000, 1 / 60, { useFlaps: true, maxPitch: 1 }, defender.quat);
  assert.equal(defender.flaps, step === 'brakeTurn', step);
}

// Continue evading the last attacker after target lock has been lost.
Object.assign(ctx, { planes: [], needsAirfieldService: () => false });
vm.runInContext("aiDifficulty = 'veteran'", ctx);
defender.aiEvadeTimer = 1;
defender.lastAttacker = { alive: true, pos: new THREE.Vector3(0, 1000, 250),
  vel: new THREE.Vector3(0, 0, -120) };
ctx.updateAI(defender, 1 / 60);
assert.equal(defender.throttle, 0.25);
assert.equal(defender.wep, false);
assert.equal(defender.flaps, true);
defender.lastAttacker.vel.z = -95;
ctx.updateAI(defender, 1 / 60);
assert.equal(defender.throttle, 1);
assert.equal(defender.flaps, false);
console.log('PASS: flap profiles, flight physics, rotation, automatic extension and AI combat use');
