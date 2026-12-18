// Dependency-free regression tests. No network requests or real mining.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const requests = [];
const context = vm.createContext({
  console, assert, performance, Uint32Array, AbortController,
  localStorage: { getItem: () => null },
  document: { getElementById: () => null },
  location: { protocol: 'file:' },
  window: {},
  fetch: (url, options) => {
    requests.push(JSON.parse(options.body));
    return Promise.resolve({ json: () => Promise.resolve({ ok: false }) });
  },
  gameMode: 'team', inputOpts: { friendlyFire: false },
  practiceStats: { hits: 0 }, playerPlane: null,
  L: () => ({ flakDestroyed: 'Flak destroyed' }),
  addKillFeed() {}, showHitMarker() {}, updateScoreUI() {}
});
for (const file of ['three.min.js', 'js/audio.js', 'js/combat.js', 'js/killminer.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, { filename: file });
  if (file === 'three.min.js') context.THREE = context.window.THREE;
}
vm.runInContext(`
  spawnParticle = () => {};
  killMiner.available = true;
  const attacker = {
    isPlayer: true, side: 'allied', spec: { id: 'spitfire' }, callsign: 'Player',
    kills: 2, shotsMG: 10, shotsCannon: 2, shotsSinceLastKill: 12,
    pos: new THREE.Vector3(0, 100, 0), speed: 100, gForce: 1
  };
  const battery = (side = 'axis') => ({
    side, alive: true, hp: 100, pos: new THREE.Vector3(10, 26, 30),
    airfieldName: 'Flieger Ost', turretGroup: { visible: true }, craterMesh: { visible: false }
  });
  const fb = battery();
  damageFlakBattery(fb, 50, attacker);
`, context);
assert.equal(requests.length, 0, 'non-lethal hits do not mine');
vm.runInContext('damageFlakBattery(fb, 50, attacker); damageFlakBattery(fb, 50, attacker);', context);
assert.equal(requests.length, 1, 'destroyed battery mines exactly once');
assert.equal(requests[0].targetType, 'flak');
assert.equal(requests[0].victimPlane, 'flak');
assert.equal(requests[0].victimCallsign, 'Flieger Ost');
assert.equal(requests[0].shotsSinceLastKill, 12);
assert.deepEqual(requests[0].pos, { x: 10, y: 26, z: 30 });
vm.runInContext(`
  assert.equal(attacker.kills, 2, 'flak must not change aircraft victory score');
  assert.equal(attacker.shotsSinceLastKill, 0);
  damageFlakBattery(battery(), 100, { ...attacker, isPlayer: false });
  damageFlakBattery(battery('allied'), 100, attacker);
  killMiner.enabled = false;
  damageFlakBattery(battery(), 100, attacker);
  killMiner.enabled = true;
  killMiner.available = false;
  damageFlakBattery(battery(), 100, attacker);
`, context);
assert.equal(requests.length, 1, 'AI, friendlies, disabled or absent bridge never mine');
vm.runInContext(`
  killMiner.available = true;
  triggerKillMine(attacker, { spec: { id: 'bf109' }, callsign: 'Enemy', pos: fb.pos }, 'cannon');
`, context);
assert.equal(requests[1].targetType, 'aircraft');
assert.equal(requests[1].victimPlane, 'bf109', 'aircraft mining remains compatible');

vm.runInContext(`
  const param = () => ({ value: 0, setTargetAtTime(v) { this.value = v; } });
  let oscillatorCount = 0;
  const node = () => ({ connect() {}, gain: param(), frequency: param(), pan: param(), start() {} });
  sound.ctx = {
    currentTime: 0, createGain: node, createBiquadFilter: node,
    createStereoPanner: node, createOscillator() { oscillatorCount++; return node(); }
  };
  sound.started = true;
  sound.master = node();
  sound.engineGain = node(); sound.windGain = node(); sound.stallGain = node();
  const af = { id: 'test', side: 'allied', x: 0, y: 26, z: 0 };
  const player = { alive: true, side: 'allied', pos: new THREE.Vector3(100, 100, 0), quat: new THREE.Quaternion() };
  const enemy = { alive: true, side: 'axis', pos: new THREE.Vector3(0, 300, 0), onGround: false };
  const tick = (planes, dt = 0.1) => sound.updateAirfieldSirens(player, planes, [af], dt);
  tick([player]);
  assert.equal(sound.airfieldSirens.size, 0, 'friendly overflight is quiet');
  gameMode = 'practice'; tick([enemy]);
  assert.equal(sound.airfieldSirens.size, 0, 'practice is quiet');
  gameMode = 'team'; tick([enemy]);
  const siren = sound.airfieldSirens.get('test');
  assert.ok(siren.gain.gain.value > 0, 'hostile overflight sounds alarm');
  assert.ok(siren.panner.pan.value < 0, 'alarm is spatialized');
  tick([], 7); assert.ok(siren.gain.gain.value > 0, 'all-clear hold');
  tick([], 2); assert.equal(siren.gain.gain.value, 0, 'all-clear silences');
  enemy.onGround = true; tick([enemy]);
  assert.equal(siren.gain.gain.value, 0, 'grounded aircraft excluded');
  enemy.onGround = false; enemy.alive = false; tick([enemy]);
  assert.equal(siren.gain.gain.value, 0, 'dead aircraft excluded');
  enemy.alive = true; enemy.pos.y = 2000; tick([enemy]);
  assert.equal(siren.gain.gain.value, 0, 'high aircraft excluded');
  enemy.pos.y = 300; enemy.pos.x = 1300; tick([enemy]);
  assert.equal(siren.gain.gain.value, 0, 'outside perimeter excluded');
  enemy.pos.x = 0; player.pos.x = 3000; tick([enemy]);
  assert.equal(siren.gain.gain.value, 0, 'distant listener cannot hear alarm');
  player.pos.x = 100; tick([enemy]);
  assert.ok(siren.gain.gain.value > 0);
  sound.setMuted(true); assert.equal(sound.master.gain.value, 0);
  sound.setMuted(false);
  sound.updateFlight(0, 0, 0, false);
  assert.equal(siren.gain.gain.value, 0, 'pause/menu/death fades sirens');
  assert.equal(siren.hold, 0, 'clear stale alarm state');
  gameMode = 'ffa'; tick([player]);
  assert.equal(siren.gain.gain.value, 0, 'FFA home field remains friendly');
  tick([enemy]); assert.ok(siren.gain.gain.value > 0, 'FFA hostile field alarm');
  assert.equal(oscillatorCount, 1, 'reuse bounded oscillator pool');
`, context);
console.log('PASS: flak mining, aircraft compatibility, airfield sirens and audio lifecycle');
