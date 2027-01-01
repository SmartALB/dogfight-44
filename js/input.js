'use strict';

/* ============================================================================
   8. INPUT HANDLING (Keyboard / Mouse-Joystick / Mouse-Aim / Touch / Gyro)
   ============================================================================ */
const isTouchDevice = ('ontouchstart' in window)
  || (navigator.maxTouchPoints > 0)
  || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

const keys = {};
const inputOpts = {
  controlMode: isTouchDevice ? 'touch' : 'mouseaim',
  pointerLock: true,
  floating: true,
  combined: true,
  clearView: true,
  invertPitch: true,
  showMarkers: true,
  infiniteAmmo: false,
  friendlyFire: true,
  flakEnabled: (() => {
    try { return localStorage.getItem('dogfight44_flak') !== '0'; } catch (_) { return true; }
  })(),
  cameraMode: 'cockpit' // 'cockpit' | 'chase'
};
const CTRL_LABELS = { keyboard: 'Tastatur', mousejoy: 'Maus-Stick', mouseaim: 'Mouse-Aim', touch: 'Touch', gyro: 'Gyro', gamepad: 'Gamepad' };
let mjX = 0, mjY = 0;           // -1..1 virtual stick deflection
const MOUSE_STICK_RADIUS = 150;
const stickDefaults = Object.freeze({
  x: 100, y: 100, dead: 5, exponent: 1.4, smooth: 20, spring: true,
  assist: true, rudder: 25, combat: true, indicator: true,
  combatX: 65, combatY: 50, combatRudder: 40, duration: 3
});
const stickSettings = { ...stickDefaults };
let stickIdle = 0, combatLeft = 0, combatBlend = 0, stickRoll = 0, stickPitch = 0;

function centerStick() {
  mjX = mjY = stickRoll = stickPitch = stickIdle = 0;
  mousePxX = window.innerWidth / 2;
  mousePxY = window.innerHeight / 2;
}

function updateStick(dt) {
  const s = stickSettings;
  const firing = mouseDownL || mouseDownR || keys.Space || keys.KeyX || keys.KeyB;
  combatLeft = !s.combat ? 0 : firing ? s.duration : Math.max(0, combatLeft - dt);
  const active = combatLeft > 0;
  // Switch immediately, crossfade the response rather than moving the cursor.
  combatBlend += ((active ? 1 : 0) - combatBlend) * (1 - Math.exp(-dt / (active ? 0.06 : 0.18)));
  const mix = (normal, combat) => normal + combatBlend * (combat - normal);
  // Absolute cursor mode must stay aligned with the actual mouse position.
  if (s.spring && document.pointerLockElement === canvas && !keys.AltLeft && !keys.AltRight) {
    stickIdle += dt;
    if (stickIdle > 0.2) {
      const rate = mix(3 - 2.5 * Math.max(Math.abs(mjX), Math.abs(mjY)), 0.35);
      const decay = Math.exp(-rate * Math.min(dt, stickIdle - 0.2));
      mjX *= decay;
      mjY *= decay;
      mousePxX = window.innerWidth / 2 + mjX * MOUSE_STICK_RADIUS;
      mousePxY = window.innerHeight / 2 + mjY * MOUSE_STICK_RADIUS;
    }
  }
  const dead = mix(s.dead, 2) / 100;
  const exponent = mix(s.exponent, 1.7);
  const axis = (value, gain) => {
    const v = Math.max(0, (Math.abs(value) - dead) / (1 - dead));
    // Vary center sensitivity while retaining full authority at both stops.
    return Math.sign(value) * Math.pow(v * gain / (1 + (gain - 1) * v), exponent);
  };
  const tau = mix(s.smooth, 35);
  const alpha = tau > 0 ? 1 - Math.exp(-dt * 1000 / tau) : 1;
  stickRoll += (axis(mjX, mix(s.x, s.combatX) / 100) - stickRoll) * alpha;
  stickPitch += (axis(mjY, mix(s.y, s.combatY) / 100) - stickPitch) * alpha;
  return mix(s.rudder, s.combatRudder) / 100;
}
let mouseNdcX = 0, mouseNdcY = 0; // -1..1 screen NDC for Mouse-Aim
let mousePxX = window.innerWidth * 0.5, mousePxY = window.innerHeight * 0.5;
let mouseDownL = false, mouseDownR = false;
let smoothPitch = 0, smoothRoll = 0, smoothYaw = 0;
let cockpitLookTargetYaw = 0;
let cockpitLookTargetPitch = 0;
const LOOK_RAD_PER_PIXEL = 0.005;
let cockpitLookYaw = 0;
let cockpitLookPitch = 0;
const COCKPIT_LOOK_MAX_YAW = 112.5 * Math.PI / 180;
const COCKPIT_LOOK_MAX_PITCH = 26 * Math.PI / 180;
let chaseLookTargetYaw = 0;
let chaseLookYaw = 0;
let chaseLookTargetPitch = 0;
let chaseLookPitch = 0;
let gameActive = false;

function normalizeAngleRad(a) {
  const twoPi = Math.PI * 2;
  let r = ((a % twoPi) + twoPi) % twoPi;
  if (r > Math.PI) r -= twoPi;
  return r;
}

function resetCockpitLook(instant = false) {
  cockpitLookTargetYaw = 0;
  cockpitLookTargetPitch = 0;
  if (instant) {
    cockpitLookYaw = 0;
    cockpitLookPitch = 0;
  }
}

function resetChaseLook(instant = false) {
  if (instant) {
    chaseLookTargetYaw = 0;
    chaseLookYaw = 0;
    chaseLookTargetPitch = 0;
    chaseLookPitch = 0;
  } else {
    if (chaseLookTargetYaw !== 0) {
      chaseLookYaw = normalizeAngleRad(chaseLookYaw);
      chaseLookTargetYaw = 0;
    }
    if (chaseLookTargetPitch !== 0) {
      chaseLookPitch = normalizeAngleRad(chaseLookPitch);
      chaseLookTargetPitch = 0;
    }
  }
}
let paused = false;

// Touch & Gyroscope state
let touchStickX = 0, touchStickY = 0;
let touchStickPtrId = null;
let touchStickOriginX = 0, touchStickOriginY = 0;
let touchThrottlePtrId = null;
let touchFireMG = false, touchFireCannon = false;
let touchYawL = false, touchYawR = false;

let gyroEnabled = false;
let gyroZeroPitch = null, gyroZeroRoll = null;
let gyroRawPitch = 0, gyroRawRoll = 0;
let gyroSmoothPitch = 0, gyroSmoothRoll = 0;

// Gamepad API state
let gpPrevButtons = [];
let gpFireMG = false, gpFireCannon = false;

function getActiveGamepad() {
  if (!navigator.getGamepads) return null;
  const pads = navigator.getGamepads();
  if (!pads) return null;
  for (let i = 0; i < pads.length; i++) {
    if (pads[i] && pads[i].connected) return pads[i];
  }
  return null;
}

function updateGamepadBadge() {
  const badge = document.getElementById('gamepad-badge');
  if (!badge) return;
  const gp = getActiveGamepad();
  if (gp) {
    badge.textContent = (typeof L === 'function' && L().gpConnected) ? L().gpConnected : '🎮 Connected';
    badge.title = gp.id || 'Gamepad';
    badge.style.display = 'inline-block';
  } else {
    badge.style.display = 'none';
  }
}

window.addEventListener('gamepadconnected', () => {
  updateGamepadBadge();
});
window.addEventListener('gamepaddisconnected', () => {
  gpPrevButtons = [];
  gpFireMG = false;
  gpFireCannon = false;
  updateGamepadBadge();
});

function gpBtnDown(gp, idx, threshold = 0.5) {
  const b = gp && gp.buttons && gp.buttons[idx];
  return !!(b && (b.pressed || b.value >= threshold));
}

function gpBtnJustPressed(gp, idx) {
  const cur = gpBtnDown(gp, idx);
  const prev = !!gpPrevButtons[idx];
  return cur && !prev;
}

function syncGpPrevButtons(gp) {
  if (!gp || !gp.buttons) { gpPrevButtons = []; return; }
  for (let i = 0; i < gp.buttons.length; i++) {
    gpPrevButtons[i] = gpBtnDown(gp, i);
  }
}

function pollGamepadGlobal() {
  const gp = getActiveGamepad();
  if (!gp) return;

  // Start (9): Pause / Resume in flight
  if (gameActive && gpBtnJustPressed(gp, 9)) {
    togglePause();
    syncGpPrevButtons(gp);
    return;
  }

  // Death / Victory screen: Start (9) or A/Cross (0) respawns or starts new battle
  if (!gameActive && document.getElementById('death-overlay').style.display === 'flex') {
    if (gpBtnJustPressed(gp, 0) || gpBtnJustPressed(gp, 9)) {
      if (matchEnded) startArena();
      else respawnPlayer();
      syncGpPrevButtons(gp);
      return;
    }
  }

  // If paused or not actively flying, still keep previous button state fresh
  if (!gameActive || paused || !playerPlane || !playerPlane.alive) {
    syncGpPrevButtons(gp);
  }
}

function isTouchControlMode(mode = inputOpts.controlMode) {
  return mode === 'touch' || mode === 'gyro';
}

function resetStick() {
  touchStickX = 0;
  touchStickY = 0;
  touchStickPtrId = null;
  const base = document.getElementById('touch-stick-base');
  const knob = document.getElementById('touch-stick-knob');
  if (base) base.style.transform = '';
  if (knob) knob.style.transform = 'translate(-50%, -50%)';
}

function resetTouchInputs() {
  resetStick();
  touchThrottlePtrId = null;
  touchFireMG = false;
  touchFireCannon = false;
  touchYawL = false;
  touchYawR = false;
  for (const id of ['btn-fire-mg', 'btn-fire-cn', 'btn-fire-all', 'btn-yaw-l', 'btn-yaw-r']) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('pressed');
  }
}

function getScreenAngle() {
  if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
    return window.screen.orientation.angle;
  }
  return typeof window.orientation === 'number' ? window.orientation : 0;
}

function calibrateGyro() {
  gyroZeroPitch = gyroRawPitch;
  gyroZeroRoll = gyroRawRoll;
  gyroSmoothPitch = 0;
  gyroSmoothRoll = 0;
}

function handleDeviceOrientation(e) {
  if (e.beta == null || e.gamma == null) return;
  const angle = ((getScreenAngle() % 360) + 360) % 360;
  let pitchDeg, rollDeg;
  if (angle === 90) {
    // Landscape (top of phone to the left)
    rollDeg = e.beta;
    pitchDeg = -e.gamma;
  } else if (angle === 270) {
    // Landscape (top of phone to the right)
    rollDeg = -e.beta;
    pitchDeg = e.gamma;
  } else if (angle === 180) {
    rollDeg = -e.gamma;
    pitchDeg = -e.beta;
  } else {
    // Portrait (0 deg)
    rollDeg = e.gamma;
    pitchDeg = e.beta;
  }
  gyroRawPitch = pitchDeg;
  gyroRawRoll = rollDeg;
  if (gyroZeroPitch === null || gyroZeroRoll === null) {
    gyroZeroPitch = pitchDeg;
    gyroZeroRoll = rollDeg;
  }
  gyroEnabled = true;
}

function startGyroListener() {
  window.removeEventListener('deviceorientation', handleDeviceOrientation);
  window.addEventListener('deviceorientation', handleDeviceOrientation);
}

function requestGyroPermission() {
  gyroZeroPitch = null;
  gyroZeroRoll = null;
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission()
      .then((state) => {
        if (state === 'granted') startGyroListener();
      })
      .catch(() => {});
  } else if (typeof DeviceOrientationEvent !== 'undefined') {
    startGyroListener();
  }
}

window.addEventListener('orientationchange', () => {
  gyroZeroPitch = null;
  gyroZeroRoll = null;
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) releaseMouseCapture();
  if (document.hidden && gameActive && !paused && isTouchControlMode()) togglePause();
});
function resetMouseInputs() {
  centerStick();
  combatLeft = combatBlend = 0;
  mouseNdcX = 0;
  mouseNdcY = 0;
  mouseDownL = false;
  mouseDownR = false;
}

function mouseMode(mode) {
  return mode === 'mouseaim' || mode === 'mousejoy';
}

function canCaptureMouse() {
  return inputOpts.pointerLock && mouseMode(inputOpts.controlMode) && gameActive && !paused &&
    !document.hidden && !(typeof arenaRadio !== 'undefined' && arenaRadio?.isOpen);
}

// Only request on a user gesture. A pending grant may arrive after leaving flight.
let captureRequested = false;
let captured = false;
let retryOnClick = false;
function releaseMouseCapture() {
  retryOnClick = inputOpts.pointerLock && mouseMode(inputOpts.controlMode);
  captureRequested = captured = false;
  resetMouseInputs();
  if (document.pointerLockElement === canvas) document.exitPointerLock();
}

function requestMouseCapture(retry = false) {
  if (!canCaptureMouse() || !canvas.requestPointerLock || captureRequested || document.pointerLockElement) return;
  // An asynchronous arena start may have lost browser activation. Retry once
  // on a click, but never repeatedly prompt a pilot who has denied access.
  retryOnClick = !retry;
  captureRequested = true;
  try {
    // Older implementations return void and signal errors only via the document.
    canvas.requestPointerLock()?.catch(() => { captureRequested = false; });
  } catch (_) {
    captureRequested = false;
  }
}

document.addEventListener('pointerlockerror', () => { captureRequested = false; });
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  document.getElementById('mj-dot')?.classList.toggle('captured', locked);
  if (locked) {
    if (captured) return;
    if (!captureRequested || !canCaptureMouse()) return releaseMouseCapture();
    captured = true;
    retryOnClick = false;
    captureRequested = false;
  } else if (captured) {
    // Browsers can consume Escape before the game receives a keydown.
    captured = false;
    resetMouseInputs();
    if (gameActive && !paused) togglePause();
  }
});

window.addEventListener('blur', () => {
  for (const code of Object.keys(keys)) keys[code] = false;
  resetCockpitLook();
  resetChaseLook();
  releaseMouseCapture();
  resetTouchInputs();
});

window.addEventListener('keydown', (e) => {
  if (typeof arenaRadio !== 'undefined' && arenaRadio && arenaRadio.isOpen) return;
  if (e.target && (e.target.isContentEditable || /^(INPUT|TEXTAREA)$/.test(e.target.tagName))) return;
  keys[e.code] = true;
  if (gameActive && !paused && (e.code === 'AltLeft' || e.code === 'AltRight')) {
    e.preventDefault();
  }
  if (gameActive && (e.code === 'KeyP' || e.code === 'Pause' || e.code === 'Escape')) {
    e.preventDefault();
    if (e.repeat) return;
    togglePause();
    return;
  }
  if (!gameActive || paused) {
    if (!gameActive && e.code === 'Enter' && e.target?.tagName !== 'SELECT' && document.getElementById('death-overlay').style.display === 'flex') {
      if (matchEnded) startArena();
      else respawnPlayer();
    }
    return;
  }
  if (e.code === 'Enter' && !e.repeat && typeof arenaFlight !== 'undefined' && arenaFlight.ready && typeof arenaRadio !== 'undefined' && arenaRadio) {
    e.preventDefault();
    arenaRadio.open();
    return;
  }
  if (e.code === 'Tab') { e.preventDefault(); if (playerPlane) playerPlane.wep = !playerPlane.wep; }
  if (e.code === 'KeyF' && playerPlane) { playerPlane.flaps = !playerPlane.flaps; }
  if (e.code === 'KeyG' && playerPlane && !playerPlane.onGround && !playerPlane.spec.fixedGear) { playerPlane.gearDown = !playerPlane.gearDown; }
  if (e.code === 'KeyC') {
    inputOpts.cameraMode = inputOpts.cameraMode === 'cockpit' ? 'chase' : 'cockpit';
    if (inputOpts.cameraMode !== 'cockpit') resetCockpitLook(true);
    if (inputOpts.cameraMode !== 'chase') resetChaseLook(true);
    updateCameraVisibility();
  }
  if (e.code === 'KeyM') {
    const order = ['keyboard', 'mousejoy', 'mouseaim', 'touch', 'gyro', 'gamepad'];
    const idx = order.indexOf(inputOpts.controlMode);
    inputOpts.controlMode = order[(idx + 1) % order.length];
    document.getElementById('opt-control').value = inputOpts.controlMode;
    document.getElementById('opt-control').dispatchEvent(new Event('change'));
    if (!mouseMode(inputOpts.controlMode)) releaseMouseCapture();
    else {
      resetMouseInputs();
      requestMouseCapture();
    }
    resetTouchInputs();
    if (inputOpts.controlMode === 'gyro') requestGyroPermission();
    updateMouseJoyVisibility();
  }
  if (e.code === 'KeyR' && inputOpts.controlMode === 'mousejoy') centerStick();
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

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if ((e.code === 'AltLeft' || e.code === 'AltRight') && !keys.AltLeft && !keys.AltRight) {
    resetCockpitLook();
    resetChaseLook();
  }
});

canvas.addEventListener('mousemove', (e) => {
  if (!gameActive || paused || !mouseMode(inputOpts.controlMode) ||
      (typeof arenaRadio !== 'undefined' && arenaRadio?.isOpen)) return;
  // Consume deltas before either absolute or captured steering can change.
  if (keys.AltLeft || keys.AltRight) {
    const dx = e.movementX * LOOK_RAD_PER_PIXEL;
    const dy = e.movementY * LOOK_RAD_PER_PIXEL;
    if (inputOpts.cameraMode === 'cockpit') {
      cockpitLookTargetYaw = Math.max(-COCKPIT_LOOK_MAX_YAW,
        Math.min(COCKPIT_LOOK_MAX_YAW, cockpitLookTargetYaw - dx));
      cockpitLookTargetPitch = Math.max(-COCKPIT_LOOK_MAX_PITCH,
        Math.min(COCKPIT_LOOK_MAX_PITCH, cockpitLookTargetPitch - dy));
    } else {
      chaseLookTargetYaw -= dx;
      chaseLookTargetPitch += dy; // Orbit pitch is negated by the camera.
    }
    return;
  }
  const cx = window.innerWidth * 0.5;
  const cy = window.innerHeight * 0.5;
  const radius = MOUSE_STICK_RADIUS;
  if (document.pointerLockElement === canvas) {
    const stick = inputOpts.controlMode === 'mousejoy';
    const rx = stick ? radius : cx;
    const ry = stick ? radius : cy;
    // Clamp the accumulator itself so reversing by one pixel works at the limit.
    mousePxX = Math.max(cx - rx, Math.min(cx + rx, mousePxX + e.movementX));
    mousePxY = Math.max(cy - ry, Math.min(cy + ry, mousePxY + e.movementY));
  } else {
    mousePxX = e.clientX;
    mousePxY = e.clientY;
  }
  mouseNdcX = mousePxX / cx - 1;
  mouseNdcY = 1 - mousePxY / cy;
  if (inputOpts.controlMode !== 'mousejoy') return;
  stickIdle = 0;
  if (keys.KeyR) return centerStick();
  mjX = Math.max(-1, Math.min(1, (mousePxX - cx) / radius));
  mjY = Math.max(-1, Math.min(1, (mousePxY - cy) / radius));
});

window.addEventListener('resize', () => {
  if (document.pointerLockElement !== canvas) return;
  if (inputOpts.controlMode === 'mousejoy') {
    mousePxX = window.innerWidth / 2 + mjX * MOUSE_STICK_RADIUS;
    mousePxY = window.innerHeight / 2 + mjY * MOUSE_STICK_RADIUS;
  } else {
    mousePxX = window.innerWidth / 2 * (1 + mouseNdcX);
    mousePxY = window.innerHeight / 2 * (1 - mouseNdcY);
  }
});

canvas.addEventListener('mouseleave', () => {
  if (document.pointerLockElement === canvas) return;
  resetMouseInputs();
});

canvas.addEventListener('mousedown', (e) => {
  if (!gameActive || paused) return;
  if (typeof arenaRadio !== 'undefined' && arenaRadio?.isOpen) return;
  if (e.button === 0 && retryOnClick) requestMouseCapture(true);
  if (e.button === 1) { e.preventDefault(); lockClosestTargetToCrosshair(); return; }
  if (inputOpts.controlMode === 'keyboard' || isTouchControlMode()) return;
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
  // Ignore scrolling during free look so it cannot change the throttle.
  if (e.altKey || keys.AltLeft || keys.AltRight) return;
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
  if (keys['ShiftLeft'] || keys['ShiftRight']) { p.throttle = Math.min(1, p.throttle + dt * 0.65); p.wep = false; }
  if (keys['ControlLeft'] || keys['ControlRight']) { p.throttle = Math.max(0, p.throttle - dt * 0.65); p.wep = false; }

  const curve = (v) => Math.sign(v) * Math.pow(Math.abs(v), 1.22);
  let outPitch = curve(smoothPitch);
  let outRoll  = curve(smoothRoll);
  let outYaw   = smoothYaw;

  if (inputOpts.controlMode === 'mousejoy') {
    const rudder = updateStick(dt);
    if (targetRoll === 0) outRoll = stickRoll;
    if (targetPitch === 0) outPitch = inputOpts.invertPitch ? stickPitch : -stickPitch;
    if (stickSettings.assist && !keys.KeyQ && !keys.KeyE && !targetRoll) {
      // Vertical component of the local right vector grows with bank.
      _right.set(1, 0, 0).applyQuaternion(p.quat);
      outYaw -= stickRoll * rudder * (1 - Math.min(1, Math.abs(_right.y))) * (1 - Math.abs(smoothYaw));
    }
  } else if (inputOpts.controlMode === 'mouseaim') {
    // Unproject cursor into aircraft local frame (-Z forward, +Y up, +X right).
    // In cockpit mode or during chase freelook, project directly against the forward aircraft axis so freelook never yanks the plane.
    const chaseFreelook = inputOpts.cameraMode === 'chase'
      && (keys['AltLeft'] || keys['AltRight'] || Math.abs(chaseLookYaw) > 0.01 || Math.abs(chaseLookPitch) > 0.01);
    if (inputOpts.cameraMode === 'cockpit' || chaseFreelook) {
      _aimRay.set(mouseNdcX, mouseNdcY, 0.5).applyMatrix4(camera.projectionMatrixInverse).normalize();
    } else {
      _aimRay.set(mouseNdcX, mouseNdcY, 0.5).unproject(camera).sub(camera.position).normalize();
      const invQ = _qStep.copy(p.quat).invert();
      _aimRay.applyQuaternion(invQ);
    }

    const yawErr = Math.atan2(_aimRay.x, -_aimRay.z);   // + right
    const pitchErr = Math.atan2(_aimRay.y, -_aimRay.z); // + up
    const mag = Math.hypot(yawErr, pitchErr);

    // Smooth instructor: bank into large horizontal turns, use rudder + pitch for fine aim.
    // Avoid Euler gimbal-lock auto-leveling during vertical maneuvers (loops / Split-S).
    _fwd.set(0, 0, -1).applyQuaternion(p.quat);
    _up.set(0, 1, 0).applyQuaternion(p.quat);
    _right.set(1, 0, 0).applyQuaternion(p.quat);
    const horizonRoll = Math.atan2(_right.y, _up.y);
    const horizonWeight = Math.max(0, 1 - Math.abs(_fwd.y) * 1.4);
    const uprightWeight = Math.max(0, Math.min(1, (_up.y + 0.25) / 0.75));
    const autoLevelWeight = horizonWeight * uprightWeight;
    const verticalPull = targetPitch !== 0
      || (Math.abs(pitchErr) > 0.22 && Math.abs(pitchErr) > Math.abs(yawErr) * 1.4);

    let aimRoll = 0, aimPitch = 0, aimYaw = 0;
    if (mag > 0.015) {
      if (verticalPull) {
        // Keep wings steady through loops and steep climbs/dives; allow gentle lateral trim
        aimRoll = Math.max(-0.6, Math.min(0.6, yawErr * 1.4));
      } else if (Math.abs(yawErr) > 0.14) {
        // A horizon-relative bank can reverse the stick past vertical. Blend
        // back to cockpit steering before the horizon flips in a loop.
        const desiredBank = Math.max(-1.35, Math.min(1.35, yawErr * 2.2));
        const bankWeight = horizonWeight * Math.max(0, Math.min(1, _up.y / 0.2));
        const bankErr = desiredBank + horizonRoll * bankWeight;
        const bankScale = 0.35 + 0.65 * horizonWeight;
        aimRoll = Math.max(-1, Math.min(1, bankErr * 1.45 * bankScale));
      } else {
        // Gentle auto-level when flying straight / fine-aiming near level
        aimRoll = Math.max(-0.55, Math.min(0.55, horizonRoll * 1.2 * autoLevelWeight + yawErr * 1.8));
      }
      aimPitch = Math.max(-1, Math.min(1, pitchErr * 3.4));
      aimYaw   = Math.max(-1, Math.min(1, -yawErr * 2.6));
    } else if (!verticalPull) {
      aimRoll = Math.max(-0.35, Math.min(0.35, horizonRoll * 0.9 * autoLevelWeight));
    }

    if (targetPitch === 0) outPitch = aimPitch;
    if (targetRoll === 0)  outRoll  = aimRoll;
    if (targetYaw === 0)   outYaw   = aimYaw;
  } else if (inputOpts.controlMode === 'touch') {
    const dead = 0.06;
    const tx = Math.abs(touchStickX) < dead ? 0 : (touchStickX - Math.sign(touchStickX) * dead) / (1 - dead);
    const ty = Math.abs(touchStickY) < dead ? 0 : (touchStickY - Math.sign(touchStickY) * dead) / (1 - dead);
    if (targetRoll === 0)  outRoll  = curve(tx);
    if (targetPitch === 0) outPitch = curve(inputOpts.invertPitch ? ty : -ty);
  } else if (inputOpts.controlMode === 'gyro') {
    if (gyroEnabled && gyroZeroPitch !== null && gyroZeroRoll !== null) {
      const deadDeg = 3.0;
      const maxDeg = 28.0;
      const dRoll = gyroRawRoll - gyroZeroRoll;
      const dPitch = gyroRawPitch - gyroZeroPitch;
      const norm = (deg) => {
        if (Math.abs(deg) < deadDeg) return 0;
        const v = (Math.abs(deg) - deadDeg) / (maxDeg - deadDeg);
        return Math.sign(deg) * Math.max(0, Math.min(1, v));
      };
      const alpha = Math.min(1, dt * 14);
      gyroSmoothRoll += (norm(dRoll) - gyroSmoothRoll) * alpha;
      gyroSmoothPitch += (norm(dPitch) - gyroSmoothPitch) * alpha;
      if (targetRoll === 0)  outRoll  = curve(gyroSmoothRoll);
      if (targetPitch === 0) outPitch = curve(inputOpts.invertPitch ? gyroSmoothPitch : -gyroSmoothPitch);
    }
  }

  // Touch rudder buttons (available in both touch and gyro modes)
  if (isTouchControlMode() && targetYaw === 0) {
    if (touchYawL && !touchYawR) outYaw = 1;
    else if (touchYawR && !touchYawL) outYaw = -1;
  }

  // Gamepad API (active in 'gamepad' mode and plug-and-play whenever a controller is moved)
  gpFireMG = false;
  gpFireCannon = false;
  const gp = getActiveGamepad();
  if (gp) {
    const gpDead = 0.12;
    const normAxis = (v) => {
      if (v == null || Math.abs(v) < gpDead) return 0;
      return Math.sign(v) * Math.min(1, (Math.abs(v) - gpDead) / (1 - gpDead));
    };
    const axRoll  = normAxis(gp.axes[0]);
    const axPitch = normAxis(gp.axes[1]);
    const axYaw   = normAxis(gp.axes[2]);
    const axThr   = normAxis(gp.axes[3]);

    const gpMode = inputOpts.controlMode === 'gamepad';
    if (targetRoll === 0 && (gpMode || axRoll !== 0)) {
      outRoll = curve(axRoll);
    }
    if (targetPitch === 0 && (gpMode || axPitch !== 0)) {
      outPitch = curve(inputOpts.invertPitch ? axPitch : -axPitch);
    }

    // Yaw: LB (4) / RB (5) or Right Stick X
    const gpYawL = gpBtnDown(gp, 4);
    const gpYawR = gpBtnDown(gp, 5);
    if (targetYaw === 0) {
      if (gpYawL && !gpYawR) outYaw = 1;
      else if (gpYawR && !gpYawL) outYaw = -1;
      else if (axYaw !== 0) outYaw = -curve(axYaw);
    }

    // Throttle: Right Stick Y (up = negative) or D-Pad Up (12) / Down (13)
    let thrDelta = 0;
    if (gpBtnDown(gp, 12)) thrDelta += 1;
    if (gpBtnDown(gp, 13)) thrDelta -= 1;
    if (thrDelta === 0 && axThr !== 0) thrDelta = -axThr;
    if (thrDelta > 0) {
      if (p.throttle >= 0.995) { p.throttle = 1.0; p.wep = true; }
      else { p.throttle = Math.min(1, p.throttle + dt * 0.65 * thrDelta); p.wep = false; }
    } else if (thrDelta < 0) {
      if (p.wep) { p.wep = false; p.throttle = 1.0; }
      else { p.throttle = Math.max(0, p.throttle + dt * 0.65 * thrDelta); }
    }

    // Edge-triggered actions
    if (gpBtnJustPressed(gp, 2)) { p.flaps = !p.flaps; }                    // X / Square: Flaps
    if (gpBtnJustPressed(gp, 3)) { lockClosestTargetToCrosshair(); }        // Y / Triangle: Lock target
    if (gpBtnJustPressed(gp, 10)) { p.wep = !p.wep; }                       // L3: Toggle WEP
    if (gpBtnJustPressed(gp, 8) || gpBtnJustPressed(gp, 11)) {              // Select / R3: Camera
      inputOpts.cameraMode = inputOpts.cameraMode === 'cockpit' ? 'chase' : 'cockpit';
      updateCameraVisibility();
    }

    // Fire: RT (7) or A/Cross (0) for MG; LT (6) or B/Circle (1) for Cannon
    gpFireMG = gpBtnDown(gp, 7, 0.25) || gpBtnDown(gp, 0);
    gpFireCannon = gpBtnDown(gp, 6, 0.25) || gpBtnDown(gp, 1);

    syncGpPrevButtons(gp);
  }

  p.inPitch = Math.max(-1, Math.min(1, outPitch));
  p.inRoll  = Math.max(-1, Math.min(1, outRoll));
  p.inYaw   = Math.max(-1, Math.min(1, outYaw));

  const useMouseFire = inputOpts.controlMode === 'mousejoy' || inputOpts.controlMode === 'mouseaim';
  const primaryFire = (useMouseFire && mouseDownL) || touchFireMG || gpFireMG || !!keys['Space'];
  const secondaryFire = (useMouseFire && mouseDownR) || touchFireCannon || gpFireCannon || !!(keys['KeyX'] || keys['KeyB']);
  const cannonOnly = !!(p.spec && p.spec.mgAmmo === 0);
  p.fireMG = cannonOnly ? false : primaryFire;
  p.fireCannon = secondaryFire || (cannonOnly && primaryFire);
}

/* ============================================================================
   8b. TOUCH & GYROSCOPE UI BINDINGS
   ============================================================================ */
function initTouchControls() {
  const stickZone = document.getElementById('touch-stick-zone');
  const stickBase = document.getElementById('touch-stick-base');
  const stickKnob = document.getElementById('touch-stick-knob');
  const throttleTrack = document.getElementById('touch-throttle');

  if (stickZone && stickBase && stickKnob) {
    const updateStickFromEvent = (e) => {
      const maxR = Math.max(42, stickBase.offsetWidth * 0.42);
      const dx = e.clientX - touchStickOriginX;
      const dy = e.clientY - touchStickOriginY;
      const dist = Math.hypot(dx, dy);
      const clamped = dist > maxR ? maxR / dist : 1;
      const cx = dx * clamped;
      const cy = dy * clamped;
      touchStickX = Math.max(-1, Math.min(1, cx / maxR));
      touchStickY = Math.max(-1, Math.min(1, cy / maxR));
      stickKnob.style.transform = `translate(calc(-50% + ${cx.toFixed(1)}px), calc(-50% + ${cy.toFixed(1)}px))`;
    };

    stickZone.addEventListener('pointerdown', (e) => {
      if (!gameActive || paused || inputOpts.controlMode !== 'touch') return;
      if (touchStickPtrId !== null) return;
      e.preventDefault();
      sound.init();
      touchStickPtrId = e.pointerId;
      stickZone.setPointerCapture(e.pointerId);
      const rect = stickBase.getBoundingClientRect();
      touchStickOriginX = rect.left + rect.width * 0.5;
      touchStickOriginY = rect.top + rect.height * 0.5;
      if (inputOpts.floating) {
        stickBase.style.transform = `translate(${e.clientX - touchStickOriginX}px, ${e.clientY - touchStickOriginY}px)`;
        touchStickOriginX = e.clientX;
        touchStickOriginY = e.clientY;
      }
      updateStickFromEvent(e);
    });

    stickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== touchStickPtrId) return;
      e.preventDefault();
      updateStickFromEvent(e);
    });

    const releaseStick = (e) => {
      if (e.pointerId !== touchStickPtrId) return;
      resetStick();
    };
    stickZone.addEventListener('pointerup', releaseStick);
    stickZone.addEventListener('pointercancel', releaseStick);
    stickZone.addEventListener('lostpointercapture', releaseStick);
  }

  if (throttleTrack) {
    const updateThrottleFromEvent = (e) => {
      if (!playerPlane || !playerPlane.alive) return;
      const rect = throttleTrack.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (rect.bottom - e.clientY) / rect.height));
      if (frac >= 0.92) {
        playerPlane.throttle = 1.0;
        playerPlane.wep = true;
      } else {
        playerPlane.wep = false;
        playerPlane.throttle = Math.max(0, Math.min(1, frac / 0.92));
      }
    };

    throttleTrack.addEventListener('pointerdown', (e) => {
      if (!gameActive || paused) return;
      e.preventDefault();
      sound.init();
      touchThrottlePtrId = e.pointerId;
      throttleTrack.setPointerCapture(e.pointerId);
      updateThrottleFromEvent(e);
    });
    throttleTrack.addEventListener('pointermove', (e) => {
      if (e.pointerId !== touchThrottlePtrId) return;
      e.preventDefault();
      updateThrottleFromEvent(e);
    });
    const releaseThrottle = (e) => {
      if (e.pointerId !== touchThrottlePtrId) return;
      touchThrottlePtrId = null;
    };
    throttleTrack.addEventListener('pointerup', releaseThrottle);
    throttleTrack.addEventListener('pointercancel', releaseThrottle);
  }

  const bindHold = (id, onChange) => {
    const el = document.getElementById(id);
    if (!el) return;
    let activePtr = null;
    el.addEventListener('pointerdown', (e) => {
      if (!gameActive || paused) return;
      e.preventDefault();
      sound.init();
      activePtr = e.pointerId;
      el.setPointerCapture(e.pointerId);
      el.classList.add('pressed');
      onChange(true);
    });
    const release = (e) => {
      if (e.pointerId !== activePtr) return;
      activePtr = null;
      el.classList.remove('pressed');
      onChange(false);
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);
  };

  bindHold('btn-fire-mg', (v) => { touchFireMG = v; });
  bindHold('btn-fire-cn', (v) => { touchFireCannon = v; });
  bindHold('btn-fire-all', (v) => { touchFireMG = touchFireCannon = v; });
  bindHold('btn-yaw-l', (v) => { touchYawL = v; });
  bindHold('btn-yaw-r', (v) => { touchYawR = v; });

  const bindTap = (id, fn) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      if (!gameActive) return;
      e.preventDefault();
      sound.init();
      fn();
    });
  };

  bindTap('btn-touch-lock', () => { if (!paused) lockClosestTargetToCrosshair(); });
  bindTap('btn-touch-chat', () => {
    if (paused || typeof arenaRadio === 'undefined' || !arenaRadio) return;
    if (arenaRadio.isOpen) arenaRadio.close();
    else arenaRadio.open();
  });
  bindTap('btn-touch-flaps', () => { if (!paused && playerPlane) playerPlane.flaps = !playerPlane.flaps; });
  bindTap('btn-touch-gear', () => {
    if (!paused && playerPlane && !playerPlane.onGround && !playerPlane.spec.fixedGear) playerPlane.gearDown = !playerPlane.gearDown;
  });
  bindTap('btn-touch-cam', () => {
    if (paused) return;
    if (inputOpts.cameraMode === 'chase') {
      inputOpts.cameraMode = 'cockpit';
      inputOpts.clearView = true;
    } else if (inputOpts.clearView) {
      inputOpts.clearView = false;
    } else {
      inputOpts.cameraMode = 'chase';
    }
    updateCameraVisibility();
  });
  bindTap('btn-touch-more', () => {
    if (paused) return;
    const expanded = document.body.classList.toggle('touch-details');
    document.getElementById('btn-touch-more').setAttribute('aria-expanded', String(expanded));
  });
  bindTap('btn-touch-mute', () => { sound.setMuted(!sound.muted); });
  bindTap('btn-touch-pause', () => { togglePause(); });
  bindTap('btn-gyro-cal', () => {
    if (paused) return;
    if (!gyroEnabled) requestGyroPermission();
    calibrateGyro();
  });
}

initTouchControls();
