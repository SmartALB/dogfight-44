// Run with node tests/matchups.cjs. No browser or model required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ctx = vm.createContext({ aiDifficulty: 'veteran', pilotPersonality: 'adaptive' });
for (const file of ['specs.js', 'maneuvers.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', file), 'utf8'), ctx);
}
const specs = vm.runInContext('AIRCRAFT_SPECS', ctx);
function options(id, rival, agl = 700, threat = true, engine = 100) {
  const spec = specs[id];
  const ai = {
    spec, pos: { y: agl }, speed: spec.cruiseSpeed, stallReference: spec.stallSpeed,
    wingGLimit: 7, engineTemp: 85, parts: { engine, tail: 100 },
    duelState: { active: threat, ahead: -1, closing: 0, side: 1, history: [] }
  };
  const target = { spec: specs[rival], pos: { y: agl }, speed: specs[rival].cruiseSpeed };
  return ctx.pilotChoices(ai, target, 400, agl, threat);
}
for (const [own, rival, height, tactic] of [
  ['spitfire', 'p47', 700, 'CIRCLE_FIGHT'],
  ['zero', 'p47', 700, 'CIRCLE_FIGHT'],
  ['fw190', 'spitfire', 700, 'SNAP_REVERSAL'],
  ['bf109', 'zero', 700, 'CLIMBING_SPIRAL'],
  ['p47', 'zero', 1400, 'DIVING_ESCAPE']
]) {
  assert.equal(options(own, rival, height)[0], tactic);
  assert(!options(own, rival, height, false).includes(tactic));
  assert(!options(own, rival, 250).includes(tactic));
}
assert(!options('spitfire', 'zero').includes('CIRCLE_FIGHT'));
assert(!options('bf109', 'yak3').includes('CLIMBING_SPIRAL'));
assert(!options('bf109', 'zero', 700, true, 60).includes('CLIMBING_SPIRAL'));
assert(!options('p47', 'zero', 500).includes('DIVING_ESCAPE'));
// Same aircraft, different tactical decisions. No access to hidden target health.
const fighter = {
  spec: specs.bf109, speed: specs.bf109.cornerMax + 30, stallReference: specs.bf109.stallSpeed,
  parts: { engine: 100, tail: 100 }, wingGLimit: 7, engineTemp: 85, aiManeuverTimer: 10,
  duelState: { ahead: 1, aim: 1, closing: 270, energy: 250, turning: 0 }
};
const opponent = { spec: specs.spitfire, speed: fighter.speed - 25,
  get hp() { throw Error('hidden damage'); }, get parts() { throw Error('hidden damage'); } };
const decide = (distance = 650, agl = 700, threat = false) =>
  ctx.combatStrategy(fighter, opponent, distance, agl, threat);
const duel = fighter.duelState;
ctx.aiDifficulty = 'rookie';
assert.equal(decide(1400), null);
ctx.aiDifficulty = 'legend';
assert.equal(decide(1400), 'OFFSET_PASS');
fighter.spec = specs.yak3;
assert.equal(decide(1400), 'OFFSET_PASS');
fighter.spec = specs.bf109;
assert.equal(decide(1400, 250), null);
assert.equal(decide(1400, 700, true), null);
duel.turning = 0.6;
assert.equal(decide(1400), null);
Object.assign(duel, { ahead: 0.55, aim: -0.5, closing: 40 });
assert.equal(decide(), 'HIGH_YOYO');
opponent.engineFire = 3;
assert.equal(decide(), 'LEAD_PURSUIT');
opponent.engineFire = 0;
duel.energy = -250;
assert.equal(decide(), 'LAG_PURSUIT');
Object.assign(duel, { ahead: -0.3, closing: -80, energy: 250 });
assert.equal(decide(), 'EXTEND_RESET');
duel.nextReset = 15;
assert.equal(decide(), null);
duel.nextReset = 0;
fighter.parts.engine = 40;
assert.equal(decide(), null);
fighter.parts.engine = 100;
opponent.spec = specs.p47;
fighter.speed = specs.bf109.cornerSpeed;
assert.equal(decide(), 'GET_ON_SIX');
for (const spec of Object.values(specs)) {
  assert.ok(['energy','dive','roll','turn','strike','jet','heavy'].includes(ctx.fighterDoctrine(spec)), spec.id);
}
fighter.spec = specs.me262;
fighter.speed = fighter.spec.cornerMax + 20;
fighter.pos = { y: 1200 };
opponent.spec = specs.p51;
opponent.pos = { y: 1200 };
Object.assign(duel, { ahead: 0.9, aim: -0.5, closing: 45, energy: 350 });
assert.equal(decide(), 'SLASH_PASS');
duel.ahead = -0.9;
assert.equal(decide(1600), 'BANK_REENTRY');
fighter.spec = specs.p47;
fighter.speed = fighter.spec.cornerMax + 10;
opponent.spec = specs.zero;
fighter.pos.y = 1700;
duel.ahead = 0.8;
assert.equal(decide(1300), 'SLASH_PASS');
const attack = { name: 'SLASH_PASS', finished: true, target: 2, entry: 0.6 };
duel.target = { id: 2 };
duel.score = 0.55;
ctx.recordAttack(attack, duel, 1);
ctx.recordAttack(attack, duel, 2);
assert.ok(ctx.attackAvailable(duel, attack.name, 3), 'same plan counted only once');
ctx.recordAttack({ ...attack, recorded: false }, duel, 6);
assert.ok(!ctx.attackAvailable(duel, attack.name, 7));
assert.ok(ctx.attackAvailable(duel, attack.name, 19), 'cooldown expires');
ctx.recordAttack({ ...attack, recorded: false, hadShot: true }, duel, 20);
assert.equal(duel.attackMisses.size, 0);
console.log('Matchup, doctrine and attack memory checks passed');
