'use strict';

// Public NIP-51 follow set. A local trial signature is never a membership proof.
const redClu = (() => {
  const commander = 'd96022bb5e5aa9ebf4eef960fd499c5b637743edbb833f9f4f551882fbfb2f7a';
  const address = 'dogfight44-squad-redclu';
  const trial = 'dogfight44-squad-redclu-local-v1';
  const relays = ['wss://relay.primal.net', 'wss://nos.lol'];
  const now = () => Math.floor(Date.now() / 1000);
  const prefix = 'RedClu_';
  const { npubEncode, verifyEvent } = DuelCrypto;
  const hex = /^[0-9a-f]{64}$/;
  function decode(input) {
    const text = input.trim().toLowerCase();
    if (!/^npub1[023456789acdefghjklmnpqrstuvwxyz]{58}$/.test(text)) throw Error('npub');
    const digits = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
    const bits = Array.from(text.slice(5, -6), c => digits.indexOf(c).toString(2).padStart(5, '0')).join('');
    const pub = BigInt('0b' + bits.slice(0, 256)).toString(16).padStart(64, '0');
    // Let the bundled NIP-19 encoder check both checksum and padding.
    if (npubEncode(pub) !== text) throw Error('npub');
    return pub;
  }
  function template(members, created_at, key = address) {
    return { kind: 30000, created_at, content: '', tags: [
      ['d', key], ['title', 'RedClu'], ...members.map(pub => ['p', pub])
    ] };
  }
  function validate(event, key = address) {
    const members = event.tags.slice(2).map(tag => tag[1]);
    if (event.pubkey !== commander || event.kind !== 30000 || event.content !== '' ||
        !Number.isSafeInteger(event.created_at) || event.created_at <= 0 ||
        event.created_at > now() + 60 || members.length > 64 ||
        members.some(p => typeof p !== 'string' || !hex.test(p) || p === commander) ||
        JSON.stringify(event.tags) !== JSON.stringify(template(members, event.created_at, key).tags) ||
        !verifyEvent(event)) throw Error('roster');
    return { members, time: event.created_at, id: event.id };
  }
  function read(key = address) {
    const raw = localStorage.getItem(key);
    return raw ? validate(JSON.parse(raw), key) : { members: [], time: 0, id: '' };
  }
  function accept(event) {
    const next = validate(event);
    let old;
    try { old = read(); } catch { /* repair a damaged cache with a verified event */ }
    if (!old || next.time > old.time || (next.time === old.time && next.id < old.id))
      localStorage.setItem(address, JSON.stringify(event));
  }
  // Distinguish an explicit empty EOSE from a connection failure or timeout.
  function fetchRoster(url) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const timer = setTimeout(() => finish(false), 4500);
      function finish(ok) {
        clearTimeout(timer);
        ws.onclose = ws.onerror = ws.onmessage = ws.onopen = null;
        ws.close();
        if (ok) resolve(); else reject(Error('offline'));
      }
      ws.onerror = ws.onclose = () => finish(false);
      ws.onopen = () => ws.send(JSON.stringify(['REQ', 'redclu', {
        kinds: [30000], authors: [commander], '#d': [address], limit: 1
      }]));
      ws.onmessage = ({ data }) => {
        if (typeof data !== 'string' || data.length > 16384) return finish(false);
        try {
          const [type, sub, event] = JSON.parse(data);
          if (sub !== 'redclu') return;
          if (type === 'EVENT') accept(event);
          if (type === 'EOSE' || type === 'CLOSED') finish(type === 'EOSE');
        } catch { finish(false); }
      };
    });
  }
  let pending;
  function refresh() {
    if (!pending) pending = Promise.allSettled(relays.map(fetchRoster))
      .then(results => results.filter(r => r.status === 'fulfilled').length)
      .finally(() => { pending = null; });
    return pending;
  }
  function member(pub) {
    if (!pub) return false;
    if (pub === commander) return true;
    try { return read().members.includes(pub); } catch { return false; }
  }
  function label(pub, name) {
    const base = name.replace(/^(?:redclu_\s*)+/i, '') || npubEncode(pub).slice(0, 14) + '…';
    return member(pub) ? prefix + Array.from(base).slice(0, 20 - prefix.length).join('').trimEnd() : base;
  }
  async function save(signer, text, previousId, current) {
    const members = [...new Set(text.trim().split(/\s+/).filter(Boolean).map(decode))];
    if (members.length > 64 || members.includes(commander)) throw Error('npub');
    async function check() {
      const count = await refresh();
      const latest = read();
      if (!current() || latest.id !== previousId) throw Error('stale');
      if (!count || (!latest.id && count !== relays.length)) throw Error('offline');
      return latest;
    }
    const latest = await check();
    const time = Math.max(latest.time + 1, now());
    const { id, sig, pubkey } = await signer.signEvent(template(members, time));
    const event = { ...template(members, time), id, sig, pubkey };
    validate(event);
    if (!current()) throw Error('stale');
    await check();
    if (!current()) throw Error('stale');
    const pool = new DuelCrypto.SimplePool();
    try {
      const results = await Promise.allSettled(pool.publish(relays, event, { maxWait: 6000 }));
      const count = results.filter(r => r.status === 'fulfilled').length;
      if (!count) throw Error('offline');
      accept(event);
      if (read().id !== id) throw Error('stale');
      return count;
    } finally { pool.destroy(); }
  }
  return { commander, member, label, read, save, refresh, draft: () => read(trial) };
})();
