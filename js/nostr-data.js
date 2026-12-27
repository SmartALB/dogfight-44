'use strict';

// Nostr data plane (private or public arena). One subscription per pilot,
// one NIP-44 session per host/guest pair. Never send these high-rate events
// to the lobby relays.
function nostrData(room, onFailure, accept, probe = null) {
  const { nip44, finalizeEvent, verifyEvent } = DuelCrypto;
  const kind = 24446, links = new Map(), retired = new Set(), pending = new Map();
  const seconds = () => Math.floor(Date.now() / 1000);
  let socket, closed = false, locked = false, subscribed = false;
  let authId, authenticated = false, eose = false, retryRead = false;
  const rates = [10, 8, 5, 3, 2];
  const requireAuth = new URL(room.dataUrl).hostname === 'relay.openagents.com';
  // OpenAgents NIP-11: 3000 EVENTs/min per key. Each pilot uses one
  // ephemeral key across all links. Do not assume this policy elsewhere.
  const perKeyLimit = requireAuth ? 3000 : null;
  const thresholds = [0.70, 0.80, 0.90, 0.95].map(f => Math.round(f * perKeyLimit));
  const publishes = [];
  let quotaLevel = 0;
  function updateQuota(now) {
    if (!perKeyLimit) return;
    while (publishes.length && publishes[0] <= now - 60000) publishes.shift();
    const previous = quotaLevel;
    while (quotaLevel < thresholds.length && publishes.length >= thresholds[quotaLevel]) quotaLevel++;
    // Leave 100 events of headroom before speeding up to avoid oscillation.
    while (quotaLevel && publishes.length <= thresholds[quotaLevel - 1] - 100) quotaLevel--;
    if (previous !== quotaLevel) record('quota', { events: publishes.length, hz: rates[quotaLevel] });
  }
  let level = 0, nextCut = 0, recoverAt = 0;
  const started = performance.now();
  const stats = {
    role: accept ? 'host' : 'guest', started: new Date().toISOString(), perKeyLimit,
    sent: 0, received: 0, txBytes: 0, rxBytes: 0, accepted: 0, rejected: 0, untracked: 0,
    limits: { join: 0, motion: 0, combat: 0 }, events: [], samples: []
  };
  // Keep the report independent of the room, keys, payloads and untrusted relay text.
  function record(event, detail) {
    if (stats.events.length >= 100) stats.events.shift();
    stats.events.push({ ms: Math.round(performance.now() - started), event, detail });
  }
  function fail(reason) {
    if (closed) return;
    record('failure', reason);
    onFailure(reason);
  }
  function category(text) {
    if (typeof text !== 'string') return 'unknown';
    if (/\brate[-_ ]?limit(?:ed|ing)?\b|too many (?:events|requests)|slow down/i.test(text)) return 'rate-limited';
    return /^(auth-required|restricted|blocked|invalid|duplicate|error|pow|unsupported):/i.exec(text)?.[1].toLowerCase() || 'unknown';
  }
  function reduceRate(channel) {
    const now = performance.now();
    stats.limits[channel]++;
    recoverAt = now + 15000;
    if (now < nextCut) return; // Several peers may be rejected in the same burst.
    nextCut = now + 1000;
    level = Math.min(Math.max(level, quotaLevel, links.size > 3 ? 2 : 0) + 1, rates.length - 1);
    record('backoff', rates[level]);
  }
  function motionHz(peers) {
    const now = performance.now();
    updateQuota(now);
    if (level && now >= recoverAt) {
      record('recover', rates[--level]);
      recoverAt = now + 15000;
    }
    return Math.min(rates[Math.max(level, quotaLevel)], peers > 3 || socket?.bufferedAmount > 2048 ? 5 : 10);
  }
  let baseline = { time: started, ...stats };
  function sample(peers) {
    const time = performance.now(), dt = (time - baseline.time) / 1000;
    if (dt < 0.5) return stats.samples.at(-1);
    const row = { ms: Math.round(time - started), hz: motionHz(peers), pending: pending.size,
      accepted: stats.accepted, rejected: stats.rejected, peers: [] };
    if (perKeyLimit) row.eventsLastMinute = publishes.length;
    for (const key of ['sent', 'received', 'txBytes', 'rxBytes']) {
      row[key + 'PerSec'] = +((stats[key] - baseline[key]) / dt).toFixed(1);
    }
    baseline = { time, ...stats };
    if (stats.samples.length >= 600) stats.samples.shift();
    stats.samples.push(row);
    return row;
  }
  let retry, budget = 256, unknownBudget = 16, windowStart = performance.now();
  const timeout = setTimeout(() => fail(authId || requireAuth ? 'dataAuth' : 'relay'), 12000);
  const expiry = setTimeout(() => fail('expired'), Math.max(0, room.expires * 1000 - Date.now()));
  const watchdog = setInterval(() => {
    for (const link of links.values()) {
      if (performance.now() - link.last > 12000) {
        record('peer-timeout', link.slot);
        link.combat.onclose?.();
      }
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
    let blocked = false, retryTimer;
    const deferred = [];
    function send(type, raw, retried = false, shots = 0) {
      if (closed || !subscribed || !links.has(pub)) return;
      if (type === 2 && blocked && !retried) {
        if (deferred.length >= 32) {
          record('combat-queue-full', link.slot);
          return fail('dataWrite');
        }
        deferred.push(raw);
        return true;
      }
      if (socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > 65536) {
        record('socket-unavailable', socket.bufferedAmount);
        return fail('relay');
      }
      try {
        const packet = [room.secret, type, ++sent[type], raw];
        const original = JSON.stringify(packet);
        const content = nip44.encrypt(type === 1 ? motionPacket(packet, original) : original, key);
        const event = finalizeEvent({ kind, tags: [['p', pub]], created_at: seconds(), content }, room.key);
        const frame = JSON.stringify(['EVENT', event]);
        if (pending.size >= 512) {
          pending.delete(pending.keys().next().value);
          stats.untracked++;
        }
        const entry = { channel: ['join', 'motion', 'combat'][type], link, shots };
        // Only retry an explicitly refused, still-last combat sequence. Never
        // replay an ambiguous write or allow later combat packets to overtake it.
        if (type === 2 && !retried) entry.retry = () => {
          if (blocked || sent[2] !== packet[2]) return false;
          blocked = true;
          retryTimer = setTimeout(() => {
            sent[2]--;
            send(2, raw, true);
          }, 1000);
          return true;
        };
        if (retried) {
          retryTimer = setTimeout(() => {
            record('combat-retry-timeout', link.slot);
            fail('dataWrite');
          }, 5000);
          entry.resume = () => {
            clearTimeout(retryTimer);
            blocked = false;
            for (const body of deferred.splice(0)) send(2, body);
          };
        }
        pending.set(event.id, entry);
        probe?.sending(event.id);
        socket.send(frame);
        // Count every publish attempt, including combat, joins and retries.
        // Only motion scheduling is throttled; combat never waits for quota.
        if (perKeyLimit) {
          const now = performance.now();
          publishes.push(now);
          updateQuota(now);
        }
        stats.sent++;
        stats.txBytes += frame.length; // ASCII signed envelope
        return true;
      } catch { fail('relay'); }
    }
    function channel(type) {
      return {
        get rtt() { return performance.now() - measuredAt < 3000 ? rtt : undefined; },
        get readyState() { return subscribed && links.has(pub) ? 'open' : 'connecting'; },
        // Drop stale motion under pressure, but let send() fail closed for combat.
        get bufferedAmount() { return type === 1 ? socket?.bufferedAmount || 0 : 0; },
        send(raw, shots = 0) { return send(type, raw, false, shots) === true; }
      };
    }
    const link = {
      key, seen, timing, last: performance.now(), flight: channel(1), combat: channel(2),
      knock() { send(0, 'join'); },
      close() {
        clearTimeout(retryTimer);
        deferred.length = 0;
        for (const [id, entry] of pending) {
          if (entry.link === link && pending.delete(id) && !closed) stats.untracked++;
        }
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
      unknownBudget = 16;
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
        const entry = pending.get(sub);
        if (!entry) return;
        pending.delete(sub);
        stats.rejected++;
        if (entry.shots) stats.shots.relayRejected += entry.shots;
        const cause = category(reason);
        record(entry.channel + '-rejected', { slot: entry.link.slot, cause });
        if (cause === 'rate-limited' && !probe) {
          reduceRate(entry.channel);
          if (entry.channel === 'motion' || entry.retry?.()) return;
        }
        return fail(['auth-required', 'restricted'].includes(cause) ? 'dataAuth' : 'dataWrite');
      }
      if (e === true) {
        const entry = pending.get(sub);
        if (pending.delete(sub)) stats.accepted++;
        if (entry?.shots) stats.shots.relayAccepted += entry.shots;
        entry?.resume?.();
        probe?.ack(sub);
      }
      return;
    }
    if (op === 'NOTICE') return record('notice', category(sub));
    if (sub !== 'flight') return;
    if (op === 'CLOSED') {
      record('subscription-closed', category(e));
      if (!subscribed && !retryRead && typeof e === 'string' && e.startsWith('auth-required:')) {
        retryRead = true;
        eose = false;
        if (authenticated) subscribe();
        return;
      }
      return fail('relay');
    }
    if (op === 'EOSE') { eose = true; return ready(); }
    if (!subscribed || op !== 'EVENT' || e?.kind !== kind) return;
    const pub = e.pubkey;
    let link = links.get(pub);
    if (!link) {
      if (!accept || locked || retired.has(pub) || links.size >= room.max - 1 || --unknownBudget < 0) return;
    } else if (--budget < 0) return;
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
    stats.received++;
    stats.rxBytes += raw.length;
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
    if (type === 2 && seq !== link.seen[type] + 1) {
      record('combat-gap', { slot: link.slot, expected: link.seen[type] + 1, got: seq });
      return link.combat.onclose?.();
    }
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
    socket.onclose = event => {
      if (closed) return;
      record('socket-closed', { code: event.code, reason: category(event.reason), clean: event.wasClean });
      fail('relay');
    };
  } catch { queueMicrotask(() => fail('relay')); }
  return {
    hostLink,
    get bufferedAmount() { return socket?.bufferedAmount || 0; },
    motionHz, sample, stats,
    setLocked(flag) { locked = flag; },
    setPlayers() {}, clearPending() {},
    close(reason) {
      if (closed) return;
      record('stop', reason || 'local');
      stats.unconfirmed = pending.size;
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
