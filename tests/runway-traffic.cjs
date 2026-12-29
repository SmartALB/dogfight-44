'use strict';

// Runs synchronously in the combat suite's Chromium page, without live AI ticks.
module.exports = function checkRunwayTraffic() {
  openHangar();
  const el = id => document.getElementById(id);
  el('opt-mode').value = 'duel';
  el('opt-runway-start').checked = false;
  selectedSpecId = 'spitfire';
  el('opt-rival').value = 'bf109';
  startArena();
  const [player, bot] = planes;
  if (planes.length !== 2 || bot.spec.id !== 'bf109') throw Error('Expected Bf 109 duel');

  for (const af of AIRFIELDS) {
    const check = (ok, label) => { if (!ok) throw Error(`${af.id}: ${label}`); };
    const point = (cross, along, height = 0) =>
      new THREE.Vector3(cross, height, along)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), af.angle)
        .add(new THREE.Vector3(af.x, af.y, af.z));
    const park = cross => player.spawn(point(cross, 0), af.angle, true);
    const approach = gear => {
      bot.spawn(point(0, 410, 30), af.angle);
      bot.airfieldPlan = { af, phase: 'final' };
      bot.speed = 1.3 * bot.spec.stallSpeed;
      bot.gearDown = true;
      bot.gearProgress = gear;
      updateAirfieldPilot(bot);
      return bot.airfieldPlan.phase;
    };

    park(40);
    check(approach(1) === 'final', 'parked aircraft on shoulder blocked final');
    check(!runwayAvailable(af, player), 'second approach allowed during final');
    park(0);
    updateAirfieldPilot(bot);
    check(bot.airfieldPlan.phase === 'goAround' && bot.throttle === 1, 'occupied strip ignored');
    check(runwayAvailable(af, player), 'reservation retained after go-around');
    park(40);
    check(approach(0.95) === 'goAround', 'continued final with unlocked gear');

    bot.spawn(point(0, 120), af.angle, true);
    bot.airfieldPlan = { af, phase: 'takeoff' };
    bot.speed = 40;
    updateAirfieldPilot(bot);
    check(bot.throttle === 1 && bot.wep, 'shoulder blocked takeoff');
    park(0);
    updateAirfieldPilot(bot);
    check(bot.airfieldPlan.phase === 'abort' && !bot.wep && bot.throttle === 0,
      'failed to brake for centerline obstruction');
    park(40);
    updateAirfieldPilot(bot);
    check(bot.airfieldPlan.phase === 'abort' && bot.throttle === 0, 'resumed shortened roll');
    for (let i = 0; i < 600 && bot.airfieldPlan.phase === 'abort'; i++) {
      bot.stepPhysics(1 / 60);
      updateAirfieldPilot(bot);
    }
    check(bot.alive && bot.speed < 10 && bot.airfieldPlan.phase === 'taxi', 'failed to backtrack');
  }
  return AIRFIELDS.map(af => af.id);
};
