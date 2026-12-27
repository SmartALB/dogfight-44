'use strict';

const fs = require('node:fs');
const vm = require('node:vm');

// Use the shipped Three.js meshes and physics. Only texture painting, sound
// and interactions with the surrounding arena are outside this test.
const noop = () => {};
const gradient = () => ({ addColorStop: noop });
function canvas() {
  const paint = new Proxy({
    createLinearGradient: gradient, createRadialGradient: gradient,
    measureText: text => ({ width: text.length * 8 })
  }, { get: (obj, key) => obj[key] ?? noop });
  return { getContext: () => paint };
}
const ctx = vm.createContext({
  console, AbortController, document: { createElement: canvas },
  sound: { stopGear: noop }, inputOpts: {}, gameMode: 'team',
  getTerrainHeight: () => 0, checkFlakContact: () => false,
  L: () => ({ causes: { wingLoss: 'wing loss' } })
});
ctx.window = ctx;
for (const filename of ['three.min.js', 'js/specs.js', 'js/models.js', 'js/aircraft.js']) {
  vm.runInContext(fs.readFileSync(filename, 'utf8'), ctx, { filename });
}
const { Aircraft, specs } = vm.runInContext('({ Aircraft, specs: AIRCRAFT_SPECS })', ctx);
const { THREE } = ctx;
ctx.scene = new THREE.Scene();
module.exports = { Aircraft, specs, THREE, ctx, noop };
