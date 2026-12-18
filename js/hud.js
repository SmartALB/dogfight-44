'use strict';

/* ============================================================================
   10. HUD, RADAR & TARGET MARKERS RENDERING
   ============================================================================ */
const radarCtx = document.getElementById('radar-canvas').getContext('2d');
const markersLayer = document.getElementById('markers-layer');

function updateRadar() {
  if (!playerPlane) return;
  const ctx = radarCtx;
  const w = 156, h = 156, cx = 78, cy = 78, r = 74;
  ctx.clearRect(0, 0, w, h);

  // Rings & cross
  ctx.strokeStyle = 'rgba(130, 210, 140, 0.22)';
  ctx.lineWidth = 1;
  for (const frac of [0.33, 0.66, 1.0]) {
    ctx.beginPath(); ctx.arc(cx, cy, r * frac, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx, 4); ctx.lineTo(cx, h - 4);
  ctx.moveTo(4, cy); ctx.lineTo(w - 4, cy);
  ctx.stroke();

  // Heading-up rotation
  _fwd.set(0, 0, -1).applyQuaternion(playerPlane.quat);
  const hdg = Math.atan2(_fwd.x, -_fwd.z);
  const range = 4800;

  // Draw winding front-line river on radar
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, Math.PI * 2); ctx.clip();
  ctx.strokeStyle = 'rgba(70, 150, 210, 0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let rzWorld = -7200; rzWorld <= 7200; rzWorld += 300) {
    const rxWorld = getRiverCenterX(rzWorld);
    const dx = rxWorld - playerPlane.pos.x;
    const dz = rzWorld - playerPlane.pos.z;
    const rx = dx * Math.cos(-hdg) - dz * Math.sin(-hdg);
    const rz = dx * Math.sin(-hdg) + dz * Math.cos(-hdg);
    const px = cx + (rx / range) * r;
    const py = cy + (rz / range) * r;
    if (rzWorld === -7200) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Draw Airfields (runway squares) on radar
  for (const af of AIRFIELDS) {
    const dx = af.x - playerPlane.pos.x;
    const dz = af.z - playerPlane.pos.z;
    const rx = dx * Math.cos(-hdg) - dz * Math.sin(-hdg);
    const rz = dx * Math.sin(-hdg) + dz * Math.cos(-hdg);
    const px = cx + (rx / range) * r;
    const py = cy + (rz / range) * r;
    ctx.strokeStyle = af.side === 'allied' ? 'rgba(245,209,66,0.9)' : 'rgba(208,92,255,0.9)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(px - 4, py - 4, 8, 8);
  }
  ctx.restore();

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
    // Fixed team colors independent of player faction: Allies = Yellow, Axis = Purple
    ctx.fillStyle = other.side === 'allied' ? '#f5d142' : '#d05cff';
    ctx.beginPath(); ctx.arc(px, py, hostile ? 3.8 : 2.7, 0, Math.PI * 2); ctx.fill();
    if (hostile) {
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Altitude delta tick (up or down)
    const dy = other.pos.y - playerPlane.pos.y;
    if (Math.abs(dy) > 120) {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.beginPath();
      ctx.moveTo(px + 4, py);
      ctx.lineTo(px + 4, py + (dy > 0 ? -4 : 4));
      ctx.stroke();
    }
  }

  // Player triangle
  ctx.fillStyle = '#f2dfa8';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 5); ctx.lineTo(cx - 4, cy + 4); ctx.lineTo(cx + 4, cy + 4);
  ctx.closePath(); ctx.fill();
}

function updateMarkers() {
  const leadSvg = document.getElementById('lead-svg');
  if (!playerPlane || !inputOpts.showMarkers) {
    if (leadSvg) leadSvg.innerHTML = '';
    return;
  }
  markersLayer.innerHTML = '';
  if (leadSvg) leadSvg.innerHTML = '';
  const w = window.innerWidth, h = window.innerHeight;

  // 1. Collect all visible planes on screen
  const visible = [];
  let lockedEntry = null;

  for (const other of planes) {
    if (!other.alive || other === playerPlane) continue;
    const dist = playerPlane.pos.distanceTo(other.pos);
    if (dist > 2600) continue;

    const hostile = isHostile(playerPlane, other);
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

  // 3. Render plane markers (highlight the currently tracked lead target!)
  for (const e of visible) {
    const isTracked = leadEntry && e.other === leadEntry.other;
    const div = document.createElement('div');
    div.className = 'tgt-marker ' + (e.hostile ? 'enemy ' : 'friendly ') + e.other.side + (isTracked ? ' locked' : '');
    div.style.left = e.sx + 'px';
    div.style.top = e.sy + 'px';
    const hpPct = Math.max(0, Math.round((e.other.hp / e.other.spec.hp) * 100));
    const hpHtml = (e.hostile && hpPct < 100)
      ? `<div class="tgt-hp-bg"><div class="tgt-hp-fill" style="width:${hpPct}%"></div></div>`
      : '';
    if (e.hostile) {
      const prefix = isTracked ? L().markerTarget : L().markerEnemy;
      div.innerHTML = `<div class="tgt-icon-enemy"></div><div class="tgt-pill">${prefix} · ${e.other.spec.name.split(' ')[0]} · ${Math.round(e.dist)}m</div>${hpHtml}`;
    } else {
      div.innerHTML = `<div class="tgt-icon-friendly"></div><div class="tgt-pill">${L().markerAlly} · ${e.other.callsign} · ${Math.round(e.dist)}m</div>`;
    }
    markersLayer.appendChild(div);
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

      const hostileFlak = (gameMode === 'ffa') ? true : (fb.side !== playerPlane.side);
      const hpPct = Math.max(0, Math.round((fb.hp / fb.maxHp) * 100));
      const div = document.createElement('div');
      div.className = 'tgt-marker flak ' + (hostileFlak ? 'enemy ' : 'friendly ') + fb.side;
      div.style.left = sx + 'px';
      div.style.top = sy + 'px';
      div.innerHTML =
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

    _fwd.set(0, 0, -1).applyQuaternion(playerPlane.quat);
    const muzzleX = playerPlane.pos.x + _fwd.x * 3.6;
    const muzzleY = playerPlane.pos.y + _fwd.y * 3.6;
    const muzzleZ = playerPlane.pos.z + _fwd.z * 3.6;
    const relVx = leadEntry.other.vel.x - playerPlane.vel.x;
    const relVy = leadEntry.other.vel.y - playerPlane.vel.y;
    const relVz = leadEntry.other.vel.z - playerPlane.vel.z;

    const solveLead = (spd, grav, out) => {
      let t = leadEntry.dist / Math.max(120, spd);
      for (let it = 0; it < 3; it++) {
        const px = leadEntry.other.pos.x + relVx * t;
        const py = leadEntry.other.pos.y + relVy * t + 0.5 * 9.81 * grav * t * t;
        const pz = leadEntry.other.pos.z + relVz * t;
        t = Math.min(2.35, Math.hypot(px - muzzleX, py - muzzleY, pz - muzzleZ) / Math.max(120, spd));
      }
      out.set(
        leadEntry.other.pos.x + relVx * t,
        leadEntry.other.pos.y + relVy * t + 0.5 * 9.81 * grav * t * t,
        leadEntry.other.pos.z + relVz * t
      );
      return out;
    };

    solveLead(primSpd, primGrav, _v2);
    _v2.project(camera);
    let svgLines = '';
    if (_v2.z <= 1) {
      const lx = (_v2.x * 0.5 + 0.5) * w;
      const ly = (-_v2.y * 0.5 + 0.5) * h;
      const onTarget = Math.hypot(lx - w * 0.5, ly - h * 0.5) < 34;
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
        Math.abs((s.mgGravity || 1.0) - (s.cannonGravity || 1.15)) > 0.10
      );
      if (distinctCannon) {
        solveLead(s.cannonSpeed, s.cannonGravity || 1.15, _v3);
        _v3.project(camera);
        if (_v3.z <= 1) {
          const cx = (_v3.x * 0.5 + 0.5) * w;
          const cy = (-_v3.y * 0.5 + 0.5) * h;
          if (Math.hypot(cx - lx, cy - ly) > 7) {
            const cOn = Math.hypot(cx - w * 0.5, cy - h * 0.5) < 30;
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

function updateHUD(dt) {
  if (!playerPlane) return;
  const p = playerPlane;
  const kmh = Math.round(p.speed * 3.6);
  const alt = Math.max(0, Math.round(p.pos.y));
  const aoaDeg = Math.round(p.aoa * 57.3);

  document.getElementById('fp-ias').textContent = `${kmh} km/h`;
  document.getElementById('fp-ias').className = 'fp-v' + (p.stallAmount > 0.4 ? ' crit' : '');
  document.getElementById('fp-alt').textContent = `${alt} m`;
  const engineOut = p.enginePower === 0;
  document.getElementById('fp-thr').textContent = engineOut ? '0%' : p.wep ? 'WEP 110%' : `${Math.round(p.throttle * 100)}%`;
  document.getElementById('fp-thr').className = 'fp-v' + (engineOut ? ' crit' : p.wep ? ' warn' : '');
  document.getElementById('fp-g').textContent = `${p.gForce.toFixed(1)} G · ${aoaDeg}°`;
  document.getElementById('fp-g').className = 'fp-v' + (Math.abs(p.gForce) > Math.min(5.5, p.wingGLimit) ? ' warn' : '');
  document.getElementById('fp-temp').textContent = `${Math.round(p.engineTemp)}°C · ${p.flaps ? L().flapsOn : L().flapsOff}`;
  document.getElementById('fp-temp').className = 'fp-v' + (p.engineTemp > 105 ? ' crit' : '');
  const gearEl = document.getElementById('fp-gear');
  if (gearEl) {
    gearEl.textContent = p.onGround ? L().gearGround : (p.gearDown ? L().gearDown : L().gearUp);
    gearEl.className = 'fp-v' + (p.gearDown ? ' warn' : '');
  }
  const infAmmo = inputOpts.infiniteAmmo || gameMode === 'practice';
  const mgTxt = p.spec.mgAmmo > 0 ? (infAmmo ? '∞' : p.mgAmmo) : '—';
  const cnTxt = p.spec.cannonAmmo > 0 ? (infAmmo ? '∞' : p.cannonAmmo) : '—';
  document.getElementById('fp-ammo').textContent = `${mgTxt} / ${cnTxt}`;

  const hpPct = Math.max(0, Math.round((p.hp / p.spec.hp) * 100));
  document.getElementById('fp-hp').textContent = `${hpPct}%`;
  const hpBar = document.getElementById('fp-hp-bar');
  hpBar.style.width = hpPct + '%';
  hpBar.style.background = hpPct > 60 ? '#5bd678' : (hpPct > 30 ? '#f0b840' : '#ff5544');

  // Update component damage badges
  for (const key of ['engine', 'wingL', 'wingR', 'tail']) {
    const el = document.getElementById('pt-' + key);
    if (!el) continue;
    const val = p.parts[key];
    el.className = 'part-badge' + (val < 35 ? ' crit' : (val < 70 ? ' warn' : ''));
  }

  // Warnings
  const groundH = Math.max(0, getTerrainHeight(p.pos.x, p.pos.z));
  document.getElementById('warn-stall').style.display = (!p.onGround && p.stallAmount > 0.42) ? 'block' : 'none';
  document.getElementById('warn-overspeed').style.display = p.speed > p.spec.maxSpeed * 1.12 ? 'block' : 'none';
  const engineWarning = document.getElementById('warn-temp');
  const message = engineOut ? L().warnEngineOut : L().warnTemp;
  if (engineWarning.textContent !== message) engineWarning.textContent = message;
  engineWarning.style.display = engineOut || p.engineTemp > 106 ? 'block' : 'none';
  document.getElementById('warn-low').style.display = (!p.onGround && !p.gearDown && p.pos.y - groundH < 95 && p.vel.y < -8) ? 'block' : 'none';

  // Home Airfield 30s Repair & Rearm Banner
  const repWrap = document.getElementById('repair-banner');
  if (repWrap) {
    const repTxt = document.getElementById('repair-text');
    const repFill = document.getElementById('repair-bar-fill');
    if (p.repairing) {
      repWrap.style.display = 'block';
      repWrap.classList.remove('done');
      const sec = Math.ceil(p.repairTimer);
      if (repTxt) repTxt.textContent = `${L().repairing} ${sec}s`;
      if (repFill) repFill.style.width = `${Math.min(100, Math.round(((30 - p.repairTimer) / 30) * 100))}%`;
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
    dot.style.transform = `translate(${mjX * 80}px, ${mjY * 80}px)`;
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

  updateRadar();
  updateMarkers();
}
