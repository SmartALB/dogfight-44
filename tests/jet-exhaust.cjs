'use strict';

const assert = require('node:assert/strict');
const { Aircraft, specs, THREE, ctx } = require('./aircraft-fixture.cjs');
const pos = new THREE.Vector3(0, 1500, 0);
const dt = 1 / 60;

function checkVisible(jet, visible) {
  for (const layer of [jet.core, jet.outer]) {
    assert.equal(layer.visible, visible, jet.key);
    if (visible) {
      assert.ok(layer.scale.z > 0 && layer.scale.z < 1.1, 'short WWII exhaust');
      assert.ok(layer.material.opacity > 0 && layer.material.opacity < 1);
    }
  }
}

let shared;
for (const id of ['he162', 'me262', 'meteor', 'ho229']) {
  const a = new Aircraft(1, specs[id], id === 'he162', 'Jet');
  const jets = a.jetPlumes;
  assert.deepEqual(Array.from(jets, j => j.key), id === 'he162' ? ['engine'] : ['engineL', 'engineR']);
  for (const jet of jets) {
    checkVisible(jet, false);
    const pod = jet.nozzle.parent;
    if (a.isTwin) {
      const wing = jet.key === 'engineL' ? 'wingL' : 'wingR';
      assert.ok(a.wingSides[wing].getObjectById(pod.id), `${id} pod on ${wing}`);
    }
    pod.geometry.computeBoundingBox();
    for (const layer of [jet.outer, jet.core]) {
      assert.equal(layer.parent, pod);
      assert.ok(Math.abs(layer.position.z - pod.geometry.boundingBox.max.z) < 1e-5, 'at outlet');
      assert.equal(layer.material.blending, THREE.AdditiveBlending);
      assert.equal(layer.material.depthWrite, false);
      assert.ok(layer.material.transparent && layer.material.map.isCanvasTexture);
      shared ??= layer;
      assert.equal(layer.geometry, shared.geometry);
      assert.equal(layer.material.map, shared.material.map);
      if (layer !== shared) assert.notEqual(layer.material, shared.material);
    }
  }

  const first = jets[0];
  a.spawn(pos, 0, true);
  const cold = first.nozzle.material.color.r;
  for (const jet of jets) checkVisible(jet, false);
  a.throttle = 0.05;
  a.stepPhysics(dt);
  assert.ok(first.nozzle.material.color.r > cold, 'running idle glow');
  checkVisible(first, false);

  a.spawn(pos, 0, false);
  let prev = [0, 0, 0, 0];
  for (const throttle of [0.4, 0.82, 1, a.spec.wepMult]) {
    a.effThrottle = throttle;
    a.syncJetExhaust(0);
    for (const jet of jets) checkVisible(jet, true);
    const layer = first.outer;
    const values = [layer.scale.x, layer.scale.z, layer.material.opacity, first.nozzle.material.color.r];
    assert.ok(values.every((v, i) => v > prev[i]), `${id} intensity at ${throttle}`);
    prev = values;
  }
  a.effThrottle = 1;
  a.wep = true;
  const lengths = new Set();
  for (let i = 0; i < 60; i++) {
    a.stepPhysics(dt);
    if (i === 0) assert.ok(a.effThrottle > 1 && a.effThrottle < a.spec.wepMult, 'WEP spool');
    lengths.add(first.outer.scale.z);
  }
  assert.ok(lengths.size > 45, 'animation during flight');
  a.effThrottle = 1;
  const opacity = new Set();
  for (let i = 0; i < 30; i++) {
    a.syncJetExhaust(dt);
    opacity.add(first.core.material.opacity);
  }
  assert.ok(opacity.size > 20 && Math.max(...opacity) < 1.16 * Math.min(...opacity), 'subtle flicker');

  for (const jet of jets) {
    a.spawn(pos, 0, false);
    const full = jet.outer.scale.z;
    a.damageEngine(jet.key, 40);
    assert.ok(jet.outer.scale.z < full, 'partial damage');
    a.damageEngine(jet.key, 60);
    checkVisible(jet, false);
    assert.equal(jet.nozzle.material.color.r, cold);
    for (const other of jets) if (other !== jet) checkVisible(other, true);
  }
  a.spawn(pos, 0, false);
  for (const jet of jets) checkVisible(jet, true);
  a.throttle = 0;
  for (let i = 0; i < 20; i++) a.stepPhysics(dt);
  assert.equal(a.engineRunning, false);
  for (const jet of jets) checkVisible(jet, false);
  ctx.scene.remove(a.mesh);
}
assert.equal(ctx.buildAircraftMesh(specs.p51).jetPlumes.length, 0);
console.log('PASS: jet exhaust geometry, sharing, idle, WEP, flicker, damage, shutdown and respawn');
