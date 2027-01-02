'use strict';

/* ============================================================================
   5. AIRCRAFT ENTITY & SIMULATION FLIGHT MODEL
   ============================================================================ */
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _qStep = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

const RUNWAY_DRAG_SCALE = 0.18;
// Compress the powered start and roll to 2/3 duration and distance at the same Vr.
const TAKEOFF_RATE = 1.5;
const wingKeys = ['wingL', 'wingR'];
function groundSurfaceY(x, z) {
  const h = Math.max(0, getTerrainHeight(x, z));
  return (typeof getAirfieldAt === 'function' && getAirfieldAt(x, z)) ? h + 1.2 : h;
}
function wingLift(health) {
  const damage = 1 - health / 100;
  return health <= 0 ? 0 : 1 - damage * (0.25 + 0.42 * damage);
}

class Aircraft {
  constructor(id, spec, isPlayer, callsign, markings = null) {
    this.id = id;
    this.spec = spec;
    this.isPlayer = isPlayer;
    this.callsign = callsign;
    this.side = spec.side;
    this.markings = typeof normalizeAircraftMarkings === 'function' ? normalizeAircraftMarkings(markings) : null;

    const built = buildAircraftMesh(spec, this.markings);
    this.halfSpan = built.halfSpan;
    this.wingY = built.wingY;
    this.wingZ = built.wingZ;
    this.mesh = built.root;
    this.wings = built.wings;
    this.wingSides = built.wingSides;
    this.wingAttackers = {};
    this.mesh.addEventListener('removed', () => this.resetWings());
    this.propGroup = built.propGroup;
    this.canopyMesh = built.canopy;
    this.gearGroup = built.gearGroup;
    this.controlSurfaces = built.controlSurfaces;
    this.jetPlumes = built.jetPlumes;
    this.rearMounts = built.rearMounts;
    this._setVictoryCount = built.setVictoryCount || null;
    this.resetRearGunner();
    scene.add(this.mesh);

    this.cockpit = null;
    if (isPlayer) {
      this.cockpit = buildCockpit(spec, built.cockpitFit);
      this.mesh.add(this.cockpit.group);
    }

    // Physics state (cleanly serializable for Stage 2 Multiplayer)
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.speed = spec.cruiseSpeed;
    this.throttle = 0.82;
    this.effThrottle = 0.82;
    this.wep = false;
    this.flaps = false;
    this.gearDown = false;
    this.gearProgress = 0;
    this.engineRunning = true;
    this.engineStartTimer = 0;
    this.idleCutTimer = 0;
    this.propSpinRate = 30;
    this.onGround = false;
    this.takeoffBlend = 1;
    this.repairing = false;
    this.serviceProgress = 0;
    this.repairDoneTimer = 0;
    this.engineTemp = 72;
    this.aoa = 0;
    this.stallAmount = 0;
    this.buffet = 0;
    this.stallTipOver = 0;
    this.gForce = 1.0;
    this.pitchAngle = 0;
    this.rollAngle = 0;
    this.angVelP = 0;
    this.angVelR = 0;
    this.angVelY = 0;

    // Control inputs (-1..1)
    this.inPitch = 0;
    this.ctrlPitch = 0;
    this.ctrlRoll = 0;
    this.ctrlYaw = 0;
    this.ctrlFlap = 0;
    this.inRoll = 0;
    this.inYaw = 0;
    this.fireMG = false;
    this.fireCannon = false;

    // Combat state & modular component health (0..100)
    this.hp = spec.hp;
    this.parts = this.freshParts();
    this.engineFire = 0; // seconds an engine fire keeps burning
    this.alive = true;
    this.dyingMode = null; // null | 'engine_fire' | 'wing_loss' | 'control_loss'
    this.dyingSpinDir = 1;
    this.dyingTimer = 0;
    this.kills = 0;
    this.shotsMG = 0;
    this.shotsCannon = 0;
    this.shotsSinceLastKill = 0;
    this.mgAmmo = spec.mgAmmo;
    this.cannonAmmo = spec.cannonAmmo;
    this.mgCooldown = 0;
    this.cannonCooldown = 0;
    this.lastAttacker = null;
    this.lastAttackerTime = 0;
    this.smokeTimer = 0;
    this.contrailTimer = 0;
    this.vortexTimer = 0;
    this.vortexTips = [new THREE.Vector3(), new THREE.Vector3()];
    this.prevContrailPts = null;
    this.vortexActive = false;
    this.respawnTimer = 0;

    // AI state
    this.aiTargetId = null;
    this.aiManeuverTimer = 0;
    this.aiExtendTimer = 0;
    this.aiEvadeTimer = 0;
    this.aiEvadeFlipTimer = 0;
    this.aiHitTimer = 0;
    this.aiZoomTimer = 0;
    this.aiBurstTimer = 0;
    this.aiBreakDir = Math.random() < 0.5 ? 1 : -1;
  }

  syncVictoryMarks() {
    if (!this._setVictoryCount) return;
    // Never use our private career to decorate another pilot's aircraft.
    const career = this.isPlayer && this.markings?.kills === 'auto' && typeof logbook !== 'undefined';
    this._setVictoryCount(career ? logbook.summary().totals.rankKills : this.kills);
  }

  spawn(pos, headingRad, onRunway = false) {
    this.visualContacts = null;
    this.nextLookBack = null;
    this.lookBackUntil = 0;
    this.sortie = (this.sortie || 0) + 1;
    if (this.isPlayer) sound.stopGear();
    this.resetWings();
    this.crashScreamPlayed = false;
    this.flakContact = null;
    this.pos.copy(pos);
    this.pitchAngle = onRunway ? this.gearGroup.userData.restPitch : 0;
    this.rollAngle = 0;
    this.quat.setFromEuler(new THREE.Euler(this.pitchAngle, headingRad, 0, 'YXZ'));
    _fwd.set(0, 0, -1).applyQuaternion(this.quat);
    this.onGround = !!onRunway;
    this.takeoffBlend = 1;
    this.gearDown = !!(onRunway || this.spec.fixedGear);
    this.gearProgress = this.gearDown ? 1 : 0;
    this.syncGearVisual();
    this.engineRunning = !onRunway;
    this.engineStartTimer = 0;
    this.idleCutTimer = 0;
    this.propSpinRate = onRunway ? 0 : 35;
    this.syncPropVisual();
    if (this.onGround) {
      this.pos.y = groundSurfaceY(pos.x, pos.z) + this.gearGroup.userData.rideHeight(this.pitchAngle);
      this.speed = 0;
      this.vel.set(0, 0, 0);
      this.throttle = 0.0;
      this.effThrottle = 0.0;
    } else {
      this.speed = this.spec.cruiseSpeed;
      this.vel.copy(_fwd).multiplyScalar(this.speed);
      this.throttle = 0.82;
      this.effThrottle = 0.82;
    }
    this.wep = false;
    this.flaps = false;
    this.inPitch = this.inRoll = this.inYaw = 0;
    this.syncControlSurfaces(0);
    this.repairing = false;
    this.serviceProgress = 0;
    this.airfieldPlan = null;
    this.flakAttack = null;
    this.flakAttackCooldown = 0;
    this.lastStrikeWasFlak = false;
    this.repairDoneTimer = 0;
    this.engineTemp = 72;
    this.aoa = 0;
    this.stallAmount = 0;
    this.buffet = 0;
    this.stallTipOver = 0;
    this.gForce = 1.0;
    this.angVelP = 0;
    this.angVelR = 0;
    this.angVelY = 0;
    this.hp = this.spec.hp;
    this.parts = this.freshParts();
    this.engineFire = 0;
    this.alive = true;
    this.dyingMode = null;
    this.dyingTimer = 0;
    this.mgAmmo = this.spec.mgAmmo;
    this.cannonAmmo = this.spec.cannonAmmo;
    this.resetRearGunner();
    this.lastAttacker = null;
    this.lastAttackerTime = 0;
    this.aiExtendTimer = 0;
    this.aiEvadeTimer = 0;
    this.aiEvadeFlipTimer = 0;
    this.aiHitTimer = 0;
    this.aiZoomTimer = 0;
    this.pilotPlan = null;
    this.aiRecovery = null;
    this.duelState = null;
    this.pilotChoices = [];
    this.nextPilotScan = 0;
    this.prevContrailPts = null;
    this.vortexActive = false;
    this.vortexTimer = 0;
    this.mesh.visible = true;
    this.syncJetExhaust(0);
    this.syncMesh();
  }

  resetRearGunner() {
    if (!this.spec.rearGun) return;
    this.rearAmmo = this.spec.rearGun.ammo;
    this.rearTarget = null;
    this.rearDelay = this.rearBurst = this.rearScan = this.rearFlash = 0;
    for (const mount of this.rearMounts) mount.quaternion.identity();
  }

  resetWings() {
    if (this.brokenWing) {
      const panel = this.wingSides[this.brokenWing];
      this.wings.add(panel);
      panel.position.set(0, 0, 0);
      panel.quaternion.identity();
      panel.visible = true;
      this.gearGroup.add(panel.leg);
      panel.leg.visible = true;
    }
    this.brokenWing = null;
    this.debris = null;
    this.wingAttackers = {};
    this.setWingStage('wingL', 0);
    this.setWingStage('wingR', 0);
  }

  setWingStage(key, stage) {
    const panel = this.wingSides[key];
    if (panel.stage === stage) return;
    panel.stage = stage;
    if (stage && !panel.scars) {
      const [x, z, height] = panel.scarCenter;
      const geometry = new THREE.PlaneGeometry(1.7, 0.85);
      panel.scars = [-1, 1].map(side => {
        const scar = new THREE.Mesh(geometry, wingScarMaterial(stage));
        scar.rotation.x = -side * Math.PI / 2;
        scar.position.set(x, side * height, z);
        panel.skin.add(scar);
        return scar;
      });
    }
    for (const scar of panel.scars || []) {
      scar.visible = stage > 0;
      if (stage) scar.material = wingScarMaterial(stage);
    }
  }

  updateWingDamage(key) {
    const hp = this.parts[key];
    this.setWingStage(key, hp <= 25 ? 3 : hp <= 50 ? 2 : hp < 100 ? 1 : 0);
    if (hp === 100) this.wingAttackers[key] = null;
  }

  // A pilot can switch aircraft before an already weakened wing fails.
  replaceWingAttacker(previous, replacement) {
    for (const key of wingKeys) {
      if (this.wingAttackers[key] === previous) this.wingAttackers[key] = replacement;
    }
    if (this.lastAttacker === previous) this.lastAttacker = replacement;
  }

  recentAttacker() {
    if (!this.lastAttacker) return null;
    if (this.lastAttacker.isFlak) return this.lastAttacker;
    const recent = (performance.now() - this.lastAttackerTime) <= 30000;
    const crippled = this.hp < this.spec.hp * 0.5 || !!this.brokenWing || this.engineFire > 0;
    return (recent || crippled) ? this.lastAttacker : null;
  }

  // Two bits per side for cosmetic damage. Only a reliable down event can kill.
  get wingMarks() {
    return this.wingSides.wingL.stage | (this.wingSides.wingR.stage << 2);
  }

  applyWingMarks(marks) {
    if (!this.alive || !Number.isInteger(marks) || marks < 0 || marks > 15) return false;
    this.setWingStage('wingL', marks & 3);
    this.setWingStage('wingR', marks >> 2);
    return true;
  }

  breakWing(key, attacker, causeOverride = null) {
    if (!this.alive || !wingKeys.includes(key)) return;
    this.parts[key] = 0;
    this.updateWingDamage(key);
    this.brokenWing = key;
    this.dyingSpinDir = key === 'wingL' ? -1 : 1;
    if (this.isTwin) {
      this.parts[key === 'wingL' ? 'engineL' : 'engineR'] = 0;
      this.syncEngineParts();
    }
    const onGround = this.onGround;
    if (!onGround) {
      const panel = this.wingSides[key];
      if (!panel.leg.userData.fuselageMount) {
        panel.leg.visible = this.gearProgress > 0.01;
        panel.add(panel.leg);
      }
      scene.add(panel);
      panel.position.copy(this.pos);
      panel.quaternion.copy(this.quat);
      // Integrate the detached assembly around its centre, not the fuselage axis.
      const pivot = new THREE.Vector3(this.dyingSpinDir * this.halfSpan * 0.46, this.wingY, this.wingZ);
      this.debris = {
        panel, pivot, centre: pivot.clone().applyQuaternion(this.quat).add(this.pos),
        velocity: new THREE.Vector3(12 * this.dyingSpinDir, 4, 0).applyQuaternion(this.quat).add(this.vel)
      };
    }
    const c = L().causes;
    const cause = causeOverride || (onGround
      ? (attacker ? (attacker.isFlak ? c.flak : c.groundKill) : c.ground)
      : c.wingLoss);
    this.kill(attacker, attacker ? `${cause} (${attacker.callsign})` : cause, onGround, 'wing_loss');
    if (onGround) this.playCrashScream();
  }

  stepWingDebris(dt) {
    if (!this.debris) return;
    const { panel, pivot, centre, velocity } = this.debris;
    velocity.y -= 9.81 * dt;
    velocity.multiplyScalar(Math.exp(-0.38 * dt));
    centre.addScaledVector(velocity, dt);
    panel.rotateX(2.4 * dt);
    panel.rotateZ(this.dyingSpinDir * 3.2 * dt);
    panel.position.copy(pivot).applyQuaternion(panel.quaternion).negate().add(centre);
    if (centre.y <= Math.max(0, getTerrainHeight(centre.x, centre.z)) || this.dyingTimer > 8) {
      scene.remove(panel);
      this.debris = null;
    }
  }

  stressWings(dt) {
    const excess = Math.abs(this.gForce) - this.wingGLimit;
    if (excess <= 0) return;
    for (const key of wingKeys) {
      if (this.parts[key] > 12) continue;
      this.parts[key] = Math.max(0, this.parts[key] - excess * 1.5 * dt);
      if (this.parts[key] === 0) {
        this.breakWing(key, this.wingAttackers[key], L().causes.wingOverload);
        return;
      }
    }
  }

  get isTwin() {
    return !!(this.spec.twinEngine || this.spec.flyingWing || this.spec.id === 'me262' || this.spec.id === 'meteor');
  }

  // Twins track each engine; parts.engine stays their average for AI and effects.
  get engineKeys() {
    return this.isTwin ? ['engineL', 'engineR'] : ['engine'];
  }

  freshParts() {
    const parts = { engine: 100, wingL: 100, wingR: 100, tail: 100 };
    if (this.isTwin) parts.engineL = parts.engineR = 100;
    return parts;
  }

  syncEngineParts() {
    if (this.isTwin) this.parts.engine = (this.parts.engineL + this.parts.engineR) / 2;
  }

  // A destroyed engine gives no thrust; a twin keeps flying on the other one.
  get enginePower() {
    if (!this.isTwin) return Math.max(0, this.parts.engine) / 100;
    return (Math.max(0, this.parts.engineL) + Math.max(0, this.parts.engineR)) / 200;
  }

  damageEngine(key, amount) {
    const before = this.parts[key];
    this.parts[key] = Math.max(0, before - amount);
    this.syncEngineParts();
    this.syncJetExhaust(0);
    // Destroyed engines often catch fire; air-cooled radials less often than inline engines and jets.
    if (before > 0 && this.parts[key] === 0 && !this.engineFire) {
      const chance = this.spec.jet ? 0.5 : (this.spec.radial ? 0.3 : 0.45);
      if (Math.random() < chance) this.engineFire = 10 + Math.random() * 12;
    }
  }

  // Burns structure until it goes out. A fast dive blows it out sooner.
  updateEngineFire(dt) {
    if (!this.engineFire) return;
    const diving = this.speed > this.spec.maxSpeed * 0.9;
    this.engineFire = Math.max(0, this.engineFire - dt * (diving ? 3 : 1));
    this.hp -= this.spec.hp * 0.03 * dt;
    if (this.hp <= 0) {
      const attacker = this.lastAttacker;
      const onGround = this.onGround;
      const c = L().causes;
      const cause = onGround
        ? (attacker ? (attacker.isFlak ? c.flak : c.groundKillFire) : c.groundFire)
        : c.engineFire;
      this.kill(attacker, attacker ? `${cause} (${attacker.callsign})` : cause, onGround, 'engine_fire');
      if (onGround) this.playCrashScream();
    }
  }

  get wingGLimit() {
    // Soft control limit, not an instantaneous structural failure.
    return 4 + 3.5 * Math.min(this.parts.wingL, this.parts.wingR) / 100;
  }

  get combatFlaps() {
    return !!this.spec.autoCombatFlaps && !this.onGround && !this.gearDown &&
      this.inPitch > 0.45 && this.speed < this.spec.cruiseSpeed;
  }

  stallSpeedAt(extension) {
    return this.spec.stallSpeed * (1 - this.spec.flaps.stallReduction * extension);
  }

  // Use the weaker wing as the reference for rotation and approach speeds.
  stallReferenceAt(extension) {
    const lift = Math.max(0.01, wingLift(Math.min(this.parts.wingL, this.parts.wingR)));
    return this.stallSpeedAt(extension) / Math.sqrt(lift);
  }

  get stallReference() {
    return this.stallReferenceAt(this.flapExtension);
  }

  get runwayThrust() {
    const { massKg, shaftKW, staticKN } = this.spec.runway;
    // Smoothly approach the propeller power limit F = eta P/v without
    // a singularity at rest. Early jets retain nearly constant thrust.
    const ratio = this.spec.jet ? 0 : this.speed * staticKN / (0.8 * shaftKW);
    return 1000 * staticKN / (massKg * Math.sqrt(1 + ratio * ratio));
  }

  get runwayDrag() {
    // Flight drag is gameplay-scaled; use a lower scale in ground effect.
    return (this.spec.dragCoeff + this.spec.flaps.drag * this.flapExtension) * this.speed ** 2 * RUNWAY_DRAG_SCALE;
  }

  get rotationSpeed() {
    return this.stallReference * (this.flaps ? 1.12 : 1.05);
  }

  get runwayDistance() {
    let distance = Infinity;
    for (const af of AIRFIELDS) {
      distance = Math.min(distance, Math.hypot(this.pos.x - af.x, this.pos.z - af.z));
    }
    return distance;
  }

  get nearRunway() {
    return this.runwayDistance < 1100;
  }

  // Parallel work: a full overhaul takes longer than replacing a few rounds.
  get serviceDeficit() {
    const s = this.spec;
    return Math.max(0, 1 - this.hp / s.hp,
      ...Object.values(this.parts).map(value => 1 - value / 100),
      s.mgAmmo ? 1 - this.mgAmmo / s.mgAmmo : 0,
      s.cannonAmmo ? 1 - this.cannonAmmo / s.cannonAmmo : 0,
      s.rearGun ? 1 - this.rearAmmo / s.rearGun.ammo : 0,
      (this.engineTemp - 78) / 46, this.gearLocked ? 0 : 0.1);
  }

  serviceOnGround(af, dt) {
    if (!af || (gameMode !== 'flight' && af.side !== this.side) || this.speed !== 0) {
      this.repairing = false;
      return;
    }
    const missing = this.serviceDeficit;
    if (!missing && !this.repairing) return;
    if (!this.repairing) {
      airfieldEvent(this, 'service');
      this.serviceStart = missing;
      this.repairDoneTimer = 0;
      this.mgCredit = this.cannonCredit = this.rearCredit = 0;
    }
    this.gearDown = true;
    this.engineFire = 0;
    this.hp = Math.min(this.spec.hp, this.hp + this.spec.hp * dt / 25);
    for (const part of Object.keys(this.parts)) {
      this.parts[part] = Math.min(100, this.parts[part] + 4 * dt);
    }
    for (const key of wingKeys) this.updateWingDamage(key);
    this.syncEngineParts();
    if (this.engineTemp > 68) this.engineTemp = Math.max(68, this.engineTemp - 4 * dt);
    this.mgCredit += this.spec.mgAmmo * dt / 12;
    this.cannonCredit += this.spec.cannonAmmo * dt / 12;
    this.mgAmmo = Math.min(this.spec.mgAmmo, this.mgAmmo + Math.floor(this.mgCredit));
    this.cannonAmmo = Math.min(this.spec.cannonAmmo, this.cannonAmmo + Math.floor(this.cannonCredit));
    this.mgCredit %= 1;
    this.cannonCredit %= 1;
    if (this.spec.rearGun) {
      const capacity = this.spec.rearGun.ammo;
      this.rearCredit += capacity * dt / 12;
      this.rearAmmo = Math.min(capacity, this.rearAmmo + Math.floor(this.rearCredit));
      this.rearCredit %= 1;
    }
    const remaining = this.serviceDeficit;
    this.serviceProgress = Math.max(0, 1 - remaining / this.serviceStart);
    this.repairing = remaining > 0;
    if (!this.repairing) this.repairDoneTimer = 5;
  }

  syncJetExhaust(dt) {
    if (!this.jetPlumes.length) return;
    const running = this.engineRunning && this.alive;
    for (const jet of this.jetPlumes) {
      updateJetExhaust(jet, this.effThrottle, running ? this.parts[jet.key] / 100 : 0, dt);
    }
  }

  syncPropVisual() {
    const discs = this.propGroup?.userData?.blurDiscs;
    if (!discs) return;
    const blur = Math.max(0, Math.min(1, (this.propSpinRate - 12) / 26));
    for (const disc of discs) {
      disc.visible = blur > 0.01;
      disc.material.opacity = blur * (disc.userData.baseOpacity ?? 1);
    }
  }

  get flapExtension() {
    return this.flaps ? 1 : this.combatFlaps ? 0.6 : 0;
  }

  syncControlSurfaces(dt = 0) {
    const cs = this.controlSurfaces;
    if (!cs) return;
    const k = dt > 0 ? Math.min(1, dt * 16) : 1;
    const kf = dt > 0 ? Math.min(1, dt * 3.5) : 1;
    this.ctrlPitch += (this.inPitch - this.ctrlPitch) * k;
    this.ctrlRoll  += (this.inRoll  - this.ctrlRoll)  * k;
    this.ctrlYaw   += (this.inYaw   - this.ctrlYaw)   * k;
    this.ctrlFlap  += (this.flapExtension - this.ctrlFlap) * kf;

    const elevAngle = -this.ctrlPitch * 0.44;
    for (const e of cs.elevators) e.rotation.x = elevAngle;
    const rudAngle = -this.ctrlYaw * 0.46;
    for (const r of cs.rudders) r.rotation.y = rudAngle;
    if (cs.dragRudders) {
      for (const { side, upper, lower } of cs.dragRudders) {
        const spread = Math.max(0, -side * this.ctrlYaw) * 0.96;
        upper.rotation.x = -spread;
        lower.rotation.x = spread;
      }
    }
    const rollAngle = this.ctrlRoll * 0.42;
    // Tailless aircraft mix pitch and roll on the same pair of elevons.
    for (const a of cs.ailerons) a.pivot.rotation.x = (this.spec.flyingWing ? elevAngle : 0) - a.side * rollAngle;
    const flapAngle = this.ctrlFlap * 0.62;
    for (const f of cs.flaps) f.rotation.x = flapAngle;
  }

  syncGearVisual() {
    if (!this.gearGroup) return;
    const p = this.spec.fixedGear ? 1 : Math.max(0, Math.min(1, this.gearProgress));
    const e = p * p * (3 - 2 * p);
    const fold = (1 - e) * 1.62;
    this.gearGroup.visible = p > 0.01;
    const legs = this.gearGroup.userData?.legs;
    if (legs) {
      for (const leg of legs) {
        if (leg.parent !== this.gearGroup) continue;
        if (leg.userData.fuselageMount) {
          leg.rotation.x = -fold;
          leg.rotation.z = leg.userData.splay * e;
        } else leg.rotation.z = -leg.userData.side * fold;
      }
    }
    const nose = this.gearGroup.userData?.noseLeg;
    if (nose) nose.rotation.x = this.spec.flyingWing ? -fold : fold;
    const tail = this.gearGroup.userData.tailLeg;
    if (tail) tail.rotation.x = fold;
  }

  get gearLocked() {
    return this.gearDown && this.gearProgress === 1;
  }

  stepGear(dt) {
    if (this.spec.fixedGear) {
      this.gearProgress = 1;
    } else {
      const target = this.gearDown ? 1 : 0;
      const before = this.gearProgress;
      const duration = this.gearDown ? this.spec.gearExtendTime : this.spec.gearRetractTime;
      const step = dt / (duration ?? 2.8); // Legacy aircraft without a profile.
      if (this.gearProgress < target) this.gearProgress = Math.min(target, this.gearProgress + step);
      else if (this.gearProgress > target) this.gearProgress = Math.max(target, this.gearProgress - step);
      if (this.isPlayer && before !== this.gearProgress) {
        sound.updateGear(this.spec, this.gearDown, before, this.gearProgress);
      }
    }
    this.syncGearVisual();
  }

  stepPhysics(dt) {
    if (!this.alive) return;

    const s = this.spec;
    this.stepGear(dt);
    if (this.repairDoneTimer > 0) this.repairDoneTimer = Math.max(0, this.repairDoneTimer - dt);

    const handling = s.handling;
    this.updateEngineFire(dt);
    if (!this.alive) return;
    const power = this.enginePower;
    const takeoffRate = this.onGround && this.gearLocked
      ? 1 + (TAKEOFF_RATE - 1) * (this.wep ? 1 : THREE.MathUtils.smoothstep(this.throttle, 0.8, 1))
      : 1;
    if (!power) {
      this.wep = false;
      this.effThrottle = 0;
      this.engineRunning = false;
      this.engineStartTimer = 0;
    } else {
      const wantCut = !this.wep && this.throttle <= 0.005;
      if (this.engineRunning && wantCut) {
        this.idleCutTimer += dt;
        if (this.idleCutTimer >= 0.25) {
          this.engineRunning = false;
          this.engineStartTimer = 0;
        }
      } else {
        this.idleCutTimer = 0;
      }
      if (!this.engineRunning && (this.throttle > 0.01 || this.wep)) {
        const startDur = s.jet ? 3.4 : s.radial ? 3.0 : 2.6;
        this.engineRunning = true;
        this.engineStartDur = startDur;
        this.engineStartTimer = startDur;
        if (this.isPlayer && typeof sound !== 'undefined' && sound.playEngineStart) {
          sound.playEngineStart(s.id);
        }
      }
      if (this.engineStartTimer > 0) {
        this.engineStartTimer = Math.max(0, this.engineStartTimer - dt * takeoffRate);
      }
    }
    if (s.fullPowerHeat && this.engineTemp > 116) this.wep = false;
    const startReady = this.engineStartTimer > 0 ? Math.max(0, 1 - this.engineStartTimer / 0.85) : 1;
    const targetThr = (!power || !this.engineRunning) ? 0 : (this.wep ? s.wepMult : this.throttle) * startReady;
    this.effThrottle += (targetThr - this.effThrottle) * (1 - Math.exp(-dt * handling.spool * takeoffRate));
    this.syncJetExhaust(dt);

    // -----------------------------------------------------------------------
    // GROUND ROLL, TAXI TURNING, BRAKING, TAKEOFF & HOME AIRFIELD REPAIR
    // -----------------------------------------------------------------------
    if (this.onGround) {
      _euler.setFromQuaternion(this.quat, 'YXZ');
      let yaw = _euler.y;

      // Responsive differential-brake & tailwheel steering so you can turn 180° cleanly on the runway
      const steerInput = Math.max(-1, Math.min(1, this.inYaw - this.inRoll * 0.85));
      if (this.speed > 0.4) {
        const turnRate = Math.min(1.25, 0.55 + this.speed * 0.032);
        yaw += steerInput * turnRate * dt;
      }

      const effThr = this.effThrottle * power;
      const thrustAcc = this.runwayThrust * effThr;
      const aeroDrag = this.runwayDrag;
      const wheelLoad = Math.max(0, 1 - (this.speed / this.rotationSpeed) ** 2);
      const rollingDrag = this.gearLocked ? 9.81 * s.runway.rolling * wheelLoad : 7.5;
      const braking = !power || (!this.wep && this.throttle <= 0.04);
      const brakeDecel = braking ? 8.6 - 4 * s.inertia : 0;
      const af = (typeof getAirfieldAt === 'function') ? getAirfieldAt(this.pos.x, this.pos.z) : null;
      const offRunwayDrag = af ? 0 : 12.0;

      const netRoll = thrustAcc - aeroDrag - rollingDrag;
      const boost = af && !braking ? Math.max(0, netRoll) * (takeoffRate - 1) : 0;
      this.speed = Math.max(0, this.speed + (netRoll + boost - brakeDecel - offRunwayDrag) * dt);
      if (this.speed < 0.15 && !this.wep && this.throttle <= 0.04) this.speed = 0;

      // Crash if speeding off the airfield into rough terrain
      if (!af && this.speed > 36) {
        this.kill(this.recentAttacker(), L().causes.runwayCrash, true);
        return;
      }

      const takeoffSpd = this.rotationSpeed;
      this.setGroundAttitude(yaw);
      this.vel.set(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(this.speed);
      this.pos.addScaledVector(this.vel, dt);
      if (checkFlakContact(this, dt)) return;

      const groundH = groundSurfaceY(this.pos.x, this.pos.z);
      this.pos.y = groundH + this.groundClearance();
      this.aoa = 0;
      this.stallAmount = 0;
      this.buffet = 0;
      this.stallTipOver = 0;
      this.gForce = 1.0;
      this.angVelP = 0; this.angVelR = 0; this.angVelY = 0;

      // Engine cools gently on the ground
      const targetTemp = 66 + effThr * 24;
      this.engineTemp += (targetTemp - this.engineTemp) * Math.min(1, dt * 0.4);

      this.serviceOnGround(af, dt);

      // Active pilot rotation liftoff (pull back on stick past Vr; only auto-lifts at extreme overspeed)
      if (!braking && this.gearLocked && this.speed >= takeoffSpd && (this.inPitch > 0.12 || this.speed >= takeoffSpd * 1.65)) {
        this.onGround = false;
        this.takeoffBlend = 0;
        this.rotationBoost = boost;
        airfieldEvent(this, 'launches');
        if (this.airfieldPlan) this.airfieldPlan.phase = 'climb';
        this.repairing = false;
        this.quat.setFromEuler(new THREE.Euler(0.11, yaw, 0, 'YXZ'));
        _fwd.set(0, 0, -1).applyQuaternion(this.quat);
        this.vel.copy(_fwd).multiplyScalar(this.speed);
        this.pos.y = groundH + 3.0;
      }

      // Spin propellers on ground (heavy flywheel inertia: coasts to stop when off; chugs blade-by-blade during start)
      let targetSpin = 0;
      if (this.engineRunning && power > 0) {
        if (this.engineStartTimer > 0.85) {
          const elapsed = (this.engineStartDur || 2.6) - this.engineStartTimer;
          targetSpin = 2.2 + 5.2 * Math.max(0, Math.sin(elapsed * 12));
        } else {
          targetSpin = 12 + this.effThrottle * 52;
        }
      }
      this.propSpinRate += (targetSpin - this.propSpinRate) * Math.min(1, dt * (targetSpin > this.propSpinRate ? 1.4 : 1.2));
      this.syncPropVisual();
      const spinStep = dt * this.propSpinRate;
      if (this.propGroup.userData && this.propGroup.userData.twinProps) {
        this.propGroup.userData.twinProps[0].rotation.z += spinStep;
        this.propGroup.userData.twinProps[1].rotation.z += this.spec.twinBoom ? -spinStep : spinStep;
      } else {
        this.propGroup.rotation.z += spinStep;
      }
      this.syncControlSurfaces(dt);
      this.syncMesh();
      return;
    }

    // Basis vectors of aircraft orientation
    _fwd.set(0, 0, -1).applyQuaternion(this.quat);
    _up.set(0, 1, 0).applyQuaternion(this.quat);
    _right.set(1, 0, 0).applyQuaternion(this.quat);

    // Current velocity decomposed into aircraft local frame
    const vFwd = this.vel.dot(_fwd);
    const vUp = this.vel.dot(_up);
    const vRight = this.vel.dot(_right);
    this.speed = this.vel.length();

    // Angle of Attack (rad): positive when nose is above velocity vector
    this.aoa = this.speed > 8 ? Math.atan2(-vUp, Math.max(8, vFwd)) : 0;

    // Control authority scales with dynamic pressure, drops in stall & stiffens above compressSpeed
    const qNorm = Math.min(1.22, Math.max(0.18, (this.speed / s.cruiseSpeed) ** 1.35));
    const compress = this.speed > s.compressSpeed
      ? Math.max(0.55, 1 - (this.speed - s.compressSpeed) / 140)
      : 1.0;
    // Blend low-speed controls back to the normal rates at cruise speed.
    const slow = Math.max(0, Math.min(1, (s.cruiseSpeed - this.speed) / (s.cruiseSpeed - s.stallSpeed)));
    const pitchAuthority = 1 + slow * (handling.slowPitch - 1);
    const rollAuthority = 1 + slow * (handling.slowRoll - 1);
    const stiffness = handling.rollStiffness;
    const rollCompress = Math.max(handling.rollFloor, stiffness
      ? 1 - Math.max(0, this.speed - stiffness[0]) / stiffness[1] : compress);
    // Partial automatic extension, independent of the manual landing flaps.
    const flap = this.flapExtension;
    const flapBonus = 1 + s.flaps.pitch * flap;

    // Stall evaluation (low speed OR excessive AoA)
    // Reduced lift capacity raises each wing's stall speed independently.
    // In a steep/vertical climb, wings carry less weight (cos(pitch)), lowering the stall speed floor
    // to 55% so the STALL warning, audio & airframe buffet kick in well before the apex (~0 km/h).
    const leftLift = wingLift(this.parts.wingL);
    const rightLift = wingLift(this.parts.wingR);
    const climbWingLoad = _fwd.y > 0 ? Math.max(0.55, Math.sqrt(Math.max(0, 1 - _fwd.y * _fwd.y))) : 1;
    const effectiveStallSpd = Math.max(3, this.stallSpeedAt(flap) * climbWingLoad);
    const stallRamp = Math.max(6, Math.min(14, effectiveStallSpd * 0.55));
    const leftStall = Math.min(1, Math.max(0, (effectiveStallSpd / Math.sqrt(leftLift) - vFwd) / stallRamp));
    const rightStall = Math.min(1, Math.max(0, (effectiveStallSpd / Math.sqrt(rightLift) - vFwd) / stallRamp));
    const speedStall = (leftStall + rightStall) / 2;
    const aoaStall = Math.max(0, (Math.abs(this.aoa) - s.critAoA) / 0.14);
    const rawStall = Math.min(1, Math.max(speedStall, aoaStall));
    this.stallAmount += (rawStall - this.stallAmount) * Math.min(1, dt * 6);

    // Component damage effects on flight controls & engine performance
    const engRatio  = Math.max(0, this.parts.engine / 100);
    const tailRatio = Math.max(0, this.parts.tail / 100);
    const avgWing   = Math.max(0, (this.parts.wingL + this.parts.wingR) / 200);
    const wingImbal = (this.parts.wingR - this.parts.wingL) / 100; // >0 => left wing damaged => rolls left

    // Target rotational rates: crisp & responsive for player while keeping realistic aerodynamic G-limits
    // Blend in approach trim before reaching the runway, not just during flare.
    const groundH = Math.max(0, getTerrainHeight(this.pos.x, this.pos.z));
    const clearance = Math.max(0, this.pos.y - groundH - 2.5);
    const approach = this.gearDown && (!s.fixedGear || this.flaps) && clearance < 450
      ? THREE.MathUtils.smoothstep(450 - clearance, 0, 150)
        * THREE.MathUtils.smoothstep(1800 - this.runwayDistance, 0, 700)
        * THREE.MathUtils.smoothstep(2.4 - this.speed / s.stallSpeed, 0, 0.5)
      : 0;
    // Thrust from the healthy engine yaws the nose toward the dead one (+ = left).
    const asymYaw = this.isTwin
      ? (Math.max(0, this.parts.engineR) - Math.max(0, this.parts.engineL)) / 100 * 0.16 * this.effThrottle * (1 - approach * 0.8)
      : 0;
    const excessG = Math.max(0, Math.abs(this.gForce) - this.wingGLimit);
    const gLimiter = Math.max(0.55, 1 - excessG * 0.20);
    // Scale AI turn authority with selected difficulty (Rookie 72%, Veteran 88%, Ace 98% full aircraft performance!)
    const aiTurnCap = this.isPlayer ? 1.0 : (
      typeof aiDifficulty !== 'undefined'
        ? (aiDifficulty === 'legend' ? 1 : aiDifficulty === 'ace' ? 0.98 : (aiDifficulty === 'veteran' ? 0.88 : 0.72))
        : 0.86
    );
    // Lift-limited below corner, roughly constant peak normal acceleration
    // above (turn rate ~ 1/v). Retain low-speed elevator authority for recovery.
    const ratio = this.speed / s.cornerSpeed;
    const turnCurve = 0.8 * (ratio < 1 ? ratio ** 1.6 : 1 / ratio);
    const pitchQ = THREE.MathUtils.lerp(qNorm, turnCurve,
      THREE.MathUtils.smoothstep(this.speed, s.stallSpeed * 1.25, s.cornerMin));
    let tgtP = this.inPitch * s.pitchRate * 0.84 * aiTurnCap * pitchQ * pitchAuthority * compress * flapBonus * gLimiter * (0.48 + 0.52 * tailRatio);
    if (tgtP < 0) {
      // Keep recovery authority near stall. At speed, don't let the nose
      // outrun a sustained -2.5 G flight path (including gravity in body axes).
      const pushRate = (2.5 + _up.y) * 9.81 / Math.max(1, vFwd);
      const pushBlend = THREE.MathUtils.smoothstep(vFwd, s.stallSpeed, s.cornerMin);
      tgtP = THREE.MathUtils.lerp(tgtP, Math.max(tgtP * 0.5, -pushRate), pushBlend);
    }
    const stallImbal = leftStall - rightStall;
    const rollBias = wingImbal * 0.55 + stallImbal * 0.45;
    const propRoll = handling.torque * power * this.effThrottle * slow * slow;
    const maxRoll = s.rollRate * 0.96 * qNorm * rollAuthority * rollCompress * (0.55 + 0.45 * avgWing);
    let stallRoll = 0;
    let tgtY = this.inYaw   * s.yawRate   * 0.94 * qNorm * (0.45 + 0.55 * tailRatio) + asymYaw;

    // Vertical / steep-climb stall tip-over: triggers at the apex when airspeed actually runs out (~0 km/h),
    // after a pre-stall buffet & warning phase, then carries the nose cleanly into a steep dive without flipping inverted.
    const steepClimb = _fwd.y > 0.45;
    if (steepClimb && vFwd <= 3.5) {
      this.stallTipOver = 1.0;
    } else if (this.stallTipOver > 0) {
      if (_fwd.y < -0.78 || (vFwd > s.stallSpeed * 1.8 && _fwd.y < -0.45)) {
        this.stallTipOver = 0;
      }
    }

    // Stall behavior: nose drops naturally into the airflow; pushing nose down ALWAYS retains recovery authority!
    if (this.stallAmount > 0.25 || this.stallTipOver > 0) {
      const st = Math.max(0, (this.stallAmount - 0.25) / 0.75);
      // Weathercock pitch restoring moment pulls nose toward velocity vector (muted during vertical tip-over)
      const aoaRestore = Math.max(-1.1, Math.min(1.1, -this.aoa * 1.35)) * st * (1 - this.stallTipOver);
      // Pulling back loses authority in a stall (and almost completely during a vertical tip-over)
      const pullFade = Math.min(0.95, Math.max(st * 0.55, this.stallTipOver * 0.92));
      if (tgtP > 0) tgtP *= (1 - pullFade);
      // Only add nose-down bias while above a ~35° dive (and not during pre-apex steep climb buffet),
      // so the aircraft never gets pushed past vertical (-90°) onto its back.
      const diveGuard = THREE.MathUtils.smoothstep(_fwd.y, -0.6, -0.15);
      const levelNoseDrop = this.stallTipOver > 0 ? 0 : Math.max(0, 1 - (_fwd.y - 0.35) / 0.2) * diveGuard;
      tgtP += aoaRestore - st * 0.55 * levelNoseDrop;

      if (this.stallTipOver > 0) {
        let downP = -_up.y;
        let downY = _right.y;
        const horizMag = Math.hypot(downP, downY);
        if (_fwd.y > 0.5 && horizMag < 0.35) {
          // Near exact vertical, tip forward (belly-down) so the aircraft never balances on its tail
          downP -= (0.35 - horizMag);
        }
        const norm = Math.hypot(downP, downY) || 1;
        // Smoothly brake tip-over as the nose enters a steep dive so momentum never overshoots past -90° (inverted)
        const tipBrake = THREE.MathUtils.smoothstep(_fwd.y, -0.82, -0.2);
        const tipRate = 1.85 * this.stallTipOver * tipBrake;
        tgtP += (downP / norm) * tipRate;
        tgtY += (downY / norm) * tipRate * 0.85;
      }

      stallRoll = Math.sin(performance.now() * 0.005 + this.id * 2) * Math.max(st, this.stallTipOver * 0.5) * 0.95 * (s.stallSnap || 1.0);
    }

    // Scale approach trim to the available aileron authority, not a fixed roll
    // rate. A damaged wing still pulls, especially as that wing starts to stall.
    const approachPull = maxRoll * (0.22 * wingImbal + 0.18 * stallImbal);
    const biasRate = THREE.MathUtils.lerp(propRoll - rollBias + stallRoll,
      0.5 * propRoll - approachPull + 0.25 * stallRoll, approach);
    // Always leave at least 30% for counter-steering. Allow more bank in a stall.
    const biasLimit = maxRoll * (0.70 - 0.18 * approach);
    const bias = THREE.MathUtils.clamp(biasRate, -biasLimit, biasLimit);
    const level = approach * (1 - THREE.MathUtils.smoothstep(Math.abs(this.inRoll), 0, 0.35))
      * THREE.MathUtils.clamp(this.rollAngle * 0.85, -0.4 * maxRoll, 0.4 * maxRoll);
    const tgtR = this.inRoll * maxRoll + bias + level;

    const respP = Math.min(1, dt / Math.max(0.06, s.inertia || 0.2));
    const respR = Math.min(1, dt / Math.max(0.06, s.rollInertia || 0.2));
    this.angVelP += (tgtP - this.angVelP) * respP;
    this.angVelR += (tgtR - this.angVelR) * respR;
    this.angVelY += (tgtY - this.angVelY) * respP;

    const pRate = this.angVelP;
    const rRate = this.angVelR;
    const yRate = this.angVelY;

    // Apply local rotation
    _qStep.setFromEuler(new THREE.Euler(pRate * dt, yRate * dt, -rRate * dt, 'YXZ'));
    this.quat.multiply(_qStep).normalize();

    // Recompute basis after rotation
    _fwd.set(0, 0, -1).applyQuaternion(this.quat);
    _up.set(0, 1, 0).applyQuaternion(this.quat);
    _right.set(1, 0, 0).applyQuaternion(this.quat);

    // Engine temperature & WEP (damaged engine runs significantly hotter!)
    const engHeatPenalty = (1 - engRatio) * 44;
    const extraHeat = (s.fullPowerHeat || 0) * THREE.MathUtils.smoothstep(this.throttle, 0.9, 1);
    const targetTemp = power ? (this.wep ? 124 : (50 + this.throttle * 44 + extraHeat)) + engHeatPenalty : 50;
    const coolRate = this.wep ? 0.14 : 0.22;
    this.engineTemp += (targetTemp - this.engineTemp) * dt * coolRate;
    if (this.engineTemp > 116) this.wep = false; // auto-cut WEP on overheat

    // Realistic troposphere air density (scale height ~8500m) + per-aircraft supercharger/ceiling curve
    const alt = Math.max(0, this.pos.y);
    const altDensity = Math.exp(-alt / 8500);
    // Sensory cue only. Fade into the existing stall shake and warning horn.
    const onset = THREE.MathUtils.smoothstep(Math.abs(this.aoa) / s.critAoA, 0.75, 1);
    const pressure = altDensity * (this.speed / s.cornerSpeed) ** 2;
    // At corner speed the G limiter can intervene well before critical AoA.
    // Give hard pulls a weaker cue without treating G load as a stall.
    const loadCue = 0.5 * THREE.MathUtils.smoothstep(Math.abs(this.gForce), 5, 8)
      * THREE.MathUtils.smoothstep(Math.abs(this.inPitch), 0.45, 0.9);
    const strength = Math.max(onset, loadCue) * THREE.MathUtils.smoothstep(pressure, 0.08, 0.72)
      * Math.min(1, 0.7 + 0.2 * s.stallSnap);
    const targetBuffet = strength * (1 - THREE.MathUtils.smoothstep(this.stallAmount, 0.1, 0.45));
    this.buffet += (targetBuffet - this.buffet) * (1 - Math.exp(-dt * (targetBuffet > this.buffet ? 24 : 12)));
    const optAlt = s.optAlt || 5500;
    const ceiling = s.serviceCeiling || 11500;
    // Below optAlt: supercharger maintains rated power; above optAlt: low-alt fighters drop off faster than high-alt turbo fighters
    const isLowAltSpec = (optAlt <= 4500);
    const isHighAltSpec = (optAlt >= 7000);
    let altPowerFactor = 1.0;
    if (alt <= optAlt) {
      altPowerFactor = (isHighAltSpec ? 0.96 : 0.94) + (isHighAltSpec ? 0.06 : 0.06) * (alt / Math.max(1000, optAlt));
    } else {
      const overFrac = Math.min(1.15, (alt - optAlt) / Math.max(1000, ceiling - optAlt));
      const dropExp = isLowAltSpec ? 0.82 : 1.05;
      altPowerFactor = Math.max(isLowAltSpec ? 0.14 : 0.22, 1.0 - (overFrac ** dropExp) * (isLowAltSpec ? 0.86 : 0.76));
    }

    // Low-level acceleration bonus fades with altitude and speed; high-altitude
    // boost builds above half the engine's rated altitude without raising its ceiling.
    if (handling.lowBoost) altPowerFactor *= 1 + handling.lowBoost * slow * Math.max(0, 1 - alt / optAlt);
    if (handling.highBoost) altPowerFactor *= 1 + handling.highBoost * Math.max(0, Math.min(1, 2 * alt / optAlt - 1));
    const rawThrust = this.effThrottle * s.thrust * altPowerFactor * power;
    // During an active vertical stall tip-over, engine thrust cannot blast the plane out sideways mid-flip
    const thrustAccel = rawThrust * (1 - 0.75 * this.stallTipOver);

    // Lift & Induced Drag (thinner air reduces lift smoothly while keeping high-altitude control flyable)
    const liftDensity = 0.36 + 0.64 * altDensity;
    const liftEff = (1 - this.stallAmount * 0.72) * s.liftFactor * (1 + s.flaps.lift * flap)
                  * liftDensity * (leftLift + rightLift) / 2;
    const cl = Math.max(-1.2, Math.min(1.6, this.aoa * 4.8 + (0.12 + s.flaps.cl * flap)));
    const liftAccel = 0.0068 * this.speed * this.speed * cl * liftEff;

    // Parasitic + Induced Drag (tight turns bleed energy!)
    const flapDrag = s.flaps.drag * flap;
    const gearDrag = !s.fixedGear ? 0.00065 * this.gearProgress : 0;
    const gTurnLoad = Math.abs(pRate) * (this.speed / s.cruiseSpeed);
    const damageDrag = (1 - avgWing) * 0.00055;
    const fast = Math.max(0, Math.min(1, (this.speed - s.cruiseSpeed) / (s.maxSpeed - s.cruiseSpeed)));
    const cleanFactor = handling.cleanDrag && !this.gearDown && !flap ? 1 + fast * (handling.cleanDrag - 1) : 1;
    const cushion = Math.max(0, 1 - clearance / 12);
    const dragAccel = (s.dragCoeff * cleanFactor + flapDrag + gearDrag + damageDrag) * this.speed * this.speed * altDensity
                    + s.inducedDrag * (cl * cl + gTurnLoad * gTurnLoad * 0.65) * 9.5 * (1 - 0.3 * cushion);

    // Side-slip restoring force (vertical stabilizer weathercocking)
    const sideAccel = -vRight * (1.8 + 0.012 * this.speed);

    // Combine accelerations (heavy aircraft like P-47 / Fw 190 accelerate noticeably faster in dives!)
    const diveBoost = _fwd.y < -0.1 ? (1 + (-_fwd.y) * ((s.diveFactor || 1.0) - 1.0) * 0.75) : 1.0;
    // Above ~45° climb (_fwd.y >= 0.72), shed the arcade thrust excess completely and cap remaining
    // climb thrust strictly below gravity so NO aircraft can sustain a 45°-90° climb even with WEP.
    // At moderate climb angles (15°-35°), calibrate sustained climb rate against each aircraft's
    // historical climbRate (scaled up for brisk arcade-sim pacing). During high-speed zoom climbs
    // (> 85% maxSpeed), fade excess-Vy braking and cap climbGravity at thrustAccel so kinetic energy
    // converts cleanly into altitude; jets also retain extra high-speed zoom thrust (P = F * v).
    const steepFactor = _fwd.y > 0 ? Math.min(1, _fwd.y / 0.72) : 0;
    const maxClimbThrust = Math.min(thrustAccel * 0.085, 4.8);
    let climbGravity = 0;
    if (steepFactor > 0 && vFwd > 0.5) {
      const steepCut = steepFactor * Math.max(0, thrustAccel - maxClimbThrust);
      const climbBand = Math.sin(steepFactor * Math.PI);
      const targetVy = (s.climbRate || 15) * 5.125 * this.effThrottle * altPowerFactor * power * (1 - 0.75 * this.stallTipOver);
      const vyDiff = (vFwd * _fwd.y) - targetVy;
      const zoomFrac = Math.max(0, Math.min(1.2, (vFwd - s.maxSpeed * 0.85) / (s.maxSpeed * 0.25)));
      const jetZoomKeep = s.jet ? Math.min(1, zoomFrac) * Math.max(0, thrustAccel - maxClimbThrust) * 0.55 : 0;
      let climbTrim;
      if (vyDiff > 0) {
        const fade = Math.max(0.1, 1 - 0.85 * Math.min(1, zoomFrac));
        climbTrim = Math.min(thrustAccel * 1.1 * fade, vyDiff * 3.2 * fade) * climbBand;
      } else {
        climbTrim = Math.max(-thrustAccel * 1.8, vyDiff * 3.2) * climbBand;
      }
      climbGravity = Math.min(thrustAccel, steepCut + climbTrim) - jetZoomKeep;
    }
    // Fade arcade acceleration above cruise. At rated speed, full power
    // balances clean drag; thin air must not give unlimited excess thrust.
    // Keep WEP and altitude bonuses modest at the top end, and leave
    // gravity free to accelerate the aircraft past maxSpeed in a dive.
    const ratedDrag = s.dragCoeff * s.maxSpeed * s.maxSpeed * altDensity;
    const topPower = this.effThrottle * altPowerFactor;
    const ratedThrust = ratedDrag * power * (topPower - 0.6 * Math.max(0, topPower - 1));
    const availableThrust = thrustAccel - climbGravity;
    let forwardThrust = availableThrust - fast * Math.max(0, availableThrust - ratedThrust);
    // Carry runway thrust through rotation, then ease in the airborne
    // acceleration (including climb assist) without masking drag or gravity.
    if (this.takeoffBlend < 1) {
      // Match net acceleration at rotation despite the flight drag scale.
      // Never compensate for drag when the pilot cuts power.
      const scaleGap = ((1 - RUNWAY_DRAG_SCALE) * (s.dragCoeff + flapDrag) + gearDrag)
        * Math.min(this.rotationSpeed, this.speed) ** 2;
      const t = this.takeoffBlend;
      // Fade the extra runway acceleration over the first second after rotation.
      const carry = this.rotationBoost * (1 - THREE.MathUtils.smoothstep(t * 12, 0, 1));
      const launchThrust = this.runwayThrust * this.effThrottle * power
        + Math.min(1, this.effThrottle * power) * (scaleGap + carry);
      forwardThrust -= Math.max(0, forwardThrust - launchThrust) * (1 - t * t * (3 - 2 * t));
      this.takeoffBlend = Math.min(1, t + dt / 12);
    }
    const acc = _v1.set(0, -9.81 * diveBoost, 0); // Gravity (real energy trade: climb loses speed, dive gains speed!)
    acc.addScaledVector(_fwd, forwardThrust - dragAccel);
    acc.addScaledVector(_up, liftAccel);
    acc.addScaledVector(_right, sideAccel);

    // Also blend velocity gently toward nose direction proportional to lift authority (keeps AoA realistic & prevents deep-stall lock)
    const alignRate = Math.min(1, dt * (2.6 * liftEff));
    const beforeUp = this.vel.dot(_up);
    const speedBefore = this.vel.length();
    this.vel.addScaledVector(acc, dt);
    if (this.vel.length() > 20) {
      _v2.copy(_fwd).multiplyScalar(this.vel.length());
      const alignBlend = this.stallAmount < 0.55 ? (alignRate * 0.35) : Math.min(0.18, dt * 0.9);
      const pushAssist = 1 - 0.6 * THREE.MathUtils.smoothstep(-liftAccel, 0, 2 * 9.81);
      this.vel.lerp(_v2, alignBlend * pushAssist);
    }

    // Include nose alignment in the load budget. Soften negative proper
    // acceleration below -2 G, approaching -3 G without clipping gravity.
    const pathG = (this.vel.dot(_up) - beforeUp) / (9.81 * dt) + _up.y;
    const limitedG = pathG < -2 ? -2 - Math.tanh(-2 - pathG) : pathG;
    if (pathG < -2) this.vel.addScaledVector(_up, (limitedG - pathG) * 9.81 * dt);

    // Clamp max dive speed slightly (terminal drag wall)
    const vne = s.diveLimit ?? s.maxSpeed * 1.26;
    if (this.vel.length() > vne) {
      this.vel.setLength(vne);
    }

    // G-Force calculation (normal acceleration felt by pilot in +up axis)
    const normalAcc = (acc.dot(_up) + 9.81 * _up.y) / 9.81;
    const pitchG = 1 + (pRate * this.speed) / 9.81;
    const targetG = limitedG < 0 ? limitedG : Math.min(10, Math.max(0, normalAcc * 0.4 + pitchG * 0.6));
    this.gForce += (targetG - this.gForce) * Math.min(1, dt * 8);
    this.stressWings(dt);
    if (!this.alive) return;

    // Gentle flare only during a gear-down approach. Pushing forward overrides it.
    if (cushion > 0 && this.gearLocked && this.vel.y < -2 && this.vel.y >= -22
        && this.speed < s.stallSpeed * 2.55 && this.inPitch > -0.3
        && Math.abs(this.rollAngle) < 0.45 && Math.abs(this.pitchAngle) < 0.32 && this.nearRunway) {
      this.vel.y += Math.min(-2 - this.vel.y, 6 * cushion * dt);
    }

    // Integrate position
    this.pos.addScaledVector(this.vel, dt);
    if (checkFlakContact(this, dt)) return;

    // Expanded arena soft boundary (turn back gently if > 11500m from center)
    const distCenter = Math.hypot(this.pos.x, this.pos.z);
    if (distCenter > 11500) {
      const pull = (distCenter - 11500) * 0.02;
      this.pos.x -= (this.pos.x / distCenter) * pull;
      this.pos.z -= (this.pos.z / distCenter) * pull;
    }
    // Realistic per-aircraft service ceiling: gently level nose if pushed above historical ceiling
    if (this.pos.y > ceiling) {
      const excess = Math.min(1, (this.pos.y - ceiling) / 400);
      if (this.vel.y > 0) this.vel.y *= (1 - excess * Math.min(1, dt * 3.0));
      if (_fwd.y > 0.05) {
        this.angVelP -= excess * _fwd.y * dt * 1.8;
      }
      if (this.pos.y > ceiling + 500) this.pos.y = ceiling + 500;
    }

    // Terrain & Airfield Landing Check (landings ONLY possible on an airfield!)
    const surface = groundSurfaceY(this.pos.x, this.pos.z);
    if (this.pos.y < surface + 2.5) {
      const af = (typeof getAirfieldAt === 'function') ? getAirfieldAt(this.pos.x, this.pos.z) : null;
      const gearLocked = this.gearLocked;
      const safeTouchdown = af
        && (gearLocked ? this.vel.y >= -22 : this.vel.y > -7.5)
        && Math.abs(this.rollAngle) < 0.45
        && this.pitchAngle > -0.32 && this.pitchAngle < 0.48
        && this.speed < s.stallSpeed * 2.55;

      if (safeTouchdown && gearLocked) {
        // Forgive firm landings. Severe impacts collapse the gear into a belly slide.
        const sink = -this.vel.y;
        if (sink > 15) {
          this.takeDamage(s.hp * (sink - 15) * 0.035, null, false, 'fuselage');
          if (!this.alive) return;
          if (sink > 18) {
            if (this.isPlayer) sound.stopGear();
            this.gearDown = false;
            this.gearProgress = 0;
            this.syncGearVisual();
            this.throttle = 0;
          }
        }
        this.onGround = true;
        this.speed = Math.hypot(this.vel.x, this.vel.z);
        this.setGroundAttitude(_euler.setFromQuaternion(this.quat, 'YXZ').y);
        this.pos.y = surface + this.groundClearance();
        this.vel.y = 0;
        this.wep = false;
        this.stallAmount = 0;
        if (typeof sound !== 'undefined') {
          const touchIntensity = (this.speed / Math.max(20, s.stallSpeed * 1.4)) * 0.65
            + (Math.max(0, sink) / 14) * 0.55;
          if (this.isPlayer) {
            if (this.gearDown) sound.playTireScreech(touchIntensity);
            else sound.playBellyScrape(touchIntensity);
          } else if (this.gearDown && playerPlane && playerPlane.alive) {
            const d = this.pos.distanceTo(playerPlane.pos);
            if (d < 550) {
              _right.set(1, 0, 0).applyQuaternion(playerPlane.quat);
              const pan = _v1.copy(this.pos).sub(playerPlane.pos).normalize().dot(_right);
              sound.playDistantTireScreech(touchIntensity, d, pan);
            }
          }
        }
        spawnParticle(this.pos, 'smoke', false);
      } else if (safeTouchdown && !gearLocked && this.speed < s.stallSpeed * 1.9) {
        // Emergency belly landing on airfield runway
        if (this.isPlayer) sound.stopGear();
        this.takeDamage(s.hp * 0.22, null, false, 'fuselage');
        if (!this.alive) return;
        this.gearDown = false;
        this.gearProgress = 0;
        this.syncGearVisual();
        this.onGround = true;
        this.pos.y = surface + 1.0;
        this.speed = Math.hypot(this.vel.x, this.vel.z);
        this.vel.y = 0;
        this.wep = false;
        this.throttle = 0;
        if (this.isPlayer && typeof sound !== 'undefined') {
          sound.playBellyScrape(this.speed / Math.max(20, s.stallSpeed * 1.3));
        }
        for (let k = 0; k < 5; k++) spawnParticle(this.pos, 'spark', false);
      } else {
        const c = L().causes;
        const impactCause = getTerrainHeight(this.pos.x, this.pos.z) <= 0
          ? c.waterCrash
          : af ? c.hardLanding
          : this.stallAmount > 0.55 ? c.stallCrash
          : c.ground;
        this.kill(this.recentAttacker(), impactCause, true);
        return;
      }
    }

    if (this.onGround && this.airfieldPlan) {
      this.airfieldPlan.phase = 'service';
      airfieldEvent(this, 'landed');
    }

    // Euler angles for instruments
    _euler.setFromQuaternion(this.quat, 'YXZ');
    this.pitchAngle = _euler.x;
    this.rollAngle = _euler.z;

    // Spin propeller(s) — counter-rotating twin props on P-38, twin props on Me 410!
    // Windmills slowly when engine is shut off in flight; heavy inertia during restart.
    let targetAirSpin = this.speed * 0.14;
    if (this.engineRunning && power > 0) {
      if (this.engineStartTimer > 0.85) {
        const elapsed = (this.engineStartDur || 2.6) - this.engineStartTimer;
        targetAirSpin = Math.max(targetAirSpin, 5 + 7 * Math.max(0, Math.sin(elapsed * 12)));
      } else {
        targetAirSpin = 28 + this.effThrottle * 45;
      }
    }
    this.propSpinRate += (targetAirSpin - this.propSpinRate) * Math.min(1, dt * 1.8);
    this.syncPropVisual();
    const spinStep = dt * this.propSpinRate;
    if (this.propGroup.userData && this.propGroup.userData.twinProps) {
      this.propGroup.userData.twinProps[0].rotation.z += spinStep;
      this.propGroup.userData.twinProps[1].rotation.z += this.spec.twinBoom ? -spinStep : spinStep;
    } else {
      this.propGroup.rotation.z += spinStep;
    }

    // Damage smoke trail (triggers on hull OR engine damage!)
    const badEngine = this.parts.engine < 65;
    if (this.hp < this.spec.hp * 0.65 || badEngine || this.engineFire > 0) {
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        const burning = this.engineFire > 0 || this.hp < this.spec.hp * 0.3;
        this.smokeTimer = burning ? 0.035 : 0.075;
        spawnParticle(this.pos, burning ? 'fire' : 'smoke');
      }
    }

    // High-altitude Contrails (Kondensstreifen above 4,500 m — twin ribbons on Me 262!)
    this.contrailTimer -= dt;
    if (this.pos.y > 4500 && this.throttle > 0.25 && this.parts.engine > 10) {
      if (this.contrailTimer <= 0) {
        this.contrailTimer = 0.065;
        const intensity = Math.min(1, (this.pos.y - 4500) / 1400);
        const offsets = s.flyingWing ? [[-s.jetSpacing, s.jetHeight, s.jetOutletZ], [s.jetSpacing, s.jetHeight, s.jetOutletZ]]
          : this.isTwin
          ? [[-2.35, -0.35, 2.2], [2.35, -0.35, 2.2]]
          : [[0, 0.05, 4.3]];
        const curPts = offsets.map(([ox, oy, oz]) =>
          new THREE.Vector3(ox, oy, oz).applyQuaternion(this.quat).add(this.pos)
        );
        if (this.prevContrailPts && this.prevContrailPts.length === curPts.length) {
          for (let c = 0; c < curPts.length; c++) {
            spawnTrailSegment(this.prevContrailPts[c], curPts[c], 'contrail', intensity);
          }
        }
        this.prevContrailPts = curPts;
      }
    } else {
      this.prevContrailPts = null;
    }

    // Share a single pair of ribbons between high-G and high-AoA turns.
    if (this.onGround) this.buffet = 0;
    this.vortexTimer -= dt;
    const vortex = Math.max((Math.abs(this.gForce) - 4.2) / 3, (this.buffet - 0.25) / 0.75);
    if (!this.onGround && vortex > 0 && this.speed > s.stallSpeed * 1.35 && this.stallAmount < 0.7 &&
        (this.isPlayer || typeof camera === 'undefined' || this.pos.distanceToSquared(camera.position) < 1800 ** 2)) {
      if (this.vortexTimer <= 0) {
        this.vortexTimer = 0.035;
        for (let i = 0; i < 2; i++) {
          const tip = _v1.set((i ? 1 : -1) * this.halfSpan, this.wingY + 0.35,
            this.wingZ + (s.flyingWing ? 3.4 : s.id === 'me262' ? 1.15 : 0.15)).applyQuaternion(this.quat).add(this.pos);
          if (this.vortexActive) spawnTrailSegment(this.vortexTips[i], tip, 'vortex', Math.min(1, vortex));
          this.vortexTips[i].copy(tip);
        }
        this.vortexActive = true;
      }
    } else {
      this.vortexActive = false;
    }

    // Weapons cooldown & firing
    if (this.mgCooldown > 0) this.mgCooldown -= dt;
    if (this.cannonCooldown > 0) this.cannonCooldown -= dt;

    // Me 262 has only 4× 30mm MK 108 cannons — allow firing them with either MG or Cannon trigger!
    const infAmmo = inputOpts.infiniteAmmo || gameMode === 'practice';
    const wantsCannon = this.fireCannon || (s.mgAmmo === 0 && this.fireMG);
    if (this.fireMG && s.mgAmmo > 0 && (this.mgAmmo > 0 || infAmmo) && this.mgCooldown <= 0) {
      this.mgCooldown = s.mgRate;
      const mgShots = Math.min(s.mgOffsets?.length ?? 2, infAmmo ? Infinity : this.mgAmmo);
      if (!infAmmo) this.mgAmmo -= mgShots;
      if (this.isPlayer) {
        practiceStats.shots += mgShots;
        this.shotsMG += mgShots;
        this.shotsSinceLastKill += mgShots;
      }
      fireProjectile(this, false, mgShots);
      if (this.isPlayer) sound.playGun(false, s.id);
      else if (playerPlane && playerPlane.alive) {
        const d = this.pos.distanceTo(playerPlane.pos);
        if (d < 950) {
          _right.set(1, 0, 0).applyQuaternion(playerPlane.quat);
          const pan = _v1.copy(this.pos).sub(playerPlane.pos).normalize().dot(_right);
          sound.playDistantGun(false, s.id, d, pan);
        }
      }
    }
    if (wantsCannon && s.cannonAmmo > 0 && (this.cannonAmmo > 0 || infAmmo) && this.cannonCooldown <= 0) {
      this.cannonCooldown = s.cannonRate;
      const cShots = Math.min(s.cannonOffsets?.length ?? (s.id === 'me262' ? 2 : 1),
        infAmmo ? Infinity : this.cannonAmmo);
      if (!infAmmo) this.cannonAmmo -= cShots;
      if (this.isPlayer) {
        practiceStats.shots += cShots;
        this.shotsCannon += cShots;
        this.shotsSinceLastKill += cShots;
      }
      fireProjectile(this, true, cShots);
      if (s.cannonRecoil) this.vel.addScaledVector(_fwd, -s.cannonRecoil);
      if (this.isPlayer) sound.playGun(true, s.id);
      else if (playerPlane && playerPlane.alive) {
        const d = this.pos.distanceTo(playerPlane.pos);
        if (d < 950) {
          _right.set(1, 0, 0).applyQuaternion(playerPlane.quat);
          const pan = _v1.copy(this.pos).sub(playerPlane.pos).normalize().dot(_right);
          sound.playDistantGun(true, s.id, d, pan);
        }
      }
    }

    this.syncControlSurfaces(dt);
    this.syncMesh();
  }

  stepDying(dt) {
    if (this.alive || !this.dyingMode) return;
    this.dyingTimer += dt;
    this.stepWingDebris(dt);

    // Uncontrolled crash physics depending on failure mode
    this.vel.y -= 13.5 * dt;
    this.vel.multiplyScalar(1 - dt * 0.12);
    this.pos.addScaledVector(this.vel, dt);

    let pSpin = -0.45, rSpin = 0.8 * this.dyingSpinDir, ySpin = 0.25 * this.dyingSpinDir;
    if (this.dyingMode === 'wing_loss') {
      // Violent flat-spin / corkscrew roll toward the broken wing
      pSpin = -0.35;
      rSpin = 3.6 * this.dyingSpinDir;
      ySpin = 1.4 * this.dyingSpinDir;
    } else if (this.dyingMode === 'engine_fire') {
      // Burning nose-heavy spiral dive
      pSpin = -0.65;
      rSpin = 1.35 * this.dyingSpinDir;
      ySpin = 0.4 * this.dyingSpinDir;
    } else if (this.dyingMode === 'control_loss') {
      // Uncontrolled heavy nose-down dive / lazy roll
      pSpin = -0.55;
      rSpin = 0.55 * this.dyingSpinDir;
      ySpin = 0.15 * this.dyingSpinDir;
    }
    _qStep.setFromEuler(new THREE.Euler(pSpin * dt, ySpin * dt, -rSpin * dt, 'YXZ'));
    this.quat.multiply(_qStep).normalize();
    this.propGroup.rotation.z += dt * (this.dyingMode === 'engine_fire' ? 4 : 18);

    // Trailing fire & thick black smoke during descent
    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = 0.03;
      spawnParticle(this.pos, this.dyingMode === 'engine_fire' ? 'fire' : 'smoke');
      if (this.dyingMode === 'engine_fire' && Math.random() < 0.55) spawnParticle(this.pos, 'smoke');
    }

    this.syncMesh();

    // Impact terrain or timeout -> final crash explosion!
    const groundH = Math.max(0, getTerrainHeight(this.pos.x, this.pos.z));
    if (this.pos.y <= groundH + 3.0 || this.dyingTimer > 18.0) {
      if (this.debris) scene.remove(this.debris.panel);
      this.debris = null;
      this.dyingMode = null;
      this.mesh.visible = false;
      for (let i = 0; i < 20; i++) spawnParticle(this.pos, i < 11 ? 'fire' : 'smoke', true);
      if (playerPlane) sound.playExplosion(this.pos.distanceTo(playerPlane.pos));
      if (typeof checkMatchEnd === 'function') checkMatchEnd();
    }
  }

  setGroundAttitude(yaw) {
    // Keep the tail down at taxi speed; smoothly lift it during the takeoff roll.
    const lift = THREE.MathUtils.smoothstep(this.speed / this.spec.stallSpeed, 0.20, 0.75);
    const rotation = this.speed > this.rotationSpeed * 0.72 && this.inPitch > 0.10
      ? Math.min(0.11, this.inPitch * 0.12) : 0;
    this.pitchAngle = this.gearLocked
      ? Math.max(rotation, this.gearGroup.userData.restPitch * (1 - lift)) : 0;
    this.rollAngle = 0;
    this.quat.setFromEuler(_euler.set(this.pitchAngle, yaw, 0, 'YXZ'));
  }

  groundClearance() {
    return 1 + (this.gearGroup.userData.rideHeight(this.pitchAngle) - 1) * this.gearProgress;
  }

  syncMesh() {
    this.mesh.position.copy(this.pos);
    this.mesh.quaternion.copy(this.quat);
  }

  takeDamage(amount, attacker, isCannon = false, zone = 'fuselage', fromWeapon = false) {
    if (!this.alive) return;
    // Armor reduces MG damage strongly; 20mm cannons penetrate armor much better
    const armorFactor = isCannon ? (this.spec.armor * 0.45) : this.spec.armor;
    let effDmg = amount * (1 - armorFactor);

    // Realistic hit-zone multipliers & component damage
    // Twins: a generic engine hit (flak) strikes either engine.
    let engineKey = null;
    if (zone === 'engine' || zone === 'engineL' || zone === 'engineR') {
      engineKey = !this.isTwin ? 'engine'
        : zone === 'engine' ? (Math.random() < 0.5 ? 'engineL' : 'engineR') : zone;
      zone = 'engine';
    }
    if (engineKey) {
      // Liquid-cooled inline engines suffer heavy damage; air-cooled radials (Fw 190 / P-47) are far tougher!
      const engMult = this.spec.radial ? 1.05 : 1.48;
      effDmg *= engMult;
      this.damageEngine(engineKey, effDmg * (this.spec.radial ? 0.55 : 1.05));
    } else if (zone === 'cockpit') {
      effDmg *= 1.65;
    } else if (zone === 'wingL' || zone === 'wingR') {
      effDmg *= 0.65; // wing hits are less immediately fatal than engine/cockpit
      this.parts[zone] = Math.max(0, this.parts[zone] - (effDmg / this.spec.hp) * 145);
      if (attacker && (!attacker.isFlak || !this.wingAttackers[zone])) {
        this.wingAttackers[zone] = attacker;
      }
      this.updateWingDamage(zone);
    } else if (zone === 'tail') {
      effDmg *= 0.90;
      this.parts.tail = Math.max(0, this.parts.tail - (effDmg / this.spec.hp) * 175);
    }

    this.hp -= effDmg;
    if (attacker && (!attacker.isFlak || !this.lastAttacker)) {
      this.lastAttacker = attacker;
      this.lastAttackerTime = performance.now();
    }
    if (!this.isPlayer) {
      this.aiHitTimer = 3.2;
    }
    if (this.isPlayer) {
      if (fromWeapon) sound.playImpact(zone, isCannon || attacker?.isFlak);
      else sound.playHit(true);
      flashDamage();
    } else if (attacker && attacker.isPlayer) {
      const ffHit = !isHostile(attacker, this);
      if (!ffHit) {
        practiceStats.hits++;
        if (gameMode === 'practice') updateScoreUI();
      }
      sound.playHit(ffHit);
      showHitMarker(ffHit ? 'friendlyFire' : zone);
    }
    if (wingKeys.includes(zone) && this.parts[zone] === 0) {
      this.breakWing(zone, attacker);
      return;
    }
    if (this.hp <= 0) {
      // Choose realistic death cause & crash behavior based on flight state, fatal hit zone & weapon
      const c = L().causes;
      let causeLabel = c.structural;
      let mode = 'control_loss';
      let explodeNow = false;

      if (this.onGround) {
        explodeNow = true;
        mode = 'engine_fire';
        if (attacker) {
          if (attacker.isFlak) {
            causeLabel = c.flak;
          } else if ((isCannon && (zone === 'engine' || zone === 'fuselage') && Math.random() < 0.55) || this.hp <= -32) {
            causeLabel = c.groundKillExplosion;
          } else if (zone === 'engine' || this.engineFire > 0) {
            causeLabel = c.groundKillFire;
          } else {
            causeLabel = c.groundKill;
          }
        } else {
          causeLabel = this.engineFire > 0 ? c.groundFire : c.ground;
        }
      } else if ((isCannon && (zone === 'engine' || zone === 'fuselage') && Math.random() < 0.55) || this.hp <= -32) {
        causeLabel = c.explosionAir;
        explodeNow = true;
      } else if (this.engineFire > 0) {
        causeLabel = c.engineFire;
        mode = 'engine_fire';
      } else if (zone === 'engine' || this.enginePower === 0) {
        causeLabel = c.engineDestroyed;
        mode = 'engine_fire';
      } else if (zone === 'cockpit') {
        causeLabel = c.pilotKo;
        mode = 'control_loss';
      } else if (zone === 'tail') {
        causeLabel = c.tailDestroyed;
        mode = 'control_loss';
      } else if (this.parts.tail <= 0) {
        causeLabel = c.controlLoss;
        mode = 'control_loss';
      } else if (!attacker && this.pos.y < groundSurfaceY(this.pos.x, this.pos.z) + 4) {
        causeLabel = c.hardLanding;
        explodeNow = true;
      } else {
        explodeNow = Math.random() < 0.4;
        causeLabel = explodeNow ? c.explosion : c.structural;
        mode = 'engine_fire';
      }

      const creditAttacker = attacker || this.recentAttacker();
      const reason = creditAttacker
        ? (creditAttacker.isFlak ? `${c.flak} (${creditAttacker.callsign})` : `${causeLabel} (${creditAttacker.callsign})`)
        : causeLabel;
      this.kill(creditAttacker, reason, explodeNow, mode);
      if (explodeNow) this.playCrashScream();
    }
  }

  playCrashScream() {
    if (!this.isPlayer || this.crashScreamPlayed) return;
    // A fatal collision may also trigger an explosive damage event.
    if (!this.alive) this.crashScreamPlayed = true;
    sound.playWilhelm();
  }

  kill(attacker, reason, explodeNow = true, crashMode = 'engine_fire') {
    if (!this.alive) return;
    if (['return','hold','final','goAround'].includes(this.airfieldPlan?.phase)) airfieldEvent(this, 'lost');
    this.alive = false;
    this.syncJetExhaust(0);
    if (this.isPlayer) sound.stopGear();
    if (this.cockpit) this.cockpit.group.visible = false;
    this.canopyMesh.visible = true;
    this.respawnTimer = gameMode === 'practice' ? 3.5 : 6.5;

    if (explodeNow) {
      this.dyingMode = null;
      this.mesh.visible = false;
      for (let i = 0; i < 20; i++) spawnParticle(this.pos, i < 11 ? 'fire' : 'smoke', true);
      if (playerPlane) sound.playExplosion(this.pos.distanceTo(playerPlane.pos));
    } else {
      // Plane stays visible and spirals/burns down until ground impact!
      this.dyingMode = crashMode;
      this.dyingTimer = 0;
      if (crashMode !== 'wing_loss') this.dyingSpinDir = Math.random() < 0.5 ? -1 : 1;
      for (let i = 0; i < 6; i++) spawnParticle(this.pos, crashMode === 'engine_fire' ? 'fire' : 'smoke', true);
    }

    // Score & Killfeed
    const sideOf = (e) => (typeof displaySide === 'function' ? displaySide(e) : e.side);
    if (attacker && attacker.isFlak) {
      addKillFeed(`${attacker.callsign} 💥 ${this.callsign} · ${L().causes.flak}`, sideOf(attacker));
    } else if (attacker && (!isHostile(attacker, this) ||
        (gameMode === 'flight' && arenaFlight.active && !arenaFlight.squadTraining() && arenaFlight.sameSquad(attacker, this)))) {
      // One penalty even if the victim is both a teammate and a squadmate.
      const cost = attacker === playerPlane && attacker !== this ? logbook.penalizeTeamKill() : 0;
      addKillFeed(`${attacker.callsign} ⚠ ${L().friendlyFireTag} · ${this.callsign}${cost ? ` · −${cost} ★` : ''}`, 'axis');
    } else if (attacker && isHostile(attacker, this)) {
      attacker.kills++;
      // Capture the roster at the kill and update earned marks before the next frame.
      if (attacker === playerPlane && typeof logbook !== 'undefined') logbook.sample(attacker, 0, !this.arenaBot);
      if (typeof attacker.syncVictoryMarks === 'function') attacker.syncVictoryMarks();
      if (gameMode === 'team') {
        if (attacker.side === 'allied') scores.allied++;
        else scores.axis++;
      }
      const causeText = reason.split(' (')[0];
      addKillFeed(`${attacker.callsign} ✈ ${this.callsign} · ${causeText}`, sideOf(attacker));
      if (attacker.isPlayer && typeof showKillBanner === 'function') {
        const dist = Math.round(attacker.pos.distanceTo(this.pos));
        showKillBanner(L().killBannerTitle, `${this.callsign} · ${this.spec.name}`, `${causeText} · ${dist} m`);
      }
      if (gameMode !== 'flight' && attacker.isPlayer && typeof triggerKillMine === 'function') {
        triggerKillMine(attacker, this, causeText);
        attacker.shotsSinceLastKill = 0;
      }
    } else {
      addKillFeed(`${this.callsign} · ${reason}`, sideOf(this));
    }
    updateScoreUI();

    if (this.localBot) arenaFlight.down(attacker, reason, this);
    if (this.isPlayer) {
      if (gameMode === 'flight') flight.down(attacker, reason);
      showDeathScreen(reason);
    } else {
      checkMatchEnd();
    }
  }
}
