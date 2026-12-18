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
console.log('Matchup checks passed');
