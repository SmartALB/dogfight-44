'use strict';

/* ============================================================================
   4. 3D AIRCRAFT & COCKPIT BUILDERS (SCULPTED WWII EXTERIORS + CACHED SKINS)
   ============================================================================ */
const _airSkinCache = {};
const _insigniaMatCache = {};
let _propBlurMatCache = null;

function getAircraftNation(specId) {
  if (specId === 'spitfire' || specId === 'hurricane') return 'raf';
  if (specId === 'p51' || specId === 'p47' || specId === 'corsair' || specId === 'p38') return 'usaaf';
  if (specId === 'yak3' || specId === 'la7') return 'vvs';
  if (specId === 'zero' || specId === 'ki84') return 'jp';
  return 'lw';
}

function getAircraftSkinTexture(spec) {
  if (_airSkinCache[spec.id]) return _airSkinCache[spec.id];
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');

  const base = new THREE.Color(spec.color);
  const r = Math.round(base.r * 255);
  const g = Math.round(base.g * 255);
  const b = Math.round(base.b * 255);
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, 256, 256);

  const isBareMetal = (spec.id === 'p51' || spec.id === 'p38');
  let seed = 42;
  for (let i = 0; i < spec.id.length; i++) seed = (seed * 31 + spec.id.charCodeAt(i)) % 99991;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  if (isBareMetal) {
    // Brushed aluminum panel tonal variation
    for (let py = 0; py < 256; py += 32) {
      for (let px = 0; px < 256; px += 64) {
        const delta = Math.round((rand() - 0.5) * 28);
        ctx.fillStyle = `rgb(${Math.min(255, Math.max(0, r + delta))},${Math.min(255, Math.max(0, g + delta))},${Math.min(255, Math.max(0, b + delta))})`;
        ctx.fillRect(px, py, 64, 32);
      }
    }
  } else {
    // Subtle WWII disruptive camouflage patches
    for (let i = 0; i < 14; i++) {
      const dark = i % 2 === 0;
      const d = dark ? -22 : 16;
      ctx.fillStyle = `rgba(${Math.min(255, Math.max(0, r + d))},${Math.min(255, Math.max(0, g + d - 2))},${Math.min(255, Math.max(0, b + d - 6))},0.48)`;
      ctx.beginPath();
      ctx.ellipse(rand() * 256, rand() * 256, 28 + rand() * 44, 18 + rand() * 30, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Crisp riveted panel lines
  ctx.strokeStyle = isBareMetal ? 'rgba(40,48,58,0.28)' : 'rgba(18,22,20,0.26)';
  ctx.lineWidth = 1.2;
  for (let y = 32; y < 256; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
  }
  for (let x = 64; x < 256; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
  }

  // Fine rivet rows + subtle highlight edge
  ctx.fillStyle = isBareMetal ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.10)';
  for (let y = 32; y < 256; y += 32) {
    for (let x = 6; x < 256; x += 12) {
      ctx.fillRect(x, y + 2, 1.5, 1.5);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  _airSkinCache[spec.id] = tex;
  return tex;
}

function getInsigniaMaterial(nation) {
  if (_insigniaMatCache[nation]) return _insigniaMatCache[nation];
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  if (nation === 'raf') {
    // Authentic RAF Type C1 Roundel (Yellow / Navy / White / Red)
    const rings = [
      { r: 58, col: '#e8c431' },
      { r: 50, col: '#1b3563' },
      { r: 30, col: '#f2f4f5' },
      { r: 20, col: '#b82824' }
    ];
    for (const rg of rings) {
      ctx.fillStyle = rg.col;
      ctx.beginPath(); ctx.arc(64, 64, rg.r, 0, Math.PI * 2); ctx.fill();
    }
  } else if (nation === 'usaaf') {
    // Authentic USAAF Star & Bars (1943-45)
    ctx.fillStyle = '#182b52';
    ctx.fillRect(6, 44, 116, 40);
    ctx.fillStyle = '#f2f4f7';
    ctx.fillRect(10, 50, 108, 28);
    ctx.fillStyle = '#182b52';
    ctx.beginPath(); ctx.arc(64, 64, 34, 0, Math.PI * 2); ctx.fill();
    // 5-pointed white star
    ctx.fillStyle = '#f4f6f8';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? 30 : 12;
      const x = 64 + Math.cos(a) * rad;
      const y = 64 + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
  } else if (nation === 'vvs') {
    // Authentic VVS Red Star with white & red border
    const drawStar = (rad, col) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r2 = i % 2 === 0 ? rad : rad * 0.4;
        const x = 64 + Math.cos(a) * r2;
        const y = 64 + Math.sin(a) * r2;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fill();
    };
    drawStar(56, '#c82020');
    drawStar(50, '#f4f4f4');
    drawStar(43, '#cc2222');
  } else if (nation === 'jp') {
    // Authentic Japanese Hinomaru with thin white outline
    ctx.fillStyle = '#f2f2ee';
    ctx.beginPath(); ctx.arc(64, 64, 52, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#bc1820';
    ctx.beginPath(); ctx.arc(64, 64, 46, 0, Math.PI * 2); ctx.fill();
  } else {
    // Authentic Luftwaffe Balkenkreuz (black cross + crisp white L-brackets)
    ctx.fillStyle = '#f2f3f5';
    ctx.fillRect(42, 10, 44, 108);
    ctx.fillRect(10, 42, 108, 44);
    ctx.fillStyle = '#181b1e';
    ctx.fillRect(50, 18, 28, 92);
    ctx.fillRect(18, 50, 92, 28);
    // Cut outer corners so white forms clean L-brackets
    ctx.clearRect(42, 10, 44, 8);
    ctx.clearRect(42, 110, 44, 8);
    ctx.clearRect(10, 42, 8, 44);
    ctx.clearRect(110, 42, 8, 44);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2
  });
  _insigniaMatCache[nation] = mat;
  return mat;
}

function getPropBlurMaterial() {
  if (_propBlurMatCache) return _propBlurMatCache;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  // Translucent dark swept blur disc
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(20,22,24,0.36)');
  grad.addColorStop(0.55, 'rgba(28,30,34,0.20)');
  grad.addColorStop(0.86, 'rgba(28,30,34,0.16)');
  grad.addColorStop(0.92, 'rgba(242,206,56,0.46)'); // classic spinning yellow prop tips!
  grad.addColorStop(1.0, 'rgba(242,206,56,0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill();

  // Subtle spinning streak wedges
  ctx.fillStyle = 'rgba(18,20,22,0.18)';
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(64, 64);
    ctx.arc(64, 64, 58, a, a + 0.42);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _propBlurMatCache = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  return _propBlurMatCache;
}

// Helper: Extruded flat wing half in XZ plane (positive sy = forward -Z, sx = spanwise)
function createExtrudedWingMesh(shape, thickness, mat) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.28,
    bevelSize: 0.05,
    bevelSegments: 2
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateX(-Math.PI / 2);
  return new THREE.Mesh(geo, mat);
}

// Helper: Swept vertical fin/rudder in YZ plane (sx = +Z aft, sy = +Y up)
function createVerticalFinMesh(height, rootChord, tipChord, sweep, mat) {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.lineTo(rootChord, 0);
  sh.lineTo(rootChord * 0.96, height * 0.88);
  sh.quadraticCurveTo(rootChord * 0.85, height, sweep + tipChord * 0.35, height);
  sh.quadraticCurveTo(sweep, height * 0.96, 0, 0);
  const geo = new THREE.ExtrudeGeometry(sh, {
    depth: 0.10,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2
  });
  geo.translate(0, 0, -0.05);
  geo.rotateY(-Math.PI / 2);
  return new THREE.Mesh(geo, mat);
}

// Helper: Build detailed 3-blade propeller with yellow tips + radial blur disc
function buildPropellerAssembly(radius, darkMat, yellowTipMat) {
  const grp = new THREE.Group();
  const bladeLen = radius * 0.95;
  for (let b = 0; b < 3; b++) {
    const holder = new THREE.Group();
    holder.rotation.z = (b * Math.PI * 2) / 3;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.15, bladeLen, 0.035), darkMat);
    blade.position.y = bladeLen * 0.52;
    blade.rotation.y = 0.24; // realistic blade pitch!
    holder.add(blade);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.17, 0.038), yellowTipMat);
    tip.position.y = bladeLen * 0.94;
    tip.rotation.y = 0.24;
    holder.add(tip);
    grp.add(holder);
  }
  grp.add(new THREE.Mesh(new THREE.CircleGeometry(radius, 20), getPropBlurMaterial()));
  return grp;
}

function buildAircraftMesh(spec) {
  const root = new THREE.Group();
  const isBareMetal = (spec.id === 'p51' || spec.id === 'p38');
  const skinTex = getAircraftSkinTexture(spec);

  const bodyMat = new THREE.MeshStandardMaterial({
    map: skinTex,
    roughness: isBareMetal ? 0.34 : 0.58,
    metalness: isBareMetal ? 0.62 : 0.18
  });
  const bellyMat = new THREE.MeshStandardMaterial({ color: spec.belly, roughness: 0.62, metalness: isBareMetal ? 0.45 : 0.16 });
  const accentMat = new THREE.MeshStandardMaterial({ color: spec.accent, roughness: 0.45, metalness: 0.22 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x202428, roughness: 0.55, metalness: 0.45 });
  const exhaustMat = new THREE.MeshStandardMaterial({ color: 0x3a2c24, roughness: 0.8, metalness: 0.5 });
  const yellowTipMat = new THREE.MeshBasicMaterial({ color: 0xf2ce38 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x8cc8ec,
    roughness: 0.12,
    metalness: 0.35,
    transparent: true,
    opacity: 0.52
  });
  const insigniaMat = getInsigniaMaterial(getAircraftNation(spec.id));

  // -------------------------------------------------------------------------
  // 1. SCULPTED FUSELAGE (LatheGeometry along -Z nose .. +Z tail)
  // -------------------------------------------------------------------------
  let fusePts;
  if (spec.twinBoom) {
    // P-38L streamlined central gun pod + cockpit nacelle
    fusePts = [
      new THREE.Vector2(0.04, -4.15),
      new THREE.Vector2(0.26, -3.70),
      new THREE.Vector2(0.52, -2.60),
      new THREE.Vector2(0.68, -1.10),
      new THREE.Vector2(0.70,  0.20),
      new THREE.Vector2(0.56,  1.25),
      new THREE.Vector2(0.24,  2.05),
      new THREE.Vector2(0.04,  2.35)
    ];
  } else if (spec.id === 'me410') {
    // Long sleek twin-engine Zerstörer fuselage
    fusePts = [
      new THREE.Vector2(0.06, -4.45),
      new THREE.Vector2(0.32, -3.95),
      new THREE.Vector2(0.64, -2.70),
      new THREE.Vector2(0.76, -1.00),
      new THREE.Vector2(0.74,  0.90),
      new THREE.Vector2(0.56,  2.75),
      new THREE.Vector2(0.34,  4.65),
      new THREE.Vector2(0.16,  6.05)
    ];
  } else if (spec.dorsalJet) {
    // He 162 compact Volksjäger fuselage
    fusePts = [
      new THREE.Vector2(0.06, -3.85),
      new THREE.Vector2(0.36, -3.35),
      new THREE.Vector2(0.60, -2.05),
      new THREE.Vector2(0.64, -0.35),
      new THREE.Vector2(0.54,  1.50),
      new THREE.Vector2(0.34,  3.20),
      new THREE.Vector2(0.16,  4.70)
    ];
  } else if (spec.jet) {
    // Me 262 sleek shark-nosed jet fuselage
    fusePts = [
      new THREE.Vector2(0.05, -4.45),
      new THREE.Vector2(0.30, -3.90),
      new THREE.Vector2(0.62, -2.55),
      new THREE.Vector2(0.76, -0.80),
      new THREE.Vector2(0.70,  1.05),
      new THREE.Vector2(0.50,  2.95),
      new THREE.Vector2(0.30,  4.55),
      new THREE.Vector2(0.16,  5.65)
    ];
  } else if (spec.radial) {
    // Blunt wide-cowling radial fighter (Fw 190, P-47, Corsair, La-7, Zero, Ki-84)
    const heavy = (spec.id === 'p47' || spec.id === 'corsair');
    const rCowl = heavy ? 0.84 : 0.76;
    fusePts = [
      new THREE.Vector2(0.46, -3.72),
      new THREE.Vector2(rCowl, -3.55),
      new THREE.Vector2(rCowl + 0.08, -2.10),
      new THREE.Vector2(rCowl + 0.04, -0.45),
      new THREE.Vector2(rCowl - 0.08,  1.15),
      new THREE.Vector2(0.48,  2.90),
      new THREE.Vector2(0.28,  4.50),
      new THREE.Vector2(0.15,  5.35)
    ];
  } else {
    // Sleek inline-engine fighter (Spitfire, Hurricane, P-51, Yak-3, Bf 109, Ta 152)
    const longNose = (spec.id === 'ta152');
    const tailZ = longNose ? 5.85 : 5.35;
    fusePts = [
      new THREE.Vector2(0.38, longNose ? -4.15 : -3.75),
      new THREE.Vector2(0.56, longNose ? -3.10 : -2.75),
      new THREE.Vector2(0.72, -1.20),
      new THREE.Vector2(0.72,  0.55),
      new THREE.Vector2(0.56,  2.05),
      new THREE.Vector2(0.36,  3.70),
      new THREE.Vector2(0.17,  tailZ)
    ];
  }

  const fuseGeo = new THREE.LatheGeometry(fusePts, 14);
  fuseGeo.rotateX(Math.PI / 2);
  const fuselage = new THREE.Mesh(fuseGeo, bodyMat);
  // Subtle realistic vertical oval cross-section
  fuselage.scale.set(0.92, 1.07, 1.0);
  root.add(fuselage);

  // Contrasting light belly fairing + ventral radiator scoop (P-51 deep scoop / standard radiator)
  if (!spec.twinBoom) {
    const bellyStrip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.24, spec.twinEngine ? 6.2 : 5.2, 10, 1, false, Math.PI * 0.65, Math.PI * 0.7),
      bellyMat
    );
    bellyStrip.rotation.x = Math.PI / 2;
    bellyStrip.position.set(0, -0.34, 0.8);
    root.add(bellyStrip);

    if (!spec.jet) {
      const scoopLen = spec.id === 'p51' ? 2.1 : 1.35;
      const scoopH = spec.id === 'p51' ? 0.52 : 0.36;
      const rad = new THREE.Mesh(new THREE.BoxGeometry(0.62, scoopH, scoopLen), bellyMat);
      rad.position.set(0, -0.76, spec.id === 'p51' ? 0.55 : 0.35);
      root.add(rad);
      const radMouth = new THREE.Mesh(new THREE.BoxGeometry(0.50, scoopH * 0.7, 0.08), darkMat);
      radMouth.position.set(0, -0.76, (spec.id === 'p51' ? 0.55 : 0.35) - scoopLen * 0.5);
      root.add(radMouth);
    }
  }

  // Radial engine recessed dark face + cylinder ring OR inline side exhaust stub stacks
  if (spec.radial && !spec.jet && !spec.twinEngine) {
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.66, 14), darkMat);
    face.rotation.y = Math.PI;
    face.position.set(0, 0, -3.73);
    root.add(face);
  } else if (!spec.jet && !spec.twinEngine) {
    // 6-stack exhaust stubs on both sides of inline engine cowling
    for (const s of [-1, 1]) {
      const exBar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 1.45), exhaustMat);
      exBar.position.set(s * 0.60, 0.06, -2.25);
      root.add(exBar);
    }
  }

  // -------------------------------------------------------------------------
  // 2. PROPELLER(S) / TWIN ENGINE NACELLES / JET PODS
  // -------------------------------------------------------------------------
  const propGroup = new THREE.Group();
  if (spec.twinEngine) {
    const twinProps = [];
    for (const s of [-1, 1]) {
      const nx = s * 2.45;
      // Sculpted engine nacelle (LatheGeometry)
      const nacPts = spec.twinBoom
        ? [
            new THREE.Vector2(0.36, -3.15),
            new THREE.Vector2(0.56, -2.35),
            new THREE.Vector2(0.58, -0.40),
            new THREE.Vector2(0.46,  1.20),
            new THREE.Vector2(0.38,  2.80),
            new THREE.Vector2(0.28,  4.45),
            new THREE.Vector2(0.18,  5.65)
          ]
        : [
            new THREE.Vector2(0.38, -3.10),
            new THREE.Vector2(0.58, -2.25),
            new THREE.Vector2(0.56, -0.45),
            new THREE.Vector2(0.42,  0.85),
            new THREE.Vector2(0.14,  1.55)
          ];
      const nacGeo = new THREE.LatheGeometry(nacPts, 12);
      nacGeo.rotateX(Math.PI / 2);
      const nac = new THREE.Mesh(nacGeo, bodyMat);
      nac.scale.set(0.92, 1.08, 1.0);
      nac.position.set(nx, -0.26, 0);
      root.add(nac);

      // Streamlined spinner
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.92, 12), accentMat);
      spinner.rotation.x = -Math.PI / 2;
      spinner.position.set(nx, -0.26, -3.60);
      root.add(spinner);

      const pGrp = buildPropellerAssembly(1.36, darkMat, yellowTipMat);
      pGrp.position.set(nx, -0.26, -3.22);
      root.add(pGrp);
      twinProps.push(pGrp);

      // P-38 twin boom dorsal turbocharger + twin vertical fins
      if (spec.twinBoom) {
        const turbo = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.95), darkMat);
        turbo.position.set(nx, 0.26, 1.65);
        root.add(turbo);

        const vFin = createVerticalFinMesh(1.85, 1.35, 0.72, 0.35, accentMat);
        vFin.position.set(nx, -0.15, 4.55);
        root.add(vFin);
        // Lower ventral tail fin extension on P-38 booms
        const vLow = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.65, 0.95), bodyMat);
        vLow.position.set(nx, -0.45, 5.15);
        root.add(vLow);
      }
    }
    propGroup.userData.twinProps = twinProps;
    root.add(propGroup);
  } else if (!spec.jet) {
    const noseZ = spec.id === 'ta152' ? -4.15 : -3.74;
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(spec.radial ? 0.38 : 0.42, 0.98, 12), accentMat);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.set(0, 0, noseZ - 0.48);
    root.add(spinner);

    const propBuilt = buildPropellerAssembly(1.42, darkMat, yellowTipMat);
    propGroup.position.set(0, 0, noseZ - 0.10);
    propGroup.add(propBuilt);
    root.add(propGroup);
  } else if (spec.dorsalJet) {
    // He 162 sculpted dorsal BMW 003 jet pod
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7722, transparent: true, opacity: 0.82 });
    const podPts = [
      new THREE.Vector2(0.34, -0.95),
      new THREE.Vector2(0.45, -0.35),
      new THREE.Vector2(0.44,  1.25),
      new THREE.Vector2(0.32,  2.55)
    ];
    const podGeo = new THREE.LatheGeometry(podPts, 12);
    podGeo.rotateX(Math.PI / 2);
    const pod = new THREE.Mesh(podGeo, bodyMat);
    pod.position.set(0, 1.04, 0.1);
    root.add(pod);
    const intake = new THREE.Mesh(new THREE.CircleGeometry(0.33, 12), darkMat);
    intake.rotation.y = Math.PI;
    intake.position.set(0, 1.04, -0.86);
    root.add(intake);
    const exhaust = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.95, 10), glowMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0, 1.04, 3.02);
    root.add(exhaust);
  } else {
    // Me 262 sculpted underwing Jumo 004 jet nacelles
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7722, transparent: true, opacity: 0.82 });
    const jPts = [
      new THREE.Vector2(0.34, -2.20),
      new THREE.Vector2(0.47, -1.45),
      new THREE.Vector2(0.45,  0.35),
      new THREE.Vector2(0.30,  1.65)
    ];
    const jGeo = new THREE.LatheGeometry(jPts, 12);
    jGeo.rotateX(Math.PI / 2);
    for (const s of [-1, 1]) {
      const nac = new THREE.Mesh(jGeo, bodyMat);
      nac.position.set(s * 2.25, -0.72, 0);
      root.add(nac);
      const intake = new THREE.Mesh(new THREE.CircleGeometry(0.33, 12), darkMat);
      intake.rotation.y = Math.PI;
      intake.position.set(s * 2.25, -0.72, -2.21);
      root.add(intake);
      const exhaust = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.95, 10), glowMat);
      exhaust.rotation.x = Math.PI / 2;
      exhaust.position.set(s * 2.25, -0.72, 2.08);
      root.add(exhaust);
    }
  }

  // -------------------------------------------------------------------------
  // 3. AUTHENTIC TAPERED / ELLIPTICAL / GULL / SWEPT WINGS (ExtrudeGeometry)
  // -------------------------------------------------------------------------
  const wingSpan = spec.twinEngine ? 15.2 : (spec.longWing ? 14.2 : (spec.id === 'spitfire' ? 11.4 : (spec.id === 'p51' ? 11.4 : (spec.id === 'me262' ? 12.4 : (spec.id === 'he162' ? 8.6 : 10.6)))));
  const halfSpan = wingSpan * 0.5;
  const wings = new THREE.Group();
  const wingY = spec.dorsalJet ? 0.25 : -0.34;
  const wingZ = -0.45;
  const dihedral = spec.dorsalJet ? 0.04 : 0.065; // realistic WWII upward dihedral

  for (const s of [-1, 1]) {
    if (spec.id === 'corsair') {
      // Iconic F4U-1D Inverted Gull Wing (inner downward anhedral, outer upward dihedral!)
      const innerLen = 2.05;
      const outerLen = halfSpan - innerLen;

      const inSh = new THREE.Shape();
      inSh.moveTo(0, 1.05);
      inSh.lineTo(s * innerLen, 0.96);
      inSh.lineTo(s * innerLen, -0.92);
      inSh.lineTo(0, -1.05);
      inSh.closePath();
      const inWing = createExtrudedWingMesh(inSh, 0.18, bodyMat);
      inWing.position.set(0, wingY + 0.05, wingZ);
      inWing.rotation.z = -s * 0.21; // angled downward!
      wings.add(inWing);

      const outSh = new THREE.Shape();
      outSh.moveTo(0, 0.96);
      outSh.lineTo(s * (outerLen - 0.35), 0.54);
      outSh.quadraticCurveTo(s * outerLen, 0.44, s * outerLen, 0.02);
      outSh.quadraticCurveTo(s * outerLen, -0.44, s * (outerLen - 0.35), -0.48);
      outSh.lineTo(0, -0.92);
      outSh.closePath();
      const outWing = createExtrudedWingMesh(outSh, 0.15, bodyMat);
      outWing.position.set(s * innerLen * Math.cos(0.21), wingY + 0.05 - innerLen * Math.sin(0.21), wingZ);
      outWing.rotation.z = s * 0.16; // angled upward!
      wings.add(outWing);
    } else {
      const sh = new THREE.Shape();
      if (spec.id === 'spitfire') {
        // Iconic Spitfire Elliptical Wing!
        sh.moveTo(0, 1.12);
        sh.quadraticCurveTo(s * halfSpan * 0.55, 1.02, s * halfSpan, 0.08);
        sh.quadraticCurveTo(s * halfSpan * 0.98, -0.45, s * halfSpan * 0.65, -0.82);
        sh.quadraticCurveTo(s * halfSpan * 0.30, -1.16, 0, -1.12);
        sh.closePath();
      } else if (spec.id === 'me262') {
        // Swept-back 18.5-deg Me 262 jet wing
        sh.moveTo(0, 1.10);
        sh.lineTo(s * halfSpan, -0.52);
        sh.lineTo(s * halfSpan, -1.42);
        sh.lineTo(0, -0.98);
        sh.closePath();
      } else {
        // Clean WWII tapered fighter wing with rounded wingtip
        const rootLead = spec.twinEngine ? 1.22 : 1.06;
        const rootTrail = spec.twinEngine ? -1.18 : -1.02;
        const tipLead = spec.longWing ? 0.42 : 0.54;
        const tipTrail = spec.longWing ? -0.44 : -0.52;
        sh.moveTo(0, rootLead);
        sh.lineTo(s * (halfSpan - 0.40), tipLead);
        sh.quadraticCurveTo(s * halfSpan, tipLead * 0.82, s * halfSpan, (tipLead + tipTrail) * 0.5);
        sh.quadraticCurveTo(s * halfSpan, tipTrail * 0.82, s * (halfSpan - 0.40), tipTrail);
        sh.lineTo(0, rootTrail);
        sh.closePath();
      }
      const half = createExtrudedWingMesh(sh, 0.16, bodyMat);
      half.position.set(0, wingY, wingZ);
      half.rotation.z = s * dihedral;
      wings.add(half);
    }

    // Wing national insignia decal (top surface)
    const markX = s * (halfSpan * 0.64);
    const markZ = spec.id === 'me262' ? (wingZ + 0.55) : wingZ;
    const markY = wingY + 0.14 + (spec.id === 'corsair' ? 0.02 : Math.abs(markX) * Math.sin(dihedral));
    const markPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.42), insigniaMat);
    markPlane.rotation.x = -Math.PI / 2;
    markPlane.rotation.z = spec.id === 'me262' ? -s * 0.25 : 0;
    markPlane.position.set(markX, markY, markZ);
    wings.add(markPlane);

    // Subtle colored wingtip accent cap
    if (spec.id !== 'spitfire' && spec.id !== 'me262') {
      const tipX = s * (halfSpan - 0.28);
      const tipY = wingY + (spec.id === 'corsair' ? 0.22 : halfSpan * Math.sin(dihedral));
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.14, 0.86), accentMat);
      tip.position.set(tipX, tipY, wingZ);
      tip.rotation.z = s * dihedral;
      wings.add(tip);
    }
  }
  root.add(wings);

  // Visible protruding gun barrels (wing cannons or heavy nose cannons)
  if (spec.id === 'spitfire' || spec.id === 'hurricane' || spec.id === 'fw190' || spec.id === 'zero' || spec.id === 'ki84') {
    for (const s of [-1, 1]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.05, 6), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(s * 2.1, wingY + 0.08, wingZ - 1.25);
      root.add(barrel);
    }
  } else if (spec.id === 'p38' || spec.id === 'me410' || spec.id === 'me262') {
    for (const gx of [-0.14, 0.14]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.85, 6), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(gx, -0.05, -4.35);
      root.add(barrel);
    }
  }

  // -------------------------------------------------------------------------
  // 4. TAPERED TAILPLANE & SWEPT VERTICAL FIN(S)
  // -------------------------------------------------------------------------
  if (spec.twinBoom) {
    // P-38 horizontal stabilizer bridging between twin booms
    const hStab = new THREE.Mesh(new THREE.BoxGeometry(5.05, 0.12, 1.02), bodyMat);
    hStab.position.set(0, 0.18, 5.15);
    root.add(hStab);
  } else {
    const tailZ = spec.id === 'me410' ? 5.35 : (spec.id === 'ta152' ? 5.25 : (spec.dorsalJet ? 4.15 : 4.75));
    const hHalf = spec.twinEngine ? 2.25 : 1.78;
    for (const s of [-1, 1]) {
      const hSh = new THREE.Shape();
      hSh.moveTo(0, 0.56);
      hSh.lineTo(s * (hHalf - 0.25), 0.22);
      hSh.quadraticCurveTo(s * hHalf, 0.15, s * hHalf, -0.15);
      hSh.quadraticCurveTo(s * hHalf, -0.36, s * (hHalf - 0.25), -0.38);
      hSh.lineTo(0, -0.50);
      hSh.closePath();
      const hMesh = createExtrudedWingMesh(hSh, 0.10, bodyMat);
      hMesh.position.set(0, 0.16, tailZ + 0.35);
      if (spec.dorsalJet) hMesh.rotation.z = s * 0.24; // He 162 dihedral V-tailplane
      root.add(hMesh);
    }

    if (spec.dorsalJet) {
      // He 162 iconic twin canted endplate tail fins!
      for (const s of [-1, 1]) {
        const fin = createVerticalFinMesh(1.15, 0.85, 0.45, 0.25, accentMat);
        fin.position.set(s * 1.65, 0.25, tailZ);
        root.add(fin);
      }
    } else {
      const finH = spec.twinEngine ? 2.05 : 1.68;
      const vFin = createVerticalFinMesh(finH, 1.32, 0.62, 0.42, accentMat);
      vFin.position.set(0, 0.10, tailZ - 0.25);
      root.add(vFin);
    }

    // Small tailwheel under aft fuselage
    const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 8), darkMat);
    tailWheel.rotation.z = Math.PI / 2;
    tailWheel.position.set(0, -0.22, tailZ + 0.2);
    root.add(tailWheel);
  }

  // -------------------------------------------------------------------------
  // 5. FUSELAGE NATIONAL INSIGNIA & THEATRE STRIPES
  // -------------------------------------------------------------------------
  if (!spec.twinBoom) {
    for (const s of [-1, 1]) {
      const fMark = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.88), insigniaMat);
      fMark.rotation.y = s * Math.PI / 2;
      fMark.position.set(s * 0.56, 0.05, 2.35);
      root.add(fMark);
    }
  }

  if (spec.side === 'allied') {
    // High-visibility D-Day invasion stripes
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf0f2f4 });
    const blackMat = new THREE.MeshBasicMaterial({ color: 0x181a1c });
    const boomXs = spec.twinBoom ? [-2.45, 2.45] : [0];
    for (const bx of boomXs) {
      for (let s = 0; s < 3; s++) {
        const rStripe = (spec.twinBoom ? 0.37 : 0.53) - s * 0.025;
        const band = new THREE.Mesh(
          new THREE.CylinderGeometry(rStripe, rStripe - 0.02, 0.28, 12),
          s % 2 === 0 ? whiteMat : blackMat
        );
        band.rotation.x = Math.PI / 2;
        band.scale.set(0.94, 1.07, 1.0);
        band.position.set(bx, spec.twinBoom ? -0.26 : 0.0, 2.85 + s * 0.30);
        root.add(band);
      }
    }
  } else {
    // Axis high-visibility yellow theatre nose band
    const noseR = spec.radial ? 0.78 : (spec.jet ? 0.42 : 0.48);
    const noseBand = new THREE.Mesh(
      new THREE.CylinderGeometry(noseR, noseR + 0.07, 0.62, 14),
      yellowTipMat
    );
    noseBand.rotation.x = Math.PI / 2;
    noseBand.scale.set(0.94, 1.07, 1.0);
    noseBand.position.set(0, 0, spec.jet ? -3.35 : -3.22);
    root.add(noseBand);
  }

  // Dorsal radio antenna mast
  if (!spec.dorsalJet) {
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.78, 0.09), darkMat);
    mast.position.set(0, 0.96, spec.twinBoom ? 1.45 : 1.75);
    mast.rotation.x = -0.18;
    root.add(mast);
  }

  // -------------------------------------------------------------------------
  // 6. SCULPTED CANOPY + FRAMING HOOPS + PILOT SILHOUETTE (hidden in cockpit)
  // -------------------------------------------------------------------------
  const canopy = new THREE.Group();
  const isMe410 = (spec.id === 'me410');
  const canopyZ = isMe410 ? -0.15 : (spec.twinBoom ? -0.55 : 0.15);
  const canopyLen = isMe410 ? 1.48 : 1.02;
  const canopyW = spec.twinEngine ? 0.48 : 0.43;
  const canopyH = isMe410 ? 0.46 : 0.44;

  // Sculpted teardrop glass bubble (half-ellipsoid dome)
  const glassDome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
    glassMat
  );
  glassDome.scale.set(canopyW, canopyH, canopyLen);
  glassDome.position.set(0, 0.58, canopyZ);
  canopy.add(glassDome);

  // Dark cockpit sill rim & canopy framing hoops
  const sill = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 16), darkMat);
  sill.rotation.x = Math.PI / 2;
  sill.scale.set(canopyW * 1.02, canopyLen * 0.96, 1.0);
  sill.position.set(0, 0.60, canopyZ);
  canopy.add(sill);

  const hoopZs = isMe410 ? [-0.65, -0.05, 0.55] : [-0.36, 0.18];
  for (const hz of hoopZs) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(canopyW * 0.96, 0.028, 6, 12, Math.PI), darkMat);
    hoop.position.set(0, 0.59, canopyZ + hz);
    canopy.add(hoop);
  }

  // Pilot silhouette (dark leather helmet, shoulders & armored headrest)
  const pilotHead = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), darkMat);
  pilotHead.position.set(0, 0.84, canopyZ - (isMe410 ? 0.35 : 0.02));
  canopy.add(pilotHead);
  const pilotBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.24), darkMat);
  pilotBody.position.set(0, 0.64, canopyZ - (isMe410 ? 0.35 : 0.02));
  canopy.add(pilotBody);
  const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.09), darkMat);
  headrest.position.set(0, 0.78, canopyZ + (isMe410 ? -0.10 : 0.24));
  canopy.add(headrest);

  root.add(canopy);

  return { root, propGroup, wings, canopy };
}

/* Offscreen 3D Hangar Thumbnails (cached once per aircraft, zero external assets) */
const _planeThumbCache = {};
let _thumbsGenerated = false;

function generateAircraftThumbnails() {
  if (_thumbsGenerated || typeof AIRCRAFT_SPECS === 'undefined') return _planeThumbCache;
  _thumbsGenerated = true;
  try {
    const thumbW = 260, thumbH = 118;
    const tRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    tRenderer.setPixelRatio(1);
    tRenderer.setSize(thumbW, thumbH, false);
    tRenderer.setClearColor(0x000000, 0);

    const tScene = new THREE.Scene();
    tScene.add(new THREE.HemisphereLight(0xdceeff, 0x364034, 1.15));
    const keyLight = new THREE.DirectionalLight(0xfff5dc, 1.55);
    keyLight.position.set(12, 18, -14);
    tScene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x88b6ff, 0.55);
    rimLight.position.set(-14, 8, 12);
    tScene.add(rimLight);

    const tCam = new THREE.PerspectiveCamera(34, thumbW / thumbH, 0.5, 120);
    const viewDir = new THREE.Vector3(0.76, 0.54, -0.84).normalize();
    const box = new THREE.Box3();
    const sphere = new THREE.Sphere();

    for (const id of Object.keys(AIRCRAFT_SPECS)) {
      const built = buildAircraftMesh(AIRCRAFT_SPECS[id]);
      tScene.add(built.root);
      box.setFromObject(built.root);
      box.getBoundingSphere(sphere);

      const dist = Math.max(9.5, sphere.radius * 2.15);
      tCam.position.copy(sphere.center).addScaledVector(viewDir, dist);
      tCam.lookAt(sphere.center);
      tRenderer.render(tScene, tCam);
      _planeThumbCache[id] = tRenderer.domElement.toDataURL('image/png');
      tScene.remove(built.root);
    }

    tRenderer.dispose();
    if (typeof tRenderer.forceContextLoss === 'function') tRenderer.forceContextLoss();
  } catch (_) {}
  return _planeThumbCache;
}

function getAircraftThumbnail(id) {
  if (!_thumbsGenerated) generateAircraftThumbnails();
  return _planeThumbCache[id] || '';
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
