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
    take, connect, relays, kind, now, hex, supported, binding, validProof,
    sync(enabled) {
      document.getElementById('nostr-panel').hidden = !enabled;
      link.setAttribute('aria-label', L().hangar.copyInvite);
      if (enabled) show(message);
      else reset();
    }
  };
})();

// Multi-pilot Nostr Arena (2-6 pilots): private invite links (default) or
// optional public Kind-30078 lobby discovery. Uses ephemeral keys only.
const nostrArena = (() => {
  const { relays, kind, now, hex, supported, binding, validProof } = nostrDuel;
  const lobbyKind = 30078;
  const lobbyTag = 'dogfight44-arena';
  const modeEl = document.getElementById('opt-mode');
  const panel = document.getElementById('arena-panel');
  const link = document.getElementById('arena-link');
  const copy = document.getElementById('arena-copy');
  const note = document.getElementById('arena-message');
  const listEl = document.getElementById('arena-lobby-list');
  let pending = null, message = '', browser = null, selectedLobby = null;

  function show(key) {
    message = key;
    if (note) note.textContent = L().arena?.[key] || L().invite?.[key] || '';
  }

  function reset() {
    pending?.key.fill(0);
    pending = null;
    selectedLobby = null;
    if (link) { link.value = ''; link.hidden = true; }
    if (copy) copy.disabled = true;
    show('');
  }

  function makeRoom(opts) {
    const key = DuelCrypto.generateSecretKey();
    const pub = DuelCrypto.getPublicKey(key);
    return {
      arena: true, key, pub,
      host: opts.host || pub,
      slot: opts.host ? 1 : 0,
      secret: opts.secret || '',
      expires: opts.expires || (now() + 7200),
      mode: opts.mode === 'team' ? 'team' : 'ffa',
      max: Math.max(2, Math.min(6, Number(opts.max) || 6)),
      name: String(opts.name || 'Arena \'44').trim().slice(0, 24) || 'Arena \'44',
      isPublic: !!opts.isPublic
    };
  }

  function readInvite() {
    if (!supported || !panel || !location.hash.startsWith('#arena=')) return;
    const match = /^#arena=df2\.([a-f0-9]{64})\.([a-f0-9]{32})\.(\d{10})\.(ffa|team)\.([2-6])$/.exec(location.hash);
    history.replaceState(null, '', location.pathname + location.search);
    if (typeof gameActive !== 'undefined' && gameActive) return;
    reset();
    modeEl.value = 'arena';
    if (match && +match[3] > now() && +match[3] <= now() + 7260) {
      pending = makeRoom({ host: match[1], secret: match[2], expires: +match[3], mode: match[4], max: +match[5], isPublic: false });
      show('guestReady');
    } else show('invalid');
    modeEl.dispatchEvent(new Event('change'));
  }

  function createHostRoom() {
    reset();
    const isPublic = !!document.getElementById('arena-public')?.checked;
    const secret = isPublic ? '' : Array.from(crypto.getRandomValues(new Uint8Array(16)),
      b => b.toString(16).padStart(2, '0')).join('');
    const mode = document.getElementById('arena-mode')?.value === 'team' ? 'team' : 'ffa';
    const max = Math.max(2, Math.min(6, parseInt(document.getElementById('arena-max')?.value, 10) || 6));
    const name = document.getElementById('arena-name')?.value || 'Arena \'44';
    pending = makeRoom({ secret, expires: now() + 7200, mode, max, name, isPublic });
    if (!isPublic && link && copy) {
      link.value = `${location.origin}${location.pathname}#arena=df2.${pending.pub}.${secret}.${pending.expires}.${mode}.${max}`;
      link.hidden = copy.disabled = false;
      show('hostPrivate');
    } else {
      show('hostPublic');
    }
    return pending;
  }

  function selectPublicRoom(entry) {
    reset();
    selectedLobby = entry;
    pending = makeRoom({ host: entry.pub, secret: '', expires: now() + 7200, mode: entry.mode, max: entry.max, name: entry.name, isPublic: true });
    show('lobbySelected');
  }

  function take() {
    if (!pending) createHostRoom();
    if (!pending || pending.expires <= now()) { reset(); show('invalid'); return null; }
    const login = !!document.getElementById('arena-login')?.checked;
    if (login && !window.nostr?.signEvent) { show('signer'); return null; }
    const room = pending;
    pending = null;
    reset();
    stopBrowse();
    room.login = login;
    room.stun = document.getElementById('arena-stun')?.checked !== false;
    return room;
  }

  function renderLobby(rooms) {
    if (!listEl) return;
    listEl.innerHTML = '';
    if (!rooms.length) {
      const empty = document.createElement('div');
      empty.className = 'arena-lobby-empty';
      empty.textContent = L().arena?.lobbyEmpty || 'No public arenas found.';
      listEl.appendChild(empty);
      return;
    }
    for (const r of rooms) {
      const row = document.createElement('div');
      row.className = 'arena-lobby-row' + (selectedLobby?.pub === r.pub ? ' selected' : '');
      const info = document.createElement('span');
      info.textContent = `${r.name} · ${r.mode.toUpperCase()} · ${r.players}/${r.max}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-sec arena-join-btn';
      btn.textContent = L().arena?.join || 'Join';
      btn.onclick = () => {
        selectPublicRoom(r);
        renderLobby(rooms);
        document.getElementById('btn-launch')?.click();
      };
      row.append(info, btn);
      listEl.appendChild(row);
    }
  }

  function browse(onUpdate) {
    const { verifyEvent } = DuelCrypto;
    const rooms = new Map();
    const sockets = [];
    let closed = false;
    const emit = () => {
      if (closed) return;
      const cutoff = now() - 120;
      const list = [];
      for (const [pub, r] of rooms) {
        if (!r.open || r.players <= 0 || r.players >= r.max || r.created_at < cutoff) {
          rooms.delete(pub);
          continue;
        }
        list.push(r);
      }
      list.sort((a, b) => b.created_at - a.created_at);
      onUpdate(list);
    };
    for (const url of relays) {
      const ws = new WebSocket(url);
      sockets.push(ws);
      ws.onopen = () => {
        if (closed) return;
        ws.send(JSON.stringify(['REQ', 'df44-lobby', { kinds: [lobbyKind], '#t': [lobbyTag], since: now() - 120, limit: 30 }]));
      };
      ws.onmessage = ev => {
        if (closed || typeof ev.data !== 'string' || ev.data.length > 8192) return;
        try {
          const [op, sub, e] = JSON.parse(ev.data);
          if (op === 'CLOSED' && sub === 'df44-lobby') return ws.close();
          if (op !== 'EVENT' || sub !== 'df44-lobby' || e.kind !== lobbyKind || !hex.test(e.pubkey) ||
              !Number.isInteger(e.created_at) || e.created_at < now() - 120 || e.created_at > now() + 30) return;
          const dTag = e.tags?.find(t => t[0] === 'd')?.[1];
          if (dTag !== e.pubkey || !verifyEvent(e)) return;
          const prev = rooms.get(e.pubkey);
          if (prev && prev.created_at >= e.created_at) return;
          const data = JSON.parse(e.content);
          if (!data || data.v !== 1 || typeof data.name !== 'string') return;
          const mode = data.mode === 'team' ? 'team' : data.mode === 'ffa' ? 'ffa' : null;
          const max = Number.isInteger(data.max) && data.max >= 2 && data.max <= 6 ? data.max : null;
          const players = Number.isInteger(data.players) && data.players >= 0 && data.players <= 6 ? data.players : null;
          if (!mode || max === null || players === null || typeof data.open !== 'boolean') return;
          rooms.set(e.pubkey, {
            pub: e.pubkey, name: data.name.trim().slice(0, 24) || 'Arena \'44',
            mode, max, players, open: data.open, created_at: e.created_at
          });
          emit();
        } catch { /* ignore malformed lobby events */ }
      };
    }
    const prune = setInterval(emit, 15000);
    return {
      close() {
        if (closed) return;
        closed = true;
        clearInterval(prune);
        for (const ws of sockets) ws.close();
      }
    };
  }

  function startBrowse() {
    stopBrowse();
    if (!supported || !listEl) return;
    renderLobby([]);
    browser = browse(renderLobby);
  }

  function stopBrowse() {
    browser?.close();
    browser = null;
  }

  function host(room, callbacks) {
    const { nip44, finalizeEvent, verifyEvent } = DuelCrypto;
    let proof = null, closed = false, locked = false, players = 1;
    let deadline, heartbeat, budget = 64, budgetWindow = now();
    const sockets = [], seen = new Set(), pendingGuests = new Map(), perPeerRate = new Map();
    const expire = setTimeout(() => callbacks.onFail('expired'), Math.max(0, room.expires * 1000 - Date.now()));
    const conversation = pub => nip44.utils.getConversationKey(room.key, pub);

    function sendAll(frame) {
      for (const ws of sockets) if (ws.readyState === WebSocket.OPEN) ws.send(frame);
    }

    function publishLobby(open = true) {
      if (!room.isPublic || closed) return;
      try {
        const event = finalizeEvent({
          kind: lobbyKind,
          created_at: now(),
          content: JSON.stringify({
            v: 1, name: room.name, mode: room.mode,
            players: open ? players : 0, max: room.max,
            open: open && !locked && players < room.max
          }),
          tags: [['d', room.pub], ['t', lobbyTag], ['expiration', String(now() + (open ? 90 : 5))]]
        }, room.key);
        sendAll(JSON.stringify(['EVENT', event]));
      } catch { /* non-fatal */ }
    }

    function sendOffer(guestPub, sdp) {
      if (closed || !hex.test(guestPub)) return;
      try {
        const content = nip44.encrypt(JSON.stringify({
          type: 'offer', sdp, proof, secret: room.secret, expires: room.isPublic ? 0 : room.expires
        }), conversation(guestPub));
        const event = finalizeEvent({
          kind, created_at: now(), content, tags: [['p', guestPub], ['expiration', String(now() + 120)]]
        }, room.key);
        sendAll(JSON.stringify(['EVENT', event]));
      } catch { /* ignore */ }
    }

    function clearPending(guestPub) {
      const timer = pendingGuests.get(guestPub);
      if (timer) clearTimeout(timer);
      pendingGuests.delete(guestPub);
    }

    function close() {
      if (closed) return;
      if (room.isPublic) publishLobby(false);
      closed = true;
      clearTimeout(expire);
      clearTimeout(deadline);
      clearInterval(heartbeat);
      for (const timer of pendingGuests.values()) clearTimeout(timer);
      pendingGuests.clear();
      for (const ws of sockets) ws.close();
      room.key.fill(0);
      room.secret = '';
    }

    function receive(ws, data) {
      if (closed || typeof data !== 'string' || data.length > 100000) return;
      let event, payload;
      try {
        if (room.expires <= now()) return callbacks.onFail('expired');
        const [op, sub, e] = JSON.parse(data);
        if ((op === 'CLOSED' && sub === 'df44') || (op === 'OK' && e === false)) {
          ws.close();
          return;
        }
        if (now() - budgetWindow >= 10) { budgetWindow = now(); budget = 64; perPeerRate.clear(); }
        if (op !== 'EVENT' || sub !== 'df44' || e.kind !== kind || !hex.test(e.pubkey) ||
            e.pubkey === room.pub || e.tags[0]?.[0] !== 'p' || e.tags[0]?.[1] !== room.pub ||
            !Number.isInteger(e.created_at) || Math.abs(now() - e.created_at) > 90 ||
            seen.has(e.id) || !hex.test(e.id) || --budget < 0) return;
        const count = (perPeerRate.get(e.pubkey) || 0) + 1;
        if (count > 6) return;
        perPeerRate.set(e.pubkey, count);
        if (!verifyEvent(e)) return;
        event = e;
        if (seen.size >= 128) seen.delete(seen.values().next().value);
        seen.add(e.id);
        payload = JSON.parse(nip44.decrypt(e.content, conversation(e.pubkey)));
        const expectedSecret = room.isPublic ? '' : room.secret;
        const expectedExpires = room.isPublic ? 0 : room.expires;
        if (payload.secret !== expectedSecret || payload.expires !== expectedExpires ||
            typeof payload.sdp !== 'string' || payload.sdp.length > 32768 ||
            (payload.proof !== null && !validProof(payload.proof, e.pubkey, room.expires))) return;
      } catch { return; }

      if (payload.type === 'hello') {
        if (locked || pendingGuests.has(event.pubkey) || pendingGuests.size >= 2 ||
            players + pendingGuests.size >= room.max || callbacks.hasPeer(event.pubkey)) return;
        const timer = setTimeout(() => {
          pendingGuests.delete(event.pubkey);
          callbacks.onTimeout(event.pubkey);
        }, 15000);
        pendingGuests.set(event.pubkey, timer);
        callbacks.onHello(event.pubkey, payload.proof?.pubkey);
      } else if (payload.type === 'answer' && pendingGuests.has(event.pubkey) && payload.sdp.startsWith('v=0')) {
        callbacks.onAnswer(event.pubkey, { type: 'answer', sdp: payload.sdp });
      }
    }

    async function open() {
      if (room.login) {
        try {
          proof = await window.nostr.signEvent({ ...binding(room.pub, room.expires), created_at: now() });
          if (!validProof(proof, room.pub, room.expires)) throw Error('Invalid proof');
        } catch { if (!closed) callbacks.onFail('signer'); return; }
      }
      if (closed) return;
      deadline = setTimeout(() => callbacks.onFail('relay'), 12000);
      for (const url of relays) {
        const ws = new WebSocket(url);
        sockets.push(ws);
        ws.onopen = () => {
          if (closed) return;
          clearTimeout(deadline);
          ws.send(JSON.stringify(['REQ', 'df44', { kinds: [kind], '#p': [room.pub], limit: 0 }]));
          if (room.isPublic) {
            publishLobby(true);
            if (!heartbeat) heartbeat = setInterval(() => publishLobby(true), 35000);
          }
        };
        ws.onmessage = e => receive(ws, e.data);
        ws.onclose = () => {
          if (!closed && sockets.every(sock => sock.readyState >= WebSocket.CLOSING)) callbacks.onFail('relay');
        };
      }
    }
    open().catch(() => { if (!closed) callbacks.onFail('relay'); });

    return {
      close, sendOffer, clearPending,
      setPlayers(n) { players = n; publishLobby(true); },
      setLocked(flag) { locked = !!flag; publishLobby(true); }
    };
  }

  function join(room, negotiate, fail) {
    const { nip44, finalizeEvent, verifyEvent } = DuelCrypto;
    let proof = null, stage = 'offer', closed = false, retry, deadline, budget = 32, budgetWindow = now();
    const sockets = [], seen = new Set();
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
      if (closed) return;
      try {
        const content = nip44.encrypt(JSON.stringify({
          type, sdp, proof, secret: room.isPublic ? '' : room.secret, expires: room.isPublic ? 0 : room.expires
        }), conversation(room.host));
        const event = finalizeEvent({
          kind, created_at: now(), content, tags: [['p', room.host], ['expiration', String(now() + 120)]]
        }, room.key);
        const frame = JSON.stringify(['EVENT', event]);
        for (const ws of sockets) if (ws.readyState === WebSocket.OPEN) ws.send(frame);
      } catch { fail('error'); }
    }

    function receive(ws, data) {
      if (closed || stage === 'done' || typeof data !== 'string' || data.length > 100000) return;
      let payload;
      try {
        const [op, sub, e] = JSON.parse(data);
        if ((op === 'CLOSED' && sub === 'df44') || (op === 'OK' && e === false)) { ws.close(); return; }
        if (now() - budgetWindow >= 10) { budgetWindow = now(); budget = 32; }
        if (op !== 'EVENT' || sub !== 'df44' || e.kind !== kind || e.pubkey !== room.host ||
            e.tags[0]?.[0] !== 'p' || e.tags[0]?.[1] !== room.pub ||
            !Number.isInteger(e.created_at) || Math.abs(now() - e.created_at) > 90 ||
            seen.has(e.id) || !hex.test(e.id) || --budget < 0 || !verifyEvent(e)) return;
        if (seen.size >= 64) seen.delete(seen.values().next().value);
        seen.add(e.id);
        payload = JSON.parse(nip44.decrypt(e.content, conversation(e.pubkey)));
        const expectedSecret = room.isPublic ? '' : room.secret;
        const expectedExpires = room.isPublic ? 0 : room.expires;
        if (payload.secret !== expectedSecret || payload.expires !== expectedExpires ||
            payload.type !== 'offer' || typeof payload.sdp !== 'string' || !payload.sdp.startsWith('v=0') ||
            (payload.proof !== null && !validProof(payload.proof, e.pubkey, room.expires))) return;
      } catch { return; }
      stage = 'done';
      clearInterval(retry);
      negotiate({ type: 'offer', sdp: payload.sdp }, payload.proof?.pubkey);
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
          if (!retry) {
            publish('hello');
            retry = setInterval(() => publish('hello'), 6000);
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

  if (supported && panel) {
    modeEl.add(new Option(L().modeArena, 'arena'));
    window.addEventListener('hashchange', readInvite);
    window.addEventListener('pagehide', () => { reset(); stopBrowse(); });
    document.getElementById('arena-create').onclick = () => createHostRoom();
    document.getElementById('arena-refresh').onclick = () => startBrowse();
    if (link) link.onclick = () => link.select();
    if (copy) copy.onclick = async () => {
      link.select();
      try { await navigator.clipboard.writeText(link.value); show('copied'); }
      catch { show('manual'); }
    };
    readInvite();
  }

  return {
    take, host, join, browse, createHostRoom, selectPublicRoom,
    sync(enabled) {
      if (!panel) return;
      panel.hidden = !enabled;
      if (enabled) {
        show(message);
        startBrowse();
      } else {
        stopBrowse();
        reset();
      }
    }
  };
})();
