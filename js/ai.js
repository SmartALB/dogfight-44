'use strict';

/* ============================================================================
   7. AI PILOT CONTROLLER (Tactical Energy-Aware WWII Dogfight AI)
   ============================================================================ */
let aiDifficulty = (() => {
  try {
    const v = localStorage.getItem('dogfight44_ai_diff');
    if (v === 'rookie' || v === 'veteran' || v === 'ace') return v;
  } catch (_) {}
  return 'veteran';
})();

const AI_PROFILES = {
  rookie: {
    resp: 2.3,
    aimResp: 3.1,
    aimGain: 1.75,
    maxPitch: 0.68,
    gLimit: 4.8,
    evadeChance: 0.35,
    evadeDist: 360,
    useFlaps: false,
    useBnZ: false,
    fireRangeMG: 520,
    fireRangeCannon: 360,
    fireCos: -0.980,
    leadError: 0.16,
    burstLen: 0.75,
    burstPause: 0.85
  },
  veteran: {
    resp: 4.2,
    aimResp: 7.5,
    aimGain: 3.0,
    maxPitch: 0.94,
    gLimit: 6.8,
    evadeChance: 0.88,
    evadeDist: 480,
    useFlaps: true,
    useBnZ: true,
    fireRangeMG: 760,
    fireRangeCannon: 600,
    fireCos: -0.976,
    leadError: 0.018,
    burstLen: 1.60,
    burstPause: 0.22
  },
  ace: {
    resp: 6.2,
    aimResp: 10.5,
    aimGain: 4.8,
    maxPitch: 1.0,
    gLimit: 8.2,
    evadeChance: 1.0,
    evadeDist: 560,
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

const _aiTmp1 = new THREE.Vector3();
const _aiTmp2 = new THREE.Vector3();
const _aiEnemyFwd = new THREE.Vector3();

function computeIterativeLead(ai, target, projSpeed, gravMult, leadMult, out) {
  const spd = Math.max(250, projSpeed);
  const relVx = target.vel.x - ai.vel.x;
  const relVy = target.vel.y - ai.vel.y;
  const relVz = target.vel.z - ai.vel.z;
  const d0 = ai.pos.distanceTo(target.pos);
  let t = Math.min(1.85, (d0 / spd) * leadMult);
  for (let it = 0; it < 3; it++) {
    const px = target.pos.x + relVx * t;
    const py = target.pos.y + relVy * t + 0.5 * 9.81 * gravMult * t * t;
    const pz = target.pos.z + relVz * t;
    const dist = Math.hypot(px - ai.pos.x, py - ai.pos.y, pz - ai.pos.z);
    t = Math.min(1.85, (dist / spd) * leadMult);
  }
  out.set(
    target.pos.x + relVx * t,
    target.pos.y + relVy * t + 0.5 * 9.81 * gravMult * t * t,
    target.pos.z + relVz * t
  );
  return out;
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
    ai.spec.id === 'ta152' ||
    ai.spec.id === 'corsair'
  );
  const isTurnFighter = !isBnZ;

  // 1. Predictive terrain avoidance ALWAYS has top priority!
  // Allows shallow low-altitude pursuit (~120m AGL) over flat airfields while still pulling up early from steep dives
  const groundH = Math.max(0, getTerrainHeight(ai.pos.x, ai.pos.z));
  const agl = ai.pos.y - groundH;
  const futureAgl = agl + ai.vel.y * 3.2;
  const steepDive = ai.vel.y < -14;
  const terrainDanger = agl < 115 || (ai.vel.y < -8 && futureAgl < 110) || (steepDive && futureAgl < 185);

  if (terrainDanger) {
    const wingsUpright = Math.cos(ai.rollAngle) > 0.35;
    const emergRoll = Math.abs(ai.rollAngle) > 1.7
      ? (Math.sign(ai.rollAngle) || 1)
      : Math.max(-1, Math.min(1, ai.rollAngle * 2.4));
    const emergPitch = wingsUpright ? 1.0 : 0.0;
    const fastResp = Math.min(1, dt * 8.0);
    ai.inRoll  += (emergRoll  - ai.inRoll)  * fastResp;
    ai.inPitch += (emergPitch - ai.inPitch) * fastResp;
    ai.inYaw   *= 0.8;
    ai.throttle = 1.0;
    ai.wep = true;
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

  for (const other of planes) {
    if (!other.alive || !isHostile(ai, other)) continue;
    const d = ai.pos.distanceTo(other.pos);

    // Local direction to other aircraft
    _aiTmp1.copy(other.pos).sub(ai.pos).normalize().applyQuaternion(invQ);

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
    if (_aiTmp1.z < -0.25) score *= 0.82;
    if (other.hp < other.spec.hp * 0.55) score *= 0.65; // finish damaged targets!
    if (ai.aiHitTimer > 0 && other === ai.lastAttacker) score *= 0.72;
    if (gameMode === 'team') {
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
        const dAlly = other.pos.distanceTo(ally.pos);
        if (dAlly < 680) {
          _aiTmp2.copy(ally.pos).sub(other.pos).normalize();
          if (_aiEnemyFwd.dot(_aiTmp2) > 0.72) {
            score *= ally.isPlayer ? 0.58 : 0.72; // wingmen actively peel bandits off your six!
            break;
          }
        }
      }
    }
    if (score < bestScore) {
      bestScore = score;
      bestDist = d;
      target = other;
    }
  }

  // Trigger defensive Break-Turn / Rolling Scissors when hit or threatened on six
  if (ai.aiEvadeTimer > 0) {
    ai.aiEvadeTimer -= dt;
    ai.aiEvadeFlipTimer -= dt;
    if (ai.aiEvadeFlipTimer <= 0) {
      ai.aiBreakDir = -ai.aiBreakDir;
      ai.aiEvadeFlipTimer = 1.1 + Math.random() * 0.6;
    }
  } else if (agl > 240 && (ai.aiHitTimer > 2.6 || sixThreat)) {
    if (ai.aiHitTimer > 2.6 || Math.random() < prof.evadeChance) {
      // Short, sharp break-turn INTO the attacker's side to maximize angular crossing rate!
      ai.aiEvadeTimer = 1.45 + Math.random() * 0.8;
      ai.aiEvadeFlipTimer = 0.95 + Math.random() * 0.5;
      const evadeThreat = sixThreat || (ai.lastAttacker && ai.lastAttacker.alive ? ai.lastAttacker : null);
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

  // Check if heavily damaged or Winchester (out of ammo) in Team mode -> RTB to friendly airfield flak umbrella!
  const outOfAmmo = (ai.spec.mgAmmo > 0 ? ai.mgAmmo <= 0 : true) && (ai.spec.cannonAmmo > 0 ? ai.cannonAmmo <= 0 : true);
  const needsRTB = (gameMode === 'team') && (ai.hp < ai.spec.hp * 0.28 || ai.parts.engine < 35 || outOfAmmo);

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

  if (ai.pos.length() > 5400) {
    // Return to arena center
    aimPoint.set(0, 1200, 0);
    ai.throttle = 0.88;
    ai.wep = false;
    ai.aiEvadeTimer = 0;
  } else if (
    gameMode === 'duel' &&
    typeof llmPilot !== 'undefined' &&
    llmPilot.enabled &&
    target
  ) {
    // Poll local LLM (LM Studio / OpenAI-compat) asynchronously every ~1.9s
    if (typeof pollLlmTacticalPilot === 'function') pollLlmTacticalPilot(ai, target);

    // Opportunistic gunnery check: if enemy is right in front within 820m and not threatening our six, ALWAYS take the shot!
    _aiTmp1.copy(target.pos).sub(ai.pos).normalize().applyQuaternion(invQ);
    const hasFreeShot = _aiTmp1.z < -0.74 && bestDist < 820 && !sixThreat;

    let mv = hasFreeShot
      ? 'LEAD_PURSUIT'
      : ((llmPilot.currentManeuver && performance.now() < llmPilot.maneuverUntil)
          ? llmPilot.currentManeuver
          : 'GET_ON_SIX');

    // Never waste time evading if nobody is actually behind us or shooting at us!
    if ((mv === 'BREAK_LEFT' || mv === 'BREAK_RIGHT' || mv === 'SCISSORS' || mv === 'SPLIT_S') && !sixThreat && ai.aiHitTimer <= 0.8) {
      mv = 'GET_ON_SIX';
    }

    if (mv === 'GET_ON_SIX') {
      // Aggressive Lag-Pursuit / Tail-Attack: swing sharply behind the enemy's 6 o'clock!
      pursuingTarget = true;
      _aiEnemyFwd.set(0, 0, -1).applyQuaternion(target.quat);
      const tailOffset = Math.min(220, Math.max(90, bestDist * 0.42));
      aimPoint.copy(target.pos).addScaledVector(_aiEnemyFwd, -tailOffset);
      aimPoint.y = Math.max(groundH + 340, aimPoint.y + 35);
      // Automatically use combat flaps in tight turning engagements to out-turn the player!
      if (ai.speed < ai.spec.cruiseSpeed * 0.98 && ai.speed > ai.spec.stallSpeed * 1.32 && agl > 300) {
        ai.flaps = true;
      }
    } else if (mv === 'BREAK_LEFT' || mv === 'BREAK_RIGHT' || mv === 'SCISSORS') {
      evading = true;
      const dir = mv === 'BREAK_LEFT' ? -1 : (mv === 'BREAK_RIGHT' ? 1 : (Math.sin(ai.aiManeuverTimer * 2.8) >= 0 ? 1 : -1));
      _aiTmp1.copy(target.pos).sub(ai.pos);
      _aiTmp1.y = 0;
      if (_aiTmp1.lengthSq() < 1) _aiTmp1.set(1, 0, 0);
      _aiTmp1.normalize();
      const perpX = -_aiTmp1.z * dir;
      const perpZ =  _aiTmp1.x * dir;
      const altBias = agl < 480 ? 190 : (mv === 'SCISSORS' ? 40 : 90);
      aimPoint.set(
        ai.pos.x + perpX * 680,
        Math.max(groundH + 360, ai.pos.y + altBias),
        ai.pos.z + perpZ * 680
      );
    } else if (mv === 'SPLIT_S' && agl > 680) {
      evading = true;
      _aiTmp1.copy(ai.pos).sub(target.pos);
      _aiTmp1.y = 0;
      if (_aiTmp1.lengthSq() < 1) _aiTmp1.set(1, 0, 0);
      _aiTmp1.normalize();
      aimPoint.set(
        ai.pos.x - _aiTmp1.x * 550,
        Math.max(groundH + 380, ai.pos.y - 360),
        ai.pos.z - _aiTmp1.z * 550
      );
    } else if (mv === 'ZOOM_CLIMB' || mv === 'ENERGY_TRAP') {
      evading = (mv === 'ZOOM_CLIMB');
      const fwdHoriz = _aiTmp1.set(0, 0, -1).applyQuaternion(ai.quat);
      fwdHoriz.y = 0;
      if (fwdHoriz.lengthSq() < 0.01) fwdHoriz.set(0, 0, -1);
      fwdHoriz.normalize();
      const spiral = mv === 'ENERGY_TRAP' ? Math.sin(ai.aiManeuverTimer * 1.4) * 260 : 0;
      aimPoint.set(
        ai.pos.x + fwdHoriz.x * 700 - fwdHoriz.z * spiral,
        ai.pos.y + (mv === 'ZOOM_CLIMB' ? 440 : 360),
        ai.pos.z + fwdHoriz.z * 700 + fwdHoriz.x * spiral
      );
    } else {
      // LEAD_PURSUIT or HIGH_YOYO (with exact 3-step iterative ballistic lead!)
      pursuingTarget = true;
      const useCannonLead = (ai.spec.mgAmmo === 0) ||
        (bestDist < prof.fireRangeCannon && ai.cannonAmmo > 0 && ai.spec.cannonSpeed > 0);
      const projSpeed = useCannonLead ? ai.spec.cannonSpeed : ai.spec.mgSpeed;
      const gravMult = useCannonLead ? (ai.spec.cannonGravity ?? 1.15) : (ai.spec.mgGravity ?? 1.0);
      computeIterativeLead(ai, target, projSpeed, gravMult, 1.0, aimPoint);
      // Only add High Yo-Yo climb bias outside close gun range so it drops cleanly onto lead to shoot!
      if (mv === 'HIGH_YOYO' && bestDist > 420 && agl > 340) {
        aimPoint.y += 170;
      }
    }

    // Apply LLM throttle & flaps commands safely
    const tCmd = llmPilot.throttleCmd;
    if (tCmd === 'WEP') { ai.throttle = 1.0; ai.wep = ai.engineTemp < 106; }
    else if (tCmd === 'CRUISE') { ai.throttle = 0.80; ai.wep = false; }
    else if (tCmd === 'CUT') { ai.throttle = 0.55; ai.wep = false; }
    else { ai.throttle = 1.0; ai.wep = bestDist > 600 && ai.engineTemp < 104; }

    if (llmPilot.flapsCmd === true && ai.speed < ai.spec.cruiseSpeed * 1.02 && ai.speed > ai.spec.stallSpeed * 1.35 && agl > 320) {
      ai.flaps = true;
    }
  } else if (ai.aiEvadeTimer > 0 && (sixThreat || (ai.lastAttacker && ai.lastAttacker.alive))) {
    // Active defensive Break-Turn / Overshoot-Forcing Scissors across attacker's gun line!
    evading = true;
    const threat = sixThreat || ai.lastAttacker;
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

    // Force an overshoot when a faster attacker closes within 340m!
    const forceOvershoot = prof.useFlaps && threatDist < 340 && closingSpd > 18 &&
      ai.speed > ai.spec.stallSpeed * 1.45 && agl > 340;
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
      if (prof.useFlaps && ai.speed < ai.spec.cruiseSpeed * 1.02 && ai.speed > ai.spec.stallSpeed * 1.35 && agl > 260) {
        ai.flaps = true;
      }
    }
  } else if (needsRTB && typeof AIRFIELDS !== 'undefined') {
    // Retreat toward nearest friendly airfield (luring pursuers under friendly AA Flak!)
    let homeAF = AIRFIELDS[0];
    let bestAfDist = Infinity;
    for (const af of AIRFIELDS) {
      if (af.side !== ai.side) continue;
      const dAf = Math.hypot(ai.pos.x - af.x, ai.pos.z - af.z);
      if (dAf < bestAfDist) { bestAfDist = dAf; homeAF = af; }
    }
    const jink = Math.sin(ai.aiManeuverTimer * 1.7 + ai.id) * 180;
    aimPoint.set(homeAF.x + jink, Math.max(groundH + 420, homeAF.y + 520), homeAF.z - jink);
    ai.throttle = 1.0;
    ai.wep = ai.engineTemp < 100;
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
      // Exact 3-step iterative ballistic lead: relative velocity + gravity drop compensation!
      const useCannonLead = (ai.spec.mgAmmo === 0) ||
        (bestDist < prof.fireRangeCannon && ai.cannonAmmo > 0 && ai.spec.cannonSpeed > 0);
      const projSpeed = useCannonLead ? ai.spec.cannonSpeed : ai.spec.mgSpeed;
      const gravMult = useCannonLead ? (ai.spec.cannonGravity ?? 1.15) : (ai.spec.mgGravity ?? 1.0);
      const leadMult = 1.0 + Math.sin(ai.aiManeuverTimer * 1.9 + ai.id) * prof.leadError;
      computeIterativeLead(ai, target, projSpeed, gravMult, leadMult, aimPoint);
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
    if (prof.useBnZ && bestDist < 280 && ai.speed > target.speed * 1.18 && agl > 340) {
      aimPoint.y += 145;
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
      prof.useFlaps &&
      isTurnFighter &&
      bestDist < 540 &&
      ai.speed < ai.spec.cruiseSpeed * 0.96 &&
      ai.speed > ai.spec.stallSpeed * 1.35 &&
      agl > 300
    ) {
      ai.flaps = true;
    }
  }

  // Convert desired direction into AI's local frame (-Z forward, +Y up, +X right)
  const toAim = aimPoint.sub(ai.pos).normalize();
  toAim.applyQuaternion(invQ);

  // Head-on collision avoidance when closing fast nose-to-nose
  if (target && !evading && bestDist < 175 && toAim.z < -0.82) {
    _aiEnemyFwd.set(0, 0, -1).applyQuaternion(target.quat);
    _aiTmp2.copy(ai.pos).sub(target.pos).normalize();
    if (_aiEnemyFwd.dot(_aiTmp2) > 0.75) {
      headOnAvoid = true;
    }
  }

  // Post-merge extension or Boom-and-Zoom climb after flying closely past an enemy
  if (ai.aiZoomTimer > 0) {
    ai.aiZoomTimer -= dt;
    ai.flaps = false;
  } else if (ai.aiExtendTimer > 0) {
    ai.aiExtendTimer -= dt;
    ai.flaps = false;
  } else if (target && !evading && bestDist < 200 && toAim.z > 0.38 && agl > 280) {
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

  const nearAim = !evading && pursuingTarget && target && toAim.z < -0.84 && bestDist < 950;
  if (ai.stallAmount > 0.32 || ai.speed < ai.spec.stallSpeed * 1.25) {
    // Stall recovery
    cmdPitch = -0.5;
    cmdRoll = 0;
    cmdYaw = 0;
    ai.throttle = 1.0;
    ai.wep = ai.engineTemp < 106;
    ai.flaps = false;
  } else if (headOnAvoid) {
    // Crisp last-second defensive roll & pull away from head-on collision
    cmdRoll = 0.85 * ai.aiBreakDir;
    cmdPitch = 0.45;
    cmdYaw = 0.25 * ai.aiBreakDir;
    ai.throttle = 1.0;
  } else if (ai.aiZoomTimer > 0 && agl > 260) {
    // Boom-and-Zoom climb recovery: wings level, steady zoom climb
    cmdPitch = 0.34;
    cmdRoll = Math.max(-0.85, Math.min(0.85, ai.rollAngle * 1.2));
    cmdYaw = 0;
    ai.throttle = 1.0;
    ai.wep = ai.engineTemp < 104;
  } else if (ai.aiExtendTimer > 0 && agl > 240) {
    // Smooth climbing extension after a pass
    cmdPitch = 0.24;
    cmdRoll = Math.max(-0.85, Math.min(0.85, ai.rollAngle * 1.1));
    cmdYaw = 0;
    ai.throttle = 0.96;
  } else if (nearAim) {
    // Precision gunnery tracking: damped pitch + yaw onto the exact ballistic lead point!
    const localPitch = Math.atan2(toAim.y, Math.max(0.15, -toAim.z));
    const localYaw = -Math.atan2(toAim.x, Math.max(0.15, -toAim.z));
    const rollY = (agl > 430 && toAim.y < -0.15) ? toAim.y : Math.max(0.22, toAim.y);
    const desiredRoll = Math.atan2(toAim.x, rollY);
    const gEase = ai.gForce > prof.gLimit
      ? Math.max(0.35, 1 - (ai.gForce - prof.gLimit) * 0.3)
      : 1.0;

    cmdRoll = Math.max(-0.95, Math.min(0.95, desiredRoll * 1.15 - ai.angVelR * 0.22));
    cmdPitch = Math.max(-0.55, Math.min(prof.maxPitch * gEase, localPitch * prof.aimGain - ai.angVelP * 0.28));
    cmdYaw = Math.max(-0.75, Math.min(0.75, localYaw * (prof.aimGain * 0.72) - ai.angVelY * 0.25));
  } else {
    // Allow full inverted roll-in onto diving targets when safely high (Split-S / diving pursuit!)
    const rollY = (agl > 430 && toAim.y < -0.15) ? toAim.y : Math.max(0.18, toAim.y);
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
  const canFire = target && pursuingTarget && targetInFront && !evading &&
    bestDist < prof.fireRangeMG && toAim.z < prof.fireCos &&
    ai.aiExtendTimer <= 0 && ai.aiZoomTimer <= 0;
  // Strict Friendly Fire line-of-fire discipline up to full gun range (checks predicted crossing corridor!)
  let friendlyInLine = false;
  if ((canFire || headOnAvoid) && inputOpts.friendlyFire && gameMode === 'team') {
    const bulletSpd = Math.max(300, ai.spec.mgSpeed || ai.spec.cannonSpeed || 720);
    const maxCheck = Math.min(780, bestDist + 80);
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
  const headOnShot = headOnAvoid && pursuingTarget && targetInFront && bestDist > 120 && toAim.z < -0.94;
  if ((canFire || headOnShot) && !friendlyInLine) {
    if (ai.aiBurstTimer <= -prof.burstPause) {
      ai.aiBurstTimer = prof.burstLen + Math.random() * 0.4;
    }
    if (ai.aiBurstTimer > 0 || headOnShot) {
      ai.fireMG = true;
      if (bestDist < prof.fireRangeCannon && (ai.cannonAmmo > 0 || ai.spec.mgAmmo === 0)) {
        ai.fireCannon = true;
      }
    }
  }
}
