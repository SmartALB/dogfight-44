'use strict';

// Each step is either a moving pursuit point, a banked turn, or a rotation
// measured from the aircraft's actual angular velocity (not the input command).
const FLIGHT_PLANS = {
  LEAD_PURSUIT: ['lead', 'track'],
  HEAD_ON_PASS: ['lead', 'break'],
  OFFSET_PASS: ['offset', 'extend'],
  EXTEND_RESET: ['extend', 'climbTurn', 'lag', 'lead'],
  SLASH_PASS: ['track', 'separate', 'climbTurn', 'lag'],
  BANK_REENTRY: ['reentry', 'track'],
  GET_ON_SIX: ['tail', 'lag', 'lead'],
  LAG_PURSUIT: ['lag', 'lead'],
  PURE_PURSUIT: ['direct', 'lead'],
  HIGH_YOYO: ['up', 'cutIn', 'lead'],
  LOW_YOYO: ['down', 'cutIn', 'lead'],
  BOOM_ZOOM: ['gain', 'dive', 'extend', 'zoom'],
  HIGH_SPEED_PASS: ['direct', 'track', 'extend'],
  BARREL_ATTACK: ['barrel', 'lag', 'lead'],
  ZOOM_CLIMB: ['zoom', 'level', 'tail'],
  ENERGY_TRAP: ['climbTurn', 'reverse', 'dive', 'lead'],
  VERTICAL_REVERSAL: ['up', 'wingover', 'direct'],
  BREAK_LEFT: ['break', 'level'],
  BREAK_RIGHT: ['break', 'level'],
  SCISSORS: ['break', 'reverse', 'break', 'lag'],
  ROLLING_SCISSORS: ['barrel', 'reverseBarrel', 'lag'],
  DEFENSIVE_SPIRAL: ['spiral', 'spiral', 'level'],
  JINK: ['jink', 'counter', 'jink', 'level'],
  BREAK_REVERSAL: ['break', 'reverse', 'direct'],
  TURN_REVERSAL: ['sustain', 'cutIn', 'lead'],
  CIRCLE_FIGHT: ['tightCircle', 'cutIn', 'lead'],
  CLIMBING_SPIRAL: ['spiralUp', 'level'],
  SNAP_REVERSAL: ['feintBank', 'reverseBank', 'level'],
  DIVING_ESCAPE: ['unload', 'diveRight', 'extend'],
  OVERSHOOT_REVERSAL: ['brakeTurn', 'reverse', 'lead'],
  BARREL_ROLL: ['barrel', 'level'],
  SNAP_ROLL: ['snap', 'level'],
  AILERON_ROLL: ['roll', 'level'],
  SPLIT_S: ['invert', 'halfLoop', 'level'],
  IMMELMANN: ['halfLoop', 'invert', 'level'],
  LOOP: ['loop', 'level'],
  HAMMERHEAD: ['vertical', 'pivot', 'recover'],
  CHANDELLE: ['climbTurn', 'climbTurn', 'level'],
  WINGOVER: ['up', 'wingover', 'recover'],
  HALF_CUBAN_EIGHT: ['fiveEighths', 'invert', 'recover']
};
const PILOT_STYLES = {
  ho229: 'pass',
  beaufighter: 'pass', a36: 'energy', il2: 'pass', hs129: 'pass', ki51: 'turn',
  tempest: 'energy', typhoon: 'pass', mosquito: 'pass',
  yak9t: 'energy', yak9u: 'vertical', ki61: 'energy', n1k1: 'turn', ki44: 'vertical',
  spitfire: 'turn', hurricane: 'turn', zero: 'turn', yak3: 'turn',
  p51: 'energy', p47: 'energy', ta152: 'energy', p38: 'energy', mig3: 'energy', p39: 'energy',
  me262: 'pass', he162: 'pass', me410: 'pass', meteor: 'pass', ki45: 'pass',
  fw190: 'roll', fw190d9: 'energy', corsair: 'roll', la5fn: 'roll', la7: 'roll', hellcat: 'turn',
  bf109: 'vertical', ki84: 'vertical'
};
// Desired height advantage in metres, not an absolute altitude.
const ATTACK_HEIGHT = {
  ho229: 450,
  beaufighter: 300, a36: 400, il2: 250, hs129: 250,
  tempest: 500, typhoon: 350, mosquito: 450,
  yak9t: 350, yak9u: 450, ki61: 500, ki44: 550,
  p47: 550, p38: 500, ta152: 500, p51: 450, fw190: 400, fw190d9: 450, corsair: 400, hellcat: 350, p39: 350, mig3: 550,
  bf109: 350, ki84: 300, me262: 400, he162: 350, me410: 350, meteor: 400, ki45: 350
};
const PILOT_INTERVAL = { rookie: 0.95, veteran: 0.55, ace: 0.30, legend: 0.15 };
const ROLL_STEPS = { roll: 2, snap: 2, barrel: 2, reverseBarrel: 2, invert: 1 };
const PITCH_STEPS = { halfLoop: 1, loop: 2, fiveEighths: 1.25 };
const ACROBATIC = new Set(['SPLIT_S','IMMELMANN','LOOP','HAMMERHEAD','HALF_CUBAN_EIGHT',
  'BARREL_ATTACK','ROLLING_SCISSORS','BARREL_ROLL','SNAP_ROLL','AILERON_ROLL','DEFENSIVE_SPIRAL']);

// One encounter per pilot. Use aircraft-relative angles, not the camera or
// the player's inputs. Keep the encounter alive across brief losses of aim.
function observeDuel(ai, target, distance, agl, threat, dt) {
  const now = ai.aiManeuverTimer;
  let d = ai.duelState;
  if (!d || d.target !== target) {
    d = ai.duelState = { target, active: false, until: 0, history: [], counter: false,
      pressure: 0, tailTime: 0, braking: 0, turning: 0,
      velocity: target.vel.clone(), accel: new THREE.Vector3(),
      lastAim: new THREE.Vector3(), aimRate: new THREE.Vector3() };
  }
  const gap = now - d.sample;
  const skill = AI_PROFILES[aiDifficulty].tracking;
  if (gap > 0 && gap < 0.2) {
    const change = _aiTmp2.subVectors(target.vel,d.velocity).multiplyScalar(1/gap);
    // Discard teleports and collision impulses; learn only from observed motion.
    if (change.lengthSq() < 120 ** 2) {
      d.accel.lerp(change.multiplyScalar(skill), 1 - Math.exp(-gap * 10));
      const braking = (d.velocity.length() - target.speed) / gap > 5;
      const turning = d.accel.length() > 15 * skill;
      d.braking += (+braking - d.braking) * (1 - Math.exp(-gap / 3));
      d.turning += (+turning - d.turning) * (1 - Math.exp(-gap / 3));
    } else d.accel.set(0,0,0);
  } else d.accel.set(0,0,0);
  d.velocity.copy(target.vel);
  d.sample = now;
  d.energy = ai.pos.y - target.pos.y + (ai.speed ** 2 - target.speed ** 2) / 19.62;
  const line = _aiTmp1.copy(target.pos).sub(ai.pos).normalize();
  d.ahead = line.dot(_aiEnemyFwd.set(0,0,-1).applyQuaternion(ai.quat));
  d.aim = -line.dot(_aiEnemyFwd.set(0,0,-1).applyQuaternion(target.quat));
  d.closing = line.dot(_aiTmp2.copy(ai.vel).sub(target.vel));
  d.score = (2 + d.ahead - d.aim) / 4;
  while (d.history.length && now - d.history[d.history.length - 1].time >= 24) d.history.pop();
  if (aiDifficulty === 'rookie') return d;
  // Learn whether this opponent keeps closing or matches speed while following.
  if (d.ahead < -0.5 && d.aim > 0.7 && distance < 900) {
    d.pressure += (THREE.MathUtils.clamp(d.closing / 60, -1, 1) - d.pressure) * Math.min(1, dt * 1.5);
  } else d.pressure *= Math.max(0, 1 - dt / 12);
  if (threat && d.ahead < -0.15) {
    if (!d.active) {
      d.counter = false;
      d.clear = 0;
      d.side = ai.aiBreakDir;
      d.tailTime = 0;
    }
    d.active = true;
    d.until = now + (aiDifficulty === 'veteran' ? 7 : 13);
  }
  if (!d.active) return d;
  if (now >= d.until || distance > 1500 || agl < 290 || ai.wingGLimit < 5 || ai.parts.tail < 35) {
    if (d.history[0]?.result === 'pending') d.history[0].result = 'inconclusive';
    d.active = d.counter = false;
    return d;
  }
  d.clear = d.aim < 0.65 ? d.clear + dt : 0;
  const delay = PILOT_INTERVAL[aiDifficulty];
  const anticipation = 0.9 + skill * (0.85 + d.pressure * 0.25);
  const crossing = d.closing > 45 && distance / d.closing < anticipation
    && d.ahead > (threat ? -0.35 : -0.55);
  if (!d.counter && (crossing || (d.ahead > 0.1 && (d.clear >= delay || d.ahead > 0.65)))) {
    d.counter = true;
    d.counterStart = now;
  }
  if (d.counter && ((d.ahead < -0.35 && threat) ||
      (now - d.counterStart > 4 && d.ahead < -0.25 && d.aim > 0.4))) {
    d.counter = false;
    d.side = -d.side;
  }
  d.tailTime = d.aim < -0.5 && d.ahead > 0.7 && distance < 1000 ? d.tailTime + dt : 0;
  const last = d.history[0];
  if (last && last.result === 'pending') {
    if (d.tailTime >= 0.5) last.result = 'reversed';
    else if (!d.counter || now - last.time > 5) last.result = d.score > last.entry + 0.14 ? 'improved' : 'failed';
  }
  return d;
}

function recordDefense(ai, plan, d) {
  if (!plan?.defensive || plan.target !== d.target.id || plan.recorded || aiDifficulty === 'rookie') return;
  plan.recorded = true;
  const delta = d.score - plan.entry;
  const result = d.counter ? 'pending' : delta > 0.14 ? 'improved' : 'failed';
  d.history.unshift({ name: plan.name, result, entry: plan.entry, time: ai.aiManeuverTimer });
  d.history.length = Math.min(d.history.length, aiDifficulty === 'veteran' ? 2 : 5);
  if (result === 'failed') d.side = -plan.dir;
}

function pilotIntent(name) {
  if (name === 'CIRCLE_FIGHT' || name === 'SNAP_REVERSAL') return 'REVERSE';
  if (name === 'DIVING_ESCAPE' || name === 'CLIMBING_SPIRAL') return 'ESCAPE';
  if (['TURN_REVERSAL','BREAK_REVERSAL','OVERSHOOT_REVERSAL','SCISSORS','ROLLING_SCISSORS','SPLIT_S'].includes(name)) return 'REVERSE';
  if (['BREAK_LEFT','BREAK_RIGHT','JINK','DEFENSIVE_SPIRAL','BARREL_ROLL','SNAP_ROLL','AILERON_ROLL'].includes(name)) return 'ESCAPE';
  return 'PURSUE';
}

// Compare the two airframes, not just the pilot's preferred style.
function matchupDefense(ai, target, distance, agl) {
  const own = ai.spec, rival = target.spec;
  const style = PILOT_STYLES[own.id];
  if (rival.id === 'zero' && own.diveFactor >= 1.25 && agl > 900 &&
      ai.speed < own.compressSpeed * 0.94) return 'DIVING_ESCAPE';
  if (style === 'roll' && own.rollRate > rival.rollRate * 1.12 &&
      distance < 550 && ai.speed < own.compressSpeed) return 'SNAP_REVERSAL';
  if (style === 'turn' && cleanPitchRate(own, ai.speed) >= cleanPitchRate(rival, target.speed) * 1.08 &&
      ai.speed < own.cruiseSpeed * 1.25) return 'CIRCLE_FIGHT';
  if (own.stats.climb >= 90 && own.stats.climb >= rival.stats.climb + 6 &&
      !own.jet && distance > 320 && ai.speed > own.cruiseSpeed * 0.95 &&
      ai.speed >= target.speed && ai.parts.engine > 70 && ai.engineTemp < 100) return 'CLIMBING_SPIRAL';
  return null;
}

// Estimate the radius of a loaded pull-out, not the instantaneous nose rate.
// Allow for high-speed compression, AI authority, tail damage and wing load.
function recoveryRadius(ai, speed) {
  const s = ai.spec;
  const authority = aiDifficulty === 'rookie' ? 0.72 : aiDifficulty === 'veteran' ? 0.88 : 0.98;
  const compression = Math.max(0.55, Math.min(1, 1 - (speed - s.compressSpeed) / 140));
  const rate = s.pitchRate * 0.84 * authority * 0.8 * Math.min(1, s.cornerSpeed / speed)
    * compression * (0.48 + 0.52 * ai.parts.tail / 100);
  return speed / Math.max(0.08, rate * 0.7 * ai.wingGLimit / 7.5);
}

// Only external cues: a missing wing, visible fire or a near-stalled target.
function exposedTarget(target) {
  return !!target.brokenWing || target.engineFire > 0 || target.speed < target.spec.stallSpeed * 1.4;
}

// Tactical role is separate from preferred handling (e.g. Corsair rolls
// well, but a heavy twin must still preserve speed on an attack run).
function fighterDoctrine(spec) {
  if (spec.jet) return 'jet';
  switch (spec.id) {
    case 'il2': case 'hs129': case 'ki51': case 'a36': return 'strike';
    case 'me410': case 'beaufighter': case 'mosquito': case 'ki45': return 'heavy';
    case 'p47': case 'p51': case 'ta152': case 'p38': case 'typhoon': return 'dive';
    default: return PILOT_STYLES[spec.id] === 'vertical' ? 'energy' : PILOT_STYLES[spec.id];
  }
}

// Only remember completed attacks against this opponent. A shot or an
// improved position breaks the streak; changing targets replaces duelState.
function recordAttack(plan, d, now) {
  if (!plan?.finished || plan.recorded || plan.defensive || plan.model ||
      plan.target !== d.target.id || aiDifficulty === 'rookie') return;
  plan.recorded = true;
  const recent = d.attackMisses ??= new Map();
  if (plan.hadShot || d.score > plan.entry + 0.1) {
    recent.delete(plan.name);
    return;
  }
  const last = recent.get(plan.name);
  const count = last && now - last.time < 25 ? last.count + 1 : 1;
  const threshold = aiDifficulty === 'veteran' ? 3 : 2;
  recent.set(plan.name, { count, time: now, retry: now + (count >= threshold ? 12 : 0) });
}

function attackAvailable(d, name, now) {
  return !(d.attackMisses?.get(name)?.retry > now);
}

// Choose the kind of fight before selecting a steering primitive. A temporary
// extension is useful after a merge, not with a gun already on our six.
function combatStrategy(ai, target, distance, agl, threat) {
  const d = ai.duelState, own = ai.spec, rival = target.spec;
  if (aiDifficulty === 'rookie' || agl < 380 || ai.speed < ai.stallReference * 1.55 ||
      ai.wingGLimit < 5 || ai.parts.tail < 45 || ai.parts.engine < 55 ||
      ai.engineTemp > 105 || threat || d.active) return null;
  const margin = aiDifficulty === 'legend' ? 5 : aiDifficulty === 'ace' ? 9 : 15;
  const outturned = rival.stats.turn - own.stats.turn >= margin;
  const faster = own.maxSpeed > rival.maxSpeed || own.stats.speed > rival.stats.speed + 3;
  const frontal = d.ahead > 0.83 && d.aim > 0.78 && d.closing > 60;
  const role = fighterDoctrine(own);
  const pass = role === 'jet' || role === 'dive' || role === 'heavy';
  const reserve = ai.speed > own.cornerMax && d.energy > 100;
  // Avoid repeated half-loops after the merge. Use the separation to
  // reverse in a bank while retaining enough speed for the next run.
  if (pass && outturned && distance > 950 && d.ahead < 0.1 &&
      ai.speed > own.cornerMin && d.energy > 0) return 'BANK_REENTRY';
  if (pass && reserve && d.ahead > 0.68 && distance < 1900 &&
      (role === 'jet' || ai.pos.y - target.pos.y > 260) && d.aim < 0.75) {
    return 'SLASH_PASS';
  }
  if (frontal) {
    // Break the line of fire before gun range, even if our armour is better.
    const betterInTurn = own.stats.turn > rival.stats.turn && own.stats.speed >= rival.stats.speed &&
      own.stats.fire < rival.stats.fire &&
      own.stats.armor < rival.stats.armor && aiDifficulty !== 'veteran';
    const risky = betterInTurn || rival.stats.fire - own.stats.fire >= margin ||
      (rival.stats.armor - own.stats.armor >= margin && rival.stats.turn >= own.stats.turn) ||
      (outturned && faster);
    if (risky && d.turning < 0.25 &&
        distance < 1600 && distance > Math.max(310, d.closing * 1.6) &&
        ai.aiManeuverTimer >= (d.nextOffset ?? 0)) return 'OFFSET_PASS';
    return null;
  }
  if (d.ahead > 0.93 && distance < 800) return 'LEAD_PURSUIT';
  if (distance > 1350) return null;
  if (exposedTarget(target) && d.energy > -120) return d.ahead > 0 ? 'LEAD_PURSUIT' : 'GET_ON_SIX';
  if (role === 'strike') return d.ahead < 0.6 ? 'LAG_PURSUIT' : null;
  if (role === 'roll' && own.rollRate > rival.rollRate * 1.12 && d.closing > 35 &&
      ai.wingGLimit > 5.8 && ai.parts.tail > 50 && d.ahead > 0.25 &&
      distance < 550 && agl > 600 && ai.speed < own.compressSpeed)
    return 'BARREL_ATTACK';
  if (pass && outturned && d.aim < 0.4 && d.ahead > -0.5 && d.ahead < 0.55 && d.closing < 0 &&
      ai.aiManeuverTimer >= (d.nextReset ?? 0) && (reserve || role === 'jet')) return 'EXTEND_RESET';
  if (pass && outturned && distance < 900 && d.ahead > 0.55 && ai.speed > own.cornerSpeed)
    return 'SLASH_PASS';
  if (!outturned) {
    if (own.stats.turn - rival.stats.turn >= margin && distance < 750 && d.turning > 0.35 &&
        d.ahead < 0.65 && ai.speed < own.cornerMax * 1.15) return 'GET_ON_SIX';
    return null;
  }
  // Don't give away the first reversal on equal terms. A faster top speed
  // alone doesn't buy enough time to extend in front of a turning pursuer.
  if (d.ahead > -0.65 && d.ahead < 0.3 && d.aim < 0.45 && distance < 850 && d.closing < 0 &&
      ai.speed > own.cornerMax && (ai.speed > target.speed + 20 || d.energy > 200) &&
      ai.aiManeuverTimer >= (d.nextReset ?? 0) && (faster || ai.speed > target.speed + 15)) {
    return 'EXTEND_RESET';
  }
  if (d.ahead > 0.3 && d.energy > 180 && ai.speed > own.cornerMax &&
      (d.closing > 30 || d.turning > 0.35)) return 'HIGH_YOYO';
  if (d.ahead > 0.6 && ai.speed > own.cornerMax && d.energy > 0) return 'HIGH_SPEED_PASS';
  if (d.energy < -120 && d.ahead > 0) return 'LAG_PURSUIT';
  return null;
}

function pilotChoices(ai, target, distance, agl, threat) {
  const personality = ai.personality ?? pilotPersonality;
  const style = personality === 'energy' || personality === 'turn' ? personality : PILOT_STYLES[ai.spec.id];
  const d = ai.duelState;
  const { ahead, closing } = d;
  const fast = ai.speed > ai.spec.cruiseSpeed * 0.88;
  const advanced = aiDifficulty !== 'rookie' && ai.speed > ai.stallReference * 1.55 && agl > 380;
  const acro = advanced && ai.wingGLimit > 5.8 && ai.parts.tail > 50 && agl > 570;
  const vertical = acro && fast && ai.speed > Math.max(ai.spec.cornerSpeed * 1.12, ai.stallReference * 2.4)
    && agl > 300 + 2 * recoveryRadius(ai, ai.speed) && !ai.spec.jet && ai.parts.engine > 45 &&
    Math.abs(ai.rollAngle) < 0.6 && Math.abs(ai.pitchAngle) < 0.55;
  const picks = [];
  if (threat) {
    const dodge = (d.active ? d.side : ai.aiBreakDir) < 0 ? 'BREAK_LEFT' : 'BREAK_RIGHT';
    const fit = advanced && ai.wingGLimit > 5 && ai.parts.tail > 40;
    if (fit && d.active && ahead < -0.35) {
      // Lure a persistent, slower pursuer uphill, then cut back as it runs out of speed.
      if ((aiDifficulty === 'ace' || aiDifficulty === 'legend') && distance > 410 && d.energy > 280 &&
          ai.speed > target.speed + 18 && fast && agl > 680 && ai.parts.engine > 75 &&
          ai.engineTemp < 98 && d.aim < 0.92 && d.pressure > -0.65) picks.push('CLIMBING_SPIRAL');
      const tactic = matchupDefense(ai, target, distance, agl);
      if (tactic) picks.push(tactic);
    }
    const canBrake = !ai.spec.jet || target.spec.jet || ai.speed < target.speed;
    if (fit && canBrake && closing > 35 && distance < 400 && (style === 'roll' || style === 'pass')) picks.push('OVERSHOOT_REVERSAL');
    if (fit && d.active) picks.push('TURN_REVERSAL');
    if (fit && canBrake && closing > 35 && distance < 400) picks.push('OVERSHOOT_REVERSAL');
    if (style === 'roll' && acro) picks.push('ROLLING_SCISSORS', 'BARREL_ROLL');
    if (style === 'turn' && advanced) picks.push('SCISSORS');
    if (acro && agl > Math.max(850, ai.speed * 6)) {
      // The descending half-loop consumes a diameter and gains speed.
      if (Math.abs(ai.rollAngle) < 0.55 && Math.abs(ai.pitchAngle) < 0.45 &&
          agl > 250 + 2 * recoveryRadius(ai, Math.min(ai.spec.maxSpeed * 1.2, ai.speed * 1.25))) {
        picks.push('SPLIT_S');
      }
      picks.push('DEFENSIVE_SPIRAL');
    }
    picks.push(dodge, 'JINK');
    if (advanced) picks.push('BREAK_REVERSAL');
    if (acro) picks.push('AILERON_ROLL','SNAP_ROLL','BARREL_ROLL');
  } else if (d.active && d.counter) {
    picks.push(ahead > 0.8 ? 'LEAD_PURSUIT' : 'GET_ON_SIX', 'PURE_PURSUIT', 'LEAD_PURSUIT', 'LAG_PURSUIT');
  } else {
    if (ahead > 0.9 && distance < 850) picks.push('LEAD_PURSUIT');
    if (advanced && ahead > 0 && distance < 420 && closing > 35) picks.push('HIGH_YOYO','LAG_PURSUIT');
    // Bank excess speed as altitude rather than following a tighter opponent flat.
    if (advanced && style === 'energy' && ahead < 0.8 && distance < 850 &&
        ai.speed > ai.spec.cornerMax * 1.15 && ai.spec.cornerSpeed > target.spec.cornerSpeed) {
      picks.push('HIGH_YOYO');
    }
    if (advanced && style === 'pass' && fast && ahead > 0) picks.push('HIGH_SPEED_PASS','ZOOM_CLIMB');
    if (advanced && ai.speed > ai.spec.cruiseSpeed * 0.96 && distance < 1250 && (style === 'vertical' || style === 'energy')) picks.push('ENERGY_TRAP','ZOOM_CLIMB');
    if (vertical && ahead < -0.25) picks.push('IMMELMANN','VERTICAL_REVERSAL','LOOP','HALF_CUBAN_EIGHT','HAMMERHEAD');
    if (acro && style === 'roll' && ahead > 0) picks.push('BARREL_ATTACK');
    if (advanced && agl > 550 && distance < 1100 && ai.speed < target.speed) picks.push('LOW_YOYO');
    if (advanced && ahead < 0) picks.push('WINGOVER','CHANDELLE');
    if (advanced && distance > 850 && style === 'energy') picks.push('HIGH_YOYO');
    picks.push('GET_ON_SIX','PURE_PURSUIT','LAG_PURSUIT','LEAD_PURSUIT');
  }
  let pool = [...new Set(picks)];
  if (threat && d.active && d.history.length && distance > 90) {
    const weights = new Map();
    for (const r of d.history) {
      if (ai.aiManeuverTimer - r.time > (aiDifficulty === 'legend' ? 15 : 10)) continue;
      const penalty = r.result === 'failed' ? 2 : r.result === 'reversed' ? -1 : 0;
      weights.set(r.name, (weights.get(r.name) || 0) + penalty);
    }
    const alternatives = pool.filter(name => (weights.get(name) || 0) < 4);
    if (alternatives.length) pool = alternatives;
    pool.sort((a,b) => (weights.get(a) || 0) - (weights.get(b) || 0));
  }
  const prefer = { aggressive: 'LEAD_PURSUIT', technical: 'LAG_PURSUIT', veteran: 'GET_ON_SIX' }[personality];
  if (prefer && pool.includes(prefer) && ahead < 0.9) pool.unshift(...pool.splice(pool.indexOf(prefer), 1));
  const follow = { HIGH_SPEED_PASS: 'ZOOM_CLIMB', ZOOM_CLIMB: 'GET_ON_SIX',
    SCISSORS: 'BREAK_REVERSAL', BREAK_REVERSAL: 'LEAD_PURSUIT', BOOM_ZOOM: 'HIGH_YOYO' }[ai.pilotPlan?.name];
  if (!threat && ahead > 0.965 && distance < 700) {
    pool.unshift(...pool.splice(pool.indexOf('LEAD_PURSUIT'), 1));
  } else if (ai.pilotPlan?.finished && pool.includes(follow) && personality === 'adaptive') {
    pool.unshift(...pool.splice(pool.indexOf(follow), 1));
  } else if (pool.length > 1 && (personality === 'unpredictable' || (!d.active && pool.length > 2 && pool[0] === ai.pilotPlan?.name))) {
    const index = 1 + Math.floor(Math.random() * (pool.length - 1));
    pool.unshift(...pool.splice(index, 1));
  } else if (personality === 'ace' && !threat && ahead > 0.65 && distance < 700) {
    pool.unshift(...pool.splice(pool.indexOf('LEAD_PURSUIT'), 1));
  }
  const height = ATTACK_HEIGHT[ai.spec.id];
  const advantage = ai.pos.y - target.pos.y;
  const canDive = advantage >= 180 && distance > 850 && distance < 2400 && advantage < distance * 0.7;
  const canClimb = distance > 1800 && distance < 4400 && advantage > -250 &&
    advantage < height && fast && ai.parts.engine > 55 && ai.engineTemp < 105;
  if (height && advanced && !threat && !d.active && ahead > 0.6 && (canClimb || canDive)) {
    pool.unshift('BOOM_ZOOM');
  }
  if (!threat && !d.active && ahead > 0.25 && ahead < 0.965 && distance < 1100 &&
      pool[0] !== 'BOOM_ZOOM' && personality !== 'unpredictable') {
    rankIntercepts(ai, target, distance, agl, pool, personality);
  }
  return pool.slice(0, 6);
}

// Short, constant-speed rollout of pursuit alternatives at scan time, not per frame.
function rankIntercepts(ai, target, distance, agl, pool, personality) {
  const d = ai.duelState;
  const skill = AI_PROFILES[aiDifficulty].tracking;
  const horizon = 1 + 1.6 * skill;
  const ownRate = cleanPitchRate(ai.spec, ai.speed);
  const tight = cleanPitchRate(target.spec, target.speed) > ownRate * 1.08;
  const overshoot = d.closing > 0 && distance - d.closing * horizon < 160 + d.braking * 160 * skill;
  const vulnerable = exposedTarget(target);
  const future = _aiTmp1.subVectors(target.pos,ai.pos).addScaledVector(target.vel,horizon)
    .addScaledVector(d.accel,0.5 * horizon ** 2);
  const forward = _aiEnemyFwd.set(0,0,-1).applyQuaternion(ai.quat);
  let best = 0, high = -Infinity;
  for (let i=0; i<pool.length; i++) {
    const name = pool[i];
    let score = -i * 0.12;
    const lag = name === 'GET_ON_SIX' || name === 'LAG_PURSUIT';
    const lead = name === 'LEAD_PURSUIT' || name === 'PURE_PURSUIT';
    if (lag || lead) {
      const offset = lag ? -Math.min(distance * 0.4,180) / Math.max(50,target.speed) :
        name === 'LEAD_PURSUIT' ? distance / 750 : 0;
      const dir = _aiTmp2.subVectors(target.pos,ai.pos).addScaledVector(target.vel,offset).normalize();
      const turn = Math.min(1, horizon * ownRate * 0.45);
      dir.lerp(forward,1-turn).normalize();
      const travel = ai.speed * horizon;
      const along = dir.dot(future) - travel;
      const range = Math.sqrt(Math.max(1,future.lengthSq() - 2*travel*dir.dot(future) + travel*travel));
      score += skill * (along/range - Math.abs(range-320)/700);
      if (overshoot) score += lag ? 0.6 : -1;
      if (lead && (vulnerable || personality === 'aggressive')) score += 0.65;
      if (lag && personality === 'technical') score += 0.35;
    } else if (name === 'HIGH_YOYO' && d.energy > 60 && (overshoot || (tight && d.turning > 0.35))) {
      score += 1.65;
    } else if (name === 'LOW_YOYO') {
      score += agl > 650 && d.energy < -100 && d.closing < 0 ? 1.2 : -1;
    } else if (name === 'ENERGY_TRAP') {
      score += d.energy > 220 && tight && d.turning > 0.3 ? 1.4 : -1;
    }
    if (score > high) { high = score; best = i; }
  }
  if (best) pool.unshift(...pool.splice(best,1));
}

function getPilotChoices(ai) {
  return ai.pilotPlan ? ai.pilotChoices.slice() : [];
}

// The closest attacker has the direct line. A second pilot takes the opposite
// side of the target's track and stays high until entering weapons range.
function coverSide(ai, target, distance) {
  if (typeof gameMode === 'undefined' || gameMode !== 'team' || target.id == null || distance < 850) return 0;
  for (const ally of planes) {
    if (ally === ai || !ally.alive || ally.side !== ai.side || ally.pilotPlan?.target !== target.id ||
        ally.pilotPlan.defensive || ally.pos.distanceToSquared(target.pos) >= distance ** 2) continue;
    const right = _aiTmp1.set(-target.vel.z,0,target.vel.x).normalize();
    const side = (ally.pos.x-target.pos.x)*right.x + (ally.pos.z-target.pos.z)*right.z;
    return side > 0 ? -1 : 1;
  }
  return 0;
}

function advancePilot(ai, target, distance, agl, threat, dt, useModel) {
  let plan = ai.pilotPlan;
  const now = ai.aiManeuverTimer;
  const unsafe = plan && (ACROBATIC.has(plan.name) || plan.name === 'TURN_REVERSAL') &&
    (agl < 290 || ai.wingGLimit < 5 || ai.parts.tail < 35 || ai.speed < ai.stallReference * 1.32);
  if (unsafe || ai.stallAmount > 0.32 || ai.stallTipOver > 0 || ai.speed < ai.stallReference * 1.25) {
    ai.pilotPlan = null;
    return null;
  }
  const d = observeDuel(ai, target, distance, agl, threat, dt);
  if (!useModel) recordAttack(plan, d, now);
  if (plan?.name === 'CLIMBING_SPIRAL' && plan.target === target.id && d.active &&
      plan.elapsed > 0.9 && target.speed < target.stallReference * 1.4 && d.aim < 0.6 && !d.counter) {
    d.counter = true;
    d.counterStart = now;
  }
  if (d.active) threat = !d.counter;
  // Leave time to bank away even when two fast jets meet.
  const breakRange = Math.max(210, d.closing * 1.15);
  const frontal = !threat && !d.active && agl > 300 &&
    d.ahead > 0.83 && d.aim > 0.78 && d.closing > 60 &&
    distance < 1600 && distance > breakRange + 100;
  const passing = plan?.name === 'HEAD_ON_PASS';
  if (passing && plan.phase === 1 &&
      (distance <= breakRange || d.ahead < 0.65 || d.aim < 0.5 || d.closing <= 0)) {
    plan.phase = 2;
    plan.elapsed = 0;
  }
  const interrupt = !plan || plan.target !== target.id || (threat && !plan.defensive) ||
    (plan.defensive && !threat && !plan.rotating && aiDifficulty !== 'rookie');
  if (interrupt || plan.finished) recordDefense(ai, plan, d);
  if (interrupt || plan.finished || ai.pilotThreat !== threat || now >= ai.nextPilotScan ||
      frontal !== ai.pilotChoices.includes('HEAD_ON_PASS')) {
    ai.pilotThreat = threat;
    d.cover = threat || d.active ? 0 : coverSide(ai,target,distance);
    ai.pilotChoices = pilotChoices(ai, target, distance, agl, threat);
    d.strategy = useModel ? null : combatStrategy(ai, target, distance, agl, threat);
    if (!useModel && !threat && !d.active && d.attackMisses) {
      const fresh = ai.pilotChoices.filter(name => attackAvailable(d, name, now));
      if (fresh.length) ai.pilotChoices = fresh;
      if (d.strategy !== 'OFFSET_PASS' && !attackAvailable(d, d.strategy, now)) d.strategy = null;
    }
    // Keep the normal fallback first when no model reply is available.
    if (frontal) {
      ai.pilotChoices.splice(1, 0, 'HEAD_ON_PASS');
      ai.pilotChoices = ai.pilotChoices.slice(0, 6);
    }
    ai.nextPilotScan = now + Math.min(0.25, PILOT_INTERVAL[aiDifficulty]);
  }
  const fresh = useModel && performance.now() < llmPilot.maneuverUntil &&
    ai.pilotChoices.includes(llmPilot.currentManeuver);
  const repeated = d.history[0]?.result === 'failed' && d.history[0].name === llmPilot.currentManeuver;
  const request = fresh && !(threat && repeated && ai.pilotChoices.length > 1 && distance > 90)
    ? llmPilot.currentManeuver : null;
  const ready = plan && !passing && plan.name !== 'BOOM_ZOOM' &&
    now >= plan.unlock && !plan.rotating && !ACROBATIC.has(plan.name);
  // Local pilots weigh the matchup; don't reroll the decision every frame.
  const offset = !useModel && d.strategy === 'OFFSET_PASS' && frontal && !passing && !plan?.rotating &&
    (ai.personality ?? pilotPersonality) !== 'aggressive';
  const extending = (plan?.name === 'OFFSET_PASS' || plan?.step === 'separate') && !plan.finished;
  const localPass = !useModel && frontal && !offset && !extending && (
    (ai.personality ?? pilotPersonality) === 'aggressive' ||
    (ai.spec.stats.fire >= target.spec.stats.fire && ai.spec.stats.armor > target.spec.stats.armor)
  );
  const takePass = (localPass || request === 'HEAD_ON_PASS') && (ready || plan?.step === 'gain');
  const shot = !threat && distance < AI_PROFILES[aiDifficulty].fireRangeMG && d.ahead > 0.955;
  const switchToLead = ready && !extending && !takePass && shot && !plan.firing && plan.name !== 'LEAD_PURSUIT';
  // Only abandon a flat chase. Let committed vertical figures finish.
  const reset = !useModel && ready && d.strategy === 'EXTEND_RESET' && !shot && !threat && !d.active &&
    ['LEAD_PURSUIT', 'PURE_PURSUIT', 'GET_ON_SIX', 'LAG_PURSUIT'].includes(plan.name) &&
    now >= (d.nextReset ?? 0);
  const changeDefense = ready && d.active && threat && request && request !== plan.name &&
    now - plan.started > 1.8 && d.score < plan.entry + 0.06 && plan.step !== 'sustain';
  if (interrupt || plan.finished || takePass || switchToLead || changeDefense || reset || (offset && !extending) ||
      (ready && !d.active && request && request !== plan.name && plan.phase > 1 && !plan.firing && !shot)) {
    if (changeDefense) recordDefense(ai, plan, d);
    const strategy = useModel || d.strategy === 'OFFSET_PASS' ? null : d.strategy;
    const name = offset ? 'OFFSET_PASS' : localPass ? 'HEAD_ON_PASS' :
      switchToLead || (d.active && d.counter && shot) ? 'LEAD_PURSUIT' : request || strategy || ai.pilotChoices[0];
    if (name === 'EXTEND_RESET' || name === 'SLASH_PASS') d.nextReset = now + 9;
    if (name === 'OFFSET_PASS') d.nextOffset = now + 7;
    plan = ai.pilotPlan = {
      name, target: target.id, previous: plan?.name || '—', phase: 1, total: FLIGHT_PLANS[name].length,
      defensive: threat, personality: ai.personality ?? pilotPersonality, entry: d.score, started: now,
      dir: name === 'BREAK_LEFT' ? -1 : name === 'BREAK_RIGHT' ? 1 : (d.active ? d.side : ai.aiBreakDir) || 1,
      unlock: now + Math.max(0.28, PILOT_INTERVAL[aiDifficulty]), elapsed: 0, angle: 0
    };
    if (name === 'BOOM_ZOOM' && (distance <= 1800 ||
        (distance < 2400 && ai.pos.y - target.pos.y >= 180))) plan.phase = 2;
  }
  const step = FLIGHT_PLANS[plan.name][plan.phase - 1];
  plan.elapsed += dt;
  plan.step = step;
  plan.status = step === 'level' || step === 'recover' ? 'recovery' :
    plan.defensive ? 'defensive' : 'offensive';
  plan.intent = plan.status === 'recovery' ? 'RECOVER' :
    d.active && d.counter ? 'COUNTER_ATTACK' : pilotIntent(plan.name);
  plan.firing = step === 'lead' || step === 'track' || step === 'dive';
  plan.rotating = !!(ROLL_STEPS[step] || PITCH_STEPS[step]);
  plan.model = request === plan.name;
  if (useModel) pollLlmTacticalPilot(ai, target);
  return plan;
}

// Return the next steering primitive; direct attitudes bypass point tracking,
// never ground avoidance, low-speed recovery or the physics integrator.
function flyPilotPhase(ai, target, plan, aim, distance, agl, dt, prof, invQ) {
  const step = plan.step;
  const dir = plan.dir;
  const d = ai.duelState;
  const t = plan.elapsed;
  const clamp = THREE.MathUtils.clamp;
  let duration = 1.1, complete = false;
  plan.manual = false;
  const steer = (roll, pitch, yaw = 0) => {
    plan.manual = true;
    plan.roll = clamp(roll, -1, 1);
    plan.pitch = clamp(pitch, -0.55, prof.maxPitch);
    plan.yaw = clamp(yaw, -1, 1);
  };
  const bank = (angle, pitch, yaw = 0) =>
    steer((ai.rollAngle + angle) * 1.9 - ai.angVelR * 0.24, pitch, yaw);
  aim.copy(target.pos);
  ai.throttle = 1;
  ai.wep = ai.engineTemp < 102 && (distance > 650 || ai.speed < ai.spec.cruiseSpeed);
  if (ROLL_STEPS[step]) {
    const sign = step === 'reverseBarrel' ? -dir : dir;
    plan.angle += ai.angVelR * sign * dt;
    const barrel = step === 'barrel' || step === 'reverseBarrel';
    const snap = step === 'snap';
    const remaining = ROLL_STEPS[step] * Math.PI - plan.angle;
    steer(sign * Math.min(snap ? 1 : 0.86, Math.max(0, remaining * 1.4)),
      barrel ? 0.38 : snap ? 0.45 : 0.02, snap ? -sign * 0.55 : 0);
    complete = remaining < 0.10 + Math.max(0, ai.angVelR * sign) * ai.spec.rollInertia;
    duration = 7;
  } else if (PITCH_STEPS[step]) {
    plan.angle += ai.angVelP * dt;
    const remaining = PITCH_STEPS[step] * Math.PI - plan.angle;
    steer(0, clamp(remaining * 1.4, 0.2, 0.84));
    complete = remaining < 0.12 + Math.max(0, ai.angVelP) * ai.spec.inertia;
    duration = 11;
  } else if (d.active && d.counter && d.ahead < 0.88) {
    // At the merge the target can cross to the other side of the nose.
    // Roll toward its actual track rather than following the original bank.
    const local = _aiTmp1.copy(target.pos).sub(ai.pos)
      .addScaledVector(target.vel, clamp(distance / Math.max(80, target.speed), 0.8, 2.4))
      .normalize().applyQuaternion(invQ);
    const error = Math.atan2(local.x, local.y);
    steer(error * 1.65 - ai.angVelR * 0.18, clamp(Math.cos(error) * 1.5, 0, 1), -local.x);
    plan.firing = false;
    duration = 4;
  } else if (step === 'unload' || step === 'diveRight') {
    // Break right after accelerating, rather than turning flat with a Zero.
    const diving = step === 'unload';
    const pitch = diving ? -0.32 : -0.12;
    bank(diving ? 0 : 1.12, (pitch - ai.pitchAngle) * 1.6 + (diving ? 0 : 0.42));
    duration = diving ? 1.1 : 1.65;
    complete = diving && ai.pitchAngle < -0.26;
    if (agl < Math.max(550, 250 - ai.vel.y * 5) || ai.speed >= ai.spec.compressSpeed) {
      bank(0, 0.55);
      plan.finished = true;
    }
  } else if (step === 'feintBank' || step === 'reverseBank') {
    const feint = step === 'feintBank';
    const side = feint ? dir : -dir;
    const banked = -side * Math.sin(ai.rollAngle);
    bank(side * 1.22, clamp(banked, 0, 1) * (feint ? 0.55 : 0.95));
    complete = feint && banked > 0.8;
    duration = feint ? 0.75 : 1.8;
  } else if (step === 'tightCircle' || step === 'spiralUp') {
    const rising = step === 'spiralUp';
    const pitch = rising ? 0.24 : 0;
    const inclination = clamp(1.38 + (ai.pitchAngle - pitch) * 1.8, 0.65, 1.5);
    bank(dir * inclination, clamp(-dir * Math.sin(ai.rollAngle), 0, 1) * (rising ? 0.8 : 1));
    duration = rising ? 4 : 5;
    complete = d.ahead > 0.45 || (rising && (ai.engineTemp >= 105 || ai.parts.engine < 65));
    if (agl < 320 || ai.speed < ai.stallReference * 1.5 || ai.wingGLimit < 5) {
      bank(0, 0.12);
      plan.finished = true;
    }
  } else if (step === 'sustain') {
    // Let the bank develop before pulling. Maintain the turn through a lost
    // tail warning rather than reversing as soon as the pursuer drops off-axis.
    const style = ['turn','energy'].includes(plan.personality) ? plan.personality : PILOT_STYLES[ai.spec.id];
    const climb = style === 'vertical' && ai.speed > ai.spec.cruiseSpeed && agl > 550;
    const inclination = clamp(1.48 + ai.pitchAngle * 1.4 - (climb ? 0.22 : 0), 0.95, 1.85);
    const pull = style === 'turn' ? 1 : style === 'pass' ? 0.8 : style === 'energy' ? 0.88 : 0.92;
    bank(dir * inclination, pull * clamp(-dir * Math.sin(ai.rollAngle), 0, 1), -dir * 0.34);
    plan.firing = false;
    complete = d.ahead > 0.62;
    duration = 10;
  } else if (step === 'gain') {
    // Aim above the opponent, trading only spare speed for a sustainable climb slope.
    const height = ATTACK_HEIGHT[ai.spec.id];
    const advantage = ai.pos.y - target.pos.y;
    const slope = clamp((ai.speed / ai.spec.cruiseSpeed - 0.74) * 0.72, 0.06, 0.28);
    aim.y = ai.pos.y + Math.min(distance * slope, Math.max(0, height - advantage) * 2);
    // Slower pitch response needs a longer run-in, especially on the P-47.
    const runIn = clamp(5.8 / ai.spec.pitchRate, 4.5, 6);
    complete = advantage >= height - 20 || distance < Math.max(1250, d.closing * runIn) ||
      ai.speed < Math.max(ai.spec.cruiseSpeed * 0.84, ai.stallReference * 1.65) || ai.engineTemp >= 105;
    duration = 12;
    if (d.ahead < 0.25 || agl < 300) plan.finished = true;
  } else if (plan.name === 'BOOM_ZOOM' && step === 'dive' &&
      (agl < Math.max(300, -ai.vel.y * 4 + 150) || distance < Math.max(200, d.closing * 1.1) || d.ahead < 0.1)) {
    plan.firing = false;
    bank(0, 0.7);
    complete = true;
  } else if (plan.firing) {
    aimAtAircraft(ai,target,distance,prof,aim);
    // Track angular motion in world coordinates, independent of our own roll.
    const sight = _aiTmp1.subVectors(aim,ai.pos).normalize();
    const gap = d.sample - d.aimTime;
    if (gap > 0 && gap < 0.12) {
      const rate = _aiTmp2.subVectors(sight,d.lastAim).multiplyScalar(1/gap);
      d.aimRate.lerp(rate.clampLength(0,0.65),1-Math.exp(-gap*9));
    } else d.aimRate.set(0,0,0);
    d.lastAim.copy(sight);
    d.aimTime = d.sample;
    if (plan.name === 'SLASH_PASS') {
      duration = 6;
      complete = d.ahead < 0.48 || distance < Math.max(170, d.closing * 0.8) || agl < 350;
    } else if (plan.name === 'BOOM_ZOOM') {
      duration = 12;
      if (ai.speed > ai.spec.compressSpeed * 0.95) { ai.throttle = 0.25; ai.wep = false; }
    } else {
      duration = plan.name === 'HEAD_ON_PASS' ? 8 : step === 'dive' ? 2 : 1.25;
      complete = step === 'dive' && distance < 550;
      if (d.aim < -0.5 && d.closing > 0 && distance < 320 + d.closing * 2 &&
          ai.speed > ai.stallReference * 1.65) {
        ai.throttle = clamp(0.85 - d.closing / 100 - d.braking * prof.tracking,0.25,0.8);
        ai.wep = false;
      }
    }
  } else if (step === 'tail' || step === 'lag' || step === 'cutIn' || step === 'direct') {
    const offset = step === 'tail' ? -0.42 : step === 'lag' ? -0.22 : step === 'cutIn' ? 0.16 : 0;
    aim.addScaledVector(_aiEnemyFwd.set(0,0,-1).applyQuaternion(target.quat), Math.min(420, distance) * offset);
    aim.y = Math.max(ai.pos.y - agl + 180, aim.y + (distance > 900 ? 135 : 0));
    complete = distance < 380 && t > 0.32;
    duration = 0.85;
  } else if (step === 'reentry') {
    if (!plan.bankDir) {
      const local = _aiTmp1.subVectors(target.pos, ai.pos).applyQuaternion(invQ);
      plan.bankDir = Math.abs(local.x) > 40 ? Math.sign(local.x) : dir;
    }
    const angle = plan.bankDir * clamp(1.34 + ai.pitchAngle * 1.6, 0.8, 1.75);
    const aligned = clamp(-plan.bankDir * Math.sin(ai.rollAngle), 0, 1);
    bank(angle, aligned * (ai.spec.jet ? 0.64 : 0.74), -plan.bankDir * 0.18);
    duration = 9;
    complete = d.ahead > 0.65;
    if (ai.speed < ai.spec.cornerMin || agl < 350) plan.finished = true;
  } else if (step === 'offset') {
    bank(dir * 1.05, 0.38);
    duration = 1.55;
    complete = distance < Math.max(330, d.closing * 1.3);
  } else if (step === 'separate' || (step === 'extend' && plan.name === 'EXTEND_RESET')) {
    // Build separation at full power before turning back, not an endless escape.
    const jet = ai.spec.jet;
    const pitch = d.energy > 120 && ai.speed > ai.spec.cornerMax ? (jet ? 0.1 : 0.24) : 0.025;
    bank(0, (pitch - ai.pitchAngle) * Math.cos(ai.rollAngle));
    duration = jet ? 2.8 : 2.2;
    complete = distance > (jet ? 1250 : 1050) || d.aim > 0.55 || agl < 350;
  } else if (step === 'level' || step === 'recover' || step === 'extend') {
    bank(0, ((step === 'extend' ? 0.12 : 0) - ai.pitchAngle) * Math.cos(ai.rollAngle));
    complete = step !== 'extend' && Math.abs(ai.rollAngle) < 0.15 && Math.abs(ai.pitchAngle) < 0.15;
    duration = step === 'extend' ? 1.65 : 2;
  } else if (step === 'zoom' && plan.name === 'BOOM_ZOOM') {
    bank(0, (0.38 - ai.pitchAngle) * 1.55);
    complete = ai.speed < Math.max(ai.spec.cruiseSpeed * 0.86, ai.stallReference * 1.7) ||
      ai.pos.y - target.pos.y >= ATTACK_HEIGHT[ai.spec.id];
    duration = 5;
  } else if (step === 'up' || step === 'down' || step === 'zoom' || step === 'vertical') {
    const angle = { up: 0.42, down: -0.31, zoom: 0.46, vertical: 1.05 }[step];
    bank(0, (angle - ai.pitchAngle) * 1.55);
    duration = step === 'vertical' ? 2.0 : 1.5;
    const lowClimbSpd = step !== 'down' && ai.speed < Math.max(ai.spec.cruiseSpeed * 0.78, ai.stallReference * 1.55);
    complete = lowClimbSpd || (t > 0.5 && (Math.abs(ai.pitchAngle - angle) < 0.06 || (step === 'down' && agl < 350)));
  } else if (step === 'pivot' || step === 'wingover') {
    bank(dir * (step === 'pivot' ? 0.35 : 1.28), step === 'pivot' ? 0 : 0.48, -dir);
    duration = 1.65;
  } else {
    const opposite = step === 'reverse' || step === 'counter';
    const jink = step === 'jink' || step === 'counter';
    const climb = step === 'climbTurn';
    const spiral = step === 'spiral' && agl > 420;
    const angle = dir * (opposite ? -1 : 1) * (jink ? 0.72 : climb ? 0.95 : spiral ? 1.68 : 1.37);
    const climbPitch = ai.pitchAngle < 0.34 ? 0.34 : (0.34 - ai.pitchAngle) * 1.4;
    bank(angle, jink ? 0.32 : climb ? climbPitch : 0.78);
    duration = jink ? 0.52 : climb ? 1.65 : 1.35;
    if (climb && ai.speed < Math.max(ai.spec.cruiseSpeed * 0.82, ai.stallReference * 1.6)) {
      complete = true;
    }
    if (plan.defensive && d.active && !jink && !spiral) {
      plan.angle += Math.max(0, ai.angVelP * -Math.sin(ai.rollAngle) * Math.sign(angle)) * dt;
      complete = plan.angle > (step === 'brakeTurn' ? 0.85 : 1.45) || (d.clear > 0.4 && d.ahead > -0.3);
      duration = 3.8;
    }
    if (step === 'brakeTurn') { ai.throttle = 0.4; ai.wep = false; }
  }
  if (d.cover && distance > Math.max(850,prof.fireRangeMG) && !plan.manual && !plan.defensive && !plan.model &&
      plan.name !== 'HEAD_ON_PASS' && plan.name !== 'BOOM_ZOOM' && d.aim < 0.65) {
    const spread = Math.min(1,(distance-Math.max(850,prof.fireRangeMG))/500) * prof.tracking;
    const right = _aiTmp1.set(-target.vel.z,0,target.vel.x).normalize();
    aim.addScaledVector(right, d.cover * 300 * spread);
    if (ai.speed > ai.spec.cruiseSpeed * 0.9) aim.y += 150 * spread;
    plan.firing = false;
  }
  // Only manage speed in committed turns. Passes, vertical figures,
  // deliberate overshoots and extensions keep their own power schedules.
  const turningPursuit = distance < 850 && d.ahead < 0.82 &&
    (step === 'tail' || step === 'lag' || step === 'cutIn' || step === 'direct' ||
      step === 'lead' || step === 'track') &&
    plan.name !== 'HEAD_ON_PASS' && plan.name !== 'HIGH_SPEED_PASS' &&
    plan.name !== 'SLASH_PASS' && plan.name !== 'BANK_REENTRY';
  plan.cornering = agl > 280 && (step === 'sustain' || step === 'tightCircle' || turningPursuit);
  if (plan.cornering) {
    const s = ai.spec;
    const turnSpeed = Math.max(ai.stallReference * 1.75, s.cornerSpeed);
    const hold = s.dragCoeff * turnSpeed ** 2 / s.thrust;
    ai.throttle = clamp(hold + (turnSpeed - ai.speed) / 30, 0.05, 1);
    ai.wep = ai.speed < s.cornerMin && ai.throttle === 1 && ai.engineTemp < 100;
  } else if (plan.model && plan.name !== 'BOOM_ZOOM' && !plan.defensive && !plan.manual && ai.speed > ai.stallReference * 1.55) {
    ai.throttle = ({ CUT: 0.55, CRUISE: 0.8, FULL: 1, WEP: 1 })[llmPilot.throttleCmd] ?? ai.throttle;
    ai.wep = llmPilot.throttleCmd === 'WEP' && ai.engineTemp < 106;
  }
  ai.flaps = prof.useFlaps && (ai.spec.flaps.combat || step === 'brakeTurn')
    && plan.name !== 'BOOM_ZOOM' && plan.name !== 'DIVING_ESCAPE' && plan.name !== 'SLASH_PASS' && plan.name !== 'EXTEND_RESET'
    && (plan.model && !plan.defensive ? llmPilot.flapsCmd : distance < 540 && !plan.rotating)
    && ai.speed < ai.spec.cruiseSpeed * 0.96 && ai.speed > ai.stallReference * 1.35 && agl > 300;
  if (d.active && plan.defensive && !plan.rotating && !d.counter &&
      ai.aiManeuverTimer - plan.started > 3.5 && d.score < plan.entry + 0.06) {
    plan.finished = true;
  }
  if (complete || t >= duration) {
    // Never start the second half of a vertical figure after a failed rotation.
    if (plan.phase === plan.total || (plan.rotating && !complete)) plan.finished = true;
    else plan.phase++;
    plan.elapsed = plan.angle = 0;
  }
}
