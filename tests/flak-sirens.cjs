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
for (const file of ['three.min.js', 'js/audio.js', 'js/combat.js', 'js/killminer.js', 'js/aircraft.js', 'js/ai.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, { filename: file });
  if (file === 'three.min.js') context.THREE = context.window.THREE;
}
vm.runInContext(`
  spawnParticle = () => {};
  killMiner.available = true;
  assert.equal(killMiner.enabled, false, 'bridge availability does not opt in');
  killMiner.enabled = true;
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
  const scene = new THREE.Scene();
  fireFlakTracer(fb, new THREE.Vector3(500, 100, 0));
  const initialVelocity = projectiles[0].vel.clone();
  fireFlakTracer(fb, new THREE.Vector3(0, 100, 500));
  assert.ok(projectiles[0].vel.equals(initialVelocity), 'new flak shot must not redirect an airborne tracer');
  assert.notEqual(projectiles[0].vel, projectiles[1].vel, 'drag and gravity need independent velocities');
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
  sound.engineGain = node(); sound.windGain = node(); sound.stallGain = node(); sound.buffetGain = node();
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
  tick([enemy]); assert.equal(siren.gain.gain.value, 0, 'FFA flak/sirens disabled');
  assert.equal(oscillatorCount, 1, 'reuse bounded oscillator pool');
`, context);
console.log('PASS: flak mining, aircraft compatibility, airfield sirens and audio lifecycle');

vm.runInContext(`
  gameMode = 'team';
  inputOpts.flakEnabled = true;
  const flakBatteries = [battery('allied'), battery('axis')];
  flakBatteries[1].pos.set(0, 26, 0);
  const getTerrainHeight = () => 26;
  const npc = {
    ...attacker, isPlayer: false, alive: true, hp: 100,
    spec: { hp: 100, mgAmmo: 100, cannonAmmo: 20, mgSpeed: 800, cannonSpeed: 700 },
    mgAmmo: 100, cannonAmmo: 20, speed: 100, stallReference: 45,
    pos: new THREE.Vector3(0, 386, 2000), vel: new THREE.Vector3(0, 0, -100)
  };
  let pass = planFlakAttack(npc, 0.1, 360, false);
  assert.equal(pass.battery, flakBatteries[1], 'select only hostile battery');
  assert.equal(npc.flakAttack.phase, 'approach');
  npc.pos.copy(npc.flakAttack.entry);
  pass = planFlakAttack(npc, 0.1, 360, false);
  assert.equal(npc.flakAttack.phase, 'strafe');
  assert.ok(pass.firing && Number.isFinite(pass.aim.y), 'ballistic ground aim');
  npc.pos.set(0, 250, 400);
  pass = planFlakAttack(npc, 0.1, 224, false);
  assert.equal(npc.flakAttack.phase, 'egress');
  assert.ok(!pass.firing && pass.aim.y > npc.pos.y, 'climbing pull-out');
  planFlakAttack(npc, 7, 300, false);
  assert.equal(npc.flakAttack, null);
  assert.equal(npc.flakAttackCooldown, 15);
  assert.equal(planFlakAttack(npc, 0.1, 300, false), null, 'cooldown prevents repeated dives');
  npc.flakAttackCooldown = 0; npc.pos.set(0, 386, 2000);
  planFlakAttack(npc, 0.1, 360, false);
  assert.equal(planFlakAttack(npc, 0.1, 360, true), null, 'air threat interrupts ground attack');
  assert.equal(npc.flakAttack, null);
  npc.flakAttackCooldown = 0; npc.mgAmmo = npc.cannonAmmo = 0;
  assert.equal(planFlakAttack(npc, 0.1, 360, false), null, 'no ammo, no attack');
  npc.mgAmmo = 100; npc.hp = 50;
  assert.equal(planFlakAttack(npc, 0.1, 360, false), null, 'damaged NPC prioritizes survival');
  npc.hp = 100; gameMode = 'practice';
  assert.equal(planFlakAttack(npc, 0.1, 360, false), null, 'practice drones remain unarmed');
`, context);
console.log('PASS: NPC flak selection, approach, strafing, pull-out and abort conditions');

vm.runInContext(`
  gameMode = 'team';
  const planes = [npc], AIRFIELDS = [], llmPilot = { enabled: false };
  aiDifficulty = 'rookie';
  const isHostile = (a, b) => a !== b && a.side !== b.side;
  Object.assign(npc, {
    parts: { engine: 100, wingL: 100, wingR: 100, tail: 100 },
    aiManeuverTimer: 0, aiHitTimer: 0, aiEvadeTimer: 0, aiBurstTimer: 1,
    aiZoomTimer: 0, aiExtendTimer: 0, aiBreakDir: 1, flakAttackCooldown: 0,
    rollAngle: 0, angVelP: 0, angVelR: 0, angVelY: 0, stallAmount: 0,
    inPitch: 0, inRoll: 0, inYaw: 0, quat: new THREE.Quaternion(), id: 1
  });
  npc.spec.mgAmmo = npc.mgAmmo = 0;
  npc.cannonAmmo = 20;
  npc.pos.set(0, 300, 600);
  const setPass = () => {
    npc.flakAttack = { battery: flakBatteries[1], direction: new THREE.Vector3(0, 0, -1),
      entry: new THREE.Vector3(0, 386, 1500), phase: 'strafe', elapsed: 0 };
    const pass = planFlakAttack(npc, 0, npc.pos.y - 26, false);
    npc.quat.setFromUnitVectors(new THREE.Vector3(0, 0, -1), pass.aim.clone().sub(npc.pos).normalize());
    return pass;
  };
  setPass();
  updateAI(npc, 1 / 60);
  assert.ok(npc.fireCannon, 'rookie cannon-only NPC actually fires during a safe pass');
  npc.spec.mgAmmo = npc.mgAmmo = 100;
  npc.pos.set(0, 300, 750);
  const mixed = setPass();
  const expected = new THREE.Vector3();
  computeIterativeLead(npc, { pos: flakBatteries[1].pos, vel: new THREE.Vector3() },
    npc.spec.mgSpeed, 1, 1, expected);
  assert.ok(mixed.aim.distanceTo(expected) < 1e-8, 'MG ballistics outside cannon range');
  updateAI(npc, 1 / 60);
  assert.ok(npc.fireMG && !npc.fireCannon, 'only in-range weapon fires');
`, context);
console.log('PASS: updateAI ground-target firing and weapon-specific ballistic aim');

vm.runInContext(`
  const getAirfieldAt = (x, z) => Math.abs(z) < 280 ? { side: 'axis' } : null;
  const contact = (side, y, z) => ({
    side, alive: true, hp: 100, spec: { hp: 100 },
    pos: new THREE.Vector3(0, y, z), vel: new THREE.Vector3(), quat: new THREE.Quaternion()
  });
  const parked = contact('axis', 28, 0), final = contact('axis', 350, 0);
  const low = contact('axis', 200, 0), high = contact('axis', 800, 700);
  const friendly = contact('allied', 28, 230);
  parked.onGround = friendly.onGround = true;
  final.airfieldPlan = { phase: 'final' };
  low.vel.x = 45;
  const select = (...targets) => {
    planes.splice(1, planes.length, friendly, high, ...targets);
    npc.pos.set(0, 400, 900);
    npc.quat.identity();
    npc.flakAttack = null;
    npc.flakAttackCooldown = 0;
    updateAI(npc, 1/60);
    return npc.flakAttack;
  };
  npc.spec.groundAttack = true;
  assert.equal(select(parked, final, low).battery, flakBatteries[1], 'nearby flak first');
  npc.lastAttacker = {isFlak:true}; npc.aiHitTimer = 3;
  updateAI(npc, 1/60);
  assert.equal(npc.flakAttack.phase, 'strafe', 'light flak does not trigger a dogfight');
  npc.aiHitTimer = 0;
  npc.pos.z = 420;
  planFlakAttack(npc, 0.1, 374, false);
  assert.equal(select(parked, final, low).moving, parked, 'follow-up despite remaining guns');
  npc.lastStrikeWasFlak = false;
  flakBatteries[1].alive = false;
  assert.equal(select(parked, final, low).moving, parked, 'hostile runway aircraft');
  assert.equal(select(final, low).moving, final, 'final approach');
  inputOpts.flakEnabled = false;
  assert.equal(select(low).moving, low, 'low flyer even with flak off');
  const movingPass = planFlakAttack(npc, 0, 374, false);
  assert.ok(movingPass.firing && movingPass.aim.x > 0, 'lead a crossing aircraft');
  low.pos.y = 600;
  assert.ok(!planFlakAttack(npc, 0, 374, false).firing, 'break off when target climbs');
  assert.equal(strikeAircraftCost({...final, airfieldPlan:null, gearDown:true,
    runwayDistance:800, vel:{y:-4}}, 100), 70, 'player final without NPC plan');
  assert.equal(strikeAircraftCost({...parked, pos:{x:0,z:1000}}, 100), Infinity);
  assert.equal(planFlakAttack(npc, 0, 374, true), null, 'defensive interruption');
  gameMode = 'duel';
  npc.flakAttackCooldown = 0;
  assert.equal(planFlakAttack(npc, 0, 374, false, parked, 10), null, 'no duel strike role');
`, context);
console.log('PASS: team suppression, runway targets, final approach, low flight and break-off');

vm.runInContext(`
  gameMode = 'team';
  inputOpts.flakEnabled = true;
  npc.spec.groundAttack = false;
  npc.spec.multirole = true;
  flakBatteries[1].alive = true;
  npc.flakAttackCooldown = 0;
  npc.pos.z = 4500;
  assert.equal(planFlakAttack(npc, 0, 374, false), null, 'no cross-map diversion');
  npc.pos.z = 3800;
  assert.equal(planFlakAttack(npc, 0, 374, false).battery, flakBatteries[1]);
  high.pos.z = -900;
  npc.lastStrikeWasFlak = true;
  assert.equal(select(parked).moving, parked, 'multirole follow-up on runway');
  npc.lastStrikeWasFlak = false;
  inputOpts.flakEnabled = false;
  assert.equal(select(final).moving, final, 'multirole final approach');
  low.pos.y = 200;
  assert.equal(select(low).moving, low, 'multirole low flyer');
  planFlakAttack(npc, 0, 374, true);
  assert.equal(npc.flakAttackCooldown, 10, 'return to air combat between passes');
  const advancePilot = () => null;
  high.pos.z = 700;
  assert.equal(select(low), null, 'nearby interceptor stops a multirole run');
  gameMode = 'ffa';
  assert.equal(strikeProfile(npc), null);
`, context);
console.log('PASS: multirole patrol radius, opportunities, recovery and mode limits');
