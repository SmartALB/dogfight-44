'use strict';

// Run synchronously inside the hangar page so actual animation frames cannot
// interrupt the synthetic timing windows. The WebGL drawing buffer is real.
module.exports = function checkGraphics(software) {
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const el = id => document.getElementById(id);
  const select = el('opt-graphics');
  const choose = value => {
    select.value = value;
    select.dispatchEvent(new Event('change'));
  };
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const full = renderer.getPixelRatio();
  const scale = percent => {
    check(Math.abs(renderer.getPixelRatio() - full * percent / 100) < 1e-6, 'scale ' + percent);
    check(canvas.clientWidth === width && canvas.clientHeight === height, 'CSS viewport changed');
    check(canvas.width === Math.floor(width * renderer.getPixelRatio()), 'drawing buffer width');
    check(el('graphics-size').textContent.includes(`${canvas.width} × ${canvas.height}`), 'resolution label');
  };
  check(select.value === 'auto', 'graphics default');
  check(el('graphics-renderer').textContent.includes('WebGL'), 'WebGL version');
  check(el('graphics-warning').hidden !== software, 'software rendering warning');
  let now = 0;
  function run(fps, seconds) {
    flightGraphics.frame(now, true);
    for (let i = 1; i <= fps * seconds; i++) flightGraphics.frame(now + i * 1000 / fps, true);
    now += seconds * 1000;
  }
  run(15, 2);
  scale(100);
  flightGraphics.frame(now, false);
  run(15, 2);
  scale(100);
  run(15, 2);
  scale(85);
  run(30, 8);
  scale(85);
  run(60, 8);
  scale(100);
  choose('70');
  run(10, 8);
  scale(70);
  check(localStorage.getItem('dogfight44_graphics') === '70', 'graphics setting not saved');
  choose('auto');
  scale(100);
  return el('graphics-status').textContent;
};
