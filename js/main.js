'use strict';

/* ============================================================================
   11. MAIN ANIMATION LOOP
   ============================================================================ */
let lastTime = performance.now();
let menuOrbitAngle = 0;

const _lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _lookQuat = new THREE.Quaternion();
let turnLookYaw = 0;
let turnLookPitch = 0;
let headSinkY = 0;

function clearTouchView() {
  return gameActive && playerPlane?.alive && isTouchControlMode()
    && inputOpts.cameraMode === 'cockpit' && inputOpts.clearView;
}

const touchSight = document.getElementById('touch-sight');
function renderView() {
  // Keep incoming fire and rear tracers from filling the chase camera.
  // Use the final camera position, without changing trajectories or hit tests.
  const chase = gameActive && playerPlane?.alive && inputOpts.cameraMode === 'chase';
  for (const {mesh} of projectiles) {
    const scale = chase ? Math.min(1, camera.position.distanceTo(mesh.position) / 32) : 1;
    mesh.scale.set(scale, scale, scale * scale);
  }
  for (const {mesh, scale} of particles) {
    const fade = chase ? THREE.MathUtils.smoothstep(camera.position.distanceTo(mesh.position), 4, 58) : 1;
    mesh.scale.setScalar(scale * fade);
    mesh.visible = fade > 0;
  }
  const clear = clearTouchView();
  if (touchSight.hidden === !!clear) touchSight.hidden = !clear;
  if (!clear) return renderer.render(scene, camera);
  // Hide only for this render, not for physics, crash scenes or the chase camera.
  const mesh = playerPlane.mesh;
  const visible = mesh.visible;
  mesh.visible = false;
  try { renderer.render(scene, camera); }
  finally { mesh.visible = visible; }
}

// Apply a small angular tremor to the cockpit view only, never the airframe.
function cockpitViewRotation(plane, yaw, pitch, now, out) {
  const tremor = THREE.MathUtils.smoothstep(plane.buffet, 0.25, 1) * 0.0025;
  yaw += tremor * 0.55 * Math.sin(now * 0.081);
  pitch += tremor * Math.sin(now * 0.107);
  out.copy(plane.quat);
  if (yaw || pitch) {
    _lookEuler.set(pitch, yaw, 0, 'YXZ');
    out.multiply(_lookQuat.setFromEuler(_lookEuler));
  }
}

// Match the multiplayer physics cadence. Bound catch-up after a suspended tab
// to 15 ticks; never catch up time spent in the hangar or on pause.
const soloStep = 1 / 60;
let soloCredit = 0;
function resetSoloClock() {
  soloCredit = 0;
  lastTime = performance.now();
}

function advanceSolo(elapsed) {
  soloCredit += Math.min(elapsed, 0.25);
  while (soloCredit + 1e-9 >= soloStep && gameActive && !paused && playerPlane.alive) {
    soloCredit -= soloStep;
    stepSolo(soloStep);
  }
}

function stepSolo(dt) {
  readPlayerControls(playerPlane, dt);
  playerPlane.stepPhysics(dt);
  logbook.sample(playerPlane, dt);
  for (let i = 1; i < planes.length; i++) {
    const p = planes[i];
    if (p.dyingMode) p.stepDying(dt);
    else {
      const flying = p.alive;
      updateAI(p, dt); // also handles respawn timers
      if (flying) p.stepPhysics(dt);
    }
  }
  checkAircraftCollisions();
  for (const p of planes) {
    if (p.spec.rearGun && p.alive) updateRearGunner(p, dt);
  }
  updateProjectiles(dt);
  updateParticles(dt);
  updateFlak(dt);
}

function animate(now) {
  requestAnimationFrame(animate);
  const elapsed = Math.max(0, (now - lastTime) / 1000);
  const dt = Math.min(0.05, elapsed);
  // A launch/resume handler may run after this frame's rAF timestamp.
  lastTime = Math.max(lastTime, now);

  pollGamepadGlobal();
  const testFlight = gameMode === 'flight';
  if (testFlight && flight.ready && gameActive && playerPlane?.alive && !logbook.active) {
    logbook.begin(playerPlane, { ranked: isRankedSortie });
  }
  if (testFlight) flight.tick(now, elapsed);
  flightGraphics.frame(now, gameActive && !paused && playerPlane?.alive);
  if (testFlight || !gameActive || paused || !playerPlane?.alive) soloCredit = 0;

  if (gameActive && paused) {
    sound.updateFlight(0, 0, 0, false);
    renderView();
    return;
  }

  if (gameActive && playerPlane && playerPlane.alive) {
    if (testFlight) {
      if (flight.ready) logbook.sample(playerPlane, Math.min(elapsed, 0.25));
      for (let i = 1; i < planes.length; i++) {
        if (planes[i].dyingMode) planes[i].stepDying(dt);
      }
      updateParticles(dt);
      updateFlak(dt);
    } else {
      advanceSolo(elapsed);
    }

    // Animate 3D cockpit stick, throttle quadrant, flaps lever & instruments
    if (playerPlane.cockpit && !clearTouchView()) {
      playerPlane.cockpit.stickPivot.rotation.x = -playerPlane.inPitch * 0.32;
      playerPlane.cockpit.stickPivot.rotation.z = -playerPlane.inRoll * 0.32;
      if (playerPlane.cockpit.throttlePivot) {
        playerPlane.cockpit.throttlePivot.rotation.x = 0.42 - Math.min(1.1, playerPlane.throttle) * 0.82;
      }
      if (playerPlane.cockpit.flapsPivot) {
        playerPlane.cockpit.flapsPivot.rotation.x = playerPlane.flaps ? 0.48 : -0.35;
      }
      updateCockpitInstruments(playerPlane.cockpit, playerPlane);
    }

    // Visual effects run once per rendered frame.
    for (const dish of radarDishes) dish.rotation.y += dt * 1.4;
    updateEasterEggFlags(now * 0.001);

    // Camera placement (Cockpit vs Chase) + Buffet shake
    const shake = (playerPlane.stallAmount > 0.35 ? playerPlane.stallAmount * 0.045 : 0)
                + (playerPlane.fireMG || playerPlane.fireCannon ? 0.012 : 0)
                + (playerPlane.speed > playerPlane.spec.maxSpeed * 1.1 ? 0.025 : 0);
    // Don't consume gameplay randomness at the display refresh rate.
    const sx = Math.sin(now * 0.137) * 0.5 * shake;
    const sy = Math.sin(now * 0.173) * 0.5 * shake;

    if (inputOpts.cameraMode === 'cockpit') {
      resetChaseLook(true);
      if (!keys['AltLeft'] && !keys['AltRight']) cockpitLookTargetYaw = 0;
      const absYaw = Math.abs(cockpitLookTargetYaw);
      let targetPitch = 0;
      if (absYaw <= Math.PI * 0.5) {
        targetPitch = Math.sin(absYaw) * COCKPIT_LOOK_MAX_PITCH;
      } else {
        const backT = Math.min(1, (absYaw - Math.PI * 0.5) / (COCKPIT_LOOK_MAX_YAW - Math.PI * 0.5));
        targetPitch = COCKPIT_LOOK_MAX_PITCH * (1 - 0.45 * backT * backT * (3 - 2 * backT));
      }
      const lookRate = cockpitLookTargetYaw === 0 ? 14 : 11;
      const lookAlpha = Math.min(1, dt * lookRate);
      cockpitLookYaw += (cockpitLookTargetYaw - cockpitLookYaw) * lookAlpha;
      cockpitLookPitch += (targetPitch - cockpitLookPitch) * lookAlpha;
      if (Math.abs(cockpitLookYaw) < 0.001 && cockpitLookTargetYaw === 0) cockpitLookYaw = 0;
      if (Math.abs(cockpitLookPitch) < 0.001 && targetPitch === 0) cockpitLookPitch = 0;

      const leanFrac = Math.min(1, Math.abs(cockpitLookYaw) / (Math.PI * 0.5));
      const { eyeY, eyeZ, halfWidth } = playerPlane.cockpit;
      const leanX = -Math.sign(cockpitLookYaw) * leanFrac * halfWidth * 0.47;

      // Subtle automatic turn-in look & G-load head sink while maneuvering
      let tgtTurnYaw = 0, tgtTurnPitch = 0, tgtSink = 0;
      if (!playerPlane.onGround && cockpitLookTargetYaw === 0) {
        const pull = Math.max(0, playerPlane.angVelP - 0.14);
        const push = Math.max(0, -playerPlane.angVelP - 0.25);
        const rollMag = Math.max(0, Math.abs(playerPlane.angVelR) - 0.25) * Math.sign(playerPlane.angVelR);
        _v3.set(1, 0, 0).applyQuaternion(playerPlane.quat); // _v3.y > 0 = left bank, < 0 = right bank
        const fireDamp = (playerPlane.fireMG || playerPlane.fireCannon) ? 0.25 : 1.0;
        // Keep turn-in look & G-sink subtle so the 3D instrument panel stays visible in hard turns
        tgtTurnPitch = THREE.MathUtils.clamp((pull * 0.06 - push * 0.03) * fireDamp, -0.025, 0.045);
        tgtTurnYaw = THREE.MathUtils.clamp((_v3.y * Math.min(1.2, pull * 1.1) * 0.09 - rollMag * 0.025) * fireDamp, -0.09, 0.09);
        tgtSink = THREE.MathUtils.clamp(-Math.max(0, (playerPlane.gForce || 1) - 1.4) * 0.005, -0.022, 0);
      }
      const turnAlpha = Math.min(1, dt * (tgtTurnYaw === 0 && tgtTurnPitch === 0 ? 7.0 : 5.5));
      turnLookYaw += (tgtTurnYaw - turnLookYaw) * turnAlpha;
      turnLookPitch += (tgtTurnPitch - turnLookPitch) * turnAlpha;
      headSinkY += (tgtSink - headSinkY) * Math.min(1, dt * 8.0);
      if (Math.abs(turnLookYaw) < 0.0005 && tgtTurnYaw === 0) turnLookYaw = 0;
      if (Math.abs(turnLookPitch) < 0.0005 && tgtTurnPitch === 0) turnLookPitch = 0;
      if (Math.abs(headSinkY) < 0.0005 && tgtSink === 0) headSinkY = 0;

      const leanY = (cockpitLookPitch / COCKPIT_LOOK_MAX_PITCH) * 0.06 + headSinkY;
      _v1.set(sx + leanX, eyeY + sy + leanY, eyeZ).applyQuaternion(playerPlane.quat).add(playerPlane.pos);
      camera.position.copy(_v1);
      cockpitViewRotation(playerPlane, cockpitLookYaw + turnLookYaw, cockpitLookPitch + turnLookPitch,
        now, camera.quaternion);
      camera.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    } else {
      resetCockpitLook(true);
      turnLookYaw = 0; turnLookPitch = 0; headSinkY = 0;
      if (!keys['AltLeft'] && !keys['AltRight']) resetChaseLook(false);
      const chaseReturning = chaseLookTargetYaw === 0 && chaseLookTargetPitch === 0;
      const chaseAlpha = Math.min(1, dt * (chaseReturning ? 12 : 11));
      chaseLookYaw += (chaseLookTargetYaw - chaseLookYaw) * chaseAlpha;
      chaseLookPitch += (chaseLookTargetPitch - chaseLookPitch) * chaseAlpha;
      if (Math.abs(chaseLookYaw) < 0.001 && chaseLookTargetYaw === 0) chaseLookYaw = 0;
      if (Math.abs(chaseLookPitch) < 0.001 && chaseLookTargetPitch === 0) chaseLookPitch = 0;

      const orbitActive = chaseLookYaw !== 0 || chaseLookPitch !== 0;
      if (orbitActive) {
        _lookEuler.set(-chaseLookPitch, chaseLookYaw, 0, 'YXZ');
        _lookQuat.setFromEuler(_lookEuler);
        _v1.set(0, 2.4, 14.5).applyQuaternion(_lookQuat);
        _v1.x += sx;
        _v1.y += 0.8 + sy;
        _v1.applyQuaternion(playerPlane.quat).add(playerPlane.pos);
        _v1.y = Math.max(_v1.y, getTerrainHeight(_v1.x, _v1.z) + 1.2);
        _v3.set(0, 1, 0).applyQuaternion(_lookQuat).applyQuaternion(playerPlane.quat);
      } else {
        _v1.set(sx, 3.2 + sy, 14.5).applyQuaternion(playerPlane.quat).add(playerPlane.pos);
        _v3.set(0, 1, 0).applyQuaternion(playerPlane.quat);
      }
      if (camera.position.distanceToSquared(_v1) > 10000) {
        camera.position.copy(_v1);
        camera.up.copy(_v3);
      } else {
        const posRate = orbitActive ? 16 : 12;
        const upRate = orbitActive ? 14 : 10;
        camera.position.lerp(_v1, Math.min(1, dt * posRate));
        camera.up.lerp(_v3, Math.min(1, dt * upRate));
        if (camera.up.lengthSq() < 1e-4) camera.up.copy(_v3);
        else camera.up.normalize();
      }
      const orbitBlend = orbitActive ? Math.min(1, Math.hypot(chaseLookYaw, chaseLookPitch) / 0.35) : 0;
      const lookY = THREE.MathUtils.lerp(1.0, 0.8, orbitBlend);
      const lookZ = THREE.MathUtils.lerp(-8.0, 0.0, orbitBlend);
      _v2.set(0, lookY, lookZ).applyQuaternion(playerPlane.quat).add(playerPlane.pos);
      camera.lookAt(_v2);
    }

    skyDome.position.copy(camera.position);
    const engFactor = (!playerPlane.engineRunning || playerPlane.enginePower === 0) ? 0
      : playerPlane.engineStartTimer > 0 ? Math.max(0, 1 - playerPlane.engineStartTimer / 0.85) : 1;
    sound.updateFlight(playerPlane.effThrottle, playerPlane.speed / playerPlane.spec.maxSpeed,
      playerPlane.stallAmount, true, engFactor, playerPlane.buffet);
    sound.updateNearbyPlanes(playerPlane, planes);
    sound.updateAirfieldSirens(playerPlane, planes, AIRFIELDS, dt);
    updateHUD(dt);
  } else {
    // Cinematic flyover camera in Hangar / Death screen
    resetCockpitLook(true);
    resetChaseLook(true);
    turnLookYaw = 0; turnLookPitch = 0; headSinkY = 0;
    camera.up.set(0, 1, 0);
    menuOrbitAngle += dt * 0.12;
    // The hangar retains the last aircraft, but must not simulate its wreck
    // or resolve outstanding shots after the results screen closes.
    if (playerPlane && !playerPlane.alive && document.getElementById('death-overlay').style.display === 'flex') {
      if (playerPlane.dyingMode) playerPlane.stepDying(dt);
      camera.position.set(
        playerPlane.pos.x + Math.cos(menuOrbitAngle * 3) * 45,
        Math.max(40, playerPlane.pos.y + 25),
        playerPlane.pos.z + Math.sin(menuOrbitAngle * 3) * 45
      );
      camera.lookAt(playerPlane.pos);
      for (let i = 1; i < planes.length; i++) {
        if (planes[i].dyingMode) planes[i].stepDying(dt);
      }
      if (!testFlight) updateProjectiles(dt);
      updateParticles(dt);
    } else {
      camera.position.set(Math.cos(menuOrbitAngle) * 1100, 380, Math.sin(menuOrbitAngle) * 1100);
      camera.lookAt(0, 120, 0);
    }
    skyDome.position.copy(camera.position);
    sound.updateFlight(0, 0, 0, false);
  }

  renderView();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  flightGraphics.resize();
});

requestAnimationFrame(animate);
