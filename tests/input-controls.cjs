'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makeEmitter() {
  const listeners = new Map();
  return {
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatch(type, event = {}) {
      const list = listeners.get(type) || [];
      for (const fn of list) fn(event);
    }
  };
}

class Vec3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  normalize() {
    const len = Math.hypot(this.x, this.y, this.z) || 1;
    this.x /= len; this.y /= len; this.z /= len;
    return this;
  }
  applyMatrix4() {
    // Simple symmetric perspective-like unprojection for cockpit mouseaim:
    // NDC (x, y) maps to ray (x * 0.7, y * 0.5, -1)
    this.z = -1;
    this.x *= 0.7;
    this.y *= 0.5;
    return this;
  }
  applyQuaternion(q) {
    const x = this.x, y = this.y, z = this.z;
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const ix = qw * x + qy * z - qz * y;
    const iy = qw * y + qz * x - qx * z;
    const iz = qw * z + qx * y - qy * x;
    const iw = -qx * x - qy * y - qz * z;
    this.x = ix * qw + iw * -qx + iy * -qz - iz * -qy;
    this.y = iy * qw + iw * -qy + iz * -qx - ix * -qz;
    this.z = iz * qw + iw * -qz + ix * -qy - iy * -qx;
    return this;
  }
}

class Quat {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  invert() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }
  static fromAxisAngle(ax, ay, az, rad) {
    const half = rad * 0.5;
    const s = Math.sin(half);
    return new Quat(ax * s, ay * s, az * s, Math.cos(half));
  }
}

const win = Object.assign(makeEmitter(), {
  innerWidth: 1000,
  innerHeight: 600,
  matchMedia: () => ({ matches: false })
});
const doc = Object.assign(makeEmitter(), {
  hidden: false,
  pointerLockElement: null,
  getElementById: () => null
});
const canvas = makeEmitter();

const ctx = {
  window: win,
  document: doc,
  navigator: { maxTouchPoints: 0, getGamepads: () => [] },
  localStorage: { getItem: () => null },
  canvas,
  camera: { projectionMatrixInverse: {}, position: new Vec3() },
  sound: { init() {}, muted: false, setMuted() {} },
  THREE: { Vector3: Vec3, Quaternion: Quat },
  _fwd: new Vec3(),
  _up: new Vec3(),
  _right: new Vec3(),
  _qStep: new Quat(),
  playerPlane: null,
  Math,
  Object,
  Array
};

const source = fs.readFileSync(path.join(__dirname, '../js/input.js'), 'utf8');
vm.runInNewContext(
  source + '\nthis.__exports = { keys, inputOpts, readPlayerControls, setGameActive: (v) => { gameActive = v; }, getMouseState: () => ({ mjX, mjY, mouseNdcX, mouseNdcY, mousePxX, mousePxY, mouseDownL, mouseDownR }) };',
  ctx
);

const { keys, inputOpts, readPlayerControls, setGameActive, getMouseState } = ctx.__exports;
setGameActive(true);

function makePlane(spec, quat = new Quat()) {
  return {
    spec,
    quat,
    throttle: 0.8,
    wep: false,
    flaps: false,
    gearDown: false,
    onGround: false,
    alive: true,
    inPitch: 0,
    inRoll: 0,
    inYaw: 0,
    fireMG: false,
    fireCannon: false
  };
}

// ---------------------------------------------------------------------------
// 1. Mouse aim follows cockpit direction in loops, with gentle upright leveling.
// ---------------------------------------------------------------------------
inputOpts.controlMode = 'mouseaim';
inputOpts.cameraMode = 'cockpit';

for (const direction of [-1, 1]) {
  for (const offset of [90, 110, 350]) { // either side of the fine-aim threshold, then a hard turn
    canvas.dispatch('mousemove', { clientX: 500 + direction * offset, clientY: 300 });
    for (const quat of [
      ...[80, 90, 100, 180, 260, 270, 280, 360].map(deg => Quat.fromAxisAngle(1, 0, 0, deg * Math.PI / 180)),
      Quat.fromAxisAngle(0, 0, 1, 3), Quat.fromAxisAngle(0, 0, 1, -3)
    ]) {
      const plane = makePlane({ mgAmmo: 1000, cannonAmmo: 200 }, quat);
      readPlayerControls(plane, 0.016);
      assert.ok(direction * plane.inRoll > 0, `Mouse ${direction * offset}px, attitude ${JSON.stringify(quat)}, roll ${plane.inRoll}`);
    }
  }
}

// Inverted aircraft with centered cursor: auto-leveling must be softened (no snap across ±π)
canvas.dispatch('mousemove', { clientX: 500, clientY: 300 });
const invertedPlus = makePlane({ mgAmmo: 1000, cannonAmmo: 200 }, Quat.fromAxisAngle(0, 0, 1, 3.1));
const invertedMinus = makePlane({ mgAmmo: 1000, cannonAmmo: 200 }, Quat.fromAxisAngle(0, 0, 1, -3.1));
readPlayerControls(invertedPlus, 0.016);
readPlayerControls(invertedMinus, 0.016);
assert.equal(Math.abs(invertedPlus.inRoll), 0, `Expected softened auto-level when strongly inverted (+3.1 rad), got ${invertedPlus.inRoll}`);
assert.equal(Math.abs(invertedMinus.inRoll), 0, `Expected softened auto-level when strongly inverted (-3.1 rad), got ${invertedMinus.inRoll}`);

// Upright aircraft slightly banked (+0.25 rad) with centered cursor: gentle auto-level still works
const uprightBanked = makePlane({ mgAmmo: 1000, cannonAmmo: 200 }, Quat.fromAxisAngle(0, 0, 1, 0.25));
readPlayerControls(uprightBanked, 0.016);
assert.ok(uprightBanked.inRoll > 0.1, `Expected gentle upright auto-level, got ${uprightBanked.inRoll}`);

// ---------------------------------------------------------------------------
// 2. Issue #28: Clean reset of mouse steering, fire & keys on blur / mouseleave
// ---------------------------------------------------------------------------
inputOpts.controlMode = 'mousejoy';
canvas.dispatch('mousemove', { clientX: 900, clientY: 500 });
canvas.dispatch('mousedown', { button: 0 });
canvas.dispatch('mousedown', { button: 2 });
win.dispatch('keydown', { code: 'KeyD', preventDefault() {} });
win.dispatch('keydown', { code: 'Space', preventDefault() {} });

let ms = getMouseState();
assert.ok(ms.mjX > 0.5 && ms.mjY > 0.5 && ms.mouseDownL && ms.mouseDownR);
assert.equal(keys['KeyD'], true);

win.dispatch('blur');
ms = getMouseState();
assert.equal(ms.mjX, 0);
assert.equal(ms.mjY, 0);
assert.equal(ms.mouseNdcX, 0);
assert.equal(ms.mouseNdcY, 0);
assert.equal(ms.mousePxX, 500);
assert.equal(ms.mousePxY, 300);
assert.equal(ms.mouseDownL, false);
assert.equal(ms.mouseDownR, false);
assert.equal(keys['KeyD'], false);
assert.equal(keys['Space'], false);

// mouseleave resets mouse steering & fire when NOT in Pointer Lock
canvas.dispatch('mousemove', { clientX: 950, clientY: 100 });
canvas.dispatch('mousedown', { button: 0 });
canvas.dispatch('mouseleave');
ms = getMouseState();
assert.equal(ms.mjX, 0);
assert.equal(ms.mjY, 0);
assert.equal(ms.mouseNdcX, 0);
assert.equal(ms.mouseNdcY, 0);
assert.equal(ms.mouseDownL, false);

// #24: opt-out, relative motion, hard limits without overshoot, and safe exits.
let requests = 0, pauses = 0;
canvas.requestPointerLock = () => { requests++; };
doc.exitPointerLock = () => {
  doc.pointerLockElement = null;
  doc.dispatch('pointerlockchange');
};
ctx.togglePause = () => { pauses++; };
const grant = () => {
  doc.pointerLockElement = canvas;
  doc.dispatch('pointerlockchange');
};
assert.equal(inputOpts.pointerLock, true, 'capture defaults to enabled');
inputOpts.pointerLock = false;
ctx.requestMouseCapture();
assert.equal(requests, 0, 'honor disabled capture');
inputOpts.pointerLock = true;
inputOpts.controlMode = 'keyboard';
ctx.requestMouseCapture();
assert.equal(requests, 0);
inputOpts.controlMode = 'mousejoy';
ctx.requestMouseCapture();
ctx.requestMouseCapture();
assert.equal(requests, 1, 'one outstanding request');
grant();
canvas.dispatch('mousemove', { movementX: 1200, movementY: -900, clientX: 0, clientY: 0 });
canvas.dispatch('mousedown', { button: 0 });
canvas.dispatch('mouseleave');
ms = getMouseState();
assert.equal(ms.mjX, 1);
assert.equal(ms.mjY, -1);
assert.equal(ms.mouseDownL, true, 'Pointer Lock mouseleave should preserve fire state');
canvas.dispatch('mousemove', { movementX: -15, movementY: 15 });
assert.equal(getMouseState().mjX, 0.9);
assert.equal(getMouseState().mjY, -0.9);
win.dispatch('blur');
assert.equal(doc.pointerLockElement, null);
assert.equal(getMouseState().mouseDownL, false);
assert.equal(pauses, 0);

inputOpts.controlMode = 'mouseaim';
ctx.requestMouseCapture();
grant();
canvas.dispatch('mousemove', { movementX: -3000, movementY: 2000 });
assert.equal(getMouseState().mouseNdcX, -1);
assert.equal(getMouseState().mouseNdcY, -1);
canvas.dispatch('mousemove', { movementX: 5, movementY: -3 });
assert.equal(getMouseState().mousePxX, 5);
assert.equal(getMouseState().mousePxY, 597);
win.innerWidth = 1200;
win.dispatch('resize');
assert.ok(Math.abs(getMouseState().mousePxX - 6) < 1e-8);
assert.equal(getMouseState().mouseNdcX, -0.99);
win.innerWidth = 1000;
doc.exitPointerLock(); // browser Escape without a keydown
assert.equal(pauses, 1);
assert.equal(getMouseState().mouseNdcX, 0);
ctx.requestMouseCapture();
setGameActive(false);
grant();
assert.equal(doc.pointerLockElement, null, 'reject a late grant outside the flight');
setGameActive(true);
canvas.requestPointerLock = () => { throw new Error('denied'); };
ctx.requestMouseCapture();
canvas.dispatch('mousemove', { clientX: 725, clientY: 260 });
assert.equal(getMouseState().mousePxX, 725, 'ordinary mouse remains usable after denial');
inputOpts.pointerLock = false;
win.dispatch('blur');
console.log('PASS: optional pointer lock, both virtual controls, Escape, blur and fallback (#24)');

// ---------------------------------------------------------------------------
// 3. Issue #26: Primary fire (LMB / Space) fallback to cannons on cannon-only aircraft
// ---------------------------------------------------------------------------
inputOpts.controlMode = 'mouseaim';
const me262 = makePlane({ mgAmmo: 0, cannonAmmo: 400 });
const bf109 = makePlane({ mgAmmo: 1000, cannonAmmo: 200 });

// LMB on cannon-only aircraft fires cannons
canvas.dispatch('mousedown', { button: 0 });
readPlayerControls(me262, 0.016);
assert.equal(me262.fireCannon, true, 'LMB should fire cannons on cannon-only aircraft');
assert.equal(me262.fireMG, false, 'LMB should not set fireMG on cannon-only aircraft');

// LMB on mixed-armament aircraft fires only MGs
readPlayerControls(bf109, 0.016);
assert.equal(bf109.fireMG, true, 'LMB should fire MGs on mixed-armament aircraft');
assert.equal(bf109.fireCannon, false, 'LMB should not fire cannons on mixed-armament aircraft');
win.dispatch('mouseup', { button: 0 });

// Space on cannon-only aircraft fires cannons
win.dispatch('keydown', { code: 'Space', preventDefault() {} });
readPlayerControls(me262, 0.016);
assert.equal(me262.fireCannon, true, 'Space should fire cannons on cannon-only aircraft');
assert.equal(me262.fireMG, false);

// Space on mixed-armament aircraft fires only MGs
readPlayerControls(bf109, 0.016);
assert.equal(bf109.fireMG, true);
assert.equal(bf109.fireCannon, false);
win.dispatch('keyup', { code: 'Space' });

// RMB / KeyX still fire cannons on mixed-armament aircraft
canvas.dispatch('mousedown', { button: 2 });
readPlayerControls(bf109, 0.016);
assert.equal(bf109.fireMG, false);
assert.equal(bf109.fireCannon, true);
win.dispatch('mouseup', { button: 2 });

console.log('PASS: mouse-aim loop steering and inverted auto-level (#27), blur/mouseleave reset (#28), cannon-only primary fire (#26)');

// #25: Both input paths must consume look deltas without moving the virtual controls.
ctx.playerPlane = bf109;
for (const mode of ['mouseaim', 'mousejoy']) {
  for (const view of ['cockpit', 'chase']) {
    for (const locked of [false, true]) {
      inputOpts.controlMode = mode;
      inputOpts.cameraMode = view;
      doc.pointerLockElement = locked ? canvas : null;
      ctx.resetMouseInputs();
      const before = getMouseState();
      const code = locked ? 'AltRight' : 'AltLeft';
      win.dispatch('keydown', { code, preventDefault() {} });
      canvas.dispatch('mousemove', { movementX: 20, movementY: -10, clientX: 520, clientY: 290 });
      const target = axis => vm.runInContext(`${view}LookTarget${axis}`, ctx);
      assert.ok(target('Yaw') < 0);
      assert.ok(view === 'cockpit' ? target('Pitch') > 0 : target('Pitch') < 0);
      const look = [target('Yaw'), target('Pitch'), bf109.throttle];
      for (const deltaY of [-1, 1]) {
        canvas.dispatch('wheel', { deltaY, preventDefault() {} });
        assert.deepEqual([target('Yaw'), target('Pitch'), bf109.throttle], look);
      }
      assert.deepEqual(getMouseState(), before);
      readPlayerControls(bf109, 0.016);
      assert.ok(bf109.inPitch === 0 && bf109.inRoll === 0);

      // Simulate an in-progress pan. Release changes targets, not the rendered view.
      vm.runInContext(`${view}LookYaw = -0.02`, ctx);
      win.dispatch('keyup', { code });
      assert.equal(target('Yaw'), 0);
      assert.equal(target('Pitch'), 0);
      assert.ok(Math.abs(vm.runInContext(`${view}LookYaw`, ctx) + 0.02) < 1e-10);
      ctx.resetCockpitLook(true);
      ctx.resetChaseLook(true);
    }
  }
}
const throttle = bf109.throttle;
canvas.dispatch('wheel', { deltaY: 1, preventDefault() {} });
assert.equal(bf109.throttle, throttle - 0.05);
console.log('PASS: mouse-only Alt free look, steering isolation, wheel throttle and smooth release (#25)');

inputOpts.controlMode = 'mousejoy';
doc.pointerLockElement = canvas;
const stick = vm.runInContext('stickSettings', ctx);
const remaining = () => vm.runInContext('combatLeft', ctx);
const tick = () => readPlayerControls(bf109, 1 / 60);
stick.spring = false;
ctx.resetMouseInputs();
canvas.dispatch('mousemove', { movementX: 75, movementY: 75 });
for (let i = 0; i < 30; i++) tick();
const normalRoll = bf109.inRoll;
assert.ok(normalRoll > 0 && bf109.inYaw < 0);
keys.KeyQ = true;
tick();
assert.ok(bf109.inYaw > 0);
keys.KeyQ = false;
canvas.dispatch('mousedown', { button: 0 });
tick();
assert.equal(remaining(), 3);
assert.ok(bf109.fireMG);
for (let i = 0; i < 200; i++) tick();
assert.equal(remaining(), 3);
assert.ok(bf109.inRoll < normalRoll && bf109.inPitch < bf109.inRoll);
win.dispatch('mouseup', { button: 0 });
for (let i = 0; i < 120; i++) tick();
assert.ok(Math.abs(remaining() - 1) < 1e-8);
for (const code of ['Space', 'KeyX', 'KeyB']) {
  keys[code] = true;
  tick();
  assert.equal(remaining(), 3);
  keys[code] = false;
  tick();
}
canvas.dispatch('mousedown', { button: 2 });
tick();
assert.ok(bf109.fireCannon && remaining() === 3);
win.dispatch('mouseup', { button: 2 });
canvas.dispatch('mousemove', { movementX: 100, movementY: 100 });
for (let i = 0; i < 60; i++) tick();
assert.ok(bf109.inRoll > 0.999 && bf109.inPitch > 0.999);
for (let i = 0; i < 121; i++) tick();
assert.equal(remaining(), 0);
stick.spring = true;
canvas.dispatch('mousemove', { movementX: -75, movementY: -75 });
for (let i = 0; i < 10; i++) tick();
assert.equal(getMouseState().mjX, 0.5);
for (let i = 0; i < 30; i++) tick();
assert.ok(getMouseState().mjX < 0.5);
win.dispatch('keydown', { code: 'KeyR' });
tick();
assert.equal(bf109.inRoll, 0);
console.log('PASS: stick rudder, combat triggers, timeout, full travel, spring and recenter');
