'use strict';

const assert = require('node:assert/strict');
const { Aircraft, specs, THREE, ctx, noop } = require('./aircraft-fixture.cjs');
const pos = new THREE.Vector3(0, 1500, 0);
const near = (value, target, label) =>
  assert.ok(Math.abs(value - target) < 1e-6, `${label}: ${value} != ${target}`);

function checkAngles(a, input, flap, pitch = input) {
  const cs = a.controlSurfaces, id = a.spec.id;
  for (const e of cs.elevators) near(e.rotation.x, -pitch * 0.44, `${id} elevator`);
  for (const r of cs.rudders) near(r.rotation.y, -input * 0.46, `${id} rudder`);
  if (id === 'ho229') {
    assert.equal(cs.dragRudders.length, 2);
    for (const { side, upper, lower } of cs.dragRudders) {
      const angle = side * input < 0 ? 0.96 : 0;
      near(upper.rotation.x, -angle, 'upper split rudder');
      near(lower.rotation.x, angle, 'lower split rudder');
    }
  }
  for (const { pivot, side } of cs.ailerons)
    near(pivot.rotation.x, -side * input * 0.42 - (id === 'ho229' ? pitch * 0.44 : 0), `${id} aileron ${side}`);
  for (const f of cs.flaps) near(f.rotation.x, flap * 0.62, `${id} flap`);
}

function checkGeometry(a) {
  const cs = a.controlSurfaces, id = a.spec.id;
  assert.equal(cs.elevators.length, id === 'ho229' ? 0 : id === 'p38' ? 1 : 2, id);
  assert.equal(cs.rudders.length, id === 'ho229' ? 0 : ['p38', 'he162'].includes(id) ? 2 : 1, id);
  assert.equal(cs.ailerons.length, 2, id);
  assert.equal(cs.flaps.length, 2, id);
  a.mesh.updateMatrixWorld(true);
  for (const panel of Object.values(a.wingSides)) {
    const wing = panel.skin;
    for (const side of [1, -1]) {
      const mark = wing.getObjectByName(side > 0 ? 'wing-insignia-top' : 'wing-insignia-bottom');
      const target = wing.isMesh ? wing : wing.children[side > 0 ? 0 : 1];
      const pos = mark.geometry.attributes.position;
      const p = i => new THREE.Vector3().fromBufferAttribute(pos, i);
      const center = p(0).lerp(p(3), 0.5);
      const u = p(1).sub(p(0)), v = p(2).sub(p(0));
      assert.ok(u.length() > 0.5 && Math.abs(u.length() - v.length()) < 0.002, id);
      const inward = new THREE.Vector3(0, -side, 0).transformDirection(wing.matrixWorld);
      for (let i = 0; i < 32; i++) {
        const angle = i * Math.PI / 16;
        const point = center.clone().addScaledVector(u, 0.48 * Math.cos(angle))
          .addScaledVector(v, 0.48 * Math.sin(angle)).applyMatrix4(mark.matrixWorld);
        const ray = new THREE.Raycaster(point, inward, 0, 0.005);
        assert.ok(ray.intersectObject(target, false).length, `${id} ${mark.name}: ring ${i}`);
      }
    }
  }
  for (const [side, panel] of [[-1, a.wingSides.wingL], [1, a.wingSides.wingR]]) {
    const pivot = cs.ailerons.find(c => c.side === side).pivot;
    assert.ok(panel.skin.getObjectById(pivot.id), `${id} outer wing`);
    const flaps = cs.flaps.filter(f => panel.getObjectById(f.id));
    assert.equal(flaps.length, 1, `${id} flap per wing`);
    if (id === 'corsair') {
      assert.ok(side * panel.skin.rotation.z > 0, 'Corsair outer dihedral');
      assert.ok(!panel.skin.getObjectById(flaps[0].id), 'Corsair flap on inner wing');
    }
    // Measure the actual neutral mesh in wing coordinates, not its pivot.
    const bounds = new THREE.Box3();
    pivot.traverse(obj => {
      if (!obj.isMesh) return;
      const points = obj.geometry.attributes.position;
      const local = panel.skin.matrixWorld.clone().invert().multiply(obj.matrixWorld);
      for (let i = 0; i < points.count; i++) {
        bounds.expandByPoint(new THREE.Vector3().fromBufferAttribute(points, i).applyMatrix4(local));
      }
    });
    assert.ok(!bounds.isEmpty() && Number.isFinite(bounds.max.z), `${id} aileron geometry`);
    if (id === 'spitfire') {
      // The curved edge reaches z≈1.07 at the inboard end, not 1.4.
      assert.ok(bounds.max.z > 1 && bounds.max.z < 1.17, `Spitfire contour: ${bounds.max.z}`);
    }
  }
}

function checkWingLoss(a) {
  const cs = a.controlSurfaces;
  const left = cs.ailerons.find(c => c.side === -1).pivot;
  const right = cs.ailerons.find(c => c.side === 1).pivot;
  a.kill = noop; // Don't dispatch scoring and battle events.
  a.breakWing('wingL', null);
  const panel = a.debris.panel;
  assert.ok(panel.getObjectById(left.id) && !a.mesh.getObjectById(left.id));
  assert.ok(a.mesh.getObjectById(right.id));
  assert.equal(cs.flaps.filter(f => panel.getObjectById(f.id)).length, 1);
  assert.equal(cs.rudders.filter(r => panel.getObjectById(r.id)).length, 1, 'P-38 boom rudder');
  a.spawn(pos, 0, false);
  assert.ok(a.mesh.getObjectById(left.id), 'wing restored after respawn');
}

let combatTested = false;
for (const spec of Object.values(specs)) {
  const a = new Aircraft(1, spec, false, 'Test');
  a.spawn(pos, 0, false);
  checkGeometry(a);
  for (const input of [-1, 1]) {
    a.inPitch = a.inRoll = a.inYaw = input;
    a.flaps = input > 0;
    a.syncControlSurfaces();
    checkAngles(a, input, Number(a.flaps));
  }
  a.spawn(pos, 0, false);
  checkAngles(a, 0, 0);
  if (spec.autoCombatFlaps) {
    a.speed = spec.cruiseSpeed * 0.8;
    a.inPitch = 1;
    a.syncControlSurfaces();
    checkAngles(a, 0, 0.6, 1);
    a.inPitch = 0;
    a.syncControlSurfaces();
    checkAngles(a, 0, 0);
    combatTested = true;
  }
  if (spec.id === 'p38') checkWingLoss(a);
  ctx.scene.remove(a.mesh);
}
assert.ok(combatTested);

for (const player of [false, true]) {
  const a = new Aircraft(2, specs.spitfire, player, 'Test');
  for (const ground of [true, false]) {
    a.spawn(pos, 0, ground);
    a.inPitch = a.inRoll = a.inYaw = 1;
    a.flaps = true;
    a.stepPhysics(1 / 60);
    const label = `player=${player}, ground=${ground}`;
    assert.equal(a.onGround, ground, label);
    assert.ok(a.ctrlPitch > 0 && a.ctrlPitch < 1, label);
    assert.ok(a.ctrlFlap > 0 && a.ctrlFlap < a.ctrlPitch, label);
    checkAngles(a, a.ctrlPitch, a.ctrlFlap);
    a.inPitch = a.inRoll = a.inYaw = 0;
    a.flaps = false;
    for (let i = 0; i < 240; i++) a.syncControlSurfaces(1 / 60);
    checkAngles(a, 0, 0);
  }
  ctx.scene.remove(a.mesh);
}
for (const spec of Object.values(specs)) {
  for (const options of [{ noseArt: 'raf_fin_flash' }, { emblem: 'sentai_stripes' },
                         { noseArt: 'raf_fin_flash', emblem: 'sentai_stripes' }]) {
    const { root, controlSurfaces } = ctx.buildAircraftMesh(spec, options);
    root.rotation.x = 0.25;
    for (const rudder of controlSurfaces.rudders) rudder.rotation.y = 0.46;
    root.updateMatrixWorld(true);
    const fins = controlSurfaces.rudders.length;
    let count = 0;
    root.traverse(mark => {
      if (!['raf_fin_flash', 'sentai_stripes'].includes(mark.name)) return;
      count++;
      const { position, uv } = mark.geometry.attributes;
      const inward = new THREE.Vector3(-Math.sign(mark.position.x), 0, 0)
        .transformDirection(mark.parent.matrixWorld);
      for (let i = 0; i < position.count; i++) {
        const corner = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mark.matrix);
        assert.equal(uv.getX(i) === 0, corner.z < mark.position.z, `${spec.id} orientation`);
        const ray = new THREE.Raycaster(mark.parent.localToWorld(corner), inward, 0, 0.002);
        assert.ok(ray.intersectObject(mark.parent, false).length, `${spec.id} ${mark.name} overhang`);
      }
    });
    assert.equal(count, (options.noseArt ? 2 * fins : 0) + (options.emblem && fins === 1 ? 2 : 0), spec.id);
  }
}
console.log(`PASS: control surfaces and fin markings on ${Object.keys(specs).length} aircraft, AI and player physics`);
