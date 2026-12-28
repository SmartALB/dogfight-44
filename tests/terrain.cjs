'use strict';

// Executed in the browser by hangar.cjs against the actual rendered geometry.
module.exports = function checkTerrain() {
  const terrain = scene.getObjectByName('terrain');
  const geo = terrain.geometry;
  const { position, normal, uv, color } = geo.attributes;
  for (const attr of [normal, uv, color]) {
    if (attr.count !== position.count) throw Error(`Incomplete terrain attribute: ${attr.count}/${position.count}`);
  }
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    n.fromBufferAttribute(normal, i);
    if (!(n.y > 0 && Math.abs(n.lengthSq() - 1) < 0.001)) throw Error(`Invalid terrain normal ${i}`);
  }
  const [land, water] = geo.groups;
  if (!land.count || !water.count || land.start !== 0 || water.start !== land.count ||
      water.start + water.count !== geo.index.count) throw Error('Incomplete land/water geometry');
  for (let i = water.start; i < geo.index.count; i++) {
    if (position.getY(geo.index.getX(i)) !== 0) throw Error(`Water above or below sea level at index ${i}`);
  }

  // Raycast the displayed triangles, not the continuous physics heightmap.
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, -1, 0);
  function dry(x, z, label) {
    ray.ray.origin.set(x, 1000, z);
    const hit = ray.intersectObject(terrain, false)[0];
    if (!hit || hit.face.materialIndex !== land.materialIndex || !(hit.point.y > 0))
      throw Error(`${label} not on land at ${x}, ${z}`);
    return hit.point.y;
  }
  let buildings = 0, bridges = 0;
  scene.traverse(obj => {
    const building = obj.name === 'village-building';
    if (!building && obj.name !== 'bridge-deck') return;
    if (building) buildings++; else bridges++;
    const { width, height, depth } = obj.geometry.parameters;
    for (const x of [-width / 2, width / 2]) {
      for (const z of [-depth / 2, depth / 2]) {
        const p = obj.localToWorld(new THREE.Vector3(x, -height / 2, z));
        if (dry(p.x, p.z, obj.name) < p.y - 0.01) throw Error(`Floating ${obj.name} at ${p.x}, ${p.z}`);
      }
    }
  });
  if (buildings < 120 || !bridges) throw Error(`Missing scenery: ${buildings} buildings, ${bridges} bridges`);
  for (const id of ['bitcoin', 'nostr', 'madeira']) {
    const flag = easterEggFlags.find(f => f.id === id);
    if (!flag) throw Error(`Missing flag: ${id}`);
    dry(flag.x, flag.z, id);
  }
  for (const af of AIRFIELDS) {
    if (Math.abs(dry(af.x, af.z, af.id) - af.y) > 0.1) throw Error(`Runway height mismatch: ${af.id}`);
  }
  // Only terrain and fixed lights: no random trees, clouds or traffic in the reference.
  const view = new THREE.Scene();
  view.add(terrain.clone(), hemiLight.clone(), sunLight.clone());
  view.background = scene.background;
  view.fog = scene.fog;
  const cam = new THREE.PerspectiveCamera(68, 16 / 9, 0.15, 42000);
  const image = document.createElement('canvas');
  image.width = 320; image.height = 180;
  const ctx = image.getContext('2d', { willReadFrequently: true });
  // 16 x 9 reference masks from the verified shoreline. Allow small differences
  // in antialiasing and colour rounding between GPU drivers.
  const views = [
    [243, [
      '................', '................', '................',
      '................', '...WWWW.........', 'WWW...........WW',
      '................', '................', '................'
    ]],
    [1400, [
      '................', '.........W.....W', 'W...............',
      '.....WWW........', '....WWWW........', '..WWWWW...W.....',
      '.WWWWW.....W....', '.WWWW......WWWWW', '..W.........WWWW'
    ]]
  ];
  for (const [height, reference] of views) {
    cam.position.set(-600, height, 2100);
    cam.lookAt(-200, 0, 350);
    renderer.render(view, cam);
    ctx.drawImage(renderer.domElement, 0, 0, 320, 180);
    const pixels = ctx.getImageData(0, 0, 320, 180).data;
    const waterPixels = Array(16 * 9).fill(0);
    let black = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      if (Math.max(r, g, b) < 12) black++;
      if (r < 140 && b > r + 55 && b > g + 15) {
        const pixel = i / 4;
        waterPixels[Math.floor(pixel / (320 * 20)) * 16 + Math.floor(pixel % 320 / 20)]++;
      }
    }
    if (black > 20) throw Error(`${black} black terrain pixels at altitude ${height}`);
    const mask = waterPixels.map(count => count > 200 ? 'W' : '.');
    const expected = reference.join('');
    if (mask.filter((cell, i) => cell !== expected[i]).length > 4)
      throw Error(`Shoreline changed at ${height} m: ${mask.join('').match(/.{16}/g).join('/')}`);
  }
  return { vertices: position.count, buildings, bridges, flags: easterEggFlags.length, airfields: AIRFIELDS.length, views: views.length };
};
