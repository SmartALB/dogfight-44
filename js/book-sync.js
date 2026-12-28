'use strict';

// Each installation owns one replaceable event. Never re-publish another
// installation's totals as our own, even when a relay returns partial history.
async function syncPilotBook(book, signer, stillActive, api = DuelCrypto, automatic = false) {
  const pub = book.owner;
  const topic = 'dogfight44-logbook-v1';
  const kind = 30078;
  const relays = ['wss://relay.primal.net', 'wss://nos.lol'];
  const tags = device => [['d', `${topic}:${device}`], ['t', topic]];
  const check = () => {
    if (!pub || !stillActive() || !book.permitted() || book.active ||
        (automatic && !book.autoSync)) throw Error('Inactive book');
  };
  check();
  const nip = signer.nip44;
  const encrypt = nip ? nip.encrypt?.bind(nip) : signer.nip44Encrypt?.bind(signer);
  const decrypt = nip ? nip.decrypt?.bind(nip) : signer.nip44Decrypt?.bind(signer);
  if (!encrypt || !decrypt) throw Error('NIP-44');
  const pool = new api.SimplePool();
  const validCipher = s => typeof s === 'string' && s.length >= 132 && s.length <= 16384 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(s) && atob(s).charCodeAt(0) === 2;
  const now = () => Math.floor(Date.now() / 1000);
  try {
    const events = await pool.querySync(relays, {
      kinds: [kind], authors: [pub], '#t': [topic], limit: 64
    }, { maxWait: 5500 });
    check();
    const latest = new Map();
    for (const event of events) {
      const device = event.tags?.[0]?.[1]?.split(':')[1];
      if (!/^[a-f0-9]{32}$/.test(device) || event.pubkey !== pub || event.kind !== kind ||
          JSON.stringify(event.tags) !== JSON.stringify(tags(device)) ||
          !Number.isSafeInteger(event.created_at) || event.created_at > now() + 60 ||
          !validCipher(event.content) || !api.verifyEvent(event)) continue;
      const prev = latest.get(device);
      if (!prev || prev.created_at < event.created_at ||
          (prev.created_at === event.created_at && event.id < prev.id)) latest.set(device, event);
    }
    if (latest.size > 64) throw Error('Too many devices');
    const updates = [];
    for (const [device, event] of latest) {
      if (device === book.device || book.cached(device, event)) continue;
      const payload = JSON.parse(await decrypt(pub, event.content));
      check();
      if (payload?.topic !== topic || payload.device !== device || !book.validBookData(payload.data))
        throw Error('Invalid logbook');
      updates.push({ device, data: payload.data, time: event.created_at, id: event.id });
    }
    book.merge(updates);
    const revision = book.paintRevision;
    const data = book.upload();
    // Login and reconnect should not request a signature for unchanged data.
    if ((!data.totals.sorties && !data.paint) || (automatic && !book.pending && latest.has(book.device))) {
      if (!latest.size) throw Error('No backup found');
      book.synced();
      return;
    }
    const device = book.device;
    const content = await encrypt(pub, JSON.stringify({ topic, device, data }));
    check();
    if (!validCipher(content)) throw Error('NIP-44');
    const created_at = Math.max(now(), (latest.get(device)?.created_at || 0) + 1);
    const signed = await signer.signEvent({ kind, tags: tags(device), content, created_at });
    check();
    const { id, sig, pubkey } = signed;
    const event = { id, sig, pubkey, kind, created_at, tags: tags(device), content };
    if (pubkey !== pub || !api.verifyEvent(event)) throw Error('Invalid signature');
    const results = await Promise.allSettled(pool.publish(relays, event, { maxWait: 6000 }));
    if (!results.some(r => r.status === 'fulfilled')) throw Error('Publish failed');
    check();
    book.synced(revision);
  } finally { pool.destroy(); }
}

if (typeof module !== 'undefined') module.exports = syncPilotBook;
