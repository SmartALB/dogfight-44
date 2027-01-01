'use strict';

/* ============================================================================
   6. PROJECTILES (WWII TRACER ROUNDS / LEUCHTSPURGESCHOSSE) & PARTICLES
   ============================================================================ */
const projectiles = [];
const tracerCoreGeoMG     = new THREE.BoxGeometry(0.14, 0.14, 11.0);
const tracerGlowGeoMG     = new THREE.BoxGeometry(0.46, 0.46, 17.5);
const tracerCoreGeoCannon = new THREE.BoxGeometry(0.24, 0.24, 15.5);
const tracerGlowGeoCannon = new THREE.BoxGeometry(0.78, 0.78, 24.0);

const tracerCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc, fog: false });
const tracerGlowMats = {
  allied_mg:     new THREE.MeshBasicMaterial({ color: 0xff8c28, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  axis_mg:       new THREE.MeshBasicMaterial({ color: 0xd8ff58, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  allied_cannon: new THREE.MeshBasicMaterial({ color: 0xff4a18, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  axis_cannon:   new THREE.MeshBasicMaterial({ color: 0xff2e14, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
};

function createTracerMesh(side, isCannon) {
  const g = new THREE.Group();
  const key = (side === 'allied' ? 'allied_' : 'axis_') + (isCannon ? 'cannon' : 'mg');
  const core = new THREE.Mesh(isCannon ? tracerCoreGeoCannon : tracerCoreGeoMG, tracerCoreMat);
  const glow = new THREE.Mesh(isCannon ? tracerGlowGeoCannon : tracerGlowGeoMG, tracerGlowMats[key]);
  g.add(core);
  g.add(glow);
  return g;
}

function fireProjectile(owner, isCannon, rounds) {
  const s = owner.spec;
  _fwd.set(0, 0, -1).applyQuaternion(owner.quat);
  _right.set(1, 0, 0).applyQuaternion(owner.quat);

  const stations = isCannon ? s.cannonOffsets : s.mgOffsets;
  const offsets = stations || (isCannon
    ? (s.id === 'bf109' || s.id === 'yak3' || s.id === 'p38' ? [0]
      : (s.id === 'me262' ? [-0.36, -0.14, 0.14, 0.36]
      : (s.id === 'la7' ? [-0.28, 0, 0.28]
      : (s.id === 'me410' || s.id === 'he162' ? [-0.28, 0.28]
      : (s.id === 'ta152' ? [-1.3, 0, 1.3]
      : (s.id === 'fw190' || s.id === 'hurricane' ? [-1.5, -2.8, 1.5, 2.8]
      : [-1.8, 1.8]))))))
    : (s.id === 'p47' ? [-3.4, -2.5, 2.5, 3.4]
      : (s.id === 'p51' || s.id === 'corsair' ? [-3.0, -2.2, 2.2, 3.0]
      : (s.id === 'spitfire' ? [-3.1, -2.1, 2.1, 3.1]
      : (s.id === 'p38' ? [-0.36, -0.14, 0.14, 0.36]
      : (s.id === 'bf109' || s.id === 'fw190' || s.id === 'yak3' || s.id === 'zero' || s.id === 'ki84' || s.id === 'me410' ? [-0.35, 0.35]
      : [-2.6, 2.6]))))));

  const conv = s.convergence || 360;
  const spread = isCannon ? (s.cannonSpread ?? 0.008) : (s.mgSpread ?? 0.014);
  const gravMult = isCannon ? (s.cannonGravity ?? 1.15) : (s.mgGravity ?? 1.0);

  const muzzle = isCannon ? s.cannonMuzzle : s.mgMuzzle;
  for (const off of stations && rounds < stations.length ? stations.slice(0, rounds) : offsets) {
    const pos = muzzle
      ? new THREE.Vector3(off, muzzle.y, muzzle.z).applyQuaternion(owner.quat).add(owner.pos)
      : owner.pos.clone().addScaledVector(_fwd, 3.6).addScaledVector(_right, off);
    // Aircraft-specific ballistic dispersion + wing gun convergence
    const dir = _fwd.clone();
    dir.addScaledVector(_right, -off / conv);
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.z += (Math.random() - 0.5) * spread;
    dir.normalize();

    const vel = dir.multiplyScalar(isCannon ? s.cannonSpeed : s.mgSpeed).add(owner.vel);
    launchRound(owner, pos, vel, isCannon, gravMult, isCannon ? s.cannonDmg : s.mgDmg);
  }
}

// Caliber-based aerodynamic drag (1/m), fuse/burnout lifetime (s), and kinetic
// damage floor. Explosive cannon shells keep most of their damage to self-destruct;
// rifle/heavy MG rounds decelerate and lose kinetic punch over distance.
function getWeaponBallistics(dmg, speed, isCannon) {
  if (!isCannon && dmg < 12) {
    if (dmg <= 4.5) return { drag: 0.0012, life: 1.25, minDmgScale: 0.28 }; // 7.62 / 7.7 / 7.92 mm
    return { drag: 0.00065, life: 1.75, minDmgScale: 0.42 };                // 12.7 / 13 mm
  }
  if (speed <= 580) return { drag: 0.00075, life: 1.65, minDmgScale: 0.9 }; // 30 mm MK 108
  if (speed >= 850 && dmg >= 34) return { drag: 0.00036, life: 2.15, minDmgScale: 0.9 }; // 23 mm WJa / 30 mm MK 103 / 37 mm NS-37
  return { drag: 0.0005, life: 1.95, minDmgScale: 0.85 };                   // 20 mm cannons
}

function ballisticFlightTime(dist, speed, drag = 0, maxTime = 2.35) {
  const spd = Math.max(120, speed);
  const t = drag > 0 ? (Math.exp(Math.min(2.5, drag * dist)) - 1) / (drag * spd) : dist / spd;
  return Math.min(maxTime, t);
}

function launchRound(owner, pos, vel, isCannon, gravMult, dmg, muzzleSpeed, shotType = isCannon) {
  if (gameMode === 'flight' && shotType !== null) {
    if (owner === playerPlane) flight.shot(pos, vel, shotType);
    else if (owner.localBot) arenaFlight.shot(pos, vel, shotType, owner);
  }
  const s = owner.spec;
  const refSpeed = muzzleSpeed || (isCannon ? s?.cannonSpeed : s?.mgSpeed) || vel.length();
  const bal = getWeaponBallistics(dmg, refSpeed, isCannon);
  const mesh = createTracerMesh(owner.side, isCannon);
  mesh.position.copy(pos);
  mesh.lookAt(pos.x + vel.x, pos.y + vel.y, pos.z + vel.z);
  scene.add(mesh);
  let tracerGrowth = 0;
  if (owner === playerPlane && s?.id === 'fw190d9' && !isCannon && inputOpts.cameraMode === 'cockpit') {
    // Match the A-8 flash height and reach without moving the Dora's rounds (#169).
    const offset = _v1.set(0, -s.mgMuzzle.y, -3.6 - s.mgMuzzle.z).applyQuaternion(owner.quat);
    spawnParticle(offset.add(pos), 'muzzle');
    // Show a short streak immediately, then extend it as the shot clears the nose.
    mesh.scale.z = 0.1;
    tracerGrowth = refSpeed / (tracerGlowGeoMG.parameters.depth / 2);
  } else spawnParticle(pos, 'muzzle');
  projectiles.push({ mesh, pos, vel, owner, side: owner.side, isCannon, gravMult, dmg, tracerGrowth,
    drag: bal.drag, initSpeed: Math.max(120, vel.length()), minDmgScale: bal.minDmgScale,
    life: bal.life, maxLife: bal.life, smokeCd: isCannon ? 0.035 : 0.09 });
}

const rearInv = new THREE.Quaternion(), rearRotation = new THREE.Quaternion();
const rearAxis = new THREE.Vector3(0, 0, 1), rearAim = new THREE.Vector3();
const rearLine = new THREE.Vector3(), rearAlly = new THREE.Vector3();

function inRearArc(gun, dir) {
  if (dir.z <= 0) return false;
  const yaw = Math.abs(Math.atan2(dir.x, dir.z)) * 180 / Math.PI;
  const pitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * 180 / Math.PI;
  // The dorsal guns cannot fire through the vertical stabilizer.
  return yaw <= gun.yaw && pitch >= gun.minPitch && pitch <= gun.maxPitch &&
    (gun.mounts.length === 2 || yaw > 5 || pitch > 14);
}

function updateRearGunner(p, dt) {
  const gun = p.spec.rearGun;
  p.rearFlash = Math.max(0, p.rearFlash - dt);
  if (p.onGround || gameMode === 'practice' || (!inputOpts.infiniteAmmo && !p.rearAmmo)) {
    p.rearTarget = null;
    p.rearScan = 0;
    return;
  }
  rearInv.copy(p.quat).invert();
  p.rearScan -= dt;
  p.rearDelay = Math.max(0, p.rearDelay - dt);
  if (p.rearScan <= 0) {
    p.rearScan = 0.15;
    let best = null, nearest = gun.range ** 2;
    for (const other of planes) {
      if (!other.alive || other.onGround || !isHostile(p, other)) continue;
      const d2 = p.pos.distanceToSquared(other.pos);
      if (d2 >= nearest || d2 < 25 ** 2) continue;
      rearAim.copy(other.pos).sub(p.pos).applyQuaternion(rearInv);
      if (!inRearArc(gun, rearAim)) continue;
      if (other.spec.radarStealth && !clearAircraftSight(p.pos, other.pos, Math.sqrt(d2))) continue;
      nearest = d2;
      best = other;
    }
    if (best !== p.rearTarget) {
      p.rearTarget = best;
      p.rearDelay = Math.max(p.rearDelay, 0.42);
      p.rearBurst = 0;
    }
  }
  const target = p.rearTarget;
  if (!target?.alive || target.onGround || !isHostile(p, target)) return;
  const distance = target.pos.distanceTo(p.pos);
  if (distance > gun.range || distance < 25) return;
  if (target.spec.radarStealth && !clearAircraftSight(p.pos, target.pos, distance)) return;
  rearAim.copy(target.pos).sub(p.pos).applyQuaternion(rearInv);
  if (!inRearArc(gun, rearAim)) return;
  const rearBal = getWeaponBallistics(gun.damage, gun.speed, false);
  computeIterativeLead(p, target, gun.speed, 1, 1, rearAim, rearBal.drag);
  rearLine.copy(rearAim).sub(p.pos).normalize();
  rearAim.copy(rearLine).applyQuaternion(rearInv);
  if (!inRearArc(gun, rearAim)) return;
  rearRotation.setFromUnitVectors(rearAxis, rearAim);
  let ready = false;
  for (const mount of p.rearMounts) {
    // Both remote mounts overlap astern, only the outboard gun bears off-axis.
    if (mount.position.x * rearAim.x < -0.07) continue;
    mount.quaternion.rotateTowards(rearRotation, dt * 2.1);
    if (mount.quaternion.angleTo(rearRotation) < 0.02) ready = true;
  }
  if (!ready || p.rearDelay > 0) return;
  if (gameMode === 'team' || gameMode === 'flight') {
    for (const ally of planes) {
      if (ally === p || !ally.alive || isHostile(p, ally)) continue;
      rearAlly.copy(ally.pos).sub(p.pos);
      const along = rearAlly.dot(rearLine);
      if (along <= 0 || along > distance + 25) continue;
      const t = along / gun.speed;
      rearAlly.addScaledVector(ally.vel, t).addScaledVector(p.vel, -t);
      if (rearAlly.addScaledVector(rearLine, -rearAlly.dot(rearLine)).lengthSq() < 22 ** 2) return;
    }
  }
  let shots = 0;
  for (const mount of p.rearMounts) {
    if (mount.position.x * rearAim.x < -0.07 || mount.quaternion.angleTo(rearRotation) >= 0.02) continue;
    if (!inputOpts.infiniteAmmo && !p.rearAmmo) break;
    const pos = mount.position.clone().applyQuaternion(p.quat).add(p.pos).addScaledVector(rearLine, 1.12);
    const dir = rearLine.clone();
    dir.x += (Math.random() - 0.5) * 0.045;
    dir.y += (Math.random() - 0.5) * 0.045;
    dir.z += (Math.random() - 0.5) * 0.045;
    const vel = dir.normalize().multiplyScalar(gun.speed).add(p.vel);
    launchRound(p, pos, vel, false, 1, gun.damage, gun.speed, 'rear');
    if (!inputOpts.infiniteAmmo) p.rearAmmo--;
    shots++;
  }
  p.rearFlash = 0.16;
  if (++p.rearBurst >= 8) {
    p.rearBurst = 0;
    p.rearDelay = 0.8;
  } else p.rearDelay = gun.interval;
  if (p.isPlayer) {
    p.shotsMG += shots;
    p.shotsSinceLastKill += shots;
    sound.playGun(false, gun.sound);
  } else if (playerPlane?.alive) {
    const dist = p.pos.distanceTo(playerPlane.pos);
    if (dist < 950) {
      rearAlly.copy(p.pos).sub(playerPlane.pos).normalize().applyQuaternion(rearInv.copy(playerPlane.quat).invert());
      sound.playDistantGun(false, gun.sound, dist, rearAlly.x);
    }
  }
}

function distSqPointToSegment(p, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  let t = abLenSq > 1e-6 ? (apx * abx + apy * aby + apz * abz) / abLenSq : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = a.x + abx * t - p.x;
  const cy = a.y + aby * t - p.y;
  const cz = a.z + abz * t - p.z;
  return cx * cx + cy * cy + cz * cz;
}

const _prevProjPos = new THREE.Vector3();
const _hitLocal = new THREE.Vector3();
const _hitInvQ = new THREE.Quaternion();

function classifyHitZone(tgt, hitPos) {
  _hitLocal.copy(hitPos).sub(tgt.pos);
  _hitInvQ.copy(tgt.quat).invert();
  _hitLocal.applyQuaternion(_hitInvQ); // local: -Z nose/engine, +Z tail, +-X wings, +Y cockpit
  const side = _hitLocal.x < 0 ? 'L' : 'R';
  if (tgt.spec?.flyingWing) {
    const span = Math.abs(_hitLocal.x);
    if (Math.abs(span - tgt.spec.jetSpacing) < 0.5 && _hitLocal.z < tgt.spec.jetOutletZ) return 'engine' + side;
    if (span > 1.35) return 'wing' + side;
    if (_hitLocal.y > 0.5 && Math.abs(_hitLocal.z + 1.84) < 1) return 'cockpit';
    return 'fuselage';
  }
  if (tgt.isTwin) {
    // Twins carry their engines in wing nacelles (about 2.3-2.6 m out); the nose holds guns.
    const span = Math.abs(_hitLocal.x);
    if (span > 1.6 && span < 3.6 && _hitLocal.z < 1.2) return 'engine' + side;
    if (span > 1.35) return 'wing' + side;
    if (_hitLocal.z < -1.1) return 'fuselage';
  }
  if (Math.abs(_hitLocal.x) > 1.35) return 'wing' + side;
  if (_hitLocal.z < -1.1) return 'engine';
  if (_hitLocal.z > 1.7) return 'tail';
  if (_hitLocal.y > 0.35 && Math.abs(_hitLocal.z) < 1.1) return 'cockpit';
  return 'fuselage';
}

function checkAircraftCollisions() {
  for (let i = 0; i < planes.length; i++) {
    const a = planes[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < planes.length; j++) {
      const b = planes[j];
      if (!b.alive) continue;
      const distSq = a.pos.distanceToSquared(b.pos);
      if (distSq < 76) { // ~8.7m wingspan/fuselage overlap
        const mid = _v1.copy(a.pos).add(b.pos).multiplyScalar(0.5);
        const relSpd = a.vel.distanceTo(b.vel);

        // Push aircraft apart to prevent double-triggering
        const sep = _v2.copy(a.pos).sub(b.pos);
        if (sep.lengthSq() < 0.01) sep.set(1, 0.2, 0);
        sep.normalize();
        a.pos.addScaledVector(sep, 5.5);
        b.pos.addScaledVector(sep, -5.5);

        for (let k = 0; k < 10; k++) spawnParticle(mid, k < 5 ? 'fire' : 'spark', true);

        if (relSpd > 58 || distSq < 28) {
          // Catastrophic mid-air collision (head-on or direct fuselage ram)
          const explodeA = relSpd > 110 || Math.random() < 0.5;
          const explodeB = relSpd > 110 || Math.random() < 0.5;
          a.kill(isHostile(b, a) ? b : null, `${L().causes.midair} ${b.callsign}`, explodeA, 'wing_loss');
          b.kill(isHostile(a, b) ? a : null, `${L().causes.midair} ${a.callsign}`, explodeB, 'wing_loss');
        } else {
          // Glancing wing-clip / low-speed graze: heavy wing damage + violent jolt!
          const dmgA = 140 + relSpd * 2.2;
          const dmgB = 140 + relSpd * 2.2;
          a.vel.addScaledVector(sep, 18);
          b.vel.addScaledVector(sep, -18);
          a.angVelR += (Math.random() < 0.5 ? -1 : 1) * 2.8;
          b.angVelR += (Math.random() < 0.5 ? -1 : 1) * 2.8;
          const zoneA = classifyHitZone(a, mid);
          const zoneB = classifyHitZone(b, mid);
          a.takeDamage(dmgA, isHostile(b, a) ? b : null, true, zoneA);
          b.takeDamage(dmgB, isHostile(a, b) ? a : null, true, zoneB);
          if (playerPlane) sound.playExplosion(mid.distanceTo(playerPlane.pos));
        }
        if (a.isPlayer) a.playCrashScream();
        if (b.isPlayer) b.playCrashScream();
      }
    }
  }
}

function projectileImpactDamage(p) {
  if (!(p.initSpeed > 0) || !(p.minDmgScale < 1)) return p.dmg;
  const vRatio = Math.min(1, p.vel.length() / p.initSpeed);
  return p.dmg * (p.minDmgScale + (1 - p.minDmgScale) * vRatio * vRatio);
}

function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.life -= dt;
    _prevProjPos.copy(p.pos);
    if (p.drag > 0) {
      const spd = p.vel.length();
      p.vel.multiplyScalar(1 / (1 + p.drag * spd * dt));
    }
    p.vel.y -= 9.81 * (p.gravMult || 1.0) * dt; // realistic weapon-specific ballistic drop!
    p.pos.addScaledVector(p.vel, dt);
    p.mesh.position.copy(p.pos);
    if (p.tracerGrowth) {
      p.mesh.scale.z = Math.min(1, p.mesh.scale.z + dt * p.tracerGrowth);
      if (p.mesh.scale.z === 1) p.tracerGrowth = 0;
    }
    // Align tracer streak along its curving ballistic trajectory
    p.mesh.lookAt(p.pos.x + p.vel.x, p.pos.y + p.vel.y, p.pos.z + p.vel.z);

    // Ballistic smoke trail (continuous on cannons, light trace on player MGs so you can visually walk shots onto target!)
    if (p.isCannon || (p.owner.isPlayer && (p.maxLife ? p.maxLife - p.life < 0.7 : p.life > 1.7))) {
      p.smokeCd -= dt;
      if (p.smokeCd <= 0) {
        p.smokeCd = p.isCannon ? 0.04 : 0.11;
        spawnParticle(p.pos, 'tracerSmoke');
      }
    }

    let hit = false;
    // Check hits on destructible ground Flak batteries (fast altitude pre-filter)
    if (!p.owner.isFlak && p.pos.y < 140 && typeof flakBatteries !== 'undefined') {
      for (let f = 0; f < flakBatteries.length; f++) {
        const fb = flakBatteries[f];
        if (!fb.alive || !canDamageFlak(p.owner, fb)) continue;
        if (gameMode === 'flight' && !p.owner.isPlayer && !p.owner.localBot) continue;
        if (distSqPointToSegment(fb.pos, _prevProjPos, p.pos) < 85) {
          damageFlakBattery(fb, projectileImpactDamage(p) * (p.isCannon ? 1.5 : 0.9), p.owner);
          spawnParticle(p.pos, p.isCannon ? 'fire' : 'spark');
          hit = true;
          break;
        }
      }
    }

    if (!hit && p.pos.y <= Math.max(0, getTerrainHeight(p.pos.x, p.pos.z))) {
      // Cannon ground-impact splash against nearby Flak emplacements
      if (p.isCannon && !p.owner.isFlak && typeof flakBatteries !== 'undefined') {
        for (let f = 0; f < flakBatteries.length; f++) {
          const fb = flakBatteries[f];
          if (!fb.alive || !canDamageFlak(p.owner, fb)) continue;
          if (gameMode === 'flight' && !p.owner.isPlayer && !p.owner.localBot) continue;
          if (fb.basePos.distanceToSquared(p.pos) < 225) { // ~15m splash radius
            damageFlakBattery(fb, p.dmg * 0.75, p.owner);
          }
        }
      }
      hit = true;
    } else if (!hit) {
      // Swept segment-to-sphere hit check (eliminates bullet tunneling at 800m/s)
      const aiHitRadSq = (typeof aiDifficulty !== 'undefined' && aiDifficulty === 'ace') ? 72 : 56;
      const hitRadSq = p.owner.isPlayer || gameMode === 'flight' ? 110 : aiHitRadSq;
      for (let j = 0; j < planes.length; j++) {
        const tgt = planes[j];
        if (!tgt.alive || tgt === p.owner) continue;
        const canHit = p.owner.isFlak ? canFlakHit(p.owner.side, tgt) :
          (inputOpts.friendlyFire && gameMode !== 'practice') || isHostile(p.owner, tgt);
        if (!canHit) continue;
        if (distSqPointToSegment(tgt.pos, _prevProjPos, p.pos) < hitRadSq) {
          const zone = classifyHitZone(tgt, p.pos);
          if (gameMode !== 'flight' || tgt.isPlayer || tgt.localBot) {
            if (gameMode === 'flight') flight.hit(zone, p.owner);
            const hpBefore = tgt.hp;
            tgt.takeDamage(projectileImpactDamage(p), p.owner, p.isCannon, zone, true);
            if (gameMode === 'flight') flight.damage(zone, hpBefore - Math.max(0, tgt.hp));
          }
          spawnParticle(p.pos, zone.startsWith('engine') || zone === 'cockpit' ? 'fire' : 'spark');
          hit = true;
          break;
        } else if (tgt.isPlayer && !p.whizzed && distSqPointToSegment(tgt.pos, _prevProjPos, p.pos) < 360) {
          p.whizzed = true;
          _right.set(1, 0, 0).applyQuaternion(tgt.quat);
          const pan = _v1.copy(p.pos).sub(tgt.pos).normalize().dot(_right);
          sound.playBulletWhiz(pan);
        }
      }
    }

    if (hit || p.life <= 0) {
      scene.remove(p.mesh);
      projectiles.splice(i, 1);
    }
  }
}

const particles = [];
const partGeo = new THREE.DodecahedronGeometry(1, 0);
const partMats = {
  smoke:       new THREE.MeshBasicMaterial({ color: 0x2a2d30, transparent: true, opacity: 0.55 }),
  flakSmoke:   new THREE.MeshBasicMaterial({ color: 0x141518, transparent: true, opacity: 0.78 }),
  tracerSmoke: new THREE.MeshBasicMaterial({ color: 0xdadce0, transparent: true, opacity: 0.28, depthWrite: false }),
  fire:        new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.85 }),
  spark:       new THREE.MeshBasicMaterial({ color: 0xffee88, transparent: true, opacity: 0.95 }),
  muzzle:      new THREE.MeshBasicMaterial({ color: 0xffd266, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
};

function spawnParticle(pos, type, burst = false) {
  if (particles.length > 300) return;
  const mesh = new THREE.Mesh(partGeo, partMats[type]);
  mesh.position.copy(pos);
  const scale = type === 'muzzle' ? 0.55
              : type === 'tracerSmoke' ? 0.55
              : type === 'spark' ? 0.65
              : type === 'flakSmoke' ? (burst ? 4.8 + Math.random() * 3.2 : 3.2 + Math.random() * 1.8)
              : (burst ? 2.5 + Math.random() * 4 : 1.3 + Math.random() * 1.4);
  mesh.scale.setScalar(scale);
  scene.add(mesh);
  const vel = (type === 'muzzle' || type === 'tracerSmoke')
    ? new THREE.Vector3(0, 0.8, 0)
    : type === 'flakSmoke'
      ? new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6 + 1.5, (Math.random() - 0.5) * 9)
      : new THREE.Vector3(
          (Math.random() - 0.5) * (burst ? 45 : 6),
          (Math.random() - 0.5) * (burst ? 45 : 6) + (type === 'smoke' ? 4 : 0),
          (Math.random() - 0.5) * (burst ? 45 : 6)
        );
  const life = type === 'muzzle' ? 0.045
             : type === 'tracerSmoke' ? 0.35
             : type === 'spark' ? 0.25
             : type === 'flakSmoke' ? 2.4
             : (burst ? 1.5 : 1.1);
  particles.push({ mesh, vel, life, maxLife: life, scale, grow: type === 'smoke' || type === 'flakSmoke' || type === 'fire' || type === 'tracerSmoke' });
}

const trailSegments = [];
const trailGeo = new THREE.BoxGeometry(1, 1, 1);
const _trailMid = new THREE.Vector3();

function spawnTrailSegment(pA, pB, type, intensity = 1.0) {
  const len = pA.distanceTo(pB);
  if (len < 0.4 || len > 180) return;
  if (trailSegments.length > 520) {
    const oldest = trailSegments.shift();
    scene.remove(oldest.mesh);
    oldest.mesh.material.dispose();
  }
  const isContrail = type === 'contrail';
  const baseOpacity = isContrail ? Math.min(0.62, 0.18 + intensity * 0.44) : Math.min(0.45, 0.15 + intensity * 0.30);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xf4f8ff,
    transparent: true,
    opacity: baseOpacity,
    depthWrite: false,
    fog: true
  });
  const mesh = new THREE.Mesh(trailGeo, mat);
  _trailMid.copy(pA).add(pB).multiplyScalar(0.5);
  mesh.position.copy(_trailMid);
  mesh.lookAt(pB);
  const startWidth = isContrail ? 1.25 : 0.26;
  mesh.scale.set(startWidth, startWidth, len * 1.08);
  scene.add(mesh);

  const life = isContrail ? 9.5 : 0.72;
  trailSegments.push({
    mesh,
    life,
    maxLife: life,
    baseOpacity,
    startWidth,
    endWidth: isContrail ? 8.5 : 1.15,
    len: len * 1.08
  });
}

function clearTrailSegments() {
  for (const s of trailSegments) {
    scene.remove(s.mesh);
    s.mesh.material.dispose();
  }
  trailSegments.length = 0;
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    if (p.grow) p.scale *= 1 + dt * 1.5;
    if (p.life <= 0) {
      scene.remove(p.mesh);
      particles.splice(i, 1);
    }
  }
  for (let i = trailSegments.length - 1; i >= 0; i--) {
    const s = trailSegments[i];
    s.life -= dt;
    if (s.life <= 0) {
      scene.remove(s.mesh);
      s.mesh.material.dispose();
      trailSegments.splice(i, 1);
    } else {
      const age = 1 - (s.life / s.maxLife);
      const w = s.startWidth + (s.endWidth - s.startWidth) * age;
      s.mesh.scale.set(w, w, s.len);
      s.mesh.material.opacity = s.baseOpacity * (1 - age) * (1 - age * 0.4);
    }
  }
}

/* ============================================================================
   6B. ACTIVE & DESTRUCTIBLE AIRFIELD AA FLAK (HEAVY AIRBURST + LIGHT TRACERS)
   ============================================================================ */
const flakShells = [];
const _flakLead = new THREE.Vector3();
const _flakMuzzle = new THREE.Vector3();
const _flakDir = new THREE.Vector3();
const FLAK_ZONES = ['fuselage', 'wingL', 'wingR', 'tail', 'engine'];

function clearFlakShells() {
  flakShells.length = 0;
}

const FLAK_NEUTRAL_ALERT_SECONDS = 3 * 60;

function isPlaneOnAirfield(plane) {
  if (!plane) return false;
  const onGround = plane.onGround ||
    (typeof groundSurfaceY === 'function' && plane.pos.y <= groundSurfaceY(plane.pos.x, plane.pos.z) + 3.5 && plane.speed < 25);
  return onGround && typeof getAirfieldAt === 'function' && !!getAirfieldAt(plane.pos.x, plane.pos.z);
}

function isAirfieldFlakAlert(airfieldIdOrName) {
  if (typeof flakBatteries === 'undefined') return false;
  return flakBatteries.some(fb =>
    fb.alive && (fb.airfieldId === airfieldIdOrName || fb.airfieldName === airfieldIdOrName) && fb.alertTimer > 0
  );
}

function alertAirfieldFlak(airfieldIdOrName, seconds = FLAK_NEUTRAL_ALERT_SECONDS) {
  if (typeof flakBatteries === 'undefined') return;
  for (const fb of flakBatteries) {
    if (fb.airfieldId === airfieldIdOrName || fb.airfieldName === airfieldIdOrName) {
      fb.alertTimer = Math.max(fb.alertTimer || 0, seconds);
    }
  }
}

function isFlakHostile(fbOrSide, plane) {
  if (!plane || !plane.alive) return false;
  if (gameMode === 'practice' || gameMode === 'ffa') return false;
  if (gameMode === 'flight') {
    if (isPlaneOnAirfield(plane)) return false;
    if (fbOrSide && typeof fbOrSide === 'object') {
      if ('alertTimer' in fbOrSide) return fbOrSide.alertTimer > 0;
      if ('id' in fbOrSide) return isAirfieldFlakAlert(fbOrSide.id);
    }
    return false;
  }
  const side = (fbOrSide && typeof fbOrSide === 'object') ? fbOrSide.side : fbOrSide;
  return plane.side !== side;
}

function canFlakHit(sideOrFb, plane) {
  if (gameMode === 'flight') {
    return !!plane && plane.alive && !isPlaneOnAirfield(plane);
  }
  return isFlakHostile(sideOrFb, plane) || (gameMode === 'team' && inputOpts.friendlyFire);
}

function canDamageFlak(owner, fb) {
  if (gameMode === 'ffa') return false;
  if (!owner || owner.isFlak) return false;
  if (gameMode === 'flight') return true;
  if (gameMode === 'practice') return owner.isPlayer;
  return owner.side !== fb.side;
}

// Sweep the gun through the aircraft's local frame over the last physics step.
// The pedestal and shield are a thick column; the barrel follows its live pose.
function checkFlakContact(plane, dt) {
  if (!plane.alive || !inputOpts.flakEnabled || typeof flakBatteries === 'undefined') {
    plane.flakContact = null;
    return false;
  }
  const travel = plane.vel.length() * dt;
  for (const fb of flakBatteries) {
    if (!fb.alive || plane.pos.distanceToSquared(fb.pos) > (20 + travel) ** 2) continue;
    const inv = plane.quat.clone().invert();
    const delta = plane.vel.clone().applyQuaternion(inv).multiplyScalar(dt);
    const ray = new THREE.Ray(new THREE.Vector3(), delta.clone().normalize());
    const box = new THREE.Box3(), hit = new THREE.Vector3();
    const crosses = (x, y, z, width, height, depth) => {
      box.min.set(x - width, y - height, z - depth);
      box.max.set(x + width, y + height, z + depth);
      return box.containsPoint(ray.origin) || (travel > 0 && ray.intersectBox(box, hit) &&
        ray.origin.distanceToSquared(hit) <= travel * travel);
    };
    let zone = null;
    const point = new THREE.Vector3();
    const test = radius => {
      ray.origin.copy(point).sub(plane.pos).applyQuaternion(inv);
      if (crosses(0, 0, 0, 0.9 + radius, 0.95 + radius, 3.8 + radius)) {
        zone = 'fuselage';
        return;
      }
      if (zone || !crosses(0, plane.wingY, plane.wingZ, plane.halfSpan + radius,
          0.4 + radius, 1.15 + radius)) return;
      zone = (box.containsPoint(ray.origin) ? ray.origin.x : hit.x) < 0 ? 'wingL' : 'wingR';
    };
    for (let y = 1; y <= 4 && zone !== 'fuselage'; y++) {
      point.copy(fb.basePos);
      point.y += y;
      test(y === 4 ? 1.25 : 1.65);
    }
    fb.barrelGroup.updateWorldMatrix(true, false);
    for (let i = 0; i <= 17 && zone !== 'fuselage'; i++) {
      point.set(0, 0, -i * 0.5).applyMatrix4(fb.barrelGroup.matrixWorld);
      test(0.32);
    }
    if (!zone) continue;
    if (zone !== 'fuselage' && plane.flakContact === fb) return false;
    plane.flakContact = fb;
    const direct = zone === 'fuselage';
    damageFlakBattery(fb, direct ? fb.hp : 75, plane, true);
    if (direct) {
      plane.kill(null, `${L().causes.flakCollision} · ${fb.airfieldName}`, true);
    } else {
      plane.takeDamage(70, null, true, zone);
    }
    if (!plane.alive) plane.playCrashScream();
    return !plane.alive;
  }
  plane.flakContact = null;
  return false;
}

const FLAK_RESPAWN_SECONDS = 4 * 60;

function syncFlakBattery(idx, hp, alertSeconds, attacker = null) {
  if (typeof flakBatteries === 'undefined' || idx < 0 || idx >= flakBatteries.length) return null;
  const fb = flakBatteries[idx];
  const clampedHp = Math.max(0, Math.min(fb.maxHp, hp));
  const clampedAlert = Math.max(0, Math.min(FLAK_NEUTRAL_ALERT_SECONDS, alertSeconds));
  if (clampedAlert > 0) alertAirfieldFlak(fb.airfieldId || fb.airfieldName, clampedAlert);
  if (fb.alive && clampedHp < fb.hp) {
    damageFlakBattery(fb, fb.hp - clampedHp, attacker, false, true);
  } else if (!fb.alive && clampedHp > 0) {
    resetFlakBattery(fb);
    fb.hp = clampedHp;
    fb.alertTimer = clampedAlert;
  }
  return fb;
}

function damageFlakBattery(fb, dmg, attacker, collision = false, fromNetwork = false) {
  if (!fb.alive) return;
  if (gameMode === 'flight') {
    alertAirfieldFlak(fb.airfieldId || fb.airfieldName, FLAK_NEUTRAL_ALERT_SECONDS);
  }
  fb.hp -= dmg;
  if (attacker && attacker.isPlayer && !collision && !fromNetwork) {
    practiceStats.hits++;
    if (gameMode === 'practice') updateScoreUI();
    sound.playHit(false);
    showHitMarker('flak');
  }
  if (fb.hp <= 0) {
    fb.alive = false;
    fb.respawnTimer = FLAK_RESPAWN_SECONDS;
    fb.hp = 0;
    fb.turretGroup.visible = false;
    fb.craterMesh.visible = true;
    fb.burnTime = 24.0;
    fb.smokeTimer = 0.05;
    for (let k = 0; k < 16; k++) spawnParticle(fb.pos, k < 8 ? 'fire' : 'smoke', true);
    if (playerPlane) sound.playExplosion(fb.pos.distanceTo(playerPlane.pos));
    if (attacker) {
      const sideCls = typeof displaySide === 'function' ? displaySide(attacker) : attacker.side;
      addKillFeed(`${attacker.callsign} 💥 ${fb.airfieldName} · ${L().flakDestroyed}`, sideCls);
      const hostileFlak = collision ? (gameMode === 'flight' || attacker.side !== fb.side) : canDamageFlak(attacker, fb);
      if (attacker.isPlayer && hostileFlak && typeof showKillBanner === 'function') {
        const dist = Math.round(attacker.pos.distanceTo(fb.pos));
        showKillBanner(L().killBannerFlak, fb.airfieldName, `${L().flakDestroyed} · ${dist} m`);
      }
      if (gameMode !== 'flight' && attacker.isPlayer && hostileFlak &&
          typeof triggerKillMine === 'function') {
        triggerKillMine(attacker, fb, 'flak-destroyed', 'flak');
        attacker.shotsSinceLastKill = 0;
      }
    }
  }
  if (gameMode === 'flight' && !fromNetwork && typeof flight !== 'undefined' && flight.flak) {
    flight.flak(fb);
  }
}

const FLAK_LIGHT_SPEED = 820;
const FLAK_LIGHT_DRAG = 0.00062;
const FLAK_LIGHT_LIFE = 2.0;
const FLAK_HEAVY_SPEED = 820;
const FLAK_HEAVY_DRAG = 0.00032;

function fireFlakTracer(fb, targetPos) {
  const dir = _flakDir.copy(targetPos).sub(_flakMuzzle).normalize();
  const spread = 0.042;
  dir.x += (Math.random() - 0.5) * spread;
  dir.y += (Math.random() - 0.5) * spread;
  dir.z += (Math.random() - 0.5) * spread;
  dir.normalize();

  const mesh = createTracerMesh(fb.side, false);
  const pos = _flakMuzzle.clone();
  const vel = dir.clone().multiplyScalar(FLAK_LIGHT_SPEED);
  mesh.position.copy(pos);
  mesh.lookAt(pos.x + vel.x, pos.y + vel.y, pos.z + vel.z);
  scene.add(mesh);
  spawnParticle(pos, 'muzzle');

  const flakOwner = {
    isFlak: true,
    isPlayer: false,
    side: fb.side,
    fb,
    callsign: `${fb.airfieldName} ${L().flakLabel}`
  };
  projectiles.push({
    mesh, pos, vel,
    owner: flakOwner,
    side: fb.side,
    isCannon: false,
    gravMult: 0.75,
    drag: FLAK_LIGHT_DRAG,
    initSpeed: FLAK_LIGHT_SPEED,
    minDmgScale: 0.85,
    dmg: 11,
    life: FLAK_LIGHT_LIFE,
    maxLife: FLAK_LIGHT_LIFE,
    smokeCd: 0.08
  });

  if (playerPlane) {
    const d = pos.distanceTo(playerPlane.pos);
    if (d < 950) {
      _right.set(1, 0, 0).applyQuaternion(playerPlane.quat);
      const pan = _v1.copy(pos).sub(playerPlane.pos).normalize().dot(_right);
      sound.playDistantGun(true, fb.side === 'allied' ? 'hurricane' : 'fw190', d, pan);
    }
  }
}

function updateFlak(dt) {
  if (!inputOpts.flakEnabled || typeof flakBatteries === 'undefined') return;

  // 1. Advance active heavy flak airburst shells
  for (let i = flakShells.length - 1; i >= 0; i--) {
    const sh = flakShells[i];
    sh.timeLeft -= dt;
    if (sh.timeLeft <= 0) {
      // Detonate timed airburst
      const bp = sh.targetPos;
      for (let k = 0; k < 3; k++) spawnParticle(bp, 'flakSmoke', k === 0);
      spawnParticle(bp, 'fire', false);

      if (playerPlane && playerPlane.alive) {
        const dPlayer = bp.distanceTo(playerPlane.pos);
        if (dPlayer < 1300) {
          _right.set(1, 0, 0).applyQuaternion(playerPlane.quat);
          const pan = _v1.copy(bp).sub(playerPlane.pos).normalize().dot(_right);
          sound.playFlakBurst(dPlayer, pan);
        }
        // Concussive buffeting jolt on near-miss
        if (dPlayer < 95) {
          const shock = (1 - dPlayer / 95) * 0.65;
          playerPlane.angVelR += (Math.random() - 0.5) * shock * 2.2;
          playerPlane.angVelP += (Math.random() - 0.5) * shock * 1.1;
        }
      }

      // Shrapnel splash damage to aircraft within 48m (includes friendlies if Friendly Fire is enabled)
      const flakOwner = {
        isFlak: true,
        isPlayer: false,
        side: sh.side,
        callsign: sh.callsign
      };
      for (let j = 0; j < planes.length; j++) {
        const tgt = planes[j];
        if (!tgt.alive) continue;
        if (gameMode === 'flight' && !tgt.isPlayer && !tgt.localBot) continue;
        if (!canFlakHit(sh.side, tgt)) continue;
        const d = bp.distanceTo(tgt.pos);
        if (d < 48) {
          const falloff = 1 - (d / 48);
          const dmg = 10 + falloff * 32;
          const zone = FLAK_ZONES[Math.floor(Math.random() * FLAK_ZONES.length)];
          tgt.takeDamage(dmg, flakOwner, true, zone, true);
          spawnParticle(tgt.pos, 'spark');
        }
      }
      flakShells.splice(i, 1);
    }
  }

  // 2. Update each ground Flak emplacement (destroyed smoke, targeting, firing)
  for (let i = 0; i < flakBatteries.length; i++) {
    const fb = flakBatteries[i];
    if (fb.alertTimer > 0) fb.alertTimer = Math.max(0, fb.alertTimer - dt);
    if (!fb.alive) {
      fb.respawnTimer -= dt;
      if (fb.respawnTimer <= 0) {
        resetFlakBattery(fb);
        continue;
      }
      if (fb.burnTime > 0) {
        fb.burnTime -= dt;
        fb.smokeTimer -= dt;
        if (fb.smokeTimer <= 0) {
          fb.smokeTimer = 0.28 + Math.random() * 0.25;
          spawnParticle(fb.pos, 'smoke', false);
        }
      }
      continue;
    }

    if (gameMode === 'practice') continue;
    if (gameMode === 'flight' && !(fb.alertTimer > 0)) continue;

    // Acquire closest hostile plane within horizontal 2400m & altitude 4600m
    let bestTgt = null;
    let bestDistSq = 2400 * 2400;
    for (let j = 0; j < planes.length; j++) {
      const pl = planes[j];
      if (!isFlakHostile(fb, pl)) continue;
      if (pl.pos.y > 4600 || pl.pos.y < fb.basePos.y + 15) continue;
      const dx = pl.pos.x - fb.pos.x;
      const dz = pl.pos.z - fb.pos.z;
      const hSq = dx * dx + dz * dz;
      if (hSq < bestDistSq) {
        if (pl.spec?.radarStealth && !clearAircraftSight(fb.pos, pl.pos, fb.pos.distanceTo(pl.pos))) continue;
        bestDistSq = hSq;
        bestTgt = pl;
      }
    }
    if (!bestTgt) continue;

    const dist = fb.pos.distanceTo(bestTgt.pos);
    const tFlight = Math.max(0.25, ballisticFlightTime(dist, FLAK_HEAVY_SPEED, FLAK_HEAVY_DRAG, 3.8));
    _flakLead.copy(bestTgt.pos).addScaledVector(bestTgt.vel, tFlight);

    // Aim 3D turret yaw & barrel elevation toward lead point
    const dx = _flakLead.x - fb.pos.x;
    const dy = _flakLead.y - fb.pos.y;
    const dz = _flakLead.z - fb.pos.z;
    const horiz = Math.max(1, Math.hypot(dx, dz));
    const targetYaw = Math.atan2(-dx, -dz);
    const targetPitch = Math.max(0.08, Math.min(1.38, Math.atan2(dy, horiz)));

    // Smooth angular tracking
    let yawDiff = targetYaw - fb.turretGroup.rotation.y;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    fb.turretGroup.rotation.y += yawDiff * Math.min(1, dt * 3.5);
    fb.barrelGroup.rotation.x += (targetPitch - fb.barrelGroup.rotation.x) * Math.min(1, dt * 3.5);

    // Approximate barrel tip in world space
    const curYaw = fb.turretGroup.rotation.y;
    const curPitch = fb.barrelGroup.rotation.x;
    const cp = Math.cos(curPitch);
    _flakMuzzle.set(
      fb.pos.x - Math.sin(curYaw) * cp * 7.5,
      fb.pos.y + 1.0 + Math.sin(curPitch) * 7.5,
      fb.pos.z - Math.cos(curYaw) * cp * 7.5
    );

    // Heavy 88mm/90mm timed airburst fire (260m .. 2350m, >160m AGL; low skimmers handled by light AA)
    fb.cooldown -= dt;
    if (fb.cooldown <= 0 && dist > 260 && dist < 2350 && bestTgt.pos.y > fb.basePos.y + 160) {
      fb.cooldown = 2.6 + Math.random() * 2.2;
      // Dispersion increases with distance & target speed
      const spread = 32 + (dist / 2350) * 58 + (bestTgt.speed > 130 ? 18 : 0);
      const burstPos = _flakLead.clone();
      burstPos.x += (Math.random() - 0.5) * spread * 2;
      burstPos.y = Math.max(fb.basePos.y + 30, burstPos.y + (Math.random() - 0.5) * spread * 1.2);
      burstPos.z += (Math.random() - 0.5) * spread * 2;

      spawnParticle(_flakMuzzle, 'muzzle');
      flakShells.push({
        targetPos: burstPos,
        timeLeft: tFlight,
        side: fb.side,
        callsign: `${fb.airfieldName} ${L().flakLabel}`
      });
    }

    // Light 20/40mm rapid AA tracer bursts against low-flying aircraft (<1150m dist, <1100m alt)
    fb.lightCd -= dt;
    if (fb.lightCd <= 0 && dist < 1150 && bestTgt.pos.y < 1100) {
      if (fb.burstLeft <= 0) fb.burstLeft = 3;
      const tLight = ballisticFlightTime(dist, FLAK_LIGHT_SPEED, FLAK_LIGHT_DRAG, FLAK_LIGHT_LIFE);
      _flakLead.copy(bestTgt.pos).addScaledVector(bestTgt.vel, tLight);
      _flakLead.y += 0.5 * 9.81 * 0.75 * tLight * tLight;
      fireFlakTracer(fb, _flakLead);
      fb.burstLeft--;
      fb.lightCd = fb.burstLeft > 0 ? 0.14 : (1.5 + Math.random() * 1.1);
    }
  }
}
