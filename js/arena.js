'use strict';

// Host-star arena (2-6 pilots, FFA or Team) over WebRTC or Nostr.
const arenaFlight = (() => {
  const step = 1 / 60;
  let session = null;
  // Keep the first pairing through disconnect: the winner may leave last.
  let firstDuel;
  function rememberDuel(s, peer) {
    if (s.max !== 2 || s.life || s.bots || !s.identity) return;
    // A replacement pilot makes this sortie ambiguous.
    if (firstDuel !== undefined || !peer.proof || peer.accountPub === s.accountPub) {
      firstDuel = null;
      return;
    }
    firstDuel = { match: (s.isHost ? peer.proof : s.proof).id, opponent: peer.accountPub };
  }
  let status = 'waiting';
  const notices = document.getElementById('arena-notices');
  const route = document.getElementById('arena-route');
  let diagnostics = false, report;
  window.addEventListener('keydown', e => {
    if (e.code !== 'KeyN' || e.repeat || e.altKey || e.ctrlKey || e.metaKey ||
        e.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName)) return;
    if (!e.shiftKey) {
      if (session?.data) diagnostics = !diagnostics;
      return;
    }
    if (!report) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    a.download = 'dogfight44-relay.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  // Only the local side of the selected pair describes our own route.
  async function localRoute(pc) {
    if (pc.connectionState !== 'connected') return '';
    try {
      const stats = await pc.getStats();
      const transport = [...stats.values()].find(item => item.type === 'transport' && item.selectedCandidatePairId);
      const pair = stats.get(transport?.selectedCandidatePairId);
      const local = stats.get(pair?.localCandidateId);
      if (!local?.candidateType) return '';
      const relay = local.candidateType === 'relay';
      const protocol = relay ? local.relayProtocol : local.protocol;
      const label = relay ? 'TURN' : local.candidateType.toUpperCase();
      const rtt = Number.isFinite(pair.currentRoundTripTime) ? `${Math.round(pair.currentRoundTripTime * 1000)} ms` : '';
      return [label, protocol?.toUpperCase(), rtt].filter(Boolean).join(' ');
    } catch { return ''; } // Statistics are optional, not part of gameplay.
  }

  async function updateRoute(s) {
    if (s.data) {
      const lines = [s.data], now = performance.now();
      const sample = s.signaling.sample(s.isHost ? s.byPub.size : s.peers.size);
      if (diagnostics && sample) {
        const { accepted, rejected, limits, perKeyLimit } = s.signaling.stats;
        const shots = s.shots.stats;
        lines.push(`${L().arena.shots} ↑${shots.sent} ↓${shots.received} ✗${shots.queueDrops + shots.forwardDrops + shots.packetDrops + shots.pressureDrops}`);
        if (perKeyLimit) lines.push(`↑ ${sample.eventsLastMinute}/${perKeyLimit} · 60 s`);
        lines.push(`↑ ${sample.sentPerSec}/s · ↓ ${sample.receivedPerSec}/s`,
          `↑ ${(sample.txBytesPerSec / 1000).toFixed(1)} · ↓ ${(sample.rxBytesPerSec / 1000).toFixed(1)} kB/s`,
          `OK ${accepted} · ✗ ${rejected} · … ${sample.pending}`,
          `${sample.hz} Hz · ${L().arena.limits} ${limits.motion}/${limits.combat}/${limits.join}`);
      }
      const peers = s.isHost ? [...s.peers.values()] : [s.peers.get(0)];
      for (const peer of peers) {
        const motion = peer?.motion;
        if (!motion?.samples.length) continue;
        const rtt = (s.isHost ? peer.flight : s.hostFlight).rtt;
        if (sample) sample.peers.push({ slot: peer.id, rttMs: rtt, incomingHz: motion.rate(now),
          jitterMs: motion.jitter, bufferMs: motion.buffer });
        const prefix = peers.length > 1 ? `P${peer.id + 1} ` : '';
        lines.push(`${prefix}RTT ${rtt === undefined ? '–' : Math.round(rtt) + ' ms'} · ${motion.rate(now).toFixed(1)} Hz`,
          `Jitter ${Math.round(motion.jitter)} ms · Buf ${Math.round(motion.buffer)} ms`);
      }
      route.textContent = lines.join('\n');
      route.hidden = false;
      s.routeTimer = setTimeout(() => updateRoute(s), 1000);
      return;
    }
    const links = s.isHost ? [...s.peers.values()].filter(p => p.plane && !p.bot) : [{ pc: s.hostPc }];
    const lines = await Promise.all(links.map(async p => {
      const label = await localRoute(p.pc);
      return label && links.length > 1 ? `P${p.id + 1}: ${label}` : label;
    }));
    if (session !== s) return;
    route.textContent = lines.filter(Boolean).join('\n');
    route.hidden = !route.textContent;
    s.routeTimer = setTimeout(() => updateRoute(s), 3000);
  }

  function notify(key, callsign = '') {
    const item = document.createElement('div');
    item.textContent = L().arena[key].replace('{pilot}', () => callsign);
    if (key === 'left' || key === 'hostLeft') item.className = 'left';
    notices.appendChild(item);
    while (notices.childElementCount > 5) notices.firstElementChild.remove();
    setTimeout(() => item.remove(), 5000);
  }

  function spawnAtSlot(plane, slot, mode, team) {
    // Stable lanes even when a vacated slot is reassigned to the other team.
    const teams = mode === 'team';
    const field = teams
      ? AIRFIELDS[(team === 'axis' ? 1 : 0) + (slot >= 3 ? 2 : 0)]
      : AIRFIELDS[slot % AIRFIELDS.length];
    if (plane.arenaBot) {
      // Start airborne, clear of the runway that a joining pilot will use.
      return plane.spawn(new THREE.Vector3(field.x, field.y + 800 + slot * 90, field.z),
        Math.atan2(field.x, field.z));
    }
    const lane = teams ? [0, -24, 24][slot % 3] : (slot < 2 ? -18 : slot < 4 ? 0 : 18);
    const sin = Math.sin(field.angle), cos = Math.cos(field.angle);
    plane.spawn(new THREE.Vector3(
      field.x + lane * cos + RUNWAY_START * sin, field.y + 2.2,
      field.z - lane * sin + RUNWAY_START * cos
    ), field.angle, true);
  }

  function clearRounds(owner = null) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      if (owner && projectiles[i].owner !== owner) continue;
      scene.remove(projectiles[i].mesh);
      projectiles.splice(i, 1);
    }
  }

  function activeCount(s) {
    let n = 1;
    for (const p of s.peers.values()) if (p.plane && !p.bot) n++;
    return n;
  }

  function renderScoreboard(s) {
    const el = document.getElementById('arena-scoreboard');
    if (el) { el.hidden = true; el.innerHTML = ''; }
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

  function display() {
    const s = session;
    const left = document.getElementById('hud-score-left');
    const right = document.getElementById('hud-score-right');
    if (!s) {
      renderScoreboard(null);
      left.textContent = 'Arena';
      right.textContent = L().networkStatus?.[status] || L().flightStatus?.[status] || status;
      return;
    }
    const count = activeCount(s);
    if (!s.ready) {
      left.textContent = 'Arena';
      right.textContent = L().networkStatus?.[status] || L().flightStatus?.[status] || status;
      return;
    }
    if (s.mode === 'team') {
      let allied = s.team === 'allied' ? playerPlane.kills : 0;
      let axis = s.team === 'axis' ? playerPlane.kills : 0;
      for (const p of s.peers.values()) {
        if (!p.plane) continue;
        if (p.team === 'axis') axis += p.plane.kills;
        else allied += p.plane.kills;
      }
      left.textContent = `ALLY ${allied} : ${axis} AXIS`;
    } else {
      left.textContent = `${L().you} ${playerPlane.kills}`;
    }
    right.textContent = `${s.name} · ${count}/${s.max}`;
    renderScoreboard(s);
  }

  function sendChannel(ch, packet) {
    if (!ch || ch.readyState !== 'open' || ch.bufferedAmount > 65536) return false;
    // RTCDataChannel.send returns void on success; the relay adapter can reject explicitly.
    return ch.send(JSON.stringify(packet)) !== false;
  }

  function broadcastCombat(s, packet, exceptId = -1) {
    for (const p of s.peers.values()) {
      if (p.id !== exceptId && p.combat?.readyState === 'open') sendChannel(p.combat, packet);
    }
  }

  function sendCombat(s, packet) {
    if (s.isHost) broadcastCombat(s, packet);
    else sendChannel(s.hostCombat, packet);
  }

  function findPeerByPlane(s, plane) {
    if (!plane) return -1;
    if (plane === playerPlane) return s.myId;
    for (const p of s.peers.values()) if (p.plane === plane) return p.id;
    return -1;
  }

  const packMarkings = m => (typeof serializeAircraftMarkings === 'function' ? serializeAircraftMarkings(m) : null);
  function unpackMarkings(raw, proof) {
    if (typeof parseAircraftMarkings !== 'function') return null;
    const paint = parseAircraftMarkings(raw);
    // Guests may share the base livery, but not custom artwork or text.
    return proof ? paint : normalizeAircraftMarkings({ liveryId: paint.liveryId });
  }

  function addRemotePlane(s, id, specId, callsign, team, kills, life, proof, markings, bot = false) {
    if (!Object.hasOwn(AIRCRAFT_SPECS, specId)) return null;
    let peer = s.peers.get(id);
    if (!peer) {
      peer = {
        id, team, life, received: -1, time: performance.now(), renderTime: performance.now(),
        pos: new THREE.Vector3(), vel: new THREE.Vector3(), target: new THREE.Vector3(), quat: new THREE.Quaternion()
      };
      s.peers.set(id, peer);
    }
    if (peer.plane) {
      disposeAircraftModel(peer.plane.mesh);
      const idx = planes.indexOf(peer.plane);
      if (idx >= 0) planes.splice(idx, 1);
    }
    if (proof) peer.proof = proof;
    const cleanMarkings = unpackMarkings(markings, peer.proof);
    // Slot 0 is the host. Its local "YOU (...)" is not a guest-facing identity.
    const spec = AIRCRAFT_SPECS[specId];
    const cleanCallsign = peer.proof ? callsign : (typeof pilotID !== 'undefined' ? pilotID.clean(callsign) : '');
    peer.bot = bot;
    const name = bot ? `[AI] Pilot ${id + 1}` : cleanCallsign || (id === 0 ? `Pilot 1 (${spec.name})` : `Pilot ${id + 1}`);
    const plane = new Aircraft(id + 10, spec, false, name, cleanMarkings);
    plane.arenaBot = bot;
    plane.localBot = bot && s.isHost;
    plane.verifiedPilot = !!peer.proof;
    if (peer.plane) playerPlane.replaceWingAttacker(peer.plane, plane);
    plane.side = s.mode === 'team' ? team : (team === 'axis' ? 'axis' : 'allied');
    plane.kills = kills || 0;
    if (typeof plane.syncVictoryMarks === 'function') plane.syncVictoryMarks();
    spawnAtSlot(plane, id, s.mode, team);
    peer.plane = plane;
    peer.markings = cleanMarkings;
    peer.team = team;
    peer.life = life || 0;
    if (s.data && !plane.localBot) peer.motion = new ArenaMotion();
    peer.pos.copy(plane.pos);
    peer.vel.copy(plane.vel);
    peer.quat.copy(plane.quat);
    peer.time = peer.renderTime = performance.now();
    planes.push(plane);
    display();
    return peer;
  }

  function rosterPacket(peer, live) {
    const p = peer.plane;
    return ['join', peer.id, p.spec.id, p.callsign, peer.team, p.kills, peer.life,
      live, p.wingMarks, !p.alive, peer.proof, peer.proof && peer.pub, packMarkings(p.markings), peer.bot];
  }

  function fillSlot(s, id) {
    const team = pickTeam(s);
    const axis = team === 'ffa' ? id % 2 === 1 : team === 'axis';
    const spec = axis ? 'bf109' : 'p51';
    // Keep stale, unordered bot snapshots distinct from a new pilot's life 0.
    const bot = addRemotePlane(s, id, spec, '', team, 0, s.nextBotLife, null, null, true);
    s.nextBotLife += 10000;
    broadcastCombat(s, rosterPacket(bot, true));
  }

  function removePeer(s, id) {
    const peer = s.peers.get(id);
    if (!peer) return;
    s.peers.delete(id);
    if (!peer.accountPub && typeof arenaRadio !== 'undefined') arenaRadio?.core.unmute(`peer:${id}`);
    s.shots?.queues.delete(id);
    if (peer.pub) s.byPub.delete(peer.pub);
    try { peer.pc?.close(); } catch { /* ignore */ }
    if (peer.plane) {
      notify('left', peer.plane.callsign);
      clearRounds(peer.plane);
      playerPlane.replaceWingAttacker(peer.plane, null);
      disposeAircraftModel(peer.plane.mesh);
      const idx = planes.indexOf(peer.plane);
      if (idx >= 0) planes.splice(idx, 1);
      if (lockedTargetId === peer.plane.id) lockedTargetId = null;
    }
    if (s.isHost) {
      broadcastCombat(s, ['leave', id]);
      if (!peer.bot) {
        s.signaling?.setPlayers(activeCount(s));
        s.lobby?.setPlayers(activeCount(s));
        if (s.bots) fillSlot(s, id);
      }
    }
    syncRadioContext();
    display();
  }

  function applyDown(s, victimId, victimLife, attackerId, cause) {
    const victimPeer = s.peers.get(victimId);
    const victim = victimPeer?.plane;
    if (!victim || !victim.alive || victimLife !== victimPeer.life) return;
    const attacker = attackerId === s.myId ? playerPlane : (s.peers.get(attackerId)?.plane || null);
    const midair = cause === 'midair';
    const text = midair
      ? `${L().causes.midair} ${attacker ? attacker.callsign : ''}`.trim()
      : attacker ? L().causes.structural : L().causes.ground;
    if (wingKeys.includes(cause)) victim.breakWing(cause, attacker);
    else victim.kill(attacker, text);
    if (lockedTargetId === victim.id) lockedTargetId = null;
    if (midair && attacker === playerPlane && playerPlane.alive && playerPlane.pos.distanceTo(victim.pos) < 120) {
      const mid = playerPlane.pos.clone().add(victim.pos).multiplyScalar(0.5);
      for (let k = 0; k < 10; k++) spawnParticle(mid, k < 5 ? 'fire' : 'spark', true);
      playerPlane.kill(victim, `${L().causes.midair} ${victim.callsign}`, true, 'wing_loss');
      playerPlane.playCrashScream();
    }
    display();
  }

  function applySpawn(s, peerId, life, specId, rawMarkings) {
    const peer = s.peers.get(peerId);
    if (!peer || !peer.plane || peer.plane.alive || life !== peer.life + 1) return;
    if (specId != null && !canFlyAircraft(specId, peer.proof)) return;
    peer.life = life;
    const nextSpecId = (typeof specId === 'string' && Object.hasOwn(AIRCRAFT_SPECS, specId)) ? specId : peer.plane.spec.id;
    // Missing paint from a legacy client must not carry a livery to another aircraft.
    const nextMarkings = rawMarkings !== undefined || nextSpecId !== peer.plane.spec.id
      ? unpackMarkings(rawMarkings, peer.proof) : peer.markings;
    const markingsChanged = typeof markingsKey === 'function'
      && markingsKey(nextMarkings) !== markingsKey(peer.markings);
    if (nextSpecId !== peer.plane.spec.id || markingsChanged) {
      addRemotePlane(s, peerId, nextSpecId, peer.plane.callsign, peer.team, peer.plane.kills, life, peer.proof, nextMarkings);
      return;
    }
    spawnAtSlot(peer.plane, peerId, s.mode, peer.team);
    if (s.data) peer.motion = new ArenaMotion();
    peer.pos.copy(peer.plane.pos);
    peer.vel.copy(peer.plane.vel);
    peer.quat.copy(peer.plane.quat);
    peer.time = peer.renderTime = performance.now();
    display();
  }

  function applyShot(s, fromId, cannon, coords) {
    const peer = s.peers.get(fromId);
    const r = peer?.plane;
    if (!r || !r.alive) return 'shooter';
    if (!playerPlane.alive && !hasLocalBots(s)) return 'dead';
    const isRear = cannon === 'rear';
    if ((typeof cannon !== 'boolean' && !isRear) || coords.length !== 6 || !coords.every(Number.isFinite)) return 'invalid';
    if (projectiles.length >= 1000) return 'capacity';
    const spec = r.spec;
    if (isRear ? !spec.rearGun : !(cannon ? spec.cannonAmmo : spec.mgAmmo)) return 'weapon';
    const pos = new THREE.Vector3().fromArray(coords);
    const vel = new THREE.Vector3().fromArray(coords, 3);
    if (pos.distanceTo(r.pos) > 300 || vel.length() > 2000) return 'range';
    if (isRear) {
      launchRound(r, pos, vel, false, 1, spec.rearGun.damage, spec.rearGun.speed);
      if (playerPlane?.alive) {
        const dist = r.pos.distanceTo(playerPlane.pos);
        if (dist < 950) {
          const rel = pos.clone().sub(playerPlane.pos).applyQuaternion(playerPlane.quat.clone().invert());
          sound.playDistantGun(false, spec.rearGun.sound, dist, rel.x);
        }
      }
    } else {
      const gravity = cannon ? (spec.cannonGravity ?? 1.15) : (spec.mgGravity ?? 1);
      launchRound(r, pos, vel, cannon, gravity, cannon ? spec.cannonDmg : spec.mgDmg);
    }
  }

  function receiveShot(s, id, cannon, coords) {
    if (!Number.isInteger(id) || id < 0 || id >= s.max) return;
    const stats = s.shots.stats;
    stats.received++;
    stats.receivedFrom[id] = (stats.receivedFrom[id] || 0) + 1;
    const reason = applyShot(s, id, cannon, coords);
    if (reason) stats.skipped[reason] = (stats.skipped[reason] || 0) + 1;
    else stats.applied++;
    // The host can be dead or at its render cap while others still need fire.
    if (s.isHost && s.byPub.size > 1 && (typeof cannon === 'boolean' || cannon === 'rear') && coords.every(Number.isFinite)) {
      s.shots.add(id, cannon, coords, false);
    }
  }

  function currentAccountPub(s) {
    if (!s?.accountPub) return '';
    if (typeof pilotID !== 'undefined' && pilotID.bookOwner !== s.accountPub) return '';
    return s.accountPub;
  }

  function activeSquad(pub) {
    if (!pub || typeof squadrons === 'undefined') return null;
    return squadrons.active(pub) || null;
  }

  // Keep downed pilots in the roster until they leave; ignore pending connections.
  function squadTraining() {
    const s = session;
    if (!s || !s.peers.size) return false;
    const own = activeSquad(s.accountPub);
    if (!own) return false;
    let hasPeer = false;
    for (const peer of s.peers.values()) {
      if (!peer.plane || peer.bot) continue;
      if (activeSquad(peer.accountPub)?.pub !== own.pub) return false;
      hasPeer = true;
    }
    return hasPeer;
  }

  function sameSquad(a, b) {
    const s = session;
    if (!s || a === b) return false;
    const squadOf = plane => activeSquad(plane === playerPlane
      ? s.accountPub : s.peers.get(findPeerByPlane(s, plane))?.accountPub);
    const squad = squadOf(a);
    return !!squad && squad.pub === squadOf(b)?.pub;
  }

  function radioContext(s) {
    if (!s || !s.ready) return null;
    const accountPub = currentAccountPub(s);
    const squad = activeSquad(accountPub);
    return {
      arenaId: s.host,
      mode: s.mode,
      team: s.team,
      accountPub,
      squadPub: squad?.pub || '',
      squadName: squad?.name || ''
    };
  }

  function syncRadioContext() {
    if (typeof arenaRadio !== 'undefined' && arenaRadio) {
      arenaRadio.syncContext(radioContext(session));
    }
  }

  function chatRateOk(s, key, minMs = 950) {
    const now = performance.now();
    const prev = s.chatRate.get(key) || 0;
    if (now - prev < minMs) return false;
    s.chatRate.set(key, now);
    return true;
  }

  function deliverChat(s, sender, scope, audience, text, preset, id = '', squadPub = '', squadName = '', self = false) {
    if (typeof arenaRadio === 'undefined' || !arenaRadio) return;
    const senderId = self ? s.myId : sender.id;
    const senderKey = self
      ? (currentAccountPub(s) || `peer:${s.myId}`)
      : (sender.accountPub || `peer:${sender.id}`);
    const callsign = self ? playerPlane.callsign : sender.plane.callsign;
    const team = self ? s.team : sender.team;
    const side = s.mode === 'team' ? team : (self ? playerPlane.side : sender.plane.side);
    arenaRadio.receive({
      id,
      arena: s.host,
      senderId,
      senderKey,
      callsign,
      side,
      verified: self ? !!currentAccountPub(s) : !!sender.proof,
      self,
      scope,
      audience,
      team,
      squad: squadPub,
      squadName,
      text,
      preset
    });
  }

  function receiveProtected(s, senderId, cipher) {
    if (typeof RadioCore === 'undefined' || typeof DuelCrypto === 'undefined') return;
    const myAccount = currentAccountPub(s);
    if (!myAccount || !s.secretKey) return;
    const sender = s.peers.get(senderId);
    if (!sender?.plane || !sender.proof || !sender.pub || !sender.accountPub) return;
    if (!chatRateOk(s, `rx:${senderId}`, 850)) return;
    const inner = RadioCore.decryptProtected(DuelCrypto.nip44, s.secretKey, sender.pub, cipher);
    if (!inner || inner.arena !== s.host) return;
    if (inner.scope !== 'arena' && !(inner.scope === 'team' && s.mode === 'team' && inner.team === s.team && sender.team === s.team)) {
      return;
    }
    if (inner.audience !== 'nostr' && inner.audience !== 'squadron') return;
    let squadName = '';
    if (inner.audience === 'squadron') {
      const mySquad = activeSquad(myAccount);
      const senderSquad = activeSquad(sender.accountPub);
      if (!mySquad || !senderSquad || mySquad.pub !== inner.squad || senderSquad.pub !== inner.squad) return;
      squadName = mySquad.name;
    }
    if (typeof inner.id === 'string' && inner.id) {
      const dedup = `${senderId}:${inner.id}`;
      if (s.chatSeen.has(dedup)) return;
      s.chatSeen.add(dedup);
      if (s.chatSeen.size > 256) s.chatSeen.delete(s.chatSeen.values().next().value);
    }
    const isPreset = RadioCore.validPreset(inner.preset);
    const text = isPreset ? '' : RadioCore.sanitizeText(inner.text);
    if (!isPreset && !text) return;
    deliverChat(s, sender, inner.scope, inner.audience, text, isPreset ? inner.preset : null,
      typeof inner.id === 'string' ? inner.id : '', inner.squad || '', squadName, false);
  }

  function sendChat(envelope) {
    const s = session;
    if (!s || !s.ready || typeof RadioCore === 'undefined') return { ok: false, error: 'offline' };
    const ctx = radioContext(s);
    if (!RadioCore.isDestinationValid(ctx, envelope.scope, envelope.audience) ||
        (envelope.scope === 'team' && envelope.team !== ctx.team) ||
        (envelope.audience === 'squadron' && envelope.squad !== ctx.squadPub)) {
      syncRadioContext();
      return { ok: false, error: 'unauthorized' };
    }
    const isPreset = RadioCore.validPreset(envelope.preset);
    const text = isPreset ? '' : RadioCore.sanitizeText(envelope.text);
    if (!isPreset && !text) return { ok: false, error: 'empty' };

    // Count local handoffs only, not remote delivery acknowledgements.
    let accepted = 0, attempted = 0;
    function queue(channel, packet) {
      attempted++;
      try {
        if (sendChannel(channel, packet)) accepted++;
      } catch { /* Channel may close between readyState and send(). */ }
    }
    function finish() {
      if (!attempted) return { ok: false, error: 'noRecipients' };
      if (!accepted) return { ok: false, error: 'offline' };
      if (session !== s) return { ok: false, error: 'offline' };
      const protectedChat = envelope.audience !== 'everyone';
      deliverChat(s, null, envelope.scope, envelope.audience, text, isPreset ? envelope.preset : null,
        envelope.id, protectedChat ? ctx.squadPub : '', protectedChat ? ctx.squadName : '', true);
      return { ok: true, recipients: accepted, partial: accepted < attempted };
    }
    if (envelope.audience === 'everyone') {
      const peers = [...s.peers.values()].filter(p => !p.bot && p.plane && (envelope.scope !== 'team' || p.team === s.team));
      if (!peers.length) return finish();
      if (s.isHost) {
        const pkt = ['chat', 0, envelope.scope, text, isPreset ? envelope.preset : null];
        for (const p of peers) queue(p.combat, pkt);
      } else {
        queue(s.hostCombat, ['chat', envelope.scope, text, isPreset ? envelope.preset : null]);
      }
      return finish();
    }

    // Protected end-to-end encrypted delivery (Nostr / Squadron)
    if (!s.secretKey || !ctx.accountPub || typeof DuelCrypto === 'undefined') {
      syncRadioContext();
      return { ok: false, error: 'unauthorized' };
    }
    const peerList = [...s.peers.values()].filter(p => !p.bot).map(p => ({
      id: p.id,
      active: !!p.plane,
      team: p.team,
      verified: !!p.proof,
      pub: p.pub || '',
      accountPub: p.accountPub || '',
      ref: p
    }));
    const targets = RadioCore.eligiblePeers(ctx, peerList, envelope.scope, envelope.audience, pub => activeSquad(pub)?.pub || '');
    const inner = {
      v: 1,
      arena: s.host,
      scope: envelope.scope,
      audience: envelope.audience,
      team: envelope.scope === 'team' ? s.team : 'ffa',
      squad: envelope.audience === 'squadron' ? ctx.squadPub : '',
      id: envelope.id,
      text,
      preset: isPreset ? envelope.preset : null
    };
    // Prepare the entire batch before handing off any packets.
    const packets = targets.map(target => RadioCore.encryptProtected(DuelCrypto.nip44, s.secretKey, target.pub, inner));
    for (const [i, target] of targets.entries()) {
      if (s.isHost) queue(target.ref.combat, ['chatx', 0, packets[i]]);
      else queue(s.hostCombat, ['chatx', target.id, packets[i]]);
    }
    return finish();
  }

  function handleCombat(s, fromId, raw) {
    if (typeof raw !== 'string' || raw.length > 2048) return;
    let pkt;
    try { pkt = JSON.parse(raw); } catch { return; }
    if (!Array.isArray(pkt) || !pkt.length) return;
    const type = pkt[0];

    if (s.isHost) {
      const sender = s.peers.get(fromId);
      if (!sender) return;
      if (type === 'hello' && !sender.plane && typeof pkt[1] === 'string' && Object.hasOwn(AIRCRAFT_SPECS, pkt[1])) {
        if (pkt[2] != null) {
          const label = pilotID.verified(pkt[2], s.host, s.expires, sender.pub);
          if (!label) return removePeer(s, fromId);
          sender.proof = pkt[2];
          sender.accountPub = pkt[2].pubkey;
          sender.callsign = label;
        } else if (typeof pkt[4] === 'string') {
          const nick = pilotID.clean(pkt[4]);
          if (nick) sender.callsign = nick;
        }
        if (!canFlyAircraft(pkt[1], sender.proof)) return removePeer(s, fromId);
        rememberDuel(s, sender);
        sender.wideShots = s.data && pkt[3] === 'shots96';
        const guestMarkings = unpackMarkings(pkt[5], sender.proof);
        addRemotePlane(s, fromId, pkt[1], sender.callsign, sender.team, 0, 0, null, guestMarkings);
        notify('joined', sender.callsign);
        // Only live arrivals carry this flag, not the initial roster sent on welcome.
        broadcastCombat(s, ['join', fromId, pkt[1], sender.callsign, sender.team, 0, 0, true,
          0, false, sender.proof, sender.proof && sender.pub, packMarkings(guestMarkings)], fromId);
        s.signaling?.setPlayers(activeCount(s));
        s.lobby?.setPlayers(activeCount(s));
        return;
      }
      if (!sender.plane) return;
      if (type === 'wings') {
        const [, life, marks] = pkt;
        if (life === sender.life && sender.plane.applyWingMarks(marks)) {
          broadcastCombat(s, ['wings', fromId, life, marks], fromId);
        }
      } else if (type === 'shot') {
        const [, cannon, ...coords] = pkt;
        applyShot(s, fromId, cannon, coords);
        broadcastCombat(s, ['shot', fromId, cannon, ...coords], fromId);
      } else if (type === 'hit') {
        const [, attackerId, zone] = pkt;
        if (!['fuselage','wingL','wingR','tail','engine','engineL','engineR','cockpit'].includes(zone)) return;
        if (attackerId === 0) {
          sound.playHit(false);
          showHitMarker(zone.startsWith('engine') ? 'engine' : zone);
        } else {
          const targetPeer = s.peers.get(attackerId);
          if (targetPeer) sendChannel(targetPeer.combat, ['hit', zone]);
        }
      } else if (type === 'down') {
        const [, victimLife, attackerId, cause] = pkt;
        applyDown(s, fromId, victimLife, attackerId, cause);
        broadcastCombat(s, ['down', fromId, victimLife, attackerId, cause], fromId);
      } else if (type === 'spawn') {
        const [, life, specId, rawMarkings] = pkt;
        if (specId != null && !canFlyAircraft(specId, sender.proof)) return removePeer(s, fromId);
        const safeMarkings = rawMarkings !== undefined ? packMarkings(unpackMarkings(rawMarkings, sender.proof)) : null;
        applySpawn(s, fromId, life, specId, rawMarkings !== undefined ? safeMarkings : undefined);
        const out = ['spawn', fromId, life, specId];
        if (rawMarkings !== undefined) out.push(safeMarkings);
        broadcastCombat(s, out, fromId);
      } else if (type === 'flak') {
        const [, idx, hp, alert] = pkt;
        if (Number.isInteger(idx) && Number.isFinite(hp) && Number.isFinite(alert) && typeof syncFlakBattery === 'function') {
          const fb = syncFlakBattery(idx, hp, alert, sender.plane);
          if (fb) broadcastCombat(s, ['flak', idx, Math.max(0, Math.round(fb.hp)), Math.max(0, Math.round(fb.alertTimer || 0))], fromId);
        }
      } else if (type === 'chat' && typeof RadioCore !== 'undefined') {
        const [, scope, rawText, preset] = pkt;
        if (scope !== 'arena' && !(scope === 'team' && s.mode === 'team')) return;
        if (!chatRateOk(s, `pub:${fromId}`, 950)) return;
        const isPreset = RadioCore.validPreset(preset);
        const text = isPreset ? '' : RadioCore.sanitizeText(rawText);
        if (!isPreset && !text) return;
        const out = ['chat', fromId, scope, text, isPreset ? preset : null];
        for (const p of s.peers.values()) {
          if (p.id === fromId || !p.plane || p.combat?.readyState !== 'open') continue;
          if (scope === 'team' && p.team !== sender.team) continue;
          sendChannel(p.combat, out);
        }
        if (scope === 'arena' || s.team === sender.team) {
          deliverChat(s, sender, scope, 'everyone', text, isPreset ? preset : null);
        }
      } else if (type === 'chatx') {
        const [, targetId, cipher] = pkt;
        if (!sender.proof || !Number.isInteger(targetId) || typeof cipher !== 'string' || cipher.length < 132 || cipher.length > 1536) return;
        if (!chatRateOk(s, `e2e:${fromId}:${targetId}`, 900)) return;
        if (targetId === 0) {
          receiveProtected(s, fromId, cipher);
        } else {
          const target = s.peers.get(targetId);
          if (target?.plane && target.proof && target.combat?.readyState === 'open') {
            sendChannel(target.combat, ['chatx', fromId, cipher]);
          }
        }
      }
      return;
    }

    // Guest receives host combat messages
    if (type === 'welcome' && !s.ready) {
      const [, myId, mode, team, max, name] = pkt;
      s.myId = myId;
      s.wideShots = s.data && pkt[6] === 'shots96';
      s.mode = mode === 'team' ? 'team' : 'ffa';
      s.team = team;
      s.max = max;
      s.name = name || s.name;
      playerPlane.side = s.mode === 'team' ? team : playerPlane.spec.side;
      spawnAtSlot(playerPlane, myId, s.mode, team);
      if (!s.data) s.signaling?.close();
      clearTimeout(s.timeout);
      s.ready = true;
      status = 'live';
      notify('selfJoined');
      syncRadioContext();
      display();
    } else if (type === 'join') {
      const [, peerId, specId, callsign, team, kills, life, live, marks, down, proof, pub, rawMarkings] = pkt;
      if (peerId === s.myId || s.peers.has(peerId)) return;
      if (s.data && (!Number.isInteger(peerId) || peerId < 0 || peerId >= s.max)) return;
      let label = typeof pilotID !== 'undefined' ? pilotID.clean(callsign) : '';
      if (proof != null) {
        label = pilotID.verified(proof, s.host, s.expires, peerId === 0 ? s.host : pub);
        if (!label || (peerId !== 0 && pub === s.host)) return stop('signer');
      }
      if (!canFlyAircraft(specId, proof)) return stop('signer');
      const peer = addRemotePlane(s, peerId, specId, label, team, kills, life, proof, rawMarkings,
        pkt[13] === true && !proof && peerId > 0);
      if (peer) {
        if (proof) {
          peer.pub = peerId === 0 ? s.host : pub;
          peer.accountPub = proof.pubkey;
        }
        if (peerId === 0) rememberDuel(s, peer);
        peer.plane.applyWingMarks(marks);
        if (down) {
          peer.plane.alive = false;
          peer.plane.mesh.visible = false;
        }
      }
      if (peer && live === true) notify('joined', peer.plane.callsign);
    } else if (type === 'wings') {
      const [, id, life, marks] = pkt;
      const peer = s.peers.get(id);
      if (peer && life === peer.life) peer.plane?.applyWingMarks(marks);
    } else if (type === 'leave') {
      removePeer(s, pkt[1]);
    } else if (type === 'shot') {
      const [, shooterId, cannon, ...coords] = pkt;
      if (shooterId !== s.myId) applyShot(s, shooterId, cannon, coords);
    } else if (type === 'hit') {
      const zone = pkt[1];
      if (['fuselage','wingL','wingR','tail','engine','engineL','engineR','cockpit'].includes(zone)) {
        sound.playHit(false);
        showHitMarker(zone.startsWith('engine') ? 'engine' : zone);
      }
    } else if (type === 'down') {
      const [, victimId, victimLife, attackerId, cause] = pkt;
      if (victimId !== s.myId) applyDown(s, victimId, victimLife, attackerId, cause);
    } else if (type === 'spawn') {
      const [, peerId, life, specId, rawMarkings] = pkt;
      if (peerId !== s.myId) applySpawn(s, peerId, life, specId, rawMarkings);
    } else if (type === 'flak') {
      const [, idx, hp, alert] = pkt;
      if (Number.isInteger(idx) && Number.isFinite(hp) && Number.isFinite(alert) && typeof syncFlakBattery === 'function') {
        syncFlakBattery(idx, hp, alert, null);
      }
    } else if (type === 'chat' && typeof RadioCore !== 'undefined') {
      const [, senderId, scope, rawText, preset] = pkt;
      const sender = s.peers.get(senderId);
      if (!sender?.plane) return;
      if (scope !== 'arena' && !(scope === 'team' && s.mode === 'team' && sender.team === s.team)) return;
      if (!chatRateOk(s, `rx:${senderId}`, 850)) return;
      const isPreset = RadioCore.validPreset(preset);
      const text = isPreset ? '' : RadioCore.sanitizeText(rawText);
      if (!isPreset && !text) return;
      deliverChat(s, sender, scope, 'everyone', text, isPreset ? preset : null);
    } else if (type === 'chatx') {
      const [, senderId, cipher] = pkt;
      if (typeof cipher === 'string') receiveProtected(s, senderId, cipher);
    }
  }

  function applyMotionRow(s, row, seq, stamp) {
    if (!Array.isArray(row) || row.length !== 15) return;
    const [peerId, life, hp, ...values] = row;
    const peer = s.peers.get(peerId);
    if (!peer || !peer.plane || life !== peer.life || !Number.isFinite(hp)) return;
    if (!values.every(v => Number.isFinite(v) && Math.abs(v) < 1e6) ||
        Math.abs(Math.hypot(...values.slice(6, 10)) - 1) > 0.01) return;
    peer.time = performance.now();
    peer.pos.fromArray(values);
    peer.vel.fromArray(values, 3);
    peer.quat.fromArray(values, 6).normalize();
    peer.motion?.push(peer, seq, stamp);
    peer.plane.onGround = values[10] === 1;
    peer.plane.gearDown = values[11] === 1;
    peer.plane.hp = Math.max(0, Math.min(hp, peer.plane.spec.hp));
  }

  function handleMotion(s, fromId, raw, stamp) {
    if (typeof raw !== 'string' || raw.length > 8192) return;
    let pkt;
    try { pkt = JSON.parse(raw); } catch { return; }
    if (!Array.isArray(pkt) || pkt.length < 2) return;
    const seq = pkt[0];
    if (!Number.isSafeInteger(seq)) return;
    if (s.isHost) {
      const peer = s.peers.get(fromId);
      if (!peer || seq <= peer.received) return;
      peer.received = seq;
      applyMotionRow(s, [fromId, ...pkt.slice(1, 15)], seq, stamp);
      if (s.data && Array.isArray(pkt[15])) {
        for (const sh of pkt[15].slice(0, peer.wideShots ? 40 : 16)) {
          if (!Array.isArray(sh) || sh.length !== 8) continue;
          const [, cannon, ...coords] = sh;
          receiveShot(s, fromId, cannon, coords);
        }
      }
    } else {
      if (seq <= s.received || !Array.isArray(pkt[1])) return;
      s.received = seq;
      for (const row of pkt[1]) applyMotionRow(s, row, seq, stamp);
      if (s.data && Array.isArray(pkt[2])) {
        for (const sh of pkt[2].slice(0, s.wideShots ? 96 : 24)) {
          if (!Array.isArray(sh) || sh.length !== 8) continue;
          const [shooterId, cannon, ...coords] = sh;
          if (shooterId !== s.myId) receiveShot(s, shooterId, cannon, coords);
        }
      }
    }
  }

  function pickTeam(s, humansOnly = false) {
    if (s.mode !== 'team') return 'ffa';
    let allied = s.team === 'allied' ? 1 : 0;
    let axis = s.team === 'axis' ? 1 : 0;
    for (const p of s.peers.values()) {
      if (humansOnly && p.bot) continue;
      if (p.team === 'axis') axis++;
      else allied++;
    }
    return allied <= axis ? 'allied' : 'axis';
  }

  function nextFreeId(s) {
    for (let id = 1; id < s.max; id++) if (!s.peers.has(id)) return id;
    const team = pickTeam(s, true);
    const bots = [...s.peers.values()].filter(p => p.bot);
    return (bots.find(p => p.team === team) || bots[0])?.id ?? -1;
  }

  function canSignal(pc, config) {
    if (config.iceTransportPolicy === 'all') return true;
    if (pc.getConfiguration().iceTransportPolicy !== 'relay') return false;
    const candidates = pc.localDescription.sdp.split(/\r?\n/).filter(line => line.startsWith('a=candidate:'));
    return candidates.length > 0 && candidates.every(line => /\btyp relay\b/.test(line));
  }

  function signalWhenReady(s, pc, config, onReady) {
    let sent = false, timer = null;
    const finish = () => {
      if (sent) return;
      sent = true;
      clearTimeout(timer);
      pc.onicecandidate = null;
      if (session !== s || pc.signalingState === 'closed' || !pc.localDescription) return;
      onReady(pc.localDescription);
    };
    pc.onicecandidate = e => {
      if (!e.candidate) return finish();
      if (config.iceTransportPolicy === 'all' && !timer) {
        // Don't let dropped STUN UDP (e.g. corporate firewalls) stall LAN host candidates.
        timer = setTimeout(finish, 2500);
      }
    };
  }

  function startHost(s, room) {
    s.myId = 0;
    s.team = room.mode === 'team' ? 'allied' : 'ffa';
    playerPlane.side = s.mode === 'team' ? 'allied' : playerPlane.spec.side;
    spawnAtSlot(playerPlane, 0, s.mode, s.team);
    if (s.bots) for (let id = 1; id < s.max; id++) fillSlot(s, id);
    s.ready = true;
    status = 'live';
    syncRadioContext();
    display();

    const fail = (reason = 'error') => { if (session === s) stop(reason); };

    const callbacks = {
      hasPeer: pub => s.byPub.has(pub),
      onFail: fail,
      onTimeout: pub => {
        const peer = s.byPub.get(pub);
        if (peer && !peer.plane) removePeer(s, peer.id);
      },
      onHello: async (guestPub, identity, link) => {
        if (session !== s || s.byPub.has(guestPub)) return;
        const id = nextFreeId(s);
        if (id < 0) return;
        const pc = link || new RTCPeerConnection(room.rtcConfig);
        if (link) link.slot = id;
        const flightCh = link?.flight || pc.createDataChannel('flight', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 });
        const combatCh = link?.combat || pc.createDataChannel('combat', { negotiated: true, id: 1 });
        if (s.peers.get(id)?.bot) removePeer(s, id);
        const team = pickTeam(s);
        const callsign = identity ? `${DuelCrypto.npubEncode(identity).slice(0, 14)}…` : `Pilot ${id + 1}`;
        const peer = {
          id, pub: guestPub, pc, flight: flightCh, combat: combatCh, team, callsign,
          plane: null, life: 0, received: -1, time: performance.now(), renderTime: performance.now(),
          pos: new THREE.Vector3(), vel: new THREE.Vector3(), target: new THREE.Vector3(), quat: new THREE.Quaternion()
        };
        s.peers.set(id, peer);
        s.byPub.set(guestPub, peer);

        const cleanup = () => { if (session === s && s.peers.get(id) === peer) removePeer(s, id); };
        flightCh.onclose = combatCh.onclose = flightCh.onerror = combatCh.onerror = cleanup;
        combatCh.onopen = () => {
          if (session !== s || s.peers.get(id) !== peer) return;
          s.signaling.clearPending(guestPub);
          const welcome = ['welcome', id, s.mode, team, s.max, s.name];
          if (s.data) welcome.push('shots96');
          sendChannel(combatCh, welcome);
          const hostLabel = s.identity || (typeof pilotID !== 'undefined' ? pilotID.nickname : '');
          sendChannel(combatCh, ['join', 0, playerPlane.spec.id, hostLabel, s.team, playerPlane.kills, s.life,
            false, playerPlane.wingMarks, !playerPlane.alive, s.proof, s.proof && room.pub, packMarkings(playerPlane.markings)]);
          for (const other of s.peers.values()) {
            if (other.id !== id && other.plane) {
              sendChannel(combatCh, rosterPacket(other, false));
            }
          }
          if (typeof flakBatteries !== 'undefined') {
            for (let i = 0; i < flakBatteries.length; i++) {
              const fb = flakBatteries[i];
              if (!fb.alive || fb.hp < fb.maxHp || fb.alertTimer > 0) {
                sendChannel(combatCh, ['flak', i, Math.max(0, Math.round(fb.hp)), Math.max(0, Math.round(fb.alertTimer || 0))]);
              }
            }
          }
        };
        combatCh.onmessage = e => { if (session === s && s.peers.get(id) === peer) handleCombat(s, id, e.data); };
        flightCh.onmessage = e => { if (session === s && s.peers.get(id) === peer) handleMotion(s, id, e.data, e.stamp); };
        if (link) return;
        signalWhenReady(s, pc, room.rtcConfig, desc => {
          if (!canSignal(pc, room.rtcConfig)) {
            if (activeCount(s) === 1) return fail('turn');
            s.signaling.clearPending(guestPub);
            cleanup();
            return;
          }
          s.signaling.sendOffer(guestPub, desc.sdp);
        });
        try { await pc.setLocalDescription(); } catch { cleanup(); }
      },
      onAnswer: async (guestPub, desc) => {
        const peer = s.byPub.get(guestPub);
        if (!peer || session !== s) return;
        try { await peer.pc.setRemoteDescription(desc); } catch { removePeer(s, peer.id); }
      }
    };
    if (s.data) {
      s.signaling = nostrData(room, fail, (pub, link) => callbacks.onHello(pub, null, link));
      if (room.isPublic) s.lobby = nostrArena.announce(room);
    } else {
      s.signaling = nostrArena.host(room, callbacks);
    }
  }

  function startGuest(s, room) {
    const fail = (reason = 'error') => { if (session === s) stop(reason); };
    if (s.data) s.signaling = nostrData(room, fail);
    const link = s.signaling?.hostLink;
    if (link) link.slot = 0;
    const pc = s.data ? link : new RTCPeerConnection(room.rtcConfig);
    const flightCh = link?.flight || pc.createDataChannel('flight', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 });
    const combatCh = link?.combat || pc.createDataChannel('combat', { negotiated: true, id: 1 });
    s.hostPc = pc;
    s.hostFlight = flightCh;
    s.hostCombat = combatCh;

    const closing = () => { if (session === s && !s.closeTimer) s.closeTimer = setTimeout(() => fail('left'), 1200); };
    flightCh.onclose = combatCh.onclose = flightCh.onerror = combatCh.onerror = closing;
    combatCh.onopen = () => {
      if (session !== s) return;
      const nick = !s.proof && typeof pilotID !== 'undefined' ? pilotID.nickname : '';
      const m = packMarkings(playerPlane.markings);
      const hello = ['hello', playerPlane.spec.id, s.proof, s.data ? 'shots96' : null];
      if (nick || m) hello.push(nick || '');
      if (m) hello.push(m);
      sendChannel(combatCh, hello);
    };
    combatCh.onmessage = e => { if (session === s) handleCombat(s, 0, e.data); };
    flightCh.onmessage = e => { if (session === s) handleMotion(s, 0, e.data, e.stamp); };
    if (s.data) return;

    signalWhenReady(s, pc, room.rtcConfig, desc => {
      if (!canSignal(pc, room.rtcConfig)) return fail('turn');
      s.signaling.publish(desc.type, desc.sdp);
    });
    s.signaling = nostrArena.join(room, async desc => {
      if (session !== s) return;
      clearTimeout(s.timeout);
      s.timeout = setTimeout(() => fail('ice'), 30000);
      try {
        await pc.setRemoteDescription(desc);
        await pc.setLocalDescription();
      } catch { fail('ice'); }
    }, fail);
  }

  function start(room) {
    stop();
    firstDuel = undefined;
    notices.replaceChildren();
    status = 'waiting';
    const s = session = {
      isHost: room.slot === 0,
      bots: room.slot === 0 && room.bots === true,
      nextBotLife: 10000,
      host: room.host, expires: room.expires, proof: room.proof,
      secretKey: room.key ? new Uint8Array(room.key) : null,
      myPub: room.pub || '',
      accountPub: room.proof?.pubkey || '',
      identity: room.proof && pilotID.verified(room.proof, room.host, room.expires, room.pub),
      data: room.dataUrl && (room.dataUrl.startsWith('wss:') ? 'NOSTR · WSS' : 'NOSTR · WS'),
      mode: room.mode,
      max: room.max,
      name: room.name,
      myId: 0,
      team: 'ffa',
      life: 0,
      credit: 0,
      collideCooldown: 0,
      seq: 0,
      received: -1,
      next: 0,
      ready: false,
      shots: room.dataUrl ? new ArenaShots() : null,
      peers: new Map(),
      byPub: new Map(),
      chatRate: new Map(),
      chatSeen: new Set()
    };
    if (!canFlyAircraft(playerPlane.spec.id, s.identity)) return stop('signer');
    if (s.identity) playerPlane.callsign = s.identity;
    display();
    if (s.isHost) startHost(s, room);
    else startGuest(s, room);
    if (s.data) {
      report = s.signaling.stats;
      report.shots = s.shots.stats;
    }
    if (session === s) updateRoute(s);
  }

  function stop(reason) {
    if (!session) return;
    const old = session;
    session = null;
    old.secretKey?.fill(0);
    if (typeof arenaRadio !== 'undefined' && arenaRadio) arenaRadio.syncContext(null);
    clearTimeout(old.routeTimer);
    route.hidden = true;
    route.textContent = '';
    notices.replaceChildren();
    if (reason === 'left' && old.ready && !old.isHost) notify('hostLeft');
    clearTimeout(old.timeout);
    clearTimeout(old.closeTimer);
    old.lobby?.close();
    if (old.data) old.signaling?.close(reason);
    else old.signaling?.close();
    try { old.hostPc?.close(); } catch { /* ignore */ }
    for (const p of old.peers.values()) {
      try { p.pc?.close(); } catch { /* ignore */ }
      if (p.plane) {
        disposeAircraftModel(p.plane.mesh);
        const idx = planes.indexOf(p.plane);
        if (idx >= 0) planes.splice(idx, 1);
      }
    }
    clearRounds();
    if (reason) status = reason;
    display();
  }

  function checkCollisions(s, dt, pilot = s) {
    if (pilot.collideCooldown > 0) {
      pilot.collideCooldown = Math.max(0, pilot.collideCooldown - dt);
      return;
    }
    const a = pilot.plane || playerPlane;
    if (!a.alive) return;
    for (const b of planes) {
      if (a === b || !b.alive) continue;
      const distSq = a.pos.distanceToSquared(b.pos);
      if (distSq >= 76) continue;
      pilot.collideCooldown = 0.5;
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
        hit(zone, b);
        a.takeDamage(dmg, b, true, zone);
        sound.playExplosion(mid.distanceTo(a.pos));
      }
      a.playCrashScream();
      return;
    }
  }

  function hasLocalBots(s) {
    return s.bots && s.peers.size > s.byPub.size;
  }

  function stepBots(s) {
    for (const peer of s.peers.values()) {
      if (!peer.bot) continue;
      const bot = peer.plane;
      if (!bot.alive) {
        bot.respawnTimer -= step;
        if (bot.respawnTimer <= 0) {
          spawnAtSlot(bot, peer.id, s.mode, peer.team);
          peer.sentMarks = 0;
          broadcastCombat(s, ['spawn', peer.id, ++peer.life, bot.spec.id]);
          display();
        }
        continue;
      }
      updateAI(bot, step);
      bot.stepPhysics(step);
      if (bot.alive && bot.spec.rearGun) updateRearGunner(bot, step);
      checkCollisions(s, step, peer);
    }
  }

  function tick(now, elapsed) {
    const s = session;
    if (!s || !s.ready) return;
    // The host's death screen must not suspend combat for everyone else.
    const simulateBots = hasLocalBots(s) && (!paused || s.byPub.size > 0);
    const flying = () => !paused && gameActive && playerPlane.alive;
    if (!simulateBots && !flying()) {
      s.credit = 0;
    } else {
      s.credit += Math.min(elapsed, 0.25);
      while (s.credit + 1e-9 >= step && (simulateBots || flying())) {
        s.credit -= step;
        if (flying()) {
          readPlayerControls(playerPlane, step);
          playerPlane.stepPhysics(step);
          if (playerPlane.spec.rearGun) updateRearGunner(playerPlane, step);
        }
        if (simulateBots) stepBots(s);
        updateProjectiles(step);
        if (flying()) checkCollisions(s, step);
      }
    }
    if (session !== s) return;

    if (now >= s.next) {
      const interval = s.data ? 1000 / s.signaling.motionHz(s.isHost ? s.byPub.size : s.peers.size) : 50;
      s.next = now - s.next >= interval ? now + interval : s.next + interval;
      const p = playerPlane;
      if (p.alive && p.wingMarks !== s.sentMarks) {
        s.sentMarks = p.wingMarks;
        if (s.isHost) broadcastCombat(s, ['wings', 0, s.life, p.wingMarks]);
        else sendChannel(s.hostCombat, ['wings', s.life, p.wingMarks]);
      }
      const vel = paused ? [0, 0, 0] : p.vel.toArray();
      if (s.isHost) {
        const all = [[0, s.life, p.hp, ...p.pos.toArray(), ...vel, ...p.quat.toArray(), +p.onGround, +p.gearDown]];
        for (const peer of s.peers.values()) {
          if (!peer.plane) continue;
          const rp = peer.plane;
          const state = peer.bot ? rp : peer;
          if (peer.bot && rp.alive && rp.wingMarks !== (peer.sentMarks ?? 0)) {
            peer.sentMarks = rp.wingMarks;
            broadcastCombat(s, ['wings', peer.id, peer.life, rp.wingMarks]);
          }
          all.push([peer.id, peer.life, rp.hp, ...state.pos.toArray(), ...state.vel.toArray(), ...state.quat.toArray(), +rp.onGround, +rp.gearDown]);
        }
        const seq = s.seq++;
        // All Nostr links share one WebSocket. Decide once before this tick's
        // fan-out, or the first recipients can starve every subsequent slot.
        const congested = s.data && s.signaling.bufferedAmount >= 8192;
        for (const peer of s.peers.values()) {
          if (peer.bot) continue;
          if (!s.data && (peer.flight?.readyState !== 'open' || peer.flight.bufferedAmount >= 8192)) continue;
          const rows = all.filter(r => r[0] !== peer.id);
          if (s.data) s.shots.send(peer.flight, peer.id, [seq, rows], peer.wideShots ? 96 : 24, congested);
          else peer.flight.send(JSON.stringify([seq, rows]));
        }
      } else if (s.data || (s.hostFlight?.readyState === 'open' && s.hostFlight.bufferedAmount < 4096)) {
        const msg = [s.seq++, s.life, p.hp, ...p.pos.toArray(), ...vel, ...p.quat.toArray(), +p.onGround, +p.gearDown];
        if (s.data) s.shots.send(s.hostFlight, 0, msg, s.wideShots ? 40 : 16, s.hostFlight.bufferedAmount >= 4096);
        else s.hostFlight.send(JSON.stringify(msg));
      }
      s.shots?.queues.clear();
    }

    for (const peer of s.peers.values()) {
      const r = peer.plane;
      if (!r?.alive || r.localBot) continue;
      const age = Math.max(0, (now - peer.time) / 1000);
      if (age > 12 && s.isHost) { removePeer(s, peer.id); continue; }
      const dt = Math.max(0, (now - peer.renderTime) / 1000);
      peer.renderTime = now;
      if (peer.motion) {
        peer.motion.render(r, now, dt);
      } else {
        const coast = Math.max(0, dt - Math.max(0, age - 0.15));
        r.pos.addScaledVector(r.vel, coast);
        peer.target.copy(peer.pos).addScaledVector(peer.vel, Math.min(0.15, age));
        const snap = r.pos.distanceToSquared(peer.target) > 100 * 100;
        const blend = snap ? 1 : 1 - Math.exp(-25 * dt);
        r.pos.lerp(peer.target, blend);
        r.quat.slerp(peer.quat, blend);
        r.vel.copy(peer.vel);
      }
      r.speed = r.vel.length();
      const twins = r.propGroup.userData.twinProps;
      if (twins) {
        twins[0].rotation.z += dt * 30;
        twins[1].rotation.z += dt * (r.spec.twinBoom ? -30 : 30);
      } else r.propGroup.rotation.z += dt * 30;
      r.stepGear(dt);
      r.syncMesh();
    }
  }

  function shot(pos, vel, cannon, owner = playerPlane) {
    const s = session;
    if (!s || !s.ready) return;
    const id = findPeerByPlane(s, owner);
    if (id < 0) return;
    if (s.data) {
      s.shots.add(id, cannon, [...pos.toArray(), ...vel.toArray()], true);
      return;
    }
    if (s.isHost) broadcastCombat(s, ['shot', id, cannon, ...pos.toArray(), ...vel.toArray()]);
    else sendChannel(s.hostCombat, ['shot', cannon, ...pos.toArray(), ...vel.toArray()]);
  }

  function hit(zone, attacker) {
    const s = session;
    if (!s || !s.ready) return;
    if (s.data) {
      const now = performance.now();
      if (now - (s.lastHit || 0) < 150) return;
      s.lastHit = now;
    }
    const attackerId = findPeerByPlane(s, attacker);
    if (attackerId < 0) return;
    if (s.isHost) {
      const peer = s.peers.get(attackerId);
      if (peer) sendChannel(peer.combat, ['hit', zone]);
    } else {
      sendChannel(s.hostCombat, ['hit', attackerId, zone]);
    }
  }

  function down(attacker, reason, victim = playerPlane) {
    const s = session;
    if (!s || !s.ready) return;
    const attackerId = findPeerByPlane(s, attacker);
    const cause = victim.brokenWing || (typeof reason === 'string' && reason.startsWith(L().causes.midair) ? 'midair' : '');
    if (s.isHost) {
      const id = findPeerByPlane(s, victim);
      if (id < 0) return;
      broadcastCombat(s, ['down', id, id === 0 ? s.life : s.peers.get(id).life, attackerId, cause]);
    }
    else sendChannel(s.hostCombat, ['down', s.life, attackerId, cause]);
    display();
  }

  function respawn(specId) {
    const s = session;
    if (!s || !s.ready || playerPlane.alive) return false;
    if (!canFlyAircraft(specId ?? playerPlane.spec.id, s.identity)) return false;
    clearRounds(hasLocalBots(s) ? playerPlane : null);
    s.credit = 0;
    s.collideCooldown = 0;
    if (typeof specId === 'string' && Object.hasOwn(AIRCRAFT_SPECS, specId) && specId !== playerPlane.spec.id) {
      const { kills } = playerPlane;
      disposeAircraftModel(playerPlane.mesh);
      playerPlane = planes[0] = createPlayerAircraft(AIRCRAFT_SPECS[specId]);
      playerPlane.side = s.mode === 'team' ? s.team : playerPlane.spec.side;
      playerPlane.kills = kills;
    }
    if (s.identity) playerPlane.callsign = s.identity;
    spawnAtSlot(playerPlane, s.myId, s.mode, s.team);
    s.life++;
    firstDuel = null;
    s.sentMarks = 0;
    const m = packMarkings(playerPlane.markings);
    if (s.isHost) broadcastCombat(s, m ? ['spawn', 0, s.life, playerPlane.spec.id, m] : ['spawn', 0, s.life, playerPlane.spec.id]);
    else sendChannel(s.hostCombat, m ? ['spawn', s.life, playerPlane.spec.id, m] : ['spawn', s.life, playerPlane.spec.id]);
    display();
    return true;
  }

  function flak(fb) {
    const s = session;
    if (!s || !s.ready || typeof flakBatteries === 'undefined') return;
    const idx = flakBatteries.indexOf(fb);
    if (idx < 0) return;
    const pkt = ['flak', idx, Math.max(0, Math.round(fb.hp)), Math.max(0, Math.round(fb.alertTimer || 0))];
    if (s.isHost) broadcastCombat(s, pkt);
    else sendChannel(s.hostCombat, pkt);
  }

  function isHostile(a, b) {
    const s = session;
    if (!s || a === b) return false;
    if (s.mode === 'team') return a.side !== b.side;
    return true;
  }

  window.addEventListener('pagehide', () => stop('left'));
  return {
    start, stop, tick, display, shot, hit, down, respawn, flak, isHostile, sameSquad, squadTraining,
    sendChat, syncRadioContext,
    damage() {},
    get active() { return !!session; },
    get duelReference() { return firstDuel; },
    get verifiedPilot() { return !!session?.identity; },
    get ready() { return !!session?.ready; },
    get isHostWithGuests() { return !!(session?.isHost && activeCount(session) > 1); },
    setLocked(flag) {
      session?.signaling?.setLocked(flag);
      session?.lobby?.setLocked(flag);
    }
  };
})();
