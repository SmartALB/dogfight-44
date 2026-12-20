'use strict';

// Only the local test server provides signaling. No requests in single player.
if (location.origin === 'http://127.0.0.1:8045' && window.RTCPeerConnection) {
  document.getElementById('opt-mode').add(new Option(L().modeFlight, 'flight'));
}

const flight = (() => {
  let session = null;
  let status = 'waiting';

  function display() {
    document.getElementById('hud-score-left').textContent = 'WebRTC';
    document.getElementById('hud-score-right').textContent = L().flightStatus[status];
  }

  function stop(reason) {
    if (!session) return;
    const old = session;
    session = null;
    clearTimeout(old.timeout);
    old.events.close();
    old.peer.close();
    if (old.remote) {
      scene.remove(old.remote.mesh);
      planes.splice(1, 1);
    }
    if (reason) {
      status = reason;
      display();
    }
  }

  function receive(s, data) {
    if (typeof data !== 'string' || data.length > 512) return;
    let packet;
    try { packet = JSON.parse(data); } catch { return; }
    if (!Array.isArray(packet) || packet.length !== 12) return;
    const [seq, id, ...values] = packet;
    if (!Number.isSafeInteger(seq) || seq <= s.received || typeof id !== 'string' ||
        !Object.hasOwn(AIRCRAFT_SPECS, id) || !values.every(v => Number.isFinite(v) && Math.abs(v) < 1e6) ||
        Math.abs(Math.hypot(...values.slice(6)) - 1) > 0.01) return;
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
      planes.push(s.remote);
      clearTimeout(s.timeout);
      status = 'live';
      display();
    }
  }

  function start() {
    status = 'waiting';
    display();
    const peer = new RTCPeerConnection({ iceServers: [] });
    const events = new EventSource('/api/flight');
    const channel = peer.createDataChannel('flight', {
      negotiated: true, id: 0, ordered: false, maxRetransmits: 0
    });
    const s = session = {
      peer, events, channel, received: -1, seq: 0, next: 0,
      pos: new THREE.Vector3(), vel: new THREE.Vector3(),
      target: new THREE.Vector3(), quat: new THREE.Quaternion()
    };
    const fail = () => { if (session === s) stop('error'); };
    events.onerror = channel.onerror = channel.onclose = fail;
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
          const direction = s.slot ? -1 : 1;
          playerPlane.spawn(new THREE.Vector3(0, 700, direction * 750), s.slot ? Math.PI : 0);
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

  function tick(now, dt) {
    const s = session;
    if (!s || s.channel.readyState !== 'open') return;
    if (now >= s.next && s.channel.bufferedAmount < 4096) {
      const p = playerPlane;
      const velocity = paused ? [0, 0, 0] : p.vel.toArray();
      s.channel.send(JSON.stringify([s.seq++, p.spec.id, ...p.pos.toArray(), ...velocity, ...p.quat.toArray()]));
      s.next = now + 50;
    }
    const r = s.remote;
    if (!r) return;
    // Smooth packet jitter, but never coast indefinitely after a lost update.
    const age = Math.max(0, (now - s.time) / 1000);
    if (age > 10) return stop('left');
    const blend = 1 - Math.exp(-25 * dt);
    s.target.copy(s.pos).addScaledVector(s.vel, Math.min(0.15, age));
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
  return { start, stop, tick, display, get ready() { return !!session?.remote; } };
})();
