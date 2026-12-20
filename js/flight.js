'use strict';

// Only the local test server provides signaling. No requests in single player.
const sshFlightTest = location.origin === 'http://127.0.0.1:18045';
if ((location.origin === 'http://127.0.0.1:8045' || sshFlightTest) && window.RTCPeerConnection) {
  document.getElementById('opt-mode').add(new Option(L().modeFlight, 'flight'));
}

const flight = (() => {
  let session = null;
  let status = 'waiting';

  function display() {
    const rival = session?.remote;
    document.getElementById('hud-score-left').textContent = rival ? `${L().you} ${playerPlane.kills}` : 'WebRTC';
    document.getElementById('hud-score-right').textContent = rival ? `${rival.callsign} ${rival.kills}` : L().flightStatus[status];
  }

  function stop(reason) {
    if (!session) return;
    const old = session;
    old.log?.stop(reason);
    session = null;
    clearTimeout(old.timeout);
    clearTimeout(old.closeTimer);
    old.events.close();
    old.peer.close();
    if (old.remote) {
      scene.remove(old.remote.mesh);
      planes.splice(1, 1);
      clearRounds();
    }
    if (reason) {
      status = reason;
      display();
    }
  }

  function clearRounds() {
    for (const p of projectiles) scene.remove(p.mesh);
    projectiles.length = 0;
  }

  function spawnAtSeat(p, slot) {
    p.spawn(new THREE.Vector3(0, 700, slot ? -750 : 750), slot ? Math.PI : 0);
  }

  function send(event) {
    const channel = session?.combat;
    if (channel?.readyState !== 'open') return;
    if (channel.bufferedAmount > 65536) return stop('error');
    const data = JSON.stringify(event);
    channel.send(data);
    if (session.log) session.log.stats.sentBytes += data.length;
  }

  // Only the target simulates damage. This is a trusted local duel, not proof
  // of a kill: neither side can authorize mining or payouts via this channel.
  function shot(pos, vel, cannon) {
    const s = session;
    if (s?.log) s.log.stats.shots++;
    if (s?.remote?.alive) send(['shot', s.remoteLife, cannon, ...pos.toArray(), ...vel.toArray()]);
  }

  function respawn() {
    const s = session;
    if (!s?.remote) return false;
    clearRounds();
    s.credit = 0;
    spawnAtSeat(playerPlane, s.slot);
    send(['spawn', ++s.life]);
    return true;
  }

  function combatEvent(s, data) {
    if (typeof data !== 'string' || data.length > 512) return;
    if (s.log) s.log.stats.receivedBytes += data.length;
    let packet;
    try { packet = JSON.parse(data); } catch { return; }
    if (!Array.isArray(packet)) return;
    const [type, life, value, ...coords] = packet;
    if (type === 'ping' && Number.isFinite(life)) return send(['pong', life]);
    if (type === 'pong') return s.log?.pong(life);
    const r = s.remote;
    if (!r) return;
    if (type === 'down' && s.log && (life < s.remoteLife || (life === s.remoteLife && !r.alive))) {
      s.log.stats.duplicateDown++;
    }
    if (type === 'shot') {
      if (life !== s.life || !playerPlane.alive || !r.alive || typeof value !== 'boolean' ||
          coords.length !== 6 || !coords.every(Number.isFinite) || projectiles.length >= 1000) return;
      const spec = r.spec;
      if (!(value ? spec.cannonAmmo : spec.mgAmmo)) return;
      const pos = new THREE.Vector3().fromArray(coords);
      const vel = new THREE.Vector3().fromArray(coords, 3);
      if (pos.distanceTo(r.pos) > 250 || vel.length() > 2000) return;
      const gravity = value ? (spec.cannonGravity ?? 1.15) : (spec.mgGravity ?? 1);
      launchRound(r, pos, vel, value, gravity, value ? spec.cannonDmg : spec.mgDmg);
    } else if (type === 'spawn' && !r.alive && life === s.remoteLife + 1) {
      s.remoteLife = life;
      spawnAtSeat(r, 1 - s.slot);
      s.pos.copy(r.pos);
      s.vel.copy(r.vel);
      s.quat.copy(r.quat);
      s.time = performance.now();
      s.renderTime = s.time;
    } else if (life === s.remoteLife && r.alive) {
      if (type === 'down' && typeof value === 'boolean') {
        r.kill(value ? playerPlane : null, value ? L().causes.structural : L().causes.ground);
        lockedTargetId = null;
      } else if (type === 'hit' && ['fuselage','wingL','wingR','tail','engine','engineL','engineR','cockpit'].includes(value)) {
        if (s.log) s.log.stats.hits++;
        sound.playHit(false);
        showHitMarker(value.startsWith('engine') ? 'engine' : value);
      }
    }
  }

  function receive(s, data) {
    if (typeof data !== 'string' || data.length > 512) return;
    let packet;
    try { packet = JSON.parse(data); } catch { return; }
    if (!Array.isArray(packet) || packet.length !== 14) return;
    const [seq, id, life, hp, ...values] = packet;
    if (life !== s.remoteLife || !Number.isFinite(hp)) return;
    if (!Number.isSafeInteger(seq) || seq <= s.received || typeof id !== 'string' ||
        !Object.hasOwn(AIRCRAFT_SPECS, id) || !values.every(v => Number.isFinite(v) && Math.abs(v) < 1e6) ||
        Math.abs(Math.hypot(...values.slice(6)) - 1) > 0.01) return;
    if (s.log) {
      s.log.stats.receivedBytes += data.length;
      s.log.movement(seq, values);
    }
    s.received = seq;
    s.time = performance.now();
    s.pos.fromArray(values);
    s.vel.fromArray(values, 3);
    s.quat.fromArray(values, 6).normalize();
    if (!s.remote) {
      s.remote = new Aircraft(1, AIRCRAFT_SPECS[id], false, `Pilot ${2 - s.slot}`);
      s.remote.spawn(s.pos, 0);
      s.remote.quat.copy(s.quat);
      s.remote.syncMesh();
      s.renderTime = s.time;
      planes.push(s.remote);
      if (s.logging) {
        s.log = flightLog(s, send);
        s.log.probe();
      }
      clearTimeout(s.timeout);
      status = 'live';
      display();
    }
    s.remote.hp = Math.max(0, Math.min(hp, s.remote.spec.hp));
  }

  function start() {
    status = 'waiting';
    display();
    const peer = new RTCPeerConnection({ iceServers: [] });
    const logging = document.getElementById('opt-flight-log').checked;
    const events = new EventSource(logging ? '/api/flight?log=1' : '/api/flight');
    const channel = peer.createDataChannel('flight', {
      negotiated: true, id: 0, ordered: false, maxRetransmits: 0
    });
    // Keep ordered shots and life transitions independent of lossy motion.
    const combat = peer.createDataChannel('combat', { negotiated: true, id: 1 });
    const s = session = {
      combat, logging, life: 0, remoteLife: 0, credit: 0,
      peer, events, channel, received: -1, seq: 0, next: 0,
      pos: new THREE.Vector3(), vel: new THREE.Vector3(),
      target: new THREE.Vector3(), quat: new THREE.Quaternion()
    };
    const fail = () => { if (session === s) stop('error'); };
    events.onerror = fail;
    // Chromium may report SCTP transport errors before the signaling stream
    // delivers the peer's normal departure. Give that message precedence.
    const closing = () => {
      if (session === s && !s.closeTimer) s.closeTimer = setTimeout(fail, 1500);
    };
    channel.onerror = combat.onerror = channel.onclose = combat.onclose = closing;
    combat.onmessage = e => { if (session === s) combatEvent(s, e.data); };
    channel.onmessage = e => { if (session === s) receive(s, e.data); };
    // Send the complete description once ICE gathering finishes (no trickling).
    peer.onicecandidate = async e => {
      if (e.candidate || session !== s) return;
      try {
        const res = await fetch('/api/flight', {
          method: 'POST', headers: { 'X-Seat': s.token }, body: JSON.stringify(peer.localDescription)
        });
        if (!res.ok) fail();
      } catch { fail(); }
    };
    events.onmessage = async e => {
      if (session !== s) return;
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'left' || msg.type === 'full') return stop(msg.type);
        if (msg.type === 'seat') {
          s.slot = msg.slot;
          s.token = msg.token;
          spawnAtSeat(playerPlane, s.slot);
          return;
        }
        clearTimeout(s.timeout);
        s.timeout = setTimeout(fail, 20000);
        if (msg.type === 'sdp') {
          await peer.setRemoteDescription(JSON.parse(msg.body));
          if (peer.remoteDescription.type === 'answer') return;
        }
        await peer.setLocalDescription();
      } catch { fail(); }
    };
  }

  // Use 60 Hz for both aircraft and ballistics. Never replay a hidden tab's
  // entire backlog or accumulate time while waiting for the other pilot.
  const step = 1 / 60;
  function simulate(s, elapsed) {
    if (!s.remote || s.combat.readyState !== 'open' || paused || !gameActive) {
      s.credit = 0;
      return;
    }
    s.credit += Math.min(elapsed, 0.25);
    while (s.credit + 1e-9 >= step && gameActive && playerPlane.alive) {
      s.credit -= step;
      readPlayerControls(playerPlane, step);
      playerPlane.stepPhysics(step);
      updateProjectiles(step);
    }
  }

  function tick(now, elapsed) {
    const s = session;
    if (!s || s.channel.readyState !== 'open') return;
    simulate(s, elapsed);
    if (session !== s) return;
    if (now >= s.next && s.channel.bufferedAmount < 4096) {
      const p = playerPlane;
      const velocity = paused ? [0, 0, 0] : p.vel.toArray();
      const data = JSON.stringify([s.seq++, p.spec.id, s.life, p.hp, ...p.pos.toArray(), ...velocity, ...p.quat.toArray()]);
      s.channel.send(data);
      if (s.log) s.log.stats.sentBytes += data.length;
      // Preserve the phase at refresh rates which don't divide evenly by 20 Hz.
      s.next = now - s.next >= 50 ? now + 50 : s.next + 50;
    }
    const r = s.remote;
    if (!r) return;
    // Advance the displayed plane at its previous velocity first. Blend the
    // prediction error, not the entire motion (which would add a speed-dependent lag).
    const age = Math.max(0, (now - s.time) / 1000);
    if (age > 10) return stop('left');
    if (!r.alive) return;
    const dt = Math.max(0, (now - s.renderTime) / 1000);
    s.renderTime = now;
    const coast = Math.max(0, dt - Math.max(0, age - 0.15));
    r.pos.addScaledVector(r.vel, coast);
    s.target.copy(s.pos).addScaledVector(s.vel, Math.min(0.15, age));
    const snap = r.pos.distanceToSquared(s.target) > 100 * 100;
    const blend = snap ? 1 : 1 - Math.exp(-25 * dt);
    r.pos.lerp(s.target, blend);
    r.quat.slerp(s.quat, blend);
    r.vel.copy(s.vel);
    r.speed = r.vel.length();
    const twins = r.propGroup.userData.twinProps;
    if (twins) {
      twins[0].rotation.z += dt * 30;
      twins[1].rotation.z += dt * (r.spec.twinBoom ? -30 : 30);
    } else r.propGroup.rotation.z += dt * 30;
    r.syncMesh();
  }

  window.addEventListener('pagehide', () => stop('left'));
  return {
    start, stop, tick, display, shot, respawn,
    hit(zone) { if (session) send(['hit', session.life, zone]); },
    damage(zone, amount) { session?.log?.damage(zone, amount); },
    down(attacker, reason) {
      session?.log?.death(reason);
      if (session) send(['down', session.life, attacker === session.remote]);
    },
    get ready() { return !!session?.remote && session.combat.readyState === 'open'; }
  };
})();
