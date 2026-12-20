'use strict';

// Optional hardware test. Run with the local arena empty and already listening.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { summarize } = require('../server/report.cjs');
const tunnelTest = process.argv.includes('--ssh-test');
const origin = tunnelTest ? 'http://127.0.0.1:18045' : 'http://127.0.0.1:8045';
const browsers = [], pages = [], errors = [], reports = [];
const both = fn => Promise.all(pages.map(fn));
const delays = tunnelTest ? [0, 50, 100, 200] : [0, 30, 50, 100, 200];
const pairs = [['spitfire','hurricane'], ['bf109','p51'], ['fw190','p47'], ['yak3','zero'], ['la7','me262']];

// Delay message delivery in the receiving browser, never signaling, system
// networking or the sender's real RTCDataChannel buffer. Keep ordered events FIFO.
function installHarness(divisor) {
  const create = RTCPeerConnection.prototype.createDataChannel;
  RTCPeerConnection.prototype.createDataChannel = function (...args) {
    const channel = create.apply(this, args);
    const delay = window.extraRTT / 2;
    if (delay) {
      channel.addEventListener('message', event => {
        event.stopImmediatePropagation();
        setTimeout(() => channel.onmessage?.(event), delay);
      });
    }
    return channel;
  };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = callback => {
    if (callback.name !== 'animate') return raf(callback);
    let remaining = divisor;
    return raf(function frame(time) {
      if (--remaining) return raf(frame);
      window.drawn++;
      callback(time);
    });
  };
}

async function pilot(divisor) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    headless: true,
    args: ['--enable-gpu', '--use-angle=vulkan', '--enable-features=Vulkan',
      '--use-cmd-decoder=passthrough', '--disable-software-rasterizer']
  });
  browsers.push(browser);
  const page = await browser.newPage({ viewport: { width: 960, height: 720 }, serviceWorkers: 'block' });
  pages.push(page);
  page.setDefaultTimeout(15000);
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(installHarness, divisor);
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/js/killminer.js') return route.fulfill({ contentType: 'application/javascript', body: '' });
    if (url.pathname.startsWith('/api/kill-mine')) {
      errors.push('Unexpected mining request');
      return route.abort();
    }
    if (url.pathname === '/api/telemetry') {
      const row = request.postDataJSON();
      if (row.reason !== 'sample') reports.push({ ...row, seat: pages.indexOf(page) + 1 });
      return route.fulfill({ status: 204 });
    }
    return route.continue();
  });
  await page.goto(origin);
  const device = await page.evaluate(() => {
    if (typeof triggerKillMine !== 'undefined') throw Error('Mining not disabled');
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  });
  console.log(device);
  assert.ok(device && !/swiftshader|llvmpipe|softpipe|software|lavapipe/i.test(device), 'Hardware WebGL required');
  await page.selectOption('#opt-mode', 'flight');
  await page.selectOption('#opt-control', 'keyboard');
  // The read-only tunnel hides disk logging; reports stay in Playwright memory.
  if (tunnelTest) await page.evaluate(() => { document.getElementById('opt-flight-log').checked = true; });
  else await page.check('#opt-flight-log');
}

async function duel(pair, delay) {
  reports.length = 0;
  await both(async (page, i) => {
    const index = await page.evaluate(([id, rtt]) => {
      window.extraRTT = rtt;
      return Object.values(nationalFleets).flat().findIndex(s => s.id === id);
    }, [pair[i], delay]);
    assert.ok(index >= 0);
    await page.locator('.plane-card').nth(index).click();
    await page.click('#btn-launch');
  });
  await both(p => p.waitForFunction(() => flight.ready));
  await both(async p => {
    await p.evaluate(() => {
      window.drawn = 0;
      window.steps = 0;
      window.begin = performance.now();
      const physics = playerPlane.stepPhysics.bind(playerPlane);
      playerPlane.stepPhysics = dt => { window.steps++; window.lastStep = performance.now(); return physics(dt); };
    });
    await p.keyboard.down('Space');
    await p.keyboard.down('x');
  });
  await both(p => p.waitForFunction(() => !playerPlane.alive || !planes[1].alive));
  await both(async p => {
    await p.keyboard.up('Space');
    await p.keyboard.up('x');
  });
  const rates = await both(p => p.evaluate(() => ({
    fps: Math.round(1000 * window.drawn / (performance.now() - window.begin)),
    hz: Math.round(1000 * window.steps / (window.lastStep - window.begin))
  })));
  // Let in-flight shots resolve before pressing Enter, including mutual kills.
  await both(p => p.waitForFunction(() => !playerPlane.alive || !projectiles.some(pr => pr.owner !== playerPlane)));
  await both(async p => {
    if (await p.evaluate(() => !playerPlane.alive)) await p.keyboard.press('Enter');
  });
  await both(p => p.waitForFunction(() => gameActive && playerPlane.alive && planes[1]?.alive));
  // Both ordered streams must drain before disconnecting. A peer can still
  // appear alive locally if its down and respawn events are both in transit.
  const barrier = await both(p => p.evaluate(() => performance.now()));
  await both((p,i) => p.waitForFunction(t => performance.now() >= t, barrier[i] + delay + 250));
  const finished = pages.map(p => p.waitForResponse(r => r.url().endsWith('/api/telemetry') &&
    r.request().postDataJSON().reason !== 'sample'));
  await pages[0].evaluate(() => openHangar());
  await pages[1].waitForFunction(() => !flight.ready);
  await pages[1].evaluate(() => openHangar());
  await Promise.all(finished);
  assert.deepEqual(errors, []);
  assert.equal(reports.length, 2);
  if (!summarize(reports).includes('counts agree')) console.error({pair, delay, reports});
  assert.match(summarize(reports), /counts agree/);
  assert.ok(reports.every(r => r.shots && r.pings && r.rttAvg >= delay - 3 && r.deaths === r.respawns));
  const kills = reports.reduce((n, r) => n + r.kills, 0);
  assert.ok(kills && kills === reports.reduce((n, r) => n + r.deaths, 0));
  assert.ok(rates.every(r => Math.abs(r.hz - 60) < 6), JSON.stringify(rates));
  return { pair: pair.join('/'), delay, fps: rates.map(r=>r.fps).join('/'), hz: rates.map(r=>r.hz).join('/'), kills,
    rtt: reports.map(r => r.rttAvg).join('/'), delta: reports.map(r => r.correctionM).join('/') };
}

(async () => {
  await pilot(1);
  await pilot(process.argv.includes('--mixed') ? 4 : 1);
  const results = [];
  for (const delay of delays) {
    for (const pair of tunnelTest || process.argv.includes('--full') ? pairs : pairs.slice(0, 1)) {
      results.push(await duel(pair, delay));
    }
  }
  console.table(results);
  console.log(`PASS: ${results.length} hardware duels; no mining requests`);
})().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => Promise.all(browsers.map(b => b.close())));
