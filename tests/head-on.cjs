// Exercise the real duel planner with a simulated asynchronous model reply.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
global.window = {};
require('../three.min.js');
const ctx = vm.createContext({
  THREE: window.THREE,
  performance, aiDifficulty: 'veteran', pilotPersonality: 'veteran',
  llmPilot: { maneuverUntil: Infinity }, pollLlmTacticalPilot() {}
});
for (const file of ['js/ai.js', 'js/maneuvers.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), ctx);
}
const { Vector3, Quaternion } = ctx.THREE;
function encounter(speed, model = true, frontal = true, altitude = 900, personality = 'adaptive', armor = 98) {
  ctx.llmPilot.currentManeuver = null;
  const ai = { id: 1, pos: new Vector3(), quat: new Quaternion(), vel: new Vector3(0,0,-speed),
    personality, speed, spec: { id: 'p47', cruiseSpeed: 130, mgAmmo: 500, mgSpeed: 800, stats: { fire: 94, armor } },
    parts: { tail: 100 }, stallReference: 45, aiManeuverTimer: 0, aiBreakDir: 1,
    rollAngle: 0, pitchAngle: 0, angVelR: 0, wingGLimit: 7 };
  const target = { id: 2, pos: new Vector3(), speed, vel: new Vector3(0,0,frontal ? speed : -80),
    spec: { stats: { fire: 75, armor: 60 } }, quat: frontal ? new Quaternion(0,1,0,0) : new Quaternion() };
  function tick(distance, dt = 1/60) {
    ai.aiManeuverTimer += dt;
    target.pos.z = -distance;
    const plan = ctx.advancePilot(ai, target, distance, altitude, false, dt, model);
    ctx.flyPilotPhase(ai, target, plan, new Vector3(), distance, altitude, dt,
      { maxPitch: 1, leadError: 0, fireRangeCannon: 400 }, ai.quat);
    return plan;
  }
  tick(1500);
  return { ai, tick };
}
for (const args of [[130,false,false], [130,false,true,250], [130,true,false], [130,true,true,250]]) {
  assert(!encounter(...args).ai.pilotChoices.includes('HEAD_ON_PASS'));
}
assert.notEqual(encounter(130,false,true,900,'adaptive',40).ai.pilotPlan.name, 'HEAD_ON_PASS');
assert.equal(encounter(130,false,true,900,'aggressive',40).ai.pilotPlan.name, 'HEAD_ON_PASS');
for (const speed of [130, 220]) {
  const local = encounter(speed, false);
  assert.equal(local.ai.pilotPlan.name, 'HEAD_ON_PASS');
  assert.equal(local.tick(200).step, 'break');
  const { ai, tick } = encounter(speed);
  assert(ai.pilotChoices.includes('HEAD_ON_PASS'));
  ctx.llmPilot.currentManeuver = 'HEAD_ON_PASS';
  const pass = tick(1000, 0.9);
  assert.equal(pass.name, 'HEAD_ON_PASS');
  assert.equal(pass.firing, true);
  const range = speed * 2 * 1.15;
  assert.equal(tick(range + 5).firing, true);
  assert(!ai.pilotChoices.includes('HEAD_ON_PASS'));
  ctx.llmPilot.currentManeuver = 'LEAD_PURSUIT';
  assert.equal(tick(range - 5).step, 'break');
  assert.equal(tick(150, 0.85).firing, false);
  assert.equal(pass.manual, true);
}
// Same range, different closing speeds: only the jets must break now.
const own = { pos: new Vector3(), vel: new Vector3(0,0,-230), rollAngle: 0, spec: { rollRate: 1.8 } };
const rival = { pos: new Vector3(0,0,-300), vel: new Vector3(0,0,230), rollAngle: 0,
  spec: { wingSpan: 13, rollRate: 2 } };
const avoid = () => ctx.collisionBreak(own, rival, new Quaternion(), 700);
assert.ok(avoid() > 0);
assert.ok(ctx.collisionBreak(rival, own, new Quaternion(0,1,0,0), 700) > 0);
rival.pos.x = 50;
assert.equal(avoid(), 0, 'safe lateral separation');
rival.pos.x = 0;
own.vel.z = -100;
rival.vel.z = 100;
assert.equal(avoid(), 0, 'outside prediction horizon');
rival.pos.z = -100;
assert.ok(avoid() > 0);
rival.vel.z = -180;
assert.equal(avoid(), 0, 'separating');
console.log('Local, model and predictive head-on checks passed');
