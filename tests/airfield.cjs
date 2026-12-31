const {chromium} = require('playwright-core');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

(async () => {
  const b = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium', args:['--enable-unsafe-swiftshader']});
  try {
    const page = await b.newPage();
    await page.route(/^https?:/, r => r.abort());
    await page.goto(pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    const rows = await page.evaluate(({scenario, trace}) => {
      const el = id => document.getElementById(id);
      el('opt-mode').value='duel';
      el('opt-inf-ammo').checked=false;
      llmPilot.enabled=false;
      const results=[];
      if (scenario==='traffic') {
        el('opt-mode').value='team';
        startArena();
        const [p,a,b,u,v]=planes;
        const af=AIRFIELDS[0];
        const park=(plane,x,z)=>plane.spawn(new THREE.Vector3(af.x+x,0,af.z+z),0,true);
        const check=(ok,msg)=>{if(!ok) throw Error(msg);};
        for (const other of planes) other.onGround=false;
        park(p,40,120); park(u,-40,0);
        check(runwayAvailable(af,a),'two parked on shoulders');
        park(v,40,-120);
        check(!runwayAvailable(af,a),'three must block');
        v.onGround=false;
        for(const plane of [a,b]) {
          plane.side=af.side;
          plane.spawn(new THREE.Vector3(af.x,330,af.z+2200),0,false);
          plane.airfieldPlan={af,phase:'return',side:1};
          updateAI(plane,1/60);
        }
        check(a.airfieldPlan.phase==='final' && b.airfieldPlan.phase!=='final','concurrent approach');
        a.pos.set(af.x,105,af.z+740);
        park(v,40,-120);
        updateAI(a,1/60);
        check(a.airfieldPlan.phase==='goAround','go around');
        v.onGround=false;
        // Otherwise stable, but too close to the threshold without down-lock.
        a.pos.set(af.x,af.y+30,af.z+410);
        a.airfieldPlan.phase='final';
        a.speed=a.spec.stallSpeed*1.3;
        a.gearDown=true;
        a.gearProgress=0.95;
        updateAirfieldPilot(a);
        check(a.airfieldPlan.phase==='goAround','go around with unlocked gear');
        park(u,0,0);
        check(!runwayAvailable(af,a),'blocked centerline');
        p.side=af.side;
        p.hp=p.spec.hp/2;
        p.parts.engine=60;
        p.mgAmmo=0;
        for(let i=0;i<120;i++) p.stepPhysics(1/60);
        check(p.repairing && p.hp>p.spec.hp/2 && p.hp<p.spec.hp &&
          p.parts.engine>60 && p.parts.engine<100 && p.mgAmmo>0 && p.mgAmmo<p.spec.mgAmmo,'partial service');
        const hp=p.hp,ammo=p.mgAmmo;
        p.throttle=1;
        p.speed=3;
        p.stepPhysics(1/60);
        check(!p.repairing && p.hp===hp && p.mgAmmo===ammo,'keep partial repairs');
        p.throttle=p.effThrottle=p.speed=0;
        for (let i=0;i<900;i++) p.stepPhysics(1/60);
        check(!p.repairing && p.serviceDeficit===0,'finish service');
        p.side='axis';
        p.hp=hp;
        p.stepPhysics(1/60);
        check(!p.repairing && p.hp===hp,'enemy runway');
        u.onGround=false;
        const roll=(z=120)=>{
          park(a,0,z);
          a.airfieldPlan={af,phase:'takeoff'};
          a.speed=40;
          updateAirfieldPilot(a);
        };
        park(p,25,0);
        roll();
        check(a.throttle===1 && a.wep,'shoulder must not interrupt takeoff');
        park(p,0,RUNWAY_START-130);
        roll(RUNWAY_START-30);
        check(a.throttle===0 && a.airfieldPlan.phase==='takeoff','hold near threshold without backtracking');
        park(p,0,0);
        roll();
        check(a.throttle===0 && !a.wep,'brake for centerline obstruction');
        park(p,25,0); // Clearing early must not restart a shortened roll.
        for(let i=0;i<600 && a.speed>=10;i++) {
          a.stepPhysics(1/60);
          updateAirfieldPilot(a);
        }
        check(a.alive && a.speed<10 && a.airfieldPlan.phase==='taxi','backtrack after aborted takeoff');
        for(let i=0;i<60*90 && a.alive && a.onGround && a.airfieldPlan.phase!=='takeoff';i++) {
          updateAirfieldPilot(a);
          a.stepPhysics(1/60);
        }
        check(a.airfieldPlan.phase==='takeoff' && a.pos.z-af.z>RUNWAY_START-10,'restart from threshold');
        for(let i=0;i<60*50 && a.alive && a.onGround;i++) {
          updateAirfieldPilot(a);
          a.stepPhysics(1/60);
        }
        check(a.alive && !a.onGround,'take off past parked aircraft');
        gameActive=false;
        return [['traffic & service','OK','']];
      }
      for (const id of Object.keys(AIRCRAFT_SPECS)) {
        if (trace && trace !== id) continue;
        el('opt-rival').value=id;
        startArena();
        // Use the duel picker for a deterministic aircraft, but team rules
        // for the sortie: duel pilots deliberately never return for service.
        gameMode='team';
        const a=planes[1];
        const field=AIRFIELDS.find(f=>f.side===a.side && (scenario==='rotated' ? f.angle : !f.angle));
        const c=Math.cos(field.angle), s=Math.sin(field.angle);
        const final=scenario==='final';
        const start = final ? new THREE.Vector3(field.x,330,field.z+2200) :
          new THREE.Vector3(field.x+1100*c-700*s,770,field.z-1100*s-700*c);
        if (scenario==='arena') start.set(0,700,0);
        a.spawn(start,final ? 0 : 1,false);
        a.mgAmmo=a.cannonAmmo=0;
        if (scenario==='damage') { a.parts.wingL=45; a.parts.engine=33; a.hp*=0.26; }
        let last,log=[],done=false;
        for(let i=0;i<60*240 && a.alive;i++) {
          updateAI(a,1/60);
          a.stepPhysics(1/60);
          const phase=a.airfieldPlan?.phase;
          if (phase!==last || (trace && i%180===0)) {
            const dx=a.pos.x-field.x,dz=a.pos.z-field.z;
            log.push(trace ? [i/60|0,phase,dx*c-dz*s,dx*s+dz*c,a.pos.y-28,a.speed,a.vel.y,a.rollAngle*57,a.pitchAngle*57].map(x=>typeof x==='number'?Math.round(x):x).join(' ') : phase);
          }
          last=phase;
          if (!phase) {
            done=!a.onGround && a.gearDown===!!a.spec.fixedGear && a.hp===a.spec.hp && a.parts.wingL===100 &&
              a.parts.engine===100 && a.mgAmmo===a.spec.mgAmmo && a.cannonAmmo===a.spec.cannonAmmo;
            break;
          }
        }
        results.push([id,done?'OK':a.alive?'timeout':'crash',log.slice(0,55).join(trace?'\n':' ')]);
      }
      gameActive=false;
      return results;
    }, {scenario:process.argv[2],trace:process.argv[3]});
    for (const row of rows) console.log(...row);
    if (rows.some(r=>r[1]!=='OK')) process.exitCode=1;
  } finally {await b.close();}
})();
