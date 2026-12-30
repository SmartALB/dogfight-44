'use strict';

// Run in the browser, after combat scenarios. GPU resources are allocated on
// render, not at construction, so look down on the entire FFA formation.
module.exports = async function checkAircraftResources() {
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const view = new THREE.PerspectiveCamera(70, 16 / 9, 0.2, 42000);
  view.position.set(0, 8000, 200);
  view.lookAt(0, 0, 0);
  const size = renderer.getSize(new THREE.Vector2());
  const markings = createBattleMarkings;
  const random = Math.random;
  const protectedAssets = new Set();
  const unexpected = e => { throw Error('Disposed shared asset: ' + e.target.type); };
  const protect = asset => {
    protectedAssets.add(asset);
    asset.addEventListener('dispose', unexpected);
  };
  try {
    openHangar();
    document.getElementById('opt-mode').value = 'ffa';
    document.getElementById('opt-bots').value = '6';
    document.getElementById('opt-runway-start').checked = false;
    selectedSpecId = 'spitfire';
    renderer.setSize(320, 180, false);
    // Keep variation in cosmetic caches out of the comparison.
    createBattleMarkings = (mode, preset, player) => markings(mode, preset, player, () => 0.25);
    protect(getAircraftSkinTexture(AIRCRAFT_SPECS.spitfire));
    protect(getPropBlurMaterial().map);
    let baseline;
    let released = 0;
    for (let i = 0; i <= 20; i++) {
      let seed = 12345;
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
      await startArena();
      check(planes.length === 12 && gameMode === 'ffa', 'FFA did not start');
      check(released === i, `Expected ${i} dashboard releases, got ${released}`);
      playerPlane.cockpit.dashTex.addEventListener('dispose', () => released++);
      renderer.render(scene, view);
      const { geometries, textures } = renderer.info.memory;
      if (!baseline) baseline = { geometries, textures };
      check(geometries <= baseline.geometries + 10 && textures <= baseline.textures + 2,
        `Restart ${i}: ${geometries} geometries / ${textures} textures; baseline ${JSON.stringify(baseline)}`);
    }

    // A wing is temporarily a child of the scene, not of its aircraft.
    const plane = planes[1];
    plane.breakWing('wingL', null);
    const panel = plane.debris.panel;
    const scar = panel.scars[0];
    protect(scar.material);
    let freed = 0;
    scar.geometry.addEventListener('dispose', () => freed++);
    await startArena();
    check(panel.parent !== scene && freed === 1, 'Detached wing resources not released exactly once');

    // Assets shared between the hangar and the arena must survive replacement.
    const jet = buildAircraftMesh(AIRCRAFT_SPECS.me262);
    for (const asset of Object.values(getJetExhaustAssets())) protect(asset);
    disposeAircraftModel(jet.root);
    const twin = buildAircraftMesh(AIRCRAFT_SPECS.me410);
    protect(hornisseGlassGeometry);
    protect(hornisseFrameGeometry);
    disposeAircraftModel(twin.root);
    return baseline;
  } finally {
    for (const asset of protectedAssets) asset.removeEventListener('dispose', unexpected);
    createBattleMarkings = markings;
    Math.random = random;
    renderer.setSize(size.x, size.y, false);
  }
};
