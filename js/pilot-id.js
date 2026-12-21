'use strict';

// Account keys never enter the game. A NIP-46 client key is a delegated
// credential, distinct from both the account and per-arena transport keys.
const pilotID = (() => {
  const { SimplePool, BunkerSigner, createNostrConnectURI, generateSecretKey,
    getPublicKey, verifyEvent, npubEncode, qrcode } = DuelCrypto;
  const relays = ['wss://relay.primal.net', 'wss://relay.damus.io'];
  const storage = 'dogfight44_amber_v1';
  const hex = /^[a-f0-9]{64}$/;
  const el = name => document.getElementById('pilot-' + name);
  const qr = el('qr');
  let active, state = 'pilotGuest';
  // Observe only the initial NIP-46 subscription. Leave matching the QR
  // secret and validating the connection response to nostr-tools.
  class PairingPool extends SimplePool {
    subscribe(urls, filter, opts) {
      if (filter.authors || !filter.kinds?.includes(24133)) return super.subscribe(urls, filter, opts);
      return super.subscribe(urls, filter, {
        ...opts,
        onevent: event => {
          if (active?.pool === this) active.received = true;
          return opts.onevent(event);
        }
      });
    }
  }
  function scanStatus(a) {
    const open = a.pool.listConnectionStatus();
    const lines = relays.map(url => `${new URL(url).hostname}: ${open.get(new URL(url).href) ? '✓' : '–'}`);
    const left = Math.max(0, Math.ceil((a.deadline - Date.now()) / 1000));
    el('diagnosis').textContent = [...lines, `${L().hangar[a.received ? 'pilotUnmatched' : 'pilotWaiting']} · ${left} s`].join('\n');
  }
  function saved() {
    try { return localStorage.getItem(storage); } catch { return null; }
  }
  function render(next = state) {
    state = next;
    const stored = !!saved();
    const canSave = active?.key && active.pub && !active.saved && !active.busy;
    el('connect').hidden = !!active;
    el('logout').hidden = !active;
    el('storage').hidden = !canSave && !(stored && !active);
    el('save').hidden = !canSave;
    el('unlock').hidden = el('forget').hidden = !!active;
    const name = active?.pub ? `${active.name || 'Nostr'}\n${npubEncode(active.pub)}` : '';
    el('state').textContent = [name, L().hangar[state]].filter(Boolean).join('\n');
  }
  function hideQR() {
    qr.hidden = true;
    qr.removeAttribute('src');
  }
  function disconnect(status = 'pilotGuest') {
    const old = active;
    active = null;
    hideQR();
    el('password').value = '';
    if (old) {
      clearTimeout(old.timer);
      clearInterval(old.ticker);
      old.abort.abort();
      if (old.key) old.signer?.close().catch(() => {});
      old.pool.destroy();
      old.key?.fill(0);
    }
    if (status === 'pilotGuest') el('diagnosis').textContent = '';
    render(status);
  }
  function clean(value) {
    if (typeof value !== 'string') return '';
    return Array.from(value.normalize('NFKC').replace(/[^\p{L}\p{N} ._@-]/gu, '')
      .replace(/\s+/g, ' ').trim()).slice(0, 20).join('');
  }
  async function profile(pool, pub) {
    try {
      const event = await pool.get(relays, { kinds: [0], authors: [pub], limit: 1 }, { maxWait: 4000 });
      if (event?.kind === 0 && event.pubkey === pub && event.content.length <= 32768 && verifyEvent(event)) {
        const info = JSON.parse(event.content);
        return clean(info.display_name) || clean(info.name);
      }
    } catch { /* Optional metadata. No external images or NIP-05 fetch. */ }
    return '';
  }
  function password() {
    const value = el('password').value;
    el('password').value = '';
    if (value.length < 12 || /^nsec1/i.test(value)) throw Error('password');
    return value;
  }
  async function storageKey(pass, salt) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function save() {
    const a = active;
    if (!a?.key || !a.pub || a.busy) return;
    try {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await storageKey(password(), salt);
      if (a !== active) return;
      const bytes = new TextEncoder().encode(JSON.stringify([[...a.key], a.signer.bp.pubkey, a.pub]));
      const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
      bytes.fill(0);
      if (a !== active) return;
      localStorage.setItem(storage, JSON.stringify([[...salt], [...iv], [...new Uint8Array(cipher)]]));
      a.saved = true;
      render('pilotSaved');
    } catch { if (a === active) render('pilotStorageError'); }
  }

  async function connect(mode) {
    if (active) return;
    const a = active = { pool: new PairingPool(), abort: new AbortController(), busy: true };
    el('diagnosis').textContent = '';
    const params = { pool: a.pool, skipSwitchRelays: true, timeout: 90000 };
    render('pilotLoading');
    try {
      if (mode === 'extension') {
        if (!window.nostr?.signEvent) throw Error('extension');
        a.signer = window.nostr;
      } else if (mode === 'unlock') {
        const [salt, iv, cipher] = JSON.parse(saved()).map(x => Uint8Array.from(x));
        const key = await storageKey(password(), salt);
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
        if (a !== active) return;
        const [client, pubkey, user] = JSON.parse(new TextDecoder().decode(plain));
        a.key = Uint8Array.from(client);
        a.expected = user;
        a.saved = true;
        a.signer = BunkerSigner.fromBunker(a.key, { pubkey, relays, secret: null }, params);
      } else {
        // A kind-24133 response is ephemeral. Do not offer a scannable code
        // until the browser has a connection to at least one signing relay.
        render('pilotConnecting');
        const connections = await Promise.allSettled(relays.map(url =>
          a.pool.ensureRelay(url, { connectionTimeout: 10000, abort: a.abort.signal })));
        if (active !== a) return;
        const reachable = relays.filter((_, i) => connections[i].status === 'fulfilled');
        if (!reachable.length) return disconnect('pilotOffline');
        a.key = generateSecretKey();
        const uri = createNostrConnectURI({ clientPubkey: getPublicKey(a.key), relays: reachable,
          secret: crypto.randomUUID(), name: "Dogfight '44", url: location.origin + location.pathname,
          perms: ['get_public_key', 'sign_event:24445'] });
        const code = qrcode(0, 'M');
        code.addData(uri);
        code.make();
        qr.src = code.createDataURL(5, 20);
        const pairing = BunkerSigner.fromURI(a.key, uri, params, a.abort.signal);
        render('pilotScan');
        qr.hidden = false;
        a.deadline = Date.now() + 120000;
        scanStatus(a);
        a.ticker = setInterval(() => scanStatus(a), 1000);
        a.timer = setTimeout(() => {
          if (active !== a) return;
          scanStatus(a);
          disconnect(a.received ? 'pilotUnmatched' : 'pilotExpired');
        }, 120000);
        a.signer = await pairing;
        if (a !== active) { await a.signer.close(); return; }
        clearTimeout(a.timer);
        clearInterval(a.ticker);
        el('diagnosis').textContent = '';
        hideQR();
        render('pilotAccepted');
      }
      const pub = await a.signer.getPublicKey();
      if (a !== active) return;
      if (!hex.test(pub) || (a.saved && pub !== a.expected)) throw Error('identity');
      render('pilotProfile');
      a.name = await profile(a.pool, pub);
      if (a !== active) return;
      a.pub = pub;
      a.busy = false;
      render('');
    } catch {
      if (a === active) {
        if (state === 'pilotScan') el('diagnosis').textContent = '';
        disconnect(state === 'pilotScan' ? 'pilotOffline' :
          mode === 'unlock' && !a.saved ? 'pilotStorageError' : 'pilotError');
      }
    }
  }

  function template(host, expires, pub, name) {
    return { kind: 24445, content: 'Dogfight 44: pilot identity',
      tags: [['arena', host], ['p', pub], ['expiration', String(expires)], ['name', name]] };
  }
  function verified(proof, host, expires, pub) {
    try {
      const name = proof.tags[3][1];
      const expected = template(host, expires, pub, name);
      const now = Math.floor(Date.now() / 1000);
      if (!hex.test(pub) || clean(name) !== name || proof.kind !== expected.kind ||
          proof.content !== expected.content || !Number.isInteger(proof.created_at) ||
          proof.created_at > now + 60 || proof.created_at < expires - 7260 || expires < now ||
          JSON.stringify(proof.tags) !== JSON.stringify(expected.tags) || !verifyEvent(proof)) return null;
      return `✓ ${name || 'Nostr'} · ${proof.pubkey.slice(0, 10)}`;
    } catch { return null; }
  }
  async function sign(room) {
    const a = active;
    if (!a?.pub || a.busy) return false;
    el('password').value = '';
    a.busy = true;
    render('pilotSigning');
    try {
      const event = { ...template(room.host, room.expires, room.pub, a.name), created_at: Math.floor(Date.now() / 1000) };
      const signed = await a.signer.signEvent(event);
      if (a !== active) return false;
      // Discard extra fields, including any cached verification flag from the signer.
      const proof = JSON.parse(JSON.stringify(signed));
      if (proof.pubkey !== a.pub || proof.created_at !== event.created_at || proof.tags[3][1] !== a.name ||
          !verified(proof, room.host, room.expires, room.pub)) throw Error('proof');
      const { id, sig, pubkey, kind, created_at, tags, content } = proof;
      return { id, sig, pubkey, kind, created_at, tags, content };
    } catch { if (a === active) state = 'pilotDenied'; return false; }
    finally { if (a === active) { a.busy = false; render(state === 'pilotSigning' ? '' : state); } }
  }
  el('amber').onclick = () => connect('amber');
  el('extension').onclick = () => connect('extension');
  el('unlock').onclick = () => connect('unlock');
  el('save').onclick = save;
  el('forget').onclick = () => {
    try { localStorage.removeItem(storage); render('pilotGuest'); } catch { render('pilotStorageError'); }
    el('password').value = '';
  };
  el('logout').onclick = () => disconnect();
  window.addEventListener('pagehide', () => disconnect());
  render();
  return { sign, verified, render, get selected() { return !!active; } };
})();
