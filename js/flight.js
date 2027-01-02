'use strict';

// The local and Nostr modes share physics and data channels, not signaling.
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
    document.getElementById('hud-score-right').textContent = rival ? `${rival.callsign} ${rival.kills}` : L().flightStatus[status] || L().networkStatus[status];
    if (typeof renderLeaderboard === 'function') {
      renderLeaderboard('leaderboard-hud', { limit: 8, onlyScorers: false });
      const deathEl = document.getElementById('death-overlay');
      if (deathEl && deathEl.style.display === 'flex') {
        renderLeaderboard('match-leaderboard', { limit: 10, onlyScorers: false });
      }
      if (typeof paused !== 'undefined' && paused) {
        renderLeaderboard('pause-leaderboard', { limit: 10, onlyScorers: false });
      }
    }
  }

  function stop(reason) {
    if (!session) return;
    const old = session;
    old.log?.stop(reason);
    session = null;
    clearTimeout(old.timeout);
    clearTimeout(old.closeTimer);
    old.events?.close();
    old.peer.close();
    if (old.remote) {
      disposeAircraftModel(old.remote.mesh);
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

  // Only the target simulates damage. This is a trusted private duel, not proof
  // of a kill: neither side can authorize mining or payouts via this channel.
  function shot(pos, vel, cannon) {
    const s = session;
    if (s?.log) s.log.stats.shots++;
    if (s?.remote?.alive) send(['shot', s.remoteLife, cannon, ...pos.toArray(), ...vel.toArray()]);
  }

  function respawn(specId) {
    const s = session;
    if (!s?.remote || playerPlane.alive) return false;
    if (!canFlyAircraft(specId ?? playerPlane.spec.id)) return false;
    clearRounds();
    s.credit = 0;
    s.collideCooldown = 0;
    if (typeof specId === 'string' && Object.hasOwn(AIRCRAFT_SPECS, specId) && specId !== playerPlane.spec.id) {
      const { kills } = playerPlane;
      disposeAircraftModel(playerPlane.mesh);
      playerPlane = planes[0] = createPlayerAircraft(AIRCRAFT_SPECS[specId]);
      playerPlane.kills = kills;
    }
    spawnAtSeat(playerPlane, s.slot);
    s.sentMarks = 0;
    send(['spawn', ++s.life, playerPlane.spec.id, playerPlane.markings.liveryId]);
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
    if (type === 'flak') {
      const [, idx, hp, alert] = packet;
      if (Number.isInteger(idx) && Number.isFinite(hp) && Number.isFinite(alert) && typeof syncFlakBattery === 'function') {
        syncFlakBattery(idx, hp, alert, s.remote);
      }
      return;
    }
    if (type === 'livery' && !s.remote) {
      s.initialPaint = normalizeAircraftMarkings({ liveryId: value });
      return;
    }
    const r = s.remote;
    if (!r) return;
    if (type === 'down' && s.log && (life < s.remoteLife || (life === s.remoteLife && !r.alive))) {
      s.log.stats.duplicateDown++;
    }
    if (type === 'shot') {
      const isRear = value === 'rear';
      if (life !== s.life || !playerPlane.alive || !r.alive || (typeof value !== 'boolean' && !isRear) ||
          coords.length !== 6 || !coords.every(Number.isFinite) || projectiles.length >= 1000) return;
      const spec = r.spec;
      if (isRear ? !spec.rearGun : !(value ? spec.cannonAmmo : spec.mgAmmo)) return;
      const pos = new THREE.Vector3().fromArray(coords);
      const vel = new THREE.Vector3().fromArray(coords, 3);
      if (pos.distanceTo(r.pos) > 250 || vel.length() > 2000) return;
      if (isRear) {
        launchRound(r, pos, vel, false, 1, spec.rearGun.damage, spec.rearGun.speed);
      } else {
        const gravity = value ? (spec.cannonGravity ?? 1.15) : (spec.mgGravity ?? 1);
        launchRound(r, pos, vel, value, gravity, value ? spec.cannonDmg : spec.mgDmg);
      }
    } else if (type === 'spawn' && !r.alive && life === s.remoteLife + 1) {
      if (value != null && !canFlyAircraft(value)) return stop('signer');
      s.remoteLife = life;
      const paint = normalizeAircraftMarkings({ liveryId: coords[0] });
      if (typeof value === 'string' && Object.hasOwn(AIRCRAFT_SPECS, value) &&
          (value !== r.spec.id || paint.liveryId !== r.markings.liveryId)) {
        const { kills, callsign } = r;
        disposeAircraftModel(r.mesh);
        s.remote = planes[1] = new Aircraft(1, AIRCRAFT_SPECS[value], false, callsign, paint);
        playerPlane.replaceWingAttacker(r, s.remote);
        s.remote.kills = kills;
      }
      const rival = s.remote;
      spawnAtSeat(rival, 1 - s.slot);
      s.pos.copy(rival.pos);
      s.vel.copy(rival.vel);
      s.quat.copy(rival.quat);
      s.time = performance.now();
      s.renderTime = s.time;
      display();
    } else if (life === s.remoteLife && r.alive) {
      if (type === 'down' && typeof value === 'boolean') {
        const midair = coords[0] === 'midair';
        const cause = midair
          ? `${L().causes.midair} ${playerPlane.callsign}`
          : value ? L().causes.structural : L().causes.ground;
        if (wingKeys.includes(coords[0])) r.breakWing(coords[0], value ? playerPlane : null);
        else r.kill(value ? playerPlane : null, cause);
        lockedTargetId = null;
        // Mirror a fatal mid-air collision even when latency/interpolation puts
        // the two aircraft slightly further apart on the receiving peer.
        if (midair && value && playerPlane.alive && playerPlane.pos.distanceTo(r.pos) < 120) {
          const mid = playerPlane.pos.clone().add(r.pos).multiplyScalar(0.5);
          for (let k = 0; k < 10; k++) spawnParticle(mid, k < 5 ? 'fire' : 'spark', true);
          playerPlane.kill(r, `${L().causes.midair} ${r.callsign}`, true, 'wing_loss');
          playerPlane.playCrashScream();
        }
      } else if (type === 'wings') {
        r.applyWingMarks(value);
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
    if (!canFlyAircraft(id)) return stop('signer');
    if (!Number.isSafeInteger(seq) || seq <= s.received || typeof id !== 'string' ||
        !Object.hasOwn(AIRCRAFT_SPECS, id) || !values.every(v => Number.isFinite(v) && Math.abs(v) < 1e6) ||
        Math.abs(Math.hypot(...values.slice(6)) - 1) > 0.01) return;
    // Motion can overtake the reliable greeting. Older clients only send motion.
    if (!s.remote && !s.initialPaint) {
      s.paintDeadline ??= performance.now() + 500;
      if (performance.now() < s.paintDeadline) return;
    }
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
      s.remote = new Aircraft(1, AIRCRAFT_SPECS[id], false, s.callsign || `Pilot ${2 - s.slot}`, s.initialPaint);
      if (s.online) s.events.close();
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

  function start(invite) {
    status = 'waiting';
    display();
    const iceServers = invite?.stun ? [{ urls: 'stun:stun.cloudflare.com:3478' }] : [];
    const peer = new RTCPeerConnection({ iceServers });
    const logging = !invite && document.getElementById('opt-flight-log').checked;
    const events = invite ? null : new EventSource(logging ? '/api/flight?log=1' : '/api/flight');
    const channel = peer.createDataChannel('flight', {
      negotiated: true, id: 0, ordered: false, maxRetransmits: 0
    });
    // Keep ordered shots and life transitions independent of lossy motion.
    const combat = peer.createDataChannel('combat', { negotiated: true, id: 1 });
    const s = session = {
      combat, logging, online: !!invite, life: 0, remoteLife: 0, credit: 0, collideCooldown: 0,
      peer, events, channel, received: -1, seq: 0, next: 0,
      pos: new THREE.Vector3(), vel: new THREE.Vector3(),
      target: new THREE.Vector3(), quat: new THREE.Quaternion()
    };
    const fail = (reason = 'error') => { if (session === s) stop(reason); };
    if (events) events.onerror = () => fail();
    // Chromium may report SCTP transport errors before the signaling stream
    // delivers the peer's normal departure. Give that message precedence.
    const closing = () => {
      if (session === s && !s.closeTimer) s.closeTimer = setTimeout(() => fail(invite ? 'left' : 'error'), 1500);
    };
    channel.onerror = combat.onerror = channel.onclose = combat.onclose = closing;
    combat.onopen = () => {
      if (session === s) send(['livery', 0, playerPlane.markings.liveryId]);
    };
    combat.onmessage = e => { if (session === s) combatEvent(s, e.data); };
    channel.onmessage = e => { if (session === s) receive(s, e.data); };
    async function negotiate(description, identity) {
      if (session !== s) return;
      if (identity) s.callsign = `${DuelCrypto.npubEncode(identity).slice(0, 14)}…`;
      clearTimeout(s.timeout);
      s.timeout = setTimeout(() => fail('ice'), 30000);
      try {
        if (description) {
          await peer.setRemoteDescription(description);
          if (description.type === 'answer') return;
        }
        await peer.setLocalDescription();
      } catch { fail('ice'); }
    }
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
        await negotiate(msg.type === 'sdp' ? JSON.parse(msg.body) : null);
      } catch { fail(); }
    };
  }

  // Target-authoritative mid-air collision: each pilot only damages or kills
  // its own aircraft against the remote aircraft's interpolated pose.
  function checkCollision(s, dt) {
    if (s.collideCooldown > 0) {
      s.collideCooldown = Math.max(0, s.collideCooldown - dt);
      return;
    }
    const a = playerPlane, b = s.remote;
    if (!a.alive || !b?.alive) return;
    const distSq = a.pos.distanceToSquared(b.pos);
    if (distSq >= 76) return;
    s.collideCooldown = 0.5;
    const mid = a.pos.clone().add(b.pos).multiplyScalar(0.5);
    const relSpd = a.vel.distanceTo(b.vel);
    const sep = a.pos.clone().sub(b.pos);
    if (sep.lengthSq() < 0.01) sep.set(1, 0.2, 0);
    sep.normalize();
    a.pos.addScaledVector(sep, 5.5);
    a.syncMesh();
    for (let k = 0; k < 10; k++) spawnParticle(mid, k < 5 ? 'fire' : 'spark', true);
    if (relSpd > 58 || distSq < 28) {
      const explode = relSpd > 110 || Math.random() < 0.5;
      a.kill(b, `${L().causes.midair} ${b.callsign}`, explode, 'wing_loss');
    } else {
      const dmg = 140 + relSpd * 2.2;
      a.vel.addScaledVector(sep, 18);
      a.angVelR += (Math.random() < 0.5 ? -1 : 1) * 2.8;
      const zone = classifyHitZone(a, mid);
      const hpBefore = a.hp;
      send(['hit', s.life, zone]);
      a.takeDamage(dmg, b, true, zone);
      s.log?.damage(zone, hpBefore - Math.max(0, a.hp));
      sound.playExplosion(mid.distanceTo(a.pos));
    }
    a.playCrashScream();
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
      if (playerPlane.spec.rearGun) updateRearGunner(playerPlane, step);
      updateProjectiles(step);
      checkCollision(s, step);
    }
  }

  function tick(now, elapsed) {
    const s = session;
    if (!s || s.channel.readyState !== 'open') return;
    simulate(s, elapsed);
    if (session !== s) return;
    if (now >= s.next && s.channel.bufferedAmount < 4096) {
      const p = playerPlane;
      if (s.remote && p.alive && p.wingMarks !== s.sentMarks) {
        s.sentMarks = p.wingMarks;
        send(['wings', s.life, p.wingMarks]);
      }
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
    start(invite) {
      if (invite?.arena) return arenaFlight.start(invite);
      return start(invite);
    },
    stop(reason) {
      if (arenaFlight.active) return arenaFlight.stop(reason);
      return stop(reason);
    },
    tick(now, elapsed) {
      if (arenaFlight.active) return arenaFlight.tick(now, elapsed);
      return tick(now, elapsed);
    },
    display() {
      if (arenaFlight.active) return arenaFlight.display();
      return display();
    },
    shot(pos, vel, cannon) {
      if (arenaFlight.active) return arenaFlight.shot(pos, vel, cannon);
      return shot(pos, vel, cannon);
    },
    flak(fb) {
      if (arenaFlight.active) return arenaFlight.flak(fb);
      if (!session || typeof flakBatteries === 'undefined') return;
      const idx = flakBatteries.indexOf(fb);
      if (idx >= 0) send(['flak', idx, Math.max(0, Math.round(fb.hp)), Math.max(0, Math.round(fb.alertTimer || 0))]);
    },
    respawn(specId) {
      if (arenaFlight.active) return arenaFlight.respawn(specId);
      return respawn(specId);
    },
    hit(zone, attacker) {
      if (arenaFlight.active) return arenaFlight.hit(zone, attacker);
      if (session) send(['hit', session.life, zone]);
    },
    damage(zone, amount) {
      if (arenaFlight.active) return arenaFlight.damage(zone, amount);
      session?.log?.damage(zone, amount);
    },
    down(attacker, reason) {
      if (arenaFlight.active) return arenaFlight.down(attacker, reason);
      session?.log?.death(reason);
      if (!session) return;
      const midair = typeof reason === 'string' && reason.startsWith(L().causes.midair);
      send(['down', session.life, attacker === session.remote, playerPlane.brokenWing || (midair ? 'midair' : '')]);
    },
    isHostile(a, b) {
      if (arenaFlight.active) return arenaFlight.isHostile(a, b);
      return a !== b;
    },
    get ready() {
      if (arenaFlight.active) return arenaFlight.ready;
      return !!session?.remote && session.combat.readyState === 'open';
    },
    get isHostWithGuests() {
      return arenaFlight.active && arenaFlight.isHostWithGuests;
    }
  };
})();
