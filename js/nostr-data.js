'use strict';

// Private arena only. One subscription per pilot, one NIP-44 session per
// host/guest pair. Never send these high-rate events to the lobby relays.
function nostrData(room, fail, accept, probe = null) {
  const { nip44, finalizeEvent, verifyEvent } = DuelCrypto;
  const kind = 24446, links = new Map(), retired = new Set(), motionIds = new Set();
  const seconds = () => Math.floor(Date.now() / 1000);
  let socket, closed = false, locked = false, subscribed = false;
  let authId, authenticated = false, eose = false, retryRead = false;
  let rateLimitedUntil = 0;
  const requireAuth = new URL(room.dataUrl).hostname === 'relay.openagents.com';
  let retry, budget = 256, windowStart = performance.now();
  const timeout = setTimeout(() => fail(authId || requireAuth ? 'dataAuth' : 'relay'), 12000);
  const expiry = setTimeout(() => fail('expired'), Math.max(0, room.expires * 1000 - Date.now()));
  const watchdog = setInterval(() => {
    for (const link of links.values()) {
      if (performance.now() - link.last > 12000) link.combat.onclose?.();
    }
  }, 1000);

  function makeLink(pub, key = nip44.utils.getConversationKey(room.key, pub)) {
    const sent = [0, 0, 0], seen = [0, 0, 0];
    const outstanding = new Map();
    const origin = Math.round(performance.now());
    let echo, rtt, measuredAt = -Infinity;

    // Optional tail on encrypted motion packets. Old clients read the first
    // four fields only. Echo a sequence and time held, not a wall clock.
    function motionPacket(packet, original) {
      const now = Math.round(performance.now());
      const limit = nip44.utils.calcPaddedLen(original.length); // numeric JSON, ASCII only
      packet.push(now - origin);
      if (echo) packet.push(echo.seq, now - echo.at);
      let text = JSON.stringify(packet);
      if (text.length > limit) {
        // Free padding space without changing the existing motion row layout.
        packet[3] = JSON.stringify(JSON.parse(packet[3]), (_, n) =>
          typeof n === 'number' && !Number.isInteger(n) ? +n.toFixed(6) : n);
        text = JSON.stringify(packet);
      }
      if (text.length > limit) text = JSON.stringify(packet.slice(0, 5));
      if (text.length > limit) return original;
      outstanding.set(packet[2], now);
      if (outstanding.size > 64) outstanding.delete(outstanding.keys().next().value);
      return text;
    }

    function timing(packet) {
      const [, , seq, , stamp, ack, held] = packet;
      if (!Number.isSafeInteger(stamp) || stamp < 0) return;
      const now = Math.round(performance.now());
      echo = { seq, at: now };
      const start = outstanding.get(ack);
      if (start !== undefined && Number.isSafeInteger(held) && held >= 0) {
        outstanding.delete(ack);
        const sample = now - start - held;
        if (sample >= 0 && sample <= 5000) {
          rtt = rtt === undefined ? sample : rtt + (sample - rtt) * 0.2;
          measuredAt = now;
        }
      }
      return stamp;
    }
    function send(type, raw) {
      if (closed || !subscribed || !links.has(pub)) return;
      if (socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > 65536) return fail('relay');
      try {
        const packet = [room.secret, type, ++sent[type], raw];
        const original = JSON.stringify(packet);
        const content = nip44.encrypt(type === 1 ? motionPacket(packet, original) : original, key);
        const event = finalizeEvent({ kind, tags: [['p', pub]], created_at: seconds(), content }, room.key);
        if (type === 1) {
          if (motionIds.size >= 64) motionIds.delete(motionIds.values().next().value);
          motionIds.add(event.id);
        }
        probe?.sending(event.id);
        socket.send(JSON.stringify(['EVENT', event]));
      } catch { fail('relay'); }
    }
    function channel(type) {
      return {
        get rtt() { return performance.now() - measuredAt < 3000 ? rtt : undefined; },
        get readyState() { return subscribed && links.has(pub) ? 'open' : 'connecting'; },
        // Drop stale motion under pressure, but let send() fail closed for combat.
        get bufferedAmount() { return type === 1 ? socket?.bufferedAmount || 0 : 0; },
        send(raw) { send(type, raw); }
      };
    }
    const link = {
      key, seen, timing, last: performance.now(), flight: channel(1), combat: channel(2),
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
  function subscribe() {
    socket.send(JSON.stringify(['REQ', 'flight', { kinds: [kind], '#p': [room.pub], limit: 0 }]));
  }
  function ready() {
    if (subscribed || !eose || ((authId || requireAuth) && !authenticated)) return;
    clearTimeout(timeout);
    subscribed = true;
    probe?.ready(authenticated);
    if (hostLink) {
      hostLink.knock();
      if (!probe) retry = setInterval(hostLink.knock, 1500);
    }
  }
  function receive(raw) {
    if (closed || typeof raw !== 'string' || raw.length > 16384) return;
    if (performance.now() - windowStart >= 1000) {
      windowStart = performance.now();
      budget = 256;
    }
    let frame;
    try { frame = JSON.parse(raw); } catch { return; }
    if (!Array.isArray(frame)) return;
    const [op, sub, e, reason] = frame;
    // NIP-42: sign only a fixed authentication template for the selected
    // endpoint, once per socket, with the ephemeral pilot key (never NIP-07).
    if (op === 'AUTH') {
      if (authId || subscribed || typeof sub !== 'string' || !sub.length || sub.length > 1024) return fail('dataAuth');
      try {
        const event = finalizeEvent({ kind: 22242, created_at: seconds(), content: '',
          tags: [['relay', socket.url], ['challenge', sub]] }, room.key);
        authId = event.id;
        socket.send(JSON.stringify(['AUTH', event]));
      } catch { fail('dataAuth'); }
      return;
    }
    if (op === 'OK') {
      if (authId && sub === authId) {
        if (e !== true) return fail('dataAuth');
        if (authenticated) return;
        authenticated = true;
        if (retryRead) subscribe();
        return ready();
      }
      if (e === false) {
        if (typeof reason === 'string' && /^rate-limited:/i.test(reason) && motionIds.delete(sub)) {
          rateLimitedUntil = performance.now() + 8000;
          return;
        }
        motionIds.delete(sub);
        return fail(/^auth-required:|^restricted:/.test(reason) ? 'dataAuth' : 'dataWrite');
      }
      if (e === true) {
        motionIds.delete(sub);
        probe?.ack(sub);
      }
      return;
    }
    if (sub !== 'flight') return;
    if (op === 'CLOSED') {
      if (!subscribed && !retryRead && typeof e === 'string' && e.startsWith('auth-required:')) {
        retryRead = true;
        eose = false;
        if (authenticated) subscribe();
        return;
      }
      return fail('relay');
    }
    if (op === 'EOSE') { eose = true; return ready(); }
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
    if (type === 1) link.flight.onmessage?.({ data: body, stamp: link.timing(packet) });
    else link.combat.onmessage?.({ data: body });
  }
  try {
    socket = new WebSocket(room.dataUrl);
    socket.onopen = () => {
      if (!closed) subscribe();
    };
    socket.onmessage = event => receive(event.data);
    socket.onclose = () => { if (!closed) fail('relay'); };
  } catch { queueMicrotask(() => fail('relay')); }
  return {
    hostLink,
    get congested() { return socket?.bufferedAmount > 2048 || performance.now() < rateLimitedUntil; },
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

// Two disposable pilots, one encrypted join and one encrypted reply. No
// gameplay, retries, invitation secrets or external address lookups.
function testNostrData(dataUrl, signal) {
  return new Promise(resolve => {
    const pilots = [], pending = new Set();
    const secret = crypto.randomUUID();
    let start, rtt, auth = 0, finished = false;
    const timer = setTimeout(() => finish('dataTimeout'), 15000);
    function finish(error) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      for (const pilot of pilots) pilot.close();
      resolve({ error, rtt, auth });
    }
    function cancel() { finish('cancelled'); }
    if (signal.aborted) return cancel();
    signal.addEventListener('abort', cancel, { once: true });
    function room() {
      const key = DuelCrypto.generateSecretKey();
      return { dataUrl, key, pub: DuelCrypto.getPublicKey(key), secret, max: 2,
        expires: Math.floor(Date.now() / 1000) + 60 };
    }
    const host = room();
    function done() { if (rtt !== undefined && !pending.size) finish(); }
    const probe = {
      sending(id) { pending.add(id); },
      ack(id) { pending.delete(id); done(); },
      ready(signed) {
        if (signed) auth++;
        if (pilots.length === 1) {
          const guest = nostrData({ ...room(), host: host.pub }, finish, null, probe);
          pilots.push(guest);
          guest.hostLink.combat.onmessage = ({ data }) => {
            if (data !== 'pong') return finish('dataWrite');
            rtt = Math.round(performance.now() - start);
            done();
          };
        } else start = performance.now();
      }
    };
    pilots.push(nostrData(host, finish, (_, link) => link.combat.send('pong'), probe));
  });
}
