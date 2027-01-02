// Run from the repository root with node tests/ai-reversals.cjs.
// Scripted pursuit measures trigger time, not hits or kills.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { Aircraft, specs, THREE, ctx, noop } = require('./aircraft-fixture.cjs');
Object.assign(ctx, {
  performance, spawnTrailSegment: noop, gameMode: 'ffa', AIRFIELDS: [], playerPlane: null,
  getAirfieldAt: () => null, needsAirfieldService: () => false,
  isHostile: (a, b) => a !== b, pilotPersonality: 'adaptive'
});
for (const filename of ['js/ai.js', 'js/maneuvers.js', 'js/llm_pilot.js', 'js/combat.js']) {
  vm.runInContext(fs.readFileSync(filename, 'utf8'), ctx, { filename });
}
const V = THREE.Vector3, dt = 1 / 60;
for (const level of ['ace', 'legend']) for (const dive of [false, true]) {
  vm.runInContext(`aiDifficulty = '${level}'; Math.random = () => 0.5`, ctx);
  const rolls = [], counts = { tail: 0, negative: 0, push: 0, wrongBankPush: 0, fire: 0 };
  let runs = 0, dead = 0, loss = 0, frames = 0, low = 0;
  for (const spec of Object.values(specs)) for (const dir of [-1, 1]) for (const height of [450, 1400]) {
    runs++;
    const [a, b] = ctx.planes = [1, 2].map(i => new Aircraft(i, spec, false, 'Test'));
    a.spawn(new V(0, height, 0), 0, false);
    b.spawn(new V(0, height, -350), 0, false);
    a.aiManeuverTimer = 0;
    const speed = spec.cornerSpeed;
    a.speed = b.speed = speed;
    a.vel.set(0, 0, -speed);
    a.rollAngle = dir * Math.PI / 3;
    a.quat.setFromAxisAngle(new V(0, 0, 1), a.rollAngle);
    a.kill = () => { a.alive = false; };
    let min = height, crossed = false;
    for (let i = 0; i < 480; i++) {
      const t = i * dt, pitch = dive ? -0.32 * Math.sin(Math.PI * t / 8) : 0;
      b.quat.setFromEuler(new THREE.Euler(pitch, -dir * 0.28 * t, 0, 'YXZ'));
      b.vel.set(0, 0, -speed).applyQuaternion(b.quat);
      b.pos.addScaledVector(b.vel, dt);
      ctx.updateAI(a, dt);
      a.stepPhysics(dt);
      if (!a.alive || a.pos.y < 1) { dead++; break; }
      frames++;
      min = Math.min(min, a.pos.y);
      const bank = -dir * new V(1, 0, 0).applyQuaternion(a.quat).y;
      if (!crossed && bank > 0.17) { crossed = true; rolls.push(t); }
      const r = b.pos.clone().sub(a.pos), dist = r.length();
      r.normalize();
      if (dist < 700 && r.dot(new V(0, 0, -1).applyQuaternion(a.quat)) > 0.94 &&
          r.dot(b.vel) / speed > 0.707) counts.tail++;
      if (a.gForce < 0) counts.negative++;
      if (a.inPitch < -0.25) {
        counts.push++;
        if (bank < -0.17) counts.wrongBankPush++;
      }
      if (a.fireMG || a.fireCannon) counts.fire++;
    }
    loss += height - min;
    if (min < 100) low++;
  }
  rolls.sort((a, b) => a - b);
  const percentages = Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, +(100 * v / frames).toFixed(2)]));
  const label = `${level} ${dive ? 'dive' : 'level'}`;
  const median = rolls[Math.floor(rolls.length / 2)];
  console.log(label, { runs, dead, low, rolled: rolls.length, median, loss: loss / runs, ...percentages });
  assert.equal(dead + low, 0, label);
  assert.ok(rolls.length >= runs * 0.95 && median < 3, `${label}: slow reversal`);
  assert.ok(percentages.wrongBankPush < 5, `${label}: sustained push`);
  assert.ok(percentages.fire > (dive ? 55 : 75), `${label}: lost firing opportunities`);
}
