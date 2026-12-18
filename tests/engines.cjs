// Engine damage: dead engines stop thrust, twins track both engines, fires burn.
const {chromium} = require('playwright-core');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

(async () => {
  const b = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium', args:['--enable-unsafe-swiftshader']});
  try {
    const page = await b.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, r => r.abort());
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    const log = await page.evaluate(() => {
      const check = (ok, msg) => { if (!ok) throw Error(msg); };
      const out = [];
      document.getElementById('opt-mode').value = 'team';
      llmPilot.enabled = false;
      startArena();
      const make = id => {
        const p = new Aircraft(900 + Math.floor(Math.random() * 1000), AIRCRAFT_SPECS[id], false, 'T');
        scene.remove(p.mesh);
        p.spawn(new THREE.Vector3(0, 1500, 0), 0, false);
        p.throttle = 1;
        return p;
      };
      // Hit only the engine: a large structure buffer keeps the airframe alive.
      const engineHit = (p, zone, amount = 900, attacker = null) => {
        p.hp = 1e6;
        p.takeDamage(amount, attacker, false, zone, true);
        p.hp = p.spec.hp;
      };
      // Level flight with a simple autopilot; returns altitude change after 60 s.
      const fly = (p, seconds = 60) => {
        const y0 = p.pos.y;
        for (let t = 0; t < seconds && p.alive; t += 1/60) {
          p.inPitch = Math.max(-1, Math.min(1, (p.stallReference * 1.5 - p.speed) * -0.04 - p.vel.y * 0.03 - p.angVelP * 0.6));
          p.inRoll = Math.max(-1, Math.min(1, -p.rollAngle * 1.5 - p.angVelR * 0.4));
          p.inYaw = 0;
          p.stepPhysics(1/60);
        }
        return p.pos.y - y0;
      };
      const rnd = Math.random;
      Math.random = () => 0.99; // no fire unless a test forces it

      // Single engine: destroyed engine means no thrust and a steady glide down.
      const spit = make('spitfire');
      check(!spit.isTwin && spit.parts.engineL === undefined, 'single has one engine');
      engineHit(spit, 'engine', 500);
      check(spit.parts.engine === 0 && spit.enginePower === 0, 'single engine destroyed');
      const spitDrop = fly(spit);
      check(spitDrop < -400, `single engine-out must sink, got ${spitDrop}`);
      out.push(`spitfire engine-out: ${Math.round(spitDrop)} m in 60 s`);

      for (const id of ['p38', 'me410', 'me262']) {
        const healthy = make(id);
        const healthyDrop = fly(healthy);
        // One engine shot out: half power, flies on, yaws toward the dead engine.
        const one = make(id);
        check(one.isTwin && one.parts.engineL === 100 && one.parts.engineR === 100, `${id} has two engines`);
        engineHit(one, 'engineL', 900);
        check(one.parts.engineL === 0 && one.parts.engineR === 100, `${id} left engine only`);
        check(one.enginePower === 0.5 && one.parts.engine === 50, `${id} half power`);
        one.inYaw = one.inPitch = one.inRoll = 0;
        for (let i = 0; i < 30; i++) one.stepPhysics(1/60);
        check(one.angVelY > 0, `${id} yaws toward dead left engine`);
        const mirror = make(id);
        engineHit(mirror, 'engineR', 900);
        mirror.inYaw = mirror.inPitch = mirror.inRoll = 0;
        for (let i = 0; i < 30; i++) mirror.stepPhysics(1/60);
        check(mirror.angVelY < 0, `${id} yaws toward dead right engine`);
        // Both engines out: no thrust at all, glide down like a single.
        const both = make(id);
        engineHit(both, 'engineL', 900);
        engineHit(both, 'engineR', 900);
        check(both.enginePower === 0 && both.parts.engine === 0, `${id} both engines out`);
        const bothDrop = fly(both);
        check(bothDrop < -400, `${id} with both engines out must sink, got ${bothDrop}`);
        out.push(`${id}: healthy ${Math.round(healthyDrop)} m, both out ${Math.round(bothDrop)} m`);
        // Flak's generic engine zone hits one side only.
        const flak = make(id);
        flak.takeDamage(30, null, true, 'engine', true);
        check((flak.parts.engineL < 100) !== (flak.parts.engineR < 100), `${id} flak hits one engine`);
      }

      // Hit zones: twin nacelles are engines, twin noses are guns; single noses are engines.
      const zoneAt = (p, x, z) => classifyHitZone(p, new THREE.Vector3(x, 0, z).applyQuaternion(p.quat).add(p.pos));
      const p38 = make('p38');
      p38.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7);
      check(zoneAt(p38, -2.5, -1.5) === 'engineL' && zoneAt(p38, 2.5, -1.5) === 'engineR', 'nacelle zones');
      check(zoneAt(p38, 0, -2.5) === 'fuselage', 'twin nose is not an engine');
      check(zoneAt(p38, 5.5, 0) === 'wingR' && zoneAt(p38, -2.5, 3) === 'wingL', 'twin wings');
      check(zoneAt(make('bf109'), 0, -2.5) === 'engine', 'single nose is the engine');

      // Fire: ignites when an engine is destroyed, burns structure, goes out.
      Math.random = () => 0;
      const burn = make('bf109');
      const shooter = planes.find(q => q.side !== burn.side) || planes[1];
      engineHit(burn, 'engine', 500, shooter);
      check(burn.engineFire > 0, 'destroyed engine can ignite');
      const fireTime = burn.engineFire;
      for (let i = 0; i < 60; i++) burn.stepPhysics(1/60);
      check(burn.hp < burn.spec.hp * 0.98 && burn.engineFire < fireTime, 'fire burns');
      for (let i = 0; i < 60 * 25 && burn.alive; i++) burn.stepPhysics(1/60);
      check(burn.alive && burn.engineFire === 0, 'fire burns out on a sturdy airframe');
      check(burn.hp > burn.spec.hp * 0.65 && burn.hp < burn.spec.hp * 0.75, `fire costs about 30% structure: ${burn.hp / burn.spec.hp}`);
      const dive = make('bf109');
      dive.engineFire = 12;
      dive.speed = dive.spec.maxSpeed;
      dive.updateEngineFire(1);
      check(dive.engineFire === 9, 'fast dive blows the fire out sooner');
      // A fire finishes a damaged aircraft and credits the shooter.
      const kills = shooter.kills;
      const doomed = make('bf109');
      engineHit(doomed, 'engine', 500, shooter);
      doomed.hp = doomed.spec.hp * 0.1;
      for (let i = 0; i < 60 * 10 && doomed.alive; i++) doomed.stepPhysics(1/60);
      check(!doomed.alive && doomed.dyingMode === 'engine_fire', 'fire kills');
      check(shooter.kills === kills + 1, 'shooter credited for fire kill');
      // Radials ignite less often.
      Math.random = () => 0.35;
      const radial = make('fw190');
      engineHit(radial, 'engine', 900);
      check(radial.parts.engine === 0 && radial.engineFire === 0, 'radial survives 35% roll');
      Math.random = rnd;

      // Ground service puts out fires and repairs both engines.
      const af = AIRFIELDS.find(a => a.side === 'allied');
      const shop = make('p38');
      shop.side = af.side;
      shop.spawn(new THREE.Vector3(af.x, 0, af.z), af.angle, true);
      shop.parts.engineL = 0; shop.parts.engineR = 40; shop.syncEngineParts();
      shop.engineFire = 1000; // would outlast the service unless servicing puts it out
      shop.throttle = shop.effThrottle = shop.speed = 0;
      for (let i = 0; i < 60 * 40; i++) shop.stepPhysics(1/60);
      check(shop.engineFire === 0 && shop.parts.engineL === 100 && shop.parts.engineR === 100 && shop.parts.engine === 100, 'service');

      // HUD shows both engines on twins and the fire warning.
      playerPlane.parts.engine = 100;
      const twinPlayer = make('me410');
      twinPlayer.isPlayer = true;
      twinPlayer.parts.engineL = 0; twinPlayer.syncEngineParts();
      const saved = playerPlane;
      playerPlane = twinPlayer;
      updateHUD(1/60);
      const badge = document.getElementById('pt-engine').textContent;
      const warn = document.getElementById('warn-temp');
      check(badge.includes('0·100%') && badge.includes('L·R'), `twin badge: ${badge}`);
      check(warn.style.display === 'block' && warn.textContent === L().warnEngineOutL, 'left engine warning');
      twinPlayer.engineFire = 5;
      updateHUD(1/60);
      check(warn.textContent === L().warnEngineFire && !warn.classList.contains('amber'), 'fire warning');
      playerPlane = saved;
      updateHUD(1/60);
      check(!document.getElementById('pt-engine').textContent.includes('L·R'), 'single badge');
      return out;
    });
    if (errors.length) throw Error(errors.join('\n'));
    console.log(log.join('\n'));
    console.log('PASS: engine damage, twin engines and engine fires');
  } finally {
    await b.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
