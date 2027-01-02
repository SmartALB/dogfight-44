'use strict';

const assert = require('node:assert/strict');
const { Aircraft, specs, THREE, ctx } = require('./aircraft-fixture.cjs');
const fits = {};
const near = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-6, `${label}: ${a} != ${b}`);

for (const spec of Object.values(specs)) {
  const plane = new Aircraft(1, spec, true, 'Pilot');
  const { group, eyeY, eyeZ, halfWidth, dashTex } = plane.cockpit;
  const id = spec.id;
  fits[id] = { eyeY, eyeZ, halfWidth };
  plane.mesh.updateMatrixWorld(true);
  const eye = new THREE.Vector3(0, eyeY, eyeZ);
  const head = plane.canopyMesh.children.find(m => m.geometry?.parameters?.radius === 0.17);
  near(head.position.z, eyeZ, `${id} seat`);
  assert.ok(eyeY > head.position.y && eyeY < head.position.y + 0.17, `${id} eye inside pilot head`);

  const reticle = group.getObjectByProperty('renderOrder', 20);
  const center = reticle.getWorldPosition(new THREE.Vector3()).sub(eye);
  near(center.x, 0, `${id} horizontal alignment`);
  near(center.y, 0, `${id} vertical alignment`);
  near(center.z, -0.85, `${id} sight distance`);
  const scale = reticle.getWorldScale(new THREE.Vector3());
  near(scale.x, scale.y, `${id} circular sight`);
  const dash = group.getObjectByProperty('renderOrder', 10);
  assert.equal(dash.material.map, dashTex);
  dash.getWorldScale(scale);
  near(scale.x, scale.y, `${id} instrument proportions`);
  const coaming = group.getObjectByProperty('renderOrder', 11);
  near(coaming.getWorldScale(scale).x * 0.51, halfWidth, `${id} coaming fit`);
  if (id === 'ho229') {
    // Both rows must fit beneath the sight in the normal 68° cockpit view.
    const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.15, 42000);
    camera.position.copy(eye);
    camera.updateMatrixWorld();
    const corners = dash.geometry.attributes.position;
    for (let i = 0; i < corners.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(corners, i).applyMatrix4(dash.matrixWorld).project(camera);
      assert.ok(Math.abs(p.x) < 0.45 && p.y < -0.17 && p.y > -0.94, `Ho 229 gauge panel: ${p.toArray()}`);
    }
  }

  // Neither the nose nor a dorsal intake may block a straight-ahead shot.
  const ray = new THREE.Raycaster(eye, new THREE.Vector3(0, 0, -1), 0.01, 10);
  const exterior = plane.mesh.children.filter(m =>
    m !== group && m !== plane.canopyMesh && m !== plane.propGroup);
  assert.ok(!ray.intersectObjects(exterior, true).some(h => !h.object.material.transparent),
    `${id} unobstructed forward view`);
  ctx.scene.remove(plane.mesh);
}

for (const id of ['corsair', 'mig3']) assert.ok(fits[id].eyeZ > 0.8, `${id} aft seat`);
for (const id of ['he162', 'hs129', 'beaufighter', 'me410', 'mosquito'])
  assert.ok(fits[id].eyeZ < -1.4, `${id} forward seat`);
assert.ok(fits.bf109.halfWidth < fits.spitfire.halfWidth);
assert.ok(fits.spitfire.halfWidth < fits.p47.halfWidth);
assert.ok(fits.p47.halfWidth < fits.mosquito.halfWidth);
console.log(`PASS: cockpit fit, pilot eye and clear sight line for ${Object.keys(fits).length} aircraft (#93)`);
