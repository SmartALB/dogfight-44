'use strict';

const assert = require('node:assert/strict');

module.exports = function chromiumRenderer({ defaultSoftware = false } = {}) {
  const gpu = process.argv.includes('--gpu');
  const cpu = process.argv.includes('--software');
  assert.ok(!(gpu && cpu), 'Select only one renderer');
  const software = cpu || (!gpu && (defaultSoftware || !!process.env.CI));
  // Headless Chromium's Linux GL autodetection needs an X display.
  const vulkan = process.platform === 'linux' && (gpu || !process.env.DISPLAY);
  const flags = software
    ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    : ['--enable-gpu', '--disable-software-rasterizer',
       ...(vulkan ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--use-cmd-decoder=passthrough'] : [])];

  async function logRenderer(evaluate, requireHardware = !software) {
    const name = await evaluate(`(() => {
      const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    })()`);
    console.log('Renderer:', name);
    if (requireHardware) assert.doesNotMatch(name, /swiftshader|llvmpipe|softpipe|lavapipe|software/i);
    return name;
  }
  return { flags, software, logRenderer };
};
