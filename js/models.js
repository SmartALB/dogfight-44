'use strict';

/* ============================================================================
   4. 3D AIRCRAFT & COCKPIT BUILDERS (16 HISTORICAL WWII SILHOUETTES & LIVERIES)
   ============================================================================ */
const _airSkinCache = {};
const _insigniaMatCache = {};
const _tacticalCodeCache = {};
let _propBlurMatCache = null;
let _spinnerSpiralMatCache = null;
let _sootStreakMatCache = null;

function getAircraftNation(specId) {
  if (specId === 'spitfire' || specId === 'hurricane') return 'raf';
  if (specId === 'p51' || specId === 'p47' || specId === 'corsair' || specId === 'p38') return 'usaaf';
  if (specId === 'yak3' || specId === 'la7') return 'vvs';
  if (specId === 'zero' || specId === 'ki84') return 'jp';
  return 'lw';
}

// Per-aircraft historical WWII camouflage & bare-metal skin generator (cached per spec)
function getAircraftSkinTexture(spec) {
  if (_airSkinCache[spec.id]) return _airSkinCache[spec.id];
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');

  let seed = 73;
  for (let i = 0; i < spec.id.length; i++) seed = (seed * 37 + spec.id.charCodeAt(i)) % 99991;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  const id = spec.id;
  const isBareMetal = (id === 'p51' || id === 'p38');

  if (isBareMetal) {
    // Natural bare-metal aluminum with distinct riveted sheet panels
    ctx.fillStyle = '#c2cbd4';
    ctx.fillRect(0, 0, 256, 256);
    for (let py = 0; py < 256; py += 32) {
      for (let px = 0; px < 256; px += 64) {
        const v = Math.round(182 + (rand() - 0.5) * 34);
        ctx.fillStyle = `rgb(${v},${v + 5},${v + 12})`;
        ctx.fillRect(px, py, 64, 32);
      }
    }
  } else if (id === 'spitfire') {
    // RAF Day Fighter Scheme: Ocean Grey + organic Dark Green disruptive waves
    ctx.fillStyle = '#68737a';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#3f5239';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(30 + (i % 3) * 95, 40 + Math.floor(i / 3) * 125, 68, 42, 0.35 + (i % 2) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'hurricane') {
    // RAF Temperate Land Scheme (Battle of Britain): Dark Earth brown + Dark Green
    ctx.fillStyle = '#73593d';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#3d4f34';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(25 + (i % 3) * 96, 48 + Math.floor(i / 3) * 124, 72, 44, -0.3 + (i % 2) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'corsair') {
    // US Navy Glossy Sea Blue with subtle salt-weathered panel highlights
    ctx.fillStyle = '#1d3254';
    ctx.fillRect(0, 0, 256, 256);
    for (let py = 0; py < 256; py += 32) {
      for (let px = 0; px < 256; px += 64) {
        const d = Math.round((rand() - 0.5) * 14);
        ctx.fillStyle = `rgb(${29 + d},${50 + d},${84 + d})`;
        ctx.fillRect(px, py, 64, 32);
      }
    }
  } else if (id === 'p47') {
    // USAAF Olive Drab with weathered olive tonal panels
    ctx.fillStyle = '#4e593e';
    ctx.fillRect(0, 0, 256, 256);
    for (let py = 0; py < 256; py += 32) {
      for (let px = 0; px < 256; px += 64) {
        const d = Math.round((rand() - 0.5) * 18);
        ctx.fillStyle = `rgb(${78 + d},${89 + d},${62 + d})`;
        ctx.fillRect(px, py, 64, 32);
      }
    }
  } else if (id === 'yak3' || id === 'la7') {
    // VVS Air Superiority Two-Tone Blue-Grey (AMT-11 / AMT-12)
    ctx.fillStyle = id === 'yak3' ? '#6d7e8a' : '#737f86';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = id === 'yak3' ? '#434c54' : '#4a555c';
    ctx.beginPath();
    ctx.moveTo(0, 20); ctx.lineTo(140, 0); ctx.lineTo(256, 95); ctx.lineTo(115, 145); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 165); ctx.lineTo(160, 130); ctx.lineTo(256, 225); ctx.lineTo(95, 256); ctx.closePath(); ctx.fill();
  } else if (id === 'bf109' || id === 'fw190' || id === 'me410') {
    // Luftwaffe RLM 74/75/76 Angular Splinter + Mottling Spots!
    ctx.fillStyle = '#737c82'; // RLM 75 Grey-Violet
    ctx.fillRect(0, 0, 256, 256);
    // Angular splinter polygons (RLM 74 Dark Grey-Green)
    ctx.fillStyle = '#48544e';
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(135, 0); ctx.lineTo(90, 118); ctx.lineTo(0, 92); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(150, 90); ctx.lineTo(256, 55); ctx.lineTo(256, 195); ctx.lineTo(125, 185); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 180); ctx.lineTo(110, 195); ctx.lineTo(80, 256); ctx.lineTo(0, 256); ctx.closePath(); ctx.fill();
    // Classic Luftwaffe fuselage mottling blotches
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(62,74,66,0.45)' : 'rgba(138,162,176,0.38)';
      ctx.beginPath();
      ctx.arc(rand() * 256, rand() * 256, 6 + rand() * 12, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'ta152' || id === 'me262' || id === 'he162') {
    // Late-war Luftwaffe RLM 81/82/83 Green & Brown-Violet Mottled Camo
    ctx.fillStyle = id === 'ta152' ? '#584e3e' : '#576b49';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = id === 'ta152' ? '#435a38' : '#3a4a35';
    ctx.beginPath();
    ctx.moveTo(0, 10); ctx.lineTo(150, 0); ctx.lineTo(110, 128); ctx.lineTo(0, 105); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(130, 120); ctx.lineTo(256, 85); ctx.lineTo(256, 225); ctx.lineTo(105, 210); ctx.closePath(); ctx.fill();
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(54,68,46,0.48)' : 'rgba(142,166,178,0.34)';
      ctx.beginPath();
      ctx.arc(rand() * 256, rand() * 256, 5 + rand() * 11, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'zero') {
    // IJN Deep Dark Green (Mitsubishi Green) with subtle worn metal edge streaks
    ctx.fillStyle = '#29402e';
    ctx.fillRect(0, 0, 256, 256);
    for (let py = 0; py < 256; py += 32) {
      for (let px = 0; px < 256; px += 64) {
        const d = Math.round((rand() - 0.5) * 14);
        ctx.fillStyle = `rgb(${41 + d},${64 + d},${46 + d})`;
        ctx.fillRect(px, py, 64, 32);
      }
    }
  } else {
    // Ki-84 IJA Olive-Brown / Army Green with subtle paint chipping
    ctx.fillStyle = '#4e5237';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(60,64,42,0.5)' : 'rgba(96,94,64,0.38)';
      ctx.beginPath();
      ctx.ellipse(rand() * 256, rand() * 256, 30 + rand() * 38, 18 + rand() * 24, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Crisp riveted panel lines
  ctx.strokeStyle = isBareMetal ? 'rgba(35,44,54,0.32)' : 'rgba(16,20,18,0.28)';
  ctx.lineWidth = 1.2;
  for (let y = 32; y < 256; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
  }
  for (let x = 64; x < 256; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
  }

  // Fine rivet rows + subtle specular edge
  ctx.fillStyle = isBareMetal ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.10)';
  for (let y = 32; y < 256; y += 32) {
    for (let x = 6; x < 256; x += 12) ctx.fillRect(x, y + 2, 1.5, 1.5);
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
    ctx.fillStyle = '#182b52';
    ctx.fillRect(6, 44, 116, 40);
    ctx.fillStyle = '#f2f4f7';
    ctx.fillRect(10, 50, 108, 28);
    ctx.fillStyle = '#182b52';
    ctx.beginPath(); ctx.arc(64, 64, 34, 0, Math.PI * 2); ctx.fill();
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
    ctx.fillStyle = '#f2f2ee';
    ctx.beginPath(); ctx.arc(64, 64, 52, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#bc1820';
    ctx.beginPath(); ctx.arc(64, 64, 46, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = '#f2f3f5';
    ctx.fillRect(42, 10, 44, 108);
    ctx.fillRect(10, 42, 108, 44);
    ctx.fillStyle = '#181b1e';
    ctx.fillRect(50, 18, 28, 92);
    ctx.fillRect(18, 50, 92, 28);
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

  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(20,22,24,0.34)');
  grad.addColorStop(0.55, 'rgba(28,30,34,0.18)');
  grad.addColorStop(0.86, 'rgba(28,30,34,0.14)');
  grad.addColorStop(0.92, 'rgba(242,206,56,0.46)');
  grad.addColorStop(1.0, 'rgba(242,206,56,0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = 'rgba(18,20,22,0.16)';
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

function getSpinnerSpiralMaterial() {
  if (_spinnerSpiralMatCache) return _spinnerSpiralMatCache;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#15181c';
  ctx.fillRect(0, 0, 128, 128);
  // Crisp white Luftwaffe spinner spiral bands wrapped around cone UVs
  ctx.strokeStyle = '#f4f6f8';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(-20, 128); ctx.lineTo(148, 0);
  ctx.moveTo(-20, 0); ctx.lineTo(54, -40);
  ctx.moveTo(74, 150); ctx.lineTo(148, 100);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  _spinnerSpiralMatCache = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.32, metalness: 0.35 });
  return _spinnerSpiralMatCache;
}

function getSootStreakMaterial() {
  if (_sootStreakMatCache) return _sootStreakMatCache;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 32;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 32);
  const grad = ctx.createLinearGradient(0, 16, 128, 16);
  grad.addColorStop(0.0, 'rgba(20,16,14,0.62)');
  grad.addColorStop(0.35, 'rgba(32,26,22,0.34)');
  grad.addColorStop(1.0, 'rgba(32,26,22,0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(58, 16, 58, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _sootStreakMatCache = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3
  });
  return _sootStreakMatCache;
}

const TACTICAL_CODES = {
  spitfire:  { text: 'QV·K', fill: '#cfdcca', stroke: '#222' },
  hurricane: { text: 'VY·R', fill: '#cfdcca', stroke: '#222' },
  p51:       { text: '42',   fill: '#c82820', stroke: '#111' },
  p47:       { text: 'LM·S', fill: '#f2f4f6', stroke: '#1a1a1a' },
  corsair:   { text: '86',   fill: '#f4f6f8', stroke: '#122036' },
  yak3:      { text: '14',   fill: '#f4f6f8', stroke: '#b82020' },
  la7:       { text: '27',   fill: '#f4f6f8', stroke: '#b82020' },
  bf109:     { text: '4',    fill: '#f2d036', stroke: '#141618' },
  fw190:     { text: '13',   fill: '#181a1c', stroke: '#f2f4f6' },
  ta152:     { text: '9',    fill: '#3c8e42', stroke: '#f2f4f6' },
  me262:     { text: '3',    fill: '#f2f4f6', stroke: '#181a1c' },
  he162:     { text: '1',    fill: '#f2f4f6', stroke: '#c82620' },
  me410:     { text: '2U',   fill: '#181a1c', stroke: '#f2f4f6' },
  zero:      { text: 'AI-102', fill: '#f4f4ee', stroke: '#1a2018' },
  ki84:      { text: '34',   fill: '#f4f4ee', stroke: '#1c1e16' },
  p38:       { text: '47',   fill: '#1d4f9c', stroke: '#f4f6f8' }
};

function getTacticalCodeMaterial(specId) {
  if (_tacticalCodeCache[specId]) return _tacticalCodeCache[specId];
  const cfg = TACTICAL_CODES[specId] || { text: '01', fill: '#eee', stroke: '#111' };
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 64);
  ctx.font = cfg.text.length > 4 ? 'bold 30px monospace' : 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 5;
  ctx.strokeStyle = cfg.stroke;
  ctx.strokeText(cfg.text, 64, 34);
  ctx.fillStyle = cfg.fill;
  ctx.fillText(cfg.text, 64, 34);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3
  });
  _tacticalCodeCache[specId] = mat;
  return mat;
}

// Build visible recessed 9-cylinder radial engine star (+ Fw 190 cooling fan blades)
function buildRadialEngineFace(radius, isFw190, darkMat) {
  const g = new THREE.Group();
  const backing = new THREE.Mesh(new THREE.CircleGeometry(radius, 14), darkMat);
  backing.rotation.y = Math.PI;
  backing.position.z = 0.08;
  g.add(backing);

  const metalMat = new THREE.MeshStandardMaterial({ color: 0x565e66, roughness: 0.45, metalness: 0.72 });
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.30, radius * 0.32, 0.20, 10), metalMat);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);

  const cylCount = isFw190 ? 12 : 9;
  const cylGeo = isFw190
    ? new THREE.BoxGeometry(radius * 0.16, radius * 0.82, 0.05)
    : new THREE.CylinderGeometry(radius * 0.13, radius * 0.15, radius * 0.82, 6);
  for (let i = 0; i < cylCount; i++) {
    const a = (i / cylCount) * Math.PI * 2;
    const cyl = new THREE.Mesh(cylGeo, isFw190 ? darkMat : metalMat);
    cyl.position.set(Math.cos(a) * radius * 0.48, Math.sin(a) * radius * 0.48, 0.02);
    cyl.rotation.z = a - Math.PI / 2;
    if (isFw190) cyl.rotation.y = 0.35;
    g.add(cyl);
  }
  return g;
}

function createExtrudedWingMesh(shape, thickness, topMat, bottomMat) {
  if (!bottomMat || bottomMat === topMat) {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: thickness * 0.28,
      bevelSize: 0.045,
      bevelSegments: 2
    });
    geo.translate(0, 0, -thickness * 0.5);
    geo.rotateX(-Math.PI / 2);
    return new THREE.Mesh(geo, topMat);
  }
  // True WWII two-tone wing: camouflaged upper skin + lighter underside skin
  const grp = new THREE.Group();
  const topGeo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness * 0.52,
    bevelEnabled: true,
    bevelThickness: thickness * 0.22,
    bevelSize: 0.04,
    bevelSegments: 2
  });
  topGeo.rotateX(-Math.PI / 2);
  const topMesh = new THREE.Mesh(topGeo, topMat);
  topMesh.position.y = 0.005;
  grp.add(topMesh);

  const botGeo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness * 0.48,
    bevelEnabled: true,
    bevelThickness: thickness * 0.18,
    bevelSize: 0.038,
    bevelSegments: 2
  });
  botGeo.rotateX(-Math.PI / 2);
  const botMesh = new THREE.Mesh(botGeo, bottomMat);
  botMesh.position.y = -thickness * 0.48;
  grp.add(botMesh);
  return grp;
}

function createVerticalFinMesh(height, rootChord, tipChord, sweep, mat) {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0);
  sh.lineTo(rootChord, 0);
  sh.lineTo(rootChord * 0.96, height * 0.86);
  sh.quadraticCurveTo(rootChord * 0.84, height, sweep + tipChord * 0.35, height);
  sh.quadraticCurveTo(sweep, height * 0.94, 0, 0);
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

function buildPropellerAssembly(radius, bladeCount, darkMat, yellowTipMat) {
  const grp = new THREE.Group();
  const bladeLen = radius * 0.95;
  for (let b = 0; b < bladeCount; b++) {
    const holder = new THREE.Group();
    holder.rotation.z = (b * Math.PI * 2) / bladeCount;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.15, bladeLen, 0.035), darkMat);
    blade.position.y = bladeLen * 0.52;
    blade.rotation.y = 0.24;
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
  const id = spec.id;
  const isBareMetal = (id === 'p51' || id === 'p38');
  const isGlossyNavy = (id === 'corsair');
  const skinTex = getAircraftSkinTexture(spec);

  const bodyMat = new THREE.MeshStandardMaterial({
    map: skinTex,
    roughness: isBareMetal ? 0.30 : (isGlossyNavy ? 0.28 : 0.62),
    metalness: isBareMetal ? 0.68 : (isGlossyNavy ? 0.25 : 0.14)
  });
  const bellyMat = new THREE.MeshStandardMaterial({ color: spec.belly, roughness: 0.65, metalness: isBareMetal ? 0.5 : 0.14 });
  const accentMat = new THREE.MeshStandardMaterial({ color: spec.accent, roughness: 0.44, metalness: 0.22 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.52, metalness: 0.45 });
  const blackGlossMat = new THREE.MeshStandardMaterial({ color: 0x161a20, roughness: 0.28, metalness: 0.48 });
  const exhaustMat = new THREE.MeshStandardMaterial({ color: 0x3b2c23, roughness: 0.82, metalness: 0.48 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf2ce34, roughness: 0.45, metalness: 0.15 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc82620, roughness: 0.42, metalness: 0.20 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf0f2f4, roughness: 0.55, metalness: 0.10 });
  const skyBandMat = new THREE.MeshStandardMaterial({ color: 0xb6cab0, roughness: 0.62, metalness: 0.10 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x8cc8ec,
    roughness: 0.12,
    metalness: 0.35,
    transparent: true,
    opacity: 0.52
  });
  const insigniaMat = getInsigniaMaterial(getAircraftNation(id));

  // -------------------------------------------------------------------------
  // 1. AIRCRAFT-SPECIFIC SCULPTED FUSELAGE (LatheGeometry along -Z .. +Z)
  // -------------------------------------------------------------------------
  let fusePts;
  let fuseScaleX = 0.90, fuseScaleY = 1.08;
  let noseZ = -3.75;
  let tailZ = 5.35;

  if (id === 'p38') {
    fusePts = [
      new THREE.Vector2(0.04, -4.25), new THREE.Vector2(0.28, -3.70),
      new THREE.Vector2(0.54, -2.55), new THREE.Vector2(0.68, -1.10),
      new THREE.Vector2(0.70,  0.15), new THREE.Vector2(0.54,  1.20),
      new THREE.Vector2(0.22,  2.05), new THREE.Vector2(0.04,  2.35)
    ];
    fuseScaleX = 0.94; fuseScaleY = 1.04;
  } else if (id === 'me410') {
    fusePts = [
      new THREE.Vector2(0.06, -4.65), new THREE.Vector2(0.36, -4.05),
      new THREE.Vector2(0.66, -2.70), new THREE.Vector2(0.78, -0.90),
      new THREE.Vector2(0.75,  1.00), new THREE.Vector2(0.54,  2.95),
      new THREE.Vector2(0.32,  4.80), new THREE.Vector2(0.15,  6.15)
    ];
    fuseScaleX = 0.88; fuseScaleY = 1.14; tailZ = 6.15;
  } else if (id === 'he162') {
    fusePts = [
      new THREE.Vector2(0.05, -3.95), new THREE.Vector2(0.34, -3.35),
      new THREE.Vector2(0.58, -2.05), new THREE.Vector2(0.60, -0.35),
      new THREE.Vector2(0.50,  1.45), new THREE.Vector2(0.32,  3.15),
      new THREE.Vector2(0.15,  4.65)
    ];
    fuseScaleX = 0.92; fuseScaleY = 1.02; tailZ = 4.65;
  } else if (id === 'me262') {
    // Iconic shark-like triangular/sleek jet fuselage
    fusePts = [
      new THREE.Vector2(0.05, -4.60), new THREE.Vector2(0.30, -3.95),
      new THREE.Vector2(0.64, -2.55), new THREE.Vector2(0.78, -0.75),
      new THREE.Vector2(0.72,  1.10), new THREE.Vector2(0.48,  3.00),
      new THREE.Vector2(0.28,  4.60), new THREE.Vector2(0.15,  5.70)
    ];
    fuseScaleX = 0.96; fuseScaleY = 1.02; tailZ = 5.70;
  } else if (id === 'p47') {
    // Massive, deep-bellied "Jug" Thunderbolt fuselage!
    fusePts = [
      new THREE.Vector2(0.56, -3.85), new THREE.Vector2(0.96, -3.65),
      new THREE.Vector2(1.06, -2.05), new THREE.Vector2(1.02, -0.35),
      new THREE.Vector2(0.84,  1.35), new THREE.Vector2(0.54,  3.15),
      new THREE.Vector2(0.32,  4.65), new THREE.Vector2(0.18,  5.50)
    ];
    fuseScaleX = 0.90; fuseScaleY = 1.24; noseZ = -3.85; tailZ = 5.50;
  } else if (id === 'corsair') {
    // Very long radial nose + cockpit set FAR aft!
    fusePts = [
      new THREE.Vector2(0.50, -4.45), new THREE.Vector2(0.84, -4.25),
      new THREE.Vector2(0.86, -2.20), new THREE.Vector2(0.82,  0.10),
      new THREE.Vector2(0.70,  1.80), new THREE.Vector2(0.46,  3.40),
      new THREE.Vector2(0.26,  4.75), new THREE.Vector2(0.15,  5.45)
    ];
    fuseScaleX = 0.94; fuseScaleY = 1.06; noseZ = -4.45; tailZ = 5.45;
  } else if (id === 'fw190') {
    // Compact, muscular radial nose with tight cowling
    fusePts = [
      new THREE.Vector2(0.48, -3.55), new THREE.Vector2(0.82, -3.35),
      new THREE.Vector2(0.84, -1.75), new THREE.Vector2(0.76, -0.15),
      new THREE.Vector2(0.58,  1.50), new THREE.Vector2(0.38,  3.20),
      new THREE.Vector2(0.22,  4.50), new THREE.Vector2(0.14,  5.15)
    ];
    fuseScaleX = 0.92; fuseScaleY = 1.06; noseZ = -3.55; tailZ = 5.15;
  } else if (id === 'zero') {
    // Graceful, slim long-tailed radial fighter
    fusePts = [
      new THREE.Vector2(0.44, -3.65), new THREE.Vector2(0.74, -3.45),
      new THREE.Vector2(0.76, -2.05), new THREE.Vector2(0.68, -0.25),
      new THREE.Vector2(0.54,  1.40), new THREE.Vector2(0.36,  3.15),
      new THREE.Vector2(0.20,  4.65), new THREE.Vector2(0.12,  5.30)
    ];
    fuseScaleX = 0.92; fuseScaleY = 1.04; noseZ = -3.65; tailZ = 5.30;
  } else if (id === 'la7' || id === 'ki84') {
    // Compact, punchy late-war radial brawler
    const rN = id === 'ki84' ? 0.80 : 0.76;
    fusePts = [
      new THREE.Vector2(0.46, -3.65), new THREE.Vector2(rN, -3.45),
      new THREE.Vector2(rN + 0.04, -1.95), new THREE.Vector2(0.74, -0.20),
      new THREE.Vector2(0.58,  1.50), new THREE.Vector2(0.38,  3.25),
      new THREE.Vector2(0.22,  4.55), new THREE.Vector2(0.14,  5.20)
    ];
    fuseScaleX = 0.92; fuseScaleY = 1.08; noseZ = -3.65; tailZ = 5.20;
  } else if (id === 'ta152') {
    // Dramatically elongated high-altitude nose & long tail!
    fusePts = [
      new THREE.Vector2(0.48, -4.65), new THREE.Vector2(0.68, -4.25),
      new THREE.Vector2(0.74, -2.10), new THREE.Vector2(0.72,  0.10),
      new THREE.Vector2(0.54,  2.10), new THREE.Vector2(0.34,  4.25),
      new THREE.Vector2(0.16,  6.15)
    ];
    fuseScaleX = 0.86; fuseScaleY = 1.06; noseZ = -4.65; tailZ = 6.15;
  } else if (id === 'bf109') {
    // Very narrow, slab-sided slender Messerschmitt fuselage
    fusePts = [
      new THREE.Vector2(0.34, -3.85), new THREE.Vector2(0.54, -2.80),
      new THREE.Vector2(0.66, -1.10), new THREE.Vector2(0.64,  0.60),
      new THREE.Vector2(0.48,  2.10), new THREE.Vector2(0.30,  3.80),
      new THREE.Vector2(0.15,  5.25)
    ];
    fuseScaleX = 0.78; fuseScaleY = 1.12; noseZ = -3.85; tailZ = 5.25;
  } else if (id === 'hurricane') {
    // Thick, deep-chested Hurricane fuselage
    fusePts = [
      new THREE.Vector2(0.40, -3.70), new THREE.Vector2(0.64, -2.65),
      new THREE.Vector2(0.80, -0.95), new THREE.Vector2(0.78,  0.75),
      new THREE.Vector2(0.60,  2.25), new THREE.Vector2(0.38,  3.85),
      new THREE.Vector2(0.18,  5.25)
    ];
    fuseScaleX = 0.90; fuseScaleY = 1.18; noseZ = -3.70; tailZ = 5.25;
  } else if (id === 'yak3') {
    // Ultra-compact, featherweight Soviet inline fighter
    fusePts = [
      new THREE.Vector2(0.34, -3.45), new THREE.Vector2(0.54, -2.45),
      new THREE.Vector2(0.66, -0.85), new THREE.Vector2(0.64,  0.65),
      new THREE.Vector2(0.48,  2.00), new THREE.Vector2(0.30,  3.50),
      new THREE.Vector2(0.15,  4.85)
    ];
    fuseScaleX = 0.86; fuseScaleY = 1.06; noseZ = -3.45; tailZ = 4.85;
  } else {
    // Spitfire Mk.IX & P-51D Mustang: sleek pointed high-speed inline noses
    fusePts = [
      new THREE.Vector2(0.35, -3.95), new THREE.Vector2(0.56, -2.85),
      new THREE.Vector2(0.72, -1.10), new THREE.Vector2(0.72,  0.60),
      new THREE.Vector2(0.54,  2.15), new THREE.Vector2(0.34,  3.85),
      new THREE.Vector2(0.16,  5.40)
    ];
    fuseScaleX = 0.86; fuseScaleY = 1.10; noseZ = -3.95; tailZ = 5.40;
  }

  const fuseGeo = new THREE.LatheGeometry(fusePts, 14);
  fuseGeo.rotateX(Math.PI / 2);
  const fuselage = new THREE.Mesh(fuseGeo, bodyMat);
  fuselage.scale.set(fuseScaleX, fuseScaleY, 1.0);
  root.add(fuselage);

  // Classic Razorback Spine (Hurricane prominent humpback, Yak-3/Bf109/Zero sleek dorsal spine)
  if (id === 'hurricane' || id === 'yak3' || id === 'bf109' || id === 'zero') {
    const spineH = id === 'hurricane' ? 0.56 : 0.34;
    const spineLen = id === 'hurricane' ? 3.25 : 2.65;
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.38, spineLen, 8), bodyMat);
    spine.rotation.x = Math.PI / 2 - (id === 'hurricane' ? 0.14 : 0.09);
    spine.position.set(0, id === 'hurricane' ? 0.78 : 0.62, id === 'hurricane' ? 2.15 : 1.95);
    root.add(spine);
  }

  // Light belly underside fairing & aircraft-specific radiator / chin scoops
  if (id !== 'p38' && id !== 'corsair') {
    const bellyStrip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.22, tailZ - 0.3, 10, 1, false, Math.PI * 0.65, Math.PI * 0.7),
      bellyMat
    );
    bellyStrip.rotation.x = Math.PI / 2;
    bellyStrip.position.set(0, id === 'p47' ? -0.58 : -0.34, 0.85);
    root.add(bellyStrip);
  }
  if (id === 'p51') {
    // Iconic deep P-51D ventral radiator scoop!
    const rad = new THREE.Mesh(new THREE.BoxGeometry(0.70, 0.62, 2.35), bellyMat);
    rad.position.set(0, -0.84, 0.55);
    root.add(rad);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.10), darkMat);
    mouth.position.set(0, -0.84, -0.63);
    root.add(mouth);
    // Matte dark anti-glare top strip ahead of cockpit
    const glare = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 2.15), darkMat);
    glare.position.set(0, 0.72, -1.95);
    glare.rotation.x = 0.09;
    root.add(glare);
  } else if (id === 'hurricane' || id === 'yak3' || id === 'la7') {
    const rad = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.38, 1.35), bellyMat);
    rad.position.set(0, -0.78, id === 'la7' ? -1.45 : 0.35);
    root.add(rad);
  } else if (id === 'bf109') {
    // Iconic Bf 109 port-side supercharger intake scoop, chin oil cooler & twin MG-131 "Beulen" cowling bulges!
    const scoop = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.95, 8), bodyMat);
    scoop.rotation.x = Math.PI / 2;
    scoop.position.set(-0.56, 0.12, -2.05);
    root.add(scoop);
    const chin = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.95), yellowMat);
    chin.position.set(0, -0.60, -2.75);
    root.add(chin);
    for (const s of [-1, 1]) {
      const beule = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), bodyMat);
      beule.scale.set(0.75, 0.72, 2.35);
      beule.position.set(s * 0.30, 0.52, -1.15);
      root.add(beule);
    }
  } else if (id === 'me262') {
    // Iconic Me 262 triangular fuselage lower chine / flat belly fairing
    const chine = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.34, 6.2), bellyMat);
    chine.position.set(0, -0.44, -0.35);
    root.add(chine);
  } else if (id === 'spitfire') {
    // Spitfire twin underwing radiators
    for (const s of [-1, 1]) {
      const ur = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.26, 1.10), bellyMat);
      ur.position.set(s * 1.45, -0.52, 0.15);
      root.add(ur);
    }
  }

  // Distinct Cowling Rings / Engine Faces / Exhaust Stubs
  if (id === 'zero') {
    // Iconic gloss black Zero cowling!
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.76, 1.15, 14), blackGlossMat);
    cowl.rotation.x = Math.PI / 2;
    cowl.scale.set(fuseScaleX * 1.02, fuseScaleY * 1.02, 1);
    cowl.position.set(0, 0, -3.05);
    root.add(cowl);
  } else if (id === 'la7') {
    // Iconic Soviet bright red radial cowling front!
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 0.85, 14), redMat);
    cowl.rotation.x = Math.PI / 2;
    cowl.scale.set(fuseScaleX * 1.02, fuseScaleY * 1.02, 1);
    cowl.position.set(0, 0, -3.15);
    root.add(cowl);
  } else if (id === 'p47') {
    // USAAF red & white nose ring on the Jug
    const rRing = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.96, 0.62, 14), redMat);
    rRing.rotation.x = Math.PI / 2;
    rRing.scale.set(fuseScaleX * 1.02, fuseScaleY * 1.02, 1);
    rRing.position.set(0, 0, -3.45);
    root.add(rRing);
    const wRing = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.01, 0.34, 14), whiteMat);
    wRing.rotation.x = Math.PI / 2;
    wRing.scale.set(fuseScaleX * 1.02, fuseScaleY * 1.02, 1);
    wRing.position.set(0, 0, -2.96);
    root.add(wRing);
  } else if (id === 'p51') {
    // Iconic "Red Tails" P-51D bright red nose cone!
    const rNose = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.56, 1.05, 14), redMat);
    rNose.rotation.x = Math.PI / 2;
    rNose.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
    rNose.position.set(0, 0, -3.38);
    root.add(rNose);
  } else if (id === 'fw190') {
    // Yellow lower cowling panel on Fw 190
    const yChin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.84, 1.15, 12, 1, false, Math.PI * 0.62, Math.PI * 0.76),
      yellowMat
    );
    yChin.rotation.x = Math.PI / 2;
    yChin.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
    yChin.position.set(0, -0.02, -2.85);
    root.add(yChin);
  } else if (id === 'he162') {
    // Classic JG 1 bright red Salamander nose tip!
    const rTip = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.78, 12), redMat);
    rTip.rotation.x = -Math.PI / 2;
    rTip.position.set(0, 0, -3.65);
    root.add(rTip);
  } else if (id === 'me410') {
    // Glazed Zerstörer nose tip
    const gNose = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.75, 10), glassMat);
    gNose.rotation.x = -Math.PI / 2;
    gNose.position.set(0, 0, -4.35);
    root.add(gNose);
  }

  const sootMat = getSootStreakMaterial();
  if (spec.radial && !spec.jet && !spec.twinEngine) {
    // Visible 9-cylinder radial engine bank (+ Fw 190 cooling fan blades!)
    const radFace = buildRadialEngineFace(id === 'p47' ? 0.78 : 0.66, id === 'fw190', darkMat);
    radFace.position.set(0, 0, noseZ - 0.02);
    root.add(radFace);
    // Subtle exhaust soot behind radial cowling flaps
    for (const s of [-1, 1]) {
      const soot = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 0.36), sootMat);
      soot.rotation.y = s * Math.PI / 2;
      soot.position.set(s * (fuseScaleX * 0.80), -0.18, -1.25);
      root.add(soot);
    }
  } else if (!spec.jet && !spec.twinEngine) {
    for (const s of [-1, 1]) {
      const exBar = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.10, 1.45), exhaustMat);
      exBar.position.set(s * (fuseScaleX * 0.66), 0.06, -2.25);
      root.add(exBar);
      const soot = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.34), sootMat);
      soot.rotation.y = s * Math.PI / 2;
      soot.position.set(s * (fuseScaleX * 0.71), 0.04, -0.85);
      root.add(soot);
    }
  }

  // -------------------------------------------------------------------------
  // 2. PROPELLER(S) / TWIN ENGINE NACELLES / JET PODS
  // -------------------------------------------------------------------------
  const propGroup = new THREE.Group();
  const propBlades = (id === 'spitfire' || id === 'p51' || id === 'p47' || id === 'ki84') ? 4 : 3;

  if (spec.twinEngine) {
    const twinProps = [];
    for (const s of [-1, 1]) {
      const nx = s * 2.55;
      const nacPts = spec.twinBoom
        ? [
            new THREE.Vector2(0.36, -3.25), new THREE.Vector2(0.58, -2.35),
            new THREE.Vector2(0.60, -0.35), new THREE.Vector2(0.46,  1.25),
            new THREE.Vector2(0.38,  2.85), new THREE.Vector2(0.28,  4.50),
            new THREE.Vector2(0.18,  5.70)
          ]
        : [
            new THREE.Vector2(0.40, -3.25), new THREE.Vector2(0.60, -2.30),
            new THREE.Vector2(0.58, -0.45), new THREE.Vector2(0.42,  0.90),
            new THREE.Vector2(0.14,  1.65)
          ];
      const nacGeo = new THREE.LatheGeometry(nacPts, 12);
      nacGeo.rotateX(Math.PI / 2);
      const nac = new THREE.Mesh(nacGeo, bodyMat);
      nac.scale.set(0.92, 1.08, 1.0);
      nac.position.set(nx, -0.26, 0);
      root.add(nac);

      // P-38 chin intercooler scoops under each engine nacelle!
      if (spec.twinBoom) {
        const chinScoop = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.34, 1.15), bodyMat);
        chinScoop.position.set(nx, -0.82, -2.15);
        root.add(chinScoop);
        const turbo = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.95), darkMat);
        turbo.position.set(nx, 0.28, 1.65);
        root.add(turbo);
        const vFin = createVerticalFinMesh(1.90, 1.40, 0.72, 0.35, bodyMat);
        vFin.position.set(nx, -0.15, 4.55);
        root.add(vFin);
        const vLow = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.68, 0.98), bodyMat);
        vLow.position.set(nx, -0.46, 5.15);
        root.add(vLow);
      }

      const spinMat = id === 'p38' ? accentMat : (id === 'me410' ? getSpinnerSpiralMaterial() : accentMat);
      const pGrp = buildPropellerAssembly(1.38, 3, darkMat, yellowMat);
      pGrp.position.set(nx, -0.26, -3.32);
      const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.95, 14), spinMat);
      spinner.rotation.x = -Math.PI / 2;
      spinner.position.set(0, 0, -0.40);
      pGrp.add(spinner);
      root.add(pGrp);
      twinProps.push(pGrp);
    }
    propGroup.userData.twinProps = twinProps;
    root.add(propGroup);
  } else if (!spec.jet) {
    const spinMat = (id === 'p51' || id === 'yak3' || id === 'la7') ? redMat
                  : (id === 'spitfire' || id === 'hurricane') ? skyBandMat
                  : (id === 'zero' || id === 'ki84' || id === 'corsair') ? darkMat
                  : (id === 'bf109' || id === 'fw190' || id === 'ta152') ? getSpinnerSpiralMaterial()
                  : accentMat;
    const propBuilt = buildPropellerAssembly(id === 'corsair' || id === 'p47' ? 1.56 : 1.42, propBlades, darkMat, yellowMat);
    propGroup.position.set(0, 0, noseZ - 0.10);
    // Attach spinner inside propGroup so Luftwaffe spiral visibly spins in flight!
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(spec.radial ? 0.36 : 0.42, 0.98, 14), spinMat);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.set(0, 0, -0.38);
    propGroup.add(spinner);
    propGroup.add(propBuilt);
    root.add(propGroup);
  } else if (spec.dorsalJet) {
    // He 162 iconic dorsal BMW 003 jet engine pod!
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7722, transparent: true, opacity: 0.85 });
    const podPts = [
      new THREE.Vector2(0.38, -1.05), new THREE.Vector2(0.50, -0.35),
      new THREE.Vector2(0.48,  1.35), new THREE.Vector2(0.34,  2.75)
    ];
    const podGeo = new THREE.LatheGeometry(podPts, 12);
    podGeo.rotateX(Math.PI / 2);
    const pod = new THREE.Mesh(podGeo, bodyMat);
    pod.position.set(0, 1.06, 0.25);
    root.add(pod);
    const intake = new THREE.Mesh(new THREE.CircleGeometry(0.36, 12), darkMat);
    intake.rotation.y = Math.PI;
    intake.position.set(0, 1.06, -0.81);
    root.add(intake);
    const exhaust = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.95, 10), glowMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0, 1.06, 3.22);
    root.add(exhaust);
  } else {
    // Me 262 large underslung Jumo 004 jet nacelles extending ahead of swept wings
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xff7722, transparent: true, opacity: 0.85 });
    const jPts = [
      new THREE.Vector2(0.38, -2.55), new THREE.Vector2(0.52, -1.65),
      new THREE.Vector2(0.50,  0.40), new THREE.Vector2(0.34,  1.85)
    ];
    const jGeo = new THREE.LatheGeometry(jPts, 12);
    jGeo.rotateX(Math.PI / 2);
    for (const s of [-1, 1]) {
      const nac = new THREE.Mesh(jGeo, bodyMat);
      nac.position.set(s * 2.30, -0.74, -0.05);
      root.add(nac);
      const intake = new THREE.Mesh(new THREE.CircleGeometry(0.36, 12), darkMat);
      intake.rotation.y = Math.PI;
      intake.position.set(s * 2.30, -0.74, -2.61);
      root.add(intake);
      const exhaust = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.95, 10), glowMat);
      exhaust.rotation.x = Math.PI / 2;
      exhaust.position.set(s * 2.30, -0.74, 2.24);
      root.add(exhaust);
    }
  }

  // -------------------------------------------------------------------------
  // 3. HISTORICAL PLANFORM WINGS (Spitfire Ellipse, Corsair Gull, Me 262 Swept, etc.)
  // -------------------------------------------------------------------------
  const wingSpan = id === 'p38' ? 15.8
                 : id === 'me410' ? 15.6
                 : id === 'ta152' ? 14.6
                 : id === 'me262' ? 12.6
                 : id === 'p47' ? 12.4
                 : id === 'corsair' ? 12.2
                 : id === 'hurricane' ? 12.0
                 : id === 'spitfire' ? 11.6
                 : id === 'p51' ? 11.4
                 : id === 'zero' ? 11.2
                 : id === 'ki84' ? 11.2
                 : id === 'fw190' ? 10.6
                 : id === 'bf109' ? 10.0
                 : id === 'la7' ? 9.8
                 : id === 'yak3' ? 9.4
                 : 8.2; // he162
  const halfSpan = wingSpan * 0.5;
  const wings = new THREE.Group();
  const wingY = spec.dorsalJet ? 0.34 : -0.34;
  const wingZ = id === 'corsair' ? -0.75 : -0.45;
  const dihedral = spec.dorsalJet ? 0.02 : (id === 'bf109' || id === 'spitfire' ? 0.095 : 0.065);

  const wingBottomMat = (isBareMetal || isGlossyNavy) ? bodyMat : bellyMat;
  for (const s of [-1, 1]) {
    if (id === 'corsair') {
      // Unmistakable F4U-1D Inverted Gull Wing!
      const innerLen = 2.25;
      const outerLen = halfSpan - innerLen;
      const anhedral = 0.30; // steep -17 deg downward inner wing
      const outerDih = 0.22; // crisp +12.5 deg upward outer wing

      const inSh = new THREE.Shape();
      inSh.moveTo(0, 1.15);
      inSh.lineTo(s * innerLen, 1.05);
      inSh.lineTo(s * innerLen, -1.00);
      inSh.lineTo(0, -1.12);
      inSh.closePath();
      const inWing = createExtrudedWingMesh(inSh, 0.20, bodyMat, wingBottomMat);
      inWing.position.set(0, wingY + 0.14, wingZ);
      inWing.rotation.z = -s * anhedral;
      wings.add(inWing);

      const outSh = new THREE.Shape();
      outSh.moveTo(0, 1.05);
      outSh.lineTo(s * (outerLen - 0.35), 0.58);
      outSh.quadraticCurveTo(s * outerLen, 0.48, s * outerLen, 0.02);
      outSh.quadraticCurveTo(s * outerLen, -0.48, s * (outerLen - 0.35), -0.52);
      outSh.lineTo(0, -1.00);
      outSh.closePath();
      const outWing = createExtrudedWingMesh(outSh, 0.16, bodyMat, wingBottomMat);
      outWing.position.set(s * innerLen * Math.cos(anhedral), wingY + 0.14 - innerLen * Math.sin(anhedral), wingZ);
      outWing.rotation.z = s * outerDih;
      wings.add(outWing);
    } else {
      const sh = new THREE.Shape();
      if (id === 'spitfire') {
        // Broad, unmistakable Spitfire Elliptical Wing!
        sh.moveTo(0, 1.24);
        sh.quadraticCurveTo(s * halfSpan * 0.56, 1.14, s * halfSpan, 0.12);
        sh.quadraticCurveTo(s * halfSpan * 0.99, -0.52, s * halfSpan * 0.62, -0.96);
        sh.quadraticCurveTo(s * halfSpan * 0.28, -1.28, 0, -1.22);
        sh.closePath();
      } else if (id === 'me262') {
        // Sharply swept 18.5-deg Me 262 jet wing
        sh.moveTo(0, 1.20);
        sh.lineTo(s * halfSpan, -0.68);
        sh.lineTo(s * halfSpan, -1.58);
        sh.lineTo(0, -1.04);
        sh.closePath();
      } else if (id === 'bf109' || id === 'fw190' || id === 'p51') {
        // Crisp straight-tapered square-tipped wing (Bf 109 / Fw 190 / P-51 laminar)
        const rL = id === 'p51' ? 1.12 : 1.04;
        const rT = id === 'p51' ? -1.08 : -0.96;
        const tL = id === 'bf109' ? 0.44 : 0.50;
        const tT = id === 'bf109' ? -0.46 : -0.48;
        sh.moveTo(0, rL);
        sh.lineTo(s * halfSpan, tL);
        sh.lineTo(s * halfSpan, tT);
        sh.lineTo(0, rT);
        sh.closePath();
      } else if (id === 'ta152') {
        // Ultra-long, narrow high-aspect-ratio Ta 152 H-1 wings!
        sh.moveTo(0, 1.02);
        sh.lineTo(s * halfSpan, 0.34);
        sh.lineTo(s * halfSpan, -0.36);
        sh.lineTo(0, -0.96);
        sh.closePath();
      } else if (id === 'p47') {
        // Broad semi-elliptical Thunderbolt wings
        sh.moveTo(0, 1.28);
        sh.lineTo(s * (halfSpan - 0.75), 0.78);
        sh.quadraticCurveTo(s * halfSpan, 0.55, s * halfSpan, 0.0);
        sh.quadraticCurveTo(s * halfSpan, -0.55, s * (halfSpan - 0.75), -0.68);
        sh.lineTo(0, -1.20);
        sh.closePath();
      } else {
        // Tapered WWII wing with rounded tips (Hurricane, Zero, Ki-84, Yak-3, La-7, He 162, P-38, Me 410)
        const rL = (id === 'hurricane' || spec.twinEngine) ? 1.28 : 1.08;
        const rT = (id === 'hurricane' || spec.twinEngine) ? -1.20 : -1.02;
        const tL = id === 'he162' ? 0.46 : 0.56;
        const tT = id === 'he162' ? -0.48 : -0.52;
        sh.moveTo(0, rL);
        sh.lineTo(s * (halfSpan - 0.45), tL);
        sh.quadraticCurveTo(s * halfSpan, tL * 0.80, s * halfSpan, (tL + tT) * 0.5);
        sh.quadraticCurveTo(s * halfSpan, tT * 0.80, s * (halfSpan - 0.45), tT);
        sh.lineTo(0, rT);
        sh.closePath();
      }
      const half = createExtrudedWingMesh(sh, id === 'hurricane' ? 0.22 : 0.16, bodyMat, wingBottomMat);
      half.position.set(0, wingY, wingZ);
      half.rotation.z = s * dihedral;
      wings.add(half);

      // Iconic He 162 downward-drooped wingtips!
      if (id === 'he162') {
        const droop = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.88), bodyMat);
        droop.position.set(s * (halfSpan + 0.12), wingY - 0.16, wingZ);
        droop.rotation.z = -s * 0.72;
        wings.add(droop);
      }
    }

    // Streamlined wing-root fairing fillet blending wing into fuselage
    if (!spec.dorsalJet) {
      const fillet = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 2.25, 8), bodyMat);
      fillet.rotation.x = Math.PI / 2;
      fillet.scale.set(1.25, 0.65, 1.0);
      fillet.position.set(s * (fuseScaleX * 0.72), wingY + 0.10, wingZ + 0.25);
      wings.add(fillet);
    }

    // Yellow IFF wing leading-edge strips (RAF Spitfire/Hurricane & Japanese Zero/Ki-84)
    if (id === 'spitfire' || id === 'hurricane' || id === 'zero' || id === 'ki84') {
      const stripLen = halfSpan * 0.46;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(stripLen, 0.12, 0.16), yellowMat);
      const sx = s * (halfSpan * 0.54);
      strip.position.set(sx, wingY + 0.04 + Math.abs(sx) * Math.sin(dihedral), wingZ - 0.82);
      strip.rotation.z = s * dihedral;
      strip.rotation.y = s * 0.10;
      wings.add(strip);
    }

    // National insignia on upper AND lower wing surfaces!
    const markX = s * (halfSpan * 0.64);
    const markZ = id === 'me262' ? (wingZ + 0.62) : wingZ;
    const baseMarkY = wingY + (id === 'corsair' ? 0.06 : Math.abs(markX) * Math.sin(dihedral));
    const markPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 1.48), insigniaMat);
    markPlane.rotation.x = -Math.PI / 2;
    markPlane.rotation.z = id === 'me262' ? -s * 0.26 : 0;
    markPlane.position.set(markX, baseMarkY + 0.15, markZ);
    wings.add(markPlane);

    const lowerMark = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.42), insigniaMat);
    lowerMark.rotation.x = Math.PI / 2;
    lowerMark.rotation.z = id === 'me262' ? s * 0.26 : 0;
    lowerMark.position.set(markX, baseMarkY - 0.14, markZ);
    wings.add(lowerMark);

    // Subtle gun-port muzzle blast stain on upper wing for wing-armed fighters
    if (!spec.twinEngine && !spec.jet && id !== 'yak3' && id !== 'la7' && id !== 'bf109') {
      const gunSoot = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.26), sootMat);
      gunSoot.rotation.x = -Math.PI / 2;
      gunSoot.rotation.z = Math.PI / 2;
      gunSoot.position.set(s * 2.15, wingY + 0.15 + 2.15 * Math.sin(dihedral), wingZ - 0.35);
      wings.add(gunSoot);
    }
  }
  root.add(wings);

  // Visible protruding gun barrels
  if (id === 'hurricane') {
    // 4× prominent 20mm Hispano wing cannons!
    for (const gx of [-2.85, -2.15, 2.15, 2.85]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.25, 6), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(gx, wingY + 0.10, wingZ - 1.35);
      root.add(barrel);
    }
  } else if (id === 'spitfire' || id === 'fw190' || id === 'zero' || id === 'ki84') {
    for (const s of [-1, 1]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.10, 6), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(s * 2.15, wingY + 0.09, wingZ - 1.25);
      root.add(barrel);
    }
  } else if (id === 'p38' || id === 'me410' || id === 'me262') {
    for (const gx of [-0.15, 0.15]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.042, 0.90, 6), darkMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(gx, -0.05, -4.45);
      root.add(barrel);
    }
  }

  // -------------------------------------------------------------------------
  // 4. AIRCRAFT-SPECIFIC TAILPLANE & VERTICAL FIN(S)
  // -------------------------------------------------------------------------
  if (id === 'p38') {
    const hStab = new THREE.Mesh(new THREE.BoxGeometry(5.18, 0.12, 1.04), bodyMat);
    hStab.position.set(0, 0.18, 5.18);
    root.add(hStab);
  } else {
    const hHalf = spec.twinEngine ? 2.30 : (id === 'ta152' ? 2.05 : 1.78);
    const tPosZ = tailZ - 0.55;
    for (const s of [-1, 1]) {
      const hSh = new THREE.Shape();
      hSh.moveTo(0, 0.56);
      hSh.lineTo(s * (hHalf - 0.25), 0.22);
      hSh.quadraticCurveTo(s * hHalf, 0.15, s * hHalf, -0.15);
      hSh.quadraticCurveTo(s * hHalf, -0.36, s * (hHalf - 0.25), -0.38);
      hSh.lineTo(0, -0.50);
      hSh.closePath();
      const hMesh = createExtrudedWingMesh(hSh, 0.10, id === 'p51' ? redMat : bodyMat, id === 'p51' ? redMat : wingBottomMat);
      hMesh.position.set(0, id === 'me262' ? 0.34 : 0.16, tPosZ + 0.30);
      if (id === 'he162') hMesh.rotation.z = s * 0.26;
      root.add(hMesh);
    }

    let finTopY = 1.76;
    if (id === 'he162') {
      // He 162 twin canted endplate tail fins!
      for (const s of [-1, 1]) {
        const fin = createVerticalFinMesh(1.18, 0.88, 0.45, 0.26, bodyMat);
        fin.position.set(s * 1.68, 0.30, tPosZ - 0.05);
        root.add(fin);
      }
    } else {
      const finH = (id === 'ta152' || id === 'me410' || id === 'p47' || id === 'me262') ? 2.12
                 : (id === 'hurricane' || id === 'ki84') ? 1.88
                 : 1.66;
      finTopY = 0.10 + finH * 0.92;
      const finMat = id === 'p51' ? redMat
                   : id === 'bf109' ? yellowMat
                   : id === 'ki84' ? redMat
                   : bodyMat;
      const vFin = createVerticalFinMesh(finH, 1.38, 0.64, 0.45, finMat);
      vFin.position.set(0, 0.10, tPosZ - 0.32);
      root.add(vFin);

      // Sleek dorsal fin fillet strake ahead of vertical stabilizer (P-51D, P-47D, Spitfire, Bf 109, Fw 190, Ta 152, Me 410)
      if (id === 'p51' || id === 'p47' || id === 'spitfire' || id === 'bf109' || id === 'fw190' || id === 'ta152' || id === 'me410') {
        const dFin = createVerticalFinMesh(0.46, 1.15, 0.15, 0.95, finMat);
        dFin.position.set(0, 0.16, tPosZ - 1.35);
        root.add(dFin);
      }
    }

    // Taut steel radio antenna wire from dorsal mast to vertical tail fin tip
    if (!spec.dorsalJet) {
      const mastZ = id === 'corsair' ? 2.15 : 1.75;
      const wireStart = new THREE.Vector3(0, 1.32, mastZ);
      const wireEnd = new THREE.Vector3(0, finTopY, tPosZ + 0.18);
      const wireLen = wireStart.distanceTo(wireEnd);
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, wireLen, 4), darkMat);
      wire.position.copy(wireStart).add(wireEnd).multiplyScalar(0.5);
      wire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), wireEnd.clone().sub(wireStart).normalize());
      root.add(wire);
    }

    const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 8), darkMat);
    tailWheel.rotation.z = Math.PI / 2;
    tailWheel.position.set(0, -0.22, tPosZ + 0.20);
    root.add(tailWheel);
  }

  // -------------------------------------------------------------------------
  // 5. HISTORICALLY AUTHENTIC FUSELAGE INSIGNIA, TACTICAL CODES & BANDS
  // -------------------------------------------------------------------------
  const codeMat = getTacticalCodeMaterial(id);
  if (id !== 'p38') {
    for (const s of [-1, 1]) {
      const fMark = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), insigniaMat);
      fMark.rotation.y = s * Math.PI / 2;
      fMark.position.set(s * (fuseScaleX * 0.60), 0.06, 2.15);
      root.add(fMark);

      // Historical squadron / tactical code ahead of or aft of insignia
      const codePlane = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.52), codeMat);
      codePlane.rotation.y = s * Math.PI / 2;
      codePlane.position.set(s * (fuseScaleX * 0.68), 0.08, 1.05);
      root.add(codePlane);
    }
  } else {
    for (const s of [-1, 1]) {
      const codePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.90, 0.45), codeMat);
      codePlane.rotation.y = s * Math.PI / 2;
      codePlane.position.set(s * 0.72, 0.02, -1.65);
      root.add(codePlane);
    }
  }

  if (id === 'spitfire' || id === 'hurricane') {
    // Classic RAF Sky Type S rear fuselage band!
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.35, 0.62, 12), skyBandMat);
    band.rotation.x = Math.PI / 2;
    band.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
    band.position.set(0, 0.02, 3.45);
    root.add(band);
  } else if (id === 'p47') {
    // Authentic D-Day black & white invasion stripes on the Thunderbolt!
    for (let s = 0; s < 3; s++) {
      const rStripe = 0.60 - s * 0.04;
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(rStripe, rStripe - 0.03, 0.30, 12),
        s % 2 === 0 ? whiteMat : darkMat
      );
      band.rotation.x = Math.PI / 2;
      band.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
      band.position.set(0, 0.0, 2.75 + s * 0.32);
      root.add(band);
    }
  } else if (id === 'fw190' || id === 'ta152') {
    // Authentic Luftwaffe Reichsverteidigung (Defense of the Reich) rear tail bands!
    const rB = id === 'ta152' ? 0.42 : 0.40;
    const zB = id === 'ta152' ? 3.85 : 3.25;
    const b1 = new THREE.Mesh(new THREE.CylinderGeometry(rB, rB - 0.02, 0.34, 12), redMat);
    b1.rotation.x = Math.PI / 2; b1.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
    b1.position.set(0, 0.02, zB); root.add(b1);
    const b2 = new THREE.Mesh(new THREE.CylinderGeometry(rB - 0.02, rB - 0.05, 0.32, 12), id === 'ta152' ? yellowMat : whiteMat);
    b2.rotation.x = Math.PI / 2; b2.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
    b2.position.set(0, 0.02, zB + 0.34); root.add(b2);
  } else if (id === 'la7') {
    // Soviet white fuselage tail band
    const wBand = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.36, 0.45, 12), whiteMat);
    wBand.rotation.x = Math.PI / 2; wBand.scale.set(fuseScaleX * 1.03, fuseScaleY * 1.03, 1);
    wBand.position.set(0, 0.02, 3.25); root.add(wBand);
  } else if (id === 'p38') {
    // Blue/white squadron nose tip on P-38L
    const bBand = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.38, 0.65, 12), accentMat);
    bBand.rotation.x = Math.PI / 2; bBand.position.set(0, 0, -3.55); root.add(bBand);
  }

  // Dorsal radio antenna mast
  if (!spec.dorsalJet) {
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.78, 0.09), darkMat);
    mast.position.set(0, 0.96, id === 'p38' ? 1.45 : (id === 'corsair' ? 2.15 : 1.75));
    mast.rotation.x = -0.18;
    root.add(mast);
  }

  // -------------------------------------------------------------------------
  // 6. AIRCRAFT-SPECIFIC CANOPY (Bubble vs Framed Greenhouse) + PILOT
  // -------------------------------------------------------------------------
  const canopy = new THREE.Group();
  const isMe410 = (id === 'me410');
  const isGreenhouse = (id === 'me410' || id === 'zero' || id === 'hurricane' || id === 'bf109');
  const canopyZ = isMe410 ? -0.20
                : id === 'corsair' ? 0.95  // Corsair cockpit sits way aft!
                : id === 'p38' ? -0.55
                : id === 'he162' ? -1.45   // He 162 cockpit sits far forward ahead of dorsal jet!
                : id === 'fw190' || id === 'ta152' ? 0.55
                : 0.15;
  const canopyLen = isMe410 ? 1.65 : (id === 'zero' ? 1.25 : 1.02);
  const canopyW = spec.twinEngine ? 0.48 : (id === 'bf109' ? 0.36 : 0.44);
  const canopyH = id === 'p47' || id === 'p51' ? 0.52 : 0.44;
  const canopyY = id === 'p47' ? 0.88 : (id === 'hurricane' ? 0.72 : 0.58);

  const glassDome = new THREE.Mesh(
    new THREE.SphereGeometry(1, isGreenhouse ? 10 : 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
    glassMat
  );
  glassDome.scale.set(canopyW, canopyH, canopyLen);
  glassDome.position.set(0, canopyY, canopyZ);
  canopy.add(glassDome);

  const sill = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 16), darkMat);
  sill.rotation.x = Math.PI / 2;
  sill.scale.set(canopyW * 1.02, canopyLen * 0.96, 1.0);
  sill.position.set(0, canopyY + 0.02, canopyZ);
  canopy.add(sill);

  const hoopZs = isMe410 ? [-0.85, -0.25, 0.35, 0.90]
               : isGreenhouse ? [-0.45, -0.05, 0.38]
               : [-0.36, 0.16];
  for (const hz of hoopZs) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(canopyW * 0.96, 0.028, 6, 12, Math.PI), darkMat);
    hoop.position.set(0, canopyY + 0.01, canopyZ + hz);
    canopy.add(hoop);
  }

  // Pilot silhouette & armored headrest
  const pilotHead = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), darkMat);
  pilotHead.position.set(0, canopyY + 0.26, canopyZ - (isMe410 ? 0.45 : 0.02));
  canopy.add(pilotHead);
  const pilotBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.24), darkMat);
  pilotBody.position.set(0, canopyY + 0.06, canopyZ - (isMe410 ? 0.45 : 0.02));
  canopy.add(pilotBody);
  const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.09), darkMat);
  headrest.position.set(0, canopyY + 0.20, canopyZ + (isMe410 ? -0.18 : 0.24));
  canopy.add(headrest);

  // Rear gunner silhouette in Me 410 greenhouse canopy!
  if (isMe410) {
    const gunnerHead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), darkMat);
    gunnerHead.position.set(0, canopyY + 0.22, canopyZ + 0.55);
    canopy.add(gunnerHead);
  }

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
    const thumbW = 280, thumbH = 128;
    const tRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    tRenderer.setPixelRatio(1);
    tRenderer.setSize(thumbW, thumbH, false);
    tRenderer.setClearColor(0x000000, 0);

    const tScene = new THREE.Scene();
    tScene.add(new THREE.HemisphereLight(0xdceeff, 0x364034, 1.2));
    const keyLight = new THREE.DirectionalLight(0xfff5dc, 1.65);
    keyLight.position.set(14, 18, -14);
    tScene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x88b6ff, 0.6);
    rimLight.position.set(-14, 8, 12);
    tScene.add(rimLight);

    const tCam = new THREE.PerspectiveCamera(32, thumbW / thumbH, 0.5, 120);
    // Lower heroic 3/4 view showing both wing planform and fuselage profile clearly
    const viewDir = new THREE.Vector3(0.88, 0.38, -0.78).normalize();
    const box = new THREE.Box3();
    const sphere = new THREE.Sphere();

    for (const id of Object.keys(AIRCRAFT_SPECS)) {
      const built = buildAircraftMesh(AIRCRAFT_SPECS[id]);
      tScene.add(built.root);
      box.setFromObject(built.root);
      box.getBoundingSphere(sphere);

      const dist = Math.max(9.0, sphere.radius * 2.05);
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
