'use strict';

/* ============================================================================
   4. 3D AIRCRAFT & COCKPIT BUILDERS
   ============================================================================ */
function buildAircraftMesh(spec) {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.55, metalness: 0.25 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: spec.belly, roughness: 0.6, metalness: 0.2 });
  const accentMat = new THREE.MeshStandardMaterial({ color: spec.accent, roughness: 0.45, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.6, metalness: 0.4 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x8ec4e6, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.55 });

  // Fuselage (aligned along -Z forward; radial-engine fighters get a wider blunt cowling, jets/twins get a sleek pointed nose)
  const noseFrontR = (spec.jet || spec.twinEngine) ? 0.24 : (spec.radial ? 0.72 : 0.45);
  const noseRearR  = spec.radial ? 0.84 : (spec.twinEngine ? 0.78 : 0.72);
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(noseFrontR, noseRearR, (spec.jet || spec.twinEngine) ? 3.8 : 3.2, 12), bodyMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0, (spec.jet || spec.twinEngine) ? -2.4 : -2.1);
  root.add(nose);

  const mid = new THREE.Mesh(new THREE.BoxGeometry(spec.twinEngine ? 1.28 : 1.15, 1.25, spec.twinBoom ? 2.8 : (spec.twinEngine ? 3.2 : 2.4)), bodyMat);
  mid.position.set(0, 0, spec.twinEngine ? 0.35 : 0.2);
  root.add(mid);

  if (!spec.twinBoom) {
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.22, spec.twinEngine ? 4.9 : 4.4, 10), bodyMat);
    tail.rotation.x = Math.PI / 2;
    tail.position.set(0, 0.08, spec.twinEngine ? 3.7 : 3.4);
    root.add(tail);
  }

  // Propeller disc(s) OR Twin Underwing Engine Nacelles OR Jet Nacelles!
  const propGroup = new THREE.Group();
  if (spec.twinEngine) {
    const twinProps = [];
    const bladeGeo = new THREE.BoxGeometry(0.14, 2.55, 0.04);
    const discMat = new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.22, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const nx = s * 2.45;
      // Wing-mounted inline engine nacelle
      const nacLen = spec.twinBoom ? 3.8 : 3.6;
      const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, nacLen, 12), bodyMat);
      nac.rotation.x = Math.PI / 2;
      nac.position.set(nx, -0.32, -1.15);
      root.add(nac);

      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.85, 10), accentMat);
      spinner.rotation.x = -Math.PI / 2;
      spinner.position.set(nx, -0.32, -3.45);
      root.add(spinner);

      const pGrp = new THREE.Group();
      pGrp.position.set(nx, -0.32, -3.05);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(bladeGeo, darkMat);
        blade.rotation.z = (b * Math.PI * 2) / 3;
        pGrp.add(blade);
      }
      pGrp.add(new THREE.Mesh(new THREE.CircleGeometry(1.3, 18), discMat));
      root.add(pGrp);
      twinProps.push(pGrp);

      // Iconic P-38 twin tail booms extending aft from each engine nacelle!
      if (spec.twinBoom) {
        const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.24, 5.4, 10), bodyMat);
        boom.rotation.x = Math.PI / 2;
        boom.position.set(nx, -0.18, 2.95);
        root.add(boom);
        const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.75, 1.25), accentMat);
        vFin.position.set(nx, 0.55, 5.25);
        root.add(vFin);
      }
    }
    propGroup.userData.twinProps = twinProps;
    root.add(propGroup);
  } else if (!spec.jet) {
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.95, 10), accentMat);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.set(0, 0, -4.15);
    root.add(spinner);

    propGroup.position.set(0, 0, -3.72);
    const bladeGeo = new THREE.BoxGeometry(0.14, 2.7, 0.04);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(bladeGeo, darkMat);
      blade.rotation.z = (b * Math.PI * 2) / 3;
      propGroup.add(blade);
    }
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(1.38, 18),
      new THREE.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
    );
    propGroup.add(disc);
    root.add(propGroup);
  } else if (spec.dorsalJet) {
    // He 162 dorsal-mounted BMW 003 single jet nacelle on top of fuselage!
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7722, transparent: true, opacity: 0.78 });
    const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 3.4, 12), bodyMat);
    nac.rotation.x = Math.PI / 2;
    nac.position.set(0, 1.02, 0.85);
    root.add(nac);
    const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.2, 12), darkMat);
    intake.rotation.x = Math.PI / 2;
    intake.position.set(0, 1.02, -0.88);
    root.add(intake);
    const exhaust = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.95, 10), glowMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0, 1.02, 2.95);
    root.add(exhaust);
  } else {
    // Twin underwing Jumo 004 axial-flow jet nacelles + glowing exhaust nozzles
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7722, transparent: true, opacity: 0.78 });
    for (const s of [-1, 1]) {
      const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.34, 3.6, 12), bodyMat);
      nac.rotation.x = Math.PI / 2;
      nac.position.set(s * 2.25, -0.78, -0.35);
      root.add(nac);
      const intake = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.2, 12), darkMat);
      intake.rotation.x = Math.PI / 2;
      intake.position.set(s * 2.25, -0.78, -2.18);
      root.add(intake);
      const exhaust = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 10), glowMat);
      exhaust.rotation.x = Math.PI / 2;
      exhaust.position.set(s * 2.25, -0.78, 1.85);
      root.add(exhaust);
    }
  }

  // Main Wings (swept-back wings for Me 262, long high-altitude wings for Ta 152, wide wings for twin-engine fighters!)
  const wingSpan = spec.twinEngine ? 15.0 : (spec.longWing ? 14.2 : (spec.id === 'spitfire' ? 11.2 : (spec.id === 'p51' ? 11.3 : (spec.id === 'me262' ? 12.2 : (spec.id === 'he162' ? 8.6 : 10.4)))));
  let wings;
  if (spec.id === 'me262') {
    wings = new THREE.Group();
    for (const s of [-1, 1]) {
      const half = new THREE.Mesh(new THREE.BoxGeometry(wingSpan * 0.52, 0.16, 1.75), bodyMat);
      half.position.set(s * (wingSpan * 0.25), -0.35, -0.15);
      half.rotation.y = -s * 0.28; // iconic 18.5-deg swept wing!
      wings.add(half);
    }
    root.add(wings);
  } else {
    const wingGeo = new THREE.BoxGeometry(wingSpan, 0.16, 1.85);
    wings = new THREE.Mesh(wingGeo, bodyMat);
    wings.position.set(0, -0.35, -0.45);
    root.add(wings);
  }

  // Wingtips accent
  for (const s of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.17, 1.45), accentMat);
    tip.position.set(s * (wingSpan * 0.5 + 0.15), -0.34, -0.4);
    root.add(tip);
    // Wing roundel/cross
    const mark = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 0.19, 12),
      new THREE.MeshBasicMaterial({ color: spec.roundel })
    );
    mark.position.set(s * (wingSpan * 0.34), -0.35, -0.45);
    root.add(mark);
  }

  // Belly radiator / intake
  const rad = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.42, 1.4), bellyMat);
  rad.position.set(0, -0.78, 0.4);
  root.add(rad);

  // Tailplane & Rudder (P-38 bridges between its twin booms; single-tail planes use center tailplane)
  if (spec.twinBoom) {
    const hStab = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.14, 1.05), bodyMat);
    hStab.position.set(0, 0.25, 5.25);
    root.add(hStab);
  } else {
    const hStab = new THREE.Mesh(new THREE.BoxGeometry(spec.twinEngine ? 4.4 : 3.4, 0.12, 0.95), bodyMat);
    hStab.position.set(0, 0.18, spec.twinEngine ? 5.65 : 5.15);
    root.add(hStab);

    const vStab = new THREE.Mesh(new THREE.BoxGeometry(0.14, spec.twinEngine ? 1.85 : 1.55, 1.15), accentMat);
    vStab.position.set(0, spec.twinEngine ? 1.02 : 0.88, spec.twinEngine ? 5.6 : 5.1);
    root.add(vStab);
  }

  // High-visibility WWII Theatre Identification Markings (Allied D-Day stripes vs Axis yellow nose/band)
  if (spec.side === 'allied') {
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf0f2f4 });
    const blackMat = new THREE.MeshBasicMaterial({ color: 0x181a1c });
    const boomXs = spec.twinBoom ? [-2.45, 2.45] : [0];
    for (const bx of boomXs) {
      for (let s = 0; s < 3; s++) {
        const band = new THREE.Mesh(
          new THREE.CylinderGeometry((spec.twinBoom ? 0.38 : 0.56) - s * 0.03, (spec.twinBoom ? 0.35 : 0.52) - s * 0.03, 0.34, 10),
          s % 2 === 0 ? whiteMat : blackMat
        );
        band.rotation.x = Math.PI / 2;
        band.position.set(bx, spec.twinBoom ? -0.18 : 0.05, 1.85 + s * 0.36);
        root.add(band);
      }
    }
  } else {
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0xf2d236 });
    const noseBand = new THREE.Mesh(
      new THREE.CylinderGeometry(noseFrontR + 0.02, noseFrontR + 0.08, 0.72, 12),
      yellowMat
    );
    noseBand.rotation.x = Math.PI / 2;
    noseBand.position.set(0, 0, -3.25);
    root.add(noseBand);
  }

  // Canopy (external — long greenhouse canopy on Me 410!)
  const canopyLen = spec.id === 'me410' ? 2.75 : 1.65;
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(spec.twinEngine ? 0.96 : 0.86, 0.56, canopyLen), glassMat);
  canopy.position.set(0, 0.78, spec.id === 'me410' ? 0.35 : 0.25);
  root.add(canopy);

  return { root, propGroup, wings, canopy };
}

/* Detailed 3D Cockpit attached to Player Aircraft */
function buildCockpit() {
  const g = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x262a2e, roughness: 0.7, metalness: 0.4 });
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x1b1f23, roughness: 0.85, metalness: 0.25 });

  // Dashboard panel with live canvas instrument texture
  const dashCanvas = document.createElement('canvas');
  dashCanvas.width = 512; dashCanvas.height = 256;
  const dashCtx = dashCanvas.getContext('2d');
  const dashTex = new THREE.CanvasTexture(dashCanvas);
  dashTex.colorSpace = THREE.SRGBColorSpace;

  const dash = new THREE.Mesh(
    new THREE.BoxGeometry(0.96, 0.44, 0.08),
    new THREE.MeshBasicMaterial({ map: dashTex })
  );
  dash.position.set(0, 0.56, -0.62);
  dash.rotation.x = -0.18;
  g.add(dash);

  // Glare shield top
  const shield = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.06, 0.34), dashMat);
  shield.position.set(0, 0.79, -0.74);
  g.add(shield);

  // Side sills
  for (const s of [-1, 1]) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 1.4), frameMat);
    sill.position.set(s * 0.50, 0.64, -0.15);
    g.add(sill);
  }

  // Windscreen armored struts (classic WWII canopy)
  const strutGeo = new THREE.BoxGeometry(0.032, 0.58, 0.032);
  for (const s of [-1, 1]) {
    const frontStrut = new THREE.Mesh(strutGeo, frameMat);
    frontStrut.position.set(s * 0.26, 0.98, -0.78);
    frontStrut.rotation.z = s * 0.24;
    frontStrut.rotation.x = 0.48;
    g.add(frontStrut);

    const sideStrut = new THREE.Mesh(strutGeo, frameMat);
    sideStrut.position.set(s * 0.46, 0.96, -0.45);
    sideStrut.rotation.z = s * 0.14;
    g.add(sideStrut);
  }
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.032, 0.035), frameMat);
  topBar.position.set(0, 1.21, -0.62);
  g.add(topBar);

  // Revi / Mk.II Reflector Gunsight (angled glass + glowing amber reticle)
  const sightBase = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.09, 0.12), frameMat);
  sightBase.position.set(0, 0.83, -0.75);
  g.add(sightBase);

  const sightGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.14, side: THREE.DoubleSide })
  );
  sightGlass.position.set(0, 0.94, -0.76);
  sightGlass.rotation.x = -0.35;
  g.add(sightGlass);

  // Glowing collimator reticle canvas (WWII Revi / Mk.II concentric deflection rings + mil-ticks!)
  const retCanvas = document.createElement('canvas');
  retCanvas.width = 256; retCanvas.height = 256;
  const rctx = retCanvas.getContext('2d');
  rctx.clearRect(0, 0, 256, 256);
  // Outer deflection ring (100 mil)
  rctx.strokeStyle = 'rgba(255, 165, 35, 0.82)';
  rctx.lineWidth = 3;
  rctx.beginPath(); rctx.arc(128, 128, 92, 0, Math.PI * 2); rctx.stroke();
  // Inner deflection ring (50 mil)
  rctx.strokeStyle = 'rgba(255, 185, 55, 0.92)';
  rctx.lineWidth = 2.5;
  rctx.beginPath(); rctx.arc(128, 128, 44, 0, Math.PI * 2); rctx.stroke();
  // Crosshair stadia lines + deflection lead ticks
  rctx.beginPath();
  rctx.moveTo(128, 18); rctx.lineTo(128, 96);
  rctx.moveTo(128, 160); rctx.lineTo(128, 238);
  rctx.moveTo(18, 128); rctx.lineTo(96, 128);
  rctx.moveTo(160, 128); rctx.lineTo(238, 128);
  for (const d of [-68, -24, 24, 68]) {
    rctx.moveTo(128 + d, 122); rctx.lineTo(128 + d, 134);
    rctx.moveTo(122, 128 + d); rctx.lineTo(134, 128 + d);
  }
  rctx.stroke();
  // Center aiming pip
  rctx.fillStyle = '#ffcc55';
  rctx.beginPath(); rctx.arc(128, 128, 4.5, 0, Math.PI * 2); rctx.fill();

  const retTex = new THREE.CanvasTexture(retCanvas);
  const reticle = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.18),
    new THREE.MeshBasicMaterial({ map: retTex, transparent: true, blending: THREE.AdditiveBlending, depthTest: false })
  );
  reticle.position.set(0, 0.96, -0.77);
  g.add(reticle);

  // Control Stick (animates with pitch/roll)
  const stickPivot = new THREE.Group();
  stickPivot.position.set(0, 0.28, -0.35);
  const stickShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.34, 8), frameMat);
  stickShaft.position.y = 0.17;
  stickPivot.add(stickShaft);
  const stickGrip = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.011, 6, 12), dashMat);
  stickGrip.position.y = 0.36;
  stickPivot.add(stickGrip);
  g.add(stickPivot);

  return { group: g, dashCtx, dashTex, stickPivot };
}

function drawAnalogGauge(ctx, cx, cy, r, label, valueText, angleRad, warn) {
  ctx.save();
  ctx.fillStyle = '#111519';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = warn ? '#ff5544' : '#7a828a';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Ticks
  ctx.strokeStyle = '#cfd6dc';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
    ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
    ctx.stroke();
  }
  ctx.fillStyle = '#9aa8b4';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy - r * 0.34);
  ctx.fillStyle = warn ? '#ff7766' : '#f0e6c8';
  ctx.font = 'bold 12px monospace';
  ctx.fillText(valueText, cx, cy + r * 0.56);

  // Needle
  ctx.strokeStyle = warn ? '#ff4433' : '#ffcf5c';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(angleRad) * (r - 9), cy + Math.sin(angleRad) * (r - 9));
  ctx.stroke();
  ctx.restore();
}

function updateCockpitInstruments(cockpit, plane) {
  const ctx = cockpit.dashCtx;
  ctx.fillStyle = '#1c2024';
  ctx.fillRect(0, 0, 512, 256);

  // 1. Airspeed (km/h)
  const kmh = Math.round(plane.speed * 3.6);
  const spdAng = -Math.PI * 0.75 + Math.min(1, kmh / 750) * Math.PI * 1.5;
  drawAnalogGauge(ctx, 84, 86, 54, 'IAS', kmh + '', spdAng, plane.stallAmount > 0.4 || kmh > plane.spec.maxSpeed * 3.6 * 1.15);

  // 2. Artificial Horizon (Center)
  const hx = 256, hy = 88, hr = 58;
  ctx.save();
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.clip();
  ctx.translate(hx, hy);
  ctx.rotate(-plane.rollAngle);
  const pitchPx = Math.max(-45, Math.min(45, plane.pitchAngle * 75));
  ctx.fillStyle = '#2d6ea3';
  ctx.fillRect(-80, -90 + pitchPx, 160, 90);
  ctx.fillStyle = '#6b4d2e';
  ctx.fillRect(-80, pitchPx, 160, 90);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-60, pitchPx); ctx.lineTo(60, pitchPx); ctx.stroke();
  ctx.restore();
  // Fixed aircraft reference bar
  ctx.strokeStyle = '#ffbb33';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hx - 24, hy); ctx.lineTo(hx - 8, hy);
  ctx.moveTo(hx + 8, hy); ctx.lineTo(hx + 24, hy);
  ctx.stroke();
  ctx.strokeStyle = '#8b949e';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.stroke();

  // 3. Altimeter (m)
  const alt = Math.max(0, Math.round(plane.pos.y));
  const altAng = -Math.PI / 2 + ((alt % 1000) / 1000) * Math.PI * 2;
  drawAnalogGauge(ctx, 428, 86, 54, 'ALT', alt + 'm', altAng, alt < 120);

  // 4. Bottom row: RPM/Throttle, G-Meter, Temp
  const thrAng = -Math.PI * 0.75 + Math.min(1.1, plane.throttle) * Math.PI * 1.35;
  drawAnalogGauge(ctx, 118, 198, 42, 'RPM', Math.round(plane.throttle * 100) + '%', thrAng, plane.wep);

  const gAng = -Math.PI / 2 + Math.max(-1, Math.min(1, (plane.gForce - 1) / 7)) * Math.PI * 0.8;
  drawAnalogGauge(ctx, 256, 198, 42, 'G', plane.gForce.toFixed(1), gAng, Math.abs(plane.gForce) > 5.2);

  const tAng = -Math.PI * 0.75 + Math.max(0, Math.min(1, (plane.engineTemp - 40) / 85)) * Math.PI * 1.5;
  drawAnalogGauge(ctx, 394, 198, 42, 'TEMP', Math.round(plane.engineTemp) + '°', tAng, plane.engineTemp > 105);

  // Stall warning lamp
  ctx.fillStyle = plane.stallAmount > 0.4 ? '#ff2a1a' : '#2e1616';
  ctx.beginPath(); ctx.arc(178, 134, 9, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#888'; ctx.lineWidth = 1.5; ctx.stroke();

  cockpit.dashTex.needsUpdate = true;
}
