'use strict';

// Last scenario in combat-scenarios.cjs, in the same live Chromium page.
module.exports = function checkArena() {
  const check = (ok, label) => { if (!ok) throw Error(label); };
  const dt = 1 / 60;
  const el = id => document.getElementById(id);
  openHangar();
  el('opt-mode').value = 'practice';
  el('opt-mode').dispatchEvent(new Event('change'));
  el('opt-runway-start').checked = true;
  selectedSpecId = 'spitfire';
  startArena();
  check(playerPlane.onGround && getAirfieldAt(playerPlane.pos.x, playerPlane.pos.z) === AIRFIELDS[0],
    'practice home runway');
  check(AIRFIELDS.length === 4, 'expected four airfields');
  let flights = 0;
  for (const spec of Object.values(AIRCRAFT_SPECS)) {
    const p = new Aircraft(100, spec, false, 'Runway test');
    for (const af of AIRFIELDS) {
      const label = `${spec.id} at ${af.id}`;
      const offset = new THREE.Vector3(Math.sin(af.angle), 0, Math.cos(af.angle));
      const origin = new THREE.Vector3(af.x, af.y + 2, af.z);
      p.spawn(origin.clone().addScaledVector(offset, RUNWAY_START), af.angle, true);
      p.throttle = 1;
      p.inPitch = 0.3;
      for (let frame = 0; frame < 60 * 50 && p.alive && p.onGround; frame++) p.stepPhysics(dt);
      check(origin.clone().sub(p.pos).dot(offset) < RUNWAY_HALF - 150, `takeoff margin ${label}`);
      check(p.alive && !p.onGround && p.vel.y > 0 && getAirfieldAt(p.pos.x, p.pos.z) === af,
        `takeoff ${label}: speed=${p.speed}, position=${p.pos.toArray()}`);
      p.spawn(origin, af.angle);
      p.gearDown = true;
      p.gearProgress = 1;
      p.vel.copy(offset).multiplyScalar(-spec.stallSpeed * 1.25);
      p.vel.y = -4;
      p.speed = p.vel.length();
      p.stepPhysics(dt);
      check(p.alive && p.onGround && p.gearLocked && p.vel.y === 0, `touchdown ${label}`);
      flights++;
    }
    // Inside the soft boundary: no pull. Outside: inward correction on both axes.
    for (const radius of [11000, 12200]) {
      const start = new THREE.Vector3(radius * 0.6, 1800, -radius * 0.8);
      p.spawn(start, 0);
      p.stepPhysics(dt);
      const free = start.clone().addScaledVector(p.vel, dt);
      const pull = free.sub(p.pos);
      check(p.alive && (radius < 11500 ? pull.length() < 0.01 : pull.x > 0 && pull.z < 0),
        `map boundary ${spec.id}, r=${radius}`);
    }
    scene.remove(p.mesh);
  }

  openHangar();
  el('opt-runway-start').checked = false;
  startArena();
  const p = playerPlane;
  check(gameMode === 'practice' && !p.onGround && p.pos.y > 500, 'practice air start');
  check(planes.length === 7 && planes.slice(1).every(t => t.alive && isHostile(p, t)), 'six practice targets');

  // Inspect the actual heading-up radar drawing. A hostile diamond has four
  // corners, whereas an out-of-range pointer has three.
  check(RADAR_RANGE === 6000 && el('radar-range').textContent === '6 km', 'radar range');
  const target = planes[1];
  p.spawn(new THREE.Vector3(0, 900, 0), 0);
  for (const t of planes.slice(2)) t.alive = false;
  const vertices = [];
  const { moveTo, lineTo, beginPath, closePath } = radarCtx;
  let path;
  try {
    radarCtx.beginPath = function () { path = []; beginPath.call(this); };
    radarCtx.moveTo = radarCtx.lineTo = (x, y) => path.push([x, y]);
    radarCtx.closePath = function () { vertices.push(path); closePath.call(this); };
    for (const range of [3000, 5999, 6001]) {
      target.pos.set(range, 900, 0);
      vertices.length = 0;
      updateRadar();
      const contact = vertices[0];
      check(contact.length === (range > 6000 ? 3 : 4), `radar symbol at ${range}`);
      if (range === 3000) check(Math.abs(contact[0][0] - 144.5) < 0.1, 'radar half-range scale');
    }
  } finally {
    Object.assign(radarCtx, { moveTo, lineTo, beginPath, closePath });
  }

  const terrain = scene.getObjectByName('terrain');
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, -1, 0);
  const kill = p.kill;
  let cause;
  p.kill = function (by, reason, immediate) {
    cause = reason;
    return kill.call(this, by, reason, immediate);
  };
  try {
    for (const [x, z, water] of [[0, 0, true], [-1600, -6200, true], [1600, 6200, false], [-10500, 3500, false]]) {
      ray.ray.origin.set(x, 1000, z);
      const hit = ray.intersectObject(terrain, false)[0];
      check(hit && (hit.point.y === 0) === water, `unexpected surface at ${x}, ${z}`);
      p.spawn(new THREE.Vector3(x, hit.point.y + 1, z), 0);
      p.vel.set(0, -25, -80);
      cause = null;
      p.stepPhysics(dt);
      check(!p.alive && cause && (cause === L().causes.waterCrash) === water, `impact at ${x}, ${z}: ${cause}`);
    }
  } finally { p.kill = kill; }
  return { flights, aircraft: Object.keys(AIRCRAFT_SPECS).length };
};
