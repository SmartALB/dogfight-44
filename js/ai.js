'use strict';

/* ============================================================================
   7. AI PILOT CONTROLLER (Energy-aware WWII Dogfight AI)
   ============================================================================ */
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

  // Practice Mode: unarmed target drones flying predictable training patterns
  if (gameMode === 'practice') {
    ai.aiManeuverTimer += dt;
    const tier = (ai.id - 1) % 3; // 0 = steady wide oval, 1 = gentle figure-8, 2 = medium weave
    const t = ai.aiManeuverTimer;
    let wpX, wpY, wpZ;
    if (tier === 0) {
      // Wide gentle circle over the river valley
      const ang = t * 0.085 + ai.id * 1.1;
      wpX = Math.cos(ang) * 950;
      wpZ = Math.sin(ang) * 950;
      wpY = 620;
      ai.throttle = 0.62;
    } else if (tier === 1) {
      // Smooth figure-8 pattern (great for deflection shooting)
      const ang = t * 0.11 + ai.id * 1.5;
      wpX = Math.sin(ang) * 1100;
      wpZ = Math.sin(ang * 2) * 580;
      wpY = 700 + Math.sin(ang) * 70;
      ai.throttle = 0.68;
    } else {
      // Moderate S-turns with mild climbs/dives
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

  // Find nearest live enemy
  let target = null;
  let bestDist = Infinity;
  for (const other of planes) {
    if (!other.alive || !isHostile(ai, other)) continue;
    const d = ai.pos.distanceTo(other.pos);
    if (d < bestDist) { bestDist = d; target = other; }
  }

  // Predictive terrain avoidance first! (checks both current AGL and 3.5s dive trajectory)
  const groundH = Math.max(0, getTerrainHeight(ai.pos.x, ai.pos.z));
  const agl = ai.pos.y - groundH;
  const futureAgl = agl + ai.vel.y * 3.5;
  const terrainDanger = agl < 260 || (ai.vel.y < -12 && futureAgl < 160);
  const aimPoint = _v3.set(0, 850, 0);

  if (terrainDanger) {
    // Immediate wings-level + pull-up recovery (positive inRoll rolls right, reducing positive rollAngle!)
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
    ai.aiExtendTimer = 0;
    return;
  } else if (ai.pos.length() > 2600) {
    // Return to arena center
    aimPoint.set(0, 750, 0);
    ai.throttle = 0.85;
  } else if (target) {
    // Lead pursuit calculation
    const timeToTarget = Math.min(1.8, bestDist / ai.spec.mgSpeed);
    aimPoint.copy(target.pos).addScaledVector(target.vel, timeToTarget);
    // Slight altitude advantage preference when far
    if (bestDist > 900) aimPoint.y += 180;
    ai.throttle = bestDist > 600 ? 0.98 : 0.78;
    ai.wep = bestDist > 1000 && ai.engineTemp < 100;
  }

  // Convert desired direction into AI's local frame
  const toAim = aimPoint.sub(ai.pos).normalize();
  const invQ = _qStep.copy(ai.quat).invert();
  toAim.applyQuaternion(invQ); // local: -Z forward, +Y up, +X right

  // Realistic post-merge extension: after flying closely past an enemy, extend for ~2.2-3.2s before turning back
  if (ai.aiExtendTimer > 0) {
    ai.aiExtendTimer -= dt;
  } else if (target && bestDist < 210 && toAim.z > 0.35 && agl > 260) {
    ai.aiExtendTimer = 2.2 + Math.random() * 1.0;
  }

  let cmdPitch = 0, cmdRoll = 0, cmdYaw = 0;

  if (ai.stallAmount > 0.32 || ai.speed < ai.spec.stallSpeed * 1.25) {
    // Stall recovery
    cmdPitch = -0.5;
    cmdRoll = 0;
    cmdYaw = 0;
    ai.throttle = 1.0;
  } else if (ai.aiExtendTimer > 0 && agl > 220) {
    // Smooth climbing extension after a head-on pass (positive rollAngle -> positive roll to level wings)
    cmdPitch = 0.24;
    cmdRoll = Math.max(-0.85, Math.min(0.85, ai.rollAngle * 1.1));
    cmdYaw = 0;
    ai.throttle = 0.95;
  } else {
    // Human-like flying: bank toward target first, avoid heavy negative Gs, respect pilot G-limit!
    const desiredRoll = Math.atan2(toAim.x, Math.max(0.2, toAim.y));
    const localPitch = Math.atan2(toAim.y, Math.max(0.15, -toAim.z));
    const gEase = ai.gForce > 5.0 ? Math.max(0.25, 1 - (ai.gForce - 5.0) * 0.35) : 1.0;

    cmdRoll = Math.max(-0.85, Math.min(0.85, desiredRoll * 1.15));
    // Only pull hard once wings are reasonably banked toward the target
    const bankAlign = Math.max(0.2, Math.cos(Math.min(Math.PI, Math.abs(desiredRoll))));
    cmdPitch = Math.max(-0.25, Math.min(0.75 * gEase, localPitch * 1.45 * bankAlign));
    cmdYaw = Math.max(-0.35, Math.min(0.35, -toAim.x * 0.55));
  }

  // Human reaction smoothing (~0.35s stick lag so player can genuinely out-maneuver AI)
  const aiResp = Math.min(1, dt * 2.6);
  ai.inRoll  += (cmdRoll  - ai.inRoll)  * aiResp;
  ai.inPitch += (cmdPitch - ai.inPitch) * aiResp;
  ai.inYaw   += (cmdYaw   - ai.inYaw)   * aiResp;

  // Controlled burst fire only when cleanly lined up within range
  ai.aiBurstTimer -= dt;
  if (target && bestDist < 580 && toAim.z < -0.976 && ai.aiExtendTimer <= 0) {
    if (ai.aiBurstTimer <= -0.6) ai.aiBurstTimer = 0.85 + Math.random() * 0.5;
    if (ai.aiBurstTimer > 0) {
      ai.fireMG = true;
      if (bestDist < 420 && (ai.cannonAmmo > 0 || ai.spec.mgAmmo === 0)) ai.fireCannon = true;
    }
  }
}
