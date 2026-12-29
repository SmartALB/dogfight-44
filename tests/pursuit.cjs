'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { Aircraft, specs, THREE, ctx, noop } = require('./aircraft-fixture.cjs');
Object.assign(ctx, {
  performance, spawnTrailSegment: noop, gameMode: 'ffa', AIRFIELDS: [], playerPlane: null,
  getAirfieldAt: () => null, isHostile: (a,b) => a !== b, pilotPersonality: 'adaptive'
});
for (const filename of ['js/ai.js','js/maneuvers.js','js/llm_pilot.js','js/combat.js']) {
  vm.runInContext(fs.readFileSync(filename, 'utf8'), ctx, { filename });
}
const V = THREE.Vector3;
const [a,b] = ctx.planes = [1,2].map(id => new Aircraft(id, Object.values(specs)[0], false, 'Test'));
const dt = 1/60;
// Count firing frames within a 6 m radius of a scripted circular flight path.
// This measures aiming opportunities, not actual damage or kills.
for (const level of ['rookie','veteran','ace','legend']) {
  vm.runInContext(`aiDifficulty = '${level}'`, ctx);
  let good = 0, shots = 0;
  for (const gap of [280,450,620]) for (const rate of [-0.28,-0.14,0.14,0.28]) {
    vm.runInContext('Math.random = () => 0.5',ctx);
    a.spawn(new V(0,1400,0),0,false);
    b.spawn(new V(0,1400,-gap),0,false);
    a.aiManeuverTimer = 0;
    const speed = b.speed = a.speed;
    const path = t => new V((1-Math.cos(rate*t))*speed/rate,1400,-gap-Math.sin(rate*t)*speed/rate);
    for (let i=0;i<360;i++) {
      const t = i*dt;
      b.pos.copy(path(t));
      b.quat.setFromAxisAngle(new V(0,1,0),-rate*t);
      b.vel.set(0,0,-speed).applyQuaternion(b.quat);
      ctx.updateAI(a,dt);
      if (a.fireMG || a.fireCannon) {
        shots++;
        const c = a.fireCannon, s = a.spec;
        const v = c ? s.cannonSpeed : s.mgSpeed;
        const {drag,life} = ctx.getWeaponBallistics(c?s.cannonDmg:s.mgDmg,v,c);
        const vel = new V(0,0,-v).applyQuaternion(a.quat).add(a.vel);
        const pos = a.pos.clone();
        for (let j=1;j*dt<life;j++) {
          vel.multiplyScalar(1/(1+drag*vel.length()*dt));
          vel.y -= 9.81*(c?s.cannonGravity??1.15:s.mgGravity??1)*dt;
          pos.addScaledVector(vel,dt);
          const miss = path(t+j*dt).sub(pos);
          const rel = vel.clone().sub(new V(Math.sin(rate*(t+j*dt))*speed,0,-Math.cos(rate*(t+j*dt))*speed));
          const f = Math.max(0,Math.min(dt,-miss.dot(rel)/rel.lengthSq()));
          if (miss.addScaledVector(rel,f).length()<6) { good++; break; }
        }
      }
      a.stepPhysics(dt);
      assert.ok(Number.isFinite(a.pos.y) && a.alive);
    }
  }
  console.log(level, {good, shots});
  assert.ok(good > {rookie: 90, veteran: 400, ace: 1500, legend: 3000}[level], level);
}

// Two attackers on one target: farther wingman offsets to the opposite side.
ctx.gameMode = 'team';
const wing = new Aircraft(3,a.spec,false,'Wing');
ctx.planes.push(wing);
a.side = wing.side = 1;
b.side = 2;
a.spawn(new V(0,1400,0),0,false);
b.spawn(new V(0,1400,-1550),0,false);
wing.spawn(new V(120,1400,-900),0,false);
wing.pilotPlan = {target:b.id, defensive:false};
assert.equal(ctx.coverSide(a,b,1550),-1);
wing.pos.x = -120;
assert.equal(ctx.coverSide(a,b,1550),1);
wing.pilotPlan.defensive = true;
assert.equal(ctx.coverSide(a,b,1550),0);

// Learned acceleration must not leak to a different target.
a.duelState = null;
ctx.observeDuel(a,b,1550,1400,false,dt);
for (let i=0;i<120;i++) {
  a.aiManeuverTimer += dt;
  b.vel.x += 22*dt;
  ctx.observeDuel(a,b,1550,1400,false,dt);
}
assert.ok(a.duelState.turning > 0.35);
ctx.observeDuel(a,wing,920,1400,false,dt);
assert.equal(a.duelState.accel.length(),0);
assert.equal(a.duelState.turning,0);
console.log('PASS: pursuit, staggered approaches and target memory');
