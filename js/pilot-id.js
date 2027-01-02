'use strict';

// Account keys never enter the game. A NIP-46 client key is a delegated
// credential, distinct from both the account and per-arena transport keys.
const pilotID = (() => {
  const { SimplePool, BunkerSigner, createNostrConnectURI, generateSecretKey,
    getPublicKey, verifyEvent, npubEncode, qrcode } = DuelCrypto;
  const relays = ['wss://relay.primal.net'];
  const profileRelays = [...relays, 'wss://purplepag.es', 'wss://nos.lol'];
  const legacy = 'dogfight44_amber_v1';
  const nickKey = 'dogfight44_nickname';
  const hex = /^[a-f0-9]{64}$/;
  const el = name => document.getElementById('pilot-' + name);
  const qr = el('qr');
  const uriField = el('uri');
  const openAmber = el('open-amber');
  const bunkerField = el('bunker-url');
  const bunkerError = el('bunker-error');
  const nickField = el('nick');
  const nickWrap = el('nick-wrap');
  const nickDivider = el('divider');
  const nickClear = el('nick-clear');
  const nickStatus = el('nick-status');
  const nickCount = el('nick-count');
  const copyStatus = el('copy-status');
  const remember = el('remember');
  const dialog = el('id');
  const photo = el('photo');
  const avatar = el('avatar-opt');
  const arenaLogin = document.getElementById('arena-pilot-open');
  let checked = false, checking, stored = false, changing = false;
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
    el('qr-wrap').hidden = false;
  }
  function hasLegacy() {
    try { return !!localStorage.getItem(legacy); } catch { return false; }
  }
  function loadNickname() {
    try { return clean(localStorage.getItem(nickKey) || ''); } catch { return ''; }
  }
  let nickname = loadNickname();
  // An old guest preference is not proof of membership.
  function callsign() {
    return squadrons.strip(nickname);
  }
  let nickFeedbackTimer = null;
  function flashNickStatus(key) {
    if (!nickStatus) return;
    clearTimeout(nickFeedbackTimer);
    nickStatus.textContent = key ? (L().hangar[key] || '') : '';
    if (key) {
      nickFeedbackTimer = setTimeout(() => {
        nickStatus.textContent = '';
      }, 2200);
    }
  }
  function syncNickButtons() {
    if (!nickField) return;
    const len = Array.from(nickField.value).length;
    const hasText = len > 0 || nickname.length > 0;
    if (nickClear) nickClear.hidden = !hasText;
    if (nickCount) nickCount.textContent = `${Math.min(len, 20)}/20`;
  }
  function setNickname(raw) {
    nickname = clean(raw);
    try {
      if (nickname) localStorage.setItem(nickKey, nickname);
      else localStorage.removeItem(nickKey);
    } catch { /* ignore storage errors */ }
    render();
  }
  function shortNpub(pub) {
    const encoded = npubEncode(pub);
    return `${encoded.slice(0, 14)}…${encoded.slice(-4)}`;
  }
  const units = createSquadPanel(() => active, render);
  function render(next = state) {
    state = next;
    const connected = !!active?.pub;
    const tr = L().hangar;
    el('guide').hidden = !!active || !!checking;
    if (active) el('guide').open = false;
    const name = connected ? squadrons.label(active.pub, active.name || shortNpub(active.pub)) : callsign() || tr.pilotGuest;
    units.render();
    el('callsign').textContent = `${tr.squadCall}: ${name}`;
    const busy = active?.busy;
    const status = busy && tr[state] ? tr[state] : state === 'pilotDenied' ? tr.pilotDenied : '';
    dialog.classList.toggle('connected', connected);
    el('open').classList.toggle('connected', connected);
    el('label-top').textContent = connected ? `✓ ${name}` : (nickname ? name : tr.pilotLogin);
    el('initial').textContent = connected || nickname ? Array.from(name)[0].toUpperCase() : '✈︎';
    el('close').setAttribute('aria-label', tr.pilotClose);
    const doneBtn = el('done');
    doneBtn.textContent = connected || checking || (!busy && nickname) ? tr.pilotDone : busy ? tr.pilotCancel : tr.pilotContinue;
    doneBtn.classList.toggle('pilot-primary', !busy && (connected || !!nickname));
    arenaLogin.textContent = connected || nickname ? tr.pilotManage : tr.pilotLogin;
    document.getElementById('arena-pilot-state').textContent = status || (connected ? `✓ ${name}` : name);
    el('avatar-choice').hidden = !connected || !active.picture;
    if (connected && active.picture) {
      el('avatar-hint').textContent = tr.pilotPicture.replace('{host}', active.picture.hostname);
    }
    el('badge').textContent = connected ? `✓ ${tr.pilotSignedIn}` : name;
    const hideNick = connected || !!active || !!checking || changing;
    if (nickWrap) nickWrap.hidden = hideNick;
    if (nickDivider) nickDivider.hidden = hideNick;
    if (nickField) {
      nickField.placeholder = tr.pilotNickPlaceholder || tr.pilotGuest;
      if (document.activeElement !== nickField && nickField.value !== nickname) nickField.value = nickname;
      syncNickButtons();
    }
    if (nickClear) nickClear.title = nickClear.setAttribute('aria-label', tr.pilotNickClear || 'Clear') || (tr.pilotNickClear || 'Clear');
    el('connect').hidden = !!active || !!checking || changing;
    el('restoring').hidden = !active?.restoring;
    el('logout').hidden = !connected;
    el('logout').disabled = changing;
    el('storage').hidden = !active?.key || !active.pub;
    remember.checked = !!active?.saved;
    remember.disabled = changing || !!active?.busy;
    const showRetry = !active && stored && !checking && !changing;
    el('retry').hidden = el('forget').hidden = !showRetry;
    const legacyFound = hasLegacy();
    el('legacy').hidden = el('clear-old').hidden = !legacyFound;
    el('manage').hidden = !connected && !showRetry && !legacyFound;
    el('qr-wrap').hidden = qr.hidden && !el('diagnosis').textContent;
    const box = el('state');
    if (connected) {
      const full = npubEncode(active.pub);
      const nameEl = document.createElement('span');
      nameEl.className = 'pilot-name';
      nameEl.textContent = name;
      const nodes = [nameEl];
      if (active.name) {
        const keyEl = document.createElement('code');
        keyEl.className = 'pilot-npub';
        keyEl.title = full;
        keyEl.textContent = shortNpub(active.pub);
        nodes.push(keyEl);
      }
      if (state && tr[state]) {
        const noteEl = document.createElement('span');
        noteEl.className = 'pilot-note';
        noteEl.textContent = tr[state];
        nodes.push(noteEl);
      }
      box.replaceChildren(...nodes);
    } else {
      box.textContent = state && state !== 'pilotGuest' ? (tr[state] || '') : '';
    }
    if (typeof refreshAircraftAccess === 'function') refreshAircraftAccess();
    if (typeof updateHangarBrief === 'function') updateHangarBrief();
  }
  uriField.onclick = () => uriField.select();
  el('copy').onclick = async () => {
    const uri = uriField.value;
    if (!uri) return;
    try {
      await navigator.clipboard.writeText(uri);
      if (uriField.value === uri) copyStatus.textContent = L().hangar.pilotCopied;
    } catch {
      if (uriField.value !== uri) return;
      uriField.focus();
      uriField.select();
      copyStatus.textContent = L().hangar.pilotManual;
    }
  };
  function hideQR() {
    el('pairing').hidden = true;
    openAmber.hidden = true;
    openAmber.removeAttribute('href');
    uriField.value = '';
    copyStatus.textContent = '';
    qr.hidden = true;
    qr.removeAttribute('src');
    el('qr-wrap').hidden = !el('diagnosis').textContent;
  }
  function disconnect(status = 'pilotGuest') {
    const old = active;
    active = null;
    units.load(false);
    if (old?.pub) window.dispatchEvent(new Event('pilot-change'));
    clearPhoto();
    hideQR();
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
      .replace(/\s+/g, ' ').trim().replace(/^(?:redclu_\s*)+/i, '')).slice(0, 20).join('');
  }
  function clearPhoto() {
    avatar.checked = false;
    photo.hidden = true;
    photo.removeAttribute('src');
    el('initial').hidden = false;
  }
  avatar.onchange = () => {
    if (!avatar.checked || !active?.picture) return clearPhoto();
    photo.src = active.picture.href;
  };
  photo.onload = () => {
    if (!avatar.checked || photo.src !== active?.picture?.href) return;
    el('initial').hidden = true;
    photo.hidden = false;
  };
  photo.onerror = clearPhoto;
  async function loadFollows(pool, pub) {
    if (typeof FriendsInvite === 'undefined') return { follows: new Set(), entries: [] };
    try {
      const event = await pool.get(profileRelays, { kinds: [3], authors: [pub], limit: 1 }, { maxWait: 4000 });
      return FriendsInvite.parseFollowList(event, pub, verifyEvent);
    } catch {
      return { follows: new Set(), entries: [] };
    }
  }
  async function profile(pool, pub, pilot) {
    try {
      const event = await pool.get(profileRelays, { kinds: [0], authors: [pub], limit: 1 }, { maxWait: 4000 });
      if (event?.kind === 0 && event.pubkey === pub && event.content.length <= 32768 && verifyEvent(event)) {
        const info = JSON.parse(event.content);
        // Never contact a profile's image host on sign-in or restore.
        if (typeof info.picture === 'string' && info.picture.length <= 2048) {
          try {
            const url = new URL(info.picture);
            if (url.protocol === 'https:' && !url.username && !url.password) pilot.picture = url;
          } catch { /* Invalid image metadata must not hide a valid callsign. */ }
        }
        return clean(info.display_name) || clean(info.name);
      }
    } catch { /* Optional metadata. */ }
    finally {
      const keep = new Set((pilot.signerRelays || relays).map(url => new URL(url).href));
      pool.close(profileRelays.filter(url => !keep.has(new URL(url).href)));
    }
    return '';
  }
  // Store the non-exportable CryptoKey and sealed credential atomically.
  // Never fall back to plaintext if CryptoKey structured cloning is unavailable.
  async function pairing(action, value) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('dogfight44-amber', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('pairings');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('pairings', action === 'get' ? 'readonly' : 'readwrite');
        const store = tx.objectStore('pairings');
        const request = action === 'put' ? store.put(value, 'amber') : store[action]('amber');
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  }
  async function persist(enable) {
    const a = active;
    if (changing || (enable && (!a?.key || !a.pub || a.busy))) return;
    changing = true;
    render();
    try {
      if (enable) {
        const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        if (a !== active) return;
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const bytes = new TextEncoder().encode(JSON.stringify([[...a.key], a.signer.bp.pubkey, a.pub, a.signerRelays || relays]));
        const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
        bytes.fill(0);
        if (a !== active) return;
        await pairing('put', { key, iv, cipher });
      } else await pairing('delete');
      stored = enable;
      if (a === active) {
        if (a) a.saved = enable;
        state = enable ? 'pilotSaved' : a ? '' : 'pilotGuest';
      }
    } catch { state = 'pilotStorageError'; }
    finally { changing = false; render(); }
  }
  function resume() {
    if (checked || active || changing) return checking;
    checked = true;
    const attempt = pairing('get').then(async record => {
      if (checking !== attempt) return true;
      if (!record || active || !checked) return false;
      stored = true;
      await connect('restore', record);
      return true;
    }).catch(() => {
      if (checking !== attempt) return true;
      render('pilotStorageError');
      return false;
    }).finally(() => {
      if (checking !== attempt) return;
      checking = null;
      render();
    });
    checking = attempt;
    render();
    return checking;
  }

  function stopRestore(status = 'pilotGuest') {
    if (!active?.restoring) return;
    checking = null;
    disconnect(status);
  }
  function signerRelays(values) {
    if (!Array.isArray(values) || !values.length || values.length > 8) throw Error('relays');
    return [...new Set(values.map(value => {
      const url = new URL(value);
      if (url.protocol !== 'wss:' || url.username || url.password || url.hash) throw Error('relay');
      return url.href;
    }))];
  }
  function resetBunker() {
    bunkerField.value = '';
    bunkerField.removeAttribute('aria-invalid');
    bunkerError.textContent = '';
    el('bunker').open = false;
  }
  function showBunkerError(key, invalid = true) {
    el('bunker').open = true;
    bunkerError.textContent = L().hangar[key];
    if (invalid) bunkerField.setAttribute('aria-invalid', 'true');
    bunkerError.scrollIntoView({ block: 'nearest' });
  }
  bunkerField.oninput = () => {
    bunkerField.removeAttribute('aria-invalid');
    bunkerError.textContent = '';
  };
  function startBunker() {
    const value = bunkerField.value.trim().replace(/^nostr:(?=bunker:\/\/)/i, '');
    if (!/^bunker:\/\//i.test(value)) return showBunkerError('pilotBunkerScheme');
    if (value.length > 8192) return showBunkerError('pilotBunkerInvalid');
    let url;
    try {
      url = new URL(value);
    } catch { return showBunkerError('pilotBunkerInvalid'); }
    const pubkey = url.hostname.toLowerCase();
    if (!hex.test(pubkey) || url.username || url.password || url.port || url.hash ||
        (url.pathname && url.pathname !== '/')) return showBunkerError('pilotBunkerInvalid');
    let urls;
    try { urls = signerRelays(url.searchParams.getAll('relay')); }
    catch { return showBunkerError('pilotBunkerRelays'); }
    return connect('bunker', { pubkey, relays: urls, secret: url.searchParams.get('secret') });
  }
  async function connect(mode, record) {
    if (active || changing) return;
    if (mode === 'bunker') el('bunker').open = false;
    else resetBunker();
    const a = active = { pool: new PairingPool(), abort: new AbortController(), busy: true };
    el('diagnosis').textContent = '';
    const params = { pool: a.pool, skipSwitchRelays: true, timeout: 90000 };
    render('pilotLoading');
    try {
      if (mode === 'extension') {
        if (!window.nostr?.signEvent) throw Error('extension');
        a.signer = window.nostr;
      } else if (mode === 'restore') {
        a.restoring = true;
        a.timer = setTimeout(() => {
          if (a === active) stopRestore('pilotTimeout');
        }, 12000);
        render('pilotRestore');
        const { key, iv, cipher } = record;
        const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
        if (a !== active) return;
        const [client, pubkey, user, urls = relays] = JSON.parse(new TextDecoder().decode(plain));
        new Uint8Array(plain).fill(0);
        if (client.length !== 32 || !hex.test(pubkey) || !hex.test(user)) throw Error('pairing');
        a.key = Uint8Array.from(client);
        a.expected = user;
        a.saved = true;
        a.signerRelays = signerRelays(urls);
        a.signer = BunkerSigner.fromBunker(a.key, { pubkey, relays: a.signerRelays, secret: null }, params);
      } else if (mode === 'bunker') {
        render('pilotBunkerConnecting');
        const connections = await Promise.allSettled(record.relays.map(url =>
          a.pool.ensureRelay(url, { connectionTimeout: 8000, abort: a.abort.signal })));
        if (active !== a) return;
        a.signerRelays = record.relays;
        record.relays = record.relays.filter((_, i) => connections[i].status === 'fulfilled');
        if (!record.relays.length) throw Error('offline');
        a.key = generateSecretKey();
        a.signer = BunkerSigner.fromBunker(a.key, record, params);
        render('pilotBunkerWait');
        try { await a.signer.connect({ name: "Dogfight '44", url: location.origin + location.pathname }); }
        finally { record.secret = null; }
        if (active !== a) return;
        resetBunker();
        render('pilotLoading');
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
          perms: ['get_public_key', 'sign_event:24445', 'sign_event:42', 'sign_event:13', 'nip44_encrypt'] });
        const code = qrcode(0, 'M');
        code.addData(uri);
        code.make();
        qr.src = code.createDataURL(5, 20);
        const pairing = BunkerSigner.fromURI(a.key, uri, params, a.abort.signal);
        render('pilotScan');
        uriField.value = uri;
        if (/Android/i.test(navigator.userAgent)) {
          openAmber.href = uri;
          openAmber.hidden = false;
        }
        el('pairing').hidden = false;
        qr.hidden = false;
        el('qr-wrap').hidden = false;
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
      const [profileName, reached, followData] = await Promise.all([
        profile(a.pool, pub, a),
        squadrons.refresh(pub),
        loadFollows(a.pool, pub)
      ]);
      if (a !== active) return;
      a.name = profileName;
      a.pub = pub;
      a.follows = followData.follows;
      a.followList = followData.entries;
      units.load(reached);
      window.dispatchEvent(new Event('pilot-change'));
      clearTimeout(a.timer);
      a.restoring = false;
      a.busy = false;
      render('');
      if (dialog.open && mode === 'extension') dialog.close();
    } catch {
      if (a === active) {
        if (mode === 'bunker') {
          const error = state === 'pilotBunkerConnecting'
            ? (record.relays.length ? 'pilotBunkerInvalid' : 'pilotBunkerOffline')
            : state === 'pilotBunkerWait' ? 'pilotBunkerFailed' : 'pilotError';
          disconnect();
          showBunkerError(error, error === 'pilotBunkerInvalid');
          return;
        }
        if (state === 'pilotScan') el('diagnosis').textContent = '';
        disconnect(state === 'pilotScan' ? 'pilotOffline' :
          mode === 'restore' && !a.saved ? 'pilotStorageError' : 'pilotError');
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
      return `✓ ${squadrons.label(proof.pubkey, name)}`;
    } catch { return null; }
  }
  async function sign(room) {
    const a = active;
    if (!a?.pub || a.busy || changing) return false;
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
  async function loadFollowProfiles() {
    const a = active;
    if (!a?.pub || !a.followList?.length || a.followProfilesLoaded || a.followProfilesPromise ||
        typeof FriendsInvite === 'undefined') return a?.followProfiles || new Map();
    const pubs = a.followList.slice(0, 200).map(e => e.pub);
    const pool = new SimplePool();
    a.followProfilesPromise = pool.querySync(profileRelays, {
      kinds: [0], authors: pubs, limit: pubs.length
    }, { maxWait: 4500 }).then(events => {
      if (a !== active) return new Map();
      a.followProfiles = FriendsInvite.parseFollowProfiles(events, a.follows, verifyEvent);
      a.followProfilesLoaded = true;
      window.dispatchEvent(new Event('pilot-follows-updated'));
      return a.followProfiles;
    }).catch(() => new Map()).finally(() => {
      pool.destroy();
      if (a === active) a.followProfilesPromise = null;
    });
    return a.followProfilesPromise;
  }
  async function sendDirectInvite({ recipientRaw, inviteUrl, mode, max }) {
    const a = active;
    if (!a?.pub || a.busy || changing || typeof FriendsInvite === 'undefined') {
      return { ok: false, error: 'unavailable' };
    }
    const recipientPub = FriendsInvite.parseRecipientPubkey(recipientRaw);
    if (!recipientPub || recipientPub === a.pub) {
      return { ok: false, error: 'invalidRecipient' };
    }
    a.busy = true;
    render('pilotSigning');
    try {
      const result = await FriendsInvite.sendNip17Invite({
        senderPub: a.pub,
        recipientPub,
        inviteUrl,
        mode,
        max,
        signer: a.signer,
        api: DuelCrypto
      });
      if (a !== active) return { ok: false, error: 'unavailable' };
      return { ok: true, relays: result.relays };
    } catch (err) {
      const msg = err?.message || '';
      if (msg === 'NIP-44') return { ok: false, error: 'noNip44' };
      if (msg === 'publish') return { ok: false, error: 'publishFailed' };
      if (a === active) state = 'pilotDenied';
      return { ok: false, error: 'signDenied' };
    } finally {
      if (a === active) {
        a.busy = false;
        render(state === 'pilotSigning' ? '' : state);
      }
    }
  }
  async function signLounge(template) {
    const a = active;
    if (!a?.pub || a.busy || changing || !template || template.kind !== 42) return null;
    a.busy = true;
    render('pilotSigning');
    try {
      const created_at = Math.floor(Date.now() / 1000);
      const event = {
        kind: 42,
        content: String(template.content || ''),
        tags: Array.isArray(template.tags) ? template.tags.map(t => [...t]) : [],
        created_at
      };
      const signed = await a.signer.signEvent(event);
      if (a !== active) return null;
      const proof = JSON.parse(JSON.stringify(signed));
      if (proof.pubkey !== a.pub || proof.kind !== 42 || proof.created_at !== created_at ||
          proof.content !== event.content || JSON.stringify(proof.tags) !== JSON.stringify(event.tags) ||
          !verifyEvent(proof)) throw Error('lounge');
      const { id, sig, pubkey, kind, created_at: ts, tags, content } = proof;
      return { id, sig, pubkey, kind, created_at: ts, tags, content };
    } catch { if (a === active) state = 'pilotDenied'; return null; }
    finally { if (a === active) { a.busy = false; render(state === 'pilotSigning' ? '' : state); } }
  }
  function openDialog() {
    const extension = !!window.nostr?.signEvent && !!window.nostr?.getPublicKey;
    const primary = el(extension ? 'extension' : 'amber');
    el('connect').prepend(primary);
    el('extension').classList.toggle('pilot-primary', extension);
    el('amber').classList.toggle('pilot-primary', !extension);
    resume();
    if (active?.pub) units.refresh();
    render();
    dialog.showModal();
    if (nickField && nickWrap && !nickWrap.hidden && window.matchMedia?.('(pointer: fine)').matches) {
      nickField.focus();
    } else if (!el('connect').hidden) {
      primary.focus();
    }
  }
  el('open').onclick = arenaLogin.onclick = openDialog;
  el('close').onclick = el('done').onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    resetBunker();
    if (nickField) { nickField.value = nickname; syncNickButtons(); }
    flashNickStatus('');
    // Cancel an unfinished interactive pairing; never sign out a connected pilot.
    if (!dialog.open && active && !active.pub && !checking) disconnect();
  });
  function confirmNickname() {
    if (!nickField) return;
    setNickname(nickField.value);
    nickField.value = nickname;
    syncNickButtons();
    dialog.close();
  }
  if (nickField) {
    nickField.value = nickname;
    syncNickButtons();
    nickField.oninput = () => {
      flashNickStatus('');
      setNickname(nickField.value);
      syncNickButtons();
    };
    nickField.onblur = () => { nickField.value = nickname; syncNickButtons(); };
    nickField.onkeydown = event => {
      if (event.key === 'Enter') { event.preventDefault(); confirmNickname(); }
    };
  }
  if (nickClear) nickClear.onclick = () => {
    if (!nickField) return;
    nickField.value = '';
    setNickname('');
    syncNickButtons();
    flashNickStatus('pilotNickCleared');
    nickField.focus();
  };
  el('amber').onclick = () => connect('amber');
  el('stop').onclick = () => { stopRestore(); el('amber').focus(); };
  el('bunker-submit').onclick = startBunker;
  bunkerField.onkeydown = event => {
    if (event.key === 'Enter') { event.preventDefault(); startBunker(); }
  };
  el('extension').onclick = () => window.nostr?.signEvent && window.nostr?.getPublicKey
    ? connect('extension') : render('pilotMissing');
  remember.onchange = () => persist(remember.checked);
  el('retry').onclick = () => { checked = false; return resume(); };
  el('forget').onclick = () => persist(false);
  el('clear-old').onclick = () => {
    try { localStorage.removeItem(legacy); render(); } catch { render('pilotStorageError'); }
  };
  el('logout').onclick = () => {
    const remove = active?.saved || (checking && stored);
    disconnect();
    if (remove) return persist(false);
  };
  window.addEventListener('pagehide', () => { resetBunker(); checked = false; checking = null; disconnect(); });
  window.addEventListener('pageshow', event => {
    if (event.persisted && !document.getElementById('arena-panel').hidden) resume();
  });
  render();
  return {
    sign, signLounge, sendDirectInvite, loadFollowProfiles, verified, clean: value => squadrons.strip(clean(value)), render, resume,
    openDialog, refreshSquad: units.refresh, shortNpub,
    get pub() { return active?.pub || ''; },
    get rawName() { return active?.pub ? (active.name || '') : ''; },
    get follows() { return active?.follows ? new Set(active.follows) : new Set(); },
    get followList() { return active?.followList ? active.followList.slice() : []; },
    get followProfiles() { return active?.followProfiles || new Map(); },
    get bookOwner() { return active?.pub || ''; },
    async publishAce(report, owner) {
      const a = active;
      if (!a?.pub || a.pub !== owner || a.busy || changing) throw Error('Pilot unavailable');
      a.busy = true;
      try {
        await aceBoard.publish(report, owner, a.signer, () => active === a, AIRCRAFT_SPECS);
      } finally { a.busy = false; }
    },
    async syncBook(book, selected, automatic = false) {
      const a = active;
      if (!a?.pub || a.pub !== book.owner || a.busy) throw Error('Pilot unavailable');
      await syncPilotBook(book, a.signer, () => a === active && selected(), DuelCrypto, automatic);
    },
    get checking() { return checking; },
    get selected() { return !!active; },
    get nickname() { return active?.pub ? squadrons.label(active.pub, active.name || '') : callsign(); },
    get squad() {
      if (active?.pub) return squadrons.active(active.pub)?.name || '';
      return '';
    },
    get label() { return active?.pub ? `✓ ${squadrons.label(active.pub, active.name || '')}` : ''; }
  };
})();
