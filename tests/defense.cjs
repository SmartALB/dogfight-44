// Run with Node, playwright-core and Chromium. Set CHROMIUM to override the binary.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage();
    await page.route(/^https?:/, route => route.abort());
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    const results = await page.evaluate(async mock => {
      const el = id => document.getElementById(id);
      el('opt-mode').value = 'duel';
      el('opt-ai-diff').value = 'legend';
      llmPilot.enabled = mock;
      let clock = 5000, reply, calls = 0, accepted = 0;
      if (mock) {
        performance.now = () => clock;
        llmPilot.model = 'qwen/qwen3-4b-2507';
        window.fetch = (_, opts) => new Promise(resolve => {
          if (reply) throw Error('Overlapping requests');
          const body = JSON.parse(opts.body);
          const state = JSON.parse(body.messages[1].content);
          if (!state.intent || body.reasoning_effort || !state.options.length) throw Error('Bad prompt');
          calls++;
          reply = { due: clock + 300, resolve };
        });
      }
      const results = [];
      const v = new THREE.Vector3(), f = new THREE.Vector3(), q = new THREE.Quaternion();
      const clamp = x => Math.max(-1, Math.min(1, x));
      for (const id of Object.keys(AIRCRAFT_SPECS)) {
        el('opt-rival').value = id;
        const row = { id, runs: 0, escaped: 0, reversed: 0, firing: 0, lost: 0 };
        for (const gap of [180, 400, 600]) for (const gain of [0, 45]) {
          let seed = gap + gain;
          Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
          reply = null;
          startArena();
          const a = planes[1], p = playerPlane;
          if (a.spec.id !== id) throw Error(`Missing aircraft: ${id}`);
          a.spawn(new THREE.Vector3(0, 1400, 0), 0, false);
          p.spawn(new THREE.Vector3(0, 1400, gap), 0, false);
          p.speed = a.speed + gain;
          p.vel.set(0, 0, -p.speed);
          let safe = 0, tail = 0, escaped = false, reversed = false, firing = false;
          // Fixed pursuit controller, no bullets. Count sustained changes, not single frames.
          for (let i = 0; i < 60 * 20 && a.alive && p.alive; i++) {
            v.subVectors(a.pos, p.pos).normalize();
            const aim = v.dot(f.set(0, 0, -1).applyQuaternion(p.quat));
            const ahead = -v.dot(f.set(0, 0, -1).applyQuaternion(a.quat));
            safe = aim < 0.8 ? safe + 1 : 0;
            tail = aim < -0.5 && ahead > 0.7 && p.pos.distanceTo(a.pos) < 1000 ? tail + 1 : 0;
            escaped ||= safe >= 60;
            reversed ||= tail >= 30;
            v.applyQuaternion(q.copy(p.quat).invert());
            p.inRoll = clamp(2 * Math.atan2(v.x, Math.max(0.1, v.y)));
            p.inPitch = clamp(v.y * 3);
            p.inYaw = clamp(-v.x);
            p.throttle = 1;
            if (mock) {
              clock += 1000 / 60;
              if (reply && clock >= reply.due) {
                // Deliberately keep returning the same index to exercise stale decisions.
                const content = '{"m":2,"t":1,"f":false}';
                reply.resolve({ok:true, json:()=>({choices:[{message:{content}}]})});
                reply = null;
                for (let j = 0; j < 5; j++) await Promise.resolve();
                if (llmPilot.lastAccepted === clock) accepted++;
              }
            }
            updateAI(a, 1 / 60);
            if (a.pilotPlan?.step === 'brakeTurn' && a.throttle > 0.41 &&
                !a.duelState.counter && a.speed > a.stallReference * 1.4) throw Error('Brake overridden');
            firing ||= a.fireMG || a.fireCannon;
            a.stepPhysics(1 / 60);
            p.stepPhysics(1 / 60);
            if (!Number.isFinite(a.pos.length())) throw Error(id);
          }
          row.runs++;
          row.escaped += +escaped;
          row.reversed += +reversed;
          row.firing += +firing;
          row.lost += +!a.alive;
        }
        results.push(row);
      }
      gameActive = false;
      const total = { id: 'total' };
      for (const key of ['runs','escaped','reversed','firing','lost']) {
        total[key] = results.reduce((sum, r) => sum + r[key], 0);
      }
      if (mock && (!calls || !accepted)) throw Error('No simulated decisions accepted');
      return [...results, total];
    }, process.argv.includes('--mock'));
    console.table(results);
    const total = results.at(-1);
    if (total.escaped <= 23 || !total.reversed || !total.firing || total.lost) throw Error('Defense regression');
  } finally { await browser.close(); }
}
run().catch(err => { console.error(err); process.exitCode = 1; });
