// Repeat the 12 short and two long AI-only battles, without a renderer or network.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage();
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    const rows = await page.evaluate(() => {
      const el = id => document.getElementById(id);
      el('opt-bots').value = 20;
      el('opt-ai-diff').value = 'veteran';
      el('opt-flak').checked = el('opt-friendly-fire').checked = true;
      llmPilot.enabled = false;
      const rows = [];
      let clock = 0;
      performance.now = () => clock;
      for (const mode of ['team','ffa']) for (const unlimited of [false,true]) {
        for (let n = 0; n < (unlimited ? 3 : 4); n++) {
          let seed = 12345 + n;
          Math.random = () => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296);
          const hz = n === 3 ? 60 : 30, duration = n === 3 ? 600 : 360;
          const dt = 1 / hz;
          clock = 0;
          el('opt-mode').value = mode;
          el('opt-inf-ammo').checked = unlimited;
          startArena();
          playerPlane.isPlayer = false;
          const row = {mode, unlimited, n, returns:0, approaches:0, landed:0, serviced:0, launches:0, lost:0};
          for (let i=0; i<hz*duration; i++) {
            clock = i * 1000 / hz;
            const alive = planes.filter(a => a.alive);
            if (!alive.some(a => isHostile(alive[0], a))) break;
            for (const a of alive) {
              const phase = a.airfieldPlan?.phase, ground = a.onGround, repairing = a.repairing;
              updateAI(a,dt);
              if (!phase && a.airfieldPlan) row.returns++;
              if (phase !== 'final' && a.airfieldPlan?.phase === 'final') row.approaches++;
              a.stepPhysics(dt);
              if (!ground && a.onGround) row.landed++;
              if (ground && !a.onGround) row.launches++;
              if (!repairing && a.repairing) row.serviced++;
              if (!Number.isFinite(a.pos.length())) throw Error('Invalid position');
            }
            checkAircraftCollisions();
            updateProjectiles(dt);
            updateParticles(dt);
            updateFlak(dt);
            for (const a of alive) {
              if (!a.alive && ['return','hold','final','goAround'].includes(a.airfieldPlan?.phase)) row.lost++;
            }
          }
          if (typeof airfieldStats !== 'undefined') {
            for (const key of ['returns','landed','launches','lost']) {
              const count = airfieldStats.allied[key] + airfieldStats.axis[key];
              if (count !== row[key]) throw Error(`${mode} ${n}: ${key} ${count} != ${row[key]}`);
            }
          }
          rows.push(row);
          gameActive = false;
        }
      }
      return rows;
    });
    const total = {};
    for (const k of Object.keys(rows[0]).slice(3)) total[k] = rows.reduce((sum,r) => sum+r[k],0);
    console.table([...rows, total]);
  } finally { await browser.close(); }
})();
