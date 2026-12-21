'use strict';

// Private arena only. One subscription per pilot, one NIP-44 session per
// host/guest pair. Never send these high-rate events to the lobby relays.
function nostrData(room, fail, accept) {
  const { nip44, finalizeEvent, verifyEvent } = DuelCrypto;
  const kind = 24446, links = new Map(), retired = new Set();
  const seconds = () => Math.floor(Date.now() / 1000);
  let socket, closed = false, locked = false, subscribed = false;
  let retry, budget = 256, windowStart = performance.now();
  const timeout = setTimeout(() => fail('relay'), 12000);
  const expiry = setTimeout(() => fail('expired'), Math.max(0, room.expires * 1000 - Date.now()));
  const watchdog = setInterval(() => {
    for (const link of links.values()) {
      if (performance.now() - link.last > 12000) link.combat.onclose?.();
    }
  }, 1000);

  function makeLink(pub, key = nip44.utils.getConversationKey(room.key, pub)) {
    const sent = [0, 0, 0], seen = [0, 0, 0];
    function send(type, raw) {
      if (closed || !subscribed || !links.has(pub)) return;
      if (socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > 65536) return fail('relay');
      try {
        const content = nip44.encrypt(JSON.stringify([room.secret, type, ++sent[type], raw]), key);
        const event = finalizeEvent({ kind, tags: [['p', pub]], created_at: seconds(), content }, room.key);
        socket.send(JSON.stringify(['EVENT', event]));
      } catch { fail('relay'); }
    }
    function channel(type) {
      return {
        get readyState() { return subscribed && links.has(pub) ? 'open' : 'connecting'; },
        // Drop stale motion under pressure, but let send() fail closed for combat.
        get bufferedAmount() { return type === 1 ? socket?.bufferedAmount || 0 : 0; },
        send(raw) { send(type, raw); }
      };
    }
    const link = {
      key, seen, last: performance.now(), flight: channel(1), combat: channel(2),
      knock() { send(0, 'join'); },
      close() {
        key.fill(0);
        links.delete(pub);
        retired.add(pub);
      }
    };
    links.set(pub, link);
    return link;
  }

  const hostLink = accept ? null : makeLink(room.host);
  function receive(raw) {
    if (closed || typeof raw !== 'string' || raw.length > 16384) return;
    if (performance.now() - windowStart >= 1000) {
      windowStart = performance.now();
      budget = 256;
    }
    let frame;
    try { frame = JSON.parse(raw); } catch { return; }
    if (!Array.isArray(frame)) return;
    const [op, sub, e] = frame;
    if ((op === 'OK' && e === false) || op === 'CLOSED') return fail('relay');
    if (sub !== 'flight') return;
    if (op === 'EOSE' && !subscribed) {
      clearTimeout(timeout);
      subscribed = true;
      if (hostLink) {
        hostLink.knock();
        retry = setInterval(hostLink.knock, 1500);
      }
      return;
    }
    if (!subscribed || op !== 'EVENT' || e?.kind !== kind || --budget < 0) return;
    const pub = e.pubkey;
    let link = links.get(pub);
    if (!link && (!accept || locked || retired.has(pub) || links.size >= room.max - 1)) return;
    if (!/^[a-f0-9]{64}$/.test(pub) || pub === room.pub ||
        !Number.isInteger(e.created_at) || Math.abs(seconds() - e.created_at) > 60 ||
        JSON.stringify(e.tags) !== JSON.stringify([['p', room.pub]])) return;
    let key, packet;
    try {
      if (!verifyEvent(e)) return;
      key = link?.key || nip44.utils.getConversationKey(room.key, pub);
      packet = JSON.parse(nip44.decrypt(e.content, key));
    } catch { return; }
    if (!Array.isArray(packet) || packet[0] !== room.secret) return;
    const [, type, seq, body] = packet;
    if (![0, 1, 2].includes(type) || typeof body !== 'string' || !Number.isSafeInteger(seq) || seq < 1) return;
    if (!link) {
      if (type !== 0 || body !== 'join') return;
      link = makeLink(pub, key);
      link.seen[0] = seq;
      accept(pub, link);
      link.combat.onopen?.();
      return;
    }
    if (!type || seq <= link.seen[type]) return;
    // Motion snapshots supersede one another. A missing combat event can
    // invalidate the roster or a respawn, so disconnect rather than desync.
    if (type === 2 && seq !== link.seen[type] + 1) return link.combat.onclose?.();
    link.last = performance.now();
    link.seen[type] = seq;
    if (hostLink && type === 2 && seq === 1) {
      clearInterval(retry);
      link.combat.onopen?.();
    }
    (type === 1 ? link.flight : link.combat).onmessage?.({ data: body });
  }
  try {
    socket = new WebSocket(room.dataUrl);
    socket.onopen = () => {
      if (!closed) socket.send(JSON.stringify(['REQ', 'flight', { kinds: [kind], '#p': [room.pub], limit: 0 }]));
    };
    socket.onmessage = event => receive(event.data);
    socket.onclose = () => { if (!closed) fail('relay'); };
  } catch { queueMicrotask(() => fail('relay')); }
  return {
    hostLink,
    get congested() { return socket?.bufferedAmount > 2048; },
    setLocked(flag) { locked = flag; },
    setPlayers() {}, clearPending() {},
    close() {
      closed = true;
      clearInterval(retry);
      clearInterval(watchdog);
      clearTimeout(timeout);
      clearTimeout(expiry);
      for (const link of links.values()) link.close();
      room.key.fill(0);
      socket?.close();
    }
  };
}
