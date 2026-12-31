'use strict';

// Public, opt-in sortie reports. Never read or upload a private book snapshot.
const aceBoard = (() => {
  const topic = 'dogfight44-aces-v1';
  const kind = 30078;
  const relays = ['wss://relay.primal.net', 'wss://nos.lol'];
  const tags = match => [['d', `${topic}:${match}`], ['t', topic]];
  const hex = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
  const now = () => Math.floor(Date.now() / 1000);
  const caps = { duel: 1, team: 40, ffa: 39, practice: 100, flight: 100 };

  function parse(event, fleet, api) {
    try {
      // Reconstruct to avoid trusting cached verification flags on mutable objects.
      const { id, sig, pubkey, created_at, content, tags: labels } = event;
      if (event.kind !== kind || !hex(pubkey) || !hex(id) || typeof sig !== 'string' ||
          sig.length !== 128 || typeof content !== 'string' || content.length > 512 ||
          !Number.isSafeInteger(created_at) || created_at > now() + 60) return;
      const r = JSON.parse(content);
      if (!hex(r.match) || JSON.stringify(labels) !== JSON.stringify(tags(r.match)) ||
          typeof r.name !== 'string' || !/^[\p{L}\p{N} ._@-]{0,20}$/u.test(r.name) ||
          typeof r.aircraft !== 'string' || !Object.hasOwn(fleet, r.aircraft) ||
          typeof r.mode !== 'string' || !Object.hasOwn(caps, r.mode) ||
          !Number.isSafeInteger(r.time) || r.time <= 0 || r.time > created_at ||
          !Number.isInteger(r.kills) || r.kills < 0 || r.kills > caps[r.mode] ||
          ![0, 1].includes(r.deaths)) return;
      if (r.opponent !== undefined && (r.mode !== 'flight' || !hex(r.opponent) ||
          r.opponent === pubkey || r.kills > 1)) return;
      if (!api.verifyEvent({ id, sig, pubkey, kind, created_at, content, tags: labels })) return;
      return { ...r, pubkey, created_at, id };
    } catch { return; }
  }

  function rank(events, follows, fleet, api) {
    const matches = new Map(), pilots = new Map();
    for (const event of events) {
      const r = parse(event, fleet, api);
      if (!r) continue;
      const key = r.pubkey + r.match;
      const prev = matches.get(key);
      if (!prev || r.created_at > prev.created_at ||
          (r.created_at === prev.created_at && r.id < prev.id)) matches.set(key, r);
    }
    for (const r of matches.values()) {
      if (follows && !follows.has(r.pubkey)) continue;
      let p = pilots.get(r.pubkey);
      if (!p) {
        p = { pubkey: r.pubkey, kills: 0, deaths: 0, mutual: 0, planes: new Map(), time: 0 };
        pilots.set(r.pubkey, p);
      }
      if (r.time > p.time) { p.name = r.name; p.time = r.time; }
      p.kills += r.kills;
      p.deaths += r.deaths;
      p.planes.set(r.aircraft, (p.planes.get(r.aircraft) || 0) + 1);
      const other = r.opponent && matches.get(r.opponent + r.match);
      if (other?.opponent === r.pubkey && r.kills === other.deaths &&
          other.kills === r.deaths && (r.kills || r.deaths)) p.mutual++;
    }
    return [...pilots.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths ||
      a.pubkey.localeCompare(b.pubkey)).slice(0, 20).map(p => ({
        ...p, favorite: [...p.planes].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]
      }));
  }

  async function load(follows, fleet, api = DuelCrypto) {
    if (follows && !follows.size) return [];
    const pool = new api.SimplePool();
    try {
      // Filter locally: don't send the pilot's social graph to relays.
      const events = await pool.querySync(relays, { kinds: [kind], '#t': [topic], limit: 500 },
        { maxWait: 5500 });
      return rank(events.slice(0, 1000), follows, fleet, api);
    } finally { pool.destroy(); }
  }

  async function publish(report, owner, signer, active, fleet, api = DuelCrypto) {
    const content = JSON.stringify(report), created_at = now();
    const { id, sig, pubkey } = await signer.signEvent({ kind, tags: tags(report.match), created_at, content });
    const event = { id, sig, pubkey, kind, tags: tags(report.match), created_at, content };
    if (!active() || pubkey !== owner || !parse(event, fleet, api)) throw Error('Invalid report');
    const pool = new api.SimplePool();
    try {
      const results = await Promise.allSettled(pool.publish(relays, event, { maxWait: 6000 }));
      if (!results.some(r => r.status === 'fulfilled')) throw Error('Publish failed');
    } finally { pool.destroy(); }
  }
  return { rank, load, publish };
})();

if (typeof module !== 'undefined') module.exports = aceBoard;
