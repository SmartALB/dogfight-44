'use strict';

/* ============================================================================
   8. INPUT HANDLING (Keyboard / Mouse-Joystick / Mouse-Aim)
   ============================================================================ */
const keys = {};
const inputOpts = {
  controlMode: 'keyboard', // 'keyboard' | 'mousejoy' | 'mouseaim'
  invertPitch: true,
  showMarkers: true,
  infiniteAmmo: false,
  cameraMode: 'cockpit' // 'cockpit' | 'chase'
};
const CTRL_LABELS = { keyboard: 'Tastatur', mousejoy: 'Maus-Stick', mouseaim: 'Mouse-Aim' };
let mjX = 0, mjY = 0;           // -1..1 virtual stick deflection
let mouseNdcX = 0, mouseNdcY = 0; // -1..1 screen NDC for Mouse-Aim
let mousePxX = window.innerWidth * 0.5, mousePxY = window.innerHeight * 0.5;
let mouseDownL = false, mouseDownR = false;
let smoothPitch = 0, smoothRoll = 0, smoothYaw = 0;
let gameActive = false;
let paused = false;

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (gameActive && (e.code === 'KeyP' || e.code === 'Pause' || e.code === 'Escape')) {
    e.preventDefault();
    togglePause();
    return;
  }
  if (!gameActive || paused) {
    if (!gameActive && e.code === 'Enter' && document.getElementById('death-overlay').style.display === 'flex') {
      if (matchEnded) startArena();
      else respawnPlayer();
    }
    return;
  }
  if (e.code === 'Tab') { e.preventDefault(); if (playerPlane) playerPlane.wep = !playerPlane.wep; }
  if (e.code === 'KeyG' && playerPlane) { playerPlane.flaps = !playerPlane.flaps; }
  if (e.code === 'KeyC') {
    inputOpts.cameraMode = inputOpts.cameraMode === 'cockpit' ? 'chase' : 'cockpit';
    updateCameraVisibility();
  }
  if (e.code === 'KeyM') {
    const order = ['keyboard', 'mousejoy', 'mouseaim'];
    const idx = order.indexOf(inputOpts.controlMode);
    inputOpts.controlMode = order[(idx + 1) % order.length];
    document.getElementById('opt-control').value = inputOpts.controlMode;
    mjX = 0; mjY = 0;
    updateMouseJoyVisibility();
  }
  if (e.code === 'KeyT') {
    lockClosestTargetToCrosshair();
  }
  if (e.code === 'KeyH') {
    inputOpts.showMarkers = !inputOpts.showMarkers;
    document.getElementById('markers-layer').style.display = inputOpts.showMarkers ? 'block' : 'none';
    document.getElementById('lead-svg').style.display = inputOpts.showMarkers ? 'block' : 'none';
  }
  if (e.code === 'KeyU') {
    sound.setMuted(!sound.muted);
  }
});

window.addEventListener('keyup', (e) => { keys[e.code] = false; });

canvas.addEventListener('mousemove', (e) => {
  mousePxX = e.clientX;
  mousePxY = e.clientY;
  mouseNdcX = (e.clientX / window.innerWidth) * 2 - 1;
  mouseNdcY = -(e.clientY / window.innerHeight) * 2 + 1;
  if (!gameActive || inputOpts.controlMode !== 'mousejoy') return;
  const cx = window.innerWidth * 0.5;
  const cy = window.innerHeight * 0.5;
  const radius = 150;
  mjX = Math.max(-1, Math.min(1, (e.clientX - cx) / radius));
  mjY = Math.max(-1, Math.min(1, (e.clientY - cy) / radius));
});

canvas.addEventListener('mousedown', (e) => {
  if (!gameActive || paused) return;
  if (e.button === 1) { e.preventDefault(); lockClosestTargetToCrosshair(); return; }
  if (inputOpts.controlMode === 'keyboard') return;
  sound.init();
  if (e.button === 0) mouseDownL = true;
  if (e.button === 2) mouseDownR = true;
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouseDownL = false;
  if (e.button === 2) mouseDownR = false;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('wheel', (e) => {
  if (!gameActive || paused || !playerPlane || !playerPlane.alive) return;
  e.preventDefault();
  if (e.deltaY < 0) {
    if (playerPlane.throttle >= 0.995) {
      playerPlane.throttle = 1.0;
      playerPlane.wep = true;
    } else {
      playerPlane.throttle = Math.min(1, playerPlane.throttle + 0.05);
      playerPlane.wep = false;
    }
  } else if (e.deltaY > 0) {
    if (playerPlane.wep) {
      playerPlane.wep = false;
      playerPlane.throttle = 1.0;
    } else {
      playerPlane.throttle = Math.max(0, playerPlane.throttle - 0.05);
    }
  }
}, { passive: false });

const _aimRay = new THREE.Vector3();

function readPlayerControls(p, dt) {
  let targetPitch = 0, targetRoll = 0, targetYaw = 0;

  // Keyboard flight controls (always active and override mouse when pressed)
  const kPitchUp = keys['KeyS'] || keys['ArrowDown'];
  const kPitchDn = keys['KeyW'] || keys['ArrowUp'];
  if (inputOpts.invertPitch) {
    if (kPitchUp) targetPitch += 1;
    if (kPitchDn) targetPitch -= 1;
  } else {
    if (kPitchDn) targetPitch += 1;
    if (kPitchUp) targetPitch -= 1;
  }
  if (keys['KeyD'] || keys['ArrowRight']) targetRoll += 1;
  if (keys['KeyA'] || keys['ArrowLeft'])  targetRoll -= 1;
  if (keys['KeyQ']) targetYaw += 1;
  if (keys['KeyE']) targetYaw -= 1;

  // Smooth analog-like ramp for fine keyboard aiming + quick recentering
  const rampPitch = targetPitch !== 0 ? 10.5 : 15.0;
  const rampRoll  = targetRoll  !== 0 ? 12.0 : 16.0;
  const rampYaw   = targetYaw   !== 0 ? 10.0 : 14.0;
  smoothPitch += (targetPitch - smoothPitch) * Math.min(1, dt * rampPitch);
  smoothRoll  += (targetRoll  - smoothRoll)  * Math.min(1, dt * rampRoll);
  smoothYaw   += (targetYaw   - smoothYaw)   * Math.min(1, dt * rampYaw);
  if (Math.abs(smoothPitch) < 0.01 && targetPitch === 0) smoothPitch = 0;
  if (Math.abs(smoothRoll)  < 0.01 && targetRoll  === 0) smoothRoll  = 0;
  if (Math.abs(smoothYaw)   < 0.01 && targetYaw   === 0) smoothYaw   = 0;

  // Throttle
  if (keys['KeyR'] || keys['ShiftLeft'] || keys['ShiftRight']) { p.throttle = Math.min(1, p.throttle + dt * 0.65); p.wep = false; }
  if (keys['KeyF'] || keys['ControlLeft'] || keys['ControlRight']) { p.throttle = Math.max(0, p.throttle - dt * 0.65); p.wep = false; }

  const curve = (v) => Math.sign(v) * Math.pow(Math.abs(v), 1.22);
  let outPitch = curve(smoothPitch);
  let outRoll  = curve(smoothRoll);
  let outYaw   = smoothYaw;

  if (inputOpts.controlMode === 'mousejoy') {
    const dead = 0.06;
    const mx = Math.abs(mjX) < dead ? 0 : (mjX - Math.sign(mjX) * dead) / (1 - dead);
    const my = Math.abs(mjY) < dead ? 0 : (mjY - Math.sign(mjY) * dead) / (1 - dead);
    if (targetRoll === 0)  outRoll  = curve(mx);
    if (targetPitch === 0) outPitch = curve(inputOpts.invertPitch ? my : -my);
  } else if (inputOpts.controlMode === 'mouseaim') {
    // Unproject cursor into 3D world direction, convert into aircraft local frame
    _aimRay.set(mouseNdcX, mouseNdcY, 0.5).unproject(camera).sub(camera.position).normalize();
    const invQ = _qStep.copy(p.quat).invert();
    _aimRay.applyQuaternion(invQ); // local: -Z forward, +Y up, +X right

    const yawErr = Math.atan2(_aimRay.x, -_aimRay.z);   // + right
    const pitchErr = Math.atan2(_aimRay.y, -_aimRay.z); // + up
    const mag = Math.hypot(yawErr, pitchErr);

    // Smooth instructor: bank into large horizontal turns, use rudder + pitch for fine aim
    let aimRoll = 0, aimPitch = 0, aimYaw = 0;
    if (mag > 0.015) {
      if (Math.abs(yawErr) > 0.14) {
        // Bank toward target so we can pull with elevator
        const desiredBank = Math.max(-1.35, Math.min(1.35, yawErr * 2.2));
        const bankErr = desiredBank - (-p.rollAngle);
        aimRoll = Math.max(-1, Math.min(1, bankErr * 1.45));
      } else {
        // Gentle auto-level when flying straight / fine-aiming
        aimRoll = Math.max(-0.55, Math.min(0.55, p.rollAngle * 1.2 + yawErr * 1.8));
      }
      aimPitch = Math.max(-1, Math.min(1, pitchErr * 3.4));
      aimYaw   = Math.max(-1, Math.min(1, -yawErr * 2.6));
    } else {
      aimRoll = Math.max(-0.35, Math.min(0.35, p.rollAngle * 0.9));
    }

    if (targetPitch === 0) outPitch = aimPitch;
    if (targetRoll === 0)  outRoll  = aimRoll;
    if (targetYaw === 0)   outYaw   = aimYaw;
  }

  p.inPitch = Math.max(-1, Math.min(1, outPitch));
  p.inRoll  = Math.max(-1, Math.min(1, outRoll));
  p.inYaw   = Math.max(-1, Math.min(1, outYaw));

  const useMouseFire = inputOpts.controlMode !== 'keyboard';
  p.fireMG = (useMouseFire && mouseDownL) || !!keys['Space'];
  p.fireCannon = (useMouseFire && mouseDownR) || !!(keys['KeyX'] || keys['KeyB']);
}
