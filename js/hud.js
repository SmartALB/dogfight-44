'use strict';

/* ============================================================================
   10. HUD, RADAR & TARGET MARKERS RENDERING
   ============================================================================ */
const radarCtx = document.getElementById('radar-canvas').getContext('2d');
const RADAR_RANGE = 6000;
document.getElementById('radar-range').textContent = `${RADAR_RANGE / 1000} km`;
const markersLayer = document.getElementById('markers-layer');

function updateRadar() {
  if (!playerPlane) return;
  const ctx = radarCtx;
  const w = 200, h = 200, cx = 100, cy = 100, r = 89;
  ctx.setTransform(ctx.canvas.width / w, 0, 0, ctx.canvas.height / h, 0, 0);
  ctx.clearRect(0, 0, w, h);

  // Rings & cross
  ctx.strokeStyle = 'rgba(140, 226, 225, 0.32)';
  ctx.lineWidth = 1;
  for (const frac of [1/3, 2/3, 1]) {
    ctx.beginPath(); ctx.arc(cx, cy, r * frac, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx, 4); ctx.lineTo(cx, h - 4);
  ctx.moveTo(4, cy); ctx.lineTo(w - 4, cy);
  ctx.stroke();

  // Heading-up rotation
  _fwd.set(0, 0, -1).applyQuaternion(playerPlane.quat);
  const hdg = Math.atan2(_fwd.x, -_fwd.z);
  const range = RADAR_RANGE;
  const course = (Math.round(hdg * 180 / Math.PI) + 360) % 360;
  const courseEl = document.getElementById('radar-course');
  const headingText = String(course).padStart(3, '0') + '°';
  if (courseEl.textContent !== headingText) courseEl.textContent = headingText;

  // Heading-up scope: fixed forward sector, rotating compass and north index.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(113,225,230,.09)';
  ctx.beginPath(); ctx.moveTo(0, 0);
  ctx.arc(0, 0, r, -Math.PI * 2/3, -Math.PI / 3); ctx.fill();
  ctx.rotate(-hdg);
  ctx.beginPath();
  for (let i = 0; i < 36; i++) {
    ctx.moveTo(0, -r); ctx.lineTo(0, -r + (i % 3 ? 3 : 7));
    ctx.rotate(Math.PI / 18);
  }
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#ffdb83';
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('N', cx - 94 * Math.sin(hdg), cy - 94 * Math.cos(hdg));

  // Draw winding front-line river on radar
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, Math.PI * 2); ctx.clip();
  ctx.strokeStyle = 'rgba(70, 150, 210, 0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let rzWorld = -12600; rzWorld <= 12600; rzWorld += 400) {
    const rxWorld = getRiverCenterX(rzWorld);
    const dx = rxWorld - playerPlane.pos.x;
    const dz = rzWorld - playerPlane.pos.z;
    const rx = dx * Math.cos(-hdg) - dz * Math.sin(-hdg);
    const rz = dx * Math.sin(-hdg) + dz * Math.cos(-hdg);
    const px = cx + (rx / range) * r;
    const py = cy + (rz / range) * r;
    if (rzWorld === -12600) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Draw Airfields (runway squares) on radar
  for (const af of AIRFIELDS) {
    const dx = af.x - playerPlane.pos.x;
    const dz = af.z - playerPlane.pos.z;
    const rx = dx * Math.cos(-hdg) - dz * Math.sin(-hdg);
    const rz = dx * Math.sin(-hdg) + dz * Math.cos(-hdg);
    const neutral = gameMode === 'flight';
    const home = neutral || af.side === playerPlane.side;
    const distance = Math.hypot(rx, rz);
    if (!home && distance > range) continue;
    const scale = Math.min(r / range, (r - 10) / Math.max(1, distance));
    ctx.save();
    ctx.translate(cx + rx * scale, cy + rz * scale);
    ctx.strokeStyle = neutral ? '#a8e6ff' : (home ? '#83ffcc' : '#ff9480');
    ctx.lineWidth = 1.6;
    if (home) {
      ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.stroke();
    }
    // Local runway axis transformed to the same heading as the terrain.
    ctx.rotate(-af.angle - hdg);
    ctx.strokeRect(-2, -5, 4, 10);
    ctx.restore();
  }
  ctx.restore();

  let locked = null;
  for (const other of planes) {
    if (!other.alive || other === playerPlane) continue;
    const dx = other.pos.x - playerPlane.pos.x;
    const dz = other.pos.z - playerPlane.pos.z;
    // Rotate into player's heading-up coordinates
    const rx = dx * Math.cos(-hdg) - dz * Math.sin(-hdg);
    const rz = dx * Math.sin(-hdg) + dz * Math.cos(-hdg);
    let px = cx + (rx / range) * r;
    let py = cy + (rz / range) * r;
    const d = Math.hypot(px - cx, py - cy);
    if (d > r - 4) {
      px = cx + ((px - cx) / d) * (r - 4);
      py = cy + ((py - cy) / d) * (r - 4);
    }
    const hostile = isHostile(playerPlane, other);
    if (hostile && other.id === lockedTargetId) locked = { px, py };
    ctx.fillStyle = displaySide(other) === 'allied' ? '#ffe06b' : '#e69aff';
    ctx.strokeStyle = '#08161b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    if (d > r) {
      // Out-of-range contacts are directional pointers rather than false distances.
      const a = Math.atan2(rz, rx);
      ctx.moveTo(px + 4 * Math.cos(a), py + 4 * Math.sin(a));
      ctx.lineTo(px + 6 * Math.cos(a + 2.45), py + 6 * Math.sin(a + 2.45));
      ctx.lineTo(px + 6 * Math.cos(a - 2.45), py + 6 * Math.sin(a - 2.45));
    } else if (hostile) {
      ctx.moveTo(px, py - 5); ctx.lineTo(px + 4.5, py);
      ctx.lineTo(px, py + 5); ctx.lineTo(px - 4.5, py);
    } else ctx.arc(px, py, 3.5, 0, Math.PI * 2);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    // Altitude delta tick (up or down)
    const dy = other.pos.y - playerPlane.pos.y;
    if (Math.abs(dy) > 120 && d <= r) {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.beginPath();
      ctx.moveTo(px + 5, py);
      ctx.lineTo(px + 5, py + (dy > 0 ? -6 : 6));
      ctx.stroke();
    }
  }

  if (locked) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
    ctx.strokeRect(locked.px - 7, locked.py - 7, 14, 14);
  }
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#09202a'; ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 7); ctx.lineTo(cx - 5, cy + 5); ctx.lineTo(cx, cy + 3); ctx.lineTo(cx + 5, cy + 5);
  ctx.closePath(); ctx.fill(); ctx.stroke();
}

const bearingArrow = document.getElementById('target-bearing');
const bearingVector = new THREE.Vector3();
let lastTrackedPlane = null;

function updateBearing(target, w, h) {
  if (!target || inputOpts.cameraMode !== 'cockpit' || !playerPlane.alive) {
    bearingArrow.style.opacity = '0';
    return;
  }
  // Camera space keeps left/right intact even behind the pilot, unlike projection.
  const v = bearingVector.copy(target.pos).applyMatrix4(camera.matrixWorldInverse);
  const behind = v.z >= 0;
  const projection = camera.projectionMatrix.elements;
  const x = v.x * projection[0], y = -v.y * projection[5];
  if (!behind && Math.abs(x) <= -v.z && Math.abs(y) <= -v.z) {
    bearingArrow.style.opacity = '0';
    return;
  }
  // Intersect the bearing ray with the inset screen rectangle, not a circle.
  const aft = behind && Math.hypot(v.x, v.y) <= v.z * 0.035;
  const angle = aft ? Math.PI / 2 : Math.atan2(y * h, x * w);
  const inset = 24;
  const radius = Math.min(
    (w / 2 - inset) / Math.abs(Math.cos(angle)),
    (h / 2 - inset) / Math.abs(Math.sin(angle))
  );
  bearingArrow.style.transform = `translate(-50%, -50%) rotate(${angle}rad) translateX(${radius}px)`;
  bearingArrow.style.opacity = '0.42';
}

function updateMarkers() {
  const leadSvg = document.getElementById('lead-svg');
  markersLayer.innerHTML = '';
  if (!playerPlane || !inputOpts.showMarkers) {
    bearingArrow.style.opacity = '0';
    lastTrackedPlane = null;
    if (leadSvg) leadSvg.innerHTML = '';
    return;
  }
  camera.updateMatrixWorld();
  if (leadSvg) leadSvg.innerHTML = '';
  const w = window.innerWidth, h = window.innerHeight;
  const focalPx = (h * 0.5) / Math.tan((camera.fov * Math.PI) / 360);

  // 1. Collect all visible planes on screen
  const visible = [];
  let lockedEntry = null;
  let nearest = null, nearestDist = Infinity, tracked = null;

  for (const other of planes) {
    if (!other.alive || other === playerPlane) continue;
    const dist = playerPlane.pos.distanceTo(other.pos);
    const hostile = isHostile(playerPlane, other);
    if (hostile) {
      if (dist < nearestDist) { nearest = other; nearestDist = dist; }
      if (other.id === lockedTargetId || (lockedTargetId === null && other === lastTrackedPlane)) {
        tracked = other;
      }
    }
    if (dist > 2600) continue;
    _v1.copy(other.pos).project(camera);
    if (_v1.z > 1) continue; // behind camera
    const sx = (_v1.x * 0.5 + 0.5) * w;
    const sy = (-_v1.y * 0.5 + 0.5) * h;
    if (sx < -30 || sx > w + 30 || sy < -30 || sy > h + 30) continue;

    const centerErr = Math.hypot(_v1.x, _v1.y);
    const entry = { other, hostile, dist, sx, sy, centerErr };
    visible.push(entry);
    if (hostile && other.id === lockedTargetId && dist < 1500) {
      lockedEntry = entry;
    }
  }

  // 2. Sticky target selection (stays locked on current target until lost/dead or manually switched with T)
  let leadEntry = lockedEntry;
  if (!leadEntry) {
    let bestScore = Infinity;
    for (const e of visible) {
      if (!e.hostile || e.dist > 1250) continue;
      const score = e.centerErr * 1000 + e.dist * 0.25;
      if (score < bestScore) { bestScore = score; leadEntry = e; }
    }
    lockedTargetId = leadEntry ? leadEntry.other.id : null;
  }

  // Remember a lost visual contact without extending the gun sight's lock range.
  lastTrackedPlane = leadEntry?.other || tracked;
  updateBearing(lastTrackedPlane || nearest, w, h);

  // 3. Render plane markers (highlight the currently tracked lead target!)
  const compact = isTouchControlMode() && !document.body.classList.contains('touch-details');
  for (const e of visible) {
    const isTracked = leadEntry && e.other === leadEntry.other;
    const div = document.createElement('div');
    div.className = 'tgt-marker ' + (e.hostile ? 'enemy ' : 'friendly ') + displaySide(e.other) + (isTracked ? ' locked' : '');
    div.style.left = e.sx + 'px';
    div.style.top = e.sy + 'px';
    const span = e.other.spec.wingSpan || 11;
    const framePx = Math.round(Math.max(24, Math.min(136, (span / Math.max(18, e.dist)) * focalPx * 1.18 + 10)));
    div.style.setProperty('--tgt-size', framePx + 'px');
    const hpPct = Math.max(0, Math.round((e.other.hp / e.other.spec.hp) * 100));
    const hpHtml = (e.hostile && hpPct < 100)
      ? `<div class="tgt-hp-bg"><div class="tgt-hp-fill" style="width:${hpPct}%"></div></div>`
      : '';
    if (compact) {
      div.innerHTML = e.hostile ? '<div class="tgt-icon-enemy"></div>' : '<div class="tgt-icon-friendly"></div>';
      if (isTracked) {
        div.innerHTML += `<div class="tgt-meta"><div class="tgt-range">${Math.round(e.dist)} m</div></div>${hpHtml}`;
      }
    } else if (e.hostile) {
      const showCallsign = e.other.verifiedPilot || (typeof arenaFlight !== 'undefined' && arenaFlight.active && e.other.callsign);
      const prefix = showCallsign ? e.other.callsign : isTracked ? L().markerTarget : L().markerEnemy;
      div.innerHTML = `<div class="tgt-icon-enemy"></div><div class="tgt-meta"><div class="tgt-pill"></div></div>${hpHtml}`;
      div.querySelector('.tgt-pill').textContent = `${prefix} · ${shortAircraftType(e.other.spec.name)} · ${Math.round(e.dist)}m`;
    } else {
      div.innerHTML = '<div class="tgt-icon-friendly"></div><div class="tgt-meta"><div class="tgt-pill"></div></div>';
      div.querySelector('.tgt-pill').textContent = `${L().markerAlly} · ${e.other.callsign} · ${shortAircraftType(e.other.spec.name)} · ${Math.round(e.dist)}m`;
    }
    markersLayer.appendChild(div);
  }

  // 3a. Render player's own callsign above the aircraft in external (chase) view
  if (inputOpts.cameraMode === 'chase' && playerPlane.alive && playerPlane.callsign) {
    _v1.copy(playerPlane.pos).project(camera);
    if (_v1.z <= 1) {
      const sx = (_v1.x * 0.5 + 0.5) * w;
      const sy = (-_v1.y * 0.5 + 0.5) * h;
      const div = document.createElement('div');
      div.className = 'tgt-marker self ' + displaySide(playerPlane);
      div.style.left = sx + 'px';
      div.style.top = Math.max(24, sy - 46) + 'px';
      const pill = document.createElement('div');
      pill.className = 'tgt-pill';
      pill.textContent = playerPlane.callsign;
      div.appendChild(pill);
      markersLayer.appendChild(div);
    }
  }

  // 3b. Render Airfield AA Flak markers + live health bars when Flak is enabled & within attack range
  if (inputOpts.flakEnabled && typeof flakBatteries !== 'undefined') {
    for (let f = 0; f < flakBatteries.length; f++) {
      const fb = flakBatteries[f];
      if (!fb.alive) continue;
      const dist = playerPlane.pos.distanceTo(fb.pos);
      const damaged = fb.hp < fb.maxHp;
      if (dist > (damaged ? 2200 : 1550)) continue;

      _v1.set(fb.pos.x, fb.pos.y + 6, fb.pos.z).project(camera);
      if (_v1.z > 1) continue;
      const sx = (_v1.x * 0.5 + 0.5) * w;
      const sy = (-_v1.y * 0.5 + 0.5) * h;
      if (sx < -30 || sx > w + 30 || sy < -30 || sy > h + 30) continue;

      const hostileFlak = isFlakHostile(fb, playerPlane);
      const hpPct = Math.max(0, Math.round((fb.hp / fb.maxHp) * 100));
      const div = document.createElement('div');
      const flakSide = isSoloEnemyMode() ? (hostileFlak ? 'axis' : 'allied') : fb.side;
      div.className = 'tgt-marker flak ' + (hostileFlak ? 'enemy ' : 'friendly ') + flakSide;
      div.style.left = sx + 'px';
      div.style.top = sy + 'px';
      if (compact) {
        div.classList.add('flak-symbol');
        if (damaged) div.innerHTML = `<div class="tgt-hp-bg"><div class="tgt-hp-fill" style="width:${hpPct}%"></div></div>`;
      } else div.innerHTML =
        `<div class="tgt-pill">${L().flakLabel} · ${Math.round(dist)}m</div>` +
        `<div class="tgt-hp-bg"><div class="tgt-hp-fill" style="width:${hpPct}%"></div></div>`;
      markersLayer.appendChild(div);
    }
  }

  // 4. Exact iterative ballistic Lead Indicator (+ secondary Cannon ring when MG & Cannon ballistics differ)
  if (leadEntry) {
    const s = playerPlane.spec;
    const infAmmo = inputOpts.infiniteAmmo || gameMode === 'practice';
    const hasMG = s.mgAmmo > 0 && (playerPlane.mgAmmo > 0 || infAmmo);
    const hasCannon = s.cannonAmmo > 0 && (playerPlane.cannonAmmo > 0 || infAmmo);
    const usePrimaryMG = hasMG || !hasCannon;
    const primSpd = usePrimaryMG ? (s.mgSpeed || s.cannonSpeed) : s.cannonSpeed;
    const primGrav = usePrimaryMG ? (s.mgGravity || 1.0) : (s.cannonGravity || 1.15);
    const primBal = getWeaponBallistics(usePrimaryMG ? s.mgDmg : s.cannonDmg, primSpd, !usePrimaryMG);
    const cannonBal = hasCannon ? getWeaponBallistics(s.cannonDmg, s.cannonSpeed, true) : null;

    _fwd.set(0, 0, -1).applyQuaternion(playerPlane.quat);
    const muzzleX = playerPlane.pos.x + _fwd.x * 3.6;
    const muzzleY = playerPlane.pos.y + _fwd.y * 3.6;
    const muzzleZ = playerPlane.pos.z + _fwd.z * 3.6;
    const tgtPos = leadEntry.other.pos;
    const tgtVel = leadEntry.other.vel;
    const pVel = playerPlane.vel;

    // Project the actual aircraft gun-bore line at target range for accurate on-target checks
    _v1.set(
      muzzleX + _fwd.x * leadEntry.dist,
      muzzleY + _fwd.y * leadEntry.dist,
      muzzleZ + _fwd.z * leadEntry.dist
    ).project(camera);
    const boreX = _v1.z <= 1 ? (_v1.x * 0.5 + 0.5) * w : w * 0.5;
    const boreY = _v1.z <= 1 ? (-_v1.y * 0.5 + 0.5) * h : h * 0.5;

    const solveLead = (spd, grav, drag, maxLife, out) => {
      const mSpd = Math.max(120, spd);
      let dx = tgtPos.x - muzzleX;
      let dy = tgtPos.y - muzzleY;
      let dz = tgtPos.z - muzzleZ;
      let t = Math.min(maxLife, Math.hypot(dx, dy, dz) / mSpd);
      for (let it = 0; it < 6; it++) {
        const len = Math.max(1e-3, Math.hypot(dx, dy, dz));
        const v0x = (dx / len) * mSpd + pVel.x;
        const v0y = (dy / len) * mSpd + pVel.y;
        const v0z = (dz / len) * mSpd + pVel.z;
        const v0Mag = Math.max(120, Math.hypot(v0x, v0y, v0z));
        const effT = drag > 0 ? Math.log(1 + drag * v0Mag * t) / (drag * v0Mag) : t;
        dx = tgtPos.x + tgtVel.x * t - muzzleX - pVel.x * effT;
        dy = tgtPos.y + tgtVel.y * t - muzzleY - pVel.y * effT + 0.5 * 9.81 * grav * t * t;
        dz = tgtPos.z + tgtVel.z * t - muzzleZ - pVel.z * effT;
        const neededEffT = Math.hypot(dx, dy, dz) / mSpd;
        const nextT = drag > 0 ? (Math.exp(Math.min(2.5, drag * v0Mag * neededEffT)) - 1) / (drag * v0Mag) : neededEffT;
        const clamped = Math.min(maxLife, Math.max(0.01, nextT));
        t = it >= 2 ? 0.5 * t + 0.5 * clamped : clamped;
      }
      out.set(muzzleX + dx, muzzleY + dy, muzzleZ + dz);
      return out;
    };

    solveLead(primSpd, primGrav, primBal.drag, primBal.life, _v2);
    _v2.project(camera);
    let svgLines = '';
    if (_v2.z <= 1) {
      const lx = (_v2.x * 0.5 + 0.5) * w;
      const ly = (-_v2.y * 0.5 + 0.5) * h;
      const onTarget = Math.hypot(lx - boreX, ly - boreY) < 34;
      const col = onTarget ? '#55ff77' : 'rgba(255, 215, 85, 0.92)';

      svgLines += `<line x1="${leadEntry.sx.toFixed(1)}" y1="${leadEntry.sy.toFixed(1)}" x2="${lx.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="${col}" stroke-width="1.5" stroke-dasharray="5,4" opacity="0.72"/>`;

      const leadEl = document.createElement('div');
      leadEl.className = 'tgt-marker';
      leadEl.style.left = lx + 'px';
      leadEl.style.top = ly + 'px';
      leadEl.style.width = '20px';
      leadEl.style.height = '20px';
      leadEl.style.borderRadius = '50%';
      leadEl.style.border = `2px solid ${col}`;
      if (onTarget) leadEl.style.boxShadow = '0 0 10px rgba(85, 255, 119, 0.8)';
      markersLayer.appendChild(leadEl);

      // Secondary Cannon lead ring when both MG & Cannon are available with distinct ballistics
      const distinctCannon = hasMG && hasCannon && (
        Math.abs(s.mgSpeed - s.cannonSpeed) > 35 ||
        Math.abs((s.mgGravity || 1.0) - (s.cannonGravity || 1.15)) > 0.10 ||
        Math.abs(primBal.drag - cannonBal.drag) > 0.00025
      );
      if (distinctCannon) {
        solveLead(s.cannonSpeed, s.cannonGravity || 1.15, cannonBal.drag, cannonBal.life, _v3);
        _v3.project(camera);
        if (_v3.z <= 1) {
          const cx = (_v3.x * 0.5 + 0.5) * w;
          const cy = (-_v3.y * 0.5 + 0.5) * h;
          if (Math.hypot(cx - lx, cy - ly) > 7) {
            const cOn = Math.hypot(cx - boreX, cy - boreY) < 30;
            const cCol = cOn ? '#55ff77' : 'rgba(255, 115, 58, 0.92)';
            svgLines += `<line x1="${lx.toFixed(1)}" y1="${ly.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="${cCol}" stroke-width="1.2" stroke-dasharray="3,3" opacity="0.7"/>`;
            const cEl = document.createElement('div');
            cEl.className = 'tgt-marker';
            cEl.style.left = cx + 'px';
            cEl.style.top = cy + 'px';
            cEl.style.width = '13px';
            cEl.style.height = '13px';
            cEl.style.borderRadius = '50%';
            cEl.style.border = `2px solid ${cCol}`;
            if (cOn) cEl.style.boxShadow = '0 0 8px rgba(85, 255, 119, 0.8)';
            markersLayer.appendChild(cEl);
          }
        }
      }
    }
    if (leadSvg) leadSvg.innerHTML = svgLines;
  }
}

function computeRunwayGuide(p, agl) {
  const labels = L().runway;
  const rolling = p.onGround && ((!p.wep && p.throttle <= 0.04) || !p.enginePower);
  const approach = !p.onGround && agl < 300 && p.vel.y <= 1 && p.nearRunway &&
    ((p.gearDown && (!p.spec.fixedGear || p.flaps)) || (agl < 90 && p.speed < 2 * p.spec.stallSpeed));
  if (!p.onGround && !approach) return null;
  let text, state = '';
  if (p.onGround) {
    text = rolling && p.speed > 2 ? labels.brake : `${labels.rotate} · ${Math.ceil(p.rotationSpeed * 3.6)} km/h`;
  } else {
    const ref = p.stallReference * 3.6;
    const min = Math.ceil(ref * 1.18), max = Math.round(ref * 1.48);
    const speed = Math.round(p.speed * 3.6);
    const issue = !p.gearLocked ? 'gear' : p.vel.y < -10 ? 'sink'
      : Math.abs(p.rollAngle) > 0.35 ? 'bank' : speed < min ? 'slow' : speed > max ? 'fast' : 'stable';
    state = issue === 'stable' ? 'ok' : (!p.gearLocked || p.vel.y < -15 || speed < ref) ? 'danger' : 'caution';
    text = `${labels[issue]} · ${labels.target} ${min}–${max} · ${Math.round(agl)} m AGL`;
  }
  return { text, state };
}

let nextTrafficDisplay = 0;
function renderAirTraffic(summary = false) {
  const box = document.getElementById(summary ? 'traffic-summary' : 'air-traffic');
  box.hidden = gameMode === 'practice' || (!summary && !showAirTraffic);
  if (box.hidden) return;
  const tr = L(), labels = tr.traffic;
  const sides = ['allied','axis'];
  const counts = {};
  for (const side of sides) {
    counts[side] = {inbound:0, final:0, ground:0, service:0, ...airfieldStats[side]};
  }
  if (!summary) {
    for (const p of planes) {
      if (p.isPlayer || !p.alive) continue;
      const row = counts[p.side], phase = p.airfieldPlan?.phase;
      if (p.onGround) {
        row.ground++;
        if (p.repairing) row.service++;
      } else if (phase === 'final') row.final++;
      else if (phase && phase !== 'climb') row.inbound++;
    }
  }
  const keys = summary ? Object.keys(airfieldStats.allied) : Object.keys(counts.allied);
  const names = sides.map(side => teamNations ? tr.nations[teamNations[side]] :
    (side === 'allied' ? tr.hudAllies : tr.hudAxis));
  const columns = gameMode === 'ffa' ? ['Σ'] : names;
  const cells = ['', ...columns];
  for (const key of keys) {
    cells.push(labels[key]);
    if (gameMode === 'ffa') cells.push(counts.allied[key] + counts.axis[key]);
    else cells.push(counts.allied[key], counts.axis[key]);
  }
  box.style.gridTemplateColumns = `1fr repeat(${columns.length}, auto)`;
  box.replaceChildren(...[labels.title, ...cells].map((text,i) => {
    const node = document.createElement(i <= columns.length + 1 ? 'strong' : 'span');
    node.textContent = text;
    return node;
  }));
}

let nextPilotDisplay = 0;
function updatePilotDisplay(p) {
  const box = document.getElementById('pilot-debug');
  box.hidden = !showPilotDebug || gameMode === 'practice';
  const now = performance.now();
  if (box.hidden || now < nextPilotDisplay) return;
  nextPilotDisplay = now + 150;
  let ai = null;
  for (const other of planes) {
    if (!other.alive || other === p || !isHostile(p, other)) continue;
    if (other.id === lockedTargetId) { ai = other; break; }
    if (!ai || other.pos.distanceToSquared(p.pos) < ai.pos.distanceToSquared(p.pos)) ai = other;
  }
  if (!ai) { box.hidden = true; box.textContent = ''; return; }
  const plan = ai.pilotPlan;
  const lines = [`${ai.spec.name} · ${L().profiles[ai.personality ?? pilotPersonality]}`];
  if (plan) {
    lines.push(`${plan.name} ${plan.phase}/${plan.total} · ${plan.model ? 'LLM' : 'AI'}`);
    lines.push(`${plan.intent} · ← ${plan.previous}`);
    const duel = ai.duelState;
    if (duel?.active || plan.defensive) {
      const change = Math.round((duel.score - plan.entry) * 100);
      lines.push(`${currentLang === 'de' ? 'Lage' : 'Position'} ${Math.round(duel.score * 100)}/100 · Δ ${change > 0 ? '+' : ''}${change}`);
    }
    for (const move of duel?.history.slice(0,3) || []) {
      const symbol = {reversed:'✓', improved:'↗', failed:'×', pending:'…', inconclusive:'–'}[move.result];
      lines.push(`${symbol} ${move.name}`);
    }
  } else if (ai.airfieldPlan) {
    lines.push(`${ai.airfieldPlan.af.name} · ${ai.airfieldPlan.phase.toUpperCase()}`);
    if (ai.repairing) lines.push(`${L().repairing} ${Math.floor(ai.serviceProgress * 100)}%`);
  } else lines.push('RECOVERY');
  if (gameMode === 'duel' && llmPilot.enabled) {
    if (now < llmPilot.maneuverUntil) lines.push(`LLM → ${llmPilot.currentManeuver}`);
    const rate = now < llmPilot.maneuverUntil ? llmPilot.decisionsPerSecond : 0;
    lines.push(llmPilot.model || 'local-model', `${llmPilot.latencyMs ?? '—'} ms · ${rate.toFixed(1)}/s`);
  }
  box.textContent = lines.join('\n');
}

const rankHud = document.getElementById('rank-hud');
let rankHudKills, rankHudLanguage, rankHudBalance;
function updateRankHud(p) {
  const eligible = gameMode === 'flight' ? flight.ready && !arenaFlight.squadTraining()
    : gameMode !== 'practice' && aiDifficulty === 'legend';
  // Downed opponents stay on the roster until respawn or disconnect.
  if (!eligible || !p.alive || !planes.some(other => isHostile(p, other))) {
    if (!rankHud.hidden) rankHud.hidden = true;
    return;
  }
  // Avoid rebuilding the synced logbook snapshot every animation frame.
  const tr = L().hangar;
  if (!rankHud.hidden && rankHudKills === p.kills && rankHudLanguage === tr &&
      rankHudBalance === logbook.rankBalance) return;
  const { rank, killsToNext } = logbook.summary();
  const progress = isRankedSortie() && killsToNext ? ` · ↑ ${killsToNext}` : '';
  rankHud.textContent = `★ ${tr.bookRanks[rank]} · ${tr.bookStats[2]}: ${p.kills}${progress}`;
  rankHudKills = p.kills;
  rankHudBalance = logbook.rankBalance;
  rankHudLanguage = tr;
  rankHud.hidden = false;
}

function updateHUD(dt) {
  if (!playerPlane) return;
  const p = playerPlane;
  updateRankHud(p);
  updatePilotDisplay(p);
  if (showAirTraffic && performance.now() >= nextTrafficDisplay) {
    renderAirTraffic();
    nextTrafficDisplay = performance.now() + 500;
  }
  const engineOut = p.enginePower === 0;
  document.getElementById('light-flaps').hidden = !p.flaps && !p.combatFlaps;
  const lightGear = document.getElementById('light-gear');
  const gearMoving = p.gearProgress !== Number(p.gearDown);
  lightGear.hidden = !gearMoving && !p.gearDown;
  const gearText = gearMoving
    ? `${p.gearDown ? '↓' : '↑'}${Math.floor(p.gearProgress * 100)}%`
    : L().gearLight;
  if (lightGear.textContent !== gearText) {
    lightGear.textContent = gearText;
    lightGear.setAttribute('aria-label', gearMoving
      ? (p.gearDown ? L().gearExtending : L().gearRetracting) : L().gearLabel);
  }
  lightGear.classList.toggle('moving', gearMoving);

  const hpPct = Math.max(0, Math.round((p.hp / p.spec.hp) * 100));
  const hull = document.getElementById('fp-hp');
  if (hull.textContent !== `${hpPct}%` || !hull.style.color) {
    hull.textContent = `${hpPct}%`;
    hull.style.color = hpPct > 60 ? '#83edab' : (hpPct > 30 ? '#ffcd64' : '#ff7465');
    const hpBar = document.getElementById('fp-hp-bar');
    hpBar.style.width = hull.textContent;
    hpBar.style.background = hull.style.color;
  }

  // Update component damage badges
  let critical = hpPct <= 30;
  for (const key of ['engine', 'wingL', 'wingR', 'tail']) {
    const el = document.getElementById('pt-' + key);
    if (!el) continue;
    // Twins show both engines; the badge colour follows the weaker one.
    const twin = key === 'engine' && p.isTwin;
    const val = twin ? Math.round(Math.min(p.parts.engineL, p.parts.engineR))
      : wingKeys.includes(key) && p.parts[key] > 0 ? Math.max(1, Math.round(p.parts[key])) : Math.round(p.parts[key]);
    if (val < 35) critical = true;
    const label = twin
      ? `${L().parts.engine} L·R\n${Math.round(p.parts.engineL)}·${Math.round(p.parts.engineR)}%`
      : `${L().parts[key]}\n${val}%`;
    if (el.textContent !== label) {
      el.textContent = label;
      el.style.setProperty('--health', `${val}%`);
      el.className = 'part-badge' + (val < 35 ? ' crit' : (val < 70 ? ' warn' : ''));
    }
  }
  document.getElementById('airframe-status').classList.toggle('critical', critical);

  // Warnings
  const groundH = Math.max(0, getTerrainHeight(p.pos.x, p.pos.z));
  document.getElementById('warn-stall').style.display = (!p.onGround && p.stallAmount > 0.42) ? 'block' : 'none';
  document.getElementById('warn-overspeed').style.display = p.speed > p.spec.maxSpeed * 1.12 ? 'block' : 'none';
  const engineWarning = document.getElementById('warn-temp');
  const deadEngine = p.isTwin && !engineOut
    ? (p.parts.engineL <= 0 ? L().warnEngineOutL : p.parts.engineR <= 0 ? L().warnEngineOutR : null)
    : null;
  const message = p.engineFire > 0 ? L().warnEngineFire
    : engineOut ? L().warnEngineOut : deadEngine || L().warnTemp;
  if (engineWarning.textContent !== message) engineWarning.textContent = message;
  engineWarning.classList.toggle('amber', !(p.engineFire > 0 || engineOut));
  engineWarning.style.display = p.engineFire > 0 || engineOut || deadEngine || p.engineTemp > 106 ? 'block' : 'none';
  document.getElementById('warn-low').style.display = (!p.onGround && (!p.gearDown || p.spec.fixedGear) && p.pos.y - groundH < 95 && p.vel.y < -8) ? 'block' : 'none';

  // Home airfield service: actual work completed, not elapsed time.
  const repWrap = document.getElementById('repair-banner');
  if (repWrap) {
    const repTxt = document.getElementById('repair-text');
    const repFill = document.getElementById('repair-bar-fill');
    if (p.repairing) {
      repWrap.style.display = 'block';
      repWrap.classList.remove('done');
      const percent = Math.floor(p.serviceProgress * 100);
      if (repTxt) repTxt.textContent = `${L().repairing} ${percent}%`;
      if (repFill) repFill.style.width = `${percent}%`;
    } else if (p.repairDoneTimer > 0) {
      repWrap.style.display = 'block';
      repWrap.classList.add('done');
      if (repTxt) repTxt.textContent = L().repairDone;
      if (repFill) repFill.style.width = '100%';
    } else {
      repWrap.style.display = 'none';
    }
  }

  // Mouse reticle position (Mouse-Joystick vs Mouse-Aim)
  const dot = document.getElementById('mj-dot');
  if (inputOpts.controlMode === 'mousejoy') {
    dot.style.left = '50%'; dot.style.top = '50%';
    const ring = document.getElementById('mj-ring');
    const combat = stickSettings.indicator && combatLeft > 0;
    ring.classList.toggle('combat', combat);
    const label = document.getElementById('mj-combat');
    const bars = Math.ceil(3 * combatLeft / stickSettings.duration);
    const text = combat ? `COMBAT ${'▰'.repeat(bars)}` : '';
    if (label.textContent !== text) label.textContent = text;
    // Map the square input range into the ring, without clipping diagonal controls.
    const length = 80 * Math.max(Math.abs(mjX), Math.abs(mjY));
    const angle = Math.atan2(mjY, mjX);
    const arm = document.getElementById('mj-arm');
    arm.style.transform = `rotate(${angle}rad) scaleX(${length / 80})`;
    dot.style.transform = `translate(${length * Math.cos(angle)}px, ${length * Math.sin(angle)}px)`;
  } else if (inputOpts.controlMode === 'mouseaim') {
    dot.style.left = mousePxX + 'px';
    dot.style.top  = mousePxY + 'px';
    dot.style.transform = 'none';
  }

  // Sync Touch / Gyro UI indicators
  if (isTouchControlMode()) {
    const thrTrack = document.getElementById('touch-throttle');
    const thrFill = document.getElementById('touch-thr-fill');
    const thrHandle = document.getElementById('touch-thr-handle');
    const thrVal = document.getElementById('touch-thr-val');
    const pct = p.wep ? 100 : Math.round(p.throttle * 92);
    if (thrFill) thrFill.style.height = pct + '%';
    if (thrHandle) thrHandle.style.bottom = pct + '%';
    if (thrVal) thrVal.textContent = p.wep ? 'WEP' : `${Math.round(p.throttle * 100)}%`;
    if (thrTrack) thrTrack.classList.toggle('wep-active', !!p.wep);

    const bFlaps = document.getElementById('btn-touch-flaps');
    if (bFlaps) bFlaps.classList.toggle('active', !!p.flaps);
    document.getElementById('btn-touch-gear').classList.toggle('active', p.gearDown);
    document.getElementById('btn-touch-gear').disabled = !!p.spec.fixedGear;
    const bMute = document.getElementById('btn-touch-mute');
    if (bMute) bMute.classList.toggle('active', !!sound.muted);
    const bCam = document.getElementById('btn-touch-cam');
    if (bCam) bCam.classList.toggle('active', inputOpts.cameraMode === 'chase');
  }

  // G-Force Blackout / Redout overlay
  if (p.gForce > 5.4) blackoutLevel = Math.min(0.92, blackoutLevel + dt * (p.gForce - 5.2) * 0.25);
  else if (p.gForce < -2.3) blackoutLevel = Math.max(-0.75, blackoutLevel - dt * (-p.gForce - 2.1) * 0.35);
  else blackoutLevel *= Math.max(0, 1 - dt * 1.8);

  const gOv = document.getElementById('g-overlay');
  if (blackoutLevel > 0.02) {
    gOv.style.background = `radial-gradient(circle, rgba(0,0,0,${(blackoutLevel * 0.65).toFixed(2)}) 15%, rgba(0,0,0,${blackoutLevel.toFixed(2)}) 80%)`;
    gOv.style.opacity = '1';
  } else if (blackoutLevel < -0.02) {
    const r = Math.abs(blackoutLevel);
    gOv.style.background = `radial-gradient(circle, rgba(160,15,10,${(r * 0.35).toFixed(2)}) 20%, rgba(190,15,10,${r.toFixed(2)}) 90%)`;
    gOv.style.opacity = '1';
  } else {
    gOv.style.opacity = '0';
  }

  if (dmgTimer > 0) {
    dmgTimer -= dt;
    if (dmgTimer <= 0) document.getElementById('damage-flash').style.opacity = '0';
  }
  if (hitTimer > 0) {
    hitTimer -= dt;
    if (hitTimer <= 0.24) document.getElementById('hit-marker').style.opacity = '0';
    if (hitTimer <= 0) document.getElementById('hit-zone-toast').style.opacity = '0';
  }
  if (killBannerTimer > 0) {
    killBannerTimer -= dt;
    if (killBannerTimer <= 0) clearKillBanner();
  }

  updateRadar();
  updateMarkers();
}
