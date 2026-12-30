'use strict';
const assert = require('node:assert/strict');

module.exports = async function (evaluate) {
  const intercepts = await evaluate(`([12345, 12346, 12347].map(trial => {
    const random = Math.random;
    const perfNow = performance.now;
    const muted = sound.muted;
    const roster = teamRoster, spawn = spawnPlaneInArena, pilot = assignBattlePilot;
    let seed = trial;
    let simNow = 1000;
    try {
      // Isolate each replay from the previous touch gestures.
      touchStickX = touchStickY = 0;
      touchFireMG = touchFireCannon = false;
      openHangar();
      // Do not inherit input, particles or audio-dependent random draws from
      // the preceding touch-control and combat scenarios.
      for (const key of Object.keys(keys)) delete keys[key];
      for (const particle of particles) scene.remove(particle.mesh);
      particles.length = 0;
      sound.muted = true;
      document.getElementById('opt-control').value = 'touch';
      document.getElementById('opt-mode').value = 'team';
      document.getElementById('opt-runway-start').checked = false;
      document.getElementById('opt-inf-ammo').checked = false;
      document.getElementById('opt-flak').checked = true;
      document.getElementById('opt-friendly-fire').checked = true;
      const aiDiffEl = document.getElementById('opt-ai-diff');
      if (aiDiffEl) aiDiffEl.value = 'veteran';
      const botsEl = document.getElementById('opt-bots');
      if (botsEl) botsEl.value = '6';
      selectedSpecId = 'spitfire';
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
      performance.now = () => simNow;
      // Three.js object creation consumes a cache-dependent number of random
      // values. Keep roster, pilot and spawn draws independent of mesh caches.
      let team = 0;
      teamRoster = (...args) => { seed = trial + team++ * 1000; return roster(...args); };
      assignBattlePilot = p => { seed = trial + p.id * 1237; return pilot(p); };
      spawnPlaneInArena = p => { seed = trial + p.id * 7919; return spawn(p); };
      startArena();
      if (!isTouchControlMode() || !planes.every(p => p.pos.x*p.vel.x + p.pos.z*p.vel.z < 0))
        return 'team air start not facing center';
      // Aircraft rolls its initial break direction after building the mesh.
      // Replay the pre-livery scenarios (8ad0e2c) independently of texture caches.
      const breaks = {
        12345: [-1,  1, -1, -1,  1, -1,  1,  1, 1, -1, -1, -1],
        12346: [ 1, -1,  1,  1,  1, -1,  1, -1, 1,  1, -1,  1],
        12347: [-1, -1,  1,  1, -1,  1, -1, -1, 1,  1, -1, -1]
      }[trial];
      for (const p of planes) p.aiBreakDir = breaks[p.id];
      // Straight flight at 20 Hz. Count actual enemy aircraft rounds, not flak.
      // The 26 km map separates the opposing airfields by up to 9.7 km.
      const hz = 20, dt = 1 / hz, maxSeconds = 75;
      let closest = Infinity;
      for (let i = 0; i < maxSeconds * hz && playerPlane.alive; i++) {
        // Particle/mesh allocation in one tick must not shift all later AI draws.
        seed = (trial + Math.imul(i, 0x9e3779b9)) >>> 0;
        simNow += dt * 1000;
        readPlayerControls(playerPlane, dt);
        playerPlane.stepPhysics(dt);
        for (const ai of planes) {
          if (ai.isPlayer || !ai.alive) continue;
          updateAI(ai, dt);
          ai.stepPhysics(dt);
        }
        for (const b of projectiles) {
          if (b.owner.isFlak || !isHostile(playerPlane, b.owner)) continue;
          closest = Math.min(closest, b.pos.distanceTo(playerPlane.pos));
          if (closest < 500) return { trial, seconds: (i + 1) / hz };
        }
        updateProjectiles(dt);
        updateParticles(dt);
        updateFlak(dt);
      }
      return 'seed ' + trial + ': no enemy rounds within 500 m; closest: ' + Math.round(closest) +
        ' m, elapsed: ' + (simNow - 1000) / 1000 + ' s, alive: ' + playerPlane.alive;
    } finally {
      teamRoster = roster;
      spawnPlaneInArena = spawn;
      assignBattlePilot = pilot;
      sound.muted = muted;
      Math.random = random;
      performance.now = perfNow;
    }
  }))`);
  for (const result of intercepts) assert.ok(result.seconds > 0, 'touch team intercept: ' + result);
  console.log('PASS: touch team air start and nearby NPC gunfire', intercepts);
};
