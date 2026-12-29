'use strict';

// Only scale the WebGL drawing buffer. DOM controls and HUD canvases keep
// their own sizes. Never persist or transmit the renderer string.
const flightGraphics = (() => {
  const el = id => document.getElementById(id);
  const panel = el('graphics-panel');
  const select = el('opt-graphics');
  const key = 'dogfight44_graphics';
  const scales = [100, 85, 70, 55];
  let level = 0, start = null, frames = 0, slow = 0, fast = 0;
  let device = '', api = '', status = 'graphicsUnknown';

  function diagnose() {
    const gl = renderer.getContext();
    api = gl.getParameter(gl.VERSION)?.startsWith('WebGL 2') ? 'WebGL 2' : 'WebGL 1';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    device = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '' : '';
    // Generic renderer strings alone do not prove hardware acceleration.
    const software = /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render driver|\bwarp\b/i.test(device);
    const hardware = /nvidia|geforce|radeon|\bAMD\b|intel|adreno|mali|apple (gpu|[am]\d)|powervr|xclipse/i.test(device);
    status = software ? 'graphicsSoftware' : hardware ? 'graphicsHardware' : 'graphicsUnknown';
    panel.classList.toggle('software', software);
    el('graphics-warning').hidden = !software;
  }

  function refresh() {
    const labels = L().hangar;
    el('graphics-status').textContent = labels[status];
    el('graphics-renderer').textContent = `${api} · ${device || labels.graphicsUnknown}`;
    el('graphics-size').textContent = `${canvas.width} × ${canvas.height} · ${scales[level]} %`;
  }

  function reset() {
    start = null;
    frames = slow = fast = 0;
  }

  function apply() {
    reset();
    const ratio = Math.min(window.devicePixelRatio || 1, 2) * scales[level] / 100;
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    refresh();
  }

  function choose() {
    level = Math.max(0, scales.indexOf(Number(select.value)));
    apply();
  }

  function frame(now, active) {
    if (!active || document.hidden) {
      if (start !== null) reset();
      return;
    }
    if (start === null) { start = now; return; }
    const elapsed = now - start;
    frames++;
    if (elapsed < 2000) return;
    const fps = frames * 1000 / elapsed;
    start = now;
    frames = 0;
    el('graphics-fps').textContent = fps.toFixed(1);
    if (select.value !== 'auto') return;

    // Require two slow windows to reduce detail, four fast ones to restore
    // it. A single hitch or a 30 Hz display should not trigger a resize.
    slow = fps < 28 ? slow + 1 : 0;
    fast = fps > 52 ? fast + 1 : 0;
    if (slow >= 2 && level < scales.length - 1) {
      level++;
      apply();
    } else if (fast >= 4 && level > 0) {
      level--;
      apply();
    }
  }

  try {
    const saved = localStorage.getItem(key);
    if (scales.some(n => String(n) === saved)) select.value = saved;
  } catch {}
  select.addEventListener('change', () => {
    choose();
    try { localStorage.setItem(key, select.value); } catch {}
  });
  document.addEventListener('visibilitychange', reset);
  canvas.addEventListener('webglcontextrestored', () => { diagnose(); apply(); });
  diagnose();
  choose();
  return { frame, refresh, resize: apply };
})();
