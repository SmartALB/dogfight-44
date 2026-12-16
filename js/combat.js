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

function fireProjectile(owner, isCannon) {
  const s = owner.spec;
  _fwd.set(0, 0, -1).applyQuaternion(owner.quat);
  _right.set(1, 0, 0).applyQuaternion(owner.quat);

  const offsets = isCannon
    ? (s.id === 'bf109' || s.id === 'yak3' || s.id === 'p38' ? [0] : (s.id === 'me262' || s.id === 'me410' || s.id === 'la7' || s.id === 'he162' ? [-0.28, 0.28] : (s.id === 'ta152' ? [-1.3, 0, 1.3] : (s.id === 'fw190' || s.id === 'hurricane' ? [-1.5, -2.8, 1.5, 2.8] : [-1.8, 1.8]))))
    : (s.id === 'p47' ? [-3.4, -2.5, 2.5, 3.4] : (s.id === 'spitfire' ? [-3.1, -2.1, 2.1, 3.1] : (s.id === 'p38' ? [-0.36, -0.14, 0.14, 0.36] : (s.id === 'bf109' || s.id === 'fw190' || s.id === 'yak3' || s.id === 'zero' || s.id === 'ki84' || s.id === 'me410' ? [-0.35, 0.35] : [-2.6, 2.6]))));

  const conv = s.convergence || 360;
  const spread = isCannon ? (s.cannonSpread ?? 0.008) : (s.mgSpread ?? 0.014);
  const gravMult = isCannon ? (s.cannonGravity ?? 1.15) : (s.mgGravity ?? 1.0);

  for (const off of offsets) {
    const mesh = createTracerMesh(owner.side, isCannon);
    const pos = owner.pos.clone().addScaledVector(_fwd, 3.6).addScaledVector(_right, off);
    // Aircraft-specific ballistic dispersion + wing gun convergence
    const dir = _fwd.clone();
    dir.addScaledVector(_right, -off / conv);
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.z += (Math.random() - 0.5) * spread;
    dir.normalize();

    const vel = dir.multiplyScalar(isCannon ? s.cannonSpeed : s.mgSpeed).add(owner.vel);
    mesh.position.copy(pos);
    mesh.lookAt(pos.x + vel.x, pos.y + vel.y, pos.z + vel.z);
    scene.add(mesh);

    // Muzzle flash
    spawnParticle(pos, 'muzzle');

    projectiles.push({
      mesh, pos, vel, owner,
      side: owner.side,
      isCannon,
      gravMult,
      dmg: isCannon ? s.cannonDmg : s.mgDmg,
      life: 2.4,
      smokeCd: isCannon ? 0.035 : 0.09
    });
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
  if (Math.abs(_hitLocal.x) > 1.35) return _hitLocal.x < 0 ? 'wingL' : 'wingR';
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
      }
    }
  }
}

function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.life -= dt;
    _prevProjPos.copy(p.pos);
    p.vel.y -= 9.81 * (p.gravMult || 1.0) * dt; // realistic weapon-specific ballistic drop!
    p.pos.addScaledVector(p.vel, dt);
    p.mesh.position.copy(p.pos);
    // Align tracer streak along its curving ballistic trajectory
    p.mesh.lookAt(p.pos.x + p.vel.x, p.pos.y + p.vel.y, p.pos.z + p.vel.z);

    // Ballistic smoke trail (continuous on cannons, light trace on player MGs so you can visually walk shots onto target!)
    if (p.isCannon || (p.owner.isPlayer && p.life > 1.7)) {
      p.smokeCd -= dt;
      if (p.smokeCd <= 0) {
        p.smokeCd = p.isCannon ? 0.04 : 0.11;
        spawnParticle(p.pos, 'tracerSmoke');
      }
    }

    let hit = false;
    if (p.pos.y <= Math.max(0, getTerrainHeight(p.pos.x, p.pos.z))) {
      hit = true;
    } else {
      // Swept segment-to-sphere hit check (eliminates bullet tunneling at 800m/s)
      const hitRadSq = p.owner.isPlayer ? 110 : 56; // ~10.5m wingspan hitbox for player, ~7.5m for AI
      for (let j = 0; j < planes.length; j++) {
        const tgt = planes[j];
        if (!tgt.alive || !isHostile(p.owner, tgt)) continue;
        if (distSqPointToSegment(tgt.pos, _prevProjPos, p.pos) < hitRadSq) {
          const zone = classifyHitZone(tgt, p.pos);
          tgt.takeDamage(p.dmg, p.owner, p.isCannon, zone);
          spawnParticle(p.pos, zone === 'engine' || zone === 'cockpit' ? 'fire' : 'spark');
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
  tracerSmoke: new THREE.MeshBasicMaterial({ color: 0xdadce0, transparent: true, opacity: 0.28, depthWrite: false }),
  fire:        new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.85 }),
  spark:       new THREE.MeshBasicMaterial({ color: 0xffee88, transparent: true, opacity: 0.95 }),
  muzzle:      new THREE.MeshBasicMaterial({ color: 0xffd266, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
};

function spawnParticle(pos, type, burst = false) {
  if (particles.length > 260) return;
  const mesh = new THREE.Mesh(partGeo, partMats[type]);
  mesh.position.copy(pos);
  const scale = type === 'muzzle' ? 0.55
              : type === 'tracerSmoke' ? 0.55
              : type === 'spark' ? 0.65
              : (burst ? 2.5 + Math.random() * 4 : 1.3 + Math.random() * 1.4);
  mesh.scale.setScalar(scale);
  scene.add(mesh);
  const vel = (type === 'muzzle' || type === 'tracerSmoke')
    ? new THREE.Vector3(0, 0.8, 0)
    : new THREE.Vector3(
        (Math.random() - 0.5) * (burst ? 45 : 6),
        (Math.random() - 0.5) * (burst ? 45 : 6) + (type === 'smoke' ? 4 : 0),
        (Math.random() - 0.5) * (burst ? 45 : 6)
      );
  const life = type === 'muzzle' ? 0.045
             : type === 'tracerSmoke' ? 0.35
             : type === 'spark' ? 0.25
             : (burst ? 1.5 : 1.1);
  particles.push({ mesh, vel, life, maxLife: life, grow: type === 'smoke' || type === 'fire' || type === 'tracerSmoke' });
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
    if (p.grow) p.mesh.scale.multiplyScalar(1 + dt * 1.5);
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
