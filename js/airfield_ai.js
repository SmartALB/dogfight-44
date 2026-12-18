'use strict';

const runwayClamp = THREE.MathUtils.clamp;
const runwayAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const runwayNose = new THREE.Vector3();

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
    if (r?.af === af && ['final','service','taxi','turn','takeoff','climb'].includes(r.phase)) return false;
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
  ai.airfieldPlan = { af, phase: 'return', side: ai.id % 2 ? 1 : -1 };
}

function groundPilot(ai, r, x, z, heading) {
  ai.inRoll = ai.inPitch = ai.inYaw = ai.throttle = 0;
  ai.wep = false;
  if (!['taxi','turn','takeoff'].includes(r.phase)) r.phase = 'service';
  if (r.phase === 'service') {
    if (ai.speed > 0 || ai.serviceDeficit > 0) return;
    // Backtrack to the threshold to leave enough takeoff roll for jets.
    r.phase = z > 210 ? 'turn' : 'taxi';
  }
  // Do not taxi into a player who entered the strip after touchdown.
  for (const other of planes) {
    if (other === ai || !other.alive || !other.onGround) continue;
    if (getAirfieldAt(other.pos.x, other.pos.z) !== r.af) continue;
    const ahead = (other.pos.x - ai.pos.x) * runwayNose.x + (other.pos.z - ai.pos.z) * runwayNose.z;
    if (ahead > 0 && ai.pos.distanceTo(other.pos) < 28 + ai.speed * ai.speed / 14) return;
  }
  ai.flaps = true;
  let error;
  if (r.phase === 'taxi') {
    error = runwayAngle(Math.atan2(x, z - 260) - heading);
    if (z > 220) r.phase = 'turn';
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
    const target = Math.abs(error) > 0.35 || z > 190 ? 5 : 12;
    ai.throttle = ai.speed > target + 1 ? 0 : runwayClamp(0.25 + (target - ai.speed) * 0.2, 0.05, 0.8);
  }
  ai.inYaw = runwayClamp(error * 3, -1, 1);
}

// Coordinates in the runway frame. Positive z is the approach end.
function updateAirfieldPilot(ai) {
  const r = ai.airfieldPlan, af = r.af;
  const c = Math.cos(af.angle), s = Math.sin(af.angle);
  const dx = ai.pos.x - af.x, dz = ai.pos.z - af.z;
  const x = dx * c - dz * s, z = dx * s + dz * c;
  const h = ai.pos.y - af.y - 2.5;
  const nose = runwayNose.set(0,0,-1).applyQuaternion(ai.quat);
  const heading = runwayAngle(Math.atan2(-nose.x, -nose.z) - af.angle);
  if (ai.onGround) {
    groundPilot(ai, r, x, z, heading);
    return;
  }
  if (r.phase === 'takeoff') r.phase = 'climb';
  const speed = Math.max(20, ai.speed);
  const stall = ai.stallReference * (ai.flaps ? 1 : 0.84);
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
    if (!runwayAvailable(af, ai) || unstable || distance < -160 ||
        (distance < 220 && (Math.abs(x) > 26 || Math.abs(ai.rollAngle) > 0.36 || h > 65))) {
      r.phase = 'goAround';
    }
  }
  if (r.phase === 'return' || r.phase === 'hold') {
    const aimZ = r.phase === 'hold' ? 350 : entry + 200;
    const aimX = r.side * holding;
    course = Math.atan2(x - aimX, z - aimZ);
    targetH += 35 * (ai.id % 4);
    if (z > entry && Math.abs(x - aimX) < 180 && h > 440) r.phase = 'hold';
  } else if (r.phase === 'final') {
    course = Math.atan2(x, runwayClamp(distance * 0.35, 90, 370));
    targetH = Math.max(0, distance * 0.14);
    sink = -speed * 0.14;
    targetSpeed = approachSpeed + runwayClamp((distance - 300) / 40, 0, 30);
  }
  const climb = r.phase === 'climb' || r.phase === 'goAround';
  const final = r.phase === 'final';
  ai.gearDown = final || (climb && h < 15);
  ai.flaps = final || (climb && speed < approachSpeed * 1.2);
  ai.wep = climb && ai.engineTemp < 104;
  const drag = ai.spec.dragCoeff + (ai.flaps ? 0.00055 : 0) + (ai.gearDown ? 0.00065 : 0);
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
    ai.gearDown = ai.flaps = false;
    if (r.phase === 'climb') ai.airfieldPlan = null;
    else r.phase = z > 800 ? 'hold' : 'return';
  }
}
