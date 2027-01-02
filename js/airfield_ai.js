'use strict';

const runwayClamp = THREE.MathUtils.clamp;
const runwayAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const runwayNose = new THREE.Vector3();

let airfieldStats;
function resetAirfieldStats() {
  const counts = () => ({ returns: 0, landed: 0, launches: 0, lost: 0 });
  airfieldStats = { allied: counts(), axis: counts() };
}

function airfieldEvent(ai, event) {
  if (ai.isPlayer || !ai.airfieldPlan || gameMode === 'practice') return;
  if (event !== 'service') airfieldStats[ai.side][event]++;
  if (!showAirTraffic || !['landed','service','launches'].includes(event)) return;
  const icon = {landed:'🛬', service:'🔧', launches:'🛫'}[event];
  addKillFeed(`${icon} ${ai.callsign} · ${L().traffic[event]} · ${ai.airfieldPlan.af.name}`, ai.side);
}

function clearApproach(af, angle) {
  // Avoid the ridge at the far end of a rotated runway.
  for (let z = 320; z <= 1600; z += 40) {
    const terrain = getTerrainHeight(af.x + z * Math.sin(angle), af.z + z * Math.cos(angle));
    if (terrain + 10 > af.y + (z - 220) * 0.14) return false;
  }
  return true;
}

function runwayAvailable(af, self) {
  let grounded = 0;
  for (const p of planes) {
    if (p === self || !p.alive) continue;
    if (p.onGround && getAirfieldAt(p.pos.x, p.pos.z) === af) {
      const cross = (p.pos.x - af.x) * Math.cos(af.angle) - (p.pos.z - af.z) * Math.sin(af.angle);
      if (++grounded > 2 || Math.abs(cross) < 20 || p.speed > 1) return false;
    }
    // Reserve the entire strip from final approach through departure.
    const r = p.airfieldPlan;
    if (r?.af === af && ['final','service','taxi','turn','takeoff','abort','climb'].includes(r.phase)) return false;
  }
  return true;
}

function beginReturn(ai) {
  let af = ai.onGround && getAirfieldAt(ai.pos.x, ai.pos.z), best = af ? 0 : Infinity;
  for (const field of AIRFIELDS) {
    if (field.side !== ai.side) continue;
    const cost = Math.hypot(ai.pos.x - field.x, ai.pos.z - field.z) +
      (runwayAvailable(field, ai) ? 0 : 20000);
    if (cost < best) { af = field; best = cost; }
  }
  if (!af) return;
  ai.pilotPlan = ai.duelState = null;
  const along = (ai.pos.x - af.x) * Math.sin(af.angle) + (ai.pos.z - af.z) * Math.cos(af.angle);
  const angle = along < 0 && clearApproach(af, af.angle + Math.PI) ? af.angle + Math.PI : af.angle;
  const first = !ai.airfieldPlan;
  ai.airfieldPlan = { af, angle, phase: 'return', side: ai.id % 2 ? 1 : -1, nextScan: 0 };
  if (first && !ai.onGround) airfieldEvent(ai, 'returns');
}

// Keep navigating toward the field while evading. Never disturb the final approach.
function returnThreat(ai, r) {
  if (ai.aiManeuverTimer >= (r.nextScan ?? 0)) {
    r.nextScan = ai.aiManeuverTimer + 0.25;
    r.pursued = ai.aiHitTimer > 1 || planes.some(p => {
      if (!p.alive || p === ai || !isHostile(ai, p) || p.pos.distanceToSquared(ai.pos) > 800 ** 2) return false;
      const line = _aiTmp1.copy(ai.pos).sub(p.pos).normalize();
      if (p.spec.radarStealth && !aiSeesAircraft(ai, p, ai.pos.distanceTo(p.pos), line.dot(runwayNose))) return false;
      return line.dot(runwayNose) > 0.25 && line.dot(_aiTmp2.set(0,0,-1).applyQuaternion(p.quat)) > 0.75;
    });
  }
  return r.pursued;
}

function groundPilot(ai, r, x, z, heading) {
  ai.inRoll = ai.inPitch = ai.inYaw = ai.throttle = 0;
  ai.wep = false;
  if (!['taxi','turn','takeoff','abort'].includes(r.phase)) r.phase = 'service';
  // Finish braking even if the obstacle clears before we stop.
  if (r.phase === 'abort') {
    if (ai.speed >= 10) return;
    r.phase = 'taxi';
  }
  if (r.phase === 'service') {
    if (ai.speed > 0 || ai.serviceDeficit > 0) return;
    // Backtrack to the threshold to leave enough takeoff roll for jets.
    r.phase = z >= RUNWAY_START ? 'turn' : 'taxi';
  }
  // Do not taxi into a player who entered the strip after touchdown.
  for (const other of planes) {
    if (other === ai || !other.alive || !other.onGround) continue;
    if (getAirfieldAt(other.pos.x, other.pos.z) !== r.af) continue;
    const ox = other.pos.x - ai.pos.x, oz = other.pos.z - ai.pos.z;
    const ahead = ox * runwayNose.x + oz * runwayNose.z;
    const lateral = Math.abs(ox * runwayNose.z - oz * runwayNose.x);
    if (ahead > 0 && lateral < 18 && ai.pos.distanceTo(other.pos) < 28 + ai.speed * ai.speed / 14) {
      if (r.phase === 'takeoff' && z < RUNWAY_START - 30) r.phase = 'abort';
      return;
    }
  }
  ai.flaps = true;
  let error;
  if (r.phase === 'taxi') {
    error = runwayAngle(Math.atan2(x, z - RUNWAY_START - 50) - heading);
    if (z > RUNWAY_START + 10) r.phase = 'turn';
  }
  if (r.phase === 'turn') {
    error = runwayAngle(-heading);
    if (Math.abs(error) < 0.06) r.phase = 'takeoff';
  }
  if (r.phase === 'takeoff') {
    error = runwayAngle(Math.atan2(x, 120) - heading);
    ai.throttle = 1;
    ai.wep = true;
    ai.inPitch = 0.65;
  } else {
    const target = Math.abs(error) > 0.35 || z > RUNWAY_START - 20 ? 5 : 12;
    ai.throttle = ai.speed > target + 1 ? 0 : runwayClamp(0.25 + (target - ai.speed) * 0.2, 0.05, 0.8);
  }
  ai.inYaw = runwayClamp(error * 3, -1, 1);
}

// Coordinates in the runway frame. Positive z is the approach end.
function updateAirfieldPilot(ai) {
  const r = ai.airfieldPlan, af = r.af;
  const angle = r.angle ?? af.angle;
  const c = Math.cos(angle), s = Math.sin(angle);
  const dx = ai.pos.x - af.x, dz = ai.pos.z - af.z;
  const x = dx * c - dz * s, z = dx * s + dz * c;
  const h = ai.pos.y - af.y - 2.5;
  const nose = runwayNose.set(0,0,-1).applyQuaternion(ai.quat);
  const heading = runwayAngle(Math.atan2(-nose.x, -nose.z) - angle);
  if (ai.onGround) {
    groundPilot(ai, r, x, z, heading);
    return;
  }
  if (r.phase === 'takeoff') r.phase = 'climb';
  const speed = Math.max(20, ai.speed);
  const stall = ai.stallReferenceAt(1);
  const approachSpeed = stall * 1.32;
  const distance = z - 220;
  const entry = 2200;
  const holding = 700 + 65 * (ai.id % 5);
  let course = 0, targetH = 290, targetSpeed = Math.max(92, approachSpeed * 1.45);
  let sink = 0;
  if (r.phase === 'return' && z > entry - 250 && Math.abs(x) < 1050 && h < 450) {
    r.phase = runwayAvailable(af, ai) ? 'final' : 'hold';
    if (r.phase === 'hold' && AIRFIELDS.some(f => f !== af && f.side === ai.side && runwayAvailable(f, ai))) {
      beginReturn(ai);
      return;
    }
  }
  if (r.phase === 'hold' && z < 800) r.phase = 'return';
  if (r.phase === 'final') {
    const unstable = distance < 700 && (Math.abs(x) > 80 || Math.abs(heading) > 0.35 ||
      h > 180 || speed > ai.spec.stallSpeed * 2.35);
    // A late final must not land on partially extended gear.
    const gearLate = distance < 220 && !ai.gearLocked;
    if (!runwayAvailable(af, ai) || unstable || gearLate || distance < -160 ||
        (distance < 220 && (Math.abs(x) > 26 || Math.abs(ai.rollAngle) > 0.36 || h > 65))) {
      r.phase = 'goAround';
    }
  }
  if (r.phase === 'return' || r.phase === 'hold') {
    const aimZ = r.phase === 'hold' ? 350 : entry + 200;
    const aimX = r.side * holding;
    course = Math.atan2(x - aimX, z - aimZ);
    targetH += 35 * (ai.id % 4);
    const far = Math.hypot(x - aimX, z - aimZ) > 1200 || h > 700;
    if (far) targetSpeed = Math.max(targetSpeed, ai.spec.cruiseSpeed * 1.15);
    if (returnThreat(ai, r) && h > 260 && far) {
      course += 0.78 * Math.sin(ai.aiManeuverTimer * 1.35 + ai.id);
      targetSpeed = ai.spec.cruiseSpeed * 1.3;
    }
    if (z > entry && Math.abs(x - aimX) < 180 && h > 440) r.phase = 'hold';
  } else if (r.phase === 'final') {
    course = Math.atan2(x, runwayClamp(distance * 0.35, 90, 370));
    targetH = Math.max(0, distance * 0.14);
    sink = -speed * 0.14;
    targetSpeed = approachSpeed + runwayClamp((distance - 300) / 40, 0, 30);
  }
  const climb = r.phase === 'climb' || r.phase === 'goAround';
  const final = r.phase === 'final';
  ai.gearDown = !!ai.spec.fixedGear || final || (climb && h < 15);
  ai.flaps = final || (climb && speed < approachSpeed * 1.2);
  ai.wep = climb && ai.engineTemp < 104;
  const drag = ai.spec.dragCoeff + ai.spec.flaps.drag * ai.flapExtension + (ai.spec.fixedGear ? 0 : 0.00065 * ai.gearProgress);
  ai.throttle = climb ? 1 : runwayClamp((drag * speed * speed + 1 + (targetSpeed - speed) * 0.9) /
    (ai.spec.thrust * Math.max(0.1, ai.enginePower)), 0, 1);
  const error = runwayAngle(course - heading);
  const terrainAhead = Math.max(0, getTerrainHeight(ai.pos.x + ai.vel.x * 2, ai.pos.z + ai.vel.z * 2));
  const recover = !final && ai.pos.y + Math.min(0, ai.vel.y * 2) < terrainAhead + 135;
  const bank = climb || recover ? 0 : runwayClamp(error * 1.6, -1.08, 1.08);
  const desiredVy = climb || recover ? speed * 0.23 : runwayClamp(sink + (targetH - h) * 0.55, -speed * 0.32, speed * 0.22);
  const vy = final && h < 15 ? runwayClamp(desiredVy, -5, -1.5) : desiredVy;
  const trim = final && h < 15 ? 1 : 5;
  const pitch = runwayClamp((vy + trim) / speed + (vy - ai.vel.y) * 0.005, -0.34, 0.32);
  const pitchRate = (pitch - ai.pitchAngle) * 1.6 - ai.angVelP * 0.26;
  const turnRate = climb || recover ? 0 : runwayClamp(error * 1.1, -0.36, 0.36);
  const cr = Math.cos(ai.rollAngle), sr = Math.sin(ai.rollAngle);
  const q = runwayClamp((speed / ai.spec.cruiseSpeed) ** 1.35, 0.18, 1.22);
  ai.inRoll = runwayClamp(((ai.rollAngle - bank) * 2.8 - ai.angVelR * 0.45) / (ai.spec.rollRate * q), -1, 1);
  ai.inPitch = runwayClamp((pitchRate * cr + turnRate * sr) / (ai.spec.pitchRate * q), -1, 1);
  ai.inYaw = runwayClamp((turnRate * cr - pitchRate * sr) / (ai.spec.yawRate * q), -1, 1);
  if (climb && h > 230) {
    ai.gearDown = !!ai.spec.fixedGear;
    ai.flaps = false;
    if (r.phase === 'climb') ai.airfieldPlan = null;
    else r.phase = z > 800 ? 'hold' : 'return';
  }
}
