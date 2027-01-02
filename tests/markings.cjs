'use strict';

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const store = new Map();
const ctx = {
  window: {},
  navigator: { language: 'en' },
  localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  }
};

vm.runInNewContext(
  fs.readFileSync('js/i18n.js', 'utf8') + '\n' +
  fs.readFileSync('js/models.js', 'utf8') + '\n' +
  `this.__TEST = {
    I18N, LIVERIES, NOSE_ART_IDS, EMBLEM_IDS, VICTORY_MARK_IDS, OPERATION_PRESET_IDS, romanVictories,
    sanitizeTacticalCode, sanitizeAircraftName, normalizeAircraftMarkings, isDefaultMarkings,
    markingsKey, serializeAircraftMarkings, parseAircraftMarkings,
    loadAircraftMarkings, saveAircraftMarkings, sampleFuseRadius,
    NATIONAL_AI_MARKING_POOLS, randomNationalMarkings,
    OPERATION_PRESETS, loadOperationPreset, saveOperationPreset, getOperationPresetMarkings
  };`,
  ctx
);

const {
  I18N, NOSE_ART_IDS, EMBLEM_IDS, VICTORY_MARK_IDS, OPERATION_PRESET_IDS,
  sanitizeTacticalCode, sanitizeAircraftName, normalizeAircraftMarkings, isDefaultMarkings,
  markingsKey, serializeAircraftMarkings, parseAircraftMarkings,
  loadAircraftMarkings, saveAircraftMarkings, sampleFuseRadius,
  NATIONAL_AI_MARKING_POOLS, randomNationalMarkings,
  OPERATION_PRESETS, loadOperationPreset, saveOperationPreset, getOperationPresetMarkings
} = ctx.__TEST;

// 1. Tactical code & nose-art name sanitization
assert.strictEqual(sanitizeTacticalCode('44'), '44');
assert.strictEqual(sanitizeTacticalCode('a-7!'), 'A7');
assert.strictEqual(sanitizeTacticalCode('  k9z99  '), 'K9Z');
assert.strictEqual(sanitizeTacticalCode('***'), '');
assert.strictEqual(sanitizeTacticalCode(null), '');
assert.strictEqual(sanitizeTacticalCode(123), '');
assert.strictEqual(sanitizeAircraftName('  Old Crow!  '), 'Old Crow!');
assert.strictEqual(sanitizeAircraftName('Karo As <script>'), 'Karo As script');
assert.strictEqual(sanitizeAircraftName('Very Long Squadron Name 1944'), 'Very Long Squa');
assert.strictEqual(sanitizeAircraftName(null), '');

const eq = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));

// 2. Strict whitelist validation
const def = normalizeAircraftMarkings(null);
eq(def, { noseArt: 'none', emblem: 'none', kills: 'none', code: '', name: '' });
assert.strictEqual(isDefaultMarkings(def), true);
eq(VICTORY_MARK_IDS, ['auto', 'none']);
for (const [count, text] of [[0,''], [1,'I'], [4,'IV'], [9,'IX'], [12,'XII'], [44,'XLIV'],
  [99,'XCIX'], [499,'CDXCIX'], [500,'D'], [501,'DI'], [1994,'MCMXCIV'], [4001,'I\u0305V\u0305I']]) {
  assert.equal(ctx.__TEST.romanVictories(count), text);
}
for (const legacy of ['ace5', 'ace10', 'ace20']) {
  assert.equal(normalizeAircraftMarkings({kills: legacy}).kills, 'auto');
  assert.equal(parseAircraftMarkings(['none','none',legacy,'']).kills, 'auto');
}

const bad = normalizeAircraftMarkings({
  noseArt: 'invalid_art',
  emblem: 'prohibited_symbol',
  kills: 'ace999',
  code: 'a7-x',
  name: '  Lola  '
});
eq(bad, { noseArt: 'none', emblem: 'none', kills: 'none', code: 'A7X', name: 'Lola' });
assert.strictEqual(isDefaultMarkings(bad), false);

// 3. Serialization & backward-compatible parsing
assert.strictEqual(serializeAircraftMarkings(def), null);
const valid = { noseArt: 'sharkmouth', emblem: 'flying_mouse', kills: 'auto', code: '44', name: 'Karo As' };
const packed = serializeAircraftMarkings(valid);
eq(packed, ['sharkmouth', 'flying_mouse', 'auto', '44', 'Karo As']);
eq(parseAircraftMarkings(packed), valid);
eq(parseAircraftMarkings(['sharkmouth', 'aa_tomatoes', 'auto', '44']), {
  noseArt: 'sharkmouth', emblem: 'aa_tomatoes', kills: 'auto', code: '44', name: ''
});
eq(parseAircraftMarkings(undefined), def);
eq(parseAircraftMarkings(['evil', 'bad', 'nope', '!!']), def);
assert.notStrictEqual(markingsKey(valid), markingsKey(def));

// 4. Per-aircraft localStorage persistence + initial national auto-assignment
const autoSpit = loadAircraftMarkings('spitfire');
eq(loadAircraftMarkings('ho229'), { ...def, kills: 'auto' });
eq(ctx.aircraftLiveries('ho229'), ['standard', 'night', 'gothaV3', 'wald', 'museum']);
assert.ok(autoSpit.noseArt !== 'none' || autoSpit.emblem !== 'none', 'First load should assign a visible national marking');
eq(loadAircraftMarkings('spitfire'), autoSpit);
saveAircraftMarkings('spitfire', valid);
eq(loadAircraftMarkings('spitfire'), valid);
const autoBf = loadAircraftMarkings('bf109');
assert.ok(autoBf.noseArt !== 'none' || autoBf.emblem !== 'none');
saveAircraftMarkings('spitfire', null);
eq(loadAircraftMarkings('spitfire'), def);
saveAircraftMarkings('spitfire', valid, 'pilot1');
saveAircraftMarkings('spitfire', null, 'pilot2');
eq(loadAircraftMarkings('spitfire', 'pilot1'), valid);
eq(loadAircraftMarkings('spitfire', 'pilot2'), def);
eq(loadAircraftMarkings('spitfire'), def);

// 5. Every marking ID has both DE and EN labels in I18N
for (const lang of ['de', 'en']) {
  const h = I18N[lang].hangar;
  for (const id of NOSE_ART_IDS) assert.ok(h.noseArt[id], `Missing ${lang} noseArt.${id}`);
  for (const id of EMBLEM_IDS) assert.ok(h.emblems[id], `Missing ${lang} emblems.${id}`);
  for (const id of VICTORY_MARK_IDS) assert.ok(h.victoryMarks[id], `Missing ${lang} victoryMarks.${id}`);
  for (const id of OPERATION_PRESET_IDS) assert.ok(h.operationPresets[id], `Missing ${lang} operationPresets.${id}`);
}

// 6. Fuselage radius interpolation
const pts = [{ x: 0.3, y: -4 }, { x: 0.7, y: 0 }, { x: 0.1, y: 6 }];
assert.strictEqual(sampleFuseRadius(pts, -5), 0.3);
assert.ok(Math.abs(sampleFuseRadius(pts, -2) - 0.5) < 1e-9);
assert.ok(Math.abs(sampleFuseRadius(pts, 3) - 0.4) < 1e-9);
assert.strictEqual(sampleFuseRadius(pts, 8), 0.1);

// 7. Nation-appropriate random AI markings
for (const [nation, specId] of [['raf', 'spitfire'], ['usaaf', 'p51'], ['lw', 'bf109'], ['vvs', 'yak3'], ['jp', 'zero']]) {
  const pool = NATIONAL_AI_MARKING_POOLS[nation];
  for (const id of pool.noseArt) assert.ok(NOSE_ART_IDS.includes(id), `Invalid ${nation} noseArt ${id}`);
  for (const id of pool.emblems) assert.ok(EMBLEM_IDS.includes(id), `Invalid ${nation} emblem ${id}`);
  let seed = 17;
  const rng = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < 12; i++) {
    const m = randomNationalMarkings(specId, rng);
    assert.ok(pool.noseArt.includes(m.noseArt), `${nation} noseArt mismatch: ${m.noseArt}`);
    assert.ok(pool.emblems.includes(m.emblem), `${nation} emblem mismatch: ${m.emblem}`);
    assert.ok(VICTORY_MARK_IDS.includes(m.kills));
    if (m.code) assert.ok(pool.codes.includes(m.code), `${nation} code mismatch: ${m.code}`);
    if (m.name) assert.ok(pool.names.includes(m.name), `${nation} name mismatch: ${m.name}`);
  }
}

// 8. Historical operation presets
assert.strictEqual(loadOperationPreset(), 'custom');
assert.strictEqual(saveOperationPreset('dday_1944'), 'dday_1944');
assert.strictEqual(loadOperationPreset(), 'dday_1944');
assert.strictEqual(saveOperationPreset('invalid_op'), 'custom');
for (const presetId of OPERATION_PRESET_IDS) {
  if (presetId === 'custom') {
    assert.strictEqual(getOperationPresetMarkings(presetId, 'spitfire'), null);
    continue;
  }
  for (const specId of ['spitfire', 'p51', 'bf109', 'yak3', 'zero']) {
    const pm = getOperationPresetMarkings(presetId, specId);
    assert.ok(pm && NOSE_ART_IDS.includes(pm.noseArt) && EMBLEM_IDS.includes(pm.emblem));
    const aiM = randomNationalMarkings(specId, () => 0.1, false, presetId);
    assert.ok(NOSE_ART_IDS.includes(aiM.noseArt) && EMBLEM_IDS.includes(aiM.emblem));
  }
}

// From the inspection camera, the decal must be in front of the fuselage.
const { Aircraft, specs, THREE } = require('./aircraft-fixture.cjs');
// Battle paint is assigned independently of the player's saved hangar choices.
const battle = (mode, roll, preset = 'custom', player) =>
  ctx.createBattleMarkings(mode, preset, player, () => roll);
const samples = Array.from({length: 100}, (_, i) => battle('duel', i / 100)(specs.p51));
assert.equal(samples.filter(m => m.liveryId).length, 60);
for (const m of samples.filter(m => m.liveryId)) {
  assert.ok(['blueNose', 'redTails'].includes(m.liveryId));
  assert.equal(m.noseArt, 'none');
  assert.equal(m.emblem, 'none');
  assert.equal(m.name, '');
}
assert.equal(battle('practice', 0)(specs.ta152).liveryId, 'green9');
assert.equal(battle('duel', 0)(specs.bf109).liveryId, undefined);
for (const preset of ['bob_1940', 'eastern_1943', 'pacific_1943', 'air_attack']) {
  for (const spec of Object.values(specs)) assert.equal(battle('duel', 0, preset)(spec).liveryId, undefined);
}
assert.equal(battle('duel', 0, 'dday_1944')(specs.spitfire).liveryId, 'overlord');
assert.equal(battle('duel', 0, 'dday_1944')(specs.ta152).liveryId, undefined);
assert.equal(battle('duel', 0, 'reich_1945')(specs.ta152).liveryId, 'green9');
assert.equal(battle('duel', 0, 'reich_1945')(specs.zero).liveryId, undefined);
const player = { spec: specs.p51, markings: { liveryId: 'blueNose', code: '07' } };
assert.equal(battle('ffa', 0, 'custom', player)(specs.p51).liveryId, 'redTails');
const free = battle('ffa', 0);
assert.equal(free(specs.p51).liveryId, 'blueNose');
assert.equal(free(specs.p51).liveryId, 'redTails');
const pairs = battle('ffa', 0.3);
assert.equal(pairs(specs.ta152).liveryId, 'green9');
assert.equal(pairs(specs.ta152).liveryId, undefined);
for (const roll of [0, 0.75]) {
  const team = battle('team', roll, 'custom', player);
  const flight = Array.from({length: 20}, () => team(specs.p51));
  assert.equal(new Set(flight.map(m => m.liveryId)).size, 1);
  assert.equal(new Set(flight.map(m => m.noseArt)).size, 1);
  assert.equal(new Set(flight.map(m => m.code)).size, 20);
  assert.ok(flight.every(m => m.code !== '07' && m.code === sanitizeTacticalCode(m.code)));
}
eq(player.markings, { liveryId: 'blueNose', code: '07' });
console.log('PASS: AI paint weights, operation filters, FFA variety and team codes');
const skin = plane => plane.mesh.children.find(o => o.geometry?.type === 'LatheGeometry').material.map;
eq(parseAircraftMarkings(['none', 'none', 'none', '', '', '__proto__']), def);
for (const spec of Object.values(specs)) {
  const choices = ctx.aircraftLiveries(spec.id);
  assert.ok(choices.length >= 2 && choices[0] === 'standard');
  assert.equal(new Set(choices).size, choices.length);
  assert.ok(choices.filter(id => id === 'standard' || !ctx.__TEST.LIVERIES[id].type).length <= 3);
  const standard = skin(new Aircraft(1, spec, false, 'Test'));
  for (const liveryId of choices.slice(1)) {
    const scheme = ctx.__TEST.LIVERIES[liveryId];
    for (const lang of ['en', 'de']) {
      const labels = I18N[lang].hangar.liveries;
      assert.ok(labels[liveryId]);
      if (scheme.type) {
        assert.equal(scheme.type, spec.id);
        assert.ok(labels.notes[liveryId]);
      }
    }
    const packet = serializeAircraftMarkings({ liveryId });
    eq(packet, ['none', 'none', 'none', '', '', liveryId]);
    const decoded = parseAircraftMarkings(packet);
    assert.notEqual(markingsKey(decoded), markingsKey(def));
    const painted = skin(new Aircraft(2, spec, false, 'Remote', decoded));
    assert.ok(painted && painted !== standard, `${spec.id}: ${liveryId}`);
    assert.equal(skin(new Aircraft(3, spec, false, 'Cached', decoded)), painted);
  }
}
assert.equal(skin(new Aircraft(1, specs.zero, false, 'Test', { liveryId: 'desert' })),
  skin(new Aircraft(2, specs.zero, false, 'Default')));
for (const [id, scheme] of Object.entries(ctx.__TEST.LIVERIES)) {
  if (!scheme.type) continue;
  assert.ok(specs[scheme.type] && ctx.aircraftLiveries(scheme.type).includes(id));
  const other = scheme.type === 'zero' ? specs.p51 : specs.zero;
  assert.equal(skin(new Aircraft(1, other, false, 'Wrong type', { liveryId: id })),
    skin(new Aircraft(2, other, false, 'Default')));
}
for (const spec of Object.values(specs)) {
  const plane = new Aircraft(1, spec, false, 'Test', { kills: 'ace20' });
  const root = plane.mesh;
  root.updateMatrixWorld(true);
  assert.equal(root.getObjectByName('victory-right').visible, false, 'no unearned marks');
  plane.kills = 1;
  plane.syncVictoryMarks();
  for (const side of [-1, 1]) {
    const mark = root.getObjectByName(side > 0 ? 'victory-right' : 'victory-left');
    assert.ok(mark.visible && mark.material.map);
    const eye = mark.position.clone().add(new THREE.Vector3(side * 2.2, 0.924, 0));
    // Sample across the lettering, avoiding rays exactly on shared triangle vertices.
    for (const z of [-0.49, -0.31, 0.001, 0.31, 0.49]) {
      const target = mark.position.clone().add(new THREE.Vector3(0, 0.002, z));
      const ray = new THREE.Raycaster(eye, target.sub(eye).normalize());
      const first = ray.intersectObject(root, true).find(h => h.object.visible && h.object.material.opacity !== 0);
      assert.ok(first?.object === mark, `${spec.id}: ${mark.name} obscured at ${z}`);
    }
  }
}
console.log(`PASS: earned victory marks visible on both sides of ${Object.keys(specs).length} aircraft`);
console.log(`markings.cjs OK (${NOSE_ART_IDS.length} nose arts, ${EMBLEM_IDS.length} emblems, ${OPERATION_PRESET_IDS.length} operation profiles verified)`);
