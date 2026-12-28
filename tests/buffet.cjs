'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { Aircraft, specs, THREE, ctx, noop } = require('./aircraft-fixture.cjs');
const trails = [];
Object.assign(ctx, {
  performance: { now: () => 0 }, addEventListener: noop, requestAnimationFrame: noop,
  spawnTrailSegment(from, to, type, strength) {
    if (type === 'vortex') trails.push({ from: from.clone(), to: to.clone(), strength });
  }
});
ctx.document.getElementById = () => null;
for (const file of ['js/main.js', 'js/audio.js']) {
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
}
const start = new THREE.Vector3(0, 1200, 0);
const dt = 1 / 60;

// Hold AoA and airspeed fixed to isolate the warning from pilot inputs.
function sample(a, fraction, speed = a.spec.cornerSpeed, frames = 18) {
  const angle = fraction * a.spec.critAoA;
  for (let i = 0; i < frames; i++) {
    a.quat.identity();
    a.vel.set(0, -Math.sin(angle), -Math.cos(angle)).multiplyScalar(speed);
    a.stepPhysics(dt);
  }
  return a.buffet;
}

for (const s of Object.values(specs)) {
  const a = new Aircraft(1, s, false, 'Test');
  a.spawn(start, 0, false);
  assert.equal(sample(a, 0.74), 0, s.id);
  const low = sample(a, 0.8);
  const mid = sample(a, 0.88);
  const high = sample(a, 0.98);
  assert.ok(0 < low && low < mid && mid < high && high <= 1, s.id);
  assert.equal(a.stallAmount, 0, s.id);
  assert.ok(sample(a, 0, s.cornerSpeed, 1) > 0, 'smooth release');
  assert.ok(sample(a, 0, s.cornerSpeed, 30) < 0.01, s.id);
  assert.ok(Math.abs(sample(a, -0.98) - high) < 0.005, s.id);
  assert.ok(sample(a, 0.98, s.stallSpeed * 1.1) < mid, s.id);
  sample(a, 1.5, s.cornerSpeed, 60);
  assert.ok(a.stallAmount > 0.8 && a.buffet < 0.01, s.id);
  a.spawn(start, 0, true);
  assert.equal(a.buffet, 0);
  assert.equal(a.vortexActive, false);
}

const p = new Aircraft(2, specs.spitfire, false, 'Test');
p.spawn(start, 0, false);
trails.length = 0;
sample(p, 0.96);
assert.ok(trails.length >= 2 && trails.length <= 12 && trails.length % 2 === 0);
assert.ok(Math.abs(trails[0].to.distanceTo(trails[1].to) - p.halfSpan * 2) < 1e-6);
assert.ok(trails.every(t => t.strength > 0 && t.strength <= 1));
ctx.camera = { position: new THREE.Vector3(4000, 0, 0) };
trails.length = 0;
sample(p, 0.96);
assert.equal(trails.length, 0);
assert.equal(p.vortexActive, false);

// An actual hard pull can reach the load limiter without stalling.
p.spawn(start, 0, false);
p.isPlayer = true;
p.inPitch = 1;
p.quat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
let peak = 0;
for (let i = 0; i < 90; i++) {
  p.vel.setLength(p.spec.cornerSpeed);
  p.stepPhysics(dt);
  peak = Math.max(peak, p.buffet);
}
assert.ok(peak > 0.25 && peak <= 0.5);
const original = p.quat.clone();
const view = new THREE.Quaternion();
p.buffet = 0;
ctx.cockpitViewRotation(p, 0, 0, 100, view);
assert.ok(view.equals(original));
p.buffet = 1;
ctx.cockpitViewRotation(p, 0, 0, 100, view);
assert.ok(view.angleTo(original) > 0 && view.angleTo(original) < 0.003);
assert.ok(p.quat.equals(original));

// Observe Web Audio targets independently of the host's sound device.
const sound = vm.runInContext('sound', ctx);
const node = () => {
  const param = { setTargetAtTime(value) { this.value = value; } };
  return { gain: param, frequency: param };
};
sound.started = true;
sound.ctx = { currentTime: 0 };
for (const key of ['engineOsc1', 'engineOsc2', 'engineSub', 'engineFilter', 'engineGain',
  'windFilter', 'windGain', 'stallGain', 'buffetGain']) sound[key] = node();
sound.updateFlight(1, 0.5, 0, true, 1, 0.25);
const quiet = sound.buffetGain.gain.value;
sound.updateFlight(1, 0.5, 0, true, 1, 1);
assert.ok(quiet > 0 && sound.buffetGain.gain.value > quiet);
assert.equal(sound.stallGain.gain.value, 0);
sound.updateFlight(1, 0.5, 0.8, true);
assert.ok(sound.stallGain.gain.value > 0);
sound.updateFlight(0, 0, 0, false, 1, 1);
assert.equal(sound.buffetGain.gain.value, 0);
console.log('PASS: buffet envelope, stall handoff, load cue, ribbons, camera and audio');
