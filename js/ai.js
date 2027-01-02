'use strict';

/* ============================================================================
   7. AI PILOT CONTROLLER (Tactical Energy-Aware WWII Dogfight AI)
   ============================================================================ */
let aiDifficulty = (() => {
  try {
    const v = localStorage.getItem('dogfight44_ai_diff');
    if (['rookie','veteran','ace','legend'].includes(v)) return v;
  } catch (_) {}
  return 'veteran';
})();

// Return below these remaining percentages. Structure = weakest wing or tail.
const RETURN_LIMITS = {
  aggressive:    { ammo: 0,  hp: 15, engine: 25, structure: 15 },
  turn:          { ammo: 8,  hp: 30, engine: 35, structure: 45 },
  ace:           { ammo: 10, hp: 35, engine: 45, structure: 30 },
  adaptive:      { ammo: 15, hp: 50, engine: 60, structure: 40 },
  energy:        { ammo: 18, hp: 40, engine: 65, structure: 35 },
  veteran:       { ammo: 20, hp: 55, engine: 60, structure: 45 },
  technical:     { ammo: 25, hp: 60, engine: 70, structure: 50 },
  unpredictable: null
};

function setPilotProfile(ai, personality) {
  ai.personality = personality;
  // Roll once per pilot, not on every tick or after each repair.
  if (personality === 'unpredictable') {
    const hp = 20 + Math.floor(Math.random() * 41);
    ai.returnLimits = { ammo: 5 + Math.random() * 25, hp, engine: hp + 10, structure: hp - 5 };
  } else {
    ai.returnLimits = RETURN_LIMITS[personality] ?? RETURN_LIMITS.adaptive;
  }
}

function assignBattlePilot(ai) {
  // Only specialists override the aircraft's native maneuver style.
  const style = PILOT_STYLES[ai.spec.id];
  const profiles = Object.keys(RETURN_LIMITS).filter(profile =>
    profile === style || (profile !== 'turn' && profile !== 'energy'));
  setPilotProfile(ai, profiles[Math.floor(Math.random() * profiles.length)]);
}

function needsAirfieldService(ai) {
  // Duel pilots stay in combat even when damaged or out of ammunition.
  // Runway starts use the independent onGround path in updateAI.
  if (gameMode === 'duel') return false;
  const limits = ai.returnLimits ?? RETURN_LIMITS.adaptive;
  const capacity = ai.spec.mgAmmo + ai.spec.cannonAmmo;
  const remaining = ai.mgAmmo + ai.cannonAmmo;
  const lowAmmo = !inputOpts.infiniteAmmo && capacity > 0 &&
    (remaining === 0 || remaining * 100 < capacity * limits.ammo);
  return lowAmmo || ai.hp * 100 < ai.spec.hp * limits.hp || ai.parts.engine < limits.engine ||
    Math.min(ai.parts.wingL, ai.parts.wingR, ai.parts.tail) < limits.structure;
}

const AI_PROFILES = {
  rookie: {
    tracking: 0.61,
    resp: 3.4,
    aimResp: 5.8,
    aimGain: 3.8,
    maxPitch: 0.78,
    gLimit: 4.8,
    evadeChance: 0.35,
    evadeDist: 420,
    useFlaps: false,
    useBnZ: false,
    fireRangeMG: 620,
    fireRangeCannon: 460,
    fireCos: -0.980,
    leadError: 0.045,
    burstLen: 1.05,
    burstPause: 0.45
  },
  veteran: {
    tracking: 0.72,
    resp: 5.6,
    aimResp: 9.8,
    aimGain: 4.3,
    maxPitch: 0.94,
    gLimit: 6.8,
    evadeChance: 0.88,
    evadeDist: 550,
    useFlaps: true,
    useBnZ: true,
    fireRangeMG: 760,
    fireRangeCannon: 600,
    fireCos: -0.976,
    leadError: 0.012,
    burstLen: 1.60,
    burstPause: 0.14
  },
  ace: {
    tracking: 0.9,
    resp: 7.6,
    aimResp: 12.5,
    aimGain: 5.1,
    maxPitch: 1.0,
    gLimit: 8.2,
    evadeChance: 1.0,
    evadeDist: 640,
    useFlaps: true,
    useBnZ: true,
    fireRangeMG: 900,
    fireRangeCannon: 740,
    fireCos: -0.976,
    leadError: 0.002,
    burstLen: 2.30,
    burstPause: 0.08
  }
};

AI_PROFILES.legend = {
  ...AI_PROFILES.ace, tracking: 1, resp: 10, aimResp: 16, aimGain: 5.6, evadeDist: 760,
  leadError: 0, burstPause: 0.05, fireCos: -0.985
};
const _aiTmp1 = new THREE.Vector3();
const _aiTmp2 = new THREE.Vector3();
const _aiEnemyFwd = new THREE.Vector3();

function computeIterativeLead(ai, target, projSpeed, gravMult, leadMult, out, drag = 0, accel = null) {
  const spd = Math.max(250, projSpeed);
  const flightTime = (dist) => typeof ballisticFlightTime === 'function'
    ? ballisticFlightTime(dist, spd, drag, 1.85)
    : Math.min(1.85, dist / spd);
  const d0 = ai.pos.distanceTo(target.pos);
  let t = Math.min(1.85, flightTime(d0) * leadMult);
  for (let it = 0; it <= 3; it++) {
    // Drag also slows the velocity inherited from the firing aircraft.
    const carry = drag ? Math.log1p(drag * spd * t) / (drag * spd) : t;
    out.copy(target.pos).addScaledVector(target.vel,t).addScaledVector(ai.vel,-carry);
    if (accel) out.addScaledVector(accel, 0.5 * Math.min(t,1.2) ** 2);
    out.y += 0.5 * 9.81 * gravMult * t * t;
    if (it < 3) t = Math.min(1.85, flightTime(out.distanceTo(ai.pos)) * leadMult);
  }
  return out;
}

function aimAtAircraft(ai, target, distance, prof, aim) {
  const s = ai.spec;
  const cannon = !s.mgAmmo || (ai.cannonAmmo > 0 && (distance < prof.fireRangeCannon || !ai.mgAmmo));
  const speed = cannon ? s.cannonSpeed : s.mgSpeed;
  const gravity = cannon ? s.cannonGravity ?? 1.15 : s.mgGravity ?? 1;
  const drag = typeof getWeaponBallistics === 'function'
    ? getWeaponBallistics(cannon ? s.cannonDmg : s.mgDmg, speed, cannon).drag : 0;
  const error = Math.sin(ai.aiManeuverTimer * 1.9 + ai.id) * prof.leadError;
  const d = ai.duelState;
  computeIterativeLead(ai, target, speed, gravity, 1 + error, aim, drag,
    d?.target === target && d.sample === ai.aiManeuverTimer ? d.accel : null);
}

// Deliberate suppression passes, separate from aircraft maneuver planning.
// Stationary ground targets allow longer bursts than moving aircraft,
// including rookie cannon-only fighters; pull-out stays above 210m AGL.
const FLAK_FIRE_RANGE_MG = 850;
const FLAK_FIRE_RANGE_CANNON = 700;
const STRIKE_RANGE = 1000;
const SPECIALIST = { radius: Infinity, threat: 200, cooldown: 3, ceiling: 2300 };
const MULTIROLE = { radius: 4200, threat: 850, cooldown: 10, ceiling: 1650 };

function strikeProfile(ai) {
  if (gameMode !== 'team') return null;
  return ai.spec.groundAttack ? SPECIALIST : ai.spec.multirole ? MULTIROLE : null;
}

// Lower cost wins. A player has no NPC landing plan, so also recognize
// a descending, gear-down approach near a runway. Heights are above terrain.
function strikeAircraftCost(p, distance) {
  if (p.onGround) return getAirfieldAt(p.pos.x, p.pos.z) ? distance * 0.6 : Infinity;
  const height = p.pos.y - Math.max(0, getTerrainHeight(p.pos.x, p.pos.z));
  if (p.airfieldPlan?.phase === 'final' ||
      (p.gearDown && (!p.spec.fixedGear || p.flaps) && p.vel.y < -1 && height < 450 && p.runwayDistance < 1800)) return distance * 0.7;
  return height < 250 ? distance : Infinity;
}

function planFlakAttack(ai, dt, agl, blocked, aircraft = null, aircraftCost = Infinity) {
  const profile = strikeProfile(ai);
  const strike = !!profile;
  const armed = (ai.spec.mgAmmo > 0 && (inputOpts.infiniteAmmo || ai.mgAmmo > 0)) ||
    (ai.spec.cannonAmmo > 0 && (inputOpts.infiniteAmmo || ai.cannonAmmo > 0));
  if (blocked || (!inputOpts.flakEnabled && !strike) || gameMode === 'practice' || !armed ||
      ai.onGround || ai.airfieldPlan || ai.hp < ai.spec.hp * 0.65 ||
      ai.speed < ai.stallReference * 1.5) {
    if (ai.flakAttack) ai.flakAttackCooldown = profile?.cooldown ?? 8;
    ai.flakAttack = null;
    return null;
  }
  let attack = ai.flakAttack;
  // Reconsider a long transit if an easier aircraft appears on the way.
  // Keep the objective locked during the actual pass and pull-out.
  if (strike && attack?.phase === 'approach' && attack.battery && aircraft &&
      aircraftCost < ai.pos.distanceTo(attack.battery.pos) * 0.45 && agl >= 260 && agl <= profile.ceiling) {
    attack = ai.flakAttack = null;
  }
  if (!attack) {
    if (ai.flakAttackCooldown > 0 || agl < 260 || agl > (profile?.ceiling ?? 1300)) return null;
    let battery = null, distance = profile?.radius ?? 3200;
    for (const fb of inputOpts.flakEnabled ? flakBatteries : []) {
      if (!fb.alive || !canDamageFlak(ai, fb)) continue;
      let d = ai.pos.distanceTo(fb.pos);
      if (strike && planes.some(p => p !== ai && p.alive && p.side === ai.side &&
          p.flakAttack?.battery === fb && p.flakAttack.phase !== 'egress')) d += 900;
      if (d < distance) { battery = fb; distance = d; }
    }
    // At comparable distances silence live guns first. A much closer aircraft
    // is worth a pass en route, even with batteries on the far side of the map.
    const followUp = ai.lastStrikeWasFlak && aircraft && ai.pos.distanceTo(aircraft.pos) < 2400;
    const moving = strike && aircraft && (!battery || followUp || aircraftCost < distance * 0.5) ? aircraft : null;
    if (moving) battery = null;
    const objective = moving || battery;
    if (!objective) return null;
    const direction = objective.pos.clone().sub(ai.pos);
    direction.y = 0;
    if (direction.lengthSq() < 1) return null;
    const direct = strike && direction.length() < 1650;
    direction.normalize();
    const entry = objective.pos.clone().addScaledVector(direction, -1500);
    entry.y = Math.max(objective.pos.y, getTerrainHeight(entry.x, entry.z)) + (strike ? 490 : 360);
    attack = ai.flakAttack = { battery, moving, direction, entry, phase: direct ? 'strafe' : 'approach', elapsed: 0 };
  }
  attack.elapsed += dt;
  const fb = attack.moving || attack.battery;
  if (attack.moving && attack.phase === 'approach') {
    attack.entry.copy(fb.pos).addScaledVector(attack.direction, -1500);
    attack.entry.y = Math.max(fb.pos.y, getTerrainHeight(attack.entry.x, attack.entry.z)) + 490;
  }
  const horizontal = Math.hypot(ai.pos.x - fb.pos.x, ai.pos.z - fb.pos.z);
  const ahead = (fb.pos.x - ai.pos.x) * attack.direction.x + (fb.pos.z - ai.pos.z) * attack.direction.z;
  const lost = attack.moving ? !isHostile(ai, fb) || !Number.isFinite(strikeAircraftCost(fb, horizontal))
    : !inputOpts.flakEnabled || !canDamageFlak(ai, fb);
  if (attack.phase !== 'egress' && (!fb.alive || lost || agl < 210 ||
      (attack.phase === 'strafe' && (horizontal < 450 || ahead < 0 || attack.elapsed > (strike ? 22 : 14))) ||
      (attack.phase === 'approach' && attack.elapsed > (strike ? 100 : 40)))) {
    if (strike && attack.phase === 'strafe') ai.lastStrikeWasFlak = !!attack.battery;
    attack.phase = 'egress';
    attack.elapsed = 0;
  }
  if (attack.phase === 'approach' && (ai.pos.distanceTo(attack.entry) < 240 || (strike && horizontal <= 1600))) {
    attack.phase = 'strafe';
    attack.elapsed = 0;
  }
  const aim = attack.entry.clone();
  let firing = false;
  if (attack.phase === 'strafe') {
    const cannon = ai.spec.cannonAmmo > 0 && (inputOpts.infiniteAmmo || ai.cannonAmmo > 0) &&
      (strike || ai.spec.mgAmmo === 0 || ai.mgAmmo <= 0 || ai.pos.distanceTo(fb.pos) < FLAK_FIRE_RANGE_CANNON);
    computeIterativeLead(ai, attack.moving || { pos: fb.pos, vel: new THREE.Vector3() },
      cannon ? ai.spec.cannonSpeed : ai.spec.mgSpeed,
      cannon ? (ai.spec.cannonGravity ?? 1.15) : (ai.spec.mgGravity ?? 1), 1, aim);
    firing = horizontal > 450;
  } else if (attack.phase === 'egress') {
    aim.copy(ai.pos).addScaledVector(attack.direction, 1000);
    aim.y = Math.max(ai.pos.y + 250, getTerrainHeight(aim.x, aim.z) + 400);
    if (attack.elapsed > 6) {
      ai.flakAttack = null;
      ai.flakAttackCooldown = profile?.cooldown ?? 15;
    }
  }
  return { battery: attack.battery, target: fb, aim, firing, strike };
}

function pulloutHeight(ai, strafing) {
  const sink = -ai.vel.y;
  if (sink <= 8) return 115;
  const floor = sink > 14 ? 185 : 110;
  const minimum = floor + sink * (strafing ? 1.5 : 3.2);
  const s = ai.spec;
  const speed = Math.max(ai.speed, sink);
  const sinDive = sink / speed;
  const rollTime = Math.max(0, Math.abs(ai.rollAngle) - 0.5) /
    (s.rollRate * Math.max(s.handling.rollFloor, 0.65));
  // Height lost while rolling upright, responding and flying the recovery arc.
  const arc = recoveryRadius(ai, speed) * (1 - Math.sqrt(1 - sinDive * sinDive));
  return Math.max(minimum, floor + sink * (rollTime + s.inertia + 0.55) + arc);
}

function climbReserveLow(ai) {
  if (ai.pitchAngle < 0.3 || ai.vel.y < 5) return false;
  const s = ai.spec;
  const skill = aiDifficulty === 'rookie' ? 0 : aiDifficulty === 'veteran' ? 1 : 2;
  const time = s.inertia + 0.45 + 0.25 * skill +
    ai.pitchAngle / (0.55 * s.pitchRate) + Math.abs(ai.rollAngle) / s.rollRate;
  // Integrate quadratic drag rather than extrapolating its initial peak
  // through an entire zoom climb. Allow for gravity without counting on WEP.
  const coast = ai.speed / (1 + s.dragCoeff * ai.speed * time);
  const predicted = coast - 9.81 * Math.sin(ai.pitchAngle) * time;
  return predicted < ai.stallReference * (1.32 + skill * 0.08);
}

function clearAircraftSight(a, b, distance) {
  if (distance > 1500) return false;
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  // Even a close pass can be hidden across a ridge. Skip high flights.
  const low = Math.min(a.y, b.y), high = Math.max(a.y, b.y);
  if (low < 650) {
    const steps = Math.max(2, Math.ceil(distance / 25));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (getTerrainHeight(a.x + dx*t, a.z + dz*t) >= a.y + dy*t) return false;
    }
  }
  if (distance <= 450 || high < 1140 || low > 6640 || (low > 2260 && high < 4160) ||
      typeof sightClouds === 'undefined') return true;
  for (const { centre: c, radius: r, range } of sightClouds) {
    if (distance <= range || c.y + r.y < low || c.y - r.y > high) continue;
    // Closest point on the sight segment in unit-ellipsoid coordinates.
    const x = (a.x-c.x)/r.x, y = (a.y-c.y)/r.y, z = (a.z-c.z)/r.z;
    const u = dx/r.x, v = dy/r.y, w = dz/r.z;
    const t = Math.max(0, Math.min(1, -(x*u + y*v + z*w)/(u*u + v*v + w*w)));
    if ((x+t*u)**2 + (y+t*v)**2 + (z+t*w)**2 <= 1) return false;
  }
  return true;
}

// One scan schedule per pilot, not per opponent. Noise brings the next
// glance forward but supplies neither a bearing nor a firing solution.
function checkingSix(ai, other, distance) {
  const now = ai.aiManeuverTimer;
  const skill = { rookie: 0, veteran: 1, ace: 2, legend: 3 }[aiDifficulty] ?? 1;
  const interval = 8 - 1.65 * skill;
  if (ai.nextLookBack == null) ai.nextLookBack = now + interval * (0.5 + (ai.id % 7) / 14);
  if (now < ai.lookBackUntil) return true;
  if (now >= ai.nextLookBack) {
    ai.lookBackUntil = now + 0.32 + skill * 0.08;
    ai.nextLookBack = now + interval;
    return true;
  }
  if (now >= ai.lookBackUntil + 1 && other.throttle > 0.15 && other.parts.engine > 0 &&
      distance < 180 + 420 * other.throttle) {
    ai.nextLookBack = Math.min(ai.nextLookBack, now + 1.1 - skill * 0.2);
  }
  return false;
}

function aiSeesAircraft(ai, other, distance, localZ) {
  if (!other.spec.radarStealth) return true;
  const now = ai.aiManeuverTimer;
  const rear = checkingSix(ai, other, distance);
  const contacts = ai.visualContacts ??= new WeakMap();
  let c = contacts.get(other);
  if (distance > 1500 || (distance > 100 && localZ > 0 && !rear) ||
      !clearAircraftSight(ai.pos, other.pos, distance)) {
    if (c) c.peripheral = null;
    return false;
  }
  if (!c || c.sortie !== other.sortie) {
    c = { sortie: other.sortie, pos: new THREE.Vector3(), vel: new THREE.Vector3(), seen: -Infinity };
    contacts.set(other, c);
  }
  if (distance > 100 && localZ > -0.5 && localZ <= 0 && now - c.seen > 0.1) {
    if (now - c.scan > 0.1) c.peripheral = null;
    c.scan = now;
    c.peripheral ??= now;
    if (now - c.peripheral < 0.65) return false;
  }
  c.peripheral = null;
  c.seen = now;
  c.pos.copy(other.pos);
  c.vel.copy(other.vel);
  return true;
}

// Predict closest approach in seconds. Return a signed bank command: both
// pilots keep right on a reciprocal course, unless already passing safely left.
function collisionBreak(ai, other, invQ, agl) {
  const delta = _aiEnemyFwd.subVectors(other.pos, ai.pos);
  const relative = _aiTmp2.subVectors(other.vel, ai.vel);
  const v2 = relative.lengthSq();
  if (v2 < 40 * 40) return 0;
  const t = -delta.dot(relative) / v2;
  const rollTime = Math.min(1.2, (0.9 + Math.abs(ai.rollAngle)) / Math.max(0.5, ai.spec.rollRate));
  const horizon = 0.46 + 0.35 * rollTime + Math.min(0.25, Math.sqrt(v2) / 2200);
  if (t <= 0 || t > horizon || delta.dot(ai.vel) <= 0) return 0;
  const clearance = 6 + ((ai.spec.wingSpan ?? 12) + (other.spec.wingSpan ?? 12)) * 0.60;
  delta.addScaledVector(relative, t);
  if (delta.lengthSq() > clearance * clearance) return 0;
  const side = delta.applyQuaternion(invQ).x;
  const dir = side > 3 ? -1 : 1;
  return dir * (agl < 200 ? 0.55 : 1.05);
}

function updateAI(ai, dt) {
  if (!ai.alive) {
    // Only respawn target drones continuously in Practice Mode; combat modes play to a real victory!
    if (gameMode === 'practice') {
      ai.respawnTimer -= dt;
      if (ai.respawnTimer <= 0) spawnPlaneInArena(ai);
    }
    return;
  }

  ai.fireMG = false;
  ai.fireCannon = false;
  ai.flakAttackCooldown = Math.max(0, (ai.flakAttackCooldown || 0) - dt);
  ai.flaps = false;
  ai.aiManeuverTimer += dt;
  if (ai.aiHitTimer > 0) ai.aiHitTimer = Math.max(0, ai.aiHitTimer - dt);

  // Practice Mode: unarmed target drones flying predictable training patterns
  if (gameMode === 'practice') {
    const tier = (ai.id - 1) % 3; // 0 = steady wide oval, 1 = gentle figure-8, 2 = medium weave
    const t = ai.aiManeuverTimer;
    let wpX, wpY, wpZ;
    if (tier === 0) {
      const ang = t * 0.085 + ai.id * 1.1;
      wpX = Math.cos(ang) * 950;
      wpZ = Math.sin(ang) * 950;
      wpY = 620;
      ai.throttle = 0.62;
    } else if (tier === 1) {
      const ang = t * 0.11 + ai.id * 1.5;
      wpX = Math.sin(ang) * 1100;
      wpZ = Math.sin(ang * 2) * 580;
      wpY = 700 + Math.sin(ang) * 70;
      ai.throttle = 0.68;
    } else {
      const ang = t * 0.14 + ai.id * 2.0;
      wpX = Math.cos(ang) * 850 + Math.sin(ang * 2.5) * 260;
      wpZ = Math.sin(ang) * 850;
      wpY = 760 + Math.cos(ang * 2) * 120;
      ai.throttle = 0.74;
    }
    const aimPoint = _v3.set(wpX, wpY, wpZ);
    const toAim = aimPoint.sub(ai.pos).normalize();
    const invQ = _qStep.copy(ai.quat).invert();
    toAim.applyQuaternion(invQ);
    const desiredRoll = Math.atan2(toAim.x, Math.max(0.25, toAim.y));
    const localPitch = Math.atan2(toAim.y, -toAim.z);
    ai.inRoll  = Math.max(-0.55, Math.min(0.55, desiredRoll * 1.1));
    ai.inPitch = Math.max(-0.45, Math.min(0.55, localPitch * 1.5));
    ai.inYaw   = Math.max(-0.3, Math.min(0.3, -toAim.x * 0.5));
    ai.wep = false;
    return;
  }

  const prof = AI_PROFILES[aiDifficulty] || AI_PROFILES.veteran;
  const isBnZ = !!(
    ai.spec.jet ||
    ai.spec.twinEngine ||
    ai.spec.id === 'p47' ||
    ai.spec.id === 'p51' ||
    ai.spec.id === 'fw190' ||
    ai.spec.id === 'fw190d9' ||
    ai.spec.id === 'ta152' ||
    ai.spec.id === 'corsair'
  );
  const isTurnFighter = !isBnZ;

  // 1. Predictive terrain avoidance ALWAYS has top priority!
  // Allows shallow low-altitude pursuit (~120m AGL) over flat airfields while still pulling up early from steep dives
  const groundH = Math.max(0, getTerrainHeight(ai.pos.x, ai.pos.z));
  const agl = ai.pos.y - groundH;
  if (!ai.airfieldPlan && (ai.onGround || needsAirfieldService(ai))) beginReturn(ai);
  if (ai.airfieldPlan) {
    ai.flakAttack = null;
    updateAirfieldPilot(ai);
    return;
  }
  // A planned shallow strafing pass has its own early pull-out at 210m AGL.
  // Keep predictive protection, but do not abort it before gun range is reached.
  const strafing = ai.flakAttack?.phase === 'strafe';
  const terrainDanger = agl < pulloutHeight(ai, strafing) ||
    (ai.aiRecovery === 'pullout' && ai.vel.y < -2);
  const unload = !terrainDanger && (climbReserveLow(ai) ||
    (ai.aiRecovery === 'unload' && ai.pitchAngle > 0.12 && ai.vel.y > 0));
  ai.aiRecovery = terrainDanger ? 'pullout' : unload ? 'unload' : null;
  if (ai.aiRecovery) {
    ai.flakAttack = null;
    ai.flakAttackCooldown = 10;
    ai.pilotPlan = null;
    ai.duelState = null;
    const wingsUpright = Math.cos(ai.rollAngle) > 0.35;
    const emergRoll = Math.abs(ai.rollAngle) > 1.7
      ? (Math.sign(ai.rollAngle) || 1)
      : Math.max(-1, Math.min(1, ai.rollAngle * 2.4));
    // Project nose-down input into the banked aircraft's local axes.
    const emergPitch = unload ? -0.85 * Math.cos(ai.rollAngle) : wingsUpright ? 1.0 : 0.0;
    const fastResp = Math.min(1, dt * 8.0);
    ai.inRoll  += (emergRoll  - ai.inRoll)  * fastResp;
    ai.inPitch += (emergPitch - ai.inPitch) * fastResp;
    ai.inYaw += ((unload ? Math.sin(ai.rollAngle) : 0) - ai.inYaw) * fastResp;
    const fastDive = terrainDanger && ai.vel.y < -8 && ai.speed > ai.spec.cornerMax;
    ai.throttle = fastDive ? 0.08 : 1;
    ai.wep = !fastDive && ai.engineTemp < 106;
    ai.flaps = false;
    ai.aiExtendTimer = 0;
    ai.aiEvadeTimer = 0;
    ai.aiZoomTimer = 0;
    return;
  }

  const invQ = _qStep.copy(ai.quat).invert();

  // 2. Threat-aware target selection + "Check Six" tail-threat scan
  let target = null;
  let bestScore = Infinity;
  let bestDist = Infinity;
  let sixThreat = null;
  let sixThreatDist = Infinity;
  let search = null;
  const strike = strikeProfile(ai);
  let closeAirThreat = false;
  let strikeTarget = null, strikeCost = Infinity;
  let attacker = ai.lastAttacker?.alive && !ai.lastAttacker.spec?.radarStealth ? ai.lastAttacker : null;
  let duelVisible = !ai.duelState?.target?.spec?.radarStealth;
  let strikeVisible = !ai.flakAttack?.moving?.spec?.radarStealth;
  let avoidBank = 0, avoidDistance = Infinity, conflict = null;

  for (const other of planes) {
    if (!other.alive || !isHostile(ai, other)) continue;
    const d = ai.pos.distanceTo(other.pos);
    _aiTmp1.copy(other.pos).sub(ai.pos).normalize().applyQuaternion(invQ);
    if (!aiSeesAircraft(ai, other, d, _aiTmp1.z)) {
      const c = ai.visualContacts.get(other);
      if (c && c.sortie === other.sortie && ai.aiManeuverTimer - c.seen < 2 &&
          (!search || c.seen > search.seen)) search = c;
      continue;
    }
    if (other === ai.lastAttacker) attacker = other;
    if (d < 1400 && d < avoidDistance) {
      const bank = collisionBreak(ai, other, invQ, agl);
      if (bank) { avoidBank = bank; avoidDistance = d; conflict = other; }
    }
    if (other === ai.duelState?.target) duelVisible = true;
    if (other === ai.flakAttack?.moving) strikeVisible = true;
    if (strike && d < strike.radius) {
      const cost = strikeAircraftCost(other, d);
      if (cost < strikeCost) { strikeCost = cost; strikeTarget = other; }
      // Do not mistake the runway target itself for an interceptor.
      if (d < 200 || (d < strike.threat && !Number.isFinite(cost))) closeAirThreat = true;
    } else if (d < 1400) {
      closeAirThreat = true;
    }

    // Check if this enemy is on our six and pointing toward us
    if (d < prof.evadeDist && _aiTmp1.z > 0.35) {
      _aiEnemyFwd.set(0, 0, -1).applyQuaternion(other.quat);
      _aiTmp2.copy(ai.pos).sub(other.pos).normalize();
      if (_aiEnemyFwd.dot(_aiTmp2) > 0.62 && d < sixThreatDist) {
        sixThreatDist = d;
        sixThreat = other;
      }
    }

    // Score offensive target: prefer closer, already in front, wounded ("Hunter instinct"), recent attacker, or defending base/allies
    let score = d;
    if (other === ai.duelState?.target && d < 1100 && _aiTmp1.z < -0.35) {
      score *= ai.personality === 'aggressive' ? 0.55 : 0.74;
    }
    if (other.speed < other.stallReference * 1.3 && d < 950) score *= 0.76;
    if (_aiTmp1.z < -0.25) score *= 0.82;
    if (other.hp < other.spec.hp * 0.55) score *= 0.65; // finish damaged targets!
    if (ai.aiHitTimer > 0 && other === ai.lastAttacker) score *= 0.72;
    if (gameMode === 'team') {
      let committed = 0, rescue = false;
      // Base Defense priority: scramble to intercept enemies strafing our own airfields / Flak!
      if (typeof AIRFIELDS !== 'undefined') {
        for (const af of AIRFIELDS) {
          if (af.side !== ai.side) continue;
          if (Math.hypot(other.pos.x - af.x, other.pos.z - af.z) < 1450) {
            score *= 0.42;
            break;
          }
        }
      }
      _aiEnemyFwd.set(0, 0, -1).applyQuaternion(other.quat);
      for (const ally of planes) {
        if (!ally.alive || ally === ai || ally.side !== ai.side) continue;
        if (other.id != null && ally.pilotPlan?.target === other.id && !ally.pilotPlan.defensive) committed++;
        if (!rescue && other.pos.distanceToSquared(ally.pos) < 680 ** 2) {
          _aiTmp2.copy(ally.pos).sub(other.pos).normalize();
          if (_aiEnemyFwd.dot(_aiTmp2) > 0.72) {
            score *= ally.isPlayer ? 0.58 : 0.72; // wingmen actively peel bandits off your six!
            rescue = true;
          }
        }
      }
      // Spread out even on a straight approach. Preserve close shots inside 500 m.
      if (committed >= 2 && d > 500) score *= 1 + committed * 0.45;
    }
    if (score < bestScore) {
      bestScore = score;
      bestDist = d;
      target = other;
    }
  }

  if (!duelVisible) ai.duelState = null;
  if (!strikeVisible) ai.flakAttack = null;
  // Light flak hits aren't a tail chase. Damage and service limits still apply.
  const recentHit = ai.aiHitTimer > 2.6 && !(strike === SPECIALIST && ai.lastAttacker?.isFlak);
  // Trigger defensive Break-Turn / Rolling Scissors when hit or threatened on six
  if (ai.aiEvadeTimer > 0) {
    ai.aiEvadeTimer -= dt;
    ai.aiEvadeFlipTimer -= dt;
    if (ai.aiEvadeFlipTimer <= 0) {
      ai.aiBreakDir = -ai.aiBreakDir;
      ai.aiEvadeFlipTimer = 1.1 + Math.random() * 0.6;
    }
  } else if (agl > 240 && (recentHit || sixThreat)) {
    if (recentHit || Math.random() < prof.evadeChance) {
      // Short, sharp break-turn INTO the attacker's side to maximize angular crossing rate!
      ai.aiEvadeTimer = 1.45 + Math.random() * 0.8;
      ai.aiEvadeFlipTimer = 0.95 + Math.random() * 0.5;
      const evadeThreat = sixThreat || attacker;
      if (evadeThreat) {
        _aiTmp1.copy(evadeThreat.pos).sub(ai.pos).applyQuaternion(invQ);
        ai.aiBreakDir = Math.abs(_aiTmp1.x) > 15 ? (_aiTmp1.x >= 0 ? 1 : -1) : (Math.random() < 0.5 ? 1 : -1);
      } else {
        ai.aiBreakDir = Math.random() < 0.5 ? 1 : -1;
      }
      ai.aiExtendTimer = 0;
      ai.aiZoomTimer = 0;
    }
  }

  // 3. Determine tactical aimPoint & energy state (RTB, Enemy Flak Avoidance, Evade, High Yo-Yo, Pursuit)
  const aimPoint = _v3.set(0, 850, 0);
  let evading = false;
  let pursuingTarget = false;
  let headOnAvoid = false;

  // Check if dangerously close to an enemy airfield with active Flak batteries
  let dangerEnemyAF = null;
  if (inputOpts.flakEnabled && gameMode === 'team' && typeof AIRFIELDS !== 'undefined' && ai.pos.y < 4200) {
    for (const af of AIRFIELDS) {
      if (af.side === ai.side) continue;
      if (Math.hypot(ai.pos.x - af.x, ai.pos.z - af.z) < 1550) {
        let hasLiveFlak = false;
        if (typeof flakBatteries !== 'undefined') {
          for (const fb of flakBatteries) {
            if (fb.alive && fb.side === af.side && Math.hypot(fb.pos.x - af.x, fb.pos.z - af.z) < 400) {
              hasLiveFlak = true; break;
            }
          }
        }
        if (hasLiveFlak) { dangerEnemyAF = af; break; }
      }
    }
  }

  const useModel = gameMode === 'duel' && llmPilot.enabled;
  const outside = ai.pos.length() > 5400;
  const defensive = !!(sixThreat || (recentHit && attacker));
  if (defensive) {
    target = sixThreat || attacker;
    bestDist = ai.pos.distanceTo(target.pos);
  } else if (ai.duelState?.active && ai.duelState.target.alive &&
             ai.aiManeuverTimer < ai.duelState.until) {
    target = ai.duelState.target;
    bestDist = ai.pos.distanceTo(target.pos);
  }
  const groundAttack = planFlakAttack(ai, dt, agl, outside || defensive || closeAirThreat || ai.aiEvadeTimer > 0,
    strikeTarget, strikeCost);
  const avoidFlak = dangerEnemyAF && (!target || bestDist > 520);
  const plan = target && !groundAttack && !outside && !avoidFlak
    ? advancePilot(ai, target, bestDist, agl, defensive, dt, useModel) : null;
  if (!plan) {
    ai.pilotPlan = null;
    if (ai.duelState) ai.duelState.active = false;
  }
  if (outside) {
    // Return to arena center
    aimPoint.set(0, 1200, 0);
    ai.throttle = 0.88;
    ai.wep = false;
    ai.aiEvadeTimer = 0;
  } else if (groundAttack) {
    target = groundAttack.target;
    bestDist = ai.pos.distanceTo(target.pos);
    aimPoint.copy(groundAttack.aim);
    pursuingTarget = groundAttack.firing;
    ai.throttle = groundAttack.firing ? 0.78 : 0.92;
    ai.wep = false;
    ai.aiZoomTimer = ai.aiExtendTimer = 0;
  } else if (plan) {
    flyPilotPhase(ai, target, plan, aimPoint, bestDist, agl, dt, prof, invQ);
    pursuingTarget = plan.firing;
    evading = plan.defensive && !plan.firing;
    ai.aiZoomTimer = ai.aiExtendTimer = 0;
  } else if (ai.aiEvadeTimer > 0 && (sixThreat || attacker)) {
    // Active defensive Break-Turn / Overshoot-Forcing Scissors across attacker's gun line!
    evading = true;
    const threat = sixThreat || attacker;
    const threatDist = ai.pos.distanceTo(threat.pos);
    _aiTmp2.copy(ai.pos).sub(threat.pos);
    const tLen = Math.max(1, _aiTmp2.length());
    const closingSpd = (
      (threat.vel.x - ai.vel.x) * _aiTmp2.x +
      (threat.vel.y - ai.vel.y) * _aiTmp2.y +
      (threat.vel.z - ai.vel.z) * _aiTmp2.z
    ) / tLen;

    _aiTmp1.copy(threat.pos).sub(ai.pos);
    _aiTmp1.y = 0;
    if (_aiTmp1.lengthSq() < 1) _aiTmp1.set(1, 0, 0);
    _aiTmp1.normalize();
    const perpX = -_aiTmp1.z * ai.aiBreakDir;
    const perpZ =  _aiTmp1.x * ai.aiBreakDir;

    // Even landing flaps are useful as brakes against a fast-closing attacker.
    const forceOvershoot = prof.useFlaps && threatDist < 340 && closingSpd > 18 &&
      ai.speed > ai.stallReference * 1.65 && agl > 340;
    const altBias = agl < 480 ? 180 : (forceOvershoot ? 40 : (ai.speed < ai.spec.cruiseSpeed * 0.82 ? -110 : 70));
    aimPoint.set(
      ai.pos.x + perpX * 650,
      Math.max(groundH + 260, ai.pos.y + altBias),
      ai.pos.z + perpZ * 650
    );
    if (forceOvershoot) {
      ai.throttle = 0.25;
      ai.wep = false;
      ai.flaps = true;
    } else {
      ai.throttle = 1.0;
      ai.wep = ai.engineTemp < 106;
      if (prof.useFlaps && ai.spec.flaps.combat && ai.speed < ai.spec.cruiseSpeed * 1.02 &&
          ai.speed > ai.spec.stallSpeed * 1.35 && agl > 260) {
        ai.flaps = true;
      }
    }
  } else if (dangerEnemyAF && (!target || bestDist > 520)) {
    // Steer clear of active enemy airfield AA Flak umbrella when not locked in a close kill shot
    const ax = ai.pos.x - dangerEnemyAF.x;
    const az = ai.pos.z - dangerEnemyAF.z;
    const aLen = Math.max(1, Math.hypot(ax, az));
    aimPoint.set(
      ai.pos.x + (ax / aLen) * 900,
      Math.max(groundH + 480, ai.pos.y + 120),
      ai.pos.z + (az / aLen) * 900
    );
    ai.throttle = 1.0;
    ai.wep = ai.engineTemp < 102;
  } else if (target) {
    pursuingTarget = true;
    // Smart Lag-to-Lead Pursuit: when off-axis at medium range, swing behind the target's 6 o'clock first, then snap onto exact iterative lead!
    _aiTmp2.copy(target.pos).sub(ai.pos).normalize().applyQuaternion(invQ);
    const offAxisPursuit = prof.useFlaps && bestDist > 360 && bestDist < 1200 && _aiTmp2.z > -0.65;
    if (offAxisPursuit) {
      _aiEnemyFwd.set(0, 0, -1).applyQuaternion(target.quat);
      const tailOffset = Math.min(200, bestDist * 0.36);
      aimPoint.copy(target.pos).addScaledVector(_aiEnemyFwd, -tailOffset);
      aimPoint.y = Math.max(groundH + 220, aimPoint.y + 30);
    } else {
      aimAtAircraft(ai, target, bestDist, prof, aimPoint);
    }

    // Subtle flak-jinking if pursuing closely over an active enemy airfield
    if (dangerEnemyAF) {
      aimPoint.y += Math.sin(ai.aiManeuverTimer * 2.6 + ai.id) * 45;
    }

    // Energy / altitude advantage when far
    if (bestDist > 900) {
      aimPoint.y += (prof.useBnZ && isBnZ) ? 240 : 140;
    }

    // High Yo-Yo (Veteran/Ace): trade excess closing speed into altitude instead of overshooting!
    if (prof.useBnZ && bestDist < 280 && ai.speed > Math.max(target.speed * 1.18, ai.spec.cruiseSpeed * 0.9) && agl > 340) {
      aimPoint.y += Math.min(95, bestDist * 0.30);
      ai.throttle = 0.84;
      ai.wep = false;
    } else if (bestDist > 650) {
      ai.throttle = 1.0;
      ai.wep = ai.engineTemp < 103;
    } else if (bestDist < 240 && ai.speed > target.speed * 1.15 && isTurnFighter) {
      // Avoid overshooting a slower enemy in a turn fight
      ai.throttle = 0.68;
      ai.wep = false;
    } else {
      ai.throttle = 0.88;
      ai.wep = bestDist > 420 && ai.speed < ai.spec.cruiseSpeed * 0.92 && ai.engineTemp < 102;
    }

    // Turn fighters deploy combat flaps in close low-speed dogfights
    if (
      prof.useFlaps && ai.spec.flaps.combat &&
      isTurnFighter &&
      bestDist < 540 &&
      ai.speed < ai.spec.cruiseSpeed * 0.96 &&
      ai.speed > ai.spec.stallSpeed * 1.35 &&
      agl > 300
    ) {
      ai.flaps = true;
    }
  }

  // A lost contact is a navigation point only, never a live planner target.
  if (search && !target && !outside && !dangerEnemyAF && !groundAttack) {
    aimPoint.copy(search.pos).addScaledVector(search.vel, ai.aiManeuverTimer - search.seen);
    ai.throttle = 0.88;
    ai.wep = false;
  }

  // Convert desired direction into AI's local frame (-Z forward, +Y up, +X right)
  const toAim = aimPoint.sub(ai.pos).normalize();
  toAim.applyQuaternion(invQ);

  headOnAvoid = avoidBank !== 0;

  // Post-merge extension or Boom-and-Zoom climb after flying closely past an enemy
  if (!plan && ai.aiZoomTimer > 0) {
    ai.aiZoomTimer -= dt;
    ai.flaps = false;
  } else if (ai.aiExtendTimer > 0) {
    ai.aiExtendTimer -= dt;
    ai.flaps = false;
  } else if (!plan && !groundAttack && target && !evading && bestDist < 200 && toAim.z > 0.38 && agl > 280) {
    if (prof.useBnZ && isBnZ && ai.speed > ai.spec.cruiseSpeed * 0.95) {
      // Boom-and-Zoom: trade excess speed back into altitude
      ai.aiZoomTimer = 1.9 + Math.random() * 0.8;
      ai.flaps = false;
    } else {
      // Crisp post-merge extension before reversing hard back into the fight
      ai.aiExtendTimer = (isTurnFighter ? 1.0 : 1.5) + Math.random() * 0.5;
      ai.flaps = false;
    }
  }

  // 4. Compute flight control commands
  let cmdPitch = 0, cmdRoll = 0, cmdYaw = 0;

  const nearAim = !evading && pursuingTarget && target && toAim.z < -0.84 && bestDist < (groundAttack?.strike ? 1400 : 950);
  // Keep the wings upright for a controlled diving pass and subsequent pull-out.
  const rollInverted = !groundAttack && plan?.name !== 'BOOM_ZOOM' && agl > 430 && toAim.y < -0.15;
  if (ai.stallAmount > 0.28 || ai.stallTipOver > 0 || ai.speed < ai.stallReference * 1.28) {
    // Stall recovery: unload pitch, damp wing-drop / torque roll, full power
    cmdPitch = -0.55;
    cmdRoll = Math.max(-0.6, Math.min(0.6, -ai.angVelR * 0.6));
    cmdYaw = 0;
    ai.throttle = 1.0;
    ai.wep = ai.engineTemp < 106;
    ai.flaps = false;
  } else if (headOnAvoid) {
    // Crisp last-second defensive roll & pull away from head-on collision
    cmdRoll = THREE.MathUtils.clamp((ai.rollAngle + avoidBank) * 2 - ai.angVelR * 0.25, -1, 1);
    cmdPitch = Math.cos(ai.rollAngle) > 0 ? 0.45 : 0;
    cmdYaw = -0.45 * Math.sign(avoidBank);
    ai.throttle = 1.0;
  } else if (plan?.manual) {
    cmdRoll = plan.roll;
    cmdPitch = plan.pitch;
    cmdYaw = plan.yaw;
  } else if (ai.aiZoomTimer > 0 && agl > 260 && ai.speed > Math.max(ai.spec.cruiseSpeed * 0.82, ai.stallReference * 1.6)) {
    // Boom-and-Zoom climb recovery: target a sustainable climb angle (~20-26°) instead of blind pitch-up into a stall
    const maxZoomPitch = Math.min(0.45, Math.max(0.22, (ai.speed / ai.spec.cruiseSpeed - 0.72) * 0.65));
    cmdPitch = Math.max(-0.25, Math.min(0.42, (maxZoomPitch - ai.pitchAngle) * 1.5));
    cmdRoll = Math.max(-0.85, Math.min(0.85, ai.rollAngle * 1.2));
    cmdYaw = 0;
    ai.throttle = 1.0;
    ai.wep = ai.engineTemp < 104;
  } else if (ai.aiExtendTimer > 0 && agl > 240 && ai.speed > ai.stallReference * 1.45) {
    // Smooth shallow climbing extension (~14°) after a pass
    const extPitch = ai.speed > ai.spec.cruiseSpeed * 0.85 ? 0.24 : 0.10;
    cmdPitch = Math.max(-0.25, Math.min(0.32, (extPitch - ai.pitchAngle) * 1.4));
    cmdRoll = Math.max(-0.85, Math.min(0.85, ai.rollAngle * 1.1));
    cmdYaw = 0;
    ai.throttle = 0.96;
  } else if (nearAim) {
    // Precision gunnery tracking: damped pitch + yaw onto the exact ballistic lead point!
    const localPitch = Math.atan2(toAim.y, Math.max(0.15, -toAim.z));
    const localYaw = -Math.atan2(toAim.x, Math.max(0.15, -toAim.z));
    const rollY = rollInverted ? toAim.y : Math.max(0.22, toAim.y);
    const desiredRoll = Math.atan2(toAim.x, rollY);
    const gEase = ai.gForce > prof.gLimit
      ? Math.max(0.35, 1 - (ai.gForce - prof.gLimit) * 0.3)
      : 1.0;

    cmdRoll = Math.max(-0.95, Math.min(0.95, desiredRoll * 1.15 - ai.angVelR * 0.22));
    cmdPitch = Math.max(-0.55, Math.min(prof.maxPitch * gEase, localPitch * prof.aimGain - ai.angVelP * 0.28));
    cmdYaw = Math.max(-0.75, Math.min(0.75, localYaw * (prof.aimGain * 0.72) - ai.angVelY * 0.25));
    if (!groundAttack && plan?.firing && ai.duelState.aimRate) {
      const rate = _aiTmp2.copy(ai.duelState.aimRate).applyQuaternion(invQ);
      // Partially compensate for available control rates. The feedback loop
      // handles the rest; full inverse gain overshoots at low airspeed.
      const pitch = Math.max(ai.spec.pitchRate * 0.35, cleanPitchRate(ai.spec, ai.speed));
      const yaw = ai.spec.yawRate * 0.48 * THREE.MathUtils.clamp((ai.speed / ai.spec.cruiseSpeed) ** 1.35, 0.6, 1.22);
      cmdPitch += rate.y * prof.tracking * 0.18 * (1 / pitch - 1 / ai.spec.pitchRate);
      cmdYaw -= rate.x * prof.tracking * 0.18 * (1 / yaw - 1 / ai.spec.yawRate);
      cmdPitch = THREE.MathUtils.clamp(cmdPitch + rate.y * prof.tracking / ai.spec.pitchRate, -0.55, prof.maxPitch * gEase);
      cmdYaw = THREE.MathUtils.clamp(cmdYaw - rate.x * prof.tracking / ai.spec.yawRate, -0.75, 0.75);

      // A centered sight can still be sweeping across the horizon. Bank
      // into that motion rather than chasing it with sustained negative G.
      if (aiDifficulty !== 'rookie' && plan.name !== 'BOOM_ZOOM' &&
          agl > 280 && Math.abs(ai.rollAngle) < 1.65 && Math.abs(ai.pitchAngle) < 0.75) {
        const c = Math.cos(ai.rollAngle), s = Math.sin(ai.rollAngle);
        const lateral = rate.x * c - rate.y * s;
        const vertical = rate.x * s + rate.y * c;
        const threshold = aiDifficulty === 'legend' ? 0.025 : aiDifficulty === 'ace' ? 0.045 : 0.10;
        const opposite = ai.rollAngle * Math.sign(lateral);
        const weight = THREE.MathUtils.smoothstep(Math.abs(lateral), threshold, threshold + 0.08)
          * THREE.MathUtils.smoothstep(opposite, 0.04, 0.40);
        const support = Math.max(0.045, vertical + 9.81 / ai.speed);
        const bankError = ai.rollAngle + Math.atan2(lateral, support);
        const roll = THREE.MathUtils.clamp(1.6 * bankError - 0.32 * ai.angVelR, -1, 1);
        cmdRoll = THREE.MathUtils.lerp(cmdRoll, roll, weight);
        // Unload during the reversal; resume fine pitch tracking once aligned.
        const unload = weight * THREE.MathUtils.smoothstep(Math.abs(bankError), 0.7, 1.5);
        cmdPitch *= 1 - 0.45 * unload;
      }
    }
  } else {
    // Allow full inverted roll-in onto diving targets when safely high (Split-S / diving pursuit!)
    const rollY = rollInverted ? toAim.y : Math.max(0.18, toAim.y);
    const desiredRoll = Math.atan2(toAim.x, rollY);
    const localPitch = Math.atan2(toAim.y, Math.max(0.15, -toAim.z));
    const gEase = ai.gForce > prof.gLimit
      ? Math.max(0.3, 1 - (ai.gForce - prof.gLimit) * 0.32)
      : 1.0;

    cmdRoll = Math.max(-1.0, Math.min(1.0, desiredRoll * (evading ? 1.55 : 1.4)));
    const bankAlign = Math.max(0.28, Math.cos(Math.min(Math.PI, Math.abs(desiredRoll))));
    const pullCap = (evading ? Math.min(1.0, prof.maxPitch + 0.08) : prof.maxPitch) * gEase;
    cmdPitch = Math.max(-0.35, Math.min(pullCap, localPitch * 1.85 * bankAlign));
    cmdYaw = Math.max(-0.55, Math.min(0.55, -toAim.x * 0.95));
  }

  // Unload a slow turn to regain speed; never weaken emergency avoidance.
  if (plan?.cornering && !headOnAvoid && cmdPitch > 0 && ai.speed < ai.spec.cornerMin) {
    cmdPitch *= Math.max(0.35, 1 - (ai.spec.cornerMin - ai.speed) / (0.32 * ai.spec.cornerSpeed));
  }

  // Experience-scaled energy-aware climb limiter:
  // Rookies can still over-climb and bleed too much speed; Veterans/Aces/Legends flatten climbs early to keep fighting energy.
  const isAcroPlan = !!(plan?.manual && typeof ACROBATIC !== 'undefined' && ACROBATIC.has(plan.name));
  const climbGuardPitch = aiDifficulty === 'rookie' ? 0.50 : aiDifficulty === 'veteran' ? 0.36 : 0.30;
  if (!evading && !headOnAvoid && !isAcroPlan && ai.pitchAngle > climbGuardPitch && cmdPitch > 0) {
    const cruiseFrac = aiDifficulty === 'rookie' ? 0.72 : aiDifficulty === 'veteran' ? 0.85 : 0.90;
    const stallMult  = aiDifficulty === 'rookie' ? 1.40 : aiDifficulty === 'veteran' ? 1.65 : 1.75;
    const safeSpeed = Math.max(ai.spec.cruiseSpeed * cruiseFrac, ai.stallReference * stallMult);
    if (ai.speed < safeSpeed) {
      const floorSpd = ai.stallReference * (aiDifficulty === 'rookie' ? 1.22 : 1.38);
      const margin = Math.max(0, (ai.speed - floorSpd) / Math.max(10, safeSpeed - floorSpd));
      cmdPitch = Math.min(cmdPitch, margin * 0.22 - (1 - margin) * 0.25);
    }
  }

  // Proactive AoA & low-speed stall prevention (keeps heavy fighters like P-47 / Corsair from pulling into accelerated stalls)
  if (cmdPitch > 0 && !headOnAvoid) {
    const critAoa = ai.spec.critAoA || 0.30;
    const aoaFrac = (ai.aoa || 0) / critAoa;
    const spdMargin = ai.speed / Math.max(25, ai.stallReference);
    if (aoaFrac > 0.72) {
      // Ease off a little earlier when the wing is already buffeting.
      cmdPitch *= Math.max(0.05, 1 - (aoaFrac - 0.72) / 0.26 - ai.buffet * 0.12);
    }
    if (spdMargin < 1.65) {
      const spdCap = Math.max(0.10, (spdMargin - 1.25) / 0.40);
      cmdPitch = Math.min(cmdPitch, prof.maxPitch * spdCap);
    }
    if (ai.stallAmount > 0.12) {
      cmdPitch = Math.min(cmdPitch, Math.max(-0.2, 0.25 - ai.stallAmount * 1.4));
    }
  }

  // Gentle teammate collision avoidance in crowded furballs (<80m ahead)
  if (gameMode === 'team' && !evading && !headOnAvoid) {
    for (const ally of planes) {
      if (!ally.alive || ally === ai || ally.side !== ai.side) continue;
      const dAlly = ai.pos.distanceTo(ally.pos);
      if (dAlly < 80) {
        _aiTmp1.copy(ally.pos).sub(ai.pos).normalize().applyQuaternion(invQ);
        if (_aiTmp1.z < -0.4) {
          cmdRoll += (_aiTmp1.x >= 0 ? -0.55 : 0.55);
          cmdPitch += (_aiTmp1.y >= 0 ? -0.35 : 0.35);
          break;
        }
      }
    }
  }

  // Faster fine-aiming response when lined up near target, smooth human feel otherwise
  const respRate = evading ? (prof.resp * 1.35) : (nearAim ? prof.aimResp : prof.resp);
  const aiResp = Math.min(1, dt * respRate);
  ai.inRoll  += (cmdRoll  - ai.inRoll)  * aiResp;
  ai.inPitch += (cmdPitch - ai.inPitch) * aiResp;
  ai.inYaw   += (cmdYaw   - ai.inYaw)   * aiResp;

  // 5. Controlled burst fire ONLY when actually pursuing a target that is genuinely in front of our nose!
  ai.aiBurstTimer -= dt;
  let targetInFront = false;
  if (target && pursuingTarget) {
    _aiTmp1.copy(target.pos).sub(ai.pos).normalize().applyQuaternion(invQ);
    targetInFront = _aiTmp1.z < -0.65;
  }
  const fireCos = groundAttack ? prof.fireCos :
    Math.min(prof.fireCos, -Math.cos(0.012 + (26 - 19 * prof.tracking) / Math.max(100,bestDist)));
  const canFire = target && pursuingTarget && targetInFront && !evading &&
    bestDist < (groundAttack?.strike ? STRIKE_RANGE : groundAttack ? FLAK_FIRE_RANGE_MG : prof.fireRangeMG) && toAim.z < fireCos &&
    ai.aiExtendTimer <= 0 && ai.aiZoomTimer <= 0;
  // Strict Friendly Fire line-of-fire discipline up to full gun range (checks predicted crossing corridor!)
  let friendlyInLine = false;
  if ((canFire || headOnAvoid) && inputOpts.friendlyFire && gameMode === 'team') {
    const bulletSpd = Math.max(300, ai.spec.mgSpeed || ai.spec.cannonSpeed || 720);
    const maxCheck = Math.min(groundAttack?.strike ? STRIKE_RANGE : 780, bestDist + 80);
    for (const ally of planes) {
      if (!ally.alive || ally === ai || ally.side !== ai.side) continue;
      const dAlly = ai.pos.distanceTo(ally.pos);
      if (dAlly > maxCheck) continue;
      const tAlly = Math.min(1.5, dAlly / bulletSpd);
      // Predicted relative position of ally in AI's local frame (-Z = gun line)
      _aiTmp1.copy(ally.pos)
        .addScaledVector(ally.vel, tAlly)
        .addScaledVector(ai.vel, -tAlly)
        .sub(ai.pos)
        .applyQuaternion(invQ);
      if (_aiTmp1.z < -5 && Math.hypot(_aiTmp1.x, _aiTmp1.y) < 28) {
        friendlyInLine = true;
        break;
      }
    }
  }
  const headOnShot = headOnAvoid && conflict === target && !groundAttack && !evading &&
    pursuingTarget && targetInFront && bestDist > 120 && toAim.z < -0.94;
  if ((canFire || headOnShot) && !friendlyInLine) {
    if (ai.aiBurstTimer <= -prof.burstPause) {
      ai.aiBurstTimer = prof.burstLen + Math.random() * 0.4;
    }
    if (ai.aiBurstTimer > 0 || headOnShot) {
      ai.fireMG = true;
      if (plan) plan.hadShot = true;
      if (bestDist < (groundAttack?.strike ? STRIKE_RANGE : groundAttack ? FLAK_FIRE_RANGE_CANNON : prof.fireRangeCannon) &&
          (ai.cannonAmmo > 0 || ai.spec.mgAmmo === 0)) {
        ai.fireCannon = true;
      }
    }
  }
}
