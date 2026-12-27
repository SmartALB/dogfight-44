'use strict';

// One replaceable roster and one replaceable membership choice per signing key.
// The original RedClu address remains authoritative for its founder.
const squadrons = (() => {
  const founder = 'd96022bb5e5aa9ebf4eef960fd499c5b637743edbb833f9f4f551882fbfb2f7a';
  const legacy = 'dogfight44-squad-redclu';
  const topic = 'dogfight44-squad';
  const choice = 'dogfight44-squad-choice';
  // Separate replaceable address per unit: granting command never edits RedClu.
  const approval = id => `dogfight44-heritage-${id}`;
  const archive = new Map(heritageSquads.map(s => [s.id, s]));
  const grants = new Map();
  const historyTag = s => (s.prefix || s.suffix || '').replaceAll('_', '');
  const historyPosition = s => s.suffix ? 'suffix' : 'prefix';
  const address = pub => pub === founder ? legacy : topic;
  const trial = 'dogfight44-squad-redclu-local-v1';
  const relays = ['wss://relay.primal.net', 'wss://nos.lol'];
  const now = () => Math.floor(Date.now() / 1000);
  const cache = 'dogfight44_squads_v1';
  const rosters = new Map(), choices = new Map();
  const red = { pub: founder, name: 'RedClu', tag: 'RedClu', position: 'prefix',
    description: '', generation: 'redclu', members: [], id: '', time: 0 };
  const norm = s => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const reserved = new Set(heritageSquads.flatMap(s =>
    [s.name, s.alias, s.prefix, s.suffix].filter(Boolean).map(norm)));
  reserved.add('redclu');
  const flag = (ok, code = 'invalid') => { if (!ok) throw Error(code); };
  const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)),
    v => v.toString(16).padStart(2, '0')).join('');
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
  function checkDefinition(s) {
    if (s.heritage) {
      const h = archive.get(s.heritage);
      flag(h && validPub(s.grant) && s.name === h.name && s.tag === historyTag(h) &&
        s.position === historyPosition(h) && s.description === '', 'reserved');
      return;
    }
    flag(typeof s.name === 'string' && /^[\p{Script=Latin}0-9][\p{Script=Latin}0-9 .'-]{2,39}$/u.test(s.name) &&
      s.name === s.name.trim() && norm(s.name).length >= 3 &&
      typeof s.tag === 'string' && /^[A-Za-z0-9]{2,10}$/.test(s.tag) &&
      ['prefix','suffix'].includes(s.position) && typeof s.description === 'string' &&
      s.description.length <= 160 && !/[\p{Cc}\p{Cf}]/u.test(s.description), 'definition');
    if (s.pub === founder && s.name === red.name && s.tag === red.tag && s.position === red.position) return;
    flag(!reserved.has(norm(s.name)) && !reserved.has(norm(s.tag)), 'reserved');
  }
  function rosterTags(s) {
    const tags = [['d', address(s.pub)], ['t', topic]];
    if (s.closed) return [...tags, ['status', 'closed']];
    return [...tags, ['title', s.name], ['tag', s.tag], ['position', s.position],
      ['description', s.description], ['generation', s.generation],
      ...(s.heritage ? [['heritage', s.heritage, s.grant]] : []),
      ...(s.handled?.length ? [['handled', ...s.handled]] : []),
      ...s.members.map(p => ['p', p, '', s.tokens[p]])];
  }
  function choiceTags(s) {
    const tags = [['d', choice], ['t', choice]];
    return s.owner ? [...tags, ['p', s.owner], s.request ?
      ['request', s.request] : ['invitation', s.token]] : tags;
  }
  const exact = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const validPub = p => typeof p === 'string' && hex.test(p);
  const validToken = t => typeof t === 'string' && /^(?:[0-9a-f]{24}|redclu)$/.test(t);
  function parse(event, draft = false) {
    const { pubkey: pub, kind, created_at: time, id, tags, content } = event;
    flag(validPub(pub) && Number.isSafeInteger(time) && time > 0 && time <= now() + 60 &&
      Array.isArray(tags) && tags.length <= 73 && content === '' && validPub(id));
    const s = { pub, id, time, event };
    if (kind === 30078) {
      if (tags[0]?.[1] !== choice) {
        const key = tags[0]?.[1];
        const h = heritageSquads.find(row => approval(row.id) === key);
        flag(!draft && pub === founder && h);
        const owner = tags[1]?.[1];
        flag(tags.length === 1 || (validPub(owner) && owner !== founder));
        flag(exact(tags, grantTags(h.id, owner)) && verifyEvent(event));
        return { ...s, unit: h.id, owner };
      }
      s.owner = tags[2]?.[1];
      if (tags[3]?.[0] === 'request') s.request = tags[3][1];
      s.token = s.request ? id.slice(0,24) : tags[3]?.[1];
      flag(!draft && (!s.owner || (validPub(s.owner) && s.owner !== pub && validToken(s.request || s.token))) &&
        exact(tags, choiceTags(s)));
    } else {
      flag(kind === 30000);
      if (pub === founder && tags[1]?.[0] === 'title') {
        Object.assign(s, red, { id, time, tokens: {} });
        s.members = tags.slice(2).map(tag => tag[1]);
        flag(exact(tags, [['d', draft ? trial : legacy], ['title', red.name], ...s.members.map(p => ['p', p])]));
        for (const p of s.members) s.tokens[p] = 'redclu';
      } else {
        flag(!draft);
        s.closed = tags[2]?.[0] === 'status';
        if (!s.closed) {
          [s.name, s.tag, s.position, s.description, s.generation] = tags.slice(2,7).map(tag => tag[1]);
          let start = 7;
          if (tags[start]?.[0] === 'heritage') {
            [, s.heritage, s.grant] = tags[start++];
            flag(archive.has(s.heritage));
          }
          checkDefinition(s);
          flag(validToken(s.generation));
          s.handled = tags[start]?.[0] === 'handled' ? tags[start++].slice(1) : [];
          flag(s.handled.length <= 128 && s.handled.every(validToken));
          const entries = tags.slice(start);
          s.members = entries.map(tag => tag[1]);
          s.tokens = Object.fromEntries(entries.map(tag => [tag[1],tag[3]]));
          flag(s.members.every(p => validToken(s.tokens[p])));
        }
        flag(exact(tags, rosterTags(s)));
      }
      if (!s.closed) flag(s.members.length <= 64 && new Set(s.members).size === s.members.length &&
        s.members.every(p => validPub(p) && p !== pub));
    }
    flag(verifyEvent(event));
    return s;
  }
  function grantTags(unit, owner) {
    return [['d', approval(unit)], ...(owner ? [['p', owner]] : [])];
  }
  function authorized(s) {
    if (!s?.heritage) return true;
    const grant = grants.get(s.heritage);
    return grant?.owner === s.pub && grant.id === s.grant;
  }
  let directory;
  function accept(event) {
    const isGrant = event.kind === 30078 && event.tags?.[0]?.[1] !== choice;
    const grant = isGrant ? parse(event) : null;
    const map = grant ? grants : event.kind === 30000 ? rosters : choices;
    const key = grant ? grant.unit : event.pubkey;
    const old = map.get(key);
    if (old && (old.time > event.created_at || (old.time === event.created_at && old.id <= event.id))) return;
    if (!old && map.size >= (map === rosters ? 256 : 1024)) return;
    const next = grant || parse(event);
    map.set(key, next);
    directory = undefined;
  }
  function restore() {
    try {
      const old = localStorage.getItem(legacy);
      if (old) accept(JSON.parse(old));
      const saved = JSON.parse(localStorage.getItem(cache) || '[]');
      if (Array.isArray(saved)) for (const event of saved.slice(0,1280 + archive.size)) {
        try { accept(event); } catch { /* ignore corrupt entries */ }
      }
    } catch { /* optional offline cache */ }
  }
  function persist() {
    try { localStorage.setItem(cache, JSON.stringify([...grants.values(), ...rosters.values(), ...choices.values()].map(s => s.event))); }
    catch { /* still usable in memory */ }
  }
  function draft() {
    try { return parse(JSON.parse(localStorage.getItem(trial)), true).members; }
    catch { return []; }
  }
  function own(pub) {
    const s = rosters.get(pub) || (pub === founder ? red : null);
    return s?.closed || !authorized(s) ? null : s;
  }
  function list() {
    if (directory) return directory;
    const rows = [...rosters.values()].filter(s => !s.closed && authorized(s));
    if (!rosters.has(founder)) rows.push(red);
    // A verified squad has priority. Otherwise use a stable tie break, not relay arrival order.
    rows.sort((a,b) => a.pub === founder ? -1 : b.pub === founder ? 1 : a.pub.localeCompare(b.pub));
    const used = new Set();
    directory = rows.filter(s => {
      const keys = [norm(s.name), norm(s.tag)].filter(Boolean);
      if (keys.some(key => used.has(key))) return false;
      keys.forEach(key => used.add(key));
      return true;
    });
    return directory;
  }
  function invite(pub, s) {
    return s && s.members.includes(pub) && s.tokens[pub];
  }
  function active(pub) {
    if (!pub) return null;
    const mine = own(pub);
    if (mine) return list().includes(mine) ? mine : null;
    const selected = choices.get(pub);
    if (!selected?.owner) return null;
    const s = own(selected.owner);
    return (!selected.request || selected.request === s?.generation) &&
      invite(pub, s) === selected.token && list().includes(s) ? s : null;
  }
  function application(pub) {
    const row = choices.get(pub);
    if (!row?.request || own(pub) || active(pub)) return null;
    const squad = own(row.owner);
    if (squad?.generation !== row.request || !list().includes(squad)) return null;
    return { squad, row, reviewed: !!squad.handled?.includes(row.token) };
  }
  function applications(s) {
    return [...choices.values()].filter(row => {
      if (row.owner !== s.pub || !row.request) return false;
      const request = application(row.pub);
      return request && !request.reviewed;
    });
  }
  function strip(name) {
    const tags = new Set(['redclu', ...heritageSquads.map(historyTag).filter(Boolean).map(tag => tag.toLowerCase()),
      ...list().filter(s => s.tag).map(s => s.tag.toLowerCase())]);
    const parts = name.split('_');
    while (parts.length > 1 && tags.has(parts[0].trim().toLowerCase())) parts.shift();
    while (parts.length > 1 && tags.has(parts.at(-1).trim().toLowerCase())) parts.pop();
    return parts.join('_').trim();
  }
  function format(s, name) {
    if (!s?.tag) return name;
    const base = Array.from(name).slice(0, 19 - s.tag.length).join('').trimEnd();
    return s.position === 'prefix' ? `${s.tag}_${base}` : `${base}_${s.tag}`;
  }
  function label(pub, name) {
    return format(active(pub), strip(name) || npubEncode(pub).slice(0, 14) + '…');
  }
  // Distinguish an explicit empty EOSE from a connection failure or timeout.
  function fetchRoster(url, pub) {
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
      let received = 0;
      ws.onopen = () => {
        const filters = [
          { kinds: [30000], authors: [founder], '#d': [legacy], limit: 1 },
          { kinds: [30000], '#t': [topic], '#d': [topic], limit: 256 },
          { kinds: [30078], '#d': [choice], limit: 1024 },
          { kinds: [30078], authors: [founder], '#d': heritageSquads.map(h => approval(h.id)), limit: archive.size }
        ];
        if (pub) filters.push(
          { kinds: [30000], authors: [pub], '#d': [address(pub)], limit: 1 },
          { kinds: [30078], authors: [pub], '#d': [choice], limit: 1 }
        );
        ws.send(JSON.stringify(['REQ', 'squads', ...filters]));
      };
      ws.onmessage = ({ data }) => {
        if (typeof data !== 'string' || data.length > 16384) return finish(false);
        try {
          const [type, sub, event] = JSON.parse(data);
          if (sub !== 'squads') return;
          if (type === 'EVENT') {
            if (++received > 1300 + archive.size) return finish(false);
            try { accept(event); } catch { /* an untrusted entry must not break discovery */ }
          }
          if (type === 'EOSE' || type === 'CLOSED') finish(type === 'EOSE');
        } catch { finish(false); }
      };
    });
  }
  const pending = new Map();
  function refresh(pub) {
    if (!pending.has(pub)) pending.set(pub, Promise.allSettled(relays.map(url => fetchRoster(url, pub)))
      .then(results => {
        persist();
        return results.filter(r => r.status === 'fulfilled').length;
      }).finally(() => pending.delete(pub)));
    return pending.get(pub);
  }
  function version(pub) {
    const relevant = [...grants.values()].filter(g => pub === founder || g.owner === pub ||
      rosters.get(pub)?.heritage === g.unit).map(g => g.id).sort();
    return [rosters.get(pub)?.id, choices.get(pub)?.id, ...relevant].join(':');
  }
  function prepare(pub, action, input) {
    const mine = own(pub);
    if (action === 'grant' || action === 'revoke') {
      flag(pub === founder && archive.has(input.unit), 'reserved');
      const old = grants.get(input.unit);
      flag((old?.id || '') === input.previous, 'stale');
      if (action === 'revoke') {
        flag(old?.owner, 'stale');
        return grantTags(input.unit);
      }
      const owner = decode(input.text);
      flag(owner !== founder, 'npub');
      flag(!old?.owner, 'stale');
      return grantTags(input.unit, owner);
    }
    if (action === 'reopen') {
      const h = archive.get(input.unit), grant = grants.get(input.unit);
      flag(h && grant?.owner === pub && grant.id === input.grant, 'reserved');
      flag(!mine && !choices.get(pub)?.owner, 'stale');
      return rosterTags({ pub, heritage: h.id, grant: grant.id, name: h.name, tag: historyTag(h),
        position: historyPosition(h), description: '', generation: randomId(), members: [], tokens: {} });
    }
    if (action === 'create') {
      flag(!mine && !active(pub) && !choices.get(pub)?.owner, 'stale');
      const { name, tag, description, position } = input;
      const s = { pub, name, tag, description, position, members: [], tokens: {}, generation: randomId() };
      checkDefinition(s);
      const keys = [norm(name), norm(tag)];
      flag(!list().some(row => keys.includes(norm(row.name)) || keys.includes(norm(row.tag))), 'reserved');
      return rosterTags(s);
    }
    if (action === 'join' || action === 'leave' || action === 'request') {
      flag(!mine, 'stale');
      if (action === 'leave') {
        flag(choices.get(pub)?.owner, 'stale');
        return choiceTags({});
      }
      const squad = own(input.owner);
      if (action === 'request') {
        flag(squad && input.generation === squad.generation && list().includes(squad) &&
          !choices.get(pub)?.owner && !invite(pub,squad), 'stale');
        return choiceTags({ owner: squad.pub, request: squad.generation });
      }
      const token = invite(pub, squad);
      flag(!choices.get(pub)?.owner && token && token === input.token && list().includes(squad), 'stale');
      return choiceTags({ owner: squad.pub, token });
    }
    flag(mine, 'stale');
    if (action === 'close') return rosterTags({ pub, closed: true });
    if (action === 'approve' || action === 'decline') {
      const row = applications(mine).find(r => r.id === input.id);
      flag(row, 'stale');
      const members = [...mine.members], tokens = { ...mine.tokens };
      if (action === 'approve') {
        if (!members.includes(row.pub)) members.push(row.pub);
        flag(members.length <= 64, 'npub');
        tokens[row.pub] = row.token;
      }
      const handled = [...(mine.handled || []), row.token].slice(-128);
      return rosterTags({ ...mine, members, tokens, handled });
    }
    flag(action === 'save');
    const members = [...new Set(input.text.trim().split(/\s+/).filter(Boolean).map(decode))];
    flag(members.length <= 64 && !members.includes(pub), 'npub');
    const tokens = Object.fromEntries(members.map(p => [p, invite(p, mine) || randomId()]));
    return rosterTags({ ...mine, members, tokens });
  }
  async function publish(signer, pub, action, input, previous, current) {
    flag(validPub(pub));
    const admin = action === 'grant' || action === 'revoke';
    const kind = admin || ['join','leave','request'].includes(action) ? 30078 : 30000;
    const map = admin ? grants : kind === 30000 ? rosters : choices;
    const key = admin ? input.unit : pub;
    const tags = prepare(pub, action, input);
    async function check() {
      const count = await refresh(pub);
      flag(current() && version(pub) === previous, 'stale');
      flag(count && (map.has(key) || count === relays.length), 'offline');
      prepare(pub, action, input);
    }
    await check();
    flag(current(), 'stale');
    const created_at = Math.max((map.get(key)?.time || 0) + 1, now());
    const template = { kind, created_at, tags, content: '' };
    const { id, sig, pubkey } = await signer.signEvent(JSON.parse(JSON.stringify(template)));
    const event = { ...template, id, sig, pubkey };
    flag(pubkey === pub);
    parse(event);
    if (!current()) throw Error('stale');
    await check();
    if (!current()) throw Error('stale');
    const pool = new DuelCrypto.SimplePool();
    try {
      const results = await Promise.allSettled(pool.publish(relays, event, { maxWait: 6000 }));
      const count = results.filter(r => r.status === 'fulfilled').length;
      if (!count) throw Error('offline');
      accept(event);
      persist();
      flag(map.get(key)?.id === id, 'stale');
      return count;
    } finally { pool.destroy(); }
  }
  restore();
  return { own, active, list, strip, label, format, invite, application, applications, publish, refresh, version, draft,
    admin: founder, approval: unit => grants.get(unit),
    verified: s => s.pub === founder && s.name === red.name && s.tag === red.tag,
    canLeave: pub => !!choices.get(pub)?.owner && !own(pub) };
})();
