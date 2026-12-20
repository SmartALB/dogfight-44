'use strict';

// Private invitations use fresh signing keys, not a pilot's long-lived key.
// Only the encrypted payload contains the invitation secret, SDP or identity.
const nostrDuel = (() => {
  const mode = document.getElementById('opt-mode');
  const link = document.getElementById('nostr-link');
  const copy = document.getElementById('nostr-copy');
  const note = document.getElementById('nostr-message');
  const relays = ['wss://nos.lol', 'wss://relay.primal.net', 'wss://relay.damus.io'];
  const kind = 24444;
  const now = () => Math.floor(Date.now() / 1000);
  const hex = /^[a-f0-9]{64}$/;
  const supported = window.isSecureContext && /^https?:$/.test(location.protocol) &&
    window.RTCPeerConnection && window.WebSocket && window.DuelCrypto;
  let pending = null, message = '';

  function show(key) {
    message = key;
    note.textContent = L().invite[key] || '';
  }

  function reset() {
    pending?.key.fill(0);
    pending = null;
    link.value = '';
    link.hidden = copy.disabled = true;
    show('');
  }

  function makeRoom(host, secret, expires) {
    const key = DuelCrypto.generateSecretKey();
    const pub = DuelCrypto.getPublicKey(key);
    return { key, pub, host: host || pub, secret, expires, slot: host ? 1 : 0 };
  }

  function readInvite() {
    if (!supported || !location.hash.startsWith('#invite=')) return;
    const match = /^#invite=df1\.([a-f0-9]{64})\.([a-f0-9]{32})\.(\d{10})$/.exec(location.hash);
    history.replaceState(null, '', location.pathname + location.search);
    if (typeof gameActive !== 'undefined' && gameActive) return;
    reset();
    mode.value = 'nostr';
    if (match && +match[3] > now() && +match[3] <= now() + 660) {
      pending = makeRoom(match[1], match[2], +match[3]);
      show('guest');
    } else show('invalid');
    mode.dispatchEvent(new Event('change'));
  }

  if (supported) {
    mode.add(new Option(L().modeNostr, 'nostr'));
    window.addEventListener('hashchange', readInvite);
    window.addEventListener('pagehide', reset);
    readInvite();
  }
  document.getElementById('nostr-create').onclick = () => {
    reset();
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(16)),
      b => b.toString(16).padStart(2, '0')).join('');
    pending = makeRoom(null, secret, now() + 600);
    link.value = `${location.origin}${location.pathname}#invite=df1.${pending.pub}.${secret}.${pending.expires}`;
    link.hidden = copy.disabled = false;
    show('host');
  };
  link.onclick = () => link.select();
  copy.onclick = async () => {
    link.select();
    try { await navigator.clipboard.writeText(link.value); show('copied'); }
    catch { show('manual'); }
  };

  function take() {
    if (!pending || pending.expires <= now()) { reset(); show('invalid'); return null; }
    const login = document.getElementById('nostr-login').checked;
    if (login && !window.nostr?.signEvent) { show('signer'); return null; }
    const room = pending;
    pending = null;
    reset();
    room.login = login;
    room.stun = document.getElementById('nostr-stun').checked;
    return room;
  }

  // An optional NIP-07 proof binds exactly one ephemeral public key. It is
  // never published as an event or used to sign individual ICE messages.
  function binding(pub, expires) {
    return { kind: kind + 1, content: 'Dogfight 44: private duel identity',
      tags: [['p', pub], ['expiration', String(expires)]] };
  }
  function validProof(proof, pub, expires) {
    const expected = binding(pub, expires);
    return proof && proof.kind === expected.kind && proof.content === expected.content &&
      JSON.stringify(proof.tags) === JSON.stringify(expected.tags) &&
      Math.abs(now() - proof.created_at) <= 660 && DuelCrypto.verifyEvent(proof);
  }

  function connect(room, negotiate, fail) {
    const { nip44, finalizeEvent, verifyEvent } = DuelCrypto;
    let remote = room.slot ? room.host : null;
    let proof = null, stage = room.slot ? 'offer' : 'hello';
    let closed = false, retry, deadline, budget = 32;
    let budgetWindow = now();
    const sockets = [];
    const seen = new Set();
    const expire = setTimeout(() => fail('expired'), Math.max(0, room.expires * 1000 - Date.now()));
    const conversation = pub => nip44.utils.getConversationKey(room.key, pub);

    function close() {
      if (closed) return;
      closed = true;
      clearInterval(retry);
      clearTimeout(expire);
      clearTimeout(deadline);
      for (const ws of sockets) ws.close();
      room.key.fill(0);
      room.secret = '';
    }

    function publish(type, sdp = '') {
      if (closed || !remote) return;
      if (room.expires <= now()) return fail('expired');
      try {
        const content = nip44.encrypt(JSON.stringify({
          type, sdp, proof, secret: room.secret, expires: room.expires
        }), conversation(remote));
        const event = finalizeEvent({
          kind, created_at: now(), content, tags: [['p', remote], ['expiration', String(room.expires)]]
        }, room.key);
        const frame = JSON.stringify(['EVENT', event]);
        for (const ws of sockets) if (ws.readyState === WebSocket.OPEN) ws.send(frame);
      } catch { fail('error'); }
    }

    function receive(ws, data) {
      if (closed || stage === 'done' || typeof data !== 'string' || data.length > 100000) return;
      let event, payload;
      try {
        if (room.expires <= now()) return fail('expired');
        const [op, sub, e] = JSON.parse(data);
        // A connected relay can still refuse a subscription or require auth.
        // Never answer a relay's auth challenge with the user's signer.
        if ((op === 'CLOSED' && sub === 'df44') || (op === 'OK' && e === false)) {
          ws.close();
          return;
        }
        if (now() - budgetWindow >= 10) { budgetWindow = now(); budget = 32; }
        if (op !== 'EVENT' || sub !== 'df44' || e.kind !== kind || !hex.test(e.pubkey) ||
            (remote && e.pubkey !== remote) || e.pubkey === room.pub ||
            e.tags[0]?.[0] !== 'p' || e.tags[0]?.[1] !== room.pub ||
            !Number.isInteger(e.created_at) || Math.abs(now() - e.created_at) > 90 ||
            seen.has(e.id) || !hex.test(e.id) || --budget < 0 || !verifyEvent(e)) return;
        event = e;
        if (seen.size >= 64) seen.delete(seen.values().next().value);
        seen.add(e.id);
        payload = JSON.parse(nip44.decrypt(e.content, conversation(e.pubkey)));
        if (payload.secret !== room.secret || payload.expires !== room.expires ||
            payload.type !== stage || typeof payload.sdp !== 'string' || payload.sdp.length > 32768 ||
            (stage !== 'hello' && !payload.sdp.startsWith('v=0')) ||
            (payload.proof !== null && !validProof(payload.proof, e.pubkey, room.expires))) return;
      } catch { return; } // Malformed or unrelated relay event.
      remote = event.pubkey; // First valid hello claims the host's single seat.
      stage = payload.type === 'hello' ? 'answer' : 'done';
      clearInterval(retry);
      negotiate(payload.type === 'hello' ? null : { type: payload.type, sdp: payload.sdp },
        payload.proof?.pubkey);
    }

    async function open() {
      if (room.login) {
        try {
          proof = await window.nostr.signEvent({ ...binding(room.pub, room.expires), created_at: now() });
          if (!validProof(proof, room.pub, room.expires)) throw Error('Invalid proof');
        } catch { if (!closed) fail('signer'); return; }
      }
      if (closed) return;
      deadline = setTimeout(() => fail('relay'), 12000);
      for (const url of relays) {
        const ws = new WebSocket(url);
        sockets.push(ws);
        ws.onopen = () => {
          if (closed) return;
          clearTimeout(deadline);
          ws.send(JSON.stringify(['REQ', 'df44', { kinds: [kind], '#p': [room.pub], limit: 0 }]));
          if (room.slot && stage === 'offer' && !retry) {
            publish('hello');
            retry = setInterval(() => publish('hello'), 8000);
          }
        };
        ws.onmessage = e => receive(ws, e.data);
        ws.onclose = () => {
          if (!closed && stage !== 'done' && sockets.every(sock => sock.readyState >= WebSocket.CLOSING)) fail('relay');
        };
      }
    }
    open().catch(() => { if (!closed) fail('relay'); });
    return { close, publish };
  }

  return {
    take, connect,
    sync(enabled) {
      document.getElementById('nostr-panel').hidden = !enabled;
      link.setAttribute('aria-label', L().hangar.copyInvite);
      if (enabled) show(message);
      else reset();
    }
  };
})();
