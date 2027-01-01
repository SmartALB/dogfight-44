'use strict';

/* ============================================================================
   3. THREE.JS SCENE — EUROPEAN FRONT-LINE ARENA
   ============================================================================ */
const canvas = document.getElementById('game-canvas');
// Keep shallow shores distinct from the water even kilometres from the cockpit.
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9ec6e6);
scene.fog = new THREE.FogExp2(0xb6d2e8, 0.000055);

const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.15, 42000);

// Crisp late-90s daylight lighting
const hemiLight = new THREE.HemisphereLight(0xd6ecff, 0x4b5c3a, 1.0);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff4dc, 1.75);
sunLight.position.set(1800, 2100, -1400);
scene.add(sunLight);

// Classic bright-blue daytime Sky Dome with pale horizon band
function createSkyDome() {
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 512; skyCanvas.height = 256;
  const ctx = skyCanvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0,  '#1e5094');
  grad.addColorStop(0.28, '#4e8cc9');
  grad.addColorStop(0.47, '#a5cde8');
  grad.addColorStop(0.52, '#d8e7f0');
  grad.addColorStop(0.58, '#8fa698');
  grad.addColorStop(1.0,  '#3d5238');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  const tex = new THREE.CanvasTexture(skyCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(36000, 28, 18),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  scene.add(mesh);

  const sunCanvas = document.createElement('canvas');
  sunCanvas.width = 128; sunCanvas.height = 128;
  const sctx = sunCanvas.getContext('2d');
  const sg = sctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  sg.addColorStop(0, 'rgba(255,254,235,1)');
  sg.addColorStop(0.28, 'rgba(255,240,195,0.65)');
  sg.addColorStop(1, 'rgba(255,225,160,0)');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 128, 128);
  const sunTex = new THREE.CanvasTexture(sunCanvas);
  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, fog: false, transparent: true, blending: THREE.AdditiveBlending }));
  sunSprite.position.copy(sunLight.position).normalize().multiplyScalar(28000);
  sunSprite.scale.set(3600, 3600, 1);
  scene.add(sunSprite);
  return mesh;
}
const skyDome = createSkyDome();

// Winding Front-Line River separating Allied West & Axis East
function getRiverCenterX(z) {
  return Math.sin(z * 0.00075) * 420 + Math.sin(z * 0.0019) * 140;
}

// Strategic Airfields (Allied West vs Axis East — expanded 26km European front)
const RUNWAY_HALF = 750;
const RUNWAY_START = RUNWAY_HALF - 60;
const AIRFIELDS = [
  { id: 'allied-main', name: 'RAF West',    side: 'allied', x: -3900, z: -400,  y: 26, angle: 0 },
  { id: 'axis-main',   name: 'Flieger Ost', side: 'axis',   x:  3900, z:  400,  y: 26, angle: 0 },
  { id: 'allied-fwd',  name: 'RAF Nord',    side: 'allied', x: -3000, z: -3800, y: 26, angle: Math.PI * 0.25 },
  { id: 'axis-fwd',    name: 'Flieger Süd', side: 'axis',   x:  3000, z:  3800, y: 26, angle: Math.PI * 0.25 }
];

// Distance to a segment: extend the original plateau and tree exclusion
// along the local runway axis without flattening the surrounding valley.
function airfieldDistance(af, x, z) {
  const dx = x - af.x, dz = z - af.z;
  const c = Math.cos(af.angle), s = Math.sin(af.angle);
  // Keep the entire apron plus one terrain triangle (~132 m) on flat ground.
  return Math.hypot(dx*c - dz*s, Math.max(0, Math.abs(dx*s + dz*c) - (RUNWAY_HALF - 130)));
}

// Continuous European Countryside Heightmap (rolling hills, river valley, flat airfields)
function getTerrainHeight(x, z) {
  // Base gentle European rolling hills
  let h = 24
    + Math.sin(x * 0.0011) * Math.cos(z * 0.0011) * 42
    + Math.sin((x * 0.0023) + (z * 0.0017)) * 24
    + Math.cos((x * 0.0041) - (z * 0.0036)) * 10;

  // Higher ridges near outer borders (expanded 26km valley arena feel)
  const edgeDist = Math.hypot(x, z);
  if (edgeDist > 9200) {
    h += Math.min(520, ((edgeDist - 9200) / 3600) ** 1.5 * 360);
  }

  // Carve winding front-line river valley
  const riverX = getRiverCenterX(z);
  const dRiver = Math.abs(x - riverX);
  if (dRiver < 240) {
    const t = Math.max(0, (dRiver - 85) / 155);
    const smooth = t * t * (3 - 2 * t);
    h = -10 * (1 - smooth) + h * smooth;
  }

  // Flatten airfield plateaus (wide enough for 72m runway + 120m turnaround pads)
  for (let i = 0; i < AIRFIELDS.length; i++) {
    const af = AIRFIELDS[i];
    const d = airfieldDistance(af, x, z);
    if (d < 440) {
      const t = Math.max(0, (d - 310) / 130);
      const smooth = t * t * (3 - 2 * t);
      h = af.y * (1 - smooth) + h * smooth;
    }
  }
  return h;
}

// Returns the AIRFIELDS entry if (x, z) is on a runway or turnaround pad, else null
function getAirfieldAt(x, z) {
  for (let i = 0; i < AIRFIELDS.length; i++) {
    const af = AIRFIELDS[i];
    const dx = x - af.x;
    const dz = z - af.z;
    if (dx * dx + dz * dz > (RUNWAY_HALF + 60) ** 2) continue;
    const cosA = Math.cos(af.angle);
    const sinA = Math.sin(af.angle);
    const lx = dx * cosA - dz * sinA;
    const lz = dx * sinA + dz * cosA;
    // Wide 72m runway (+ grassy shoulders) & 120m turnaround pads at both ends
    if (Math.abs(lx) <= 66 && Math.abs(lz) <= RUNWAY_HALF + 25) return af;
  }
  return null;
}

// Retro Late-90s Patchwork Agricultural Countryside Texture
function createPatchworkTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  const palette = [
    '#55733b', '#496634', '#667f42', '#7a8546',
    '#8c824c', '#6e6540', '#425e31', '#5f7841',
    '#7c6c48', '#4f6d3a'
  ];

  // Deterministic pseudo-random patchwork grid (classic retro flight-sim countryside look)
  let seed = 1337;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  ctx.fillStyle = '#4e6b37';
  ctx.fillRect(0, 0, 512, 512);

  const cell = 64;
  for (let gx = 0; gx < 512; gx += cell) {
    for (let gy = 0; gy < 512; gy += cell) {
      const w = (rand() > 0.6 && gx + cell * 2 <= 512) ? cell * 2 : cell;
      const h = (rand() > 0.6 && gy + cell * 2 <= 512) ? cell * 2 : cell;
      ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
      ctx.fillRect(gx, gy, w, h);

      // Subtle crop plow stripes inside each field
      ctx.fillStyle = 'rgba(0,0,0,0.06)';
      const horiz = rand() > 0.5;
      for (let s = 4; s < (horiz ? h : w); s += 8) {
        if (horiz) ctx.fillRect(gx, gy + s, w, 2);
        else ctx.fillRect(gx + s, gy, 2, h);
      }

      // Dark hedgerow border
      ctx.strokeStyle = 'rgba(28, 42, 20, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(gx + 1, gy + 1, w - 2, h - 2);
    }
  }

  // Country dirt road lines
  ctx.strokeStyle = 'rgba(165, 148, 112, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 192); ctx.lineTo(512, 192);
  ctx.moveTo(320, 0); ctx.lineTo(320, 512);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(75, 75);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Only asphalt belongs in the mipmapped texture.
function createRunwayTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = RUNWAY_HALF * 2;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3c4044';
  ctx.fillRect(0, 0, 128, c.height);
  // Subtle concrete wear
  for (let i = 0; i < c.height * 0.8; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(Math.random() * 128, Math.random() * c.height, 12, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, Math.min(16, renderer.capabilities.getMaxAnisotropy()));
  return tex;
}

// Batch the paint into one shared mesh geometry, independent of asphalt LOD.
function createRunwayMarkings() {
  const vertices = [];
  function stripe(x, z, width, length) {
    const l = x - width / 2, r = x + width / 2;
    const a = z - length / 2, b = z + length / 2;
    vertices.push(l,0,a, l,0,b, r,0,b, l,0,a, r,0,b, r,0,a);
  }
  // Match the former 128-pixel layout across the 72 m strip.
  const unit = 72 / 128;
  for (const sign of [-1, 1]) {
    stripe(sign * 56.5 * unit, 0, 3 * unit, RUNWAY_HALF * 2);
    for (let i = -3; i <= 3; i++) {
      stripe(i * 14 * unit, sign * (RUNWAY_HALF - 26), 8 * unit, 28);
    }
  }
  for (let z = 58 - RUNWAY_HALF; z + 18 <= RUNWAY_HALF - 58; z += 34) {
    stripe(0, z + 9, 6 * unit, 18);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const radarDishes = [];
const easterEggFlags = [];
const FLAK_MAX_HP = 640;
const flakBatteries = [];

function resetFlakBattery(fb) {
  fb.hp = fb.maxHp;
  fb.alive = true;
  fb.respawnTimer = 0;
  fb.burnTime = 0;
  fb.smokeTimer = 0;
  fb.cooldown = 1.0 + Math.random() * 2.4;
  fb.lightCd = 0.5 + Math.random() * 0.9;
  fb.burstLeft = 0;
  fb.alertTimer = 0;
  fb.turretGroup.visible = true;
  fb.craterMesh.visible = false;
}

function resetFlakBatteries() {
  for (const fb of flakBatteries) resetFlakBattery(fb);
}

// Split only triangles crossed by the shoreline. Both surfaces use the exact
// same edge vertices; there is no lake bed competing for depth with the water.
function splitShoreline(geo) {
  const { position, uv, color } = geo.attributes;
  const points = Array.from(position.array), uvs = Array.from(uv.array), colors = Array.from(color.array);
  const land = [], water = [], edges = new Map();
  for (let i = 0; i < position.count; i++) points[3 * i + 1] = Math.max(0, position.getY(i));

  function shore(a, b) {
    if (position.getY(a) === 0) return a;
    if (position.getY(b) === 0) return b;
    const key = Math.min(a, b) * position.count + Math.max(a, b);
    if (edges.has(key)) return edges.get(key);
    const index = points.length / 3;
    const t = position.getY(a) / (position.getY(a) - position.getY(b));
    const mix = (x, y) => x + (y - x) * t;
    points.push(mix(position.getX(a), position.getX(b)), 0, mix(position.getZ(a), position.getZ(b)));
    uvs.push(mix(uv.getX(a), uv.getX(b)), mix(uv.getY(a), uv.getY(b)));
    colors.push(mix(color.getX(a), color.getX(b)), mix(color.getY(a), color.getY(b)), mix(color.getZ(a), color.getZ(b)));
    edges.set(key, index);
    return index;
  }

  const idx = geo.index.array;
  for (let i = 0; i < idx.length; i += 3) {
    let a = idx[i], b = idx[i + 1], c = idx[i + 2];
    const wetA = position.getY(a) < 0, wetB = position.getY(b) < 0, wetC = position.getY(c) < 0;
    if (wetA === wetB && wetB === wetC) {
      (wetA ? water : land).push(a, b, c);
      continue;
    }
    // Rotate so a is the lone vertex on its side, preserving winding.
    if (wetA === wetB) [a, b, c] = [c, a, b];
    else if (wetA === wetC) [a, b, c] = [b, c, a];
    const ab = shore(a, b), ac = shore(a, c);
    const wet = position.getY(a) < 0;
    (wet ? water : land).push(a, ab, ac);
    (wet ? land : water).push(ab, b, c, ab, c, ac);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(land.concat(water));
  geo.addGroup(0, land.length, 0);
  geo.addGroup(land.length, water.length, 1);
}

// Keep the rendered puff centres and radii for optical contact checks.
const sightClouds = [];
function createWorld() {
  sightClouds.length = 0;
  // Continuous Patchwork Terrain Mesh (26.0 km × 26.0 km)
  const size = 26000;
  const segs = 280;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [];
  const cValley = new THREE.Color(0xc8d4b8);
  const cHill = new THREE.Color(0xaab89c);
  const cRidge = new THREE.Color(0x9ea398);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = getTerrainHeight(x, z);
    pos.setY(i, h);
    if (h < 70) tmp.copy(cValley);
    else if (h < 150) tmp.copy(cValley).lerp(cHill, (h - 70) / 80);
    else tmp.copy(cHill).lerp(cRidge, Math.min(1, (h - 150) / 110));
    colors.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  splitShoreline(geo);
  // PlaneGeometry's original normal buffer is too short for the new shore vertices.
  geo.deleteAttribute('normal');
  geo.computeVertexNormals();

  const landMat = new THREE.MeshStandardMaterial({
    map: createPatchworkTexture(),
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.02
  });
  // Fade out dark field borders at the waterline, independent of grid spacing.
  landMat.onBeforeCompile = shader => {
    shader.uniforms.bankColor = { value: new THREE.Color(0xa6a374) };
    shader.vertexShader = 'varying float bankHeight;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nbankHeight = position.y;'
    );
    shader.fragmentShader = 'varying float bankHeight;\nuniform vec3 bankColor;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(bankColor, diffuseColor.rgb, smoothstep(0.0, 2.5, bankHeight));`
    );
  };
  const terrain = new THREE.Mesh(geo, [landMat, new THREE.MeshBasicMaterial({ color: 0x32688a })]);
  terrain.name = 'terrain';
  scene.add(terrain);

  // Build Classic WWII Airfields (Runways, Quonset Hangars, Control Towers, Fuel Tanks)
  const rwTex = createRunwayTexture();
  const rwMat = new THREE.MeshStandardMaterial({ map: rwTex, roughness: 0.9 });
  const paintGeometry = createRunwayMarkings();
  const paintMaterial = new THREE.MeshStandardMaterial({ color: 0xd8dcd6, roughness: 0.9 });
  const hangarMat = new THREE.MeshStandardMaterial({ color: 0x5c6058, roughness: 0.85 });
  const towerMat = new THREE.MeshStandardMaterial({ color: 0xb8b29c, roughness: 0.8 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x6ea6c8, roughness: 0.2, metalness: 0.3 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0xd0cec4, roughness: 0.7 });

  const apronMat = new THREE.MeshStandardMaterial({ color: 0x45494d, roughness: 0.92 });
  for (const af of AIRFIELDS) {
    const g = new THREE.Group();
    g.position.set(af.x, af.y, af.z);
    g.rotation.y = af.angle;

    const rw = new THREE.Mesh(new THREE.BoxGeometry(72, 1.2, RUNWAY_HALF * 2), rwMat);
    rw.position.y = 0.6;
    g.add(rw);
    const paint = new THREE.Mesh(paintGeometry, paintMaterial);
    paint.name = 'runway-markings';
    paint.position.y = 1.22; // 2 cm above the surface to prevent depth flicker.
    g.add(paint);

    // Wide Turnaround Apron Pads (120m × 80m) at both ends of the runway
    for (const endZ of [25 - RUNWAY_HALF, RUNWAY_HALF - 25]) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(120, 1.1, 80), apronMat);
      pad.position.set(0, 0.55, endZ);
      g.add(pad);
    }

    // Arched Quonset Hangars (3 along east apron, clear of wide runway)
    for (let k = -1; k <= 1; k++) {
      const hg = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 40, 10, 1, false, 0, Math.PI), hangarMat);
      hg.rotation.z = Math.PI / 2;
      hg.rotation.y = Math.PI / 2;
      hg.position.set(84, 0.5, k * 82);
      g.add(hg);
    }

    // Control Tower + Rotating Radar Dish
    const tower = new THREE.Mesh(new THREE.BoxGeometry(11, 22, 11), towerMat);
    tower.position.set(-76, 11, -38);
    g.add(tower);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(13, 6, 13), glassMat);
    cab.position.set(-76, 24, -38);
    g.add(cab);
    const dish = new THREE.Mesh(new THREE.BoxGeometry(9, 3.5, 1.2), tankMat);
    dish.position.set(-76, 30, -38);
    g.add(dish);
    radarDishes.push(dish);

    // Fuel Tanks
    for (let t = 0; t < 3; t++) {
      const tk = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 10, 10), tankMat);
      tk.position.set(-82, 5, 42 + t * 20);
      g.add(tk);
    }

    // Faction Beacon Marker (subtle blue/red painted roof stripe for quick recognition)
    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.8, 16),
      new THREE.MeshBasicMaterial({ color: af.side === 'allied' ? 0xf2c938 : 0xb030d8 })
    );
    flag.position.set(-76, 27.6, -38);
    g.add(flag);

    // 4 Destructible 3D AA Flak Emplacements guarding each airfield
    const sandbagMat = new THREE.MeshStandardMaterial({ color: 0x7c745b, roughness: 0.95 });
    const gunMat = new THREE.MeshStandardMaterial({
      color: af.side === 'allied' ? 0x465242 : 0x52565c,
      roughness: 0.65,
      metalness: 0.35
    });
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x2d3034, roughness: 0.5, metalness: 0.55 });
    const craterMat = new THREE.MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.98 });

    const flakOffsets = [
      { lx: -116, lz: -235 },
      { lx:  118, lz: -235 },
      { lx: -116, lz:  235 },
      { lx:  118, lz:  235 }
    ];
    const cosA = Math.cos(af.angle);
    const sinA = Math.sin(af.angle);

    for (let fIdx = 0; fIdx < flakOffsets.length; fIdx++) {
      const fo = flakOffsets[fIdx];
      // World coordinates of emplacement (accounting for airfield Y rotation)
      const wx = af.x + fo.lx * cosA + fo.lz * sinA;
      const wz = af.z - fo.lx * sinA + fo.lz * cosA;
      const wy = getTerrainHeight(wx, wz);

      const fg = new THREE.Group();
      fg.position.set(wx, wy, wz);

      // Octagonal sandbag parapet ring
      const parapet = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 8.2, 2.2, 8, 1, true), sandbagMat);
      parapet.position.y = 1.1;
      fg.add(parapet);
      const basePad = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.0, 0.5, 8), sandbagMat);
      basePad.position.y = 0.25;
      fg.add(basePad);

      // Rotating turret + gun shield
      const turretGroup = new THREE.Group();
      turretGroup.position.y = 1.6;
      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 2.0, 8), gunMat);
      pedestal.position.y = 1.0;
      turretGroup.add(pedestal);
      const shield = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.6, 0.45), gunMat);
      shield.position.set(0, 2.3, -1.3);
      turretGroup.add(shield);

      // Elevating barrel assembly (-Z forward)
      const barrelGroup = new THREE.Group();
      barrelGroup.position.set(0, 2.5, -0.4);
      const breech = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 2.2), barrelMat);
      breech.position.set(0, 0, 0.4);
      barrelGroup.add(breech);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 8.2, 8), barrelMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0, -4.4);
      barrelGroup.add(barrel);
      barrelGroup.rotation.x = 0.45; // default elevated rest pose
      turretGroup.add(barrelGroup);
      fg.add(turretGroup);

      // Scorched crater shown when destroyed
      const craterMesh = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 7.4, 0.9, 10), craterMat);
      craterMesh.position.y = 0.45;
      craterMesh.visible = false;
      fg.add(craterMesh);

      scene.add(fg);
      flakBatteries.push({
        id: `${af.id}-flak-${fIdx}`,
        airfieldId: af.id,
        airfieldName: af.name,
        side: af.side,
        pos: new THREE.Vector3(wx, wy + 3.2, wz),
        basePos: new THREE.Vector3(wx, wy, wz),
        group: fg,
        turretGroup,
        barrelGroup,
        craterMesh,
        hp: FLAK_MAX_HP,
        maxHp: FLAK_MAX_HP,
        alive: true,
        respawnTimer: 0,
        alertTimer: 0,
        cooldown: 1.0 + Math.random() * 2.4,
        lightCd: 0.5 + Math.random() * 0.9,
        burstLeft: 0,
        smokeTimer: 0,
        burnTime: 0
      });
    }

    scene.add(g);
  }

  // Steel-Truss Bridges across the Front-Line River
  const bridgeMat = new THREE.MeshStandardMaterial({ color: 0x4b4f54, roughness: 0.7, metalness: 0.35 });
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x56544e, roughness: 0.95 });
  for (const bz of [-7800, -5600, -3600, -1800, 0, 1800, 3600, 5600, 7800]) {
    const bx = getRiverCenterX(bz);
    // Span both banks, omitting crossings where the river opens into a lake.
    function bank(dir) {
      for (let d = 60; d <= 340; d += 5) {
        const x = bx + dir * d;
        if (groundAt(x, bz - 9) >= 7 && groundAt(x, bz + 9) >= 7) return x;
      }
    }
    const left = bank(-1), right = bank(1);
    if (left === undefined || right === undefined) continue;
    const span = right - left;
    const bg = new THREE.Group();
    bg.position.set((left + right) / 2, 7, bz);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(span, 2.5, 18), roadMat);
    deck.name = 'bridge-deck';
    bg.add(deck);
    for (const s of [-8.5, 8.5]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(span, 8, 1.5), bridgeMat);
      rail.position.set(0, 5, s);
      bg.add(rail);
    }
    for (const px of [-span / 4, 0, span / 4]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(8, 22, 16), bridgeMat);
      pier.position.set(px, -10, 0);
      bg.add(pier);
    }
    scene.add(bg);
  }

  // Scattered European Villages (Pitched-roof houses + church steeple)
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8d0be, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x8e4232, roughness: 0.85 });
  // Sample the rendered PlaneGeometry triangles, not the hills between grid points.
  function groundAt(x, z) {
    const u = (x / size + 0.5) * segs, v = (z / size + 0.5) * segs;
    const col = Math.floor(u), row = Math.floor(v);
    const dx = u - col, dz = v - row;
    const i = row * (segs + 1) + col;
    const right = pos.getY(i + 1), below = pos.getY(i + segs + 1);
    if (dx + dz <= 1) return pos.getY(i) * (1 - dx - dz) + right * dx + below * dz;
    return pos.getY(i + segs + 2) * (dx + dz - 1) + right * (1 - dz) + below * (1 - dx);
  }
  // Leave dry ground for the outer houses (60 m radius) and their foundations.
  const villages = [
    { x: -1040, z: -1120 }, { x: 900, z: 760 }, { x: -680, z: 1530 },
    { x: 640, z: -620 }, { x: -240, z: 1250 }, { x: 970, z: -1050 },
    { x: -2200, z: 2800 }, { x: 2500, z: -2650 }, { x: -5600, z: -2400 },
    { x: 5210, z: 2510 }, { x: -2550, z: -6480 }, { x: 1600, z: 6200 }
  ];
  for (const v of villages) {
    const vy = groundAt(v.x, v.z);
    // Church spire
    const spire = new THREE.Mesh(new THREE.ConeGeometry(4.5, 22, 4), roofMat);
    spire.position.set(v.x, vy + 24, v.z);
    scene.add(spire);
    const church = new THREE.Mesh(new THREE.BoxGeometry(10, 18, 16), wallMat);
    church.name = 'village-building';
    church.position.set(v.x, vy + 7, v.z);
    scene.add(church);
    for (let h = 0; h < 9; h++) {
      const ang = (h / 9) * Math.PI * 2;
      const dist = 24 + (h % 3) * 18;
      const hx = v.x + Math.cos(ang) * dist;
      const hz = v.z + Math.sin(ang) * dist;
      const hy = groundAt(hx, hz);
      const box = new THREE.Mesh(new THREE.BoxGeometry(11, 10, 14), wallMat);
      box.name = 'village-building';
      box.position.set(hx, hy + 3, hz);
      box.rotation.y = ang;
      scene.add(box);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(10, 5.5, 4), roofMat);
      roof.position.set(hx, hy + 10.5, hz);
      roof.rotation.y = ang + Math.PI / 4;
      scene.add(roof);
    }
  }

  // Instanced Low-Poly Forest Clusters (high FPS, classic sim look)
  const treeCount = 1400;
  const treeGeo = new THREE.ConeGeometry(8.5, 24, 6);
  const treeMat = new THREE.MeshLambertMaterial({ color: 0x2c4b27 });
  const trees = new THREE.InstancedMesh(treeGeo, treeMat, treeCount);
  const dummy = new THREE.Object3D();
  let placed = 0;
  let attempts = 0;
  while (placed < treeCount && attempts < 6000) {
    attempts++;
    const tx = (Math.random() - 0.5) * 20000;
    const tz = (Math.random() - 0.5) * 20000;
    const th = getTerrainHeight(tx, tz);
    if (th < 8) continue;
    // Keep clear of airfields
    let nearAF = false;
    for (const af of AIRFIELDS) if (airfieldDistance(af, tx, tz) < 430) nearAF = true;
    if (nearAF) continue;
    const sc = 0.75 + Math.random() * 0.9;
    dummy.position.set(tx, th + 10 * sc, tz);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trees.setMatrixAt(placed++, dummy.matrix);
  }
  trees.count = placed;
  trees.instanceMatrix.needsUpdate = true;
  scene.add(trees);

  // Two-Layer Cloud Deck: Low/Mid Stratocumulus (1200–2200m) + High Altitude Layer (4200–6800m)
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xf6f9fc, transparent: true, opacity: 0.84 });
  const highCloudMat = new THREE.MeshLambertMaterial({ color: 0xf8fbff, transparent: true, opacity: 0.52 });
  const cloudGeo = new THREE.DodecahedronGeometry(1, 1);
  for (let i = 0; i < 96; i++) {
    const g = new THREE.Group();
    const angle = Math.random() * Math.PI * 2;
    const rad = 300 + Math.random() * 10800;
    const alt = 1200 + Math.random() * 1000;
    g.position.set(Math.cos(angle) * rad, alt, Math.sin(angle) * rad);
    const puffs = 3 + Math.floor(Math.random() * 4);
    for (let p = 0; p < puffs; p++) {
      const m = new THREE.Mesh(cloudGeo, cloudMat);
      m.scale.set(90 + Math.random() * 110, 24 + Math.random() * 24, 75 + Math.random() * 95);
      m.position.set((Math.random() - 0.5) * 170, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 140);
      sightClouds.push({ centre: g.position.clone().add(m.position), radius: m.scale, range: 450 });
      g.add(m);
    }
    scene.add(g);
  }
  for (let i = 0; i < 48; i++) {
    const g = new THREE.Group();
    const angle = Math.random() * Math.PI * 2;
    const rad = 400 + Math.random() * 11200;
    const alt = 4200 + Math.random() * 2600;
    g.position.set(Math.cos(angle) * rad, alt, Math.sin(angle) * rad);
    const puffs = 2 + Math.floor(Math.random() * 3);
    for (let p = 0; p < puffs; p++) {
      const m = new THREE.Mesh(cloudGeo, highCloudMat);
      m.scale.set(180 + Math.random() * 160, 14 + Math.random() * 12, 130 + Math.random() * 120);
      m.position.set((Math.random() - 0.5) * 240, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 200);
      sightClouds.push({ centre: g.position.clone().add(m.position), radius: m.scale, range: 900 });
      g.add(m);
    }
    scene.add(g);
  }

  createEasterEggFlags();
}

function createEasterEggFlagTexture(kind) {
  const w = 256, h = 160;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  if (kind === 'bitcoin') {
    ctx.fillStyle = '#F7931A';
    ctx.fillRect(0, 0, w, h);

    // Subtle concentric emblem ring
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Tilted iconic Bitcoin ₿ symbol (explicit strokes for font-independent crispness)
    ctx.rotate(0.24);
    ctx.fillStyle = '#FFFFFF';
    // Double vertical bars extending above & below the B
    ctx.fillRect(-13, -42, 7.5, 84);
    ctx.fillRect(3.5, -42, 7.5, 84);
    // Bold B body
    ctx.font = '900 76px "Arial Black", "Helvetica Neue", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('B', 2, 3);
    ctx.restore();
  } else if (kind === 'nostr') {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#8E30EB');
    grad.addColorStop(1, '#581C87');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle circular crest
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Stylized white Nostr ostrich silhouette
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Oval body
    ctx.beginPath();
    ctx.ellipse(-6, 12, 26, 17, -0.18, 0, Math.PI * 2);
    ctx.fill();

    // Tail plume
    ctx.beginPath();
    ctx.moveTo(-28, 6);
    ctx.quadraticCurveTo(-44, -4, -38, 14);
    ctx.quadraticCurveTo(-34, 22, -24, 18);
    ctx.closePath();
    ctx.fill();

    // S-curved neck
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(12, 6);
    ctx.bezierCurveTo(22, -8, 6, -24, 18, -34);
    ctx.stroke();

    // Head
    ctx.beginPath();
    ctx.arc(21, -35, 9, 0, Math.PI * 2);
    ctx.fill();

    // Beak pointing right
    ctx.beginPath();
    ctx.moveTo(28, -37);
    ctx.lineTo(42, -33);
    ctx.lineTo(28, -30);
    ctx.closePath();
    ctx.fill();

    // Eye (purple cutout)
    ctx.fillStyle = '#6B21A8';
    ctx.beginPath();
    ctx.arc(23, -36, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Legs
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-10, 26); ctx.lineTo(-14, 46); ctx.lineTo(-7, 46);
    ctx.moveTo(4, 25);   ctx.lineTo(10, 46);  ctx.lineTo(18, 46);
    ctx.stroke();
    ctx.restore();
  } else if (kind === 'madeira') {
    // Official vertical triband: Royal Blue / Golden Yellow / Royal Blue
    const third = w / 3;
    ctx.fillStyle = '#003DA5';
    ctx.fillRect(0, 0, Math.ceil(third), h);
    ctx.fillRect(Math.floor(third * 2), 0, Math.ceil(third), h);
    ctx.fillStyle = '#FFD100';
    ctx.fillRect(Math.floor(third), 0, Math.ceil(third), h);

    // Cross of the Order of Christ (red cross pattée with inner white Greek cross)
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.fillStyle = '#D81E05';
    const outerR = 36, outerW = 16, innerW = 8;
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate(i * Math.PI * 0.5);
      ctx.beginPath();
      ctx.moveTo(-innerW, -innerW);
      ctx.lineTo(-outerW, -outerR);
      ctx.lineTo(outerW, -outerR);
      ctx.lineTo(innerW, -innerW);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.fillRect(-innerW, -innerW, innerW * 2, innerW * 2);

    // Inner white cross
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-26, -4.5, 52, 9);
    ctx.fillRect(-4.5, -26, 9, 52);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createEasterEggFlags() {
  const specs = [
    { id: 'bitcoin', x: -5800, z:  4600, yaw:  0.6, phase: 0.0 },
    { id: 'nostr',   x:  5400, z: -4200, yaw: -0.9, phase: 2.1 },
    { id: 'madeira', x: -1800, z: -6800, yaw:  1.4, phase: 4.2 }
  ];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xdce2e8, roughness: 0.35, metalness: 0.7 });
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x7b786e, roughness: 0.92 });
  const finialMat = new THREE.MeshStandardMaterial({ color: 0xe6be54, roughness: 0.3, metalness: 0.75 });
  const flagW = 24, flagH = 15;

  for (const s of specs) {
    const y = getTerrainHeight(s.x, s.z);
    const group = new THREE.Group();
    group.position.set(s.x, y, s.z);
    group.rotation.y = s.yaw;

    // Stone base plinth
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 4.0, 2.4, 8), plinthMat);
    plinth.position.y = 1.2;
    group.add(plinth);

    // Tall flagpole + gold finial
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.72, 42, 8), poleMat);
    pole.position.y = 22.2;
    group.add(pole);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(1.15, 8, 8), finialMat);
    finial.position.y = 43.6;
    group.add(finial);

    // Subdivided flag cloth anchored at x = 0 (attached to pole)
    const geo = new THREE.PlaneGeometry(flagW, flagH, 10, 4);
    geo.translate(flagW * 0.5 + 0.5, 0, 0);
    const cloth = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        map: createEasterEggFlagTexture(s.id),
        side: THREE.DoubleSide,
        roughness: 0.72,
        metalness: 0.04
      })
    );
    cloth.position.y = 35.0;
    group.add(cloth);

    scene.add(group);
    easterEggFlags.push({ id: s.id, x: s.x, y, z: s.z, geo, width: flagW, phase: s.phase });
  }
}

function updateEasterEggFlags(t) {
  for (let f = 0; f < easterEggFlags.length; f++) {
    const flag = easterEggFlags[f];
    const pos = flag.geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const u = Math.max(0, (x - 0.5) / flag.width);
      const wave = Math.sin(u * 5.2 - t * 4.2 + flag.phase) * 1.45 * u
                 + Math.sin(u * 9.0 - t * 6.5 + y * 0.18 + flag.phase) * 0.35 * u;
      pos.setZ(i, wave);
    }
    pos.needsUpdate = true;
  }
}
createWorld();
